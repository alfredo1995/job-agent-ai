import { inngest } from "@/inngest/client";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  createApplicationRecord,
  getLatestResumeProfile,
  recordAgentExecution,
  type AgentConfig,
} from "@/modules/agent/service";
import {
  acquireLock,
  releaseLock,
  LOCK_TTL_MS,
} from "@/modules/agent/agent-lock";
import {
  canTransition,
  isConfirmedSubmission,
} from "@/modules/agent/application-state";
import {
  recordEvidence,
  countApplicationAttemptsToday,
  countEmailsByUserToday,
} from "@/modules/agent/evidence-tracker";
import type { ApplicationStatus } from "@/modules/applications/schemas";
import type { ResumeProfile } from "@/modules/resume-intelligence/schemas";
import { adaptResumeForJob } from "@/modules/agent/resume-adaptation";
import {
  computeMatch,
  persistMatchScores,
  type MatchResult,
} from "@/modules/matching/service";
import { discoverJobs } from "@/modules/job-discovery/service";
import { jobSearchParamsSchema } from "@/modules/job-discovery/schemas";
import { platformAdapterRegistry } from "@/modules/platform-adapters";
import "@/modules/platform-adapters/register";

const LOCK_SECONDS = Math.floor(LOCK_TTL_MS / 1000);

export const autonomousAgentLoop = inngest.createFunction(
  {
    id: "autonomous-agent-loop",
    triggers: [{ cron: "0 * * * *" }, { event: "agent/cycle.requested" }],
    retries: 2,
  },
  async ({ step }) => {
    const supabase = createAdminClient();

    // Step 1: buscar todos os usuários com agente ativo.
    // NÃO aninhar step.run dentro de step.run — o runtime do Inngest não
    // resolve steps aninhados e a execução trava (observado em produção
    // no Cloudflare Workers: "hung and would never generate a response").
    const activeConfigs = await step.run("fetch-active-agent-configs", async () => {
      const { data: configs, error: configError } = await supabase
        .from("agent_configs")
        .select("*")
        .eq("agent_active", true);

      if (configError) {
        throw new Error(`Falha ao buscar configs do agente: ${configError.message}`);
      }

      return (configs ?? []) as AgentConfig[];
    });

    let totalUsers = 0;
    let totalApplications = 0;
    let totalEmails = 0;
    let totalDiscoveries = 0;
    let totalMatches = 0;
    let totalLockedOut = 0;

    // Step 2+: um step por usuário, no nível raiz da função.
    for (const config of activeConfigs) {
      totalUsers += 1;

      const execution = await step.run(`agent-cycle-${config.user_id}`, async () => {
          // Respeitar discovery_frequency_minutes individual de cada usuário:
          // pular o ciclo se a última execução foi mais recente que a frequência.
          const frequencyMs = Math.max(15, config.discovery_frequency_minutes) * 60 * 1000;
          const cutoff = new Date(Date.now() - frequencyMs).toISOString();
          const { data: lastRun } = await supabase
            .from("agent_executions")
            .select("started_at")
            .eq("user_id", config.user_id)
            .in("status", ["processing", "completed"])
            .gte("started_at", cutoff)
            .order("started_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (lastRun) {
            return {
              jobs_discovered: 0,
              jobs_matched: 0,
              applications_sent: 0,
              emails_sent: 0,
              locked_out: false,
              skipped_frequency: true,
            };
          }

      return runAgentCycleWithLock(supabase, config);
      });

      totalApplications += execution.applications_sent;
      totalEmails += execution.emails_sent;
      totalDiscoveries += execution.jobs_discovered;
      totalMatches += execution.jobs_matched;
      if (execution.locked_out) totalLockedOut += 1;
    }

    return {
      users_processed: totalUsers,
      jobs_discovered: totalDiscoveries,
      jobs_matched: totalMatches,
      applications_sent: totalApplications,
      emails_sent: totalEmails,
      users_locked_out: totalLockedOut,
    };
  },
);

