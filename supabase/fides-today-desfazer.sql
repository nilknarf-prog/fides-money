-- DESFAZ o 01-A0b: volta cada função ao fuso que tinha antes e remove fides_today().
-- ATENÇÃO: rode só ANTES do merge do PR que faz o app mandar p_date ao pagar fatura,
-- ou junto com a reversão desse PR (o app novo chama pay_card_invoice com 4 argumentos).
begin;
do $do$
declare r record; v_def text; v_n int;
begin
  for r in
    select * from (values
      ('pay_card_invoice_real', $b$public.fides_today()$b$, $a$(now() at time zone 'America/Manaus')::date$a$),
      ('transfer_funds',        $b$public.fides_today()$b$, $a$(now() at time zone 'utc')::date$a$),
      ('pay_commitment',        $b$public.fides_today()$b$, $a$(now() at time zone 'America/Sao_Paulo')::date$a$),
      ('edit_commitment_from',  $b$public.fides_today()$b$, $a$(now() at time zone 'America/Sao_Paulo')::date$a$)
    ) t(fn, velho, novo)
  loop
    select pg_get_functiondef(p.oid) into v_def
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = r.fn;
    v_n := (length(v_def) - length(replace(v_def, r.velho, ''))) / length(r.velho);
    if v_n <> 1 then raise exception 'desfazer: % tem % ocorrência(s) (esperado 1)', r.fn, v_n; end if;
    execute replace(v_def, r.velho, r.novo);
  end loop;

  select pg_get_functiondef(p.oid) into v_def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'pay_card_invoice';
  v_def := replace(v_def, $b$(p_card_id uuid, p_account_id uuid, p_tx_ids uuid[], p_date date DEFAULT NULL::date)$b$,
                          $a$(p_card_id uuid, p_account_id uuid, p_tx_ids uuid[])$a$);
  v_def := replace(v_def, $b$v_today date := coalesce(p_date, public.fides_today());$b$,
                          $a$v_today date := (now() at time zone 'utc')::date;$a$);
  v_def := replace(v_def, $b$
  if v_today > public.fides_today() + 1 or v_today < public.fides_today() - 120 then raise exception 'DATA'; end if;$b$, '');
  execute v_def;
  drop function public.pay_card_invoice(uuid, uuid, uuid[], date);
end $do$;
-- permissões originais do pay_card_invoice antigo
grant execute on function public.pay_card_invoice(uuid, uuid, uuid[]) to public, anon, authenticated, service_role;
drop function public.fides_today();
commit;
