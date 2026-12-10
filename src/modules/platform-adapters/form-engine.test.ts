import { describe, expect, it, vi, afterEach } from "vitest";
import {
  assertSafePublicUrl,
  parseHtmlForms,
  detectBlockers,
  mapFieldsToProfile,
  missingRequiredFields,
  buildUrlEncodedPayload,
  interpretSubmissionResponse,
  selectApplicationForm,
  analyzeJobPage,
  type HtmlForm,
} from "./form-engine";
import type { ResumeProfile } from "@/modules/resume-intelligence/schemas";
import type { Job } from "@/modules/job-discovery/schemas";

const mockProfile: ResumeProfile = {
  name: "Maria Silva",
  professional_summary: "Desenvolvedora frontend com 5 anos de experiência.",
  technical_skills: [
    { name: "React", category: "technical", level: "expert", inferred: false },
    { name: "TypeScript", category: "technical", level: "advanced", inferred: false },
  ],
  behavioral_skills: [],
  experiences: [
    {
      company: "TechCorp",
      title: "Frontend Developer",
      start_date: "2020-01",
      end_date: null,
      current: true,
      description: "Desenvolvimento de SPAs em React.",
      inferred: false,
    },
  ],
  education: [
    {
      institution: "USP",
      degree: "Bacharelado",
      field: "Ciência da Computação",
      start_date: null,
      end_date: null,
      inferred: false,
    },
  ],
  courses: [],
  certifications: [],
  languages: [{ language: "Português", proficiency: "nativo", inferred: false }],
  specific_knowledge: [],
  areas_of_expertise: ["Frontend"],
  compatible_roles: ["Frontend Developer"],
};

const mockJob: Job = {
  id: "job-1",
  source_id: null,
  external_id: "ext-1",
  source_url: "https://empresa.com/vagas/123",
  title: "Frontend Developer",
  company: "Empresa XYZ",
  description: "Vaga de frontend.",
  location: "Remoto",
  work_mode: "remote",
  employment_type: "full_time",
  salary_text: null,
  salary_min: null,
  salary_max: null,
  salary_currency: null,
  structured_data: {},
  published_at: "2026-12-01T10:00:00Z",
  expires_at: null,
  status: "active",
  first_seen_at: "2026-12-01T10:00:00Z",
  last_seen_at: "2026-12-01T10:00:00Z",
  match_score: null,
  match_reasons: [],
};

