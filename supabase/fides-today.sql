-- A0b · Data de "hoje" única no banco (decisão 15, aprovada em 11/12).
-- Rode inteiro no SQL Editor do Supabase. Desfazer: 02-A0b-fides-today-desfazer.sql
--
-- O que faz:
--  1. Cria public.fides_today(): a data de hoje num fuso só (São Paulo por ora;
--     na fase de Configurações passa a usar o fuso de cada usuário).
--  2. Troca as datas soltas das 5 funções por fides_today():
--       pay_card_invoice      UTC        -> fides_today()  e passa a aceitar p_date (opcional)
--       transfer_funds        UTC        -> fides_today()  (só quando o app não manda a data)
--       pay_card_invoice_real Manaus     -> fides_today()  (só quando o app não manda a data)
--       pay_commitment        São Paulo  -> fides_today()
--       edit_commitment_from  São Paulo  -> fides_today()
--  Cada troca confere que o texto antigo aparece exatamente 1 vez; se não, para tudo
--  e nada é alterado (a transação inteira volta).
begin;

create or replace function public.fides_today()
returns date language sql stable set search_path to 'public' as $f$
  select (now() at time zone 'America/Sao_Paulo')::date
$f$;
revoke all on function public.fides_today() from public, anon;
grant execute on function public.fides_today() to authenticated, service_role;

do $do$
declare
  r record; v_def text; v_n int;
begin
  for r in
    select * from (values
      ('pay_card_invoice_real', $a$(now() at time zone 'America/Manaus')::date$a$, $b$public.fides_today()$b$),
      ('transfer_funds',        $a$(now() at time zone 'utc')::date$a$,           $b$public.fides_today()$b$),
      ('pay_commitment',        $a$(now() at time zone 'America/Sao_Paulo')::date$a$, $b$public.fides_today()$b$),
      ('edit_commitment_from',  $a$(now() at time zone 'America/Sao_Paulo')::date$a$, $b$public.fides_today()$b$)
    ) t(fn, velho, novo)
  loop
    select pg_get_functiondef(p.oid) into v_def
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = r.fn;
    v_n := (length(v_def) - length(replace(v_def, r.velho, ''))) / length(r.velho);
    if v_n <> 1 then raise exception 'A0b: % tem % ocorrência(s) do texto antigo (esperado 1)', r.fn, v_n; end if;
    execute replace(v_def, r.velho, r.novo);
  end loop;

  -- pay_card_invoice: ganha p_date opcional (o app passa a mandar a data do aparelho)
  select pg_get_functiondef(p.oid) into v_def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'pay_card_invoice';
  if position($a$v_today date := (now() at time zone 'utc')::date;$a$ in v_def) = 0
     or position($a$(p_card_id uuid, p_account_id uuid, p_tx_ids uuid[])$a$ in v_def) = 0 then
    raise exception 'A0b: pay_card_invoice diferente do esperado';
  end if;
  v_def := replace(v_def, $a$(p_card_id uuid, p_account_id uuid, p_tx_ids uuid[])$a$,
                          $b$(p_card_id uuid, p_account_id uuid, p_tx_ids uuid[], p_date date DEFAULT NULL::date)$b$);
  v_def := replace(v_def, $a$v_today date := (now() at time zone 'utc')::date;$a$,
                          $b$v_today date := coalesce(p_date, public.fides_today());$b$);
  -- trava de sanidade da data (mesma regra da fatura real): até 1 dia à frente, até 120 dias atrás
  v_def := replace(v_def, $a$  if v_uid is null then raise exception 'AUTH'; end if;$a$,
                          $b$  if v_uid is null then raise exception 'AUTH'; end if;
  if v_today > public.fides_today() + 1 or v_today < public.fides_today() - 120 then raise exception 'DATA'; end if;$b$);
  execute v_def;
  drop function public.pay_card_invoice(uuid, uuid, uuid[]);
end $do$;

revoke all on function public.pay_card_invoice(uuid, uuid, uuid[], date) from public, anon;
grant execute on function public.pay_card_invoice(uuid, uuid, uuid[], date) to authenticated, service_role;

-- Conferência: deve listar as 5 funções com "fides_today" = true e nenhuma com fuso solto.
select p.proname, pg_get_function_identity_arguments(p.oid) as argumentos,
       position('fides_today' in pg_get_functiondef(p.oid)) > 0 as usa_fides_today,
       pg_get_functiondef(p.oid) ~ 'time zone' as ainda_tem_fuso_solto
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('pay_card_invoice','pay_card_invoice_real','transfer_funds','pay_commitment','edit_commitment_from')
 order by 1;

commit;
