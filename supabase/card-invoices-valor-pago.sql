-- =============================================================================
-- 03-pagar-fatura-valor-pago.sql
-- Fides Money: pagar a fatura do cartão pelo VALOR QUE O DONO PAGA.
-- Versão final com as decisões do dono (2026-11-29). Derivado do 02 do Manager.
-- NÃO EXECUTADO no Supabase. Rodar no SQL Editor depois da revisão.
--
-- DECISÕES DO DONO (2026-11-29)
--   * Um campo só: "Valor que vou pagar". Ele é o valor real da fatura.
--   * Todas as compras lançadas da fatura ficam pagas (quitadas).
--   * A diferença (pago - lançado) vira 1 lançamento "Restante do cartão" no
--     cartão, na fatura certa, já quitado. Categoria fora dos essenciais.
--   * Sem saldo rolado para a fatura seguinte: se ele pagar só parte, a próxima
--     fatura do banco já traz o resto + juros, e isso cai no restante dela.
--   * Pago < lançado: quita as compras, sem linha de restante, só aviso.
--   * Passado (set–nov/2026) não é corrigido. Começa na fatura 2026-12.
--   * Segurança da RLS/saldo é tratada na thread de segurança (não aqui).
--
-- RESULTADO: a conta é debitada UMA vez, exatamente o valor pago; a despesa
-- da fatura = valor pago (ou o lançado, se maior). Pagamento nunca é despesa.
--
-- RPCs (SECURITY DEFINER, search_path fixo, auth.uid(), só authenticated)
--   pay_card_invoice_real(card, conta, 'YYYY-MM', valor_pago, data|null)
--   undo_card_invoice_payment(card, 'YYYY-MM')  desfaz e devolve o saldo
--   settle_late_card_purchases(card, 'YYYY-MM') compra lançada DEPOIS de pagar:
--       quita e abate do restante
--   delete_transaction (live de 2026-11-29 + regras): apagar o pagamento =
--       desfazer; o restante não pode ser apagado à mão; apagar compra de
--       fatura paga devolve o valor ao restante.
--   _card_invoice_set_gap (interna, sem EXECUTE para clientes)
--   pay_card_invoice (antiga) continua igual.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. card_invoices: o recibo de cada fatura paga
-- -----------------------------------------------------------------------------
create table if not exists public.card_invoices (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id)      on delete cascade,
  card_id        uuid not null references public.cards(id)    on delete cascade,
  month          text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  paid_value     numeric(12,2) not null check (paid_value > 0),
  detalhado      numeric(12,2) not null,
  gap            numeric(12,2) not null default 0 check (gap       >= 0),
  excesso        numeric(12,2) not null default 0 check (excesso   >= 0),
  account_id     uuid references public.accounts(id) on delete set null,
  paid_on        date not null,
  payment_tx_id  uuid references public.transactions(id) on delete set null,
  gap_tx_id      uuid references public.transactions(id) on delete set null,
  settled_tx_ids uuid[] not null default '{}',
  created_at     timestamptz not null default now(),
  unique (card_id, month)
);
comment on table public.card_invoices is
  'Fatura de cartão paga pelo valor pago (valor real). gap = Restante do cartão. Escrita só via RPC.';
comment on column public.card_invoices.excesso is
  'Quanto o lançado no app passou do valor pago. Só informativo.';

alter table public.card_invoices enable row level security;
drop policy if exists "card_invoices: leitura do dono" on public.card_invoices;
create policy "card_invoices: leitura do dono" on public.card_invoices
  for select to authenticated using (auth.uid() = user_id);
revoke all on public.card_invoices from public, anon, authenticated;
grant select on public.card_invoices to authenticated;

create index if not exists transactions_card_month_idx
  on public.transactions (card_id, month) where card_id is not null;

