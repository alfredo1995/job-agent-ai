alter table public.jobs
  add column if not exists salary_min numeric,
  add column if not exists salary_max numeric,
  add column if not exists salary_currency varchar(3);

create index if not exists jobs_salary_min_idx on public.jobs(salary_min);
create index if not exists jobs_salary_max_idx on public.jobs(salary_max);
