---
phase: 19
plan: 03a
title: "Layout no celular — relatório do Muse de 10/12"
status: mergeado (PR #26, squash efb598b, 10/12); itens 2, 4 e 5 conferidos pelo dono no iPhone
date: 2026-12-10
---

## Entregue
1. **Cabeçalho:** opaco no celular (`index.html`). Antes era 88% opaco, sem o blur, e o conteúdo aparecia através dele.
2. **Barra inferior:**
   - fica opaca e ganha a variável `--fds-bottom-ui` (barra + `env(safe-area-inset-bottom)`);
   - a altura passa a incluir a área do gesto. Com `border-box`, essa área ficava dentro dos 54/56 px e espremia os ícones no app instalado;
   - `.fds-main` usa a mesma variável (`fides-responsive.css`).
3. **Botão do assistente** (`fides-claude.css`/`.jsx`):
   - fica 12 px acima da barra;
   - recolhe para a borda ao rolar para baixo e volta ao rolar para cima ou depois de 600 ms parado. O listener é passivo, com limpeza, e os hooks vêm antes do `return null`;
   - some com diálogo, folha da ⓘ (`body:has(...)`) e teclado aberto. Checkbox e rádio não contam como teclado;
   - usa `translate` para não conflitar com o `transform` do `:hover`.
4. **Defensivos contra a página deslocada ou cortada:**
   - campos fora de modal com 16 px no celular (saldo da meta, limite por categoria), para evitar o zoom automático do iOS;
   - `focus({ preventScroll: true })` e `touch-action: manipulation` na ⓘ;
   - `blur()` do campo ativo ao fechar modais (`useModalClose`);
   - linhas de grupo do Dashboard e botões da meta com `flex-wrap` e `min-width: 0`.
5. `?v=20261210d` nos arquivos tocados.

## Verificação
Playwright com dados locais fora do repositório, de 320 a 428 px e a 342 px (≈ zoom de 125% em 428):
- sem rolagem horizontal;
- cabeçalho e barra opacos;
- o botão fica a 12 px da barra, recolhe e volta ao rolar, e some com a ⓘ aberta;
- a ⓘ fecha sem deslocar a página.

Os itens 2, 4 e 5 não aparecem no Chromium. Eles só se confirmam no iPhone (aceite A2, A4 e A5 do plano).

Fora do escopo: a 320 px o seletor de mês do cabeçalho corta uns 9 px (já era assim; o iPhone do dono tem 428).
