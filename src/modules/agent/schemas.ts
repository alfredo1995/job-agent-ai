import { z } from "zod";

export const agentConfigSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  desired_roles: z.array(z.string()).default([]),
  desired_areas: z.array(z.string()).default([]),
  seniority: z.array(z.string()).default([]),
  locations: z.array(z.string()).default([]),
  work_modes: z.array(z.enum(["remote", "hybrid", "on_site"])).default([]),
  contract_types: z.array(z.string()).default([]),
  salary_min: z.number().nonnegative().nullable(),
  salary_currency: z.string().min(3).max(3).nullable(),
  languages_required: z.array(z.string()).default([]),
  restrictions: z.string().nullable(),
  min_match_score: z.number().min(0).max(100).default(70),
  discovery_frequency_minutes: z.number().int().positive().min(15).default(60),
  max_applications_per_day: z.number().int().nonnegative().default(5),
  max_emails_per_day: z.number().int().nonnegative().default(5),
  auto_apply_enabled: z.boolean().default(false),
  auto_email_enabled: z.boolean().default(false),
  agent_active: z.boolean().default(false),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});

export type AgentConfig = z.infer<typeof agentConfigSchema>;

export const createAgentConfigSchema = z.object({
  desired_roles: z.array(z.string()).default([]),
  desired_areas: z.array(z.string()).default([]),
  seniority: z.array(z.string()).default([]),
  locations: z.array(z.string()).default([]),
  work_modes: z.array(z.enum(["remote", "hybrid", "on_site"])).default([]),
  contract_types: z.array(z.string()).default([]),
  salary_min: z.number().nonnegative().nullable().default(null),
  salary_currency: z.string().min(3).max(3).nullable().default(null),
  languages_required: z.array(z.string()).default([]),
  restrictions: z.string().nullable().default(null),
  min_match_score: z.number().min(0).max(100).default(70),
  discovery_frequency_minutes: z.number().int().positive().min(15).default(60),
  max_applications_per_day: z.number().int().nonnegative().default(5),
  max_emails_per_day: z.number().int().nonnegative().default(5),
  auto_apply_enabled: z.boolean().default(false),
  auto_email_enabled: z.boolean().default(false),
  agent_active: z.boolean().default(false),
});

export type CreateAgentConfigInput = z.infer<typeof createAgentConfigSchema>;

export const updateAgentConfigSchema = z.object({
  desired_roles: z.array(z.string()).optional(),
  desired_areas: z.array(z.string()).optional(),
  seniority: z.array(z.string()).optional(),
  locations: z.array(z.string()).optional(),
  work_modes: z.array(z.enum(["remote", "hybrid", "on_site"])).optional(),
  contract_types: z.array(z.string()).optional(),
  salary_min: z.number().nonnegative().nullable().optional(),
  salary_currency: z.string().min(3).max(3).nullable().optional(),
  languages_required: z.array(z.string()).optional(),
  restrictions: z.string().nullable().optional(),
  min_match_score: z.number().min(0).max(100).optional(),
  discovery_frequency_minutes: z.number().int().positive().min(15).optional(),
  max_applications_per_day: z.number().int().nonnegative().optional(),
  max_emails_per_day: z.number().int().nonnegative().optional(),
  auto_apply_enabled: z.boolean().optional(),
  auto_email_enabled: z.boolean().optional(),
  agent_active: z.boolean().optional(),
});

export type UpdateAgentConfigInput = z.infer<typeof updateAgentConfigSchema>;

export const agentExecutionSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  execution_type: z.enum(["discovery", "matching", "application", "email", "recovery"]),
  status: z.enum(["queued", "processing", "completed", "failed", "paused"]),
  jobs_discovered: z.number().int().nonnegative(),
  jobs_matched: z.number().int().nonnegative(),
  applications_created: z.number().int().nonnegative(),
  applications_sent: z.number().int().nonnegative(),
  emails_sent: z.number().int().nonnegative(),
  errors: z.array(z.string()).default([]),
  started_at: z.string().datetime(),
  completed_at: z.string().datetime().nullable(),
  metadata: z.record(z.string(), z.unknown()).default({}),
});

export type AgentExecution = z.infer<typeof agentExecutionSchema>;

export const recruiterContactSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  job_id: z.string().uuid().nullable(),
  name: z.string().nullable(),
  email: z.string().email(),
  role: z.string().nullable(),
  company: z.string().nullable(),
  source_url: z.string().url().nullable(),
  linkedin_url: z.string().url().nullable(),
  contacted: z.boolean().default(false),
  contacted_at: z.string().datetime().nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});

export type RecruiterContact = z.infer<typeof recruiterContactSchema>;

export const createRecruiterContactSchema = z.object({
  job_id: z.string().uuid().optional().nullable(),
  name: z.string().nullable().default(null),
  email: z.string().email(),
  role: z.string().nullable().default(null),
  company: z.string().nullable().default(null),
  source_url: z.string().url().nullable().default(null),
  linkedin_url: z.string().url().nullable().default(null),
});

export type CreateRecruiterContactInput = z.infer<typeof createRecruiterContactSchema>;

export const emailLogSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  recruiter_contact_id: z.string().uuid().nullable(),
  job_id: z.string().uuid().nullable(),
  recipient_email: z.string().email(),
  subject: z.string().min(1),
  body: z.string().min(1),
  status: z.enum(["sent", "failed", "pending"]),
  provider_response: z.record(z.string(), z.unknown()).default({}),
  error: z.string().nullable(),
  sent_at: z.string().datetime(),
  created_at: z.string().datetime(),
});

export type EmailLog = z.infer<typeof emailLogSchema>;

export const createEmailLogSchema = z.object({
  recruiter_contact_id: z.string().uuid().optional().nullable(),
  job_id: z.string().uuid().optional().nullable(),
  recipient_email: z.string().email(),
  subject: z.string().min(1),
  body: z.string().min(1),
  status: z.enum(["sent", "failed", "pending"]).default("pending"),
  provider_response: z.record(z.string(), z.unknown()).default({}),
  error: z.string().nullable().default(null),
});

export type CreateEmailLogInput = z.infer<typeof createEmailLogSchema>;

export const agentStatusSchema = z.object({
  agent_active: z.boolean(),
  auto_apply_enabled: z.boolean(),
  auto_email_enabled: z.boolean(),
  min_match_score: z.number(),
  max_applications_per_day: z.number(),
  max_emails_per_day: z.number(),
  discovery_frequency_minutes: z.number(),
});

export type AgentStatus = z.infer<typeof agentStatusSchema>;
