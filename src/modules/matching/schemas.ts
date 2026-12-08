import { z } from "zod";
import { jobSchema } from "@/modules/job-discovery/schemas";
import { resumeProfileSchema } from "@/modules/resume-intelligence/schemas";

export const matchingCriterionStatusSchema = z.enum([
  "met",
  "partial",
  "not_identified",
  "not_met",
]);

export const matchingCriterionBreakdownSchema = z.object({
  criterion: z.string().min(1).max(100),
  weight: z.number().min(0).max(100),
  score: z.number().min(0).max(100),
  status: matchingCriterionStatusSchema,
  evidence: z.string().min(1).max(500),
});

export type MatchingCriterionStatus = z.infer<typeof matchingCriterionStatusSchema>;
export type MatchingCriterionBreakdown = z.infer<typeof matchingCriterionBreakdownSchema>;

export const matchResultSchema = z.object({
  job: jobSchema,
  score: z.number().min(0).max(100),
  breakdown: z.array(matchingCriterionBreakdownSchema),
  compatible_skills: z.array(z.string()).default([]),
  relevant_experiences: z.array(z.string()).default([]),
  met_requirements: z.array(z.string()).default([]),
  unmet_requirements: z.array(z.string()).default([]),
  gaps: z.array(z.string()).default([]),
  justification: z.string().min(1).max(1000),
});

export type MatchResult = z.infer<typeof matchResultSchema>;

export const matchingConfigSchema = z.object({
  technical_skills_weight: z.number().min(0).max(100).default(30),
  experience_weight: z.number().min(0).max(100).default(25),
  education_weight: z.number().min(0).max(100).default(15),
  certifications_weight: z.number().min(0).max(100).default(10),
  languages_weight: z.number().min(0).max(100).default(10),
  location_weight: z.number().min(0).max(100).default(5),
  work_mode_weight: z.number().min(0).max(100).default(5),
  semantic_analysis_enabled: z.boolean().default(true),
  max_jobs_to_evaluate: z.number().int().positive().max(500).default(100),
});

export type MatchingConfig = z.infer<typeof matchingConfigSchema>;

export const defaultMatchingConfig: MatchingConfig = {
  technical_skills_weight: 30,
  experience_weight: 25,
  education_weight: 15,
  certifications_weight: 10,
  languages_weight: 10,
  location_weight: 5,
  work_mode_weight: 5,
  semantic_analysis_enabled: true,
  max_jobs_to_evaluate: 100,
};

export function validateMatchingConfig(
  config: Partial<MatchingConfig> | undefined,
): MatchingConfig {
  const merged = { ...defaultMatchingConfig, ...config };
  const total =
    merged.technical_skills_weight +
    merged.experience_weight +
    merged.education_weight +
    merged.certifications_weight +
    merged.languages_weight +
    merged.location_weight +
    merged.work_mode_weight;

  if (total !== 100) {
    throw new Error(
      `A soma dos pesos deve ser 100, atual: ${total}.`,
    );
  }

  return merged;
}
