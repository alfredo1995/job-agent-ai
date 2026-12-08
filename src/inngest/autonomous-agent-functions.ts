import { inngest } from "@/inngest/client";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  createApplicationRecord,
  countApplicationsToday,
  countEmailsToday,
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
  isAutonomousState,
} from "@/modules/agent/application-state";
import {
  recordEvidence,
  countSubmissionsByUserToday,
  countEmailsByUserToday,
} from "@/modules/agent/evidence-tracker";
import type { ApplicationStatus } from "@/modules/applications/schemas";
import type { ResumeProfile } from "@/modules/resume-intelligence/schemas";
import { adaptResumeForJob } from "@/modules/agent/resume-adaptation";
import {
  computeMatch,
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
    triggers: [{ cron: "0 * * * *" }],
    retries: 2,
  },
  async ({ step }) => {
    return step.run("autonomous-agent-cycle", async () => {
      const supabase = createAdminClient();

      // Buscar todos os usuários com agente ativo
      const { data: configs, error: configError } = await supabase
        .from("agent_configs")
        .select("*")
        .eq("agent_active", true);

      if (configError) {
        throw new Error(`Falha ao buscar configs do agente: ${configError.message}`);
      }

      const activeConfigs = (configs ?? []) as AgentConfig[];
      let totalUsers = 0;
      let totalApplications = 0;
      let totalEmails = 0;
      let totalDiscoveries = 0;
      let totalMatches = 0;
      let totalLockedOut = 0;

      for (const config of activeConfigs) {
        totalUsers += 1;

        const execution = await step.run(`agent-cycle-${config.user_id}`, async () => {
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
    });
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

    // 2. Verificar limites diários (usando evidence tracker para contagem real de submissões confirmadas)
    const { count: appsToday } = await countSubmissionsByUserToday(supabase, userId);
    const { count: emailsToday } = await countEmailsByUserToday(supabase, userId);

    if (config.auto_apply_enabled && appsToday >= config.max_applications_per_day) {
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
    if (config.auto_apply_enabled && appsToday < config.max_applications_per_day) {
      let remainingSlots = config.max_applications_per_day - appsToday;

      for (const match of matches) {
        if (remainingSlots <= 0) break;

        const job = match.job;

        // Verificar se ainda está disponível
        if (job.status !== "active") continue;

        // Verificar se já existe candidatura para este job_id
        const { data: existingApp } = await supabase
          .from("application_records")
          .select("id, status")
          .eq("user_id", userId)
          .eq("job_id", job.id)
          .maybeSingle();

        if (existingApp) continue;

        // Selecionar o melhor adapter de plataforma disponível
        const adapter = await platformAdapterRegistry.selectBestAdapter(job, profile as unknown as ResumeProfile, match);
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
            city: locationParts[0] ?? null,
            state: locationParts.length > 1 ? locationParts[1] : null,
            country: locationParts.length > 2 ? locationParts.slice(2).join(",") : null,
            workMode: job.work_mode,
            sourceUrl: job.source_url,
            matchScore: job.match_score,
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
            notes: `Resultado da submissão: ${finalStatus}. Evidência: ${JSON.stringify(submissionResult.confirmation_evidence)}.`,
            updated_at: new Date().toISOString(),
          })
          .eq("id", application.id)
          .eq("user_id", userId);

        if (updateError) {
          errors.push(`Falha ao atualizar status da candidatura para ${job.title}: ${updateError.message}`);
          continue;
        }

        if (isConfirmedSubmission(finalStatus as ApplicationStatus)) {
          applicationsSent += 1;
          remainingSlots -= 1;
        }

        if (submissionResult.platform === "email") {
          emailsSent += 1;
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
