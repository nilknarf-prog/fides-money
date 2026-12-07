-- =============================================================================
-- 01-compromissos-aplicar.sql  (espelho: supabase/commitments.sql)
-- Fides Money · Phase 18-02 · Compromissos (Fatia 2, com banco)
-- Plano aprovado: analises/compromissos-lembretes/plano-consolidado.md (r4, 9,53)
-- Rodar UMA vez no Supabase > SQL Editor. Desfazer: 02-compromissos-desfazer.sql
--
-- O QUE CRIA
--   * tabela public.commitments (contas fixas e reposições ao cofre; série
--     "sempre" = end_month nulo, ou "N meses" = end_month preenchido).
--     As ocorrências NÃO são gravadas: o app calcula mês a mês.
--   * transactions.commitment_id + commitment_month (competência 'YYYY-MM'):
--     a ocorrência está feita quando existe transação ligada a ela
--     (reposição: quando a soma ligada >= valor; abaixo disso é "parcial").
--   * trigger de guarda: só as RPCs abaixo escrevem o vínculo.
--   * RPCs (SECURITY DEFINER, search_path fixo, auth.uid(), só authenticated):
--       pay_commitment(id, 'YYYY-MM', valor|null, conta|null, complemento)
--       link_commitment_payment(tx, id, 'YYYY-MM', complemento)   "Já fiz"
--       unlink_commitment_payment(tx)                             desligar
--       edit_commitment_from(id, ...)                 "Editar a partir de agora"
--   Desfazer um pagamento = delete_transaction(tx) (já existe; apaga o par da
--   transferência e recalcula os saldos). A ocorrência volta a ficar aberta.
--
-- NÃO MEXE em saldos, em transações existentes, em cartões ou faturas.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Tabela commitments
-- -----------------------------------------------------------------------------
create table if not exists public.commitments (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind          text not null check (kind in ('despesa','reposicao','receita')),
  title         text not null check (length(btrim(title)) between 1 and 80),
  amount        numeric(12,2) not null check (amount > 0),
  is_estimate   boolean not null default false,
  category      text check (category is null or length(category) <= 60),
  account_id    uuid,          -- quem paga (despesa) / origem (reposição) / destino (receita)
  to_account_id uuid,          -- só reposição: o cofre
  due_day       smallint not null check (due_day between 1 and 31),
  start_month   text not null check (start_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  end_month     text check (end_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),   -- nulo = sempre
  remind_days   smallint not null check (remind_days between 0 and 15),
  paused        boolean not null default false,
  notes         text check (notes is null or length(notes) <= 280),
  previous_id   uuid,          -- série anterior ("Editar a partir de agora")
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint commitments_id_user_uk unique (id, user_id),
  constraint commitments_months_ok  check (end_month is null or end_month >= start_month),
  -- r3: com um lado nulo a comparação dá null e o check passa (conta apagada).
  constraint commitments_accts_ok   check ((kind = 'reposicao' or to_account_id is null)
                                           and account_id <> to_account_id),
  constraint commitments_acct_fk    foreign key (account_id, user_id)
    references public.accounts (id, user_id) on delete set null (account_id),
  constraint commitments_to_acct_fk foreign key (to_account_id, user_id)
    references public.accounts (id, user_id) on delete set null (to_account_id),
  constraint commitments_prev_fk    foreign key (previous_id, user_id)
    references public.commitments (id, user_id) on delete set null (previous_id)
);
create index if not exists commitments_user_idx on public.commitments (user_id);

alter table public.commitments enable row level security;
drop policy if exists "commitments: próprio usuário" on public.commitments;
create policy "commitments: próprio usuário" on public.commitments
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
revoke all on public.commitments from public, anon, authenticated;
grant select, insert, update, delete on public.commitments to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Vínculo em transactions (na transferência, só a perna de SAÍDA leva)
-- -----------------------------------------------------------------------------
alter table public.transactions add column if not exists commitment_id    uuid;
alter table public.transactions add column if not exists commitment_month text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'transactions_commitment_month_chk') then
    alter table public.transactions add constraint transactions_commitment_month_chk
      check (commitment_month is null or commitment_month ~ '^\d{4}-(0[1-9]|1[0-2])$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'transactions_commitment_pair_chk') then
    -- id exige mês; mês sem id só sobra quando o compromisso é excluído (histórico)
    alter table public.transactions add constraint transactions_commitment_pair_chk
      check (commitment_id is null or commitment_month is not null);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'transactions_commitment_fk') then
    alter table public.transactions add constraint transactions_commitment_fk
      foreign key (commitment_id, user_id) references public.commitments (id, user_id)
      on delete set null (commitment_id);
  end if;
