import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createApplication,
  getApplications,
  getApplicationById,
  updateApplication,
  deleteApplication,
  getApplicationStatusCounts,
} from "@/modules/applications/service";
import type { CreateApplicationInput, UpdateApplicationInput } from "@/modules/applications/schemas";
import { applicationMethodSchema } from "@/modules/applications/schemas";

const baseApps: Record<string, unknown>[] = [
  {
    id: "app-1",
    user_id: "user-123",
    job_id: null,
    title: "Frontend Developer",
    company: "TechCorp",
    city: "São Paulo",
    state: "SP",
    country: "Brasil",
    work_mode: "hybrid",
    source_url: "https://example.com/job/1",
    match_score: 85,
    application_date: "2026-12-01T10:00:00Z",
    application_method: "website",
    status: "submitted",
    notes: "Primeira candidatura",
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
  },
  {
    id: "app-2",
    user_id: "user-123",
    job_id: "8a3f1c2e-4b5d-4e6f-8a7b-9c0d1e2f3a4b",
    title: "Backend Developer",
    company: "StartupXYZ",
    city: "Rio de Janeiro",
    state: "RJ",
    country: "Brasil",
    work_mode: "remote",
    source_url: null,
    match_score: 90,
    application_date: "2026-12-02T10:00:00Z",
    application_method: "linkedin",
    status: "interviewing",
    notes: null,
    created_at: "2026-12-02T10:00:00Z",
    updated_at: "2026-12-02T10:00:00Z",
  },
  {
    id: "app-3",
    user_id: "user-456",
    job_id: null,
    title: "Designer",
    company: "Criativa",
    city: null,
    state: null,
    country: null,
    work_mode: null,
    source_url: null,
    match_score: null,
    application_date: "2026-12-03T10:00:00Z",
    application_method: null,
    status: "interested",
    notes: null,
    created_at: "2026-12-03T10:00:00Z",
    updated_at: "2026-12-03T10:00:00Z",
  },
];

function freshApps() {
  return JSON.parse(JSON.stringify(baseApps));
}

