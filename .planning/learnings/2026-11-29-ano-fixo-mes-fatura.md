# Learning — Mês da fatura e suposições de ano (2026-11-29)

## Regra
- Em **live**, o mês da fatura de uma compra de cartão é **`transactions.month`** (gravado por `txToRow` com `mesFaturaFor(d, card, ano(date))`). **Nunca recalcular** a partir de `t.d` (DD/MM, sem ano) + ano de `t.mes` — o ano de `t.mes` já é o ano da **fatura**, não da compra.
- `t.d` é só DD/MM. Toda comparação, ordenação ou derivação de data que cruze meses/anos deve usar `t.date` (YYYY-MM-DD).
- No **mock** (`TRANSACTIONS`) não existe `t.date` e `t.mes` é o mês da compra — caminhos que dependem de data precisam de branch por `mode`.

## Origem
Varredura de virada de ano 2026→2027 (equipe de agentes, 2026-11-29). Bug P0 em `faturasPorCartao`/`faturasPorCartaoCompleto` (`fides-store.jsx` ~1279/~1343): compra em 20/12/2026 (fecha 19) gravada em 2027-01 era reagrupada em 2028-01. Ver `quick/20261129-virada-ano-faturas/PLAN.md`.

## Dados de referência (auditoria SELECT-only, 2026-11-29)
Cartão live fecha dia 19 / vence dia 1. Regra observada sem exceção: dia ≥ closing_day → month = mês(date) + 1.
