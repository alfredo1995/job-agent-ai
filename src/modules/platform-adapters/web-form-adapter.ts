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

export class WebFormAdapter implements PlatformAdapter {
  id: PlatformAdapterId = "web_form";
  name = "Formulário web";

  async checkSupport(_job: Job): Promise<PlatformSupport> {
    return {
      supported: false,
      reason:
        "Automação de formulários web não implementada. Restrições anti-bot, CAPTCHA e termos de uso de plataformas impedem automação não autorizada. Use adapter 'manual' ou 'email'.",
    };
  }

  async validateRequirements(_job: Job, _profile: ResumeProfile, _match: MatchResult): Promise<ValidationResult> {
    return {
      valid: false,
      missing_requirements: ["Integração de formulário web não disponível."],
      warnings: [
        "Não tente contornar CAPTCHAs, autenticação ou controles anti-bot de plataformas de recrutamento.",
      ],
    };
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
    _profile: ResumeProfile,
    _match: MatchResult,
    _documents: PreparedDocuments,
  ): Promise<SubmissionResult> {
    return {
      platform: "web_form",
      job_url: job.source_url,
      submitted_at: new Date().toISOString(),
      submission_method: "web_form",
      external_application_id: null,
      confirmation_type: "none",
      confirmation_evidence: {
        error: "Automação de formulário web não implementada por restrições anti-bot.",
      },
      result: "manual_action_required",
      failure_reason: "Automação de formulário web não implementada. Ação manual necessária.",
    };
  }
}

export const webFormAdapter = new WebFormAdapter();
