-- D1b · Fuso de cada usuário na data de "hoje" do banco (Phase 22).
-- Rode inteiro no SQL Editor do Supabase. Desfazer: fides-today-fuso-desfazer.sql
--
-- O que faz:
--  1. profiles.timezone (texto, opcional): o fuso IANA do usuário, ex. America/Manaus.
--     O app grava o fuso do aparelho na primeira vez e deixa trocar no Perfil.
--  2. Trava: só aceita nomes de fuso que o Postgres conhece (pg_timezone_names);
--     qualquer outro texto é recusado (FUSO_INVALIDO).
--  3. O usuário pode alterar só a própria linha (política que já existe) e só esta
--     coluna nova, além das que já podia (grant por coluna).
--  4. fides_today() passa a usar o fuso do usuário logado; sem fuso salvo, sem
--     usuário (ex.: robô do WhatsApp) ou com qualquer erro, continua São Paulo.
--     As 5 funções que já usam fides_today() (A0b) passam a seguir o fuso sozinhas.
--     Risco aceito (security-reviewer): com um fuso extremo a data de "hoje" pode ficar
--     1 dia à frente ou atrás da de São Paulo; só afeta os dados do próprio usuário.
begin;

alter table public.profiles add column if not exists timezone text;

create or replace function public.profiles_timezone_valida()
returns trigger language plpgsql set search_path to 'pg_catalog', 'public' as $f$
begin
  if new.timezone is not null and (
       length(new.timezone) > 64
       or not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = new.timezone)
     ) then
    raise exception 'FUSO_INVALIDO';
  end if;
  return new;
end $f$;
revoke all on function public.profiles_timezone_valida() from public, anon, authenticated;

drop trigger if exists profiles_timezone_valida on public.profiles;
create trigger profiles_timezone_valida
  before insert or update of timezone on public.profiles
  for each row execute function public.profiles_timezone_valida();

grant update (timezone) on public.profiles to authenticated;

create or replace function public.fides_today()
returns date language plpgsql stable set search_path to 'pg_catalog', 'public' as $f$
declare
  v_tz text;
begin
  select p.timezone into v_tz from public.profiles p where p.id = auth.uid();
  return (now() at time zone coalesce(v_tz, 'America/Sao_Paulo'))::date;
exception when others then
  return (now() at time zone 'America/Sao_Paulo')::date;
end $f$;
revoke all on function public.fides_today() from public, anon;
grant execute on function public.fides_today() to authenticated, service_role;

-- Conferência: coluna criada, trava ativa, fides_today com fuso, e a sua data de hoje.
select
  exists (select 1 from information_schema.columns
           where table_schema = 'public' and table_name = 'profiles' and column_name = 'timezone') as coluna_ok,
  exists (select 1 from pg_trigger where tgname = 'profiles_timezone_valida') as trava_ok,
  position('timezone' in pg_get_functiondef('public.fides_today()'::regprocedure)) > 0 as fides_today_usa_fuso,
  public.fides_today() as hoje_sem_usuario_sp;

commit;
