import { z } from "zod";

const nullableText = z.string().trim().nullable();

export const resumeExperienceSchema = z.object({
  company: nullableText,
  title: nullableText,
  start_date: nullableText,
  end_date: nullableText,
  current: z.boolean(),
  description: nullableText,
  inferred: z.boolean().default(false),
});

export const resumeSkillSchema = z.object({
  name: z.string().trim().min(1),
  category: z.enum(["technical", "behavioral", "specific", "other"]),
  level: z.enum(["beginner", "intermediate", "advanced", "expert"]).nullable(),
  inferred: z.boolean().default(false),
});

export const resumeEducationSchema = z.object({
  institution: nullableText,
  degree: nullableText,
  field: nullableText,
  start_date: nullableText,
  end_date: nullableText,
  inferred: z.boolean().default(false),
});

export const resumeLearningSchema = z.object({
  name: z.string().trim().min(1),
  issuer: nullableText,
  issued_date: nullableText,
  type: z.enum(["course", "certification"]),
  inferred: z.boolean().default(false),
});

export const resumeLanguageSchema = z.object({
  language: z.string().trim().min(1),
  proficiency: nullableText,
  inferred: z.boolean().default(false),
});

export const resumeProfileSchema = z.object({
  name: nullableText,
  professional_summary: nullableText,
  experiences: z.array(resumeExperienceSchema),
  technical_skills: z.array(resumeSkillSchema),
  behavioral_skills: z.array(resumeSkillSchema),
  education: z.array(resumeEducationSchema),
  courses: z.array(resumeLearningSchema),
  certifications: z.array(resumeLearningSchema),
  languages: z.array(resumeLanguageSchema),
  specific_knowledge: z.array(resumeSkillSchema),
  areas_of_expertise: z.array(z.string().trim().min(1)),
  compatible_roles: z.array(z.string().trim().min(1)),
});

export type ResumeProfile = z.infer<typeof resumeProfileSchema>;

export const resumeProfileEditSchema = resumeProfileSchema.partial({
  name: true,
  professional_summary: true,
}).extend({
  experiences: z.array(resumeExperienceSchema).optional(),
  technical_skills: z.array(resumeSkillSchema).optional(),
  behavioral_skills: z.array(resumeSkillSchema).optional(),
  education: z.array(resumeEducationSchema).optional(),
  courses: z.array(resumeLearningSchema).optional(),
  certifications: z.array(resumeLearningSchema).optional(),
  languages: z.array(resumeLanguageSchema).optional(),
  specific_knowledge: z.array(resumeSkillSchema).optional(),
  areas_of_expertise: z.array(z.string().trim().min(1)).optional(),
  compatible_roles: z.array(z.string().trim().min(1)).optional(),
});
