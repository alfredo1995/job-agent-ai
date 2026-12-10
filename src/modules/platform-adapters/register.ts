import { platformAdapterRegistry } from "./index";
import { manualAdapter } from "./manual-adapter";
import { emailAdapter } from "./email-adapter";
import { webFormAdapter } from "./web-form-adapter";
import { emailProviderRegistry, noopEmailProvider } from "@/modules/email-provider";
import { resendEmailProvider } from "@/modules/email-provider/resend";

// Provedor de e-mail: Resend quando configurado (RESEND_API_KEY +
// RESEND_FROM_EMAIL), caso contrário NoOp (não envia e-mails reais).
if (resendEmailProvider.isConfigured()) {
  emailProviderRegistry.register(resendEmailProvider, true);
} else {
  emailProviderRegistry.register(noopEmailProvider, true);
}

// Registrar adapters de plataforma
platformAdapterRegistry.register(manualAdapter);
platformAdapterRegistry.register(emailAdapter);
platformAdapterRegistry.register(webFormAdapter);
