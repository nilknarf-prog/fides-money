-- =============================================================================
-- supabase/renda-prevista.sql  (espelho de analises/renda-prevista/sql/01-renda-prevista-aplicar.sql)
-- Fides Money · F2-a (18-04a) · Minha renda: salários e extras previstos
-- Plano aprovado: analises/renda-prevista/plano-consolidado.md (r4, 9,50)
-- Rodar UMA vez no Supabase > SQL Editor. Desfazer: 02-renda-prevista-desfazer.sql
--
-- O QUE FAZ
--   A) commitments.income_class  ('base' | 'extra'), opcional; só em receita.
--      Nulo em receita = 'base' no app (o "Editar a partir de agora" cria a
--      série nova sem esta coluna; o app grava em seguida).
--   B) commitments.reserve_until_day (1–31), opcional; só em receita base.
--      "Esse dinheiro paga as contas do mês seguinte até o dia N".
--   D) pay_commitment, mesma assinatura, 3 ajustes só para receita:
--      categoria 'salario' (não 'outros'); não aceita receber mês futuro;
--      data = o menor entre o dia previsto e hoje.
-- NÃO cria tabela, gatilho nem policy. NÃO mexe em transações nem saldos.
-- Pode rodar de novo sem erro.
-- =============================================================================

begin;

-- A) income_class -------------------------------------------------------------
alter table public.commitments add column if not exists income_class text;
alter table public.commitments drop constraint if exists commitments_income_class_chk;
alter table public.commitments add constraint commitments_income_class_chk
  check (income_class is null or (kind = 'receita' and income_class in ('base','extra')));

-- B) reserve_until_day --------------------------------------------------------
alter table public.commitments add column if not exists reserve_until_day smallint;
alter table public.commitments drop constraint if exists commitments_reserve_chk;
alter table public.commitments add constraint commitments_reserve_chk
  check (reserve_until_day is null
         or (reserve_until_day between 1 and 31
             and kind = 'receita' and coalesce(income_class,'base') = 'base'));

comment on column public.commitments.income_class is
  'Só receita: base (salário, fixas) ou extra (13º, férias, venda). Nulo = base.';
comment on column public.commitments.reserve_until_day is
  'Só receita base: separa as contas do mês seguinte que vencem até este dia.';

-- D) pay_commitment (ajustes só para receita) ---------------------------------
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
  -- F2 (B2): receita só se marca como recebida no próprio mês ou depois
  if v_c.kind = 'receita' and p_month > to_char(v_today,'YYYY-MM') then raise exception 'ADIANTADO'; end if;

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
    -- conta: data = vencimento da competência (decisão 10); receita: o menor entre vencimento e hoje; paid_at = agora
    v_date := public._commitment_due(p_month, v_c.due_day);
    -- F2 (B3): receita marcada antes do dia previsto fica com a data de hoje
    if v_c.kind = 'receita' then v_date := least(v_date, v_today); end if;
    insert into public.transactions
      (user_id, description, value, category, account, account_id, card_id, date, month,
       status, recurrent, subscription, settled, is_transfer, paid_at,
       commitment_id, commitment_month)
    values
      (v_uid, v_c.title, case when v_c.kind = 'receita' then v_val else -v_val end,
       coalesce(nullif(v_c.category,''), case when v_c.kind = 'receita' then 'salario' else 'outros' end), v_acct::text, v_acct, null, v_date, p_month,
       'cleared', false, false, false, false, now(),
       v_c.id, p_month)
    returning id into v_tx;
    perform public.recalc_account_balance(v_acct);
  end if;
  perform set_config('fides.rpc_compromisso', '', true);

  return jsonb_build_object('tx', v_tx, 'competencia', p_month, 'valor', v_val, 'data', v_date,
                            'soma', v_soma + v_val, 'feita', (v_soma + v_val) >= v_c.amount);
end $$;
revoke all on function public.pay_commitment(uuid, text, numeric, uuid, boolean) from public, anon;
grant execute on function public.pay_commitment(uuid, text, numeric, uuid, boolean) to authenticated;

commit;

-- Conferência (só lê): deve mostrar as 2 colunas e os 2 checks
select column_name, data_type from information_schema.columns
 where table_schema = 'public' and table_name = 'commitments'
   and column_name in ('income_class','reserve_until_day');
select conname from pg_constraint
 where conname in ('commitments_income_class_chk','commitments_reserve_chk');