end $$;
-- NÃO único (r3): a reposição parcial é completada com outra transferência.
create index if not exists transactions_commitment_idx
  on public.transactions (commitment_id, commitment_month) where commitment_id is not null;

-- -----------------------------------------------------------------------------
-- 3. Guarda: o vínculo só é escrito pelas RPCs (fides.rpc_compromisso = '1')
-- -----------------------------------------------------------------------------
create or replace function public._commitment_link_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if coalesce(current_setting('fides.rpc_compromisso', true), '') = '1' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.commitment_id is not null or new.commitment_month is not null then
      raise exception 'COMPROMISSO_SO_RPC';
    end if;
    return new;
  end if;
  if new.commitment_id is not distinct from old.commitment_id
     and new.commitment_month is not distinct from old.commitment_month then
    return new;
  end if;
  -- compromisso excluído (on delete set null): o histórico fica, sem vínculo
  if new.commitment_id is null and old.commitment_id is not null
     and new.commitment_month is not distinct from old.commitment_month
     and not exists (select 1 from public.commitments c where c.id = old.commitment_id) then
    return new;
  end if;
  raise exception 'COMPROMISSO_SO_RPC';
end $$;
revoke all on function public._commitment_link_guard() from public, anon, authenticated;
drop trigger if exists commitment_link_guard on public.transactions;
create trigger commitment_link_guard
  before insert or update of commitment_id, commitment_month on public.transactions
  for each row execute function public._commitment_link_guard();

-- -----------------------------------------------------------------------------
-- 4. Helpers internos
-- -----------------------------------------------------------------------------
-- vencimento da competência: due_day limitado ao último dia do mês
create or replace function public._commitment_due(p_month text, p_due_day int)
returns date language sql immutable set search_path = public, pg_temp as $$
  select make_date(substr(p_month,1,4)::int, substr(p_month,6,2)::int,
                   least(p_due_day, extract(day from (to_date(p_month || '-01','YYYY-MM-DD')
                                                     + interval '1 month - 1 day'))::int));
$$;
create or replace function public._month_add(p_month text, p_n int)
returns text language sql immutable set search_path = public, pg_temp as $$
  select to_char(to_date(p_month || '-01','YYYY-MM-DD') + make_interval(months => p_n), 'YYYY-MM');
$$;
revoke all on function public._commitment_due(text, int) from public, anon, authenticated;
revoke all on function public._month_add(text, int)      from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. pay_commitment: Pagar (conta) / Repor (cofre) / Completar (parcial)
-- -----------------------------------------------------------------------------
create or replace function public.pay_commitment(
  p_commitment_id uuid, p_month text, p_value numeric default null,
  p_account_id uuid default null, p_complemento boolean default false)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid   uuid := auth.uid();
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_c     public.commitments%rowtype;
  v_cnt   int;
  v_soma  numeric;
  v_val   numeric;
  v_acct  uuid;
  v_date  date;
  v_res   jsonb;
  v_tx    uuid;
