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
import {
  analyzeJobPage,
  selectApplicationForm,
  mapFieldsToProfile,
  missingRequiredFields,
  buildUrlEncodedPayload,
  interpretSubmissionResponse,
} from "./form-engine";

const SUBMIT_TIMEOUT_MS = 20_000;

export class WebFormAdapter implements PlatformAdapter {
  id: PlatformAdapterId = "web_form";
  name = "Formulário web";

  async checkSupport(_job: Job): Promise<PlatformSupport> {
    // Suporte é condicional: a análise real acontece em submit().
    // Retornamos supported=true para que o adapter seja tentado; se a página
    // exigir CAPTCHA/login/JS, submit() retorna manual_action_required.
    return { supported: true };
  }

  async validateRequirements(_job: Job, _profile: ResumeProfile, _match: MatchResult): Promise<ValidationResult> {
    return {
      valid: true,
      missing_requirements: [],
      warnings: [
        "O envio depende da estrutura do formulário da página. Campos sem dado real no currículo (e-mail, telefone, upload de arquivo) exigem ação manual.",
      ],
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
    profile: ResumeProfile,
    _match: MatchResult,
    _documents: PreparedDocuments,
  ): Promise<SubmissionResult> {
    const base: Omit<SubmissionResult, "result" | "failure_reason" | "confirmation_evidence"> = {
      platform: "web_form",
      job_url: job.source_url,
      submitted_at: new Date().toISOString(),
      submission_method: "web_form",
      external_application_id: null,
      confirmation_type: "none",
    };

    const manual = (reason: string, evidence: Record<string, unknown>): SubmissionResult => ({
      ...base,
      result: "manual_action_required",
      failure_reason: reason,
      confirmation_evidence: evidence,
    });

    // 1. Baixar e analisar a página da vaga
    const analysis = await analyzeJobPage(job.source_url);

    if (!analysis.fetched) {
      return {
        ...base,
        result: "failed",
        failure_reason: `Não foi possível acessar a página da vaga: ${analysis.fetch_error}`,
        confirmation_evidence: { fetch_error: analysis.fetch_error },
      };
    }

    // 2. Bloqueios: CAPTCHA/autenticação — nunca contornar
    if (analysis.blockers.length > 0) {
      return manual(
        `Página exige ${analysis.blockers.join(", ")}. Automação não contorna proteções.`,
        { blockers: analysis.blockers, forms_found: analysis.forms.length },
      );
    }

    // 3. SPA sem formulário no HTML → precisa de navegador (indisponível no Worker)
    if (analysis.forms.length === 0) {
      return manual(
        analysis.looks_like_js_app
          ? "Página é uma aplicação JavaScript sem formulário estático. Requer navegador."
          : "Nenhum formulário de candidatura encontrado na página.",
        { forms_found: 0, looks_like_js_app: analysis.looks_like_js_app },
      );
    }

    // 4. Selecionar o formulário mais provável
    const form = selectApplicationForm(analysis.forms);
    if (!form) {
      return manual("Nenhum formulário compatível com candidatura encontrado.", {
        forms_found: analysis.forms.length,
      });
    }

    // 5. Mapear campos para dados reais do perfil
    const mappings = mapFieldsToProfile(form, profile, job);
    const missing = missingRequiredFields(mappings);

    if (missing.length > 0) {
      return manual(
        `Campos obrigatórios sem dado real no perfil: ${missing.map((f) => f.name).join(", ")}.`,
        {
          missing_required: missing.map((f) => ({ name: f.name, type: f.type })),
          mapped_fields: mappings.filter((m) => m.value).map((m) => m.field.name),
          form_action: form.action,
        },
      );
    }

    // 6. Construir payload (somente forms urlencoded GET/POST sem arquivo)
    const payload = buildUrlEncodedPayload(analysis.url, form, mappings);
    if (!payload) {
      return manual(
        "Formulário exige multipart/upload de arquivo.",
        {
          method: form.method,
          enctype: form.enctype,
          has_file_input: form.hasFileInput,
        },
      );
    }

    // 7. Submeter
    let responseStatus: number;
    let responseBody: string;
    try {
      const response = await fetch(payload.url, {
        method: payload.method,
        headers: {
          ...(payload.method === "POST" ? { "Content-Type": payload.contentType } : {}),
          "User-Agent": "JobAgentAI/1.0 (application assistant)",
          Accept: "text/html,application/xhtml+xml,*/*",
        },
        ...(payload.method === "POST" ? { body: payload.body } : {}),
        redirect: "manual",
        signal: AbortSignal.timeout(SUBMIT_TIMEOUT_MS),
      });
      responseStatus = response.status;
      responseBody = (await response.text()).slice(0, 200_000);
    } catch (error) {
      return {
        ...base,
        result: "failed",
        failure_reason: `Falha ao enviar formulário: ${error instanceof Error ? error.message : String(error)}`,
        confirmation_evidence: { submit_error: String(error) },
      };
    }

    // 8. Interpretar resposta — nunca declarar enviado sem evidência
    const interpretation = interpretSubmissionResponse(responseStatus, responseBody);

    return {
      ...base,
      result: interpretation.result,
      failure_reason: interpretation.result === "failed" ? `Servidor rejeitou a candidatura (HTTP ${responseStatus}).` : null,
      confirmation_type: interpretation.result === "submitted" ? "web_response" : "none",
      confirmation_evidence: {
        ...interpretation.evidence,
        form_action: payload.url,
        fields_submitted: payload.method === "GET"
          ? [...new URL(payload.url).searchParams.keys()]
          : [...new URLSearchParams(payload.body).keys()],
        fields_mapped_from_profile: mappings.filter((m) => m.source !== "missing").length,
      },
    };
  }
}

export const webFormAdapter = new WebFormAdapter();
