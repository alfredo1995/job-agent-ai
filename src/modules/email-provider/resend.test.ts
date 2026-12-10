import { describe, expect, it, vi, afterEach } from "vitest";
import { ResendEmailProvider, resendEmailProvider } from "./resend";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete process.env.RESEND_API_KEY;
  delete process.env.RESEND_FROM_EMAIL;
});

const baseMessage = {
  to: "recrutador@empresa.com",
  subject: "Candidatura: Dev",
  body: "Olá, candidato.",
  attachments: [],
};

describe("ResendEmailProvider", () => {
  it("reports not configured without env vars", () => {
    expect(resendEmailProvider.isConfigured()).toBe(false);
  });

  it("reports configured with env vars", () => {
    process.env.RESEND_API_KEY = "re_test";
    process.env.RESEND_FROM_EMAIL = "candidatura@dominio.com";
    expect(resendEmailProvider.isConfigured()).toBe(true);
  });

  it("fails cleanly when unconfigured", async () => {
    const provider = new ResendEmailProvider();
    const result = await provider.sendEmail(baseMessage);
    expect(result.success).toBe(false);
    expect(result.result).toBe("failed");
  });

  it("rejects invalid recipient email", async () => {
    process.env.RESEND_API_KEY = "re_test";
    process.env.RESEND_FROM_EMAIL = "candidatura@dominio.com";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await resendEmailProvider.sendEmail({ ...baseMessage, to: "not-an-email" });
    expect(result.success).toBe(false);
    expect(result.failure_reason).toContain("inválido");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends email successfully via Resend API", async () => {
    process.env.RESEND_API_KEY = "re_test";
    process.env.RESEND_FROM_EMAIL = "candidatura@dominio.com";
    process.env.RESEND_FROM_NAME = "Candidato";

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ id: "msg_abc123" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await resendEmailProvider.sendEmail(baseMessage);

    expect(result.success).toBe(true);
    expect(result.result).toBe("submitted");
    expect(result.external_id).toBe("msg_abc123");
    expect(result.confirmation_type).toBe("api_response");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers.Authorization).toBe("Bearer re_test");
    const body = JSON.parse(init.body);
    expect(body.to).toEqual(["recrutador@empresa.com"]);
    expect(body.from).toContain("candidatura@dominio.com");
  });

  it("returns failed on provider HTTP error", async () => {
    process.env.RESEND_API_KEY = "re_test";
    process.env.RESEND_FROM_EMAIL = "candidatura@dominio.com";

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      text: async () => JSON.stringify({ message: "domain not verified" }),
    }));

    const result = await resendEmailProvider.sendEmail(baseMessage);
    expect(result.success).toBe(false);
    expect(result.result).toBe("failed");
    expect(result.failure_reason).toContain("403");
    expect(result.evidence.http_status).toBe(403);
  });

  it("returns failed on network error", async () => {
    process.env.RESEND_API_KEY = "re_test";
    process.env.RESEND_FROM_EMAIL = "candidatura@dominio.com";

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("socket hangup")));

    const result = await resendEmailProvider.sendEmail(baseMessage);
    expect(result.success).toBe(false);
    expect(result.result).toBe("failed");
    expect(result.failure_reason).toContain("socket hangup");
  });

  it("filters out empty attachments", async () => {
    process.env.RESEND_API_KEY = "re_test";
    process.env.RESEND_FROM_EMAIL = "candidatura@dominio.com";

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ id: "msg_1" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await resendEmailProvider.sendEmail({
      ...baseMessage,
      attachments: [
        { name: "cv.pdf", content: "", mime_type: "application/pdf" },
        { name: "real.pdf", content: "YmFzZTY0", mime_type: "application/pdf" },
      ],
    });

    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.attachments).toHaveLength(1);
    expect(body.attachments[0].filename).toBe("real.pdf");
  });

  it("sends a stable Idempotency-Key derived from the message content", async () => {
    process.env.RESEND_API_KEY = "re_test";
    process.env.RESEND_FROM_EMAIL = "candidatura@dominio.com";

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ id: "msg_idem" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await resendEmailProvider.sendEmail(baseMessage);
    await resendEmailProvider.sendEmail(baseMessage);

    const key1 = fetchMock.mock.calls[0][1].headers["Idempotency-Key"];
    const key2 = fetchMock.mock.calls[1][1].headers["Idempotency-Key"];
    expect(key1).toBeTruthy();
    expect(key1).toBe(key2);
  });

  it("honors an explicit idempotencyKey from the caller", async () => {
    process.env.RESEND_API_KEY = "re_test";
    process.env.RESEND_FROM_EMAIL = "candidatura@dominio.com";

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ id: "msg_x" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await resendEmailProvider.sendEmail({ ...baseMessage, idempotencyKey: "jobagent-fixed-1" });
    expect(result.success).toBe(true);
    expect(fetchMock.mock.calls[0][1].headers["Idempotency-Key"]).toBe("jobagent-fixed-1");
  });

  it("retries transient 5xx with the same Idempotency-Key and then succeeds", async () => {
    process.env.RESEND_API_KEY = "re_test";
    process.env.RESEND_FROM_EMAIL = "candidatura@dominio.com";

    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        text: async () => "internal error",
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ id: "msg_retry" }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const result = await resendEmailProvider.sendEmail(baseMessage);
    expect(result.success).toBe(true);
    expect(result.external_id).toBe("msg_retry");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][1].headers["Idempotency-Key"])
      .toBe(fetchMock.mock.calls[1][1].headers["Idempotency-Key"]);
  });

  it("does not retry non-retryable 4xx errors", async () => {
    process.env.RESEND_API_KEY = "re_test";
    process.env.RESEND_FROM_EMAIL = "candidatura@dominio.com";

    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 422,
      text: async () => JSON.stringify({ message: "invalid payload" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await resendEmailProvider.sendEmail(baseMessage);
    expect(result.success).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
