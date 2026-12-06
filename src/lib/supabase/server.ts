import { createServerClient } from "@supabase/ssr";

export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !publishableKey) {
    throw new Error("Configuração do Supabase ausente.");
  }

  return createServerClient(url, publishableKey, {
    cookies: {
      getAll: () => [],
      setAll: () => undefined,
    },
  });
}
