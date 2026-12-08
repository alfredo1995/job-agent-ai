-- Tabela de configuração do agente autônomo por usuário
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

create policy "Users manage own agent config"
  on public.agent_configs for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create index if not exists agent_configs_user_id_idx on public.agent_configs(user_id);

-- Tabela de logs de execução do agente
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

create policy "Users read own agent executions"
  on public.agent_executions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create index if not exists agent_executions_user_id_idx on public.agent_executions(user_id);
create index if not exists agent_executions_status_idx on public.agent_executions(status);
create index if not exists agent_executions_started_at_idx on public.agent_executions(started_at);

-- Tabela de contatos de recrutadores encontrados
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

create policy "Users manage own recruiter contacts"
  on public.recruiter_contacts for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create index if not exists recruiter_contacts_user_id_idx on public.recruiter_contacts(user_id);
create index if not exists recruiter_contacts_email_idx on public.recruiter_contacts(email);
create index if not exists recruiter_contacts_contacted_idx on public.recruiter_contacts(contacted);

-- Tabela de logs de e-mails enviados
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

create policy "Users read own email logs"
  on public.email_logs for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create index if not exists email_logs_user_id_idx on public.email_logs(user_id);
create index if not exists email_logs_status_idx on public.email_logs(status);
create index if not exists email_logs_sent_at_idx on public.email_logs(sent_at);

-- Tabela de candidaturas automáticas (extensão para rastrear automação)
alter table public.application_records
  add column if not exists is_automatic boolean not null default false,
  add column if not exists match_score_at_application integer,
  add column if not exists application_evidence text,
  add column if not exists failure_reason text;

create index if not exists application_records_is_automatic_idx on public.application_records(is_automatic);
