// Leitor sem IA do robô do WhatsApp. Nomes e valores fictícios. Rodar: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { lerMensagem, lerNumero } = require('../api/_lib/whatsapp/regra');

const HOJE = '2026-12-30'; // quarta-feira
const CATEGORIAS = {
  salario: { label: 'Salário', group: 'receita' }, freelance: { label: 'Freelance', group: 'receita' },
  mercado: { label: 'Mercado', group: 'essencial' }, alimentacao: { label: 'Alimentação', group: 'essencial' },
  combustivel: { label: 'Combustível', group: 'essencial' }, carro: { label: 'Carro', group: 'essencial' },
  celular: { label: 'Celular', group: 'essencial' }, saude: { label: 'Saúde', group: 'essencial' },
  casa: { label: 'Casa', group: 'essencial' }, casa_deco: { label: 'Casa & Decoração', group: 'essencial' },
  pets: { label: 'Pets', group: 'essencial' }, lazer: { label: 'Lazer', group: 'estilo' },
  vestuario: { label: 'Vestuário', group: 'estilo' }, assinaturas: { label: 'Assinaturas', group: 'estilo' },
  outros: { label: 'Outros', group: 'estilo' },
  c1: { label: 'Transporte', group: 'essencial', custom: true }, c2: { label: 'Açaí', group: 'estilo', custom: true },
};
const CONTAS = [
  { id: 'a-nu', name: 'Nubank' }, { id: 'a-in', name: 'Inter' }, { id: 'a-mp', name: 'Mercado Pago' },
  { id: 'a-99', name: '99Pay' }, { id: 'a-ca', name: 'Casa' },
];
const CARTOES = [
  { id: 'k-nu', name: 'Nubank', closing_day: 19 }, { id: 'k-br', name: 'Bradesco Visa', closing_day: 31 },
];
const ler = (texto, extra) => lerMensagem({ texto, hoje: HOJE, contas: CONTAS, cartoes: CARTOES, categorias: CATEGORIAS, ...extra });

