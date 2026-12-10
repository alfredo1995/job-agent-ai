import { describe, expect, it } from "vitest";
import { emailAdapter } from "./email-adapter";
import { emailProviderRegistry, noopEmailProvider, type EmailMessage } from "@/modules/email-provider";
import type { ResumeProfile } from "@/modules/resume-intelligence/schemas";
import type { Job } from "@/modules/job-discovery/schemas";
import type { MatchResult } from "@/modules/matching/schemas";

const mockJob: Job = {
  id: "job-1",
  source_id: null,
  external_id: "ext-1",
  source_url: "https://example.com/job/1",
  title: "Frontend Developer",
  company: "TechCorp",
  description: "Contact us at recrutador@techcorp.com for this position.",
  location: "São Paulo, SP",
  work_mode: "remote",
  employment_type: "full_time",
  salary_text: null,
  salary_min: null,
  salary_max: null,
  salary_currency: null,
  structured_data: {},
  published_at: "2026-12-01T10:00:00Z",
  expires_at: null,
  status: "active",
  first_seen_at: "2026-12-01T10:00:00Z",
  last_seen_at: "2026-12-01T10:00:00Z",
  match_score: 85,
  match_reasons: ["React", "TypeScript"],
};

const mockProfile: ResumeProfile = {
  name: "João Silva",
  professional_summary: null,
  technical_skills: [{ name: "React", category: "technical", level: "expert", inferred: false }],
  behavioral_skills: [],
  experiences: [],
  education: [],
  courses: [],
  certifications: [],
  languages: [],
  specific_knowledge: [],
  areas_of_expertise: [],
  compatible_roles: [],
};

const mockMatch: MatchResult = {
  job: mockJob,
  score: 85,
  breakdown: [],
  compatible_skills: ["React"],
  relevant_experiences: [],
  met_requirements: ["React"],
  unmet_requirements: [],
  gaps: [],
  justification: "Boa compatibilidade.",
};

describe("EmailAdapter", () => {
  it("should NOT support email when NoOp provider is configured", async () => {
    const support = await emailAdapter.checkSupport(mockJob);
    expect(support.supported).toBe(false);
    expect(support.reason).toContain("provedor de e-mail");
  });

  it("should NOT send real emails - NoOp provider returns failed", async () => {
    const result = await emailAdapter.submit(mockJob, mockProfile, mockMatch, {
      adapted_resume_id: null,
      cover_letter: null,
      additional_files: [],
    });

    expect(result.result).toBe("failed");
    expect(result.confirmation_type).toBe("none");
    expect(result.failure_reason).toContain("provedor de e-mail");
  });

  it("should validate requirements as invalid when no provider configured", async () => {
    const validation = await emailAdapter.validateRequirements(mockJob, mockProfile, mockMatch);
    expect(validation.valid).toBe(false);
    expect(validation.missing_requirements.length).toBeGreaterThan(0);
  });

  it("should NOT support email when provider is configured but job has no recruiter e-mail", async () => {
    const sent: EmailMessage[] = [];
    emailProviderRegistry.register({
      id: "fake-configured-test",
      name: "Fake Test Provider",
      isConfigured: () => true,
      sendEmail: async (message: EmailMessage) => {
        sent.push(message);
        return {
          success: true,
          external_id: "msg_fake",
          confirmation_type: "api_response" as const,
          evidence: { provider: "fake" },
          result: "submitted" as const,
          failure_reason: null,
        };
      },
    }, true);

    const jobWithoutEmail = { ...mockJob, description: "Vaga sem contato por e-mail." };
    const support = await emailAdapter.checkSupport(jobWithoutEmail);
    expect(support.supported).toBe(false);
    expect(support.reason).toContain("recrutador");

    const validation = await emailAdapter.validateRequirements(jobWithoutEmail, mockProfile, mockMatch);
    expect(validation.valid).toBe(false);

    const supportWithEmail = await emailAdapter.checkSupport(mockJob);
    expect(supportWithEmail.supported).toBe(true);

    const result = await emailAdapter.submit(mockJob, mockProfile, mockMatch, {
      adapted_resume_id: null,
      cover_letter: null,
      additional_files: [],
    });
    expect(result.result).toBe("submitted");
    expect(result.external_application_id).toBe("msg_fake");
    expect(sent).toHaveLength(1);
    expect(sent[0].idempotencyKey).toBeTruthy();

    await emailAdapter.submit(mockJob, mockProfile, mockMatch, {
      adapted_resume_id: null,
      cover_letter: null,
      additional_files: [],
    });
    expect(sent[1].idempotencyKey).toBe(sent[0].idempotencyKey);
  });
});

describe("NoOpEmailProvider", () => {
  it("should report not configured", () => {
    expect(noopEmailProvider.isConfigured()).toBe(false);
  });

  it("should NOT send emails - returns failed result", async () => {
    const result = await noopEmailProvider.sendEmail({
      to: "test@example.com",
      subject: "Test",
      body: "Test body",
      attachments: [],
    });

    expect(result.success).toBe(false);
    expect(result.result).toBe("failed");
    expect(result.external_id).toBeNull();
    expect(result.confirmation_type).toBe("none");
  });
});