begin
  if v_uid is null then raise exception 'AUTH'; end if;
  if p_month is null or p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'COMPETENCIA'; end if;

  -- trava o compromisso: duplo toque vira fila e o 2º cai em JA_PAGA
  select * into v_c from public.commitments
   where id = p_commitment_id and user_id = v_uid for update;
  if not found then raise exception 'COMPROMISSO'; end if;
  if v_c.paused then raise exception 'PAUSADO'; end if;
  if p_month < v_c.start_month or (v_c.end_month is not null and p_month > v_c.end_month) then
    raise exception 'FORA_DO_PERIODO';
  end if;
  if p_month > public._month_add(to_char(v_today,'YYYY-MM'), 1) then raise exception 'ADIANTADO'; end if;

  select count(*), coalesce(sum(abs(value)),0) into v_cnt, v_soma
    from public.transactions
   where user_id = v_uid and commitment_id = v_c.id and commitment_month = p_month;
  if not coalesce(p_complemento,false) then
    if v_cnt > 0 then raise exception 'JA_PAGA'; end if;
    v_val := coalesce(p_value, v_c.amount);
  else
    if v_c.kind <> 'reposicao' or v_soma <= 0 then raise exception 'COMPLEMENTO'; end if;
    if v_soma >= v_c.amount then raise exception 'JA_PAGA'; end if;
    v_val := coalesce(p_value, v_c.amount - v_soma);
  end if;
  if v_val is null or v_val <= 0 or v_val <> round(v_val,2) then raise exception 'VALOR'; end if;

  v_acct := coalesce(p_account_id, v_c.account_id);
  if v_acct is null or not exists (select 1 from public.accounts where id = v_acct and user_id = v_uid) then
    raise exception 'CONTA';
  end if;

  perform set_config('fides.rpc_compromisso', '1', true);
  if v_c.kind = 'reposicao' then
    if v_c.to_account_id is null then raise exception 'COFRE'; end if;
    if v_acct = v_c.to_account_id then raise exception 'CONTA'; end if;
    -- movimentação (nunca despesa); data de hoje no fuso de Brasília
    v_date := v_today;
    v_res := public.transfer_funds(v_acct, v_c.to_account_id, v_val, v_date,
               v_c.title || ' · ' || substr(p_month,6,2) || '/' || substr(p_month,1,4));
    update public.transactions
       set commitment_id = v_c.id, commitment_month = p_month
     where user_id = v_uid and transfer_group = (v_res->>'group')::uuid
       and account_id = v_acct and value < 0
    returning id into v_tx;
    if v_tx is null then raise exception 'TRANSFERENCIA'; end if;
  else
    -- conta (ou receita): data = vencimento da competência (decisão 10); paid_at = agora
    v_date := public._commitment_due(p_month, v_c.due_day);
    insert into public.transactions
      (user_id, description, value, category, account, account_id, card_id, date, month,
       status, recurrent, subscription, settled, is_transfer, paid_at,
       commitment_id, commitment_month)
    values
      (v_uid, v_c.title, case when v_c.kind = 'receita' then v_val else -v_val end,
       coalesce(nullif(v_c.category,''), 'outros'), v_acct::text, v_acct, null, v_date, p_month,
       'cleared', false, false, false, false, now(),
       v_c.id, p_month)
    returning id into v_tx;
    perform public.recalc_account_balance(v_acct);
  end if;
  perform set_config('fides.rpc_compromisso', '', true);

  return jsonb_build_object('tx', v_tx, 'competencia', p_month, 'valor', v_val, 'data', v_date,
                            'soma', v_soma + v_val, 'feita', (v_soma + v_val) >= v_c.amount);
end $$;

-- -----------------------------------------------------------------------------
-- 6. link_commitment_payment: "Já fiz" (liga uma transação lançada à mão)
-- -----------------------------------------------------------------------------
create or replace function public.link_commitment_payment(
  p_tx_id uuid, p_commitment_id uuid, p_month text, p_complemento boolean default false)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid  uuid := auth.uid();
  v_c    public.commitments%rowtype;
  v_t    public.transactions%rowtype;
  v_cnt  int;
  v_soma numeric;
begin
  if v_uid is null then raise exception 'AUTH'; end if;
  if p_month is null or p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'COMPETENCIA'; end if;

  select * into v_c from public.commitments
   where id = p_commitment_id and user_id = v_uid for update;
  if not found then raise exception 'COMPROMISSO'; end if;
  select * into v_t from public.transactions
   where id = p_tx_id and user_id = v_uid for update;
  if not found then raise exception 'TRANSACAO'; end if;
  if v_t.commitment_id is not null then raise exception 'JA_LIGADA'; end if;
  if p_month < v_c.start_month or (v_c.end_month is not null and p_month > v_c.end_month) then
    raise exception 'FORA_DO_PERIODO';
  end if;

  if v_c.kind = 'reposicao' then
    if not v_t.is_transfer or v_t.value >= 0 or v_t.transfer_group is null
       or v_t.account_id is null or v_t.account_id is not distinct from v_c.to_account_id
       or not exists (select 1 from public.transactions o
                       where o.transfer_group = v_t.transfer_group and o.id <> v_t.id
                         and o.user_id = v_uid and o.account_id = v_c.to_account_id and o.value > 0) then
      raise exception 'TIPO';
    end if;
  elsif v_c.kind = 'despesa' then
    if v_t.is_transfer or v_t.value >= 0 or v_t.status <> 'cleared' then raise exception 'TIPO'; end if;
  else
    if v_t.is_transfer or v_t.value <= 0 or v_t.status <> 'cleared' then raise exception 'TIPO'; end if;
  end if;

  select count(*), coalesce(sum(abs(value)),0) into v_cnt, v_soma
    from public.transactions
   where user_id = v_uid and commitment_id = v_c.id and commitment_month = p_month;
  if not coalesce(p_complemento,false) then
    if v_cnt > 0 then raise exception 'JA_PAGA'; end if;
  else
    if v_c.kind <> 'reposicao' or v_soma <= 0 then raise exception 'COMPLEMENTO'; end if;
    if v_soma >= v_c.amount then raise exception 'JA_PAGA'; end if;
  end if;

  perform set_config('fides.rpc_compromisso', '1', true);
  update public.transactions set commitment_id = v_c.id, commitment_month = p_month
   where id = v_t.id;
  perform set_config('fides.rpc_compromisso', '', true);

  return jsonb_build_object('tx', v_t.id, 'competencia', p_month,
                            'soma', v_soma + abs(v_t.value),
                            'feita', (v_soma + abs(v_t.value)) >= v_c.amount);