function makeTableMock(apps: Record<string, unknown>[]) {
  const filters: ((a: Record<string, unknown>) => boolean)[] = [];

  function applyFilters() {
    let result = apps;
    for (const fn of filters) {
      result = result.filter(fn);
    }
    return result;
  }

  const base: Record<string, unknown> = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn((col: string, val: string) => {
      filters.push((a) => (a[col] as string) === val);
      return base;
    }),
    or: vi.fn().mockReturnThis(),
    in: vi.fn((col: string, vals: string[]) => {
      filters.push((a) => vals.includes(a[col] as string));
      return base;
    }),
    order: vi.fn().mockReturnThis(),
    range: vi.fn((start: number, end: number) => {
      const result = applyFilters();
      return { data: result.slice(start, end + 1), error: null, count: applyFilters().length };
    }),
    maybeSingle: vi.fn(() => {
      const result = applyFilters();
      return { data: result[0] ?? null, error: null };
    }),
    single: vi.fn(() => {
      const result = applyFilters();
      return { data: result[0] ?? null, error: result[0] ? null : { message: "not found" } };
    }),
    then: (onFulfilled: (val: unknown) => void) =>
      onFulfilled({ data: applyFilters(), error: null, count: applyFilters().length }),
  };

  base.insert = vi.fn((payload: Record<string, unknown>) => {
    const id = `app-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const newApp = {
      ...payload,
      id,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    apps.push(newApp);
    return {
      select: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: newApp, error: null }),
    };
  });

  base.update = vi.fn((payload: Record<string, unknown>) => {
    return {
      eq: vi.fn((col: string, val: string) => {
        return {
          eq: vi.fn((c2: string, v2: string) => {
            return {
              select: vi.fn().mockReturnThis(),
              single: vi.fn(() => {
                const idx = apps.findIndex((a) => a.id === val && a.user_id === v2);
                if (idx === -1) {
                  return { data: null, error: { message: "not found" } };
                }
                apps[idx] = { ...apps[idx], ...payload, updated_at: new Date().toISOString() };
                return { data: apps[idx], error: null };
              }),
            };
          }),
        };
      }),
    };
  });

  base.delete = vi.fn(() => {
    return {
      eq: vi.fn((col: string, val: string) => {
        return {
          eq: vi.fn((c2: string, v2: string) => {
            const idx = apps.findIndex((a) => a.id === val && a.user_id === v2);
            const result =
              idx === -1
                ? { data: [], error: null }
                : { data: [{ id: apps[idx].id }], error: null };
            if (idx !== -1) {
              apps.splice(idx, 1);
            }
            const thenable = {
              select: vi.fn(() => Promise.resolve(result)),
              then: (onFulfilled: (v: unknown) => void) => onFulfilled(result),
            };
            return thenable;
          }),
        };
      }),
    };
  });

  return base;
}

function makeSupabaseMock() {
  const apps = freshApps();
  return {
    from: vi.fn((table: string) => {
      if (table !== "application_records") {
        return {};
      }
      return makeTableMock(apps);
    }),
  } as unknown as SupabaseClient;
}

describe("Applications service", () => {
  const baseUserId = "user-123";

  it("createApplication cria candidatura com sucesso", async () => {
    const supabase = makeSupabaseMock();
    const input: CreateApplicationInput = {
      title: "Full Stack Developer",
      company: "Nova Empresa",
      city: "Belo Horizonte",
      state: "MG",
      country: "Brasil",
      work_mode: "remote",
      source_url: "https://example.com/job/2",
      match_score: 75,
      application_date: "2026-12-05T10:00:00Z",
      application_method: "email",
      status: "interested",
      notes: "Observação inicial",
    };
    const { application, error } = await createApplication(supabase, baseUserId, input);
    expect(error).toBeNull();
    expect(application).toBeDefined();
    expect(application?.title).toBe("Full Stack Developer");
    expect(application?.company).toBe("Nova Empresa");
    expect(application?.status).toBe("interested");
    expect(application?.user_id).toBe(baseUserId);
  });

  it("createApplication detecta duplicidade por job_id", async () => {
    const supabase = makeSupabaseMock();
    const input: CreateApplicationInput = {
      title: "Backend Developer",
      company: "StartupXYZ",
      job_id: "8a3f1c2e-4b5d-4e6f-8a7b-9c0d1e2f3a4b",
    };
    const { application, error } = await createApplication(supabase, baseUserId, input);
    expect(error).toContain("Já existe uma candidatura");
    expect(application).toBeNull();
  });

  it("createApplication rejeita dados inválidos", async () => {
    const supabase = makeSupabaseMock();
    const input: CreateApplicationInput = {
      title: "",
      company: "Empresa",
    };
    const { application, error } = await createApplication(supabase, baseUserId, input);
    expect(error).toBe("Dados inválidos.");
    expect(application).toBeNull();
  });

  it("getApplications lista candidaturas do usuário", async () => {
    const supabase = makeSupabaseMock();
    const { applications, count, error } = await getApplications(supabase, baseUserId, {
      page: 1,
      limit: 20,
      sort_by: "application_date",
      sort_order: "desc",
    });
    expect(error).toBeNull();
    expect(count).toBe(2);
    expect(applications.length).toBe(2);
    for (const app of applications) {
      expect(app.user_id).toBe(baseUserId);
    }
  });

  it("getApplications filtra por status", async () => {
    const supabase = makeSupabaseMock();
    const { applications, error } = await getApplications(supabase, baseUserId, {
      page: 1,
      limit: 20,
      status: ["submitted"],
      sort_by: "application_date",
      sort_order: "desc",
    });
    expect(error).toBeNull();
    expect(applications.length).toBe(1);
    expect(applications[0].status).toBe("submitted");
  });

  it("getApplications busca por texto", async () => {
    const supabase = makeSupabaseMock();
    const { applications, error } = await getApplications(supabase, baseUserId, {
      page: 1,
      limit: 20,
      search: "Frontend",
      sort_by: "application_date",
      sort_order: "desc",
    });
    expect(error).toBeNull();
    expect(applications.length).toBeGreaterThanOrEqual(1);
  });

  it("getApplicationById retorna candidatura existente", async () => {
    const supabase = makeSupabaseMock();
    const { application, error } = await getApplicationById(supabase, baseUserId, "app-1");
    expect(error).toBeNull();
    expect(application).toBeDefined();
    expect(application?.id).toBe("app-1");
    expect(application?.title).toBe("Frontend Developer");
  });

  it("getApplicationById não retorna candidatura de outro usuário", async () => {
    const supabase = makeSupabaseMock();
    const { application, error } = await getApplicationById(supabase, baseUserId, "app-3");
    expect(error).toBeNull();
    expect(application).toBeNull();
  });

  it("getApplicationById retorna null para ID inexistente", async () => {
    const supabase = makeSupabaseMock();
    const { application, error } = await getApplicationById(supabase, baseUserId, "inexistente");
    expect(error).toBeNull();
    expect(application).toBeNull();
  });

  it("updateApplication atualiza candidatura existente", async () => {
    const supabase = makeSupabaseMock();
    const input: UpdateApplicationInput = {
      status: "approved",
      notes: "Aprovado na vaga!",
    };
    const { application, error } = await updateApplication(supabase, baseUserId, "app-1", input);
    expect(error).toBeNull();
    expect(application).toBeDefined();
    expect(application?.status).toBe("approved");
    expect(application?.notes).toBe("Aprovado na vaga!");
  });

  it("updateApplication rejeita dados inválidos", async () => {
    const supabase = makeSupabaseMock();
    const input: UpdateApplicationInput = {
      title: "",
    };
    const { application, error } = await updateApplication(supabase, baseUserId, "app-1", input);
    expect(error).toBe("Dados inválidos.");
    expect(application).toBeNull();
  });

  it("updateApplication retorna null para ID inexistente", async () => {
    const supabase = makeSupabaseMock();
    const { application, error } = await updateApplication(supabase, baseUserId, "inexistente", {
      status: "approved",
    });
    expect(error).toBe("not found");
    expect(application).toBeNull();
  });

  it("deleteApplication exclui candidatura existente", async () => {
    const supabase = makeSupabaseMock();
    const { error, deleted } = await deleteApplication(supabase, baseUserId, "app-1");
    expect(error).toBeNull();
    expect(deleted).toBe(true);
  });

  it("deleteApplication não exclui candidatura de outro usuário", async () => {
    const supabase = makeSupabaseMock();
    const { error, deleted } = await deleteApplication(supabase, baseUserId, "app-3");
    expect(error).toBeNull();
    expect(deleted).toBe(false);
    const { applications } = await getApplications(supabase, "user-456", {
      page: 1,
      limit: 20,
      sort_by: "application_date",
      sort_order: "desc",
    });
    expect(applications.length).toBe(1);
    expect(applications[0].id).toBe("app-3");
  });

  it("getApplicationStatusCounts retorna contagem por status", async () => {
    const supabase = makeSupabaseMock();
    const { counts, error } = await getApplicationStatusCounts(supabase, baseUserId);
    expect(error).toBeNull();
    expect(counts["submitted"]).toBe(1);
    expect(counts["interviewing"]).toBe(1);
  });

  it("createApplication sem job_id permite candidatura manual", async () => {
    const supabase = makeSupabaseMock();
    const input: CreateApplicationInput = {
      title: "Candidatura manual",
      company: "Empresa X",
    };
    const { application, error } = await createApplication(supabase, baseUserId, input);
    expect(error).toBeNull();
    expect(application?.job_id).toBeNull();
    expect(application?.title).toBe("Candidatura manual");
  });

  it("isola dados entre usuários na listagem", async () => {
    const supabase = makeSupabaseMock();
    const { applications: appsUser1 } = await getApplications(supabase, baseUserId, {
      page: 1,
      limit: 20,
      sort_by: "application_date",
      sort_order: "desc",
    });
    const { applications: appsUser2 } = await getApplications(supabase, "user-456", {
      page: 1,
      limit: 20,
      sort_by: "application_date",
      sort_order: "desc",
    });
    expect(appsUser1.length).toBe(2);
    expect(appsUser2.length).toBe(1);
    expect(appsUser2[0].id).toBe("app-3");
  });
});

describe("applicationMethodSchema", () => {
  it("rejeita 'automatic' (não é um método de candidatura válido)", () => {
    expect(applicationMethodSchema.safeParse("automatic").success).toBe(false);
  });

  it("aceita métodos válidos: website, email, manual, web_form", () => {
    for (const method of ["website", "email", "manual", "web_form", "other"]) {
      expect(applicationMethodSchema.safeParse(method).success).toBe(true);
    }
  });
});
