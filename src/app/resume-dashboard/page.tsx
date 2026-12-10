"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { AppNav } from "@/components/app-nav";

type ResumeProfile = {
  name?: string | null;
  professional_summary?: string | null;
  experiences?: unknown[];
  technical_skills?: unknown[];
  behavioral_skills?: unknown[];
  education?: unknown[];
  courses?: unknown[];
  certifications?: unknown[];
  languages?: unknown[];
  specific_knowledge?: unknown[];
  areas_of_expertise?: string[];
  compatible_roles?: string[];
};

type Resume = {
  id: string;
  original_name: string;
  mime_type: string;
  analysis_status: string;
  analysis_error: string | null;
  extracted_text: string | null;
  created_at: string;
  resume_profiles?: Array<{
    structured_profile: ResumeProfile;
  }>;
};

export default function ResumeDashboard() {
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
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [profileText, setProfileText] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function loadResumes() {
    const response = await fetch("/api/resumes");
    if (response.status === 401) {
      setAuthenticated(false);
      return;
    }
    if (!response.ok) {
      setMessage("Não foi possível carregar os currículos.");
      return;
    }
    const payload = await response.json() as { resumes: Resume[] };
    setResumes(payload.resumes);
  }

  useEffect(() => {
    if (!supabase) {
      queueMicrotask(() => setAuthenticated(false));
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        setAuthenticated(true);
        fetch("/api/resumes")
          .then((response) => response.json())
          .then((payload: { resumes?: Resume[] }) => {
            setResumes(payload.resumes ?? []);
          });
      } else {
        setAuthenticated(false);
      }
    });
  }, [supabase]);

  function selectResume(resume: Resume) {
    setSelectedId(resume.id);
    const profile = resume.resume_profiles?.[0]?.structured_profile;
    setProfileText(profile ? JSON.stringify(profile, null, 2) : "");
  }

  async function signIn() {
    setAuthError("");
    if (!supabase) {
      setAuthError("Configure NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");
      return;
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setAuthError(error.message);
      return;
    }
    setAuthenticated(true);
    await loadResumes();
  }

  async function signUp() {
    setAuthError("");
    if (!supabase) {
      setAuthError("Configure NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.auth.signUp({ email, password });
    setBusy(false);
    if (error) {
      const alreadyExists =
        error.code === "user_already_exists" ||
        /already|registrad|cadastrad/i.test(error.message);
      setAuthError(
        alreadyExists
          ? "Já existe uma conta com este e-mail. Faça login."
          : error.message,
      );
      return;
    }
    if (data.session) {
      setAuthenticated(true);
      await loadResumes();
      return;
    }
    setAuthError(
      "Conta criada. Confirmação de e-mail pendente: verifique sua caixa de entrada e clique no link de confirmação.",
    );
  }

  async function signOut() {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setAuthenticated(false);
    setResumes([]);
  }

  async function uploadResume(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setMessage("");
    const form = new FormData();
    form.set("file", file);
    const response = await fetch("/api/resumes", { method: "POST", body: form });
    const payload = await response.json();
    if (!response.ok) {
      setMessage(payload.error ?? "Falha no upload.");
    } else {
      setMessage("Currículo enviado com sucesso.");
      await loadResumes();
      setSelectedId(payload.resume.id);
      await processResume(payload.resume.id);
      return;
    }
    setBusy(false);
  }

  async function processResume(id: string) {
    setBusy(true);
    setMessage("Extraindo texto e processando currículo...");
    const response = await fetch(`/api/resumes/${id}/process`, { method: "POST" });
    const payload = await response.json();
    if (!response.ok) {
      setMessage(payload.error ?? "Falha no processamento.");
    } else if (payload.status === "needs_configuration") {
      setMessage(payload.message);
    } else {
      setMessage("Currículo processado com sucesso.");
    }
    await loadResumes();
    setBusy(false);
  }

  async function saveProfile(id: string) {
    setBusy(true);
    setMessage("");
    try {
      const profile = JSON.parse(profileText);
      const response = await fetch(`/api/resumes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      const payload = await response.json();
      if (!response.ok) {
        setMessage(payload.error ?? "Falha ao salvar.");
      } else {
        setMessage("Perfil atualizado.");
        await loadResumes();
      }
    } catch {
      setMessage("O perfil precisa conter JSON válido.");
    }
    setBusy(false);
  }

  async function deleteResume(id: string) {
    setBusy(true);
    const response = await fetch(`/api/resumes/${id}`, { method: "DELETE" });
    if (response.ok) {
      setSelectedId(null);
      setMessage("Currículo excluído.");
      await loadResumes();
    } else {
      setMessage("Falha ao excluir.");
    }
    setBusy(false);
  }

  if (authenticated === null) {
    return <main className="min-h-screen bg-slate-950 text-slate-100" />;
  }

  if (!authenticated) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 text-slate-100">
        <section className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-sky-400">Job Agent AI</p>
          <h1 className="mt-2 text-3xl font-bold">Acessar currículo</h1>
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
          {authError && <p className="mt-4 text-sm text-rose-400">{authError}</p>}
          <div className="mt-6 flex gap-3">
            <button onClick={signIn} className="rounded-lg bg-sky-500 px-4 py-3 font-semibold text-slate-950">
              Entrar
            </button>
            <button onClick={signUp} className="rounded-lg border border-slate-700 px-4 py-3">
              Criar conta
            </button>
          </div>
        </section>
      </main>
    );
  }

  const selected = resumes.find((item) => item.id === selectedId);
  const profile = selected?.resume_profiles?.[0]?.structured_profile;

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-10 text-slate-100">
      <div className="mx-auto max-w-6xl">
        <AppNav />
        <header className="flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-sky-400">Etapa 2</p>
            <h1 className="mt-2 text-3xl font-bold">Currículo inteligente</h1>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/opportunities"
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:text-slate-100"
            >
              Oportunidades
            </a>
            <button onClick={signOut} className="rounded-lg border border-slate-700 px-4 py-2 text-sm">
              Sair
            </button>
          </div>
        </header>

        {message && (
          <p className="mt-6 rounded-lg border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-slate-200">
            {message}
          </p>
        )}

        <section className="mt-8 grid gap-6 lg:grid-cols-[280px_1fr]">
          <aside className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <label className="block cursor-pointer rounded-lg border border-dashed border-sky-500 px-4 py-5 text-center text-sm">
              <input
                type="file"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                className="hidden"
                onChange={(event) => void uploadResume(event.target.files?.[0])}
                disabled={busy}
              />
              {busy ? "Processando..." : "Enviar PDF ou DOCX"}
            </label>
            <div className="mt-4 space-y-2">
              {resumes.map((resume) => (
                <button
                  key={resume.id}
                  onClick={() => selectResume(resume)}
                  className={`w-full rounded-lg border px-3 py-3 text-left ${
                    selectedId === resume.id
                      ? "border-sky-500 bg-sky-500/10"
                      : "border-slate-800"
                  }`}
                >
                  <span className="block truncate text-sm font-semibold">{resume.original_name}</span>
                  <span className="mt-1 block text-xs text-slate-400">{resume.analysis_status}</span>
                </button>
              ))}
            </div>
          </aside>

          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
            {!selected ? (
              <p className="text-sm text-slate-400">Envie ou selecione um currículo.</p>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold">{selected.original_name}</h2>
                    <p className="mt-1 text-sm text-slate-400">
                      Status: {selected.analysis_status}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <a
                      href={`/api/resumes/${selected.id}/download`}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg border border-slate-700 px-3 py-2 text-sm"
                    >
                      Abrir documento
                    </a>
                    <button
                      onClick={() => void processResume(selected.id)}
                      disabled={busy}
                      className="rounded-lg bg-sky-500 px-3 py-2 text-sm font-semibold text-slate-950"
                    >
                      Reprocessar
                    </button>
                    <button
                      onClick={() => void deleteResume(selected.id)}
                      disabled={busy}
                      className="rounded-lg border border-rose-700 px-3 py-2 text-sm text-rose-300"
                    >
                      Excluir
                    </button>
                  </div>
                </div>

                {selected.analysis_error && (
                  <p className="mt-4 rounded-lg border border-rose-900 bg-rose-950/40 px-4 py-3 text-sm text-rose-300">
                    {selected.analysis_error}
                  </p>
                )}

                {profile ? (
                  <div className="mt-6">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-lg border border-slate-800 p-4">
                        <span className="text-xs text-slate-400">Nome</span>
                        <p className="mt-1 font-semibold">{profile.name ?? "Não identificado"}</p>
                      </div>
                      <div className="rounded-lg border border-slate-800 p-4">
                        <span className="text-xs text-slate-400">Resumo profissional</span>
                        <p className="mt-1 text-sm text-slate-300">
                          {profile.professional_summary ?? "Não identificado"}
                        </p>
                      </div>
                    </div>
                    <label className="mt-6 block text-sm font-semibold">
                      Perfil extraído e editável
                      <textarea
                        value={profileText}
                        onChange={(event) => setProfileText(event.target.value)}
                        rows={24}
                        className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 p-4 font-mono text-xs"
                      />
                    </label>
                    <button
                      onClick={() => void saveProfile(selected.id)}
                      disabled={busy}
                      className="mt-3 rounded-lg bg-emerald-500 px-4 py-3 font-semibold text-slate-950"
                    >
                      Salvar alterações
                    </button>
                  </div>
                ) : (
                  <p className="mt-6 text-sm text-slate-400">
                    O perfil ainda não foi interpretado. Reprocessar quando o Groq estiver configurado.
                  </p>
                )}
              </>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
