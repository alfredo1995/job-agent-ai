"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const supabase = useMemo(() => {
    if (
      typeof window === "undefined" ||
      !process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    ) {
      return null;
    }
    return createClient();
  }, []);

  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supabase) {
      queueMicrotask(() => setAuthenticated(false));
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        setAuthenticated(true);
        router.push("/");
      } else {
        setAuthenticated(false);
      }
    });
  }, [supabase, router]);

  async function signIn() {
    setError("");
    setMessage("");
    if (!supabase) {
      setError("Configure NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    setAuthenticated(true);
    router.push("/");
  }

  async function signUp() {
    setError("");
    setMessage("");
    if (!supabase) {
      setError("Configure NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.auth.signUp({ email, password });
    setBusy(false);
    if (error) {
      const alreadyExists =
        error.code === "user_already_exists" ||
        /already|registrad|cadastrad/i.test(error.message);
      setError(
        alreadyExists
          ? "Já existe uma conta com este e-mail. Faça login ou use a opção 'Esqueci a senha'."
          : error.message,
      );
      return;
    }
    if (data.session) {
      setAuthenticated(true);
      router.push("/");
      return;
    }
    setMessage(
      "Conta criada. Confirmação de e-mail pendente: verifique sua caixa de entrada e clique no link de confirmação para ativar o acesso.",
    );
  }

  async function signOut() {
    setError("");
    setMessage("");
    if (!supabase) {
      setError("Configure NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");
      return;
    }
    const { error } = await supabase.auth.signOut();
    if (error) {
      setError(error.message);
      return;
    }
    setAuthenticated(false);
    setMode("signin");
  }

  if (authenticated === null) {
    return <main className="min-h-screen bg-slate-950 text-slate-100" />;
  }

  if (authenticated) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 text-slate-100">
        <section className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-sky-400">Job Agent AI</p>
          <h1 className="mt-2 text-3xl font-bold">Sessão ativa</h1>
          <p className="mt-4 text-sm text-slate-400">Você já está autenticado.</p>
          <div className="mt-6 flex gap-3">
            <button
              onClick={() => router.push("/")}
              className="rounded-lg bg-sky-500 px-4 py-3 font-semibold text-slate-950"
            >
              Ir ao dashboard
            </button>
            <button onClick={signOut} className="rounded-lg border border-slate-700 px-4 py-3">
              Sair
            </button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 text-slate-100">
      <section className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-sky-400">Job Agent AI</p>
        <h1 className="mt-2 text-3xl font-bold">
          {mode === "signin" ? "Acessar conta" : "Criar conta"}
        </h1>

        {error && (
          <p className="mt-4 rounded-lg border border-rose-900 bg-rose-950/40 px-4 py-3 text-sm text-rose-300">
            {error}
          </p>
        )}
        {message && (
          <p className="mt-4 rounded-lg border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-slate-200">
            {message}
          </p>
        )}

        <label className="mt-6 block text-sm text-slate-300">
          E-mail
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3"
          />
        </label>
        <label className="mt-4 block text-sm text-slate-300">
          Senha
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3"
          />
        </label>

        <div className="mt-6">
          {mode === "signin" ? (
            <button onClick={signIn} disabled={busy} className="w-full rounded-lg bg-sky-500 px-4 py-3 font-semibold text-slate-950 disabled:opacity-50">
              {busy ? "Entrando..." : "Entrar"}
            </button>
          ) : (
            <button onClick={signUp} disabled={busy} className="w-full rounded-lg bg-sky-500 px-4 py-3 font-semibold text-slate-950 disabled:opacity-50">
              {busy ? "Criando..." : "Criar conta"}
            </button>
          )}
        </div>

        <p className="mt-5 text-center text-xs text-slate-400">
          {mode === "signin"
            ? "Não tem uma conta? "
            : "Já tem uma conta? "}
          <button
            onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
            className="text-sky-400 hover:underline font-semibold"
          >
            {mode === "signin" ? "Criar conta" : "Entrar"}
          </button>
        </p>

        <p className="mt-3 text-center text-xs text-slate-500">
          O isolamento de dados é garantido por RLS no Supabase.
        </p>
      </section>
    </main>
  );
}
