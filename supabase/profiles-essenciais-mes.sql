-- =============================================================================
-- Fides Money — F3: "despesas essenciais por mês" no banco (profiles.essenciais_mes)
-- Rodar no Supabase > SQL Editor. Pode rodar antes ou depois do deploy do PR:
-- sem a coluna, o app continua usando o valor guardado no aparelho.
--
-- Só cria as 2 colunas e libera o UPDATE delas para o usuário logado.
-- NÃO mexe nos outros privilégios de profiles (isso é da thread de segurança;
-- o sql/00 de lá já concede estas duas colunas quando travar o resto).
-- Idempotente. Termina em ROLLBACK (ensaio): confira os SELECTs, troque a
-- última linha por COMMIT e rode de novo.
-- =============================================================================
begin;

alter table public.profiles add column if not exists essenciais_mes    numeric(12,2);
alter table public.profiles add column if not exists essenciais_mes_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint
                 where conrelid = 'public.profiles'::regclass
                   and conname  = 'profiles_essenciais_mes_check') then
    alter table public.profiles
      add constraint profiles_essenciais_mes_check
      check (essenciais_mes is null or (essenciais_mes > 0 and essenciais_mes <= 1000000));
  end if;
end $$;

comment on column public.profiles.essenciais_mes is
  'Despesas essenciais/mês informadas pelo usuário (R$). NULL = usar a média calculada (window.FidesCalc).';
comment on column public.profiles.essenciais_mes_at is
  'Quando essenciais_mes foi informado.';

-- Privilégio por COLUNA (nunca na tabela inteira).
grant update (essenciais_mes, essenciais_mes_at) on public.profiles to authenticated;

-- ---------------------------------------------------------------- conferência
select column_name, data_type, is_nullable
  from information_schema.columns
 where table_schema = 'public' and table_name = 'profiles'
   and column_name in ('essenciais_mes', 'essenciais_mes_at');   -- esperado: 2 linhas

select has_column_privilege('authenticated', 'public.profiles', 'essenciais_mes',    'UPDATE') as ess_esperado_true,
       has_column_privilege('authenticated', 'public.profiles', 'essenciais_mes_at', 'UPDATE') as ess_at_esperado_true;

rollback;  -- <- ensaio. Troque por COMMIT para aplicar.
