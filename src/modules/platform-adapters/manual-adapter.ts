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

export class ManualAdapter implements PlatformAdapter {
  id: PlatformAdapterId = "manual";
  name = "Ação manual";

  async checkSupport(_job: Job): Promise<PlatformSupport> {
    return { supported: true, reason: "Sempre disponível - requer ação manual do usuário" };
  }

  async validateRequirements(_job: Job, _profile: ResumeProfile, _match: MatchResult): Promise<ValidationResult> {
    return {
      valid: true,
      missing_requirements: [],
      warnings: ["Esta plataforma requer ação manual do usuário para completar a candidatura."],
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
      platform: "manual",
      job_url: job.source_url,
      submitted_at: new Date().toISOString(),
      submission_method: "manual_action_required",
      external_application_id: null,
      confirmation_type: "manual",
      confirmation_evidence: {
        message: "Candidatura não submetida automaticamente. Ação manual necessária pelo usuário.",
        platform: "manual",
        job_title: job.title,
        company: job.company,
      },
      result: "manual_action_required",
      failure_reason: null,
    };
  }
}

export const manualAdapter = new ManualAdapter();
