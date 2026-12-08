-- Tabela de evidências de submissão de candidaturas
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

create policy "Users manage own application evidence"
  on public.application_evidence for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create index if not exists application_evidence_user_id_idx on public.application_evidence(user_id);
create index if not exists application_evidence_application_id_idx on public.application_evidence(application_id);
create index if not exists application_evidence_platform_idx on public.application_evidence(platform);
create index if not exists application_evidence_result_idx on public.application_evidence(result);

-- Novas colunas em application_records para rastreamento de plataforma e confirmação
alter table public.application_records
  add column if not exists platform text,
  add column if not exists external_application_id text,
  add column if not exists confirmation_type text check (confirmation_type in ('email', 'web_response', 'api_response', 'manual', 'none')),
  add column if not exists confirmation_evidence jsonb default '{}'::jsonb,
  add column if not exists submitted_at timestamptz,
  add column if not exists submission_method text;

-- Atualizar enum de status para incluir novos estados da ETAPA D
-- Nota: PostgreSQL não suporta ALTER TYPE ADD VALUE de forma transacional segura em todas versões.
-- Os novos estados são gerados pela aplicação e validados no schema Zod.
-- Valores adicionais: discovered, analyzed, qualified, prepared, submitting, confirmation_pending, manual_action_required

create index if not exists application_records_platform_idx on public.application_records(platform);
create index if not exists application_records_external_app_id_idx on public.application_records(external_application_id);
