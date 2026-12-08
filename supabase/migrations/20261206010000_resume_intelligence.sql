alter table public.resumes
  add column if not exists extracted_text text,
  add column if not exists analysis_status text not null default 'uploaded',
  add column if not exists analysis_error text,
  add column if not exists processed_at timestamptz,
  add column if not exists reprocessing_count integer not null default 0;

alter table public.resume_profiles
  add column if not exists extraction_text_hash text,
  add column if not exists manual_edits boolean not null default false;

alter table public.processing_tasks
  add column if not exists user_id uuid references auth.users(id) on delete cascade,
  add column if not exists resume_id uuid references public.resumes(id) on delete cascade;

create table if not exists public.resume_experiences (
  id uuid primary key default gen_random_uuid(),
  resume_id uuid not null references public.resumes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  company text,
  title text,
  start_date text,
  end_date text,
  is_current boolean not null default false,
  description text,
  inferred boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.resume_skills (
  id uuid primary key default gen_random_uuid(),
  resume_id uuid not null references public.resumes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  category text not null check (category in ('technical','behavioral','specific','other')),
  level text check (level in ('beginner','intermediate','advanced','expert')),
  inferred boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.resume_education (
  id uuid primary key default gen_random_uuid(),
  resume_id uuid not null references public.resumes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  institution text,
  degree text,
  field text,
  start_date text,
  end_date text,
  inferred boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.resume_learning (
  id uuid primary key default gen_random_uuid(),
  resume_id uuid not null references public.resumes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  issuer text,
  issued_date text,
  type text not null check (type in ('course','certification')),
  inferred boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.resume_languages (
  id uuid primary key default gen_random_uuid(),
  resume_id uuid not null references public.resumes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  language text not null,
  proficiency text,
  inferred boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.resume_processing_logs (
  id uuid primary key default gen_random_uuid(),
  resume_id uuid not null references public.resumes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null,
  provider text,
  model text,
  error text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'resume_profiles_resume_id_key'
  ) then
    alter table public.resume_profiles
      add constraint resume_profiles_resume_id_key unique (resume_id);
  end if;
end;
$$;

alter table public.resume_experiences enable row level security;
alter table public.resume_skills enable row level security;
alter table public.resume_education enable row level security;
alter table public.resume_learning enable row level security;
alter table public.resume_languages enable row level security;
alter table public.resume_processing_logs enable row level security;

create policy "Users manage own resume experiences"
  on public.resume_experiences for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users manage own resume skills"
  on public.resume_skills for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users manage own resume education"
  on public.resume_education for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users manage own resume learning"
  on public.resume_learning for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users manage own resume languages"
  on public.resume_languages for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users manage own resume processing logs"
  on public.resume_processing_logs for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create index if not exists resumes_user_id_idx on public.resumes(user_id);
create index if not exists resume_profiles_resume_id_idx on public.resume_profiles(resume_id);
create index if not exists resume_experiences_resume_id_idx on public.resume_experiences(resume_id);
create index if not exists resume_skills_resume_id_idx on public.resume_skills(resume_id);

alter table public.processing_tasks enable row level security;
alter table public.processing_logs enable row level security;

create policy "Users manage own processing tasks"
  on public.processing_tasks for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users read own processing logs"
  on public.processing_logs for select
  using (
    exists (
      select 1
      from public.processing_tasks task
      where task.id = processing_logs.task_id
        and task.user_id = auth.uid()
    )
  );
