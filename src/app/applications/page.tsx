"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { AppNav } from "@/components/app-nav";
import { safeHttpUrl } from "@/lib/safe-url";
import {
  type ApplicationStatus,
  type ApplicationWorkMode,
  applicationStatusLabels,
  applicationWorkModeLabels,
} from "@/modules/applications/schemas";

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
  status: ApplicationStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

type StatusCount = Record<string, number>;

// Todos os 18 estados do backend, com os rótulos canônicos de
// applicationStatusLabels (schemas.ts) — chips, cards e select de edição
// usam a mesma nomenclatura exibida na tabela.
const STATUS_OPTIONS: { value: ApplicationStatus; label: string }[] = [
  { value: "discovered", label: "Descoberta" },
  { value: "analyzed", label: "Analisada" },
  { value: "qualified", label: "Qualificada" },
  { value: "prepared", label: "Preparada" },
  { value: "submitting", label: "Enviando" },
  { value: "interested", label: "Interessado" },
  { value: "preparing", label: "Preparando candidatura" },
  { value: "submitted", label: "Candidatura enviada" },
  { value: "confirmation_pending", label: "Confirmação pendente" },
  { value: "manual_action_required", label: "Ação manual necessária" },
  { value: "failed", label: "Falha" },
  { value: "reviewing", label: "Em análise" },
  { value: "interview_scheduled", label: "Entrevista agendada" },
  { value: "interviewing", label: "Em entrevista" },
  { value: "approved", label: "Aprovado" },
  { value: "rejected", label: "Reprovado" },
  { value: "cancelled", label: "Cancelado" },
  { value: "no_response", label: "Sem retorno" },
];

const WORK_MODE_OPTIONS: { value: ApplicationWorkMode; label: string }[] = [
  { value: "remote", label: "Remoto" },
  { value: "hybrid", label: "Híbrido" },
  { value: "on_site", label: "Presencial" },
  { value: "unspecified", label: "Não informado" },
];

function formatLocation(city: string | null, state: string | null, country: string | null): string {
  const parts = [city, state, country].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : "Não informado";
}

function formatDate(dateString: string | null): string {
  if (!dateString) return "Não informado";
  try {
    return new Date(dateString).toLocaleDateString("pt-BR");
  } catch {
    return "Não informado";
  }
}

function scoreColor(score: number | null): string {
  if (score === null) return "text-slate-400";
  if (score >= 70) return "text-emerald-400";
  if (score >= 40) return "text-amber-400";
  return "text-rose-400";
}

function statusColor(status: ApplicationStatus): string {
  switch (status) {
    case "approved":
      return "bg-emerald-900/30 text-emerald-300 border border-emerald-500/30";
    case "interviewing":
    case "interview_scheduled":
      return "bg-blue-900/30 text-blue-300 border border-blue-500/30";
    case "submitted":
    case "confirmation_pending":
    case "reviewing":
      return "bg-amber-900/30 text-amber-300 border border-amber-500/30";
    case "failed":
    case "rejected":
    case "no_response":
    case "cancelled":
      return "bg-rose-900/30 text-rose-300 border border-rose-500/30";
    case "manual_action_required":
      return "bg-orange-900/30 text-orange-300 border border-orange-500/30";
    case "discovered":
    case "analyzed":
    case "qualified":
    case "prepared":
    case "submitting":
      return "bg-sky-900/30 text-sky-300 border border-sky-500/30";
    default:
      return "bg-slate-800 text-slate-300 border border-slate-700";
  }
}

