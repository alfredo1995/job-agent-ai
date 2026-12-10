-- ============================================================================
-- ETAPA 10 — Persistência de match_score por usuário/vaga
-- ============================================================================
-- O score de compatibilidade é por (usuário, vaga) — jobs é tabela global.
-- Esta tabela permite ordenar /api/jobs/search por compatibilidade real sem
-- recalcular o matching a cada consulta.
-- ============================================================================

create table if not exists public.job_matches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  resume_id uuid references public.resumes(id) on delete set null,
  score integer not null check (score >= 0 and score <= 100),
  justification text,
  reasons jsonb not null default '{}'::jsonb,
  computed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, job_id)
);

alter table public.job_matches enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'job_matches'
      and policyname = 'Users manage own job matches'
  ) then
    execute 'create policy "Users manage own job matches"
      on public.job_matches for all
      using (auth.uid() = user_id)
      with check (auth.uid() = user_id)';
  end if;
end
$$;

create index if not exists job_matches_user_id_idx on public.job_matches(user_id);
create index if not exists job_matches_job_id_idx on public.job_matches(job_id);
create index if not exists job_matches_score_idx on public.job_matches(user_id, score desc);

-- Trigger para updated_at
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists job_matches_set_updated_at on public.job_matches;
create trigger job_matches_set_updated_at
  before update on public.job_matches
  for each row execute function public.set_updated_at();
