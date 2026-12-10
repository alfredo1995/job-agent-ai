"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { AppNav } from "@/components/app-nav";
import { safeHttpUrl } from "@/lib/safe-url";

type ApplicationRow = {
  id: string;
  title: string;
  company: string;
  city: string | null;
  state: string | null;
  country: string | null;
  work_mode: string | null;
  source_url: string | null;
  match_score: number | null;
  application_date: string;
  application_method: string | null;
  status: string;
  notes: string | null;
  is_automatic: boolean;
  failure_reason: string | null;
  created_at: string;
  updated_at: string;
};

type AgentConfig = {
  agent_active: boolean | null;
  auto_apply_enabled: boolean | null;
  auto_email_enabled: boolean | null;
  min_match_score: number | null;
  max_applications_per_day: number | null;
  max_emails_per_day: number | null;
};

type StatusCount = Record<string, number>;

const STATUS_LABELS: Record<string, string> = {
  discovered: "Descoberta",
  analyzed: "Analisada",
  qualified: "Qualificada",
  prepared: "Preparada",
  submitting: "Enviando",
  interested: "Interessado",
  preparing: "Preparando candidatura",
  submitted: "Candidatura enviada",
  confirmation_pending: "Confirmação pendente",
  reviewing: "Em análise",
  interview_scheduled: "Entrevista agendada",
  interviewing: "Em entrevista",
  approved: "Aprovado",
  rejected: "Reprovado",
  cancelled: "Cancelada",
  no_response: "Sem retorno",
  manual_action_required: "Ação manual necessária",
  failed: "Falha",
};

function formatLocation(city: string | null, state: string | null, country: string | null): string {
  const parts = [city, state, country].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : "Não informado";
}

function formatDate(dateString: string | null): string {
  if (!dateString) return "—";
  try {
    return new Date(dateString).toLocaleDateString("pt-BR");
  } catch {
    return "—";
  }
}

function formatDateTime(dateString: string | null): string {
  if (!dateString) return "—";
  try {
    return new Date(dateString).toLocaleString("pt-BR");
  } catch {
    return "—";
  }
}

function statusColor(status: string): string {
  switch (status) {
    case "submitted":
      return "bg-amber-900/30 text-amber-300 border border-amber-500/30";
    case "reviewing":
      return "bg-blue-900/30 text-blue-300 border border-blue-500/30";
    case "interviewing":
    case "interview_scheduled":
      return "bg-blue-900/30 text-blue-300 border border-blue-500/30";
    case "approved":
      return "bg-emerald-900/30 text-emerald-300 border border-emerald-500/30";
    case "rejected":
    case "no_response":
    case "cancelled":
      return "bg-rose-900/30 text-rose-300 border border-rose-500/30";
    default:
      return "bg-slate-800 text-slate-300 border border-slate-700";
  }
}

