-- ============================================================================
-- JOB AGENT AI — Migrations pendentes das Etapas 5–8 (execução manual)
-- ============================================================================
-- Arquivo consolidado e IDEMPOTENTE para colar no Supabase SQL Editor.
-- Pode ser executado mais de uma vez sem erros e sem duplicar objetos.
--
-- Estado atual do banco (diagnóstico 2026-12-10):
--   APLICADO:  foundation.sql, resume_intelligence.sql
--   PENDENTE:  jobs-salary-columns, applications-extensions,
--              autonomous-agent-tables, etapa-d-agent-locks,
--              etapa-d-application-evidence
--
-- Ordem de execução (respeita dependências):
--   1. jobs: colunas de salário
--   2. application_records: extensão de campos (depende de jobs.id existente)
--   3. Tabelas do agente autônomo (agent_configs, agent_executions,
--      recruiter_contacts, email_logs) — referenciam jobs e auth.users
--   4. agent_locks (locks distribuídos do agente)
--   5. application_evidence + colunas extras em application_records
-- ============================================================================


-- ============================================================================
-- ETAPA 5 — Colunas de salário na tabela jobs
-- Origem: supabase/migrations/20261208000000-jobs-salary-columns.sql
-- O que faz: adiciona faixa salarial às vagas descobertas para o matching
-- engine ponderar compatibilidade financeira.
-- ============================================================================
alter table public.jobs
  add column if not exists salary_min numeric,
  add column if not exists salary_max numeric,
  add column if not exists salary_currency varchar(3);

create index if not exists jobs_salary_min_idx on public.jobs(salary_min);
create index if not exists jobs_salary_max_idx on public.jobs(salary_max);


-- ============================================================================
-- ETAPA 8 — Extensão de application_records (campos da candidatura)
-- Origem: supabase/migrations/20261208010000-applications-extensions.sql
-- O que faz: transforma application_records em tabela de histórico de
-- candidaturas com título, empresa, local, origem, score e observações.
-- Também torna job_id opcional (candidaturas manuais não têm vaga associada)
-- e cria constraint única (user_id, job_id).
-- ============================================================================
alter table public.application_records
  alter column job_id drop not null,
  add column if not exists title text not null default '',
  add column if not exists company text not null default '',
  add column if not exists city text,
  add column if not exists state text,
  add column if not exists country text,
  add column if not exists work_mode text check (work_mode in ('remote', 'hybrid', 'on_site', 'unspecified')),
  add column if not exists source_url text,
  add column if not exists match_score integer check (match_score >= 0 and match_score <= 100),
  add column if not exists application_date timestamptz not null default now(),
  add column if not exists application_method text,
  add column if not exists status text not null default 'interested',
  add column if not exists notes text;

-- Constraint única (user_id, job_id) — apenas se ainda não existir.
-- Nota: job_id NULL permite múltiplas candidaturas manuais por usuário.
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'application_records_user_job_unique'
  ) then
    alter table public.application_records
      add constraint application_records_user_job_unique unique (user_id, job_id);
  end if;
end
$$;

alter table public.application_records enable row level security;

-- Policy idempotente: não recria se já existir (a policy original
-- "Users manage own application records" da foundation continua válida;
-- esta adiciona a mesma regra com nome descritivo apenas se ausente).
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'application_records'
      and policyname = 'Users manage own applications'
  ) then
    execute 'create policy "Users manage own applications"
      on public.application_records for all
      using (auth.uid() = user_id)
      with check (auth.uid() = user_id)';
  end if;
end
$$;

create index if not exists application_records_user_id_idx on public.application_records(user_id);
create index if not exists application_records_status_idx on public.application_records(status);
create index if not exists application_records_job_id_idx on public.application_records(job_id);


-- ============================================================================
-- ETAPA 7/C — Tabelas do agente autônomo
-- Origem: supabase/migrations/20261208020000-autonomous-agent-tables.sql
-- O que faz: cria agent_configs (preferências do usuário), agent_executions
-- (log de execuções), recruiter_contacts (contatos de recrutadores) e
-- email_logs (registro de e-mails). Estende application_records com flags
-- de automação. Todas com RLS por user_id.
-- ============================================================================

