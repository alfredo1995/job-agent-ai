import { describe, expect, it } from "vitest";
import { adaptResumeForJob } from "./resume-adaptation";
import type { ResumeProfile } from "@/modules/resume-intelligence/schemas";
import type { Job } from "@/modules/job-discovery/schemas";

const baseProfile: ResumeProfile = {
  name: "João Silva",
  professional_summary: "Desenvolvedor Full Stack com 5 anos de experiência.",
  experiences: [
    {
      company: "TechCorp",
      title: "Senior Software Engineer",
      start_date: "2020-01-01",
      end_date: null,
      current: true,
      description: "Desenvolvimento de APIs com Node.js e React.",
      inferred: false,
    },
    {
      company: "StartupXYZ",
      title: "Full Stack Developer",
      start_date: "2018-03-01",
      end_date: "2019-12-31",
      current: false,
      description: "Desenvolvimento web com React e Node.js.",
      inferred: false,
    },
  ],
  technical_skills: [
    { name: "TypeScript", category: "technical", level: "expert", inferred: false },
    { name: "Python", category: "technical", level: "intermediate", inferred: false },
    { name: "React", category: "technical", level: "advanced", inferred: false },
  ],
  behavioral_skills: [],
  education: [
    { institution: "Universidade X", degree: "Ciência da Computação", field: "Tecnologia", start_date: null, end_date: null, inferred: false },
  ],
  courses: [],
  certifications: [],
  languages: [{ language: "Português", proficiency: "nativo", inferred: false }],
  specific_knowledge: [],
  areas_of_expertise: ["Desenvolvimento Web"],
  compatible_roles: ["Frontend Developer", "Backend Developer"],
};

const baseJob: Job = {
  id: "job-1",
  source_id: null,
  external_id: "ext-1",
  source_url: "https://example.com/job/1",
  title: "Senior React Developer",
  company: "TechCorp",
  description: "Procuramos desenvolvedor React com TypeScript e Node.js.",
  location: "São Paulo, SP",
  work_mode: "remote",
  employment_type: "full_time",
  salary_text: null,
  salary_min: null,
  salary_max: null,
  salary_currency: null,
  structured_data: { required_skills: ["React", "TypeScript", "Node.js"] },
  published_at: "2026-12-01T10:00:00Z",
  expires_at: null,
  status: "active",
  first_seen_at: "2026-12-01T10:00:00Z",
  last_seen_at: "2026-12-01T10:00:00Z",
  match_score: 85,
  match_reasons: ["React", "TypeScript"],
};

describe("ResumeAdaptation - Zero Invention", () => {
  it("should NOT invent new skills - only reorder existing ones", () => {
    const result = adaptResumeForJob(baseProfile, baseJob);
    const originalSkills = baseProfile.technical_skills.map((s) => s.name).sort();
    const adaptedSkills = result.adaptations.reordered_skills.sort();
    expect(adaptedSkills).toEqual(originalSkills);
  });

  it("should NOT invent new companies or job titles", () => {
    const result = adaptResumeForJob(baseProfile, baseJob);
    const originalTitles = baseProfile.experiences.map((e) => e.title).sort();
    const adaptedTitles = result.adaptations.reordered_experiences.sort();
    expect(adaptedTitles).toEqual(originalTitles);
  });

  it("should NOT alter dates or companies in experiences", () => {
    const result = adaptResumeForJob(baseProfile, baseJob);
    const adaptedProfile = result.profile;
    expect(adaptedProfile.experiences![0].company).toBe("TechCorp");
    expect(adaptedProfile.experiences![0].start_date).toBe("2020-01-01");
    expect(adaptedProfile.experiences![0].title).toBe("Senior Software Engineer");
    expect(adaptedProfile.experiences![1].company).toBe("StartupXYZ");
    expect(adaptedProfile.experiences![1].start_date).toBe("2018-03-01");
  });

  it("should NOT invent education or certifications", () => {
    const result = adaptResumeForJob(baseProfile, baseJob);
    expect(result.profile.education).toEqual(baseProfile.education);
    expect(result.profile.certifications).toEqual(baseProfile.certifications);
  });

  it("should reorder skills by relevance to job keywords", () => {
    const result = adaptResumeForJob(baseProfile, baseJob);
    const firstSkill = result.adaptations.reordered_skills[0];
    expect(["React", "TypeScript"]).toContain(firstSkill);
    const lastSkill = result.adaptations.reordered_skills[result.adaptations.reordered_skills.length - 1];
    expect(lastSkill).toBe("Python");
  });

  it("should generate match notes based only on real data", () => {
    const result = adaptResumeForJob(baseProfile, baseJob);
    expect(result.adaptations.match_notes.length).toBeGreaterThan(0);
    const notesText = result.adaptations.match_notes.join(" ");
    expect(notesText).toContain("React");
    expect(notesText).toContain("TypeScript");
  });

  it("should handle empty profile gracefully", () => {
    const emptyProfile: ResumeProfile = {
      name: "Sem Dados",
      professional_summary: null,
      experiences: [],
      technical_skills: [],
      behavioral_skills: [],
      education: [],
      courses: [],
      certifications: [],
      languages: [],
      specific_knowledge: [],
      areas_of_expertise: [],
      compatible_roles: [],
    };
    const result = adaptResumeForJob(emptyProfile, baseJob);
    expect(result.adaptations.reordered_skills).toEqual([]);
    expect(result.adaptations.reordered_experiences).toEqual([]);
    expect(result.profile.name).toBe("Sem Dados");
  });

  it("should preserve the original profile structure", () => {
    const result = adaptResumeForJob(baseProfile, baseJob);
    expect(result.profile.name).toBe(baseProfile.name);
    expect(result.profile.professional_summary).toBe(baseProfile.professional_summary);
    expect(result.profile.areas_of_expertise).toEqual(baseProfile.areas_of_expertise);
    expect(result.profile.compatible_roles).toEqual(baseProfile.compatible_roles);
  });
});
