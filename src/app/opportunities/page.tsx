"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { AppNav } from "@/components/app-nav";
import { safeHttpUrl } from "@/lib/safe-url";

type Resume = {
  id: string;
  original_name: string;
  mime_type: string;
  analysis_status: string;
  analysis_error: string | null;
  extracted_text: string | null;
  created_at: string;
  resume_profiles?: Array<{
    structured_profile: unknown;
  }>;
};

type MatchCriterion = {
  criterion: string;
  weight: number;
  score: number;
  status: "met" | "partial" | "not_identified" | "not_met";
  evidence: string;
};

type MatchResult = {
  job: {
    id: string;
    title: string;
    company: string | null;
    description: string | null;
    location: string | null;
    work_mode: string | null;
    employment_type: string | null;
    salary_text: string | null;
    salary_min: number | null;
    salary_max: number | null;
    salary_currency: string | null;
    source_url: string;
    published_at: string | null;
    expires_at: string | null;
    status: string;
    match_score: number | null;
    match_reasons: string[];
  };
  score: number;
  breakdown: MatchCriterion[];
  compatible_skills: string[];
  relevant_experiences: string[];
  met_requirements: string[];
  unmet_requirements: string[];
  gaps: string[];
  justification: string;
};

function scoreColor(score: number | null): string {
  if (score === null) return "text-slate-400";
  if (score >= 70) return "text-emerald-400";
  if (score >= 40) return "text-amber-400";
  return "text-rose-400";
}

