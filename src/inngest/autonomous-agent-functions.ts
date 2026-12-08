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
  computeMatch,
  type MatchResult,
} from "@/modules/matching/service";
import { discoverJobs } from "@/modules/job-discovery/service";
import { jobSearchParamsSchema } from "@/modules/job-discovery/schemas";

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

      for (const config of activeConfigs) {
        totalUsers += 1;

        const execution = await step.run(`agent-cycle-${config.user_id}`, async () => {
          return runAgentCycle(supabase, config);
        });

        totalApplications += execution.applications_sent;
        totalEmails += execution.emails_sent;
        totalDiscoveries += execution.jobs_discovered;
        totalMatches += execution.jobs_matched;
      }

      return {
        users_processed: totalUsers,
        jobs_discovered: totalDiscoveries,
        jobs_matched: totalMatches,
        applications_sent: totalApplications,
        emails_sent: totalEmails,
      };
    });
  },
);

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

    // 2. Verificar limites diários
    const { count: appsToday } = await countApplicationsToday(supabase, userId);
    const { count: emailsToday } = await countEmailsToday(supabase, userId);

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

    // 5. Candidaturas automáticas
    if (config.auto_apply_enabled && appsToday < config.max_applications_per_day) {
      let remainingSlots = config.max_applications_per_day - appsToday;

      for (const match of matches) {
        if (remainingSlots <= 0) break;

        const job = match.job;

        // Verificar se ainda está disponível
        if (job.status !== "active") continue;

        // Verificar se já existe candidatura
        const { data: existingApp } = await supabase
          .from("application_records")
          .select("id")
          .eq("user_id", userId)
          .eq("job_id", job.id)
          .maybeSingle();

        if (existingApp) continue;

        // Criar candidatura automática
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
            applicationMethod: "automatic",
            status: "submitted",
            notes: `Candidatura automática gerada pelo agente. Score: ${match.score}%. Justificativa: ${match.justification}`,
            isAutomatic: true,
            matchScoreAtApplication: match.score,
            applicationEvidence: `Match automático via agente. Score: ${match.score}%. Critérios atendidos: ${match.met_requirements.join(", ")}. Gaps: ${match.gaps.join(", ")}.`,
            failureReason: null,
          },
        );

        if (appError || !application) {
          errors.push(`Falha ao criar candidatura para ${job.title}: ${appError ?? "erro desconhecido"}`);
          continue;
        }

        applicationsSent += 1;
        remainingSlots -= 1;
      }
    }

    // 6. Contatos de recrutadores e e-mails
    if (config.auto_email_enabled && emailsToday < config.max_emails_per_day) {
      let remainingEmailSlots = config.max_emails_per_day - emailsToday;

      for (const match of matches) {
        if (remainingEmailSlots <= 0) break;

        const job = match.job;

        // Buscar ou criar contato de recrutador para esta vaga
        const { data: existingContact } = await supabase
          .from("recruiter_contacts")
          .select("*")
          .eq("user_id", userId)
          .eq("job_id", job.id)
          .eq("contacted", false)
          .maybeSingle();

        if (!existingContact) {
          // Tentar extrair email de recrutador da descrição da vaga
          const recruiterEmail = extractRecruiterEmail(job.description);
          if (recruiterEmail) {
            const { data: contact, error: contactError } = await supabase
              .from("recruiter_contacts")
              .insert({
                user_id: userId,
                job_id: job.id,
                email: recruiterEmail,
                role: "Recrutador",
                company: job.company,
                source_url: job.source_url,
                contacted: false,
              })
              .select()
              .single();

            if (contactError || !contact) {
              errors.push(`Falha ao criar contato de recrutador para ${job.title}: ${contactError ?? "erro desconhecido"}`);
              continue;
            }

            // Registrar e-mail como pendente (não enviado sem provedor configurado)
            await supabase.from("email_logs").insert({
              user_id: userId,
              recruiter_contact_id: contact.id,
              job_id: job.id,
              recipient_email: recruiterEmail,
              subject: `Oportunidade: ${job.title} - ${job.company}`,
              body: generateEmailBody(job, match, profile),
              status: "pending",
              provider_response: {},
              error: null,
            });

            emailsSent += 1;
            remainingEmailSlots -= 1;
          }
        }
      }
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

function extractRecruiterEmail(description: string | null): string | null {
  if (!description) return null;

  const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  const matches = description.match(emailRegex);

  if (matches && matches.length > 0) {
    // Retornar o primeiro email que não seja genérico
    for (const email of matches) {
      const lower = email.toLowerCase();
      if (
        !lower.includes("example.com") &&
        !lower.includes("test.com") &&
        !lower.includes("noreply") &&
        !lower.includes("no-reply")
      ) {
        return email;
      }
    }
  }

  return null;
}

function generateEmailBody(
  job: { title: string; company: string | null; location: string | null; work_mode: string | null },
  match: MatchResult,
  profile: Record<string, unknown>,
): string {
  const name = (profile.name as string | null) ?? "Candidato";
  const skills = (profile.technical_skills as Array<{ name: string }> ?? [])
    .map((s) => s.name)
    .slice(0, 5)
    .join(", ");

  return `
Prezado(a) recrutador(a),

Meu nome é ${name} e estou me candidatando à vaga de ${job.title} na ${job.company ?? "empresa"}.

Tenho ${match.score}% de compatibilidade com os requisitos desta vaga, com destaque para as seguintes habilidades técnicas: ${skills}.

Estou disponível para conversar sobre como minha experiência pode contribuir com o time.

Agradeço a atenção e fico no aguardo de contato.

Atenciosamente,
${name}
`;
}
