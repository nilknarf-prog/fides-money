# Padrão de trabalho em equipe — Fides Money

> Regra do dono (Deyglison, 07/12/2026). Vale para **todo pedido** de mudança no app: bug, função nova, ajuste de tela, banco. Deve ser seguida quase à risca. O Claude e o Muse leem os relatórios em `docs/relatorios/` periodicamente para saber como cada trabalho foi feito.

O modelo é o de uma agência: profissionais especializados em cada área trabalham separadamente, mas no mesmo pedido; um manager avalia tudo e dá nota; o dono dá a palavra final.

## 1. Fluxo

1. **Pedido do dono** (texto, arquivo ou relatório do Muse).
2. **Fatos de partida** (orquestrador): ler o código e, se preciso, os dados **só para leitura**. Arquivo `00-fatos-diagnostico.md`.
3. **Especialistas em paralelo**, cada um com um parecer próprio. Escolher os necessários para o pedido, por exemplo:
   - Números e dados (consistência dos cálculos)
   - Frontend / UX (telas, textos, acessibilidade, celular)
   - Produto (escopo, prioridade, decisões)
   - Banco (Supabase/Postgres, schema, RLS)
   - Outros quando o tema pedir (notificações, assistente IA, segurança).
4. **Plano consolidado** (orquestrador): junta os pareceres, registra as divergências (V1, V2…) e como foram resolvidas, divide em fases que vão sozinhas para a `main` e lista as **decisões do dono** (D1, D2…), cada uma com recomendação.
5. **Manager**: confere citações no código, avalia **cada especialista** (nota) e dá notas ao plano em 6 critérios:
   - C1 Encaixe no pedido do dono
   - C2 Correção técnica
   - C3 Completude
   - C4 Segurança e privacidade
   - C5 Custo × retorno e sequência
   - C6 Honestidade e decisões
   
   **APROVADO só com média ≥ 9,5 e nenhum critério abaixo de 9.** Se não aprovar, lista correções numeradas; o orquestrador aplica e o manager avalia de novo (rodadas r1, r2…), até aprovar.
6. **Mockups visuais** das telas que mudam: como fica, o que foi feito, com os textos reais da tela. Propostas futuras marcadas como "Proposta".
7. **Apresentação ao dono**: plano aprovado + mockups + decisões. **Nada de código, commit, PR ou escrita no banco antes do ok do dono.**
8. **Execução** (depois do ok), fase a fase, no GSD (`.planning/`), com as revisões do ECC dentro de cada fase (`typescript-reviewer`, `database-reviewer`, `security-reviewer`). Merge só com o ok do dono.
9. **Relatório no GitHub** (`docs/relatorios/AAAA-MM-DD-<tema>.md`): quem trabalhou, o que fez, notas do manager, decisões e fases.

## 2. Arquivos de cada análise

Na pasta privada do projeto (`analises/<tema>/`), fora do GitHub:

| Arquivo | Conteúdo |
|---|---|
| `00-fatos-diagnostico.md` | Fatos de partida, com arquivo:linha |
| `r1/especialista-<área>.md` | Parecer de cada especialista |
| `rN/plano-consolidado.md`, `plano-consolidado.md` | Plano de cada rodada e o vigente |
| `rN/manager.md`, `parecer-manager-final.md` | Pareceres do manager |
| `equipe-e-contribuicoes.md` | **Nome/função de cada agente, o que fez, conclusões e arquivo** (pedido do dono) |
| `mockups/` | Telas desenhadas (canvas privado) |

No GitHub (público), só o relatório do processo em `docs/relatorios/`.

## 3. Privacidade (o repositório é público)

- **Nenhum valor financeiro real do dono vai para o GitHub**: código, comentários, testes, mensagens de commit, descrição de PR, capturas de tela, `.planning/` e relatórios.
- Dados reais e capturas ficam na pasta privada do projeto. Testes no repositório usam dados sintéticos.
- Os relatórios em `docs/relatorios/` descrevem o processo e as decisões sem números do dono.

## 4. Regras que continuam valendo

- Escrita no Supabase: SQL que o dono roda no SQL Editor.
- Segurança do banco: thread própria de segurança.
- Robô do WhatsApp: não mexer sem pedido do dono.
- GSD é o único orquestrador (ver `CLAUDE.md`).
