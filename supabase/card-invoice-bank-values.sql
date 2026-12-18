-- =============================================================================
-- 01-fatura-valor-banco-aplicar.sql  (aplicar no SQL Editor; desfazer: drop table + drop function, ver comentário no fim)
-- r2 (18/12): crédito negativo aceito, updated_at por gatilho, nome completo na política.
-- Conferido no banco (só leitura) em 18/12: cards.user_id uuid e gen_random_uuid() existem; tabela ainda não existe.
-- Fides Money · P4 (correções 18/12): "Valor no app do banco" por fatura,
-- informado ANTES de pagar. Só o dono roda, no SQL Editor, depois da revisão.
--
-- Desenho:
--   * Tabela nova, separada de card_invoices (que é o RECIBO do pagamento e
--     trava FATURA_JA_PAGA se tiver linha). Aqui é só a "nota" do valor do banco.
--   * Sem função nova (nenhum RPC => nenhum EXECUTE para anon a revogar).
--     Escrita direta pelo cliente, protegida por RLS + grant POR COLUNA.
--   * user_id vem do default auth.uid() e NÃO é gravável pelo cliente.
--   * anon: nenhum privilégio.
--   * Apagar o valor = DELETE da linha (o cliente não guarda null).
-- =============================================================================
begin;

create table if not exists public.card_invoice_bank_values (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  card_id     uuid not null references public.cards(id) on delete cascade,
  month       text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  bank_value  numeric(12,2) not null check (bank_value > -10000000 and bank_value < 10000000),  -- negativo = banco mostra crédito
  updated_at  timestamptz not null default now(),
  unique (card_id, month)
);
comment on table public.card_invoice_bank_values is
  'Valor da fatura informado pelo dono (app do banco), antes de pagar. Só informativo: não mexe em saldo nem em transações.';

alter table public.card_invoice_bank_values enable row level security;

drop policy if exists "cibv: dono lê"     on public.card_invoice_bank_values;
drop policy if exists "cibv: dono grava"  on public.card_invoice_bank_values;
drop policy if exists "cibv: dono altera" on public.card_invoice_bank_values;
drop policy if exists "cibv: dono apaga"  on public.card_invoice_bank_values;

create policy "cibv: dono lê" on public.card_invoice_bank_values
  for select to authenticated using (auth.uid() = user_id);

-- o cartão também tem que ser do dono (impede gravar em cartão alheio)
create policy "cibv: dono grava" on public.card_invoice_bank_values
  for insert to authenticated
  with check (auth.uid() = user_id
              and exists (select 1 from public.cards c
                           where c.id = card_invoice_bank_values.card_id and c.user_id = auth.uid()));

create policy "cibv: dono altera" on public.card_invoice_bank_values
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "cibv: dono apaga" on public.card_invoice_bank_values
  for delete to authenticated using (auth.uid() = user_id);

-- updated_at é do servidor (gatilho), não do aparelho
create or replace function public.cibv_touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
revoke all on function public.cibv_touch_updated_at() from public, anon, authenticated;
drop trigger if exists cibv_touch on public.card_invoice_bank_values;
create trigger cibv_touch before update on public.card_invoice_bank_values
  for each row execute function public.cibv_touch_updated_at();

-- privilégios mínimos, por coluna
revoke all on public.card_invoice_bank_values from public, anon, authenticated;
grant select                                 on public.card_invoice_bank_values to authenticated;
grant insert (card_id, month, bank_value)    on public.card_invoice_bank_values to authenticated;
grant update (bank_value)                    on public.card_invoice_bank_values to authenticated;
grant delete                                 on public.card_invoice_bank_values to authenticated;

commit;

-- =============================================================================
-- CONFERÊNCIA (só leitura). Esperado:
--   rls=true | anon: tudo false | authenticated: select/insert/delete true,
--   update só em bank_value | 4 políticas | função do gatilho sem EXECUTE p/ anon.
-- =============================================================================
select 'tabela' as tipo, c.relname::text as nome,
       'rls=' || c.relrowsecurity
       || ' anon_sel=' || has_table_privilege('anon', c.oid, 'select')
       || ' anon_ins=' || has_table_privilege('anon', c.oid, 'insert')
       || ' auth_sel=' || has_table_privilege('authenticated', c.oid, 'select')
       || ' auth_del=' || has_table_privilege('authenticated', c.oid, 'delete') as detalhe
  from pg_class c where c.oid = 'public.card_invoice_bank_values'::regclass
union all
select 'coluna', a.attname::text,
       'auth_ins=' || has_column_privilege('authenticated', 'public.card_invoice_bank_values', a.attname, 'insert')
       || ' auth_upd=' || has_column_privilege('authenticated', 'public.card_invoice_bank_values', a.attname, 'update')
       || ' anon_sel=' || has_column_privilege('anon', 'public.card_invoice_bank_values', a.attname, 'select')
  from pg_attribute a
 where a.attrelid = 'public.card_invoice_bank_values'::regclass and a.attnum > 0 and not a.attisdropped
union all
select 'politica', p.policyname::text, p.cmd::text
  from pg_policies p where p.schemaname = 'public' and p.tablename = 'card_invoice_bank_values'
union all
select 'funcao', 'cibv_touch_updated_at',
       'anon_exec=' || has_function_privilege('anon', 'public.cibv_touch_updated_at()', 'execute')
order by 1, 2;

-- DESFAZER (se precisar):
--   begin;
--   drop table if exists public.card_invoice_bank_values;
--   drop function if exists public.cibv_touch_updated_at();
--   commit;
