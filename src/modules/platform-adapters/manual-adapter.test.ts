import { describe, expect, it } from "vitest";
import { manualAdapter } from "./manual-adapter";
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
  description: "We are looking for a React developer.",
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
  justification: "Boa compatibilidade com React.",
};

describe("ManualAdapter", () => {
  it("should always report support (available for manual action)", async () => {
    const support = await manualAdapter.checkSupport(mockJob);
    expect(support.supported).toBe(true);
    expect(support.reason).toContain("ação manual");
  });

  it("should NOT simulate a submission - returns manual_action_required", async () => {
    const result = await manualAdapter.submit(mockJob, mockProfile, mockMatch, {
      adapted_resume_id: null,
      cover_letter: null,
      additional_files: [],
    });

    expect(result.result).toBe("manual_action_required");
    expect(result.confirmation_type).toBe("manual");
    expect(result.external_application_id).toBeNull();
    expect(result.confirmation_evidence.message).toContain("não submetida automaticamente");
  });

  it("should validate requirements as valid (manual adapter has no automated requirements)", async () => {
    const validation = await manualAdapter.validateRequirements(mockJob, mockProfile, mockMatch);
    expect(validation.valid).toBe(true);
  });
});