-- Configuração do agente autônomo por usuário
create table if not exists public.agent_configs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade unique,
  desired_roles text[] not null default '{}'::text[],
  desired_areas text[] not null default '{}'::text[],
  seniority text[] not null default '{}'::text[],
  locations text[] not null default '{}'::text[],
  work_modes text[] not null default '{}'::text[],
  contract_types text[] not null default '{}'::text[],
  salary_min numeric,
  salary_currency varchar(3),
  languages_required text[] not null default '{}'::text[],
  restrictions text,
  min_match_score integer not null default 70 check (min_match_score >= 0 and min_match_score <= 100),
  discovery_frequency_minutes integer not null default 60 check (discovery_frequency_minutes >= 15),
  max_applications_per_day integer not null default 5 check (max_applications_per_day >= 0),
  max_emails_per_day integer not null default 5 check (max_emails_per_day >= 0),
  auto_apply_enabled boolean not null default false,
  auto_email_enabled boolean not null default false,
  agent_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.agent_configs enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'agent_configs'
      and policyname = 'Users manage own agent config'
  ) then
    execute 'create policy "Users manage own agent config"
      on public.agent_configs for all
      using (auth.uid() = user_id)
      with check (auth.uid() = user_id)';
  end if;
end
$$;

create index if not exists agent_configs_user_id_idx on public.agent_configs(user_id);

-- Log de execuções do agente
create table if not exists public.agent_executions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  execution_type text not null check (execution_type in ('discovery', 'matching', 'application', 'email', 'recovery')),
  status text not null check (status in ('queued', 'processing', 'completed', 'failed', 'paused')),
  jobs_discovered integer not null default 0,
  jobs_matched integer not null default 0,
  applications_created integer not null default 0,
  applications_sent integer not null default 0,
  emails_sent integer not null default 0,
  errors jsonb not null default '[]'::jsonb,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  metadata jsonb not null default '{}'::jsonb
);

alter table public.agent_executions enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'agent_executions'
      and policyname = 'Users read own agent executions'
  ) then
    execute 'create policy "Users read own agent executions"
      on public.agent_executions for all
      using (auth.uid() = user_id)
      with check (auth.uid() = user_id)';
  end if;
end
$$;

create index if not exists agent_executions_user_id_idx on public.agent_executions(user_id);
create index if not exists agent_executions_status_idx on public.agent_executions(status);
create index if not exists agent_executions_started_at_idx on public.agent_executions(started_at);

-- Contatos de recrutadores encontrados
create table if not exists public.recruiter_contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id uuid references public.jobs(id) on delete set null,
  name text,
  email text not null,
  role text,
  company text,
  source_url text,
  linkedin_url text,
  contacted boolean not null default false,
  contacted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.recruiter_contacts enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'recruiter_contacts'
      and policyname = 'Users manage own recruiter contacts'
  ) then
    execute 'create policy "Users manage own recruiter contacts"
      on public.recruiter_contacts for all
      using (auth.uid() = user_id)
      with check (auth.uid() = user_id)';
  end if;
end
$$;

create index if not exists recruiter_contacts_user_id_idx on public.recruiter_contacts(user_id);
create index if not exists recruiter_contacts_email_idx on public.recruiter_contacts(email);
create index if not exists recruiter_contacts_contacted_idx on public.recruiter_contacts(contacted);

-- Log de e-mails enviados
create table if not exists public.email_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  recruiter_contact_id uuid references public.recruiter_contacts(id) on delete set null,
  job_id uuid references public.jobs(id) on delete set null,
  recipient_email text not null,
  subject text not null,
  body text not null,
  status text not null check (status in ('sent', 'failed', 'pending')),
  provider_response jsonb not null default '{}'::jsonb,
  error text,
  sent_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.email_logs enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'email_logs'
      and policyname = 'Users read own email logs'
  ) then
    execute 'create policy "Users read own email logs"
      on public.email_logs for all
      using (auth.uid() = user_id)
      with check (auth.uid() = user_id)';
  end if;
end
$$;

create index if not exists email_logs_user_id_idx on public.email_logs(user_id);
create index if not exists email_logs_status_idx on public.email_logs(status);
create index if not exists email_logs_sent_at_idx on public.email_logs(sent_at);