async function runAgentCycleWithLock(
  supabase: ReturnType<typeof createAdminClient>,
  config: AgentConfig,
) {
  const userId = config.user_id;

  // Proteção contra execuções simultâneas (lock distribuído)
  const lockResult = await acquireLock(supabase, userId, "agent_cycle");
  if (!lockResult.acquired) {
    await recordAgentExecution(supabase, userId, "discovery", "paused", {
      jobsDiscovered: 0,
      jobsMatched: 0,
      applicationsCreated: 0,
      applicationsSent: 0,
      emailsSent: 0,
      errors: ["Execução bloqueada: lock do agente já ativo."],
      metadata: { skipped_reason: "lock_active", lock_ttl_seconds: LOCK_SECONDS },
    });
    return {
      jobs_discovered: 0,
      jobs_matched: 0,
      applications_sent: 0,
      emails_sent: 0,
      locked_out: true,
    };
  }

  try {
    const result = await runAgentCycle(supabase, config);
    return { ...result, locked_out: false };
  } finally {
    await releaseLock(supabase, lockResult.lockId!);
  }
}

async function runAgentCycle(
  supabase: ReturnType<typeof createAdminClient>,
  config: AgentConfig,
) {
  const userId = config.user_id;
  const errors: string[] = [];
  let jobsDiscovered = 0;
  let jobsMatched = 0;
  let applicationsSent = 0;
  let emailsSent = 0;

  // Idempotência: evitar duplicação se o Inngest reprovar uma execução
  // já concluída para esta hora (retries: 2 na definição da função).
  const oneHourAgo = new Date(Date.now() - 55 * 60 * 1000).toISOString();
  const { data: recentExecutions } = await supabase
    .from("agent_executions")
    .select("id, status")
    .eq("user_id", userId)
    .eq("status", "completed")
    .gte("started_at", oneHourAgo)
    .maybeSingle();

  if (recentExecutions) {
    return {
      jobs_discovered: 0,
      jobs_matched: 0,
      applications_sent: 0,
      emails_sent: 0,
      locked_out: false,
      skipped_idempotent: true,
    };
  }

  // Iniciar execução
  await recordAgentExecution(supabase, userId, "discovery", "processing", {
    jobsDiscovered: 0,
    jobsMatched: 0,
    applicationsCreated: 0,
    applicationsSent: 0,
    emailsSent: 0,
    errors: [],
    metadata: { cycle_started_at: new Date().toISOString() },
  });

  try {
    // 1. Obter perfil do currículo do usuário
    const { resumeId, profile, error: profileError } = await getLatestResumeProfile(
      supabase,
      userId,
    );

    if (profileError || !profile || !resumeId) {
      errors.push(
        profileError || "Perfil de currículo não encontrado. Faça upload e processe um currículo primeiro.",
      );
      await recordAgentExecution(supabase, userId, "discovery", "failed", {
        jobsDiscovered: 0,
        jobsMatched: 0,
        applicationsCreated: 0,
        applicationsSent: 0,
        emailsSent: 0,
        errors,
        metadata: { stopped_at: new Date().toISOString(), reason: "no_profile" },
      });
      return { jobs_discovered: 0, jobs_matched: 0, applications_sent: 0, emails_sent: 0 };
    }

    // 2. Verificar limites diários. O limite de candidaturas conta
    // TENTATIVAS (registros automáticos criados hoje, qualquer status
    // final): contar só submissões confirmadas permitia criar até
    // 3 registros/ciclo × 24 ciclos/dia mesmo com limite de 1/dia
    // quando o resultado era manual_action_required (observado em
    // produção na Etapa 13: limite 1/dia gerou 2 registros).
    const { count: attemptsToday } = await countApplicationAttemptsToday(supabase, userId);
    const { count: emailsToday } = await countEmailsByUserToday(supabase, userId);

    if (config.auto_apply_enabled && attemptsToday >= config.max_applications_per_day) {
      errors.push(`Limite diário de candidaturas atingido (${config.max_applications_per_day}).`);
    }

    if (config.auto_email_enabled && emailsToday >= config.max_emails_per_day) {
      errors.push(`Limite diário de e-mails atingido (${config.max_emails_per_day}).`);
    }

    // 3. Descobrir vagas usando critérios do usuário
    const searchParams = jobSearchParamsSchema.parse({
      query: config.desired_roles.length > 0 ? config.desired_roles.join(" ") : undefined,
      location: config.locations.length > 0 ? config.locations.join(", ") : undefined,
      work_mode: config.work_modes.length > 0 ? (config.work_modes[0] as "remote" | "hybrid" | "on_site") : undefined,
      limit: 50,
      sort_by: "date",
      sort_order: "desc",
    });

    const discoveredJobs = await discoverJobs(supabase, userId, searchParams);
    jobsDiscovered = discoveredJobs.length;

    // Registrar estado "discovered" para cada vaga encontrada (apenas rastreamento, sem criar candidaturas ainda)
    // As vagas são registradas no banco via discoverJobs (upsert na tabela jobs)

    // 4. Matching contra o perfil
    const allMatches = await computeMatch(supabase, userId, resumeId, {
      technical_skills_weight: 30,
      experience_weight: 25,
      education_weight: 15,
      certifications_weight: 10,
      languages_weight: 10,
      location_weight: 5,
      work_mode_weight: 5,
      semantic_analysis_enabled: false,
    });

    // Persistir scores para ordenação/filtros futuros (não-fatal se a
    // migration job_matches ainda não foi aplicada).
    await persistMatchScores(supabase, userId, resumeId, allMatches);

    const matches: MatchResult[] = [];
    for (const match of allMatches) {
      if (match.score >= config.min_match_score) {
        matches.push(match);
        jobsMatched += 1;
      }
    }

    // Ordenar por score decrescente
    matches.sort((a, b) => b.score - a.score);

    // 5. Candidaturas automáticas (usando platform adapters)
    if (config.auto_apply_enabled && attemptsToday < config.max_applications_per_day) {
      let remainingSlots = config.max_applications_per_day - attemptsToday;
      // Orçamento de subrequests do Workers Free (~50/invocação): cada
      // candidatura custa ~8-10 chamadas ao Supabase. Limitar tentativas por
      // ciclo; o limite diário continua valendo e o restante fica para o
      // próximo ciclo horário.
      const MAX_SUBMISSIONS_PER_CYCLE = 3;
      let submissionsThisCycle = 0;

      // Cloudflare Workers limita subrequests por invocação: carregar os
      // job_ids já candidatados em UMA query em vez de uma por match.
      const { data: existingApps } = await supabase
        .from("application_records")
        .select("job_id")
        .eq("user_id", userId)
        .not("job_id", "is", null);
      const appliedJobIds = new Set(
        (existingApps ?? []).map((row) => row.job_id as string).filter(Boolean),
      );

      for (const match of matches) {
        if (remainingSlots <= 0 || submissionsThisCycle >= MAX_SUBMISSIONS_PER_CYCLE) break;

        const job = match.job;

        // Verificar se ainda está disponível
        if (job.status !== "active") continue;

        // Verificar se já existe candidatura para este job_id
        if (appliedJobIds.has(job.id)) continue;

        // E-mail só quando auto_email_enabled e dentro do limite diário
        // (emailsToday é o snapshot do início do ciclo; emailsSent acumula
        // as tentativas de e-mail deste ciclo).
        const allowEmail =
          config.auto_email_enabled && emailsToday + emailsSent < config.max_emails_per_day;

        let createdApplicationId: string | null = null;
        const markApplicationFailed = async (applicationId: string, reason: string) => {
          try {
            await supabase
              .from("application_records")
              .update({
                status: "failed",
                failure_reason: reason.slice(0, 500),
                updated_at: new Date().toISOString(),
              })
              .eq("id", applicationId)
              .eq("user_id", userId);
          } catch {
            // best-effort: nunca derrubar o ciclo por causa da limpeza
          }
        };

        try {
        // Selecionar o melhor adapter de plataforma disponível
        const adapter = await platformAdapterRegistry.selectBestAdapter(job, profile as unknown as ResumeProfile, match, { allowEmail });
        if (!adapter) {
          errors.push(`Nenhum adapter de plataforma disponível para ${job.title}.`);
          continue;
        }

        // Validar requisitos
        const validation = await adapter.validateRequirements(job, profile as unknown as ResumeProfile, match);
        if (!validation.valid) {
          errors.push(`Requisitos não atendidos para ${job.title}: ${validation.missing_requirements.join(", ")}.`);
          continue;
        }

        // Conta a tentativa aqui: tudo após este ponto consome subrequests
        // (criação de registro, evidência, updates), mesmo em caso de falha.
        submissionsThisCycle += 1;

        // 5a. Adaptação de currículo (sem inventar informações)
        const adapted = adaptResumeForJob(profile as unknown as ResumeProfile, job);

        // Criar registro de candidatura em estado "prepared"
        const locationParts = (job.location ?? "").split(",").map((p) => p.trim());

        const { application, error: appError } = await createApplicationRecord(
          supabase,
          userId,
          {
            jobId: job.id,
            title: job.title,
            company: job.company ?? "Empresa não informada",
            city: locationParts[0] || null,
            state: locationParts.length > 1 ? locationParts[1] || null : null,
            country: locationParts.length > 2 ? locationParts.slice(2).join(",") || null : null,
            workMode: job.work_mode,
            sourceUrl: job.source_url,
            // Score da compatibilidade calculada (job.match_score é o
            // campo virtual da vaga e vem nulo da descoberta — usar ele
            // fazia o dashboard exibir "—" para candidaturas automáticas).
            matchScore: match.score,
            applicationDate: new Date().toISOString(),
            applicationMethod: adapter.id,
            status: "prepared",
            notes: `Candidatura preparada pelo agente. Score: ${match.score}%. Justificativa: ${match.justification}. Adapter: ${adapter.name}.`,
            isAutomatic: true,
            matchScoreAtApplication: match.score,
            applicationEvidence: {
              match_score: match.score,
              met_requirements: match.met_requirements,
              unmet_requirements: match.unmet_requirements,
              gaps: match.gaps,
              justification: match.justification,
              adapted_skills: adapted.adaptations.reordered_skills.slice(0, 10),
              emphasized_keywords: adapted.adaptations.emphasized_keywords,
              match_notes: adapted.adaptations.match_notes,
            },
            failureReason: null,
            platform: adapter.id,
            submissionMethod: adapter.id,
          },
        );

        if (appError || !application) {
          errors.push(`Falha ao preparar candidatura para ${job.title}: ${appError ?? "erro desconhecido"}`);
          continue;
        }
        createdApplicationId = application.id as string;

        // 5b. Marcar como "submitting" antes de tentar a submissão
        const { error: submittingError } = await supabase
          .from("application_records")
          .update({
            status: "submitting",
            notes: `Submissão em andamento via ${adapter.name}.`,
            updated_at: new Date().toISOString(),
          })
          .eq("id", application.id)
          .eq("user_id", userId);

        if (submittingError) {
          errors.push(`Falha ao marcar candidatura como submetendo para ${job.title}: ${submittingError.message}`);
          await markApplicationFailed(createdApplicationId, `Falha ao iniciar submissão: ${submittingError.message}`);
          continue;
        }

        // 5c. Enviar via adapter de plataforma
        const documents = await adapter.prepareDocuments(
          job,
          profile as unknown as ResumeProfile,
          match,
          null, // adapted_resume_id será preenchido após persistência da versão adaptada
        );

        const submissionResult = await adapter.submit(
          job,
          profile as unknown as ResumeProfile,
          match,
          documents,
        );

        // 5d. Registrar evidência ANTES de atualizar o status final.
        // Nunca marcamos como "submitted" sem uma evidência registrada.
        const { error: evidenceError } = await recordEvidence(supabase, {
          applicationId: application.id as string,
          userId,
          platform: submissionResult.platform,
          jobUrl: submissionResult.job_url,
          submissionMethod: submissionResult.submission_method,
          externalApplicationId: submissionResult.external_application_id,
          confirmationType: submissionResult.confirmation_type,
          confirmationEvidence: submissionResult.confirmation_evidence,
          result: submissionResult.result,
          failureReason: submissionResult.failure_reason,
        });

        // Determinar status final com base no resultado do adapter
        const submissionStatus = submissionResult.result === "submitted"
          ? "submitted"
          : submissionResult.result === "confirmation_pending"
            ? "confirmation_pending"
            : submissionResult.result === "manual_action_required"
              ? "manual_action_required"
              : "failed";

        // Se a evidência não pôde ser registrada, marcar como falha (nunca como submetido sem prova)
        let finalStatus = submissionStatus;
        if (evidenceError) {
          errors.push(`Falha ao registrar evidência para ${job.title}: ${evidenceError}`);
          finalStatus = "failed";
        }

        // Verificar se a transição de estado é válida (submitting → finalStatus)
        if (!canTransition("submitting", finalStatus as ApplicationStatus)) {
          errors.push(`Transição de estado inválida: submitting → ${finalStatus} para ${job.title}.`);
          await markApplicationFailed(createdApplicationId, `Transição de estado inválida: submitting → ${finalStatus}`);
          continue;
        }

        // 5e. Atualizar o registro de candidatura com o status final
        const { error: updateError } = await supabase
          .from("application_records")
          .update({
            status: finalStatus,
            platform: submissionResult.platform,
            external_application_id: submissionResult.external_application_id,
            confirmation_type: submissionResult.confirmation_type,
            confirmation_evidence: submissionResult.confirmation_evidence,
            submitted_at: submissionResult.submitted_at,
            submission_method: submissionResult.submission_method,
            failure_reason: finalStatus === "failed" && evidenceError ? evidenceError : submissionResult.failure_reason,
            // Notas curtas: a evidência completa (destinatário, corpo de
            // resposta) fica em application_evidence, não duplicada aqui.
            notes: `Resultado da submissão: ${finalStatus} via ${submissionResult.platform}.`,
            updated_at: new Date().toISOString(),
          })
          .eq("id", application.id)
          .eq("user_id", userId);

        if (updateError) {
          errors.push(`Falha ao atualizar status da candidatura para ${job.title}: ${updateError.message}`);
          await markApplicationFailed(createdApplicationId, `Falha ao atualizar status final: ${updateError.message}`);
          continue;
        }

        if (isConfirmedSubmission(finalStatus as ApplicationStatus)) {
          applicationsSent += 1;
        }
        // Toda candidatura criada consome 1 slot do limite diário de
        // tentativas, qualquer que seja o status final (submitted,
        // manual_action_required, failed...). Sem isso, resultados não
        // confirmados não reduziriam o limite e o loop criaria novos
        // registros a cada ciclo horário até esgotar as vagas.
        remainingSlots -= 1;

        if (submissionResult.platform === "email") {
          emailsSent += 1;
        }
        } catch (itemError) {
          // Falha em uma candidatura não pode derrubar o ciclo inteiro.
          // Se o registro já foi criado, marcá-lo como failed em vez de
          // deixá-lo preso em prepared/submitting para sempre.
          const itemMessage = itemError instanceof Error ? itemError.message : String(itemError);
          errors.push(`Exceção ao processar ${job.title}: ${itemMessage}`);
          if (createdApplicationId) {
            await markApplicationFailed(createdApplicationId, `Exceção durante a submissão: ${itemMessage}`);
          }
        }
      }
    }

    // 6. E-mails para recrutadores (separado das candidaturas)
    if (config.auto_email_enabled && emailsToday < config.max_emails_per_day) {
      // Os e-mails já são tratados dentro do loop acima via email adapter
      // Esta seção é mantida para compatibilidade com futuros provedores de e-mail dedicados
    }

    // Registrar execução concluída
    await recordAgentExecution(supabase, userId, "discovery", "completed", {
      jobsDiscovered,
      jobsMatched,
      applicationsCreated: applicationsSent,
      applicationsSent,
      emailsSent,
      errors,
      metadata: {
        completed_at: new Date().toISOString(),
        min_match_score: config.min_match_score,
        auto_apply_enabled: config.auto_apply_enabled,
        auto_email_enabled: config.auto_email_enabled,
        lock_ttl_seconds: LOCK_SECONDS,
      },
    });

    return { jobs_discovered: jobsDiscovered, jobs_matched: jobsMatched, applications_sent: applicationsSent, emails_sent: emailsSent };
  } catch (cycleError) {
    const message = cycleError instanceof Error ? cycleError.message : String(cycleError);
    errors.push(message);

    await recordAgentExecution(supabase, userId, "discovery", "failed", {
      jobsDiscovered,
      jobsMatched,
      applicationsCreated: applicationsSent,
      applicationsSent,
      emailsSent,
      errors,
      metadata: { failed_at: new Date().toISOString(), reason: "cycle_error" },
    });

    return { jobs_discovered: jobsDiscovered, jobs_matched: jobsMatched, applications_sent: applicationsSent, emails_sent: emailsSent };
  }
}
