import { z } from "zod";

export const applicationStatusSchema = z.enum([
  "discovered",
  "analyzed",
  "qualified",
  "prepared",
  "submitting",
  "interested",
  "preparing",
  "submitted",
  "confirmation_pending",
  "reviewing",
  "interview_scheduled",
  "interviewing",
  "approved",
  "rejected",
  "cancelled",
  "no_response",
  "manual_action_required",
  "failed",
]);

export type ApplicationStatus = z.infer<typeof applicationStatusSchema>;

export const applicationWorkModeSchema = z.enum([
  "remote",
  "hybrid",
  "on_site",
  "unspecified",
]);

export type ApplicationWorkMode = z.infer<typeof applicationWorkModeSchema>;

export const applicationMethodSchema = z.enum([
  "website",
  "email",
  "linkedin",
  "referral",
  "agency",
  "manual",
  "web_form",
  "other",
]);

export type ApplicationMethod = z.infer<typeof applicationMethodSchema>;

export const applicationSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  job_id: z.string().uuid().nullable(),
  title: z.string().min(1).max(500),
  company: z.string().min(1).max(255),
  city: z.string().max(255).nullable(),
  state: z.string().max(255).nullable(),
  country: z.string().max(255).nullable(),
  work_mode: applicationWorkModeSchema.nullable(),
  source_url: z.string().url().nullable(),
  match_score: z.number().min(0).max(100).nullable(),
  // z.string() (não .datetime()): o PostgREST pode retornar timestamps
  // como "2026-12-10 08:51:57+00", que .datetime() rejeita — mesmo motivo
  // da correção em job-discovery/agent schemas (Etapa 9/10).
  application_date: z.string(),
  application_method: applicationMethodSchema.nullable(),
  status: applicationStatusSchema,
  notes: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type Application = z.infer<typeof applicationSchema>;

export const createApplicationSchema = z.object({
  job_id: z.string().uuid().optional().nullable(),
  title: z.string().min(1).max(500),
  company: z.string().min(1).max(255),
  city: z.string().max(255).optional().nullable(),
  state: z.string().max(255).optional().nullable(),
  country: z.string().max(255).optional().nullable(),
  work_mode: applicationWorkModeSchema.optional().nullable(),
  source_url: z.string().url().optional().nullable(),
  match_score: z.number().min(0).max(100).optional().nullable(),
  application_date: z.string().datetime().optional(),
  application_method: applicationMethodSchema.optional().nullable(),
  status: applicationStatusSchema.optional(),
  notes: z.string().optional().nullable(),
});

export type CreateApplicationInput = z.infer<typeof createApplicationSchema>;

export const updateApplicationSchema = z.object({
  title: z.string().min(1).max(500).optional(),
  company: z.string().min(1).max(255).optional(),
  city: z.string().max(255).optional().nullable(),
  state: z.string().max(255).optional().nullable(),
  country: z.string().max(255).optional().nullable(),
  work_mode: applicationWorkModeSchema.optional().nullable(),
  source_url: z.string().url().optional().nullable(),
  match_score: z.number().min(0).max(100).optional().nullable(),
  application_date: z.string().datetime().optional(),
  application_method: applicationMethodSchema.optional().nullable(),
  status: applicationStatusSchema.optional(),
  notes: z.string().optional().nullable(),
});

export type UpdateApplicationInput = z.infer<typeof updateApplicationSchema>;

export const applicationListQuerySchema = z.object({
  page: z.number().int().positive().default(1),
  limit: z.number().int().positive().max(100).default(20),
  search: z.string().optional(),
  status: z.array(applicationStatusSchema).optional(),
  work_mode: z.array(applicationWorkModeSchema).optional(),
  sort_by: z.enum(["application_date", "match_score", "title", "company", "status", "created_at"]).default("application_date"),
  sort_order: z.enum(["asc", "desc"]).default("desc"),
});

export type ApplicationListQuery = z.infer<typeof applicationListQuerySchema>;

export const applicationStatusLabels: Record<ApplicationStatus, string> = {
  discovered: "Descoberta",
  analyzed: "Analisada",
  qualified: "Qualificada",
  prepared: "Preparada",
  submitting: "Enviando",
  interested: "Interessado",
  preparing: "Preparando candidatura",
  submitted: "Candidatura enviada",
  confirmation_pending: "Confirmação pendente",
  reviewing: "Em análise",
  interview_scheduled: "Entrevista agendada",
  interviewing: "Em entrevista",
  approved: "Aprovado",
  rejected: "Reprovado",
  cancelled: "Cancelado",
  no_response: "Sem retorno",
  manual_action_required: "Ação manual necessária",
  failed: "Falha",
};

export const applicationWorkModeLabels: Record<ApplicationWorkMode, string> = {
  remote: "Remoto",
  hybrid: "Híbrido",
  on_site: "Presencial",
  unspecified: "Não informado",
};

export const applicationMethodLabels: Record<ApplicationMethod, string> = {
  website: "Site da empresa",
  email: "E-mail",
  linkedin: "LinkedIn",
  referral: "Indicação",
  agency: "Consultoria",
  manual: "Ação manual",
  web_form: "Formulário web",
  other: "Outro",
};