export default function ApplicationsPage() {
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
  const [count, setCount] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // Filtros
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ApplicationStatus[]>([]);
  const [workModeFilter, setWorkModeFilter] = useState<ApplicationWorkMode[]>([]);
  const [sortBy, setSortBy] = useState<"application_date" | "match_score" | "title" | "company" | "status" | "created_at">("application_date");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [limit] = useState(20);

  // Modais
  const [openCreate, setOpenCreate] = useState(false);
  const [openDetail, setOpenDetail] = useState(false);
  const [openEdit, setOpenEdit] = useState(false);
  const [openDelete, setOpenDelete] = useState(false);
  const [selectedApplication, setSelectedApplication] = useState<ApplicationRow | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  // Formulário de criação/edição
  const [formTitle, setFormTitle] = useState("");
  const [formCompany, setFormCompany] = useState("");
  const [formCity, setFormCity] = useState("");
  const [formState, setFormState] = useState("");
  const [formCountry, setFormCountry] = useState("");
  const [formWorkMode, setFormWorkMode] = useState<ApplicationWorkMode | null>(null);
  const [formSourceUrl, setFormSourceUrl] = useState("");
  const [formMatchScore, setFormMatchScore] = useState("");
  const [formApplicationDate, setFormApplicationDate] = useState("");
  const [formApplicationMethod, setFormApplicationMethod] = useState("");
  const [formStatus, setFormStatus] = useState<ApplicationStatus>("interested");
  const [formNotes, setFormNotes] = useState("");
  const [formBusy, setFormBusy] = useState(false);

  const loadApplications = useCallback(async () => {
    setError("");
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("limit", String(limit));
      if (search) params.set("search", search);
      if (statusFilter.length) params.set("status", statusFilter.join(","));
      if (workModeFilter.length) params.set("work_mode", workModeFilter.join(","));
      params.set("sort_by", sortBy);
      params.set("sort_order", sortOrder);

      const response = await fetch(`/api/applications?${params}`);
      if (response.status === 401) {
        setAuthenticated(false);
        return;
      }
      if (!response.ok) {
        setError("Não foi possível carregar as candidaturas.");
        return;
      }
      const payload = await response.json() as { applications: ApplicationRow[]; count: number };
      setApplications(payload.applications ?? []);
      setCount(payload.count ?? 0);
    } catch {
      setError("Erro inesperado ao carregar candidaturas.");
    }
  }, [supabase, page, limit, search, statusFilter, workModeFilter, sortBy, sortOrder]);

  useEffect(() => {
    if (!supabase) {
      queueMicrotask(() => setAuthenticated(false));
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        setAuthenticated(true);
        loadApplications();
      } else {
        setAuthenticated(false);
      }
    });
  }, [supabase, loadApplications]);

  async function signOut() {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setAuthenticated(false);
    setApplications([]);
  }

  function openCreateModal() {
    resetForm();
    setOpenCreate(true);
  }

  function resetForm() {
    setFormTitle("");
    setFormCompany("");
    setFormCity("");
    setFormState("");
    setFormCountry("");
    setFormWorkMode(null);
    setFormSourceUrl("");
    setFormMatchScore("");
    setFormApplicationDate(new Date().toISOString().slice(0, 16));
    setFormApplicationMethod("");
    setFormStatus("interested");
    setFormNotes("");
  }

  function populateForm(app: ApplicationRow) {
    setFormTitle(app.title);
    setFormCompany(app.company);
    setFormCity(app.city ?? "");
    setFormState(app.state ?? "");
    setFormCountry(app.country ?? "");
    setFormWorkMode((app.work_mode ?? null) as ApplicationWorkMode | null);
    setFormSourceUrl(app.source_url ?? "");
    setFormMatchScore(app.match_score !== null ? String(app.match_score) : "");
    setFormApplicationDate(app.application_date.slice(0, 16));
    setFormApplicationMethod(app.application_method ?? "");
    setFormStatus(app.status);
    setFormNotes(app.notes ?? "");
  }

  async function createApplication() {
    if (!formTitle || !formCompany) {
      setError("Título e empresa são obrigatórios.");
      return;
    }
    setFormBusy(true);
    setError("");
    try {
      const body: Record<string, unknown> = {
        title: formTitle,
        company: formCompany,
        city: formCity || null,
        state: formState || null,
        country: formCountry || null,
        work_mode: formWorkMode || null,
        source_url: formSourceUrl || null,
        match_score: formMatchScore ? parseInt(formMatchScore, 10) : null,
        application_date: formApplicationDate || new Date().toISOString(),
        application_method: formApplicationMethod || null,
        status: formStatus,
        notes: formNotes || null,
      };
      const response = await fetch("/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = await response.json() as { application?: ApplicationRow; error?: string };
      if (!response.ok) {
        setError(payload.error ?? "Falha ao criar candidatura.");
        return;
      }
      setMessage("Candidatura criada com sucesso.");
      setOpenCreate(false);
      resetForm();
      await loadApplications();
    } catch {
      setError("Erro inesperado ao criar candidatura.");
    } finally {
      setFormBusy(false);
    }
  }

  async function updateApplication() {
    if (!selectedApplication) return;
    if (!formTitle || !formCompany) {
      setError("Título e empresa são obrigatórios.");
      return;
    }
    setFormBusy(true);
    setError("");
    try {
      const body: Record<string, unknown> = {
        title: formTitle,
        company: formCompany,
        city: formCity || null,
        state: formState || null,
        country: formCountry || null,
        work_mode: formWorkMode || null,
        source_url: formSourceUrl || null,
        match_score: formMatchScore ? parseInt(formMatchScore, 10) : null,
        application_date: formApplicationDate || new Date().toISOString(),
        application_method: formApplicationMethod || null,
        status: formStatus,
        notes: formNotes || null,
      };
      const response = await fetch(`/api/applications/${selectedApplication.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = await response.json() as { application?: ApplicationRow; error?: string };
      if (!response.ok) {
        setError(payload.error ?? "Falha ao atualizar candidatura.");
        return;
      }
      setMessage("Candidatura atualizada com sucesso.");
      setOpenEdit(false);
      setSelectedApplication(null);
      await loadApplications();
    } catch {
      setError("Erro inesperado ao atualizar candidatura.");
    } finally {
      setFormBusy(false);
    }
  }

  async function deleteApplication() {
    if (!deleteId) return;
    setFormBusy(true);
    try {
      const response = await fetch(`/api/applications/${deleteId}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        setError("Falha ao excluir candidatura.");
        return;
      }
      setMessage("Candidatura excluída com sucesso.");
      setDeleteId(null);
      setOpenDelete(false);
      await loadApplications();
    } catch {
      setError("Erro inesperado ao excluir candidatura.");
    } finally {
      setFormBusy(false);
    }
  }

  const statusCounts = useMemo<StatusCount>(() => {
    const counts: StatusCount = {};
    for (const app of applications) {
      counts[app.status] = (counts[app.status] ?? 0) + 1;
    }
    return counts;
  }, [applications]);

  const filteredAndSorted = useMemo(() => {
    return [...applications].sort((a, b) => {
      let aVal: string | number = (a as Record<string, string | number | null>)[sortBy] ?? "";
      let bVal: string | number = (b as Record<string, string | number | null>)[sortBy] ?? "";
      if (sortBy === "match_score") {
        aVal = a.match_score ?? 0;
        bVal = b.match_score ?? 0;
      }
      if (typeof aVal === "string" && typeof bVal === "string") {
        return sortOrder === "asc" ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
      }
      return sortOrder === "asc" ? (aVal as number) - (bVal as number) : (bVal as number) - (aVal as number);
    });
  }, [applications, sortBy, sortOrder]);

  // A paginação já é feita no servidor (page/limit na query); fatiar de
  // novo aqui esvaziava a página 2+.
  const paginated = filteredAndSorted;

  const totalPages = Math.ceil(count / limit);

  if (authenticated === null) {
    return <main className="min-h-screen bg-slate-950 text-slate-100" />;
  }

  if (!authenticated) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 text-slate-100">
        <section className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-sky-400">Job Agent AI</p>
          <h1 className="mt-2 text-3xl font-bold">Minhas Candidaturas</h1>
          <p className="mt-4 text-sm text-slate-400">Faça login para gerenciar suas candidaturas.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-10 text-slate-100">
      <div className="mx-auto max-w-7xl">
        <AppNav />
        <header className="flex items-center justify-between mb-8">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-sky-400">Etapa 8</p>
            <h1 className="mt-2 text-3xl font-bold">Minhas Candidaturas</h1>
            <p className="mt-1 text-sm text-slate-400">Acompanhe e gerencie suas candidaturas às vagas.</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={openCreateModal}
              className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400 transition"
            >
              + Nova candidatura
            </button>
            <button onClick={signOut} className="rounded-lg border border-slate-700 px-4 py-2 text-sm">
              Sair
            </button>
          </div>
        </header>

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

        {/* Indicadores por status */}
        <div className="mb-6 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
          {STATUS_OPTIONS.map((opt) => {
            const total = statusCounts[opt.value] ?? 0;
            return (
              <div key={opt.value} className="rounded-lg border border-slate-800 bg-slate-900 p-4">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-[0.1em]">{opt.label}</p>
                <p className="mt-1 text-2xl font-bold text-slate-100">{total}</p>
              </div>
            );
          })}
        </div>

        {/* Filtros e busca */}
        <div className="mb-6 rounded-xl border border-slate-800 bg-slate-900 p-5">
          <div className="grid gap-4 md:grid-cols-4">
            <div className="relative">
              <label className="block text-xs font-semibold text-slate-400 mb-1">Buscar vaga ou empresa</label>
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Digite cargo ou empresa..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-sm focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">Status</label>
              <div className="flex flex-wrap gap-2">
                {STATUS_OPTIONS.map((opt) => {
                  const active = statusFilter.includes(opt.value);
                  return (
                    <button
                      key={opt.value}
                      onClick={() => {
                        const next = active
                          ? statusFilter.filter((s) => s !== opt.value)
                          : [...statusFilter, opt.value];
                        setStatusFilter(next);
                        setPage(1);
                      }}
                      className={`px-2 py-1 text-xs rounded border ${
                        active
                          ? "bg-sky-500 text-slate-950 border-sky-500"
                          : "border-slate-700 text-slate-300 hover:border-slate-500"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">Modalidade</label>
              <div className="flex flex-wrap gap-2">
                {WORK_MODE_OPTIONS.map((opt) => {
                  const active = workModeFilter.includes(opt.value);
                  return (
                    <button
                      key={opt.value}
                      onClick={() => {
                        const next = active
                          ? workModeFilter.filter((s) => s !== opt.value)
                          : [...workModeFilter, opt.value];
                        setWorkModeFilter(next);
                        setPage(1);
                      }}
                      className={`px-2 py-1 text-xs rounded border ${
                        active
                          ? "bg-sky-500 text-slate-950 border-sky-500"
                          : "border-slate-700 text-slate-300 hover:border-slate-500"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex items-end col-span-1 md:col-span-1 gap-2">
              <label className="text-xs font-semibold text-slate-400">Ordenar por</label>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs"
              >
                <option value="application_date">Data da candidatura</option>
                <option value="match_score">Compatibilidade</option>
                <option value="title">Vaga</option>
                <option value="company">Empresa</option>
                <option value="status">Status</option>
                <option value="created_at">Criado em</option>
              </select>
              <select
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as typeof sortOrder)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs ml-2"
              >
                <option value="desc">Decrescente</option>
                <option value="asc">Crescente</option>
              </select>
            </div>
          </div>
        </div>

        {/* Tabela de candidaturas */}
        <div className="rounded-xl border border-slate-800 bg-slate-900 overflow-hidden">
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
                    setWorkModeFilter([]);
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
                  <th className="px-4 py-3 text-xs font-semibold text-slate-400 uppercase">Vaga</th>
                  <th className="px-4 py-3 text-xs font-semibold text-slate-400 uppercase">Empresa</th>
                  <th className="px-4 py-3 text-xs font-semibold text-slate-400 uppercase">Local</th>
                  <th className="px-4 py-3 text-xs font-semibold text-slate-400 uppercase">Modalidade</th>
                  <th className="px-4 py-3 text-xs font-semibold text-slate-400 uppercase text-right">Compatibilidade</th>
                  <th className="px-4 py-3 text-xs font-semibold text-slate-400 uppercase">Candidatura</th>
                  <th className="px-4 py-3 text-xs font-semibold text-slate-400 uppercase">Status</th>
                  <th className="px-4 py-3 text-xs font-semibold text-slate-400 uppercase">Observações</th>
                  <th className="px-4 py-3 text-xs font-semibold text-slate-400 uppercase text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {paginated.map((app) => (
                  <tr key={app.id} className="border-b border-slate-800/50 hover:bg-slate-800/30 transition">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-100">{app.title}</div>
                      {app.source_url && (
                        <a
                          href={safeHttpUrl(app.source_url)}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 text-xs text-sky-400 hover:underline"
                        >
                          Ver vaga original
                        </a>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-300">{app.company}</td>
                    <td className="px-4 py-3 text-slate-300">
                      {formatLocation(app.city, app.state, app.country)}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-block px-2 py-0.5 rounded text-xs border ${
                        app.work_mode === "remote"
                          ? "bg-emerald-900/30 text-emerald-300 border-emerald-500/30"
                          : app.work_mode === "hybrid"
                            ? "bg-amber-900/30 text-amber-300 border-amber-500/30"
                            : app.work_mode === "on_site"
                              ? "bg-blue-900/30 text-blue-300 border-blue-500/30"
                              : "bg-slate-800 text-slate-400 border-slate-700"
                      }`}>
                        {applicationWorkModeLabels[(app.work_mode ?? "unspecified") as ApplicationWorkMode]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className={`font-semibold ${scoreColor(app.match_score)}`}>
                        {app.match_score !== null ? `${app.match_score}%` : "—"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-300">{formatDate(app.application_date)}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-block px-2 py-0.5 rounded text-xs border ${statusColor(app.status)}`}>
                        {applicationStatusLabels[app.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {app.notes ? (
                        <span className="flex items-center gap-1 text-emerald-400 cursor-pointer" onClick={() => { setSelectedApplication(app); setOpenDetail(true); }}>
                          <span>📝</span>
                          <span className="text-xs">Ver anotações</span>
                        </span>
                      ) : (
                        <span className="text-xs text-slate-500">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => {
                            setSelectedApplication(app);
                            setOpenDetail(true);
                          }}
                          className="p-2 text-slate-400 hover:text-slate-200 transition" title="Visualizar"
                        >
                          👁️
                        </button>
                        <button
                          onClick={() => {
                            setSelectedApplication(app);
                            populateForm(app);
                            setOpenEdit(true);
                          }}
                          className="p-2 text-sky-400 hover:text-sky-300 transition" title="Editar"
                        >
                          ✏️
                        </button>
                        <button
                          onClick={() => {
                            setDeleteId(app.id);
                            setOpenDelete(true);
                          }}
                          className="p-2 text-rose-400 hover:text-rose-300 transition" title="Excluir"
                        >
                          🗑️
                        </button>
                      </div>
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
              Página {page} de {totalPages} ({count} total)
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

        {/* Modal: Criar/Editar */}
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center ${
            openCreate || openEdit ? "" : "hidden"
          }`}
        >
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => { setOpenCreate(false); setOpenEdit(false); }} />
          <div className="bg-slate-900 rounded-xl border border-slate-700 p-6 max-w-md w-full mx-4 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-100">
                {openEdit ? "Editar candidatura" : "Nova candidatura"}
              </h2>
              <button
                onClick={() => { setOpenCreate(false); setOpenEdit(false); }}
                className="text-slate-400 hover:text-slate-200"
              >
                ✕
              </button>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); openEdit ? updateApplication() : createApplication(); }} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Título da vaga *</label>
                <input
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Empresa *</label>
                <input
                  type="text"
                  value={formCompany}
                  onChange={(e) => setFormCompany(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  required
                />
              </div>
              <div className="grid gap-4 md:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">Cidade</label>
                  <input
                    type="text"
                    value={formCity}
                    onChange={(e) => setFormCity(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">Estado</label>
                  <input
                    type="text"
                    value={formState}
                    onChange={(e) => setFormState(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">País</label>
                  <input
                    type="text"
                    value={formCountry}
                    onChange={(e) => setFormCountry(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Modalidade de trabalho</label>
                <select
                  value={formWorkMode ?? ""}
                  onChange={(e) => setFormWorkMode(e.target.value as ApplicationWorkMode | null)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-sm focus:border-sky-500 focus:outline-none"
                >
                  <option value="">Não informado</option>
                  {WORK_MODE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">Link da vaga original</label>
                  <input
                    type="url"
                    value={formSourceUrl}
                    onChange={(e) => setFormSourceUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">Score de compatibilidade (0-100)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={formMatchScore}
                    onChange={(e) => setFormMatchScore(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">Data da candidatura</label>
                  <input
                    type="datetime-local"
                    value={formApplicationDate}
                    onChange={(e) => setFormApplicationDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">Método de candidatura</label>
                  <select
                    value={formApplicationMethod}
                    onChange={(e) => setFormApplicationMethod(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  >
                    <option value="">Não informado</option>
                    <option value="website">Site da empresa</option>
                    <option value="email">E-mail</option>
                    <option value="linkedin">LinkedIn</option>
                    <option value="referral">Indicação</option>
                    <option value="agency">Consultoria</option>
                    <option value="other">Outro</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Status</label>
                <select
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as ApplicationStatus)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-sm focus:border-sky-500 focus:outline-none"
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Observações</label>
                <textarea
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  rows={4}
                  placeholder="Informações sobre a empresa, recrutador, retornos, entrevistas, próximos passos..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-4">
                <button
                  type="button"
                  onClick={() => { setOpenCreate(false); setOpenEdit(false); }}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={formBusy}
                  className="px-4 py-2 rounded-lg bg-sky-500 text-sm font-semibold text-slate-950 disabled:opacity-50 hover:bg-sky-400 transition"
                >
                  {formBusy ? "Salvando..." : openEdit ? "Salvar alterações" : "Criar candidatura"}
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Modal: Detalhes */}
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
                      {formatLocation(selectedApplication.city, selectedApplication.state, selectedApplication.country)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-400">Modalidade</p>
                    <p className="text-sm text-slate-100">
                      {applicationWorkModeLabels[(selectedApplication.work_mode ?? "unspecified") as ApplicationWorkMode]}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-400">Compatibilidade</p>
                    <p className={`text-sm font-bold ${scoreColor(selectedApplication.match_score)}`}>
                      {selectedApplication.match_score !== null ? `${selectedApplication.match_score}%` : "Não informado"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-400">Data da candidatura</p>
                    <p className="text-sm text-slate-100">{formatDate(selectedApplication.application_date)}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-400">Método</p>
                    <p className="text-sm text-slate-100">{selectedApplication.application_method ?? "Não informado"}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-400">Status</p>
                    <span className={`inline-block px-2 py-1 rounded text-xs border ${statusColor(selectedApplication.status)}`}>
                      {applicationStatusLabels[selectedApplication.status]}
                    </span>
                  </div>
                </div>
                {selectedApplication.source_url && (
                  <div>
                    <p className="text-xs font-semibold text-slate-400">Link original</p>
                    <a
                      href={safeHttpUrl(selectedApplication.source_url)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sm text-sky-400 hover:underline break-all"
                    >
                      {selectedApplication.source_url}
                    </a>
                  </div>
                )}
                <div>
                  <p className="text-xs font-semibold text-slate-400">Observações</p>
                  <div className="mt-1 rounded-lg border border-slate-700 bg-slate-950 p-3">
                    <p className="text-sm text-slate-300 whitespace-pre-wrap">
                      {selectedApplication.notes ?? "Sem observações."}
                    </p>
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-4">
                  <button
                    onClick={() => {
                      setOpenDetail(false);
                      setSelectedApplication(selectedApplication);
                      populateForm(selectedApplication);
                      setOpenEdit(true);
                    }}
                    className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800"
                  >
                    Editar
                  </button>
                  <button
                    onClick={() => {
                      setOpenDetail(false);
                      setDeleteId(selectedApplication.id);
                      setOpenDelete(true);
                    }}
                    className="px-4 py-2 rounded-lg border border-rose-700 text-sm text-rose-300 hover:bg-rose-900/30"
                  >
                    Excluir
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Modal: Excluir */}
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center ${
            openDelete ? "" : "hidden"
          }`}
        >
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setOpenDelete(false)} />
          <div className="bg-slate-900 rounded-xl border border-slate-700 p-6 max-w-md w-full mx-4 shadow-2xl">
            <h2 className="text-lg font-bold text-slate-100 mb-2">Confirmar exclusão</h2>
            <p className="text-sm text-slate-300 mb-6">
              Tem certeza de que deseja excluir esta candidatura? Esta ação não pode ser desfeita.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setOpenDelete(false)}
                className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                onClick={deleteApplication}
                disabled={formBusy}
                className="px-4 py-2 rounded-lg bg-rose-600 text-sm font-semibold text-slate-950 disabled:opacity-50 hover:bg-rose-500 transition"
              >
                {formBusy ? "Excluindo..." : "Excluir"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