// frase → campos conferidos do lançamento
const LANCA = [
  ['45 mercado', { kind: 'despesa', valor: 45, categoria: 'mercado', descricao: 'Mercado', data: HOJE, destino: null, mes: null }],
  ['mercado 45,90', { valor: 45.9, categoria: 'mercado' }],
  ['mercado 45.90', { valor: 45.9 }],
  ['1.500 aluguel', { valor: 1500, categoria: 'casa', descricao: 'Aluguel' }],
  ['R$ 1.234,56 aluguel', { valor: 1234.56, descricao: 'Aluguel' }],
  ['r$45 mercado', { valor: 45, descricao: 'Mercado' }],
  ['Gastei 45 reais no mercado', { valor: 45, descricao: 'Mercado', categoria: 'mercado' }],
  ['10 reais em gasolina na data de hoje', { valor: 10, categoria: 'combustivel', data: HOJE }],
  ['paguei 80 de luz', { valor: 80, categoria: 'casa', descricao: 'Luz' }],
  ['conta de luz 120', { valor: 120, descricao: 'Conta de luz', destino: null, destinoTipo: null }],
  ['Farmácia 32,5', { valor: 32.5, categoria: 'saude', descricao: 'Farmácia' }],
  ['32 farma\u0301cia', { valor: 32, categoria: 'saude', descricao: 'Farmácia' }],
  ['12 café ☕', { valor: 12, categoria: 'alimentacao', descricao: 'Café' }],
  ['18 açaí', { valor: 18, categoria: 'c2' }],
  ['25 transporte', { valor: 25, categoria: 'c1' }],
  ['60 presente da vó', { valor: 60, categoria: 'outros', descricao: 'Presente da vó' }],
  ['45', { valor: 45, descricao: null, categoria: 'outros' }],
  ['90 casa', { valor: 90, categoria: 'casa', destino: null }],
  // datas
  ['45 uber ontem nubank conta', { valor: 45, data: '2026-12-29', destino: 'a-nu', mes: '2026-12', categoria: 'carro', descricao: 'Uber' }],
  ['almoço 32,50 anteontem', { data: '2026-12-28', descricao: 'Almoço' }],
  ['uber 30 dia 12', { valor: 30, data: '2026-12-12' }],
  ['uber 30 12/12', { valor: 30, data: '2026-12-12' }],
  ['uber 30 em 05/11/2026', { valor: 30, data: '2026-11-05', descricao: 'Uber' }],
  ['uber 30 05-11-26', { valor: 30, data: '2026-11-05' }],
  // conta e cartão
  ['45 mercado inter', { destino: 'a-in', descricao: 'Mercado', mes: '2026-12' }],
  ['120 farmácia cartão nubank', { destino: 'k-nu', mes: '2027-01', descricao: 'Farmácia' }],
  ['120 farmácia no cartão de crédito nubank dia 18', { destino: 'k-nu', mes: '2026-12', data: '2026-12-18' }],
  ['120 farmácia nubank crédito', { destino: 'k-nu' }],
  ['120 farmácia conta nubank', { destino: 'a-nu' }],
  ['120 farmácia nubank débito', { destino: 'a-nu' }],
  ['120 farmácia bradesco', { destino: 'k-br', mes: '2026-12' }],
  ['50 mercado mercado pago', { destino: 'a-mp', valor: 50, descricao: 'Mercado' }],
  ['15 lanche 99pay', { destino: 'a-99', valor: 15, descricao: 'Lanche' }],
  ['90 pintura conta casa', { destino: 'a-ca', descricao: 'Pintura' }],
  ['45 mercado no cartão', { destino: null, destinoTipo: 'cartao', descricao: 'Mercado' }],
  ['45 mercado no débito', { destino: null, destinoTipo: 'conta', descricao: 'Mercado' }],
  // receita
  ['recebi 500 freelance', { kind: 'receita', valor: 500, categoria: 'freelance', descricao: 'Freelance' }],
  ['recebi 300 freela inter', { kind: 'receita', categoria: 'freelance', destino: 'a-in' }],
  ['ganhei 50 da rifa', { kind: 'receita', categoria: 'outros', descricao: 'Rifa' }],
  ['pix recebido 200', { kind: 'receita' }], ['joão me pagou 50', { kind: 'receita' }], ['freela 300', { kind: 'receita', categoria: 'freelance' }],
  ['45 mercado (inter) hj', { destino: 'a-in', descricao: 'Mercado', data: HOJE }],
  ['moto 200', { valor: 200 }], ['uber moto 12', { valor: 12 }], ['carne 2 kg 80', { valor: 80 }], ['capa s23 40', { valor: 40 }],
  ['45 mercado inter débito', { destino: 'a-in' }], ['45 mercado no meu inter', { destino: 'a-in' }], ['45 mercado inter pix', { destino: 'a-in' }],
  ['45 presente pro inter', { destino: null }], ['paguei inter 45 mercado', { destino: 'a-in' }], ['paguei bradesco 45 mercado', { destino: 'k-br', descricao: 'Mercado' }],
  ['troca pneu 200', { valor: 200 }], ['troca oleo 150', { valor: 150 }], ['45 reais e uber', { valor: 45 }], ['uber 45 onten', { data: '2026-12-29' }], ['uber 45 trasanteontem', { data: '2026-12-27' }],
  ['comissão 200', { kind: 'receita' }], ['300 freela', { kind: 'receita' }],
  ['paguei freela 300', { kind: 'despesa' }], ['caiu um pix de 80', { kind: 'receita', valor: 80 }], ['salário da diarista 200', { kind: 'despesa' }],
  // achados do revisor: texto colado, datas, nomes que são palavras comuns
  ['aluguel 1.500reais', { valor: 1500 }], ['mercado 45,90rs', { valor: 45.9 }], ['45reais pão', { valor: 45, descricao: 'Pão' }],
  ['mercado - 45', { valor: 45, descricao: 'Mercado' }], ['mercado-45', { valor: 45 }], ['leite 2l 12', { valor: 12 }], ['uber 45 às 14:30', { valor: 45 }],
  ['capinha iphone 15 40', { valor: 40 }], ['bom dia! 45 mercado', { valor: 45, descricao: 'Mercado' }], ['45 mercado 1x', { valor: 45 }],
  ['pilates duas vezes por semana 45', { valor: 45 }], ['almoço próximo do trabalho 30', { valor: 30 }], ['troca de óleo 120', { valor: 120 }],
  ['45 mercado antes de ontem', { data: '2026-12-28' }], ['45 mercado dia 5 de novembro', { data: '2026-11-05', descricao: 'Mercado' }],
  ['25 de dezembro 90 presente', { data: '2026-12-25', valor: 90 }], ['aluguel de dezembro 1500', { data: HOJE, descricao: 'Aluguel de dezembro' }],
  ['mercado dia 05/12 45', { data: '2026-12-05', descricao: 'Mercado' }], ['segunda via rg 45', { valor: 45 }],
  ['camisa do inter 250', { destino: null, descricao: 'Camisa do inter' }], ['uber inter 45', { destino: 'a-in' }], ['45 uber no inter', { destino: 'a-in', descricao: 'Uber' }],
  ['50 lanche mercadopago', { destino: 'a-mp' }], ['20 lanche 99 pay', { destino: 'a-99', valor: 20 }],
  ['45 mercado, pago no débito', { destino: null, destinoTipo: 'conta' }], ['45 mercado crédito 😂', { destinoTipo: 'cartao' }],
  ['45 uber crédito ontem', { destinoTipo: 'cartao', data: '2026-12-29' }], ['30 crédito celular', { destinoTipo: null, categoria: 'celular' }],
  ['45 mercado crédito nubank', { destino: 'k-nu' }], ['45 mercado débito nubank', { destino: 'a-nu' }], ['45 uber nubank crédito ontem', { destino: 'k-nu' }],
  ['paguei 200 salário da diarista', { kind: 'despesa', valor: 200 }],
];
for (const [frase, esperado] of LANCA) {
  test(`lança: ${frase}`, () => {
    const r = ler(frase);
    assert.equal(r.tipo, 'lancamento', JSON.stringify(r));
    for (const [campo, v] of Object.entries(esperado)) {
      const real = campo === 'destino' ? (r.destino && r.destino.id) : r[campo];
      assert.equal(real, v, `${campo}: ${JSON.stringify(r)}`);
    }
  });
}

