import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFreeDiscoveryProvider } from "./free-discovery";

const wwrItem = (title: string, state: string, linkQuery: string) =>
  `<item><title>${title}</title><region>North America</region><country></country><state>${state}</state><category>Programming</category><type>Full-Time</type><description>&lt;p&gt;&lt;strong&gt;Headquarters:&lt;/strong&gt; Austin&lt;/p&gt;</description><pubDate>Wed, 10 Dec 2026 10:00:00 GMT</pubDate><guid>guid-${title}</guid><link>https://example.com/jobs/${encodeURIComponent(title)}?${linkQuery}</link></item>`;

const remotiveItem = (title: string, company: string) =>
  `<item><title>${title}</title><company>${company}</company><location>Worldwide</location><type>full_time</type><guid isPermaLink="false">https://remotive.example/${title}</guid><link>https://remotive.example/${title}</link><pubDate>Wed, 10 Dec 2026 10:00:00 GMT</pubDate><description>Desc</description></item>`;

const rss = (items: string[]) =>
  `<?xml version="1.0"?><rss version="2.0"><channel><title>Feed</title>${items.join("")}</channel></rss>`;

function mockFetchByUrl(bodies: Record<string, string>) {
  return vi.fn(async (input: unknown) => {
    const url = String(input);
    const body = bodies[url];
    if (body === undefined) throw new Error(`unexpected url ${url}`);
    return { ok: true, status: 200, text: async () => body };
  });
}

beforeEach(() => {
  vi.stubGlobal("fetch", mockFetchByUrl({}));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("FreeDiscoveryProvider (Etapa 13)", () => {
  it("extrai empresa do prefixo do título e região/estado do WWR, decodifica &amp; e limpa tags", async () => {
    const body = rss([
      wwrItem("Cosella: Sales Closer", "Texas", "utm_source=rss&amp;utm_medium=feed"),
    ]);
    vi.stubGlobal("fetch", mockFetchByUrl({ "https://wwr.example/rss": body }));
    const provider = createFreeDiscoveryProvider(["https://wwr.example/rss"]);
    const jobs = await provider.search({ page: 1, limit: 20, sort_by: "date", sort_order: "desc" });

    expect(jobs).toHaveLength(1);
    expect(jobs[0].company).toBe("Cosella");
    expect(jobs[0].location).toContain("Texas");
    expect(jobs[0].employment_type).toBe("full_time");
    expect(jobs[0].work_mode).toBe("remote");
    expect(jobs[0].source_url).toContain("utm_source=rss&utm_medium=feed");
    expect(jobs[0].description).toContain("Headquarters: Austin");
    expect(jobs[0].description).not.toContain("strongHeadquarters");
  });

  it("extrai company/location/type de tags próprias (Remotive)", async () => {
    const body = rss([remotiveItem("Designer", "Acme Inc")]);
    vi.stubGlobal("fetch", mockFetchByUrl({ "https://remotive.example/feed": body }));
    const provider = createFreeDiscoveryProvider(["https://remotive.example/feed"]);
    const jobs = await provider.search({ page: 1, limit: 20, sort_by: "date", sort_order: "desc" });

    expect(jobs[0].company).toBe("Acme Inc");
    expect(jobs[0].location).toBe("Worldwide");
    expect(jobs[0].employment_type).toBe("full_time");
  });

  it("limita por fonte: segunda fonte contribui mesmo com 100 itens na primeira", async () => {
    const many = Array.from({ length: 100 }, (_, i) =>
      wwrItem(`Company${i}: Role ${i}`, "Texas", "utm_source=rss"),
    );
    const few = rss([remotiveItem("OnlyFromSecond", "SecondCo")]);
    vi.stubGlobal(
      "fetch",
      mockFetchByUrl({
        "https://wwr.example/rss": rss(many),
        "https://remotive.example/feed": few,
      }),
    );
    const provider = createFreeDiscoveryProvider([
      "https://wwr.example/rss",
      "https://remotive.example/feed",
    ]);
    const jobs = await provider.search({ page: 1, limit: 20, sort_by: "date", sort_order: "desc" });

    expect(jobs.some((j) => j.title === "OnlyFromSecond")).toBe(true);
    expect(jobs.length).toBeLessThanOrEqual(100);
  });

  it("deduplica por source_url entre fontes", async () => {
    const body = rss([remotiveItem("Dup Job", "DupCo")]);
    vi.stubGlobal(
      "fetch",
      mockFetchByUrl({
        "https://a.example/feed": body,
        "https://b.example/feed": body,
      }),
    );
    const provider = createFreeDiscoveryProvider([
      "https://a.example/feed",
      "https://b.example/feed",
    ]);
    const jobs = await provider.search({ page: 1, limit: 20, sort_by: "date", sort_order: "desc" });
    expect(jobs).toHaveLength(1);
  });

  it("falha em uma fonte não interrompe as demais", async () => {
    const good = rss([remotiveItem("Survivor", "GoodCo")]);
    vi.stubGlobal(
      "fetch",
      mockFetchByUrl({ "https://good.example/feed": good }),
    );
    const provider = createFreeDiscoveryProvider([
      "https://bad.example/feed",
      "https://good.example/feed",
    ]);
    const jobs = await provider.search({ page: 1, limit: 20, sort_by: "date", sort_order: "desc" });
    expect(jobs).toHaveLength(1);
    expect(jobs[0].title).toBe("Survivor");
  });
});
