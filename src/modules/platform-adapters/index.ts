import type { Job } from "@/modules/job-discovery/schemas";
import type { ResumeProfile } from "@/modules/resume-intelligence/schemas";
import type { MatchResult } from "@/modules/matching/schemas";

export type PlatformAdapterId = "manual" | "email" | "web_form";

export interface PlatformSupport {
  supported: boolean;
  reason?: string;
}

export interface ValidationResult {
  valid: boolean;
  missing_requirements: string[];
  warnings: string[];
}

export interface PreparedDocuments {
  adapted_resume_id: string | null;
  cover_letter: string | null;
  additional_files: Array<{ name: string; content: string; mime_type: string }>;
}

export interface SubmissionResult {
  platform: PlatformAdapterId;
  job_url: string;
  submitted_at: string;
  submission_method: string;
  external_application_id: string | null;
  confirmation_type: "email" | "web_response" | "api_response" | "manual" | "none";
  confirmation_evidence: Record<string, unknown>;
  result: "submitted" | "confirmation_pending" | "failed" | "manual_action_required";
  failure_reason: string | null;
}

export interface PlatformAdapter {
  id: PlatformAdapterId;
  name: string;
  checkSupport(job: Job): Promise<PlatformSupport>;
  validateRequirements(job: Job, profile: ResumeProfile, match: MatchResult): Promise<ValidationResult>;
  prepareDocuments(job: Job, profile: ResumeProfile, match: MatchResult, adaptedResumeId: string | null): Promise<PreparedDocuments>;
  submit(job: Job, profile: ResumeProfile, match: MatchResult, documents: PreparedDocuments): Promise<SubmissionResult>;
}

export class PlatformAdapterRegistry {
  private adapters: Map<PlatformAdapterId, PlatformAdapter> = new Map();

  register(adapter: PlatformAdapter): void {
    this.adapters.set(adapter.id, adapter);
  }

  get(id: PlatformAdapterId): PlatformAdapter | undefined {
    return this.adapters.get(id);
  }

  list(): PlatformAdapter[] {
    return Array.from(this.adapters.values());
  }

  async selectBestAdapter(
    job: Job,
    profile: ResumeProfile,
    match: MatchResult,
    options?: { allowEmail?: boolean },
  ): Promise<PlatformAdapter | null> {
    // Ordem: e-mail (quando permitido pelo usuário/limite diário),
    // formulário web, manual. Manual é o último recurso — ele sempre se
    // declara suportado, então nunca pode vir antes de web_form.
    const preferenceOrder: PlatformAdapterId[] = ["email", "web_form", "manual"];
    for (const id of preferenceOrder) {
      if (id === "email" && options?.allowEmail === false) continue;
      const adapter = this.adapters.get(id);
      if (!adapter) continue;
      const support = await adapter.checkSupport(job);
      if (support.supported) {
        return adapter;
      }
    }
    return null;
  }
}

export const platformAdapterRegistry = new PlatformAdapterRegistry();