const RECUSA = [
  ['paguei a fatura do nubank 800', 'fatura'], ['transferi 100 pro inter', 'transferencia'],
  ['guardei 100 no cofre', 'transferencia'], ['saquei 50', 'transferencia'],
  ['600 tênis em 3x', 'parcelado'], ['600 tênis 3 x', 'parcelado'], ['600 tênis em 3 vezes', 'parcelado'],
  ['parcela 3/10 geladeira 200', 'parcelado'], ['recebi salário 3000', 'salario'], ['salário 3000', 'salario'],
  ['45 mercado amanhã', 'futuro'], ['45 mercado 05/01/2027', 'futuro'], ['45 mercado 10/10/2024', 'data_antiga'],
  ['recebi 50 cartão nubank', 'receita_cartao'], ['estorno 45 mercado', 'estorno'],
  ['paguei o cartão nubank 800', 'fatura'], ['paguei a conta do cartão 800', 'fatura'], ['boleto cartao nubank 800', 'fatura'], ['paguei nubank 800', 'fatura'], ['paguei bradesco 800', 'fatura'],
  ['não gastei 45', 'edicao'], ['cancela 45 mercado', 'edicao'], ['muda pra 45', 'edicao'], ['vou gastar 45', 'futuro'], ['tenho que pagar 45 luz', 'futuro'],
  ['emprestei 100', 'transferencia'], ['investi 500', 'transferencia'], ['tranferi 100', 'transferencia'], ['mandei 100 pro nubank conta', 'transferencia'], ['mandei 100 pro inter', 'transferencia'], ['100 pro inter', 'transferencia'], ['me reembolsaram 50', 'estorno'],
  ['orçamento 500 mercado', 'consulta'], ['US$ 45 livro', 'moeda'],
  ['quanto gastei em 2026', 'consulta'], ['gastei 45?', 'consulta'], ['5000000 mercado', 'valor_alto'],
];
for (const [frase, motivo] of RECUSA) {
  test(`recusa: ${frase}`, () => assert.deepEqual(ler(frase), { tipo: 'recusa', motivo }));
}

