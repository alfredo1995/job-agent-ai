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

create policy "Users manage own applications"
  on public.application_records for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create index if not exists application_records_user_id_idx on public.application_records(user_id);
create index if not exists application_records_status_idx on public.application_records(status);
create index if not exists application_records_job_id_idx on public.application_records(job_id);
