-- Desfaz a D1b (fides-today-fuso.sql): fides_today() volta a São Paulo fixo,
-- sai a trava e a coluna profiles.timezone (os fusos salvos são apagados).
-- As 5 funções da A0b continuam usando fides_today(), agora de novo em São Paulo.
begin;

create or replace function public.fides_today()
returns date language sql stable set search_path to 'public' as $f$
  select (now() at time zone 'America/Sao_Paulo')::date
$f$;
revoke all on function public.fides_today() from public, anon;
grant execute on function public.fides_today() to authenticated, service_role;

drop trigger if exists profiles_timezone_valida on public.profiles;
drop function if exists public.profiles_timezone_valida();
alter table public.profiles drop column if exists timezone;

select position('timezone' in pg_get_functiondef('public.fides_today()'::regprocedure)) = 0 as voltou_sao_paulo,
       not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'profiles' and column_name = 'timezone') as coluna_removida;

commit;