-- -----------------------------------------------------------------------------
-- 2. Interna: põe o "restante do cartão" da fatura num valor (insere/atualiza/apaga)
-- -----------------------------------------------------------------------------
create or replace function public._card_invoice_set_gap(p_uid uuid, p_inv_id uuid, p_gap numeric)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_inv   public.card_invoices%rowtype;
  v_card  public.cards%rowtype;
  v_first date;
  v_close date;
  v_gap   numeric(12,2) := greatest(coalesce(p_gap,0), 0);
  v_id    uuid;
begin
  select * into v_inv from public.card_invoices
   where id = p_inv_id and user_id = p_uid for update;
  if not found then raise exception 'FATURA_NAO_ENCONTRADA'; end if;
  select * into v_card from public.cards where id = v_inv.card_id and user_id = p_uid;
  if not found then raise exception 'CARTAO'; end if;

  v_first := to_date(v_inv.month || '-01', 'YYYY-MM-DD');
  v_close := v_first + (least(greatest(coalesce(v_card.closing_day,1),1),
             extract(day from (v_first + interval '1 month' - interval '1 day'))::int) - 1);

  if v_gap > 0 and v_inv.gap_tx_id is not null then
    update public.transactions set value = -v_gap
     where id = v_inv.gap_tx_id and user_id = p_uid;
    if not found then v_inv.gap_tx_id := null; end if;
  end if;

  if v_gap > 0 and v_inv.gap_tx_id is null then
    insert into public.user_categories (user_id, cat_key, label, emoji, tint, grp, custom)
    values (p_uid, 'restante_cartao', 'Restante do cartão', '🧾', '#64748B', 'estilo', true)
    on conflict (user_id, cat_key) do nothing;
    insert into public.transactions
      (user_id, description, value, category, account, account_id, card_id,
       date, month, status, recurrent, subscription, settled, is_transfer, paid_at)
    values
      (p_uid, 'Restante do cartão · fatura ' || substr(v_inv.month,6,2) || '/' || substr(v_inv.month,1,4),
       -v_gap, 'restante_cartao', v_card.id::text, null, v_card.id,
       greatest(v_first, v_close - 1), v_inv.month, 'cleared', false, false, true, false, now())
    returning id into v_id;
    v_inv.gap_tx_id := v_id;
  elsif v_gap = 0 and v_inv.gap_tx_id is not null then
    delete from public.transactions where id = v_inv.gap_tx_id and user_id = p_uid;
    v_inv.gap_tx_id := null;
  end if;

  update public.card_invoices set gap = v_gap, gap_tx_id = v_inv.gap_tx_id
   where id = v_inv.id;