function makeForm(fields: HtmlForm["fields"], overrides: Partial<HtmlForm> = {}): HtmlForm {
  return {
    action: "/apply",
    method: "POST",
    enctype: "application/x-www-form-urlencoded",
    fields,
    hasFileInput: false,
    id: null,
    className: null,
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("assertSafePublicUrl", () => {
  it("accepts public https URLs", () => {
    expect(() => assertSafePublicUrl("https://jobs.example.com/apply")).not.toThrow();
  });

  it("rejects non-http protocols", () => {
    expect(() => assertSafePublicUrl("file:///etc/passwd")).toThrow(/Protocolo/);
    expect(() => assertSafePublicUrl("javascript:alert(1)")).toThrow(/Protocolo/);
  });

  it("rejects localhost and private IPs", () => {
    expect(() => assertSafePublicUrl("http://localhost:3000/x")).toThrow(/bloqueado/);
    expect(() => assertSafePublicUrl("http://192.168.1.1/admin")).toThrow(/bloqueado/);
    expect(() => assertSafePublicUrl("http://10.0.0.5/x")).toThrow(/bloqueado/);
  });

  it("rejects invalid URLs", () => {
    expect(() => assertSafePublicUrl("not a url")).toThrow(/inválida/);
  });
});

describe("parseHtmlForms", () => {
  it("parses inputs, selects and textareas", () => {
    const html = `
      <html><body>
      <form action="/apply" method="post">
        <input type="text" name="full_name" required>
        <input type="email" name="email" required>
        <select name="country"><option value="br">Brasil</option><option value="us">EUA</option></select>
        <textarea name="cover_letter"></textarea>
        <input type="hidden" name="token" value="abc">
        <input type="submit" value="Enviar">
      </form>
      </body></html>`;

    const { forms, hasJsApp } = parseHtmlForms(html);
    expect(forms).toHaveLength(1);
    const form = forms[0];
    expect(form.method).toBe("POST");
    expect(form.action).toBe("/apply");
    expect(form.fields.map((f) => f.name)).toEqual(
      expect.arrayContaining(["full_name", "email", "country", "cover_letter"]),
    );
    expect(form.fields.find((f) => f.name === "full_name")?.required).toBe(true);
    expect(form.fields.find((f) => f.name === "country")?.options).toContain("Brasil");
    expect(hasJsApp).toBe(false);
  });

  it("detects file inputs without adding them to fields", () => {
    const html = `<form method="post" action="/up"><input type="file" name="cv"><input type="text" name="name"></form>`;
    const { forms } = parseHtmlForms(html);
    expect(forms[0].hasFileInput).toBe(true);
    expect(forms[0].fields.map((f) => f.name)).toEqual(["name"]);
  });

  it("detects JS-only SPA without forms", () => {
    const html = `<html><body><div id="root"></div><script src="/a.js"></script><script src="/b.js"></script><script src="/c.js"></script><script src="/d.js"></script></body></html>`;
    const { forms, hasJsApp } = parseHtmlForms(html);
    expect(forms).toHaveLength(0);
    expect(hasJsApp).toBe(true);
  });
});

describe("detectBlockers", () => {
  it("detects CAPTCHA", () => {
    const html = `<html><body><div class="g-recaptcha"></div><form><input name="x"></form></body></html>`;
    const { forms } = parseHtmlForms(html);
    expect(detectBlockers(html, forms)).toContain("captcha_detected");
  });

  it("detects password/login forms", () => {
    const html = `<html><body><form><input type="password" name="senha"><input name="user"></form></body></html>`;
    const { forms } = parseHtmlForms(html);
    expect(detectBlockers(html, forms)).toContain("authentication_required");
  });

  it("returns empty for clean application page", () => {
    const html = `<html><body><h1>Vaga</h1><form method="post" action="/apply"><input name="name" type="text"></form></body></html>`;
    const { forms } = parseHtmlForms(html);
    expect(detectBlockers(html, forms)).toEqual([]);
  });
});

describe("mapFieldsToProfile", () => {
  it("maps name fields to real profile name", () => {
    const form = makeForm([
      { name: "full_name", type: "text", required: true, label: null, value: null },
      { name: "email", type: "email", required: true, label: null, value: null },
    ]);
    const mappings = mapFieldsToProfile(form, mockProfile, mockJob);
    const nameMapping = mappings.find((m) => m.field.name === "full_name");
    expect(nameMapping?.value).toBe("Maria Silva");
    expect(nameMapping?.source).toBe("profile");
  });

  it("maps cover letter/summary fields to derived profile text", () => {
    const form = makeForm([
      { name: "cover_letter", type: "textarea", required: false, label: null, value: null },
    ]);
    const mappings = mapFieldsToProfile(form, mockProfile, mockJob);
    expect(mappings[0].value).toContain("Desenvolvedora frontend");
    expect(mappings[0].source).toBe("derived");
  });

  it("never invents email/phone — marks as missing", () => {
    const form = makeForm([
      { name: "email", type: "email", required: true, label: null, value: null },
      { name: "phone", type: "tel", required: true, label: null, value: null },
    ]);
    const mappings = mapFieldsToProfile(form, mockProfile, mockJob);
    expect(mappings.every((m) => m.value === null)).toBe(true);
    expect(missingRequiredFields(mappings)).toHaveLength(2);
  });

  it("maps skills field to real skills list", () => {
    const form = makeForm([
      { name: "skills", type: "text", required: false, label: null, value: null },
    ]);
    const mappings = mapFieldsToProfile(form, mockProfile, mockJob);
    expect(mappings[0].value).toContain("React");
    expect(mappings[0].value).toContain("TypeScript");
  });
});

describe("buildUrlEncodedPayload", () => {
  it("builds urlencoded body with mapped values only", () => {
    const form = makeForm([
      { name: "full_name", type: "text", required: true, label: null, value: null },
      { name: "email", type: "email", required: true, label: null, value: null },
    ]);
    const mappings = mapFieldsToProfile(form, mockProfile, mockJob);
    // Força email mapeado manualmente para teste de payload
    mappings[1].value = "maria@real.com";
    mappings[1].source = "profile";

    const payload = buildUrlEncodedPayload("https://empresa.com/vagas/123", form, mappings);
    expect(payload).not.toBeNull();
    expect(payload?.method).toBe("POST");
    expect(payload?.url).toBe("https://empresa.com/apply");
    const params = new URLSearchParams(payload!.body);
    expect(params.get("full_name")).toBe("Maria Silva");
    expect(params.get("email")).toBe("maria@real.com");
  });

  it("returns null for file upload forms", () => {
    const form = makeForm(
      [{ name: "name", type: "text", required: true, label: null, value: "X" }],
      { hasFileInput: true },
    );
    const payload = buildUrlEncodedPayload("https://e.com/x", form, []);
    expect(payload).toBeNull();
  });

  it("builds GET payload with params in the URL (replacing existing query)", () => {
    const form = makeForm(
      [{ name: "full_name", type: "text", required: true, label: null, value: null }],
      { method: "GET", action: "/apply?old=1" },
    );
    const mappings = [
      { field: form.fields[0], value: "Maria Silva", source: "profile" as const },
    ];
    const payload = buildUrlEncodedPayload("https://empresa.com/vagas/123", form, mappings);
    expect(payload).not.toBeNull();
    expect(payload?.method).toBe("GET");
    expect(payload?.body).toBe("");
    const url = new URL(payload!.url);
    expect(url.pathname).toBe("/apply");
    expect(url.searchParams.get("full_name")).toBe("Maria Silva");
    expect(url.searchParams.has("old")).toBe(false);
  });

  it("appends mapped radio values and omits unmapped optional checkboxes", () => {
    const form = makeForm([
      { name: "full_name", type: "text", required: true, label: null, value: null },
      { name: "skills", type: "radio", required: false, label: null, value: "react" },
      { name: "agree", type: "checkbox", required: false, label: null, value: "yes" },
    ]);
    const mappings = [
      { field: form.fields[0], value: "Maria Silva", source: "profile" as const },
      { field: form.fields[1], value: "React", source: "derived" as const },
      { field: form.fields[2], value: null, source: "missing" as const },
    ];
    const payload = buildUrlEncodedPayload("https://empresa.com/vagas/123", form, mappings);
    const params = new URLSearchParams(payload!.body);
    expect(params.get("full_name")).toBe("Maria Silva");
    expect(params.get("skills")).toBe("React");
    expect(params.has("agree")).toBe(false);
  });
});

describe("interpretSubmissionResponse", () => {
  it("detects success message", () => {
    const r = interpretSubmissionResponse(200, "<html>Thank you for your application!</html>");
    expect(r.result).toBe("submitted");
  });

  it("returns confirmation_pending for 2xx without clear message", () => {
    const r = interpretSubmissionResponse(200, "<html>OK</html>");
    expect(r.result).toBe("confirmation_pending");
  });

  it("returns failed for 4xx/5xx", () => {
    const r = interpretSubmissionResponse(422, "<html>Error: required field missing</html>");
    expect(r.result).toBe("failed");
  });

  it("returns confirmation_pending when success and failure signals coexist", () => {
    const r = interpretSubmissionResponse(200, "<html>Thank you! There was an error saving your profile.</html>");
    expect(r.result).toBe("confirmation_pending");
  });

  it("returns confirmation_pending on redirect after submit", () => {
    const r = interpretSubmissionResponse(302, "");
    expect(r.result).toBe("confirmation_pending");
    expect(r.evidence.confirmation_signal).toBe("redirect_after_submit");
  });
});

describe("selectApplicationForm", () => {
  it("prefers application form over search form", () => {
    const search: HtmlForm = {
      action: "/search", method: "GET", enctype: "application/x-www-form-urlencoded",
      fields: [{ name: "q", type: "text", required: false, label: null, value: null }],
      hasFileInput: false, id: null, className: null,
    };
    const apply = makeForm([
      { name: "full_name", type: "text", required: true, label: null, value: null },
      { name: "cover_letter", type: "textarea", required: false, label: null, value: null },
    ], { action: "/apply" });
    expect(selectApplicationForm([search, apply])).toBe(apply);
  });
});

describe("analyzeJobPage", () => {
  it("fetches and parses a page via direct fetch", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      text: async () => `<html><body><form method="post" action="/apply"><input name="name" type="text" required></form></body></html>`,
    }));

    const analysis = await analyzeJobPage("https://empresa.com/job/1");
    expect(analysis.fetched).toBe(true);
    expect(analysis.forms).toHaveLength(1);
    expect(analysis.blockers).toEqual([]);
  });

  it("returns fetched=false on network error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")));
    delete process.env.JINA_API_KEY;

    const analysis = await analyzeJobPage("https://empresa.com/job/1");
    expect(analysis.fetched).toBe(false);
    expect(analysis.fetch_error).toContain("network down");
  });

  it("uses Jina fallback when direct fetch fails and key exists", async () => {
    process.env.JINA_API_KEY = "test-key";
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error("HTTP 429"))
      .mockResolvedValueOnce({
        ok: true,
        text: async () => `<html><body><form method="post"><input name="name"></form></body></html>`,
      });
    vi.stubGlobal("fetch", fetchMock);

    const analysis = await analyzeJobPage("https://wwr.example.com/feed");
    expect(analysis.fetched).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain("r.jina.ai");
    delete process.env.JINA_API_KEY;
  });

  it("follows public redirects revalidating each hop", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 301,
        headers: { get: (name: string) => (name === "location" ? "https://empresa.com/nova-pagina" : null) },
        text: async () => "",
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => `<html><body><form method="post" action="/apply"><input name="name" type="text" required></form></body></html>`,
      });
    vi.stubGlobal("fetch", fetchMock);
    delete process.env.JINA_API_KEY;

    const analysis = await analyzeJobPage("https://empresa.com/antiga");
    expect(analysis.fetched).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toBe("https://empresa.com/nova-pagina");
    expect(fetchMock.mock.calls[0][1].redirect).toBe("manual");
  });

  it("blocks redirects to private/metadata addresses (SSRF via redirect)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: false,
      status: 302,
      headers: { get: (name: string) => (name === "location" ? "http://169.254.169.254/latest/meta-data/" : null) },
      text: async () => "",
    }));
    delete process.env.JINA_API_KEY;

    const analysis = await analyzeJobPage("https://empresa.com/antiga");
    expect(analysis.fetched).toBe(false);
    expect(analysis.fetch_error).toContain("bloqueado");
  });
});