export default function OpportunitiesPage() {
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
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [selectedResumeId, setSelectedResumeId] = useState<string | null>(null);
  const [matches, setMatches] = useState<MatchResult[]>([]);
  const [loadingMatches, setLoadingMatches] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [openSave, setOpenSave] = useState(false);
  const [saveMatch, setSaveMatch] = useState<MatchResult | null>(null);
  const [saveBusy, setSaveBusy] = useState(false);

  async function loadResumes() {
    const response = await fetch("/api/resumes");
    if (response.status === 401) {
      setAuthenticated(false);
      return;
    }
    if (!response.ok) {
      setError("Não foi possível carregar os currículos.");
      return;
    }
    const payload = await response.json() as { resumes: Resume[] };
    setResumes(payload.resumes ?? []);
  }

  async function signOut() {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setAuthenticated(false);
    setResumes([]);
  }

  useEffect(() => {
    if (!supabase) {
      queueMicrotask(() => setAuthenticated(false));
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        setAuthenticated(true);
        loadResumes();
      } else {
        setAuthenticated(false);
      }
    });
  }, [supabase]);

  async function findMatches() {
    if (!selectedResumeId) {
      setError("Selecione um currículo.");
      return;
    }
    setLoadingMatches(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/jobs/match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeId: selectedResumeId, limit: 20 }),
      });
      const payload = await response.json() as { matches?: MatchResult[]; error?: string };
      if (!response.ok) {
        setError(payload.error ?? "Falha ao buscar vagas compatíveis.");
        return;
      }
      setMatches(payload.matches ?? []);
      setMessage(`${payload.matches?.length ?? 0} vaga(s) encontrada(s).`);
    } catch {
      setError("Erro inesperado ao buscar vagas.");
    } finally {
      setLoadingMatches(false);
    }
  }

  async function saveApplication() {
    if (!saveMatch) return;
    setSaveBusy(true);
    setError("");
    try {
      const locationParts = (saveMatch.job.location ?? "").split(",").map((p) => p.trim());
      const body = {
        title: saveMatch.job.title,
        company: saveMatch.job.company ?? "Empresa não informada",
        city: locationParts[0] || null,
        state: locationParts[1] || null,
        country: locationParts.length > 2 ? locationParts.slice(2).join(",") : null,
        work_mode: saveMatch.job.work_mode ?? null,
        source_url: saveMatch.job.source_url || null,
        match_score: saveMatch.score,
        application_date: new Date().toISOString(),
        application_method: "website",
        status: "interested",
        notes: "",
        is_automatic: false,
      };
      const response = await fetch("/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = await response.json() as { application?: MatchResult; error?: string };
      if (!response.ok) {
        setError(payload.error ?? "Falha ao salvar candidatura.");
        return;
      }
      setMessage("Vaga salva como candidatura com sucesso.");
      setOpenSave(false);
      setSaveMatch(null);
    } catch {
      setError("Erro inesperado ao salvar candidatura.");
    } finally {
      setSaveBusy(false);
    }
  }

  const selected = resumes.find((item) => item.id === selectedResumeId);

  if (authenticated === null) {
    return <main className="min-h-screen bg-slate-950 text-slate-100" />;
  }

  if (!authenticated) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 text-slate-100">
        <section className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-sky-400">Job Agent AI</p>
          <h1 className="mt-2 text-3xl font-bold">Acessar oportunidades</h1>
          <p className="mt-4 text-sm text-slate-400">Faça login na página inicial para visualizar vagas compatíveis.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-10 text-slate-100">
      <div className="mx-auto max-w-6xl">
        <AppNav />
        <header className="flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-sky-400">Etapa 7</p>
            <h1 className="mt-2 text-3xl font-bold">Oportunidades</h1>
            <p className="mt-1 text-sm text-slate-400">Vagas compatíveis com seu currículo</p>
          </div>
          <button onClick={signOut} className="rounded-lg border border-slate-700 px-4 py-2 text-sm">
            Sair
          </button>
        </header>

        {message && (
          <p className="mt-6 rounded-lg border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-slate-200">
            {message}
          </p>
        )}
        {error && (
          <p className="mt-6 rounded-lg border border-rose-900 bg-rose-950/40 px-4 py-3 text-sm text-rose-300">
            {error}
          </p>
        )}

        <section className="mt-8 grid gap-6 lg:grid-cols-[280px_1fr]">
          <aside className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <div className="space-y-3">
              <label className="block text-sm font-semibold text-slate-300">Currículo</label>
              {resumes.length === 0 ? (
                <p className="text-sm text-slate-400">Nenhum currículo cadastrado.</p>
              ) : (
                <div className="space-y-1">
                  {resumes.map((resume) => (
                    <button
                      key={resume.id}
                      onClick={() => setSelectedResumeId(resume.id)}
                      className={`w-full rounded-lg border px-3 py-3 text-left ${
                        selectedResumeId === resume.id
                          ? "border-sky-500 bg-sky-500/10"
                          : "border-slate-800"
                      }`}
                    >
                      <span className="block truncate text-sm font-semibold">{resume.original_name}</span>
                      <span className="mt-1 block text-xs text-slate-400">{resume.analysis_status}</span>
                    </button>
                  ))}
                </div>
              )}
              {selected && (
                <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950 p-3">
                  <p className="text-xs text-slate-400">Selecionado</p>
                  <p className="mt-1 text-sm truncate">{selected.original_name}</p>
                </div>
              )}
              <button
                onClick={findMatches}
                disabled={!selectedResumeId || loadingMatches}
                className="mt-4 w-full rounded-lg bg-sky-500 px-4 py-3 font-semibold text-slate-950 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loadingMatches ? "Buscando..." : "Buscar vagas compatíveis"}
              </button>
            </div>
          </aside>

          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
            {!selectedResumeId ? (
              <p className="text-sm text-slate-400">Selecione um currículo para buscar vagas compatíveis.</p>
            ) : matches.length === 0 && !loadingMatches ? (
              <p className="text-sm text-slate-400">Nenhuma vaga compatível encontrada.</p>
            ) : (
              <div className="space-y-4">
                {matches.map((match) => (
                  <div key={match.job.id} className="rounded-lg border border-slate-800 bg-slate-950 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <h2 className="text-lg font-bold text-slate-100">{match.job.title}</h2>
                          {match.job.match_score !== null && (
                            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                              match.score >= 70 ? "bg-emerald-900/30 text-emerald-300 border border-emerald-500/30" :
                              match.score >= 40 ? "bg-amber-900/30 text-amber-300 border border-amber-500/30" :
                              "bg-rose-900/30 text-rose-300 border border-rose-500/30"
                            }`}>
                              {match.score}% Match
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-slate-300">{match.job.company ?? "Empresa não informada"}</p>
                        <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-400">
                          {match.job.location && <span>📍 {match.job.location}</span>}
                          {match.job.work_mode && <span>• {match.job.work_mode}</span>}
                          {match.job.employment_type && <span>• {match.job.employment_type}</span>}
                          {match.job.salary_text && <span>• {match.job.salary_text}</span>}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-2xl font-bold text-slate-100">{match.score}</div>
                        <div className="text-xs text-slate-400">compatibilidade</div>
                      </div>
                    </div>

                    {match.breakdown.length > 0 && (
                      <div className="mt-3 grid gap-1 sm:grid-cols-2">
                        {match.breakdown.map((c) => (
                          <div key={c.criterion} className="rounded border border-slate-800 bg-slate-900/50 p-2">
                            <div className="flex justify-between text-xs mb-0.5">
                              <span className="text-slate-400">{c.criterion}</span>
                              <span className="font-semibold">{c.score}</span>
                            </div>
                            <div className="w-full bg-slate-800 rounded-full h-1.5">
                              <div
                                className={`h-1.5 rounded-full ${
                                  c.status === "met" ? "bg-emerald-500" :
                                  c.status === "partial" ? "bg-amber-500" :
                                  c.status === "not_identified" ? "bg-slate-600" :
                                  "bg-rose-500"
                                }`}
                                style={{ width: `${Math.max(0, Math.min(100, c.score))}%` }}
                              ></div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {match.met_requirements.length > 0 && (
                        <div className="rounded border border-emerald-900/30 bg-emerald-900/20 p-2">
                          <p className="text-xs font-semibold text-emerald-300 mb-1">Atende</p>
                          <ul className="text-xs text-slate-300 list-disc list-inside space-y-0.5">
                            {match.met_requirements.map((r) => <li key={r}>{r}</li>)}
                          </ul>
                        </div>
                      )}
                      {match.unmet_requirements.length > 0 && (
                        <div className="rounded border border-rose-900/30 bg-rose-900/20 p-2">
                          <p className="text-xs font-semibold text-rose-300 mb-1">Não atende</p>
                          <ul className="text-xs text-slate-300 list-disc list-inside space-y-0.5">
                            {match.unmet_requirements.map((r) => <li key={r}>{r}</li>)}
                          </ul>
                        </div>
                      )}
                      {match.gaps.length > 0 && (
                        <div className="rounded border border-amber-900/30 bg-amber-900/20 p-2 col-span-2">
                          <p className="text-xs font-semibold text-amber-300 mb-1">Gaps</p>
                          <ul className="text-xs text-slate-300 list-disc list-inside space-y-0.5">
                            {match.gaps.map((r) => <li key={r}>{r}</li>)}
                          </ul>
                        </div>
                      )}
                    </div>

                    {match.justification && (
                      <div className="mt-3 rounded border border-slate-700 bg-slate-900 p-3">
                        <p className="text-xs font-semibold text-slate-300 mb-1">Justificativa</p>
                        <p className="text-sm text-slate-200">{match.justification}</p>
                      </div>
                    )}

                    {match.job.source_url && (
                      <a
                        href={safeHttpUrl(match.job.source_url)}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-3 inline-block rounded-lg border border-sky-500 bg-sky-500/10 px-3 py-2 text-sm font-semibold text-sky-400 hover:bg-sky-500/20 transition"
                      >
                        Abrir vaga original
                      </a>
                    )}
                    <button
                      onClick={() => {
                        setSaveMatch(match);
                        setOpenSave(true);
                      }}
                      className="mt-2 inline-block rounded-lg border border-emerald-500 bg-emerald-500/10 px-3 py-2 text-sm font-semibold text-emerald-400 hover:bg-emerald-500/20 transition"
                    >
                      Salvar como candidatura
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Modal: Salvar como candidatura */}
      <div
        className={`fixed inset-0 z-50 flex items-center justify-center ${
          openSave ? "" : "hidden"
        }`}
      >
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setOpenSave(false)} />
        <div className="bg-slate-900 rounded-xl border border-slate-700 p-6 max-w-md w-full mx-4 shadow-2xl">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-slate-100">Salvar como candidatura</h2>
            <button
              onClick={() => setOpenSave(false)}
              className="text-slate-400 hover:text-slate-200"
            >
              ✕
            </button>
          </div>
          {saveMatch && (
            <div className="space-y-4">
              <div>
                <p className="text-xs font-semibold text-slate-400">Vaga</p>
                <p className="text-sm text-slate-100">{saveMatch.job.title}</p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-400">Empresa</p>
                <p className="text-sm text-slate-300">{saveMatch.job.company ?? "Não informada"}</p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-400">Compatibilidade</p>
                <p className={`text-sm font-bold ${scoreColor(saveMatch.score)}`}>
                  {saveMatch.score}%
                </p>
              </div>
              <div className="pt-4">
                <p className="text-xs font-semibold text-slate-400 mb-1">Status inicial</p>
                <select
                  value="interested"
                  onChange={() => {}}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  disabled
                >
                  <option value="interested">Interessado</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-4">
                <button
                  onClick={() => setOpenSave(false)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800"
                >
                  Cancelar
                </button>
                <button
                  onClick={saveApplication}
                  disabled={saveBusy}
                  className="px-4 py-2 rounded-lg bg-emerald-500 text-sm font-semibold text-slate-950 disabled:opacity-50 hover:bg-emerald-400 transition"
                >
                  {saveBusy ? "Salvando..." : "Salvar candidatura"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
