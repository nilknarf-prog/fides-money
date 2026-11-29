-- ─────────────────────────────────────────────────────────────────────────
-- Reserva de emergência: finalidade da conta + cofre dentro da carteira
-- quick/20261129-poupanca-reserva — fatia 2. Standalone e idempotente.
--
-- `accounts.type` continua sendo só o produto do banco (rótulo).
-- `accounts.purpose` decide se o saldo conta como dinheiro livre.
-- `accounts.parent_account_id` põe um cofre (conta própria, saldo próprio)
-- dentro de uma carteira. Dinheiro entre carteira e cofre só via transfer_funds.
-- ─────────────────────────────────────────────────────────────────────────

-- 1) Finalidade. Default 'livre' = comportamento atual (nenhum número muda).
alter table public.accounts add column if not exists purpose text not null default 'livre';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'accounts_purpose_chk') then
    alter table public.accounts add constraint accounts_purpose_chk
      check (purpose in ('livre','reserva','investimento'));
  end if;
end $$;

-- O app usa 'corrente'; o default antigo 'checking' nunca foi usado pela UI.
alter table public.accounts alter column type set default 'corrente';

-- 2) Cofre dentro da carteira. FK composta (id, user_id): a FK ignora RLS,
--    então uma FK simples aceitaria apontar para a conta de outro usuário.
alter table public.accounts add column if not exists parent_account_id uuid;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'accounts_id_user_uk') then
    alter table public.accounts add constraint accounts_id_user_uk unique (id, user_id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'accounts_parent_fk') then
    alter table public.accounts add constraint accounts_parent_fk
      foreign key (parent_account_id, user_id) references public.accounts (id, user_id)
      on delete set null (parent_account_id);   -- PG15+; live = PG17
  end if;
  if not exists (select 1 from pg_constraint where conname = 'accounts_parent_not_self') then
    alter table public.accounts add constraint accounts_parent_not_self
      check (parent_account_id is null or parent_account_id <> id);
  end if;
end $$;
create index if not exists accounts_parent_idx on public.accounts (parent_account_id)
  where parent_account_id is not null;

-- 3) Profundidade 1: cofre não tem cofre; conta que já tem cofres não vira cofre.
--    SECURITY INVOKER (padrão): a FK composta já garante o mesmo dono.
create or replace function public.accounts_parent_guard() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if new.parent_account_id is null then return new; end if;
  -- serializa edições do mesmo dono (evita A→B e B→A em paralelo)
  perform pg_advisory_xact_lock(hashtext('accounts_parent:' || new.user_id::text));
  if exists (select 1 from public.accounts p
              where p.id = new.parent_account_id and p.parent_account_id is not null) then
    raise exception 'PARENT_DEPTH';
  end if;
  if exists (select 1 from public.accounts c where c.parent_account_id = new.id) then
    raise exception 'PARENT_HAS_CHILDREN';
  end if;
  return new;
end $$;
revoke all on function public.accounts_parent_guard() from public, anon, authenticated;
drop trigger if exists trg_accounts_parent_guard on public.accounts;
create trigger trg_accounts_parent_guard before insert or update of parent_account_id
  on public.accounts for each row execute function public.accounts_parent_guard();

-- 4) recalc_account_balance: guarda de dono (IDOR pré-existente).
--    Antes: SECURITY DEFINER sem checar dono, EXECUTE para PUBLIC/anon —
--    quem soubesse o uuid de uma conta alheia forçava o UPDATE e lia o saldo
--    pelo retorno. Agora:
--      • usuário logado: só a própria conta (senão não faz nada e retorna null);
--      • sem auth.uid() e com JWT: só service_role (bot WhatsApp via
--        wa_log_transaction_service); anon e outros → AUTH;
--      • sem JWT nenhum (SQL Editor/migração como postgres): permitido —
--        requisições via PostgREST sempre carregam claims.
--    Chamadores: cliente (fides-store.jsx addTransaction/updateTransaction),
--    delete_transaction, transfer_funds, pay_card_invoice, wa_log_transaction,
--    wa_log_transaction_service — todos já operam só em contas do dono.
create or replace function public.recalc_account_balance(p_account_id uuid)
returns numeric language plpgsql security definer set search_path to 'public' as $$
declare
  v_uid  uuid := auth.uid();
  v_role text := coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    nullif(current_setting('request.jwt.claim.role', true), ''));
  v_bal  numeric;
begin
  if v_uid is null and v_role is not null and v_role <> 'service_role' then
    raise exception 'AUTH';
  end if;
  update public.accounts a
     set balance = a.opening_balance + coalesce(
       (select sum(t.value) from public.transactions t
         where t.account_id = a.id and t.status = 'cleared'), 0)
   where a.id = p_account_id
     and (v_uid is null or a.user_id = v_uid)
  returning a.balance into v_bal;
  return v_bal;
end; $$;
revoke execute on function public.recalc_account_balance(uuid) from public, anon;
grant  execute on function public.recalc_account_balance(uuid) to authenticated, service_role;
