"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { AppNav } from "@/components/app-nav";

type AgentConfig = {
  id: string;
  user_id: string;
  desired_roles: string[];
  desired_areas: string[];
  seniority: string[];
  locations: string[];
  work_modes: string[];
  contract_types: string[];
  salary_min: number | null;
  salary_currency: string | null;
  languages_required: string[];
  restrictions: string | null;
  min_match_score: number;
  discovery_frequency_minutes: number;
  max_applications_per_day: number;
  max_emails_per_day: number;
  auto_apply_enabled: boolean;
  auto_email_enabled: boolean;
  agent_active: boolean;
  created_at: string;
  updated_at: string;
};

function toCsv(value: string[]): string {
  return value.join(", ");
}

function parseCsv(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export default function AgentConfigPage() {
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
  const [config, setConfig] = useState<AgentConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  // Form state
  const [formDesiredRoles, setFormDesiredRoles] = useState("");
  const [formDesiredAreas, setFormDesiredAreas] = useState("");
  const [formSeniority, setFormSeniority] = useState("");
  const [formLocations, setFormLocations] = useState("");
  const [formWorkModes, setFormWorkModes] = useState("");
  const [formContractTypes, setFormContractTypes] = useState("");
  const [formSalaryMin, setFormSalaryMin] = useState("");
  const [formSalaryCurrency, setFormSalaryCurrency] = useState("");
  const [formLanguagesRequired, setFormLanguagesRequired] = useState("");
  const [formRestrictions, setFormRestrictions] = useState("");
  const [formMinMatchScore, setFormMinMatchScore] = useState("70");
  const [formDiscoveryFrequency, setFormDiscoveryFrequency] = useState("60");
  const [formMaxApplications, setFormMaxApplications] = useState("5");
  const [formMaxEmails, setFormMaxEmails] = useState("5");
  const [formAutoApply, setFormAutoApply] = useState(false);
  const [formAutoEmail, setFormAutoEmail] = useState(false);
  const [formAgentActive, setFormAgentActive] = useState(false);

  useEffect(() => {
    if (!supabase) {
      queueMicrotask(() => setAuthenticated(false));
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        setAuthenticated(true);
        loadConfig();
      } else {
        setAuthenticated(false);
      }
    });
  }, [supabase]);

  const loadConfig = useCallback(async () => {
    setError("");
    try {
      const response = await fetch("/api/agent-config");
      if (response.status === 401) {
        setAuthenticated(false);
        return;
      }
      if (!response.ok) {
        setError("Não foi possível carregar a configuração do agente.");
        return;
      }
      const payload = await response.json() as { config: AgentConfig | null };
      setConfig(payload.config ?? null);
      if (payload.config) {
        populateForm(payload.config);
      }
    } catch {
      setError("Erro inesperado ao carregar a configuração do agente.");
    } finally {
      setLoading(false);
    }
  }, []);

  const populateForm = (c: AgentConfig) => {
    setFormDesiredRoles(toCsv(c.desired_roles));
    setFormDesiredAreas(toCsv(c.desired_areas));
    setFormSeniority(toCsv(c.seniority));
    setFormLocations(toCsv(c.locations));
    setFormWorkModes(toCsv(c.work_modes));
    setFormContractTypes(toCsv(c.contract_types));
    setFormSalaryMin(String(c.salary_min ?? ""));
    setFormSalaryCurrency(c.salary_currency ?? "");
    setFormLanguagesRequired(toCsv(c.languages_required));
    setFormRestrictions(c.restrictions ?? "");
    setFormMinMatchScore(String(c.min_match_score));
    setFormDiscoveryFrequency(String(c.discovery_frequency_minutes));
    setFormMaxApplications(String(c.max_applications_per_day));
    setFormMaxEmails(String(c.max_emails_per_day));
    setFormAutoApply(c.auto_apply_enabled);
    setFormAutoEmail(c.auto_email_enabled);
    setFormAgentActive(c.agent_active);
  };

  async function signOut() {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setAuthenticated(false);
    setConfig(null);
  }

  async function saveConfig() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const body = {
        desired_roles: parseCsv(formDesiredRoles),
        desired_areas: parseCsv(formDesiredAreas),
        seniority: parseCsv(formSeniority),
        locations: parseCsv(formLocations),
        work_modes: parseCsv(formWorkModes),
        contract_types: parseCsv(formContractTypes),
        salary_min: formSalaryMin ? parseInt(formSalaryMin, 10) : null,
        salary_currency: formSalaryCurrency.toUpperCase() || null,
        languages_required: parseCsv(formLanguagesRequired),
        restrictions: formRestrictions || null,
        min_match_score: parseInt(formMinMatchScore, 10) || 70,
        discovery_frequency_minutes: parseInt(formDiscoveryFrequency, 10) || 60,
        max_applications_per_day: parseInt(formMaxApplications, 10) || 5,
        max_emails_per_day: parseInt(formMaxEmails, 10) || 5,
        auto_apply_enabled: formAutoApply,
        auto_email_enabled: formAutoEmail,
        agent_active: formAgentActive,
      };

      const response = config
        ? await fetch(`/api/agent-config/${config.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          })
        : await fetch("/api/agent-config", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });

      const payload = await response.json();
      if (!response.ok) {
        setError(payload.error ?? "Falha ao salvar a configuração do agente.");
        return;
      }
      setConfig(payload.config as AgentConfig);
      setMessage("Configuração do agente salva com sucesso.");
      populateForm(payload.config as AgentConfig);
    } catch {
      setError("Erro inesperado ao salvar a configuração do agente.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleAgent(active: boolean) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/agent-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active }),
      });
      const payload = await response.json() as { config?: AgentConfig; message?: string; error?: string };
      if (!response.ok) {
        setError(payload.error ?? "Falha ao alterar estado do agente.");
        return;
      }
      if (payload.config) {
        setConfig(payload.config);
        setFormAgentActive(payload.config.agent_active);
      }
      setMessage(payload.message ?? "");
    } catch {
      setError("Erro inesperado ao alterar estado do agente.");
    } finally {
      setBusy(false);
    }
  }

  if (authenticated === null) {
    return <main className="min-h-screen bg-slate-950 text-slate-100" />;
  }

  if (!authenticated) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 text-slate-100">
        <section className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-sky-400">Job Agent AI</p>
          <h1 className="mt-2 text-3xl font-bold">Configuração do Agente</h1>
          <p className="mt-4 text-sm text-slate-400">Faça login para configurar o agente autônomo.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-10 text-slate-100">
      <div className="mx-auto max-w-4xl">
        <AppNav />
        <header className="flex items-center justify-between mb-8">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-sky-400">Job Agent AI</p>
            <h1 className="mt-2 text-3xl font-bold">Configuração do Agente Autônomo</h1>
            <p className="mt-1 text-sm text-slate-400">
              Defina cargos, localidades, score mínimo e limites. O agente executa na nuvem mesmo com o navegador fechado.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => toggleAgent(!(config?.agent_active ?? false))}
              disabled={busy}
              className={`w-full py-2.5 rounded-lg border text-sm font-semibold transition ${
                config?.agent_active
                  ? "bg-rose-900/30 text-rose-300 border-rose-500/30 hover:bg-rose-900/50"
                  : "bg-emerald-900/30 text-emerald-300 border-emerald-500/30 hover:bg-emerald-900/50"
              }`}
            >
              {busy ? "Alterando..." : config?.agent_active ? "Pausar agente" : "Ativar agente"}
            </button>
            <button onClick={signOut} className="rounded-lg border border-slate-700 px-4 py-2 text-sm">
              Sair
            </button>
          </div>
        </header>

        {config && (
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-4 mb-6">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-400 uppercase">Estado do agente</span>
              <span
                className={`text-xs font-semibold px-2 py-0.5 rounded ${
                  config.agent_active
                    ? "bg-emerald-900/30 text-emerald-300 border border-emerald-500/30"
                    : "bg-slate-800 text-slate-300 border border-slate-700"
                }`}
              >
                {config.agent_active ? "Ativo" : "Pausado"}
              </span>
            </div>
            <div className="grid gap-3 md:grid-cols-4">
              <div>
                <p className="text-xs text-slate-400">Score mínimo de match</p>
                <p className="text-sm font-semibold">{config.min_match_score}%</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Candidaturas/dia</p>
                <p className="text-sm font-semibold">{config.max_applications_per_day}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">E-mails/dia</p>
                <p className="text-sm font-semibold">{config.max_emails_per_day}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Descoberta (min)</p>
                <p className="text-sm font-semibold">{config.discovery_frequency_minutes}</p>
              </div>
            </div>
          </div>
        )}

        {message && (
          <p className="mb-4 rounded-lg border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-slate-200">
            {message}
          </p>
        )}
        {error && (
          <p className="mb-4 rounded-lg border border-rose-900 bg-rose-950/40 px-4 py-3 text-sm text-rose-300">
            {error}
          </p>
        )}

        <form onSubmit={(e) => { e.preventDefault(); saveConfig(); }} className="space-y-5">
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-5">
            <h2 className="text-sm font-semibold text-slate-100 mb-4 uppercase tracking-[0.1em]">Preferências de vaga</h2>
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Cargos desejados</label>
                <input
                  type="text"
                  value={formDesiredRoles}
                  onChange={(e) => setFormDesiredRoles(e.target.value)}
                  placeholder="ex: desenvolvedor, engenheiro de software"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
                <p className="mt-1 text-xs text-slate-500">Separe por vírgula.</p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Áreas de atuação</label>
                <input
                  type="text"
                  value={formDesiredAreas}
                  onChange={(e) => setFormDesiredAreas(e.target.value)}
                  placeholder="ex: tecnologia, saúde"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Senioridade</label>
                <input
                  type="text"
                  value={formSeniority}
                  onChange={(e) => setFormSeniority(e.target.value)}
                  placeholder="ex: pleno, sênior"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Localidades</label>
                <input
                  type="text"
                  value={formLocations}
                  onChange={(e) => setFormLocations(e.target.value)}
                  placeholder="ex: São Paulo, Remoto"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Modalidade</label>
                <select
                  value={formWorkModes}
                  onChange={(e) => setFormWorkModes(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                >
                  <option value="">Não informado</option>
                  <option value="remote">Remoto</option>
                  <option value="hybrid">Híbrido</option>
                  <option value="on_site">Presencial</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Tipos de contrato</label>
                <input
                  type="text"
                  value={formContractTypes}
                  onChange={(e) => setFormContractTypes(e.target.value)}
                  placeholder="ex: CLT, PJ"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Restrições</label>
                <textarea
                  value={formRestrictions}
                  onChange={(e) => setFormRestrictions(e.target.value)}
                  rows={2}
                  placeholder="ex: não trabalhar finais de semana"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-900 p-5">
            <h2 className="text-sm font-semibold text-slate-100 mb-4 uppercase tracking-[0.1em]">Salário e idioma</h2>
            <div className="grid gap-4 md:grid-cols-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Salário mínimo</label>
                <input
                  type="number"
                  value={formSalaryMin}
                  onChange={(e) => setFormSalaryMin(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Moeda</label>
                <input
                  type="text"
                  value={formSalaryCurrency}
                  onChange={(e) => setFormSalaryCurrency(e.target.value)}
                  maxLength={3}
                  placeholder="BRL"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Idiomas exigidos</label>
                <input
                  type="text"
                  value={formLanguagesRequired}
                  onChange={(e) => setFormLanguagesRequired(e.target.value)}
                  placeholder="ex: inglês, espanhol"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg bg-sky-500 px-4 py-3 font-semibold text-slate-950 disabled:opacity-50 hover:bg-sky-400 transition"
                >
                  {busy ? "Salvando..." : "Salvar configuração"}
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-900 p-5">
            <h2 className="text-sm font-semibold text-slate-100 mb-4 uppercase tracking-[0.1em]">Limites e automação</h2>
            <div className="grid gap-4 md:grid-cols-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Score mínimo (0-100)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={formMinMatchScore}
                  onChange={(e) => setFormMinMatchScore(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Descoberta a cada (min)</label>
                <input
                  type="number"
                  min="15"
                  value={formDiscoveryFrequency}
                  onChange={(e) => setFormDiscoveryFrequency(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Limite candidaturas/dia</label>
                <input
                  type="number"
                  min="0"
                  value={formMaxApplications}
                  onChange={(e) => setFormMaxApplications(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Limite e-mails/dia</label>
                <input
                  type="number"
                  min="0"
                  value={formMaxEmails}
                  onChange={(e) => setFormMaxEmails(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>
            <div className="mt-4 space-y-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formAutoApply}
                  onChange={(e) => setFormAutoApply(e.target.checked)}
                  className="rounded border-slate-600 bg-slate-950 text-sky-500 focus:ring-sky-500"
                />
                <span className="text-sm text-slate-200">Candidatura automática (auto-apply)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formAutoEmail}
                  onChange={(e) => setFormAutoEmail(e.target.checked)}
                  className="rounded border-slate-600 bg-slate-950 text-sky-500 focus:ring-sky-500"
                />
                <span className="text-sm text-slate-200">E-mail automático aos recrutadores</span>
                <p className="ml-8 text-xs text-slate-500">Requer provedor de e-mail configurado.</p>
              </label>
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs text-slate-400 mb-2">Como funciona</p>
            <ul className="text-xs text-slate-300 space-y-1 list-disc list-inside">
              <li>O agente roda em ciclo horário na nuvem (Inngest).</li>
            </ul>
          </div>
        </form>

        <nav className="mt-6 flex gap-2">
          <a
            href="/"
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:text-slate-100"
          >
            Voltar ao histórico
          </a>
          <a
            href="/opportunities"
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:text-slate-100"
          >
            Oportunidades
          </a>
          <a
            href="/applications"
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:text-slate-100"
          >
            Minhas candidaturas
          </a>
        </nav>
      </div>
    </main>
  );
}
