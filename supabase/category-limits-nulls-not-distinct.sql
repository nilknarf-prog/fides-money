-- =============================================================================
-- Fides Money — F4: category_limits sem linhas repetidas
-- O unique (user_id, cat_key, month) não barrava month NULL (o Postgres trata
-- NULL como diferente), e chamadas paralelas criaram 13 linhas iguais de
-- "mercado" (limite padrão). Este script apaga as cópias (fica a mais recente)
-- e recria a constraint como UNIQUE NULLS NOT DISTINCT (Postgres 15+).
-- Rodar no Supabase > SQL Editor. Idempotente. Termina em ROLLBACK (ensaio):
-- confira os SELECTs, troque a última linha por COMMIT e rode de novo.
-- =============================================================================
begin;

-- 1) Apagar cópias, mantendo a mais recente de cada (user_id, cat_key, month).
with ranked as (
  select id, row_number() over (partition by user_id, cat_key, month
                                order by updated_at desc, created_at desc, id desc) as rn
  from public.category_limits
)
delete from public.category_limits cl using ranked r
where cl.id = r.id and r.rn > 1;                 -- esperado hoje: DELETE 12

-- 2) Constraint com NULLS NOT DISTINCT (mesmo nome).
do $$
declare v_def text;
begin
  select pg_get_constraintdef(oid) into v_def from pg_constraint
   where conrelid = 'public.category_limits'::regclass
     and conname  = 'category_limits_user_id_cat_key_month_key';
  if v_def is not null and v_def not ilike '%NULLS NOT DISTINCT%' then
    alter table public.category_limits drop constraint category_limits_user_id_cat_key_month_key;
    v_def := null;
  end if;
  if v_def is null then
    alter table public.category_limits
      add constraint category_limits_user_id_cat_key_month_key
      unique nulls not distinct (user_id, cat_key, month);
  end if;
end $$;

-- 3) Índice redundante (a constraint já cria um índice nas mesmas colunas).
drop index if exists public.idx_category_limits_user;

-- ---------------------------------------------------------------- conferência
select pg_get_constraintdef(oid) as def_esperado_nulls_not_distinct
  from pg_constraint
 where conrelid = 'public.category_limits'::regclass
   and conname  = 'category_limits_user_id_cat_key_month_key';

select count(*) as grupos_repetidos_esperado_0 from (
  select 1 from public.category_limits
   group by user_id, cat_key, month having count(*) > 1
) x;

rollback;  -- <- ensaio. Troque por COMMIT para aplicar.