end $$;

-- -----------------------------------------------------------------------------
-- 7. unlink_commitment_payment: desfaz o "Já fiz" (a transação continua)
-- -----------------------------------------------------------------------------
create or replace function public.unlink_commitment_payment(p_tx_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_t   public.transactions%rowtype;
begin
  if v_uid is null then raise exception 'AUTH'; end if;
  select * into v_t from public.transactions
   where id = p_tx_id and user_id = v_uid for update;
  if not found then raise exception 'TRANSACAO'; end if;
  if v_t.commitment_id is null and v_t.commitment_month is null then raise exception 'NAO_LIGADA'; end if;
  perform set_config('fides.rpc_compromisso', '1', true);
  update public.transactions set commitment_id = null, commitment_month = null where id = v_t.id;
  perform set_config('fides.rpc_compromisso', '', true);
  return jsonb_build_object('tx', v_t.id);
end $$;

-- -----------------------------------------------------------------------------
-- 8. edit_commitment_from: "Editar a partir de agora" (atômica)
--    M = 1ª competência NÃO feita a partir do mês atual (ou desde o início,
--    com p_incluir_atrasadas). Sem nada feito antes de M: edita no lugar.
--    Senão: a série atual termina em M-1, nasce outra a partir de M
--    (previous_id = antiga) e as transações de competência >= M passam
--    para a nova. p_end_month: nulo = sempre (a UI manda o fim atual por padrão).
-- -----------------------------------------------------------------------------
create or replace function public.edit_commitment_from(
  p_commitment_id uuid, p_title text, p_amount numeric, p_due_day int,
  p_account_id uuid, p_to_account_id uuid, p_category text, p_remind_days int,
  p_end_month text, p_incluir_atrasadas boolean default false)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid   uuid := auth.uid();
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_c     public.commitments%rowtype;
  v_m     text;
  v_fim   text;
  v_cnt   int;
  v_soma  numeric;
  v_new   uuid;
  v_i     int := 0;
begin
  if v_uid is null then raise exception 'AUTH'; end if;
  select * into v_c from public.commitments
   where id = p_commitment_id and user_id = v_uid for update;
  if not found then raise exception 'COMPROMISSO'; end if;

  if p_title is null or length(btrim(p_title)) not between 1 and 80 then raise exception 'TITULO'; end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount,2) then raise exception 'VALOR'; end if;
  if p_due_day is null or p_due_day not between 1 and 31 then raise exception 'DIA'; end if;
  if p_remind_days is null or p_remind_days not between 0 and 15 then raise exception 'LEMBRETE'; end if;
  if p_end_month is not null and p_end_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'COMPETENCIA'; end if;
  if p_account_id is null or not exists (select 1 from public.accounts where id = p_account_id and user_id = v_uid) then
    raise exception 'CONTA';
  end if;
  if v_c.kind = 'reposicao' then
    if p_to_account_id is null or p_to_account_id = p_account_id
       or not exists (select 1 from public.accounts where id = p_to_account_id and user_id = v_uid) then
      raise exception 'COFRE';
    end if;
  elsif p_to_account_id is not null then
    raise exception 'COFRE';
  end if;

  -- M: primeira competência não feita
  v_m := case when coalesce(p_incluir_atrasadas,false) then v_c.start_month
              else greatest(v_c.start_month, to_char(v_today,'YYYY-MM')) end;
  loop
    if v_c.end_month is not null and v_m > v_c.end_month then raise exception 'CONCLUIDO'; end if;
    select count(*), coalesce(sum(abs(value)),0) into v_cnt, v_soma
      from public.transactions
     where user_id = v_uid and commitment_id = v_c.id and commitment_month = v_m;
    exit when (v_c.kind = 'reposicao' and v_soma < v_c.amount)
           or (v_c.kind <> 'reposicao' and v_cnt = 0);
    v_m := public._month_add(v_m, 1);
    v_i := v_i + 1;
    if v_i > 240 then raise exception 'CONCLUIDO'; end if;
  end loop;

  v_fim := p_end_month;
  if v_fim is not null and v_fim < v_m then raise exception 'FIM_ANTES_DO_INICIO'; end if;

  if not exists (select 1 from public.transactions
                  where user_id = v_uid and commitment_id = v_c.id and commitment_month < v_m) then
    -- nada feito antes de M: edita no lugar (vale também para as atrasadas em aberto)
    if v_fim is not null and v_fim < v_c.start_month then raise exception 'FIM_ANTES_DO_INICIO'; end if;
    update public.commitments
       set title = btrim(p_title), amount = p_amount, due_day = p_due_day,
           account_id = p_account_id, to_account_id = p_to_account_id,
           category = nullif(p_category,''), remind_days = p_remind_days,
           end_month = v_fim, updated_at = now()
     where id = v_c.id;
    return jsonb_build_object('id', v_c.id, 'desde', v_m, 'nova_serie', false);
  end if;

  update public.commitments
     set end_month = public._month_add(v_m, -1), updated_at = now()
   where id = v_c.id;
  insert into public.commitments
    (user_id, kind, title, amount, is_estimate, category, account_id, to_account_id,
     due_day, start_month, end_month, remind_days, paused, notes, previous_id)
  values
    (v_uid, v_c.kind, btrim(p_title), p_amount, v_c.is_estimate, nullif(p_category,''),
     p_account_id, p_to_account_id, p_due_day, v_m, v_fim, p_remind_days, false, v_c.notes, v_c.id)
  returning id into v_new;

  perform set_config('fides.rpc_compromisso', '1', true);
  update public.transactions set commitment_id = v_new
   where user_id = v_uid and commitment_id = v_c.id and commitment_month >= v_m;
  perform set_config('fides.rpc_compromisso', '', true);

  return jsonb_build_object('id', v_new, 'desde', v_m, 'nova_serie', true);
