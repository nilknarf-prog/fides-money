-- ════════════════════════════════════════════════════════════════════
-- Fatia 5 (quick/20261129-poupanca-reserva): metas ligadas a cofres.
-- Idempotente. Rodar no SQL Editor (Supabase) ANTES do deploy do front.
--
-- Regra: meta com vínculo → valor atual = soma dos saldos das contas
-- vinculadas (calculado no store); goals.current fica guardado (valor
-- manual antigo) e volta a valer se desvincular. Meta sem vínculo segue
-- manual como hoje. unique(account_id): um cofre alimenta UMA meta só
-- (sem dupla contagem).
-- ════════════════════════════════════════════════════════════════════

-- FK composta (goal_id, user_id) precisa de unique em goals
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'goals_id_user_uk') then
    alter table public.goals add constraint goals_id_user_uk unique (id, user_id);
  end if;
end $$;

create table if not exists public.goal_accounts (
  goal_id    uuid not null,
  account_id uuid not null,
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (goal_id, account_id),
  -- FKs compostas: impedem ligar meta/conta de OUTRO usuário (FK ignora RLS)
  constraint goal_accounts_goal_fk    foreign key (goal_id, user_id)    references public.goals (id, user_id)    on delete cascade,
  constraint goal_accounts_account_fk foreign key (account_id, user_id) references public.accounts (id, user_id) on delete cascade,
  constraint goal_accounts_account_uk unique (account_id)
);

alter table public.goal_accounts enable row level security;
drop policy if exists "goal_accounts: próprio usuário" on public.goal_accounts;
create policy "goal_accounts: próprio usuário" on public.goal_accounts
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

revoke all on public.goal_accounts from anon, public;
grant select, insert, delete on public.goal_accounts to authenticated;

-- PostgREST não enxergou colunas novas na migração anterior (PGRST204).
notify pgrst, 'reload schema';
