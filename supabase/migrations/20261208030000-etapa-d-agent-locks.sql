-- Lock distribuído para evitar execuções simultâneas do agente autônomo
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

create policy "Users manage own agent locks"
  on public.agent_locks for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create index if not exists agent_locks_user_id_idx on public.agent_locks(user_id);
create index if not exists agent_locks_expires_at_idx on public.agent_locks(expires_at);
create index if not exists agent_locks_active_idx on public.agent_locks(user_id, lock_type) where released_at is null;
create unique index if not exists agent_locks_active_unique_idx on public.agent_locks(user_id, lock_type) where released_at is null;
