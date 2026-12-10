-- ============================================================================
-- ETAPA 11 — Correção de drift de schema (jobs.updated_at / job_sources.updated_at)
-- ============================================================================
-- O código escreve `updated_at` em jobs e job_sources
-- (job-discovery/service.ts: upsertJobs/upsertJobSource), mas a migration
-- de fundação não cria essas colunas. Elas foram adicionadas manualmente
-- via Management API em 2026-12-10 (PROJECT_STATUS.md) — sem este arquivo,
-- um banco novo criado só a partir de supabase/migrations quebraria no
-- discovery. Idempotente: pode ser aplicado em banco já corrigido.
-- ============================================================================

alter table public.jobs
  add column if not exists updated_at timestamptz not null default now();

alter table public.job_sources
  add column if not exists updated_at timestamptz not null default now();

-- Mantém updated_at automaticamente em updates futuros (mesma função da
-- migration job_matches; recriada aqui para esta migration ser autônoma).
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists jobs_set_updated_at on public.jobs;
create trigger jobs_set_updated_at
  before update on public.jobs
  for each row execute function public.set_updated_at();

drop trigger if exists job_sources_set_updated_at on public.job_sources;
create trigger job_sources_set_updated_at
  before update on public.job_sources
  for each row execute function public.set_updated_at();
