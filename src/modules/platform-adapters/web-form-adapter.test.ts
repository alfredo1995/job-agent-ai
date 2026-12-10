import { describe, expect, it, vi, afterEach } from "vitest";
import { webFormAdapter } from "./web-form-adapter";
import type { ResumeProfile } from "@/modules/resume-intelligence/schemas";
import type { Job } from "@/modules/job-discovery/schemas";
import type { MatchResult } from "@/modules/matching/schemas";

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

const mockProfile: ResumeProfile = {
  name: "Maria Silva",
  professional_summary: "Dev frontend.",
  technical_skills: [{ name: "React", category: "technical", level: "expert", inferred: false }],
  behavioral_skills: [],
  experiences: [],
  education: [],
  courses: [],
  certifications: [],
  languages: [],
  specific_knowledge: [],
  areas_of_expertise: [],
  compatible_roles: [],
};

const mockMatch: MatchResult = {
  job: mockJob,
  score: 80,
  breakdown: [],
  compatible_skills: [],
  relevant_experiences: [],
  met_requirements: [],
  unmet_requirements: [],
  gaps: [],
  justification: "Compatível.",
};

const docs = { adapted_resume_id: null, cover_letter: null, additional_files: [] };

function htmlResponse(html: string) {
  return { ok: true, status: 200, text: async () => html };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete process.env.JINA_API_KEY;
});

