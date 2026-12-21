# Lançar: calendário do celular no campo de data (21/12/2026)

**Pedido do dono (21/12):** no "Lançar" (nova transação) a data precisava ser digitada; no "Editar" abre o seletor de data do aparelho. Deixar os dois iguais.

**Causa:** o campo de data do modal "Nova transação" (`assets/fides-transacoes.jsx`) era um `<input>` de texto em DD/MM/AAAA. O Editar usa `type="date"`.

**O que mudou:** o campo passou a `type="date"`. O estado interno continua em DD/MM/AAAA (parcelas, recorrência, transferência e o resumo leem do mesmo jeito); o campo só converte de/para AAAA-MM-DD. `?v=` de `fides-transacoes.jsx` atualizado.

**Processo:** mudança de um campo, sem regra nova nem banco. O dono decidiu publicar sem a rodada completa de especialistas e manager (card de decisão, 21/12).

**Teste:** Playwright com Supabase falso: o campo abre com a data de hoje e aceita a data escolhida. Sintaxe Babel ok.