const PERGUNTA = [
  ['mercado', 'sem_valor'], ['oi', 'sem_valor'], ['', 'sem_valor'],
  ['45 mercado e 20 uber', 'varios_valores'], ['2 cafés 14', 'varios_valores'], ['45 mercado\n20 uber', 'varios_valores'],
  ['99,90netflix', 'valor'], ['R$ 45,90pao', 'valor'], ['1.500/mes', 'valor'], ['vinte reais uber 99', 'valor'], ['cento e 20 mercado', 'valor'], ['45 reais e cinquenta pão', 'valor'],
  ['capinha iphone 15', 'sem_valor'],
  ['45 mercado sexta passada', 'data'], ['segunda 45 mercado inter', 'data'], ['45 mercado três dias atrás', 'data'], ['faz uma semana 45 mercado', 'data'], ['cinco de dezembro 45 mercado', 'data'], ['dia primeiro 45 mercado', 'data'], ['45 dia 10 de janeiro', 'data'],
  ['presente que recebi 60', 'tipo'], ['recebi a encomenda paguei 60', 'tipo'], ['gastei 45 no mercado e recebi troco', 'tipo'], ['celular caiu conserto 200', 'tipo'], ['+200 freela', 'tipo'],
  ['1..500 aluguel', 'valor'], ['moto 200 capacete 80', 'varios_valores'], ['iphone 4500 capinha 50', 'varios_valores'], ['mercado45 20 uber', 'valor'], ['mercado,45 uber 20', 'valor'], ['.50 bala 3', 'valor'], ['pao 12:50 leite 5', 'valor'],
  ['me passou 45 no mercado', 'tipo'], ['me deu fome lanche 25', 'tipo'], ['ele me mandou pagar 45 luz', 'tipo'], ['material freela 45', 'tipo'], ['curso freelancer 45', 'tipo'],
  ['800 cartao nubank', 'compra_ou_fatura'], ['45 cartão', 'compra_ou_fatura'], ['45 mercado no neon', 'conta_desconhecida'], ['45 mercado inter crédito', 'conta'],
  ['45 mercado crédito inter', 'conta'], ['45 mercado no cartao da maria', 'conta'], ['45 mercado no cartao xp', 'conta_desconhecida'], ['45 mercado conta caixa', 'conta_desconhecida'], ['45 mercado bb', 'conta_desconhecida'],
  ['1.5 mercado', 'valor'], ['1,500.00 aluguel', 'valor'], ['12,345 mercado', 'valor'], ['2 mil aluguel', 'valor'],
  ['45 reais e 50 centavos pão', 'valor'], ['-45 mercado', 'valor'], ['0 mercado', 'valor'], ['7up', 'valor'],
  ['45 mercado 31/02', 'data'], ['45 mercado 31/12', 'data'], ['45 mercado 02/01', 'data'], ['45 mercado dia 31', 'data'],
  ['45 mercado na sexta', 'data'], ['45 mercado sábado', 'data'], ['45 mercado ontem 12/12', 'data'],
  ['45 mercado nubank', 'conta'], ['45 mercado inter nubank', 'conta'], ['45 mercado cartão inter', 'conta'],
  ['45 mercado santander', 'conta_desconhecida'], ['x'.repeat(200) + ' 45', 'nao_entendi'],
];
for (const [frase, motivo] of PERGUNTA) {
  test(`pergunta: ${frase.slice(0, 40) || '(vazio)'}`, () => {
    const r = ler(frase);
    assert.equal(r.tipo, 'pergunta', JSON.stringify(r));
    assert.equal(r.motivo, motivo);
  });
}

