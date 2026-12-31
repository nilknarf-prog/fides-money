# Reorganizar a página de Transações (30/12/2026)

**Pedido do dono:** por conta, a página mostra só 2 bancos e parece desorganizada; importar, exportar e período ficam escondidos no ⋯, sob o nome "Escopo"; os botões "dançam"; qual é o critério de ordem dos bancos?

**Processo:** padrão de equipe (`docs/processo/PADRAO-EQUIPE.md`).

| Papel | Contribuição | Nota |
|---|---|---|
| Ana, Produto | O que fica à vista × a um toque, ordem A a Z, mês vazio que escondia Importar e Período | 9,5 |
| Bruno, Frontend/UX | Mediu a faixa que rola na vertical, desenhou a barra nova e o lançamento mais baixo | 9,4 |
| Carla, Números | Agrupamento por id, total que fecha com o Resultado, seleção e exclusão em massa | 9,7 |
| Orquestrador (Claude) | Reprodução com dados fictícios, plano, mockups e implementação | |
| Manager | r1: 9,27, reprovado (7 correções). r2: 9,55, aprovado | |

## Causas
- **Só 2 bancos:** a lista era cortada em páginas antes de ser agrupada.
- **Ordem:** alfabética de Z para A, efeito colateral da ordem "decrescente" usada para datas.
- **Dança:** faixa com rolagem lateral também rolava 10px na vertical, por causa do ⓘ de 44px.

## Decisões do dono (30/12, todas conforme a sugestão)
D1 bancos de A a Z · D2 grupos começam fechados · D3 total do banco sem movimentações (que aparecem em linha própria ao abrir o banco) · D4 botão "Importar/Exportar" ao lado do título · D5 ✓ no lugar de "Pago" e caixas só ao tocar "Selecionar" · D6 "Mostrar mais" no lugar das páginas · D7 "Contas fixas" e "Cartão" em Filtros, "Maiores despesas" vira a ordem "Maior valor" · D8 "Gasto por categoria" segue o período.

## Entrega
Quatro partes, um PR cada, sem banco e sem `api/`: 24-TX0 mês vazio e dança · 24-TX1 bancos e totais · 24-TX2 botões no lugar · 24-TX3 lista mais curta.

### 24-TX2 (execução)
- Além do plano: "Gasto por categoria" vem recolhido acima da lista (um toque abre), e as barras viraram lista de texto, porque no celular as letras do gráfico não davam para ler. As páginas numeradas já deram lugar a "Mostrar mais 50" (previsto para a 24-TX3), porque a escolha de itens por página morava no ⋯.
- Corrigido de passagem: em "Revisar importação", o status escolhido (Do arquivo, Pendente, Paga) não aparecia marcado.
- Checado com dados fictícios em 360, 393, 430 e 1280 px: nada cortado nem rolando na barra, período, ordem, filtros e etiquetas, busca por "12,00", exportar, importar até a revisão, preferências corrompidas, mês vazio. Não testado em iPhone real.

### 24-TX3 (execução)
- No celular, cada lançamento passou de ~99 para 56 px: 50 lançamentos ocupam 2.800 px (antes ~4.950) e, sem o aviso "sem categoria", o primeiro começa em 406 px (antes 481), medido em 393 px. Pior caso (nome longo, Pendente, recorrência e subcategoria em 360 px): 78 px.
- "Selecionar" mostra as caixas no celular, e tocar no lançamento passa a marcar. No computador as caixas continuam à vista. O ⋮ de cada linha some só no celular, porque tocar na linha já abre a edição.
- O nome do banco fica preso no topo enquanto se rola o grupo; fechar por ali volta ao começo do grupo. A data ganha o ano quando o período cruza anos.
- Não testado em iPhone real: cabeçalho preso, importar e exportar no app instalado.

### 24-TX4 (aviso ao lançar sem descrição)
Pedido do dono depois de conferir a página. Ele escolheu publicar direto, sem a rodada da equipe. Causa: o botão ficava desligado sem dizer por quê quando faltava descrição, valor ou conta. Agora o botão responde sempre: o que falta aparece no campo, e descrição em branco vira a pergunta "Salvar sem descrição?". Vale para Lançar e Editar. Junto: o toque que fecha uma pergunta não passa mais para a tela de baixo.
Também a pedido dele: depois de lançar, a janela abre limpa na próxima vez. Quem cancela ou fecha sem lançar continua encontrando o que tinha digitado.
Também saiu o campo "Etiqueta" da janela de lançar, com o ok dele: o que se escrevia ali nunca era salvo.