-- Flags de automação em application_records
alter table public.application_records
  add column if not exists is_automatic boolean not null default false,
  add column if not exists match_score_at_application integer,
  add column if not exists application_evidence text,
  add column if not exists failure_reason text;

create index if not exists application_records_is_automatic_idx on public.application_records(is_automatic);


-- ============================================================================
-- ETAPA D — Locks distribuídos do agente autônomo
-- Origem: supabase/migrations/20261208030000-etapa-d-agent-locks.sql
-- O que faz: cria agent_locks para impedir execuções simultâneas do ciclo
-- autônomo (um lock ativo por usuário+tipo, com expiração). O índice único
-- parcial garante a exclusão mútua no nível do banco.
-- ============================================================================
create table if not exists public.agent_locks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lock_type text not null default 'agent_cycle',
  locked_at timestamptz not null default now(),
  expires_at timestamptz not null,
  released_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.agent_locks enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'agent_locks'
      and policyname = 'Users manage own agent locks'
  ) then
    execute 'create policy "Users manage own agent locks"
      on public.agent_locks for all
      using (auth.uid() = user_id)
      with check (auth.uid() = user_id)';
  end if;
end
$$;

create index if not exists agent_locks_user_id_idx on public.agent_locks(user_id);
create index if not exists agent_locks_expires_at_idx on public.agent_locks(expires_at);
create index if not exists agent_locks_active_idx on public.agent_locks(user_id, lock_type) where released_at is null;
create unique index if not exists agent_locks_active_unique_idx on public.agent_locks(user_id, lock_type) where released_at is null;


-- ============================================================================
-- ETAPA D — Evidências de submissão de candidaturas
-- Origem: supabase/migrations/20261208031000-etapa-d-application-evidence.sql
-- O que faz: cria application_evidence (prova de envio por plataforma) e
-- adiciona colunas de rastreamento em application_records (platform,
-- external_application_id, confirmation_*, submitted_at, submission_method).
-- ============================================================================
create table if not exists public.application_evidence (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.application_records(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null,
  job_url text not null,
  submitted_at timestamptz not null default now(),
  submission_method text not null,
  external_application_id text,
  confirmation_type text not null check (confirmation_type in ('email', 'web_response', 'api_response', 'manual', 'none')),
  confirmation_evidence jsonb not null default '{}'::jsonb,
  result text not null check (result in ('submitted', 'confirmation_pending', 'failed', 'manual_action_required')),
  failure_reason text,
  created_at timestamptz not null default now()
);

alter table public.application_evidence enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'application_evidence'
      and policyname = 'Users manage own application evidence'
  ) then
    execute 'create policy "Users manage own application evidence"
      on public.application_evidence for all
      using (auth.uid() = user_id)
      with check (auth.uid() = user_id)';
  end if;
end
$$;

create index if not exists application_evidence_user_id_idx on public.application_evidence(user_id);
create index if not exists application_evidence_application_id_idx on public.application_evidence(application_id);
create index if not exists application_evidence_platform_idx on public.application_evidence(platform);
create index if not exists application_evidence_result_idx on public.application_evidence(result);

-- Colunas de rastreamento de plataforma/confirmação em application_records
alter table public.application_records
  add column if not exists platform text,
  add column if not exists external_application_id text,
  add column if not exists confirmation_type text check (confirmation_type in ('email', 'web_response', 'api_response', 'manual', 'none')),
  add column if not exists confirmation_evidence jsonb default '{}'::jsonb,
  add column if not exists submitted_at timestamptz,
  add column if not exists submission_method text;

create index if not exists application_records_platform_idx on public.application_records(platform);
create index if not exists application_records_external_app_id_idx on public.application_records(external_application_id);

-- ============================================================================
-- FIM — Verificação sugerida após execução:
--   select * from pg_tables where schemaname='public'
--     and tablename in ('agent_configs','agent_executions','recruiter_contacts',
--                       'email_logs','agent_locks','application_evidence');
--   (devem retornar 6 linhas)
--   E refaça o diagnóstico de colunas de application_records/jobs.
-- ============================================================================