end $$;
revoke all on function public._card_invoice_set_gap(uuid, uuid, numeric) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. pay_card_invoice_real: paga a fatura M pelo valor pago
-- -----------------------------------------------------------------------------
drop function if exists public.pay_card_invoice_real(uuid, uuid, text, numeric, date);
create or replace function public.pay_card_invoice_real(
  p_card_id uuid, p_account_id uuid, p_fatura text,
  p_pay_value numeric, p_date date default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid    uuid := auth.uid();
  v_today  date := (now() at time zone 'America/Manaus')::date;
  v_date   date;
  v_card   public.cards%rowtype;
  v_acc    text;
  v_det    numeric(12,2);
  v_open   numeric(12,2);
  v_ids    uuid[];
  v_gap    numeric(12,2);
  v_exc    numeric(12,2);
  v_pay_id uuid;
  v_inv    uuid;
begin
  if v_uid is null then raise exception 'AUTH'; end if;
  perform set_config('fides.rpc_fatura', '1', true);  -- libera o trigger de guarda
  if p_fatura is null or p_fatura !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'FATURA_MES'; end if;
  if p_pay_value is null or p_pay_value <= 0 or p_pay_value <> round(p_pay_value, 2) then
    raise exception 'VALOR_PAGO';
  end if;

  -- trava o cartão: dois toques no botão viram fila, e o 2º cai em FATURA_JA_PAGA
  select * into v_card from public.cards where id = p_card_id and user_id = v_uid for update;
  if not found then raise exception 'CARTAO'; end if;
  if p_pay_value > greatest(coalesce(v_card.card_limit,0), 0) * 3 + 10000 then
    raise exception 'VALOR_ALTO';  -- provável vírgula errada
  end if;
  select name into v_acc from public.accounts where id = p_account_id and user_id = v_uid;
  if v_acc is null then raise exception 'CONTA'; end if;

  v_date := coalesce(p_date, v_today);
  if v_date > v_today + 1 or v_date < v_today - 120 then raise exception 'DATA'; end if;

  if exists (select 1 from public.card_invoices
              where user_id = v_uid and card_id = p_card_id and month = p_fatura) then
    raise exception 'FATURA_JA_PAGA';
  end if;

  -- compras já quitadas pelo fluxo antigo (pay_card_invoice) nesta fatura:
  -- somá-las de novo pagaria duas vezes. Recusa e pede para desfazer o antigo.
  if exists (select 1 from public.transactions t
              where t.user_id = v_uid and t.card_id = p_card_id and t.month = p_fatura
                and not t.is_transfer and t.settled) then
    raise exception 'FATURA_PARCIAL';
  end if;

  -- tudo o que o app tem na fatura M (estorno positivo abate)
  select coalesce(sum(-t.value), 0) into v_det from public.transactions t
   where t.user_id = v_uid and t.card_id = p_card_id and t.month = p_fatura and not t.is_transfer;
  -- o que ainda está em aberto e será quitado agora
  select coalesce(array_agg(t.id), '{}'), coalesce(sum(-t.value), 0) into v_ids, v_open
    from public.transactions t
   where t.user_id = v_uid and t.card_id = p_card_id and t.month = p_fatura
     and not t.is_transfer and not t.settled;

  v_gap := p_pay_value - v_det;
  v_exc := greatest(0, -v_gap);
  v_gap := greatest(0, v_gap);

  insert into public.transactions
    (user_id, description, value, category, account, account_id, card_id,
     date, month, status, recurrent, subscription, settled, is_transfer)
  values
    (v_uid,
     'Pagamento fatura ' || v_card.name || ' ' || substr(p_fatura,6,2) || '/' || substr(p_fatura,1,4),
     -p_pay_value, 'divida', p_account_id::text, p_account_id, null,
     v_date, to_char(v_date, 'YYYY-MM'), 'cleared', false, false, true, true)
  returning id into v_pay_id;

  update public.transactions
     set settled = true, status = 'cleared', paid_at = now()
   where id = any(v_ids) and user_id = v_uid;
  update public.cards set used = greatest(0, used - greatest(v_open, 0))
   where id = p_card_id and user_id = v_uid;

  insert into public.card_invoices
    (user_id, card_id, month, paid_value, detalhado, gap, excesso,
     account_id, paid_on, payment_tx_id, settled_tx_ids)
  values
    (v_uid, p_card_id, p_fatura, p_pay_value, v_det, 0, v_exc,
     p_account_id, v_date, v_pay_id, v_ids)
  returning id into v_inv;

  perform public._card_invoice_set_gap(v_uid, v_inv, v_gap);
  perform public.recalc_account_balance(p_account_id);

  return jsonb_build_object(
    'fatura', p_fatura, 'pago', p_pay_value, 'lancado', v_det,
    'restante', v_gap, 'excesso', v_exc, 'conta', v_acc, 'data', v_date,
    'quitadas', coalesce(array_length(v_ids,1),0));
end $$;

-- -----------------------------------------------------------------------------
-- 4. undo_card_invoice_payment: desfaz o pagamento inteiro da fatura M
-- -----------------------------------------------------------------------------
create or replace function public.undo_card_invoice_payment(p_card_id uuid, p_fatura text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid  uuid := auth.uid();
  v_inv  public.card_invoices%rowtype;
  v_back numeric(12,2);
begin
  if v_uid is null then raise exception 'AUTH'; end if;
  perform set_config('fides.rpc_fatura', '1', true);  -- libera o trigger de guarda
  perform 1 from public.cards where id = p_card_id and user_id = v_uid for update;
  if not found then raise exception 'CARTAO'; end if;
  select * into v_inv from public.card_invoices
   where user_id = v_uid and card_id = p_card_id and month = p_fatura for update;
  if not found then raise exception 'FATURA_NAO_PAGA'; end if;

  delete from public.card_invoices where id = v_inv.id;
  delete from public.transactions
   where user_id = v_uid and id in (v_inv.payment_tx_id, v_inv.gap_tx_id);

  select coalesce(sum(-t.value), 0) into v_back from public.transactions t
   where t.user_id = v_uid and t.id = any(v_inv.settled_tx_ids) and t.settled;
  update public.transactions set settled = false, status = 'pending', paid_at = null
   where user_id = v_uid and id = any(v_inv.settled_tx_ids) and settled;
  update public.cards set used = greatest(0, used + greatest(v_back, 0))
   where id = p_card_id and user_id = v_uid;

  if v_inv.account_id is not null then
    perform public.recalc_account_balance(v_inv.account_id);
  end if;
  return jsonb_build_object('desfeito', p_fatura, 'devolvido', v_inv.paid_value);
end $$;

-- -----------------------------------------------------------------------------
-- 5. settle_late_card_purchases: compra lançada depois de pagar a fatura M
--    (é assim que o dono "detalha" a fatura depois: o restante encolhe)
-- -----------------------------------------------------------------------------
create or replace function public.settle_late_card_purchases(p_card_id uuid, p_fatura text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid  uuid := auth.uid();
  v_inv  public.card_invoices%rowtype;
  v_ids  uuid[];
  v_open numeric(12,2);
  v_gap  numeric(12,2);
begin
  if v_uid is null then raise exception 'AUTH'; end if;
  perform set_config('fides.rpc_fatura', '1', true);  -- libera o trigger de guarda
  perform 1 from public.cards where id = p_card_id and user_id = v_uid for update;
  if not found then raise exception 'CARTAO'; end if;
  select * into v_inv from public.card_invoices
   where user_id = v_uid and card_id = p_card_id and month = p_fatura for update;
  if not found then raise exception 'FATURA_NAO_PAGA'; end if;

  select coalesce(array_agg(t.id), '{}'), coalesce(sum(-t.value), 0) into v_ids, v_open
    from public.transactions t
   where t.user_id = v_uid and t.card_id = p_card_id and t.month = p_fatura
     and not t.is_transfer and not t.settled;
  if coalesce(array_length(v_ids,1),0) = 0 then
    return jsonb_build_object('quitadas', 0, 'restante', v_inv.gap);
  end if;

  update public.transactions set settled = true, status = 'cleared', paid_at = now()
   where id = any(v_ids) and user_id = v_uid;
  update public.cards set used = greatest(0, used - greatest(v_open, 0))
   where id = p_card_id and user_id = v_uid;

  v_gap := v_inv.paid_value - (v_inv.detalhado + v_open);
  update public.card_invoices
     set detalhado = detalhado + v_open,
         excesso   = greatest(0, -v_gap),
         settled_tx_ids = settled_tx_ids || v_ids
   where id = v_inv.id;
  perform public._card_invoice_set_gap(v_uid, v_inv.id, greatest(v_gap, 0));

  return jsonb_build_object('quitadas', array_length(v_ids,1), 'abatido', v_open,
                            'restante', greatest(v_gap, 0), 'excesso', greatest(0, -v_gap));
end $$;

-- -----------------------------------------------------------------------------
-- 6. delete_transaction: versão live de 2026-11-29 + regras da fatura
--    (se a live mudar até rodar isto, refazer o merge)
-- -----------------------------------------------------------------------------
create or replace function public.delete_transaction(p_tx_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_uid uuid := auth.uid(); v_tx record; v_pair record; v_grp uuid;
        v_inv public.card_invoices%rowtype;
begin
  if v_uid is null then raise exception 'AUTH'; end if;
  perform set_config('fides.rpc_fatura', '1', true);  -- libera o trigger de guarda
  select * into v_tx from public.transactions where id = p_tx_id and user_id = v_uid;
  if not found then raise exception 'TX_NOT_FOUND'; end if;
  -- novo: trava o cartão (mesma ordem do pagamento) para não correr com ele
  if v_tx.card_id is not null then
    perform 1 from public.cards where id = v_tx.card_id and user_id = v_uid for update;
  end if;

  -- novo: apagar o pagamento -> desfaz a fatura inteira
  select * into v_inv from public.card_invoices
   where user_id = v_uid and payment_tx_id = p_tx_id;
  if found then
    return public.undo_card_invoice_payment(v_inv.card_id, v_inv.month);
  end if;
  -- novo: o "restante" só muda desfazendo o pagamento
  if exists (select 1 from public.card_invoices where user_id = v_uid and gap_tx_id = p_tx_id) then
    raise exception 'FATURA_LINHA_AUTOMATICA';
  end if;

  if v_tx.transfer_group is not null then
    v_grp := v_tx.transfer_group;
    select * into v_pair from public.transactions
      where transfer_group = v_grp and id <> v_tx.id and user_id = v_uid;
    delete from public.transactions where transfer_group = v_grp and user_id = v_uid;
    if v_tx.account_id   is not null then perform public.recalc_account_balance(v_tx.account_id); end if;
    if v_pair.account_id is not null then perform public.recalc_account_balance(v_pair.account_id); end if;
    return jsonb_build_object('deleted', 2, 'group', v_grp);
  end if;

  if v_tx.card_id is not null and not coalesce(v_tx.settled,false) then
    update public.cards set used = greatest(0, used - abs(v_tx.value))
     where id = v_tx.card_id and user_id = v_uid;
  end if;

  delete from public.transactions where id = p_tx_id and user_id = v_uid;
  if v_tx.account_id is not null then perform public.recalc_account_balance(v_tx.account_id); end if;

  -- novo: compra de fatura paga -> o valor volta para o restante
  select * into v_inv from public.card_invoices
   where user_id = v_uid and p_tx_id = any(settled_tx_ids) for update;
  if found then
    -- recálculo único: restante = max(0, pago − lançado); excesso = o contrário
    update public.card_invoices
       set settled_tx_ids = array_remove(settled_tx_ids, p_tx_id),
           detalhado = detalhado + v_tx.value,
           excesso   = greatest(0, (detalhado + v_tx.value) - paid_value)
     where id = v_inv.id;
    perform public._card_invoice_set_gap(v_uid, v_inv.id,
      greatest(0, v_inv.paid_value - (v_inv.detalhado + v_tx.value)));
  end if;
  return jsonb_build_object('deleted', 1);
end $$;

-- -----------------------------------------------------------------------------
-- 6b. Guarda: linhas ligadas a uma fatura paga só mudam pelas RPCs.
--     Sem isso, um UPDATE/DELETE direto (tela de edição, PostgREST) deixaria
--     o recibo desatualizado ou a fatura "paga" sem débito na conta.
--     Exceção: categoria e descrição do "Restante do cartão" podem mudar
--     (ex.: o dono descobre que era Mercado).
-- -----------------------------------------------------------------------------
create or replace function public._card_invoice_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(current_setting('fides.rpc_fatura', true), '') = '1' then
    return coalesce(new, old);
  end if;
  if not exists (select 1 from public.card_invoices ci
                  where ci.payment_tx_id = old.id or ci.gap_tx_id = old.id
                     or old.id = any(ci.settled_tx_ids)) then
    return coalesce(new, old);
  end if;
  if tg_op = 'DELETE' then
    -- exclusão da conta do usuário (cascata): o dono já não existe
    if not exists (select 1 from auth.users u where u.id = old.user_id) then return old; end if;
    raise exception 'FATURA_LINHA_AUTOMATICA';
  end if;
  -- cartão/conta excluídos (on delete set null): o pai já sumiu, deixa passar
  if (old.card_id is not null and new.card_id is null
      and not exists (select 1 from public.cards c where c.id = old.card_id))
     or (old.account_id is not null and new.account_id is null
      and not exists (select 1 from public.accounts a where a.id = old.account_id)) then
    return new;
  end if;
  -- UPDATE: só deixa passar mudança que não afeta valores da fatura
  if new.value is distinct from old.value or new.month is distinct from old.month
     or new.card_id is distinct from old.card_id or new.account_id is distinct from old.account_id
     or new.settled is distinct from old.settled or new.is_transfer is distinct from old.is_transfer
     or new.status is distinct from old.status or new.user_id is distinct from old.user_id
     or new.date is distinct from old.date then
    raise exception 'FATURA_LINHA_AUTOMATICA';
  end if;
  return new;
end $$;
revoke all on function public._card_invoice_guard() from public, anon, authenticated;

drop trigger if exists card_invoice_guard on public.transactions;
create trigger card_invoice_guard
  before update or delete on public.transactions
  for each row execute function public._card_invoice_guard();

-- -----------------------------------------------------------------------------
-- 7. Permissões
-- -----------------------------------------------------------------------------
revoke all on function public.pay_card_invoice_real(uuid, uuid, text, numeric, date) from public, anon;
revoke all on function public.undo_card_invoice_payment(uuid, text)                          from public, anon;
revoke all on function public.settle_late_card_purchases(uuid, text)                         from public, anon;
revoke all on function public.delete_transaction(uuid)                                       from public, anon;
grant execute on function public.pay_card_invoice_real(uuid, uuid, text, numeric, date) to authenticated;
grant execute on function public.undo_card_invoice_payment(uuid, text)                          to authenticated;
grant execute on function public.settle_late_card_purchases(uuid, text)                         to authenticated;
grant execute on function public.delete_transaction(uuid)                                       to authenticated;

commit;

-- =============================================================================
-- 8. CONFERÊNCIA (só leitura). Esperado: 1 tabela com RLS, 5 funções,
--    anon=false em todas, auth=true em todas menos _card_invoice_set_gap.
-- =============================================================================
select 'tabela' as tipo, c.relname::text as nome, 'rls=' || c.relrowsecurity as detalhe
  from pg_class c where c.oid = 'public.card_invoices'::regclass
union all
select 'funcao', p.proname::text,
       'definer=' || p.prosecdef || ' anon=' || has_function_privilege('anon', p.oid, 'execute')
       || ' auth=' || has_function_privilege('authenticated', p.oid, 'execute')
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace
   and p.proname in ('_card_invoice_set_gap','pay_card_invoice_real','undo_card_invoice_payment',
                     'settle_late_card_purchases','delete_transaction')
order by 1, 2;

-- =============================================================================
-- EXEMPLOS (no app, logado. NÃO rodar no SQL Editor, onde auth.uid() é nulo)
--   Fatura 2026-12 do Bradesco: lançado 598,66, pago 2.900,00.
--   pay_card_invoice_real(card, conta, '2026-12', 2900, '2026-12-29')
--     -> 1 débito -2.900 na conta | "Restante do cartão" -2.301,34 no cartão
--        | as compras de 2026-12 ficam pagas.
--   Pago 500 < lançado 598,66: débito -500, sem restante, excesso 98,66 (aviso).
--   Pagar 2x a mesma fatura: FATURA_JA_PAGA, nada é gravado.
-- =============================================================================
