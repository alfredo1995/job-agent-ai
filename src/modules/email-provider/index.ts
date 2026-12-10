export interface EmailProviderConfig {
  provider: string;
  from_email: string;
  from_name: string;
  api_key?: string;
  smtp_host?: string;
  smtp_port?: number;
  smtp_user?: string;
  smtp_pass?: string;
}

export interface EmailMessage {
  to: string;
  subject: string;
  body: string;
  attachments: Array<{ name: string; content: string; mime_type: string }>;
  // Chave de idempotência estável para o envio (proteção contra duplicação
  // em retries do Inngest). Se omitida, o provedor deriva uma do conteúdo.
  idempotencyKey?: string;
}

export interface EmailSendResult {
  success: boolean;
  external_id: string | null;
  confirmation_type: "email" | "web_response" | "api_response" | "manual" | "none";
  evidence: Record<string, unknown>;
  result: "submitted" | "confirmation_pending" | "failed" | "manual_action_required";
  failure_reason: string | null;
}

export interface EmailProvider {
  id: string;
  name: string;
  isConfigured(): boolean;
  sendEmail(message: EmailMessage): Promise<EmailSendResult>;
}

export class EmailProviderRegistry {
  private providers: Map<string, EmailProvider> = new Map();
  private defaultProviderId: string | null = null;

  register(provider: EmailProvider, setAsDefault = false): void {
    this.providers.set(provider.id, provider);
    if (setAsDefault || !this.defaultProviderId) {
      this.defaultProviderId = provider.id;
    }
  }

  get(id: string): EmailProvider | undefined {
    return this.providers.get(id);
  }

  getDefault(): EmailProvider | null {
    if (!this.defaultProviderId) return null;
    return this.providers.get(this.defaultProviderId) ?? null;
  }

  list(): EmailProvider[] {
    return Array.from(this.providers.values());
  }
}

export const emailProviderRegistry = new EmailProviderRegistry();

export class NoOpEmailProvider implements EmailProvider {
  id = "noop";
  name = "Nenhum provedor";

  isConfigured(): boolean {
    return false;
  }

  async sendEmail(_message: EmailMessage): Promise<EmailSendResult> {
    return {
      success: false,
      external_id: null,
      confirmation_type: "none",
      evidence: {
        reason: "Nenhum provedor de e-mail configurado. Configure um provedor (SMTP, Resend, SendGrid) para ativar envio de e-mails.",
      },
      result: "failed",
      failure_reason: "Nenhum provedor de e-mail configurado.",
    };
  }
}

export const noopEmailProvider = new NoOpEmailProvider();