describe("WebFormAdapter", () => {
  it("reports supported (conditional analysis at submit time)", async () => {
    const support = await webFormAdapter.checkSupport(mockJob);
    expect(support.supported).toBe(true);
  });

  it("returns failed when page cannot be fetched", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("timeout")));
    delete process.env.JINA_API_KEY;

    const result = await webFormAdapter.submit(mockJob, mockProfile, mockMatch, docs);
    expect(result.result).toBe("failed");
    expect(result.failure_reason).toContain("Não foi possível acessar");
  });

  it("returns manual_action_required on CAPTCHA page", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(htmlResponse(`
      <html><body>
        <div class="g-recaptcha"></div>
        <form method="post" action="/apply"><input name="name" type="text"></form>
      </body></html>`)));

    const result = await webFormAdapter.submit(mockJob, mockProfile, mockMatch, docs);
    expect(result.result).toBe("manual_action_required");
    expect(result.confirmation_evidence.blockers).toContain("captcha_detected");
  });

  it("returns manual_action_required on login page", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(htmlResponse(`
      <html><body>
        <form method="post" action="/login">
          <input name="user" type="text">
          <input name="pass" type="password">
        </form>
      </body></html>`)));

    const result = await webFormAdapter.submit(mockJob, mockProfile, mockMatch, docs);
    expect(result.result).toBe("manual_action_required");
  });

  it("returns manual_action_required when required email field has no profile data", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(htmlResponse(`
      <html><body>
        <form method="post" action="/apply">
          <input name="full_name" type="text" required>
          <input name="email" type="email" required>
        </form>
      </body></html>`)));

    const result = await webFormAdapter.submit(mockJob, mockProfile, mockMatch, docs);
    expect(result.result).toBe("manual_action_required");
    expect(result.failure_reason).toContain("email");
  });

  it("returns manual_action_required for JS-only SPA", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(htmlResponse(`
      <html><body>
        <div id="root"></div>
        <script src="/a.js"></script><script src="/b.js"></script>
        <script src="/c.js"></script><script src="/d.js"></script>
      </body></html>`)));

    const result = await webFormAdapter.submit(mockJob, mockProfile, mockMatch, docs);
    expect(result.result).toBe("manual_action_required");
    expect(result.confirmation_evidence.looks_like_js_app).toBe(true);
  });

  it("returns manual_action_required for file upload forms", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(htmlResponse(`
      <html><body>
        <form method="post" action="/apply" enctype="multipart/form-data">
          <input name="full_name" type="text" required>
          <input name="cv" type="file" required>
        </form>
      </body></html>`)));

    const result = await webFormAdapter.submit(mockJob, mockProfile, mockMatch, docs);
    // cv é file input → não mapeado → mas name mapeia; missing required? cv não está em fields
    // hasFileInput → buildUrlEncodedPayload null → manual
    expect(result.result).toBe("manual_action_required");
  });

  it("submits urlencoded form and returns submitted on success message", async () => {
    const pageHtml = `
      <html><body>
        <form method="post" action="/apply">
          <input name="full_name" type="text" required>
          <input name="cover_letter" type="textarea"></textarea>
        </form>
      </body></html>`;

    const fetchMock = vi.fn()
      .mockResolvedValueOnce(htmlResponse(pageHtml))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => "<html>Thank you for your application!</html>",
      });
    vi.stubGlobal("fetch", fetchMock);

    const result = await webFormAdapter.submit(mockJob, mockProfile, mockMatch, docs);

    expect(result.result).toBe("submitted");
    expect(result.confirmation_type).toBe("web_response");
    expect(result.submission_method).toBe("web_form");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const postCall = fetchMock.mock.calls[1];
    expect(postCall[0]).toBe("https://empresa.com/apply");
    expect(postCall[1].method).toBe("POST");
    expect(postCall[1].headers["Content-Type"]).toBe("application/x-www-form-urlencoded");
    const body = new URLSearchParams(postCall[1].body);
    expect(body.get("full_name")).toBe("Maria Silva");
  });

  it("returns confirmation_pending on 2xx without confirmation message", async () => {
    const pageHtml = `
      <html><body>
        <form method="post" action="/apply">
          <input name="full_name" type="text" required>
        </form>
      </body></html>`;

    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(htmlResponse(pageHtml))
      .mockResolvedValueOnce({ ok: true, status: 200, text: async () => "<html>OK</html>" }));

    const result = await webFormAdapter.submit(mockJob, mockProfile, mockMatch, docs);
    expect(result.result).toBe("confirmation_pending");
  });

  it("returns failed on server rejection", async () => {
    const pageHtml = `
      <html><body>
        <form method="post" action="/apply">
          <input name="full_name" type="text" required>
        </form>
      </body></html>`;

    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(htmlResponse(pageHtml))
      .mockResolvedValueOnce({ ok: false, status: 422, text: async () => "Error: invalid" }));

    const result = await webFormAdapter.submit(mockJob, mockProfile, mockMatch, docs);
    expect(result.result).toBe("failed");
    expect(result.failure_reason).toContain("422");
  });

  it("submits GET forms via query string and returns submitted on success message", async () => {
    const pageHtml = `
      <html><body>
        <form method="get" action="/apply">
          <input name="full_name" type="text" required>
          <input name="cover_letter" type="textarea"></textarea>
        </form>
      </body></html>`;

    const fetchMock = vi.fn()
      .mockResolvedValueOnce(htmlResponse(pageHtml))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => "<html>Obrigado! Sua candidatura foi enviada.</html>",
      });
    vi.stubGlobal("fetch", fetchMock);

    const result = await webFormAdapter.submit(mockJob, mockProfile, mockMatch, docs);

    expect(result.result).toBe("submitted");
    const submitCall = fetchMock.mock.calls[1];
    expect(submitCall[1].method).toBe("GET");
    const url = new URL(String(submitCall[0]));
    expect(url.searchParams.get("full_name")).toBe("Maria Silva");
    expect(submitCall[1].body).toBeUndefined();
  });

  it("returns confirmation_pending on redirect after submit (never follows)", async () => {
    const pageHtml = `
      <html><body>
        <form method="post" action="/apply">
          <input name="full_name" type="text" required>
        </form>
      </body></html>`;

    const fetchMock = vi.fn()
      .mockResolvedValueOnce(htmlResponse(pageHtml))
      .mockResolvedValueOnce({
        ok: false,
        status: 302,
        headers: { get: () => "https://empresa.com/obrigado" },
        text: async () => "",
      });
    vi.stubGlobal("fetch", fetchMock);

    const result = await webFormAdapter.submit(mockJob, mockProfile, mockMatch, docs);
    expect(result.result).toBe("confirmation_pending");
    expect(fetchMock.mock.calls[1][1].redirect).toBe("manual");
  });

  it("returns failed for invalid job URL without fetching", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    delete process.env.JINA_API_KEY;

    const badJob = { ...mockJob, source_url: "not a url" };
    const result = await webFormAdapter.submit(badJob, mockProfile, mockMatch, docs);
    expect(result.result).toBe("failed");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