test('nome repetido oferece a conta e o cartão', () => {
  assert.deepEqual(ler('45 mercado nubank').opcoes, [
    { tipo: 'conta', id: 'a-nu', nome: 'Nubank' }, { tipo: 'cartao', id: 'k-nu', nome: 'Nubank' }]);
});

test('"cartão" sem nome escolhe sozinho só quando existe um cartão', () => {
  const r = ler('45 mercado no cartão', { cartoes: [CARTOES[0]] });
  assert.equal(r.destino.id, 'k-nu');
  assert.equal(r.mes, '2027-01');
});

test('sem nenhuma conta ou categoria não quebra', () => {
  const r = lerMensagem({ texto: '45 mercado', hoje: HOJE });
  assert.equal(r.valor, 45);
  assert.equal(r.categoria, 'outros');
});

test('janeiro: "dia 28" é de dezembro do ano anterior', () => {
  const r = ler('30 uber dia 28', { hoje: '2027-01-10' });
  assert.equal(r.data, '2026-12-28');
});

test('números', () => {
  for (const [s, v] of [['45', 45], ['1.500', 1500], ['1.500,5', 1500.5], ['45,90', 45.9], ['45.90', 45.9], ['1.234.567,89', 1234567.89], ['1.5', null], ['1,500.00', null], ['12,345', null], ['1.50.0', null]]) {
    assert.equal(lerNumero(s), v, s);
  }
});

test('palavra comum só é conta em posição de conta', () => {
  const contas = [{ id: 'cx', name: 'Caixa' }, { id: 'ct', name: 'Carteira' }, { id: 'bb', name: 'Banco do Brasil' }];
  const d = (f) => { const r = ler(f, { contas, cartoes: [] }); return r.destino ? r.destino.id : r.tipo === 'lancamento' ? null : r.motivo; };
  assert.equal(d('caixa de som 200'), null); assert.equal(d('8 caixa de leite'), null);
  assert.equal(d('comprei uma carteira 80'), null); assert.equal(d('45 camisa do brasil'), null);
  assert.equal(d('45 uber caixa'), 'cx'); assert.equal(d('45 uber na carteira'), 'ct');
  assert.equal(d('45 uber bb'), 'bb'); assert.equal(d('45 uber banco do brasil'), 'bb');
});

test('categoria com nome de uma letra ou de ligação não captura a frase', () => {
  const categorias = { ...CATEGORIAS, x1: { label: 'A', group: 'estilo', custom: true }, x2: { label: 'Dia', group: 'estilo', custom: true }, x3: { label: '⭐', group: 'estilo', custom: true } };
  assert.equal(ler('45 mercado a vista', { categorias }).categoria, 'mercado');
  assert.equal(ler('45 mercado dia 12', { categorias }).categoria, 'mercado');
});

test('nomes de conta estranhos não quebram nem travam', () => {
  const contas = [{ id: '1', name: 'a+b (c)[' }, { id: '2', name: '((((' }, { id: '3', name: null }, { id: '4', name: 'a a a a a a a a a a a a' }];
  const t0 = Date.now();
  ler(`45 ${'a '.repeat(75)}`, { contas }); ler('9'.repeat(150), { contas }); ler('1.1'.repeat(50), { contas });
  assert.ok(Date.now() - t0 < 500);
});

test('nunca devolve lançamento com valor que não está na mensagem', () => {
  for (const [frase] of LANCA) {
    const r = ler(frase);
    const digitos = String(r.valor).replace('.', '');
    assert.ok(frase.replace(/\D/g, '').includes(digitos), frase);
  }
});
