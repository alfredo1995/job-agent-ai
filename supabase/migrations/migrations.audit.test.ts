import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

describe("Supabase migration audit contracts", () => {
  it("mantém bucket de currículos privado", async () => {
    const sql = await readFile(
      "supabase/migrations/20261206000000_foundation.sql",
      "utf8",
    );
    expect(sql).toContain("bucket_id = 'resumes'");
    expect(sql).toContain("values ('resumes', 'resumes', false)");
  });

  it("define RLS nas tabelas pessoais da Etapa 2", async () => {
    const sql = await readFile(
      "supabase/migrations/20261206010000_resume_intelligence.sql",
      "utf8",
    );
    expect(sql).toContain("alter table public.resume_experiences enable row level security");
    expect(sql).toContain("alter table public.resume_skills enable row level security");
    expect(sql).toContain("alter table public.resume_processing_logs enable row level security");
    expect(sql).toContain("alter table public.processing_tasks enable row level security");
  });

  it("isola objetos do Storage pelo primeiro segmento do caminho", async () => {
    const sql = await readFile(
      "supabase/migrations/20261206000000_foundation.sql",
      "utf8",
    );
    expect(sql).toContain("auth.uid()::text = (storage.foldername(name))[1]");
  });
});