end $$;

-- -----------------------------------------------------------------------------
-- 9. Permissões: só usuário logado (pg_default_acl dá EXECUTE a anon)
-- -----------------------------------------------------------------------------
revoke all on function public.pay_commitment(uuid, text, numeric, uuid, boolean)       from public, anon;
revoke all on function public.link_commitment_payment(uuid, uuid, text, boolean)       from public, anon;
revoke all on function public.unlink_commitment_payment(uuid)                          from public, anon;
revoke all on function public.edit_commitment_from(uuid, text, numeric, int, uuid, uuid, text, int, text, boolean) from public, anon;
grant execute on function public.pay_commitment(uuid, text, numeric, uuid, boolean)    to authenticated;
grant execute on function public.link_commitment_payment(uuid, uuid, text, boolean)    to authenticated;
grant execute on function public.unlink_commitment_payment(uuid)                       to authenticated;
grant execute on function public.edit_commitment_from(uuid, text, numeric, int, uuid, uuid, text, int, text, boolean) to authenticated;

notify pgrst, 'reload schema';
commit;

-- =============================================================================
-- 10. CONFERÊNCIA (só leitura). Esperado: commitments com rls=true, anon sem
--     acesso; 4 RPCs definer com anon=false e auth=true; 3 internas com
--     auth=false; 2 colunas novas em transactions; 1 trigger de guarda.
-- =============================================================================
select 'tabela' as tipo, 'commitments' as nome,
       'rls=' || c.relrowsecurity || ' anon_select=' || has_table_privilege('anon','public.commitments','select')
       || ' auth_select=' || has_table_privilege('authenticated','public.commitments','select') as detalhe
  from pg_class c where c.oid = 'public.commitments'::regclass
union all
select 'funcao', p.proname::text,
       'definer=' || p.prosecdef || ' anon=' || has_function_privilege('anon', p.oid, 'execute')
       || ' auth=' || has_function_privilege('authenticated', p.oid, 'execute')
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace
   and p.proname in ('pay_commitment','link_commitment_payment','unlink_commitment_payment',
                     'edit_commitment_from','_commitment_link_guard','_commitment_due','_month_add')
union all
select 'coluna', column_name::text, data_type::text
  from information_schema.columns
 where table_schema = 'public' and table_name = 'transactions'
   and column_name in ('commitment_id','commitment_month')
union all
select 'trigger', tgname::text, 'transactions'
  from pg_trigger where tgrelid = 'public.transactions'::regclass and tgname = 'commitment_link_guard'
order by 1, 2;
