import { platformAdapterRegistry } from "./index";
import { manualAdapter } from "./manual-adapter";
import { emailAdapter } from "./email-adapter";
import { webFormAdapter } from "./web-form-adapter";
import { emailProviderRegistry, noopEmailProvider } from "@/modules/email-provider";

// Registrar provedor de e-mail NoOp como padrão (não envia e-mails reais)
emailProviderRegistry.register(noopEmailProvider, true);

// Registrar adapters de plataforma
platformAdapterRegistry.register(manualAdapter);
platformAdapterRegistry.register(emailAdapter);
platformAdapterRegistry.register(webFormAdapter);