export default function HomePage() {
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
  const [applications, setApplications] = useState<ApplicationRow[]>([]);
  const [agentConfig, setAgentConfig] = useState<AgentConfig | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // Filtros
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [limit] = useState(20);

  // Modal de detalhes
  const [openDetail, setOpenDetail] = useState(false);
  const [selectedApplication, setSelectedApplication] = useState<ApplicationRow | null>(null);

  // Modal de controle do agente
  const [openAgentControl, setOpenAgentControl] = useState(false);
  const [agentBusy, setAgentBusy] = useState(false);

  const router = useRouter();

  const loadApplications = useCallback(async () => {
    setError("");
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("limit", String(limit));
      if (search) params.set("search", search);
      if (statusFilter.length) params.set("status", statusFilter.join(","));
      params.set("sort_by", "application_date");
      params.set("sort_order", "desc");

      const response = await fetch(`/api/applications?${params}`);
      if (response.status === 401) {
        setAuthenticated(false);
        return;
      }
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { error?: string } | null;
        setError(payload?.error ?? "Não foi possível carregar as candidaturas.");
        return;
      }
      const payload = await response.json() as { applications: ApplicationRow[]; count: number };
      setApplications(payload.applications ?? []);
    } catch {
      setError("Erro inesperado ao carregar candidaturas.");
    }
  }, [page, limit, search, statusFilter]);

  const loadAgentConfig = useCallback(async () => {
    try {
      const response = await fetch("/api/agent-config");
      if (response.status === 401) {
        setAuthenticated(false);
        return;
      }
      if (!response.ok) return;
      const payload = await response.json() as { config: AgentConfig | null };
      setAgentConfig(payload.config ?? null);
    } catch {
      // Configuração pode não existir ainda, não é erro
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      queueMicrotask(() => {
        setAuthenticated(false);
        router.push("/login");
      });
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        setAuthenticated(true);
        loadApplications();
        loadAgentConfig();
      } else {
        setAuthenticated(false);
        router.push("/login");
      }
    });
  }, [supabase, router, loadApplications, loadAgentConfig]);

  async function signOut() {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setAuthenticated(false);
    setApplications([]);
    setAgentConfig(null);
  }

  async function toggleAgent(active: boolean) {
    setAgentBusy(true);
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
      setAgentConfig(payload.config ?? null);
      setMessage(payload.message ?? "");
      setOpenAgentControl(false);
    } catch {
      setError("Erro inesperado ao alterar estado do agente.");
    } finally {
      setAgentBusy(false);
    }
  }

  const statusCounts = useMemo<StatusCount>(() => {
    const counts: StatusCount = {};
    for (const app of applications) {
      counts[app.status] = (counts[app.status] ?? 0) + 1;
    }
    return counts;
  }, [applications]);

  const filtered = useMemo(() => {
    return applications.filter((app) => {
      const matchesSearch =
        !search ||
        app.title.toLowerCase().includes(search.toLowerCase()) ||
        app.company.toLowerCase().includes(search.toLowerCase());
      const matchesStatus = statusFilter.length === 0 || statusFilter.includes(app.status);
      return matchesSearch && matchesStatus;
    });
  }, [applications, search, statusFilter]);

  const sorted = useMemo(() => {
    return [...filtered].sort(
      (a, b) =>
        new Date(b.application_date).getTime() - new Date(a.application_date).getTime(),
    );
  }, [filtered]);

  const paginated = useMemo(() => {
    const start = (page - 1) * limit;
    return sorted.slice(start, start + limit);
  }, [sorted, page, limit]);

  const totalPages = Math.ceil(sorted.length / limit);

  const totalSent = statusCounts["submitted"] ?? 0;
  // Pendentes incluem os estados autônomos aguardando confirmação/ação —
  // nunca contados como enviadas.
  const totalPending =
    (statusCounts["interested"] ?? 0) +
    (statusCounts["preparing"] ?? 0) +
    (statusCounts["confirmation_pending"] ?? 0) +
    (statusCounts["manual_action_required"] ?? 0);
  const totalFailures =
    (statusCounts["rejected"] ?? 0) +
    (statusCounts["no_response"] ?? 0) +
    (statusCounts["cancelled"] ?? 0) +
    (statusCounts["failed"] ?? 0);

  if (authenticated === null) {
    return <main className="min-h-screen bg-slate-950 text-slate-100" />;
  }

  if (!authenticated) {
    return <main className="min-h-screen bg-slate-950 text-slate-100" />;
  }

  const agentActive = agentConfig?.agent_active ?? false;
  const agentProblem = error.includes("agente") || error.includes("Inngest");

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-8 text-slate-100">
      <div className="mx-auto max-w-4xl">
        <AppNav />
        <header className="flex items-center justify-between mb-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sky-400">Job Agent AI</p>
            <h1 className="text-2xl font-bold">Histórico de Candidaturas</h1>
          </div>
          <nav className="flex items-center gap-2">
            <a
              href="/resume-dashboard"
              className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:text-slate-100"
            >
              Meu currículo
            </a>
            <a
              href="/agent-config"
              className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:text-slate-100"
            >
              Configurar agente
            </a>
            <button
              onClick={() => setOpenAgentControl(true)}
              className={`rounded-lg px-3 py-2 text-xs font-semibold border ${
                agentActive
                  ? "bg-emerald-900/30 text-emerald-300 border-emerald-500/30 hover:bg-emerald-900/50"
                  : "bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-800/50"
              }`}
            >
              {agentActive ? "Agente Ativo" : "Agente Pausado"}
            </button>
            <button onClick={signOut} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">
              Sair
            </button>
          </nav>
        </header>

        {/* Indicador do agente */}
        <div className="rounded-lg border border-slate-800 bg-slate-900 p-4 mb-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span
                className={`w-2 h-2 rounded-full ${
                  agentActive
                    ? "bg-emerald-500"
                    : agentProblem
                      ? "bg-rose-500"
                      : "bg-slate-500"
                }`}
              ></span>
              <span className="text-sm font-semibold">
                {agentActive ? "Agente ativo" : "Agente pausado"}
              </span>
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-400">Última verificação</p>
              <p className="text-sm text-slate-300">{formatDateTime(new Date().toISOString())}</p>
            </div>
          </div>
        </div>

        {/* Indicadores compactos */}
        <div className="grid grid-cols-3 gap-4 mb-6">
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-[0.1em]">Enviadas</p>
            <p className="mt-1 text-2xl font-bold text-slate-100">{totalSent}</p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-[0.1em]">Pendentes</p>
            <p className="mt-1 text-2xl font-bold text-amber-400">{totalPending}</p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-[0.1em]">Falhas</p>
            <p className="mt-1 text-2xl font-bold text-rose-400">{totalFailures}</p>
          </div>
        </div>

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

        {/* Busca e filtros */}
        <div className="rounded-lg border border-slate-800 bg-slate-900 p-4 mb-6">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="relative">
              <label className="block text-xs font-semibold text-slate-400 mb-1">Buscar vaga ou empresa</label>
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Cargo ou empresa..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-sm focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">Status</label>
              <div className="flex flex-wrap gap-2">
                {[
                  "interested",
                  "preparing",
                  "submitted",
                  "reviewing",
                  "interviewing",
                  "approved",
                  "rejected",
                  "cancelled",
                  "no_response",
                ].map((status) => {
                  const active = statusFilter.includes(status);
                  return (
                    <button
                      key={status}
                      onClick={() => {
                        const next = active
                          ? statusFilter.filter((s) => s !== status)
                          : [...statusFilter, status];
                        setStatusFilter(next);
                        setPage(1);
                      }}
                      className={`px-2 py-1 text-xs rounded border ${
                        active
                          ? "bg-sky-500 text-slate-950 border-sky-500"
                          : "border-slate-700 text-slate-300 hover:border-slate-500"
                      }`}
                    >
                      {STATUS_LABELS[status] ?? status}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex items-end gap-2">
              <button
                onClick={() => {
                  setSearch("");
                  setStatusFilter([]);
                  setPage(1);
                }}
                className="text-xs text-slate-400 hover:text-slate-200 underline"
              >
                Limpar filtros
              </button>
            </div>
          </div>
        </div>

        {/* Tabela principal */}
        <div className="rounded-lg border border-slate-800 bg-slate-900 overflow-hidden">
          {paginated.length === 0 && (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-400">
                {applications.length === 0 ? "Nenhuma candidatura cadastrada." : "Nenhuma candidatura encontrada com os filtros selecionados."}
              </p>
              {applications.length > 0 && (
                <button
                  onClick={() => {
                    setSearch("");
                    setStatusFilter([]);
                    setPage(1);
                  }}
                  className="mt-4 text-sm text-sky-400 hover:underline"
                >
                  Limpar filtros
                </button>
              )}
            </div>
          )}
          {paginated.length > 0 && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/50">
                  <th className="px-4 py-3 text-xs font-semibold text-slate-400 uppercase">Data</th>
                  <th className="px-4 py-3 text-xs font-semibold text-slate-400 uppercase">Vaga</th>
                  <th className="px-4 py-3 text-xs font-semibold text-slate-400 uppercase">Empresa</th>
                  <th className="px-4 py-3 text-xs font-semibold text-slate-400 uppercase">Local</th>
                  <th className="px-4 py-3 text-xs font-semibold text-slate-400 uppercase">Status</th>
                  <th className="px-4 py-3 text-xs font-semibold text-slate-400 uppercase">Observação</th>
                  <th className="px-4 py-3 text-xs font-semibold text-slate-400 uppercase text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {paginated.map((app) => (
                  <tr key={app.id} className="border-b border-slate-800/50 hover:bg-slate-800/30 transition">
                    <td className="px-4 py-3 text-sm text-slate-300">
                      {formatDate(app.application_date)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-100">{app.title}</div>
                      {app.match_score !== null && (
                        <span className="text-xs text-slate-500 mt-0.5 block">Compatibilidade: {app.match_score}%</span>
                      )}
                      {app.source_url && (
                        <a
                          href={safeHttpUrl(app.source_url)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-sky-400 hover:underline mt-1 block"
                        >
                          Ver vaga original
                        </a>
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-300">{app.company}</td>
                    <td className="px-4 py-3 text-sm text-slate-300">
                      {formatLocation(app.city, app.state, app.country)}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-block px-2 py-0.5 rounded text-xs border ${statusColor(app.status)}`}>
                        {STATUS_LABELS[app.status] ?? app.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-400 truncate max-w-[200px]">
                      {app.notes ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => {
                          setSelectedApplication(app);
                          setOpenDetail(true);
                        }}
                        className="p-2 text-slate-400 hover:text-slate-200 transition" title="Detalhes"
                      >
                        👁️
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Paginação */}
        {totalPages > 1 && (
          <div className="mt-6 flex items-center justify-between">
            <p className="text-xs text-slate-400">
              Página {page} de {totalPages} ({sorted.length} total)
            </p>
            <div className="flex gap-1">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="px-3 py-1 rounded border border-slate-700 text-xs disabled:opacity-50"
              >
                Anterior
              </button>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="px-3 py-1 rounded border border-slate-700 text-xs disabled:opacity-50"
              >
                Próximo
              </button>
            </div>
          </div>
        )}

        {/* Modal: Detalhes da candidatura */}
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center ${
            openDetail ? "" : "hidden"
          }`}
        >
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setOpenDetail(false)} />
          <div className="bg-slate-900 rounded-xl border border-slate-700 p-6 max-w-lg w-full mx-4 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-100">Detalhes da candidatura</h2>
              <button
                onClick={() => setOpenDetail(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                ✕
              </button>
            </div>
            {selectedApplication && (
              <div className="space-y-4">
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-400">Vaga</p>
                    <p className="text-sm text-slate-100">{selectedApplication.title}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-400">Empresa</p>
                    <p className="text-sm text-slate-100">{selectedApplication.company}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-400">Local</p>
                    <p className="text-sm text-slate-100">
                      {formatLocation(
                        selectedApplication.city,
                        selectedApplication.state,
                        selectedApplication.country,
                      )}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-400">Modalidade</p>
                    <p className="text-sm text-slate-100">
                      {selectedApplication.work_mode ?? "Não informado"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-400">Compatibilidade</p>
                    <p className="text-sm text-slate-100">
                      {selectedApplication.match_score !== null ? `${selectedApplication.match_score}%` : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-400">Data</p>
                    <p className="text-sm text-slate-100">
                      {formatDateTime(selectedApplication.application_date)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-400">Método</p>
                    <p className="text-sm text-slate-100">
                      {selectedApplication.application_method ?? "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-400">Status</p>
                    <span className={`inline-block px-2 py-1 rounded text-xs border ${statusColor(selectedApplication.status)}`}>
                      {STATUS_LABELS[selectedApplication.status] ?? selectedApplication.status}
                    </span>
                  </div>
                  <div className="col-span-2">
                    <p className="text-xs font-semibold text-slate-400">Automática</p>
                    <p className="text-sm text-slate-100">
                      {selectedApplication.is_automatic ? "Sim" : "Não"}
                    </p>
                  </div>
                </div>
                {selectedApplication.failure_reason && (
                  <div className="rounded-lg border border-rose-900/30 bg-rose-900/20 p-3">
                    <p className="text-xs font-semibold text-rose-400 mb-1">Motivo da falha</p>
                    <p className="text-sm text-rose-300">{selectedApplication.failure_reason}</p>
                  </div>
                )}
                {selectedApplication.notes && (
                  <div>
                    <p className="text-xs font-semibold text-slate-400">Observações</p>
                    <div className="mt-1 rounded-lg border border-slate-700 bg-slate-950 p-3">
                      <p className="text-sm text-slate-300 whitespace-pre-wrap">
                        {selectedApplication.notes}
                      </p>
                    </div>
                  </div>
                )}
                <div className="flex justify-end pt-4">
                  <button
                    onClick={() => setOpenDetail(false)}
                    className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800"
                  >
                    Fechar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Modal: Controle do agente */}
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center ${
            openAgentControl ? "" : "hidden"
          }`}
        >
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setOpenAgentControl(false)} />
          <div className="bg-slate-900 rounded-xl border border-slate-700 p-6 max-w-md w-full mx-4 shadow-2xl">
            <h2 className="text-lg font-bold text-slate-100 mb-4">Controle do Agente</h2>
            <div className="space-y-4">
              <div>
                <p className="text-xs font-semibold text-slate-400 mb-2">Estado do agente</p>
                <button
                  onClick={() => toggleAgent(!agentActive)}
                  disabled={agentBusy}
                  className={`w-full py-3 rounded-lg border text-sm font-semibold transition ${
                    agentActive
                      ? "bg-rose-900/30 text-rose-300 border-rose-500/30 hover:bg-rose-900/50"
                      : "bg-emerald-900/30 text-emerald-300 border-emerald-500/30 hover:bg-emerald-900/50"
                  }`}
                >
                  {agentBusy ? "Alterando..." : agentActive ? "Pausar agente" : "Ativar agente"}
                </button>
              </div>
              <div className="grid gap-4">
                <div>
                  <p className="text-xs font-semibold text-slate-400">Candidaturas automáticas</p>
                  <p className="text-sm text-slate-300">
                    {agentConfig?.auto_apply_enabled ? "Ativado" : "Desativado"}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-400">E-mails automáticos</p>
                  <p className="text-sm text-slate-300">
                    {agentConfig?.auto_email_enabled ? "Ativado" : "Desativado"}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-400">Score mínimo de match</p>
                  <p className="text-sm text-slate-300">
                    {agentConfig?.min_match_score ?? "—"}%
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-400">Limite candidaturas/dia</p>
                  <p className="text-sm text-slate-300">
                    {agentConfig?.max_applications_per_day ?? "—"}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-400">Limite e-mails/dia</p>
                  <p className="text-sm text-slate-300">
                    {agentConfig?.max_emails_per_day ?? "—"}
                  </p>
                </div>
              </div>
              <div className="flex justify-end pt-4">
                <button
                  onClick={() => setOpenAgentControl(false)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800"
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
