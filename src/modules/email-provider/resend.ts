import type {
  EmailProvider,
  EmailMessage,
  EmailSendResult,
} from "./index";

const RESEND_API_URL = "https://api.resend.com/emails";
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_ATTEMPTS = 3;

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

// Chave determinística derivada do conteúdo: retries (nossos ou do
// Inngest) repetem a mesma chave e o Resend deduplica por 24h em vez de
// enviar e-mail duplicado.
function deriveIdempotencyKey(message: EmailMessage): string {
  const base = `${message.to}|${message.subject}|${message.body}`;
  let hash = 5381;
  for (let i = 0; i < base.length; i += 1) {
    hash = ((hash << 5) + hash + base.charCodeAt(i)) | 0;
  }
  return `jobagent-${(hash >>> 0).toString(16)}-${base.length}`;
}

// Resend free tier: 100 e-mails/dia, 3.000/mês — sem cartão de crédito.
// Requer RESEND_API_KEY e um remetente verificado (RESEND_FROM_EMAIL).
// Docs: https://resend.com/docs/api-reference/emails/send-email
export class ResendEmailProvider implements EmailProvider {
  id = "resend";
  name = "Resend";

  isConfigured(): boolean {
    return Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL);
  }

  async sendEmail(message: EmailMessage): Promise<EmailSendResult> {
    const apiKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.RESEND_FROM_EMAIL;
    const fromName = process.env.RESEND_FROM_NAME ?? "Job Agent AI";

    if (!apiKey || !fromEmail) {
      return {
        success: false,
        external_id: null,
        confirmation_type: "none",
        evidence: { reason: "RESEND_API_KEY ou RESEND_FROM_EMAIL não configurados." },
        result: "failed",
        failure_reason: "Provedor Resend não configurado.",
      };
    }

    // Validação básica de destinatário (evita envios para endereços inválidos)
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    if (!emailRegex.test(message.to)) {
      return {
        success: false,
        external_id: null,
        confirmation_type: "none",
        evidence: { recipient: message.to },
        result: "failed",
        failure_reason: "Endereço de destinatário inválido.",
      };
    }

    // Anexos só são incluídos se tiverem conteúdo real (base64).
    // O email-adapter atual não produz binários — anexos vazios são descartados.
    const attachments = message.attachments
      .filter((a) => a.content && a.content.length > 0)
      .map((a) => ({
        filename: a.name,
        content: a.content,
      }));

    const payload: Record<string, unknown> = {
      from: `${fromName} <${fromEmail}>`,
      to: [message.to],
      subject: message.subject,
      text: message.body,
    };
    if (attachments.length > 0) {
      payload.attachments = attachments;
    }

    const idempotencyKey = message.idempotencyKey ?? deriveIdempotencyKey(message);

    // Retry apenas em falhas transitórias (429/5xx/rede) — seguro porque
    // toda tentativa reutiliza a mesma Idempotency-Key.
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      try {
        const response = await fetch(RESEND_API_URL, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });

        const responseBody = await response.text();

        if (!response.ok) {
          const retryable = response.status === 429 || response.status >= 500;
          if (retryable && attempt < MAX_ATTEMPTS - 1) {
            await sleep(300 * 2 ** attempt);
            continue;
          }
          return {
            success: false,
            external_id: null,
            confirmation_type: "none",
            evidence: {
              http_status: response.status,
              provider_response: responseBody.slice(0, 1000),
              recipient: message.to,
              attempts: attempt + 1,
              idempotency_key: idempotencyKey,
            },
            result: "failed",
            failure_reason: `Resend HTTP ${response.status}: ${responseBody.slice(0, 200)}`,
          };
        }

        let externalId: string | null = null;
        try {
          const parsed = JSON.parse(responseBody) as { id?: string };
          externalId = parsed.id ?? null;
        } catch {
          // resposta sem id — ainda é sucesso HTTP
        }

        return {
          success: true,
          external_id: externalId,
          confirmation_type: "api_response",
          evidence: {
            provider: "resend",
            message_id: externalId,
            recipient: message.to,
            http_status: response.status,
            attempts: attempt + 1,
            idempotency_key: idempotencyKey,
          },
          result: "submitted",
          failure_reason: null,
        };
      } catch (error) {
        if (attempt < MAX_ATTEMPTS - 1) {
          await sleep(300 * 2 ** attempt);
          continue;
        }
        return {
          success: false,
          external_id: null,
          confirmation_type: "none",
          evidence: {
            provider: "resend",
            recipient: message.to,
            attempts: attempt + 1,
            idempotency_key: idempotencyKey,
            error: error instanceof Error ? error.message : String(error),
          },
          result: "failed",
          failure_reason: `Falha de rede ao enviar via Resend: ${error instanceof Error ? error.message : String(error)}`,
        };
      }
    }

    return {
      success: false,
      external_id: null,
      confirmation_type: "none",
      evidence: { provider: "resend", recipient: message.to, idempotency_key: idempotencyKey },
      result: "failed",
      failure_reason: "Falha ao enviar via Resend após retries.",
    };
  }
}

export const resendEmailProvider = new ResendEmailProvider();
