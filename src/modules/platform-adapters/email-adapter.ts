import type { Job } from "@/modules/job-discovery/schemas";
import type { ResumeProfile } from "@/modules/resume-intelligence/schemas";
import type { MatchResult } from "@/modules/matching/schemas";
import {
  PlatformAdapter,
  PlatformAdapterId,
  PlatformSupport,
  ValidationResult,
  PreparedDocuments,
  SubmissionResult,
} from "./index";
import { emailProviderRegistry } from "@/modules/email-provider";

export class EmailAdapter implements PlatformAdapter {
  id: PlatformAdapterId = "email";
  name = "E-mail";

  async checkSupport(job: Job): Promise<PlatformSupport> {
    const provider = emailProviderRegistry.getDefault();
    if (!provider || !provider.isConfigured()) {
      return { supported: false, reason: "Nenhum provedor de e-mail configurado." };
    }
    // Sem destinatário identificável o adapter não é suportado para esta
    // vaga — quem seleciona deve cair para web_form/manual em vez de
    // registrar uma candidatura "failed" terminal.
    if (!this.extractRecruiterEmail(job.description)) {
      return { supported: false, reason: "Nenhum e-mail de recrutador encontrado na descrição da vaga." };
    }
    return { supported: true };
  }

  async validateRequirements(
    job: Job,
    _profile: ResumeProfile,
    _match: MatchResult,
  ): Promise<ValidationResult> {
    const provider = emailProviderRegistry.getDefault();
    if (!provider) {
      return {
        valid: false,
        missing_requirements: ["Provedor de e-mail não configurado."],
        warnings: [],
      };
    }
    if (!this.extractRecruiterEmail(job.description)) {
      return {
        valid: false,
        missing_requirements: ["E-mail de recrutador não encontrado na descrição da vaga."],
        warnings: [],
      };
    }
    return { valid: true, missing_requirements: [], warnings: [] };
  }

  async prepareDocuments(
    _job: Job,
    _profile: ResumeProfile,
    _match: MatchResult,
    adaptedResumeId: string | null,
  ): Promise<PreparedDocuments> {
    return {
      adapted_resume_id: adaptedResumeId,
      cover_letter: null,
      additional_files: [],
    };
  }

  async submit(
    job: Job,
    profile: ResumeProfile,
    match: MatchResult,
    _documents: PreparedDocuments,
  ): Promise<SubmissionResult> {
    const provider = emailProviderRegistry.getDefault();
    if (!provider) {
      return {
        platform: "email",
        job_url: job.source_url,
        submitted_at: new Date().toISOString(),
        submission_method: "email",
        external_application_id: null,
        confirmation_type: "none",
        confirmation_evidence: {
          error: "Nenhum provedor de e-mail configurado.",
        },
        result: "failed",
        failure_reason: "Nenhum provedor de e-mail configurado.",
      };
    }

    const recruiterEmail = this.extractRecruiterEmail(job.description);
    if (!recruiterEmail) {
      return {
        platform: "email",
        job_url: job.source_url,
        submitted_at: new Date().toISOString(),
        submission_method: "email",
        external_application_id: null,
        confirmation_type: "none",
        confirmation_evidence: {
          error: "Nenhum e-mail de recrutador encontrado na descrição da vaga.",
        },
        result: "failed",
        failure_reason: "Nenhum e-mail de recrutador encontrado na descrição da vaga.",
      };
    }

    const name = (profile.name as string | null) ?? "Candidato";
    const subject = `Candidatura: ${job.title} - ${job.company ?? "Empresa"}`;
    const body = this.generateEmailBody(name, job, match);

    const sendResult = await provider.sendEmail({
      to: recruiterEmail,
      subject,
      body,
      // Anexos exigem o binário do currículo, que não está disponível no
      // perfil estruturado — nunca enviar anexo vazio/fake.
      attachments: [],
      // Estável para a mesma (vaga, destinatário, candidato, assunto):
      // retries do ciclo reutilizam a chave e não duplicam o envio.
      idempotencyKey: stableIdempotencyKey(`${job.id}|${recruiterEmail}|${name}|${subject}`),
    });

    if (!sendResult.success) {
      return {
        platform: "email",
        job_url: job.source_url,
        submitted_at: new Date().toISOString(),
        submission_method: "email",
        external_application_id: null,
        confirmation_type: "none",
        confirmation_evidence: {
          failure_reason: sendResult.failure_reason,
          recipient: recruiterEmail,
        },
        result: "failed",
        failure_reason: sendResult.failure_reason,
      };
    }

    return {
      platform: "email",
      job_url: job.source_url,
      submitted_at: new Date().toISOString(),
      submission_method: "email",
      external_application_id: sendResult.external_id ?? null,
      confirmation_type: sendResult.confirmation_type ?? "none",
      confirmation_evidence: sendResult.evidence ?? {},
      result: sendResult.result,
      failure_reason: sendResult.failure_reason ?? null,
    };
  }

  private extractRecruiterEmail(description: string | null): string | null {
    if (!description) return null;
    const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
    const matches = description.match(emailRegex);
    if (!matches) return null;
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
    return null;
  }

  private generateEmailBody(
    name: string,
    job: Job,
    match: MatchResult,
  ): string {
    const skills = (match.compatible_skills ?? []).slice(0, 5).join(", ");
    return `
Prezado(a) recrutador(a),

Meu nome é ${name} e estou me candidatando à vaga de ${job.title} na ${job.company ?? "empresa"}.

Tenho ${match.score}% de compatibilidade com os requisitos desta vaga, com destaque para as seguintes habilidades: ${skills}.

Estou disponível para conversar sobre como minha experiência pode contribuir com o time.

Agradeço a atenção e fico no aguardo de contato.

Atenciosamente,
${name}
`;
  }
}

export const emailAdapter = new EmailAdapter();

function stableIdempotencyKey(base: string): string {
  let hash = 5381;
  for (let i = 0; i < base.length; i += 1) {
    hash = ((hash << 5) + hash + base.charCodeAt(i)) | 0;
  }
  return `jobagent-email-${(hash >>> 0).toString(16)}-${base.length}`;
}
