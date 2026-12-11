---
created: 2026-12-11T00:00:00.000Z
title: "Tour interativo por todo o site para usuários novos"
area: onboarding
priority: medium
files:
  - assets/fides-studio.jsx  # usePrimeirosPassos / PrimeirosPassos (porta de entrada), nav(page, { foco })
  - assets/fides-compromissos.jsx  # MinhaRendaCard (foco + destaque)
related:
  - "Descoberta de Minha renda (11/12/2026): docs/relatorios/2026-12-11-descoberta-minha-renda.md"
schedule: "Pedido do dono em 11/12/2026 para DEPOIS. Não iniciar sem novo pedido."
---

## Problem
Usuário novo e leigo não sabe onde as funções ficam. O dono quer um tour interativo por todo o site.

## Já preparado (descoberta de Minha renda)
- Âncoras estáveis `data-tour`: `nav-perfil`, `minha-renda`, `minha-renda-add-fixa`, `minha-renda-add-extra`, `renda-form-varia`, `renda-form-separa`, `dash-dica-renda`, `compromissos-a-receber`, `checklist-inicio`.
- `nav(page, { foco: 'minha-renda' })` abre uma tela e rola até um alvo; `#renda` no endereço.
- Card "Primeiros passos" (conta, renda, contas fixas) pode abrir o tour.
- Estado de onboarding no aparelho: `fides:<uid>:onb:*`, `fides:<uid>:dica_renda`.

## Inventário sugerido dos passos
conta → Minha renda → contas fixas → lançar → Compromissos (Recebi/Pagar) → Dashboard (saldo previsto, Separado) → assistente.

## Não fazer ainda
Overlay/spotlight/biblioteca de tour.
