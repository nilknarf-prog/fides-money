# Descoberta de "Minha renda" para o usuário novo — 11/12/2026

**Pedido:** o cadastro de salários e extras (Perfil › Minha renda) só se acessava pela engrenagem e ficava escondido. A equipe analisou como o usuário leigo descobre, acha e entende essa parte. O tour interativo do site fica para depois (`.planning/todos/pending/2026-12-11-tour-interativo-novos-usuarios.md`).
**Processo:** padrão de equipe (`docs/processo/PADRAO-EQUIPE.md`). Valores dos exemplos e mockups são fictícios.

## Quem fez o quê
| Papel | Contribuição | Nota |
|---|---|---|
| Orquestrador | Fatos no código, consolidação em 2 rodadas, 5 mockups, implementação | 9,6 |
| Ana · Produto/UX para leigo | Furo nº 1 (a dica sumia para quem lançou o salário à mão), card abaixo da dobra, vocabulário (base → fixa), Minha renda no topo do Perfil | 9,3 |
| Bruno · Frontend | Navegação era só `setActive` (proposta do foco), bug do `lastView`, `#` sem perfil, Toast com ação, barra do celular cheia, riscos de Rules of Hooks, alerta dos dados de demonstração | 9,5 |
| Carla · Onboarding | Momentos certos (após a 1ª conta, ao lançar Salário, previsão sem renda), card Primeiros passos, ajudas do formulário, âncoras `data-tour` | 9,3 |
| Manager | r1 8,85 (13 correções; a principal: o novato cai nas telas vazias do Dashboard, onde a dica não existia) → r2 **9,50, aprovado** | — |

## Achados no código
- A dica do Dashboard só aparecia sem nenhuma receita no mês.
- O Dashboard do novato cai nas telas "Bem-vindo" e "ainda não tem lançamentos", sem a dica.
- "Cadastrar renda" abria o Perfil no topo; o card ficava abaixo da dobra no celular.
- Engrenagem sem texto e com dois nomes ("Perfil" e "Configurações").
- Compromissos › A receber só apontava para Minha renda quando já havia algo a receber.

## Decisões do dono (11/12)
D1 sem item novo no menu · D2 engrenagem "Perfil e renda" · D3 dica dispensada volta em 30 dias, no máximo 2 vezes · D4 fazer Primeiros passos · D5 Minha renda no topo do Perfil · D6 textos simples ("fixa", "paga contas até o dia N do mês seguinte") · D7 ordem A → B (após a F2-c) → C. Também: trocar os dados de demonstração do repositório por fictícios.

## O que entrou (sem banco)
| Parte | O que |
|---|---|
| Dados de demonstração | Nomes, valores, finais de conta e usuário de exemplo fictícios |
| PR-A (achar) | `nav(page, { foco })` rola até Minha renda e destaca; `#renda`; Minha renda 1º card do Perfil; engrenagem "Perfil e renda"; dica nova com "Agora não"; A receber sempre visível; aviso ao lançar Salário; âncoras `data-tour` |
| PR-B (entender) | "fixa", "paga contas até o dia N do mês seguinte", abertura e vazio com exemplos, ⓘ no formulário |
| PR-C (primeiros passos) | Card com conta, renda e contas fixas; some ao completar ou ao ocultar |

## Testes
Harness local com o app em modo demonstração (Chromium, 360/390/1280 px): dica, link que rola e destaca, engrenagem volta à tela certa e abre o Perfil no topo, `#renda` do zero e com o app aberto, dispensa 30 dias/2 vezes, A receber com e sem renda, aviso de 8 s só para Salário, Primeiros passos (incompleto, Tudo pronto uma vez, nunca para quem já tinha tudo), Dashboard cheio sem erros.
