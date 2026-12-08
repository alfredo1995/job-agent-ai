import type { ApplicationStatus } from "@/modules/applications/schemas";

export type ApplicationState =
  | "discovered"
  | "analyzed"
  | "qualified"
  | "prepared"
  | "submitting"
  | "interested"
  | "preparing"
  | "submitted"
  | "confirmation_pending"
  | "reviewing"
  | "interview_scheduled"
  | "interviewing"
  | "approved"
  | "rejected"
  | "cancelled"
  | "no_response"
  | "manual_action_required"
  | "failed";

export interface StateTransition {
  from: ApplicationState[];
  to: ApplicationState;
  allowed: boolean;
  reason?: string;
}

// Transições válidas do ciclo de candidatura autônoma
const VALID_TRANSITIONS: Record<ApplicationState, ApplicationState[]> = {
  discovered: ["analyzed", "failed", "manual_action_required"],
  analyzed: ["qualified", "failed", "manual_action_required"],
  qualified: ["prepared", "failed", "manual_action_required"],
  prepared: ["submitting", "failed", "manual_action_required"],
  submitting: ["submitted", "confirmation_pending", "failed", "manual_action_required"],
  interested: ["preparing", "submitted", "reviewing", "rejected", "cancelled", "no_response", "failed"],
  preparing: ["submitting", "submitted", "reviewing", "rejected", "cancelled", "no_response", "failed"],
  submitted: ["confirmation_pending", "reviewing", "interview_scheduled", "rejected", "cancelled", "no_response"],
  confirmation_pending: ["submitted", "reviewing", "rejected", "cancelled", "no_response", "failed"],
  reviewing: ["interview_scheduled", "rejected", "cancelled", "no_response"],
  interview_scheduled: ["interviewing", "rejected", "cancelled", "no_response"],
  interviewing: ["approved", "rejected", "cancelled", "no_response"],
  approved: [],
  rejected: [],
  cancelled: [],
  no_response: [],
  manual_action_required: ["prepared", "submitting", "failed"],
  failed: ["discovered", "analyzed", "qualified", "prepared", "manual_action_required"],
};

export function canTransition(from: ApplicationStatus, to: ApplicationStatus): boolean {
  const allowedTargets = VALID_TRANSITIONS[from as ApplicationState];
  if (!allowedTargets) return false;
  return allowedTargets.includes(to as ApplicationState);
}

export function getValidTransitions(from: ApplicationStatus): ApplicationStatus[] {
  const allowedTargets = VALID_TRANSITIONS[from as ApplicationState];
  if (!allowedTargets) return [];
  return allowedTargets as ApplicationStatus[];
}

export function isTerminalState(status: ApplicationStatus): boolean {
  return ["approved", "rejected", "cancelled", "no_response"].includes(status);
}

export function isAutonomousState(status: ApplicationStatus): boolean {
  return [
    "discovered",
    "analyzed",
    "qualified",
    "prepared",
    "submitting",
    "submitted",
    "confirmation_pending",
    "manual_action_required",
    "failed",
  ].includes(status);
}

export function requiresManualAction(status: ApplicationStatus): boolean {
  return status === "manual_action_required";
}

export function isConfirmedSubmission(status: ApplicationStatus): boolean {
  return status === "submitted";
}

export const STATE_LABELS: Record<ApplicationStatus, string> = {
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
