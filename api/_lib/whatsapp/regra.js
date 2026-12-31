// api/_lib/whatsapp/regra.js — CommonJS, não roteável.
// Leitor de "45 mercado" SEM IA: função pura, sem banco e sem rede.
//
// Princípio: é dinheiro. Na dúvida o leitor PERGUNTA ou RECUSA, nunca escolhe calado.
// Devolve sempre um destes formatos:
//   { tipo: 'lancamento', kind, valor, descricao, categoria, data, destino, destinoTipo, mes }
//       destino null = a pessoa não disse a conta (destinoTipo pode restringir a 'conta' | 'cartao')
//       descricao null = só veio o valor (nunca acontece com cartão)
//   { tipo: 'pergunta', motivo, opcoes? }
//   { tipo: 'recusa', motivo }

const { isoValida, diasEntre, somarDias, mesFaturaFor } = require('./fatura');

const VALOR_MAX = 1000000;   // mesmo teto de wa_confirm
const DIAS_MAX = 365;        // idem
const DIAS_SEM_ANO = 90;     // "12/03" sem ano só é aceito se cair nos últimos 90 dias
const TEXTO_MAX = 160;

// Minúsculas e sem acento, SEMPRE com o mesmo comprimento do original: os índices
// servem para recortar a descrição com os acentos da pessoa. NFC antes, porque o
// iPhone pode mandar "é" como duas unidades.
const nfc = (s) => String(s == null ? '' : s).normalize('NFC');
const norm = (s) => Array.from(s).map((ch) => {
  const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return base.length === ch.length ? base : ch;
}).join('');
const chave = (s) => norm(nfc(s)).replace(/[^a-z0-9]+/g, ' ').trim();

const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Palavra(s) inteira(s). Vírgula e ponto separam: "mercado, pago no débito" não é Mercado Pago.
const miolo = (nome) => nome.split(' ').map(escapar).join('[ &+/()-]+');
const reNome = (nome) => new RegExp(`(?<![a-z0-9])${miolo(nome)}(?![a-z0-9])`);

// Dicionário curto: só palavras de sentido único. O resto vai para 📦 Outros,
// visível no card e a um toque de trocar.
const DICIONARIO = {
  mercado: ['mercado', 'mercadinho', 'supermercado', 'feira', 'hortifruti', 'atacadao', 'acougue'],
  alimentacao: ['almoco', 'janta', 'jantar', 'lanche', 'padaria', 'pao', 'paes', 'restaurante', 'pizza', 'pizzaria', 'ifood', 'cafe', 'hamburguer', 'sorvete', 'marmita', 'acai'],
  combustivel: ['gasolina', 'etanol', 'alcool', 'diesel', 'posto', 'combustivel'],
  carro: ['uber', 'taxi', 'estacionamento', 'pedagio', 'oficina', 'pneu', 'ipva', 'mecanico'],
  celular: ['recarga', 'celular'],
  saude: ['farmacia', 'drogaria', 'remedio', 'remedios', 'medico', 'dentista', 'consulta', 'exame', 'exames'],
  casa: ['aluguel', 'condominio', 'luz', 'agua', 'energia', 'internet', 'gas', 'iptu', 'faxina', 'diarista'],
  educacao: ['escola', 'faculdade', 'curso', 'livro', 'livros', 'mensalidade'],
  pets: ['racao', 'veterinario', 'petshop'],
  lazer: ['cinema', 'show', 'bar', 'teatro', 'cerveja'],
  academia: ['academia'],
  assinaturas: ['netflix', 'spotify', 'assinatura', 'icloud', 'youtube'],
  viagem: ['hotel', 'passagem', 'passagens', 'hospedagem'],
  presentes: ['presente', 'presentes'],
  vestuario: ['roupa', 'roupas', 'sapato', 'tenis', 'camisa', 'calca'],
  beleza: ['cabelo', 'barbeiro', 'barbearia', 'salao', 'manicure'],
};
const DICIONARIO_RECEITA = { freelance: ['freela', 'freelance', 'freelancer', 'bico'] };

// Palavras de banco que não têm outro sentido numa frase de gasto. Citou uma que
// a pessoa não tem no Fides → pergunta, em vez de cair calado na conta padrão.
const BANCOS_CONHECIDOS = ['nubank', 'nubanck', 'itau', 'bradesco', 'santander', 'picpay', 'mercado pago', 'mercadopago', 'banco do brasil', 'bb', 'sicoob', 'sicredi', 'banrisul', 'btg', '99pay', 'c6', 'pagbank', 'pagseguro'];
// Nomes de banco ou conta que também são palavras comuns ("caixa de leite",
// "comprei uma carteira", "camisa do inter"): só valem em posição de conta.
const COMUNS = new Set(['caixa', 'carteira', 'inter', 'will', 'next', 'neon', 'original', 'pan', 'stone', 'xp', 'dinheiro', 'cofre', 'reserva', 'principal', 'casa']);

const GENERICAS = new Set(['conta', 'contas', 'cartao', 'banco', 'brasil', 'corrente', 'poupanca', 'credito', 'debito', 'digital', 'principal', 'minha', 'meu', 'pago', 'paguei', 'black', 'gold', 'platinum', 'visa', 'mastercard', 'elo', 'com', 'dos', 'das', 'pessoal', 'casal']);
// Categoria da pessoa com um destes nomes não é procurada na frase.
const LIGACAO = new Set(['de', 'do', 'da', 'no', 'na', 'em', 'com', 'por', 'pra', 'para', 'dia', 'hoje', 'ontem', 'conta', 'cartao', 'credito', 'debito', 'reais', 'real', 'mes', 'um', 'uma', 'vista']);

const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const POR_EXTENSO = 'dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento|duzentos|trezentos|quatrocentos|quinhentos|seiscentos|setecentos|oitocentos|novecentos|mil';

const RE_CREDITO = /\bcredito\b(?!\s+(?:(?:no|do|de|pro|para o?)\s+)?(?:celular|recarga|tim|vivo|claro))/;
const RE_CARTAO = new RegExp(`\\bcartao\\b(?! de debito)|${RE_CREDITO.source}`);
const RE_CONTA = /\bdebito\b|\bem conta\b|\bconta corrente\b/;

/** Recusas: coisas que o robô não faz. A ordem importa (fatura antes de cartão etc.). */
function recusar(n) {
  if (/^(cancela|cancelar|apaga|apagar|exclui|excluir|remove|remover|muda|mudar|corrige|corrigir|edita|editar|desfaz|desfazer|errei)\b/.test(n)
      || /^troca(?:r)?\s*(?:$|\d|(?:a|o|pra|para|por|conta|categoria|valor|isso)\b)/.test(n)
      || /\bnao (gastei|paguei|comprei|recebi|lanca|lance|foi|era)\b/.test(n)) return 'edicao';
  if (/\bfaturas?\b/.test(n)
      || /\b(?:paguei|quitei|pagar|pagamento|boleto|conta)\s+(?:(?:o|a|do|de|da|meu|conta)\s+)*cartao\b/.test(n)) return 'fatura';
  if (/\b(trans?feri\w*|transfere|guardei|guardar|cofre|cofrinho|saquei|saque|resgatei|resgate|depositei|emprestei|investi|apliquei|poupei)\b/.test(n)) return 'transferencia';
  if (/\b(parcelad[oa]s?|parcelei|parcelas?|parcelar|prestacao|prestacoes)\b|\b(?:[2-9]|\d{2,})\s*x\b|\b(?:[2-9]|\d{2,}|duas|tres|quatro|cinco|seis|dez|doze) vezes\b(?! (?:por|na|ao|no))/.test(n)) return 'parcelado';
  if (/\b(estorno|estornou|estornaram|reembols\w*|devolucao|cashback)\b/.test(n)) return 'estorno';
  if (/(?:us\$|u\$|€)|\b(usd|dolar|dolares|euro|euros)\b/.test(n)) return 'moeda';
  if (/\b(quanto|quantos|quanta|quantas|qual|saldo|extrato|relatorio|orcamento|limite)\b|\?/.test(n)) return 'consulta';
  if (/\b(amanha|(?:semana|mes|ano) que vem|proxim[oa] (?:semana|mes|ano|dia|segunda|terca|quarta|quinta|sexta|sabado|domingo)|vou (?:pagar|comprar|gastar|receber)|tenho que|preciso|falta pagar|vence|agendar|agendado)\b/.test(n)) return 'futuro';
  if (/\bsalario\b/.test(n) && !/\b(paguei|pagar)\b|\bsalario d[ao] (?:diarista|empregad[ao]|funcionari[ao]|baba|faxineira|caseiro|cuidadora)\b/.test(n)) return 'salario';
  return null;
}

/** 'despesa' | 'receita' | null (não dá para saber: pergunta). */
function lerTipo(n) {
  const gasto = /\b(gastei|paguei|comprei|custou|pago|gasto)\b/.test(n);
  if (/^\s*\+/.test(n) || /\bque (?:eu )?(?:recebi|ganhei)\b/.test(n)
      || /\b(?:recebi|chegou) (?:(?:a|o|um|uma|minha|meu) )?(?:encomenda|pedido|pacote|entrega|visita)\b/.test(n)) return null;
  const despesaDita = gasto || /\b(pagar|comprar)\b/.test(n) || Object.values(DICIONARIO).flat().some((p) => reNome(p).test(n));
  // "joão me pagou 50" é entrada; "me passou 45 no mercado" e "me deu fome" não dão certeza.
  if (/\bme (?:pagou|pagaram|mandou|mandaram|devolveu|devolveram|deu|deram|transferiu|depositou|passou)\b/.test(n)) {
    return !despesaDita && /\bme \w+ (?:r\$ ?)?\d/.test(n) ? 'receita' : null;
  }
  const entrou = /\b(recebi|recebido|recebimento|ganhei|entrou|vendi)\b/.test(n);
  if (/\bcaiu\b/.test(n)) return !gasto && /\b(pix|na conta|pagamento|dinheiro|deposito)\b/.test(n) ? 'receita' : null;
  if (gasto && entrou) return null;
  if (entrou) return 'receita';
  if (!gasto && /\b(freela|freelance|freelancer|renda extra|rendimentos?|comissao|bonus)\b/.test(n)) {
    return /^\s*(?:(?:r\$ ?)?[\d.,]+ )?(?:(?:de|um|meu) )?(?:freela|freelance|renda extra|rendimentos?|comissao|bonus)\b/.test(n) && !despesaDita ? 'receita' : null;
  }
  return 'despesa';
}

/** Converte o número escrito. null = formato ambíguo ("1.5", "1,500.00", "12,345"). */
function lerNumero(s) {
  if (/^\d+$/.test(s)) return Number(s);
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) return Number(s.replace(/\./g, '').replace(',', '.'));
  if (/^\d+,\d{1,2}$/.test(s)) return Number(s.replace(',', '.'));
  if (/^\d+\.\d{2}$/.test(s)) return Number(s);
  return null;
}

// Texto em que trechos já entendidos viram espaços, sem mudar os índices.
class Texto {
  constructor(bruto) {
    this.original = nfc(bruto);
    this.n = norm(this.original);
  }
  apagar(ini, fim) {
    const vazio = ' '.repeat(fim - ini);
    this.original = this.original.slice(0, ini) + vazio + this.original.slice(fim);
    this.n = this.n.slice(0, ini) + vazio + this.n.slice(fim);
  }
  tirar(re) {
    const m = re.exec(this.n);
    if (m) this.apagar(m.index, m.index + m[0].length);
    return m;
  }
}

/** Data dita na frase. Sem data = hoje. Devolve { iso } | { pergunta } | { recusa }. */
function lerData(t, hoje) {
  const [anoH, mesH, diaH] = hoje.split('-').map(Number);
  const achadas = [];
  let m;
  // Sem ano: a última vez que esse dia passou. Longe demais pode ser data futura.
  const montar = (dia, mes, ano) => {
    if (ano) return isoValida(ano.length === 2 ? 2000 + Number(ano) : Number(ano), mes, dia);
    let iso = isoValida(anoH, mes, dia);
    if (!iso || iso > hoje) iso = isoValida(anoH - 1, mes, dia);
    return iso && diasEntre(iso, hoje) <= DIAS_SEM_ANO ? iso : null;
  };

  while ((m = t.tirar(/(?:\b(?:no )?dia )?(?<![\d/.,-])(\d{1,2})([/-])(\d{1,2})(?:\2(\d{4}|\d{2}))?(?![\d/]|[.,-]\d)/))) {
    const iso = montar(Number(m[1]), Number(m[3]), m[4]);
    if (!iso) return { pergunta: 'data' };
    achadas.push(iso);
  }
  while ((m = t.tirar(new RegExp(`(?:\\b(?:no )?dia )?(?<![\\d.,/])(\\d{1,2})[ºo]? de (${MESES.join('|')})\\b(?: de (\\d{4})\\b)?`)))) {
    const iso = montar(Number(m[1]), MESES.indexOf(m[2]) + 1, m[3]);
    if (!iso) return { pergunta: 'data' };
    achadas.push(iso);
  }
  while ((m = t.tirar(/\b(?:no |do )?dia (\d{1,2})(?![\d/.,]\d|\d)/))) {
    const dia = Number(m[1]);
    const iso = dia <= diaH
      ? isoValida(anoH, mesH, dia)
      : (mesH === 1 ? isoValida(anoH - 1, 12, dia) : isoValida(anoH, mesH - 1, dia));
    // "dia 31" dito no dia 30 costuma ser amanhã, não o mês passado.
    if (!iso || (dia > diaH && dia - diaH <= 3)) return { pergunta: 'data' };
    achadas.push(iso);
  }
  while ((m = t.tirar(/\b(trasanteontem|anteontem|anteonten|antes de ontem|ontem|onten|hoje|hj)\b/))) {
    achadas.push(somarDias(hoje, { hoje: 0, hj: 0, ontem: -1, onten: -1, trasanteontem: -3 }[m[1]] ?? -2));
  }
  // Datas ditas de um jeito que o leitor não calcula: pergunta, nunca vira "hoje" calado.
  if (/\b(terca|quarta|quinta|sexta|sabado|domingo)\b|\bsegunda\b(?! (?:via|mao|vez|parte))|\b(semana|mes|ano) passad[ao]\b|\batras\b|\b(?:faz|ha) (?:\w+ ){1,3}(?:dias?|semanas?|mes|meses)\b|\bdia (?:primeiro|um|dois|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|quinze|vinte|trinta)\b/.test(t.n)
      || new RegExp(`\\b(?:primeiro|um|dois|tres|quatro|cinco|seis|sete|oito|nove|${POR_EXTENSO}) de (?:${MESES.join('|')})\\b`).test(t.n)) return { pergunta: 'data' };

  const unicas = [...new Set(achadas)];
  if (unicas.length > 1) return { pergunta: 'data' };
  const iso = unicas[0] || hoje;
  if (iso > hoje) return { recusa: 'futuro' };
  if (diasEntre(iso, hoje) > DIAS_MAX) return { recusa: 'data_antiga' };
  return { iso };
}

/** Conta ou cartão citado. Devolve { destino, destinoTipo } | { pergunta, opcoes? } | { recusa }. */
function lerDestino(t, contas, cartoes, palavrasDeCategoria) {
  // "Mercado Pago" também é "mercadopago"; "99Pay" também é "99 pay"; Banco do Brasil é "bb".
  const formas = (k) => [...new Set([k, k.replace(/ /g, ''), k.replace(/(\d)([a-z])/g, '$1 $2'),
    ...(k.includes('banco do brasil') ? ['bb'] : [])])].filter((f) => f === k || (f.length > 1 && !palavrasDeCategoria.has(f)));
  const todos = [
    ...(contas || []).map((c) => ({ tipo: 'conta', id: c.id, nome: c.name })),
    ...(cartoes || []).map((c) => ({ tipo: 'cartao', id: c.id, nome: c.name, diaFechamento: c.closing_day })),
  ].map((d) => ({ ...d, k: chave(d.nome) })).filter((d) => d.k).map((d) => ({ ...d, formas: formas(d.k) }));

  // "nubank conta" / "conta nubank": aqui "conta" fala do destino; em "conta de luz", não.
  const contaJuntoDe = (f) => new RegExp(`\\bconta (?:d[oae] )?${miolo(f)}(?![a-z0-9])|(?<![a-z0-9])${miolo(f)} conta\\b`).test(t.n);
  const quer = RE_CARTAO.test(t.n) ? 'cartao' : (RE_CONTA.test(t.n) ? 'conta' : null);

  // Nome que também é palavra comum só vale em posição de conta: depois de "no",
  // "conta", "cartão"…, ou solto no fim da frase (ou ao lado do valor).
  const emPosicao = (f) => {
    if (contaJuntoDe(f)) return true;
    if (palavrasDeCategoria.has(f) || GENERICAS.has(f)) {
      return new RegExp(`\\b(?:cartao|credito|debito) (?:d[oae] )?${miolo(f)}(?![a-z0-9])`).test(t.n);
    }
    if (!COMUNS.has(f)) return true;
    return new RegExp(`\\b(?:no|na|pelo|pela|cartao|credito|debito) (?:(?:d[oae]|meu|minha) )?${miolo(f)}(?![a-z0-9])(?! d[eoa] )`).test(t.n)
      || new RegExp(`(?<!\\b(?:d[eoa]|uma?|o|a|minha|meu|nova?|pro|pra|para) )(?<![a-z0-9])${miolo(f)}\\s*(?:[^a-z0-9]*$|(?:r\\$ ?)?\\d|(?:no )?(?:debito|credito|pix)\\b)`).test(t.n);
  };
  const citado = (f) => reNome(f).test(t.n) && emPosicao(f);

  // "mandei 100 pro inter": dinheiro indo para uma conta da própria pessoa não é gasto.
  const semMais = (re) => { const c = new Texto(t.original); c.tirar(re); c.n = c.n.replace(/[\d.,]|r\$/g, ' '); c.original = c.n; return lerDescricao(c) === null; };
  for (const f of new Set(todos.flatMap((d) => [...d.formas, ...d.k.split(' ').filter((p) => p.length > 3)]))) {
    if (GENERICAS.has(f) || palavrasDeCategoria.has(f) || !reNome(f).test(t.n)) continue;
    const para = new RegExp(`\\b(?:pro|pra|para o|para a|para) (?:minha |meu )?(?:conta )?(?:d[oae] )?${miolo(f)}(?![a-z0-9])(?: conta\\b)?`);
    if (para.test(t.n) && (!COMUNS.has(f) || /\b(mandei|passei|enviei|coloquei|botei)\b/.test(t.n) || semMais(para))) return { recusa: 'transferencia' };
    const pagou = new RegExp(`\\b(?:paguei|quitei) (?:o |a )?${miolo(f)}(?![a-z0-9])`);
    if (pagou.test(t.n) && todos.some((d) => d.tipo === 'cartao' && d.k.includes(f)) && semMais(pagou)) return { recusa: 'fatura' };
  }

  // Do nome completo mais longo para o mais curto; depois, por palavra que distingue.
  let trecho = null; let achados = [];
  for (const f of [...new Set(todos.flatMap((d) => d.formas))].sort((a, b) => b.length - a.length)) {
    if (!citado(f)) continue;
    trecho = f; achados = todos.filter((d) => d.formas.includes(f));
    // "nubank" também é parte de "Nubank Ultravioleta": os dois são candidatos.
    achados.push(...todos.filter((d) => !achados.includes(d) && ` ${d.k} `.includes(` ${f} `)));
    break;
  }
  if (!achados.length) {
    const palavras = [...new Set(todos.flatMap((d) => d.k.split(' ')))].sort((a, b) => b.length - a.length);
    for (const p of palavras) {
      if (GENERICAS.has(p) || palavrasDeCategoria.has(p) || /^\d+$/.test(p)) continue;
      if (p.length < 4 && !/^[a-z]\d$/.test(p)) continue;
      if (!citado(p)) continue;
      trecho = p; achados = todos.filter((d) => d.k.split(' ').includes(p));
      break;
    }
  }

  if (trecho) {
    const tipo = quer || (contaJuntoDe(trecho) ? 'conta' : null);
    const tiposOk = tipo ? achados.filter((d) => d.tipo === tipo) : achados;
    t.tirar(reNome(trecho));
    // Citou uma segunda conta diferente na mesma frase.
    const resto = todos.filter((d) => !achados.includes(d) && d.formas.some(citado));
    if (resto.length) return { pergunta: 'conta', opcoes: [...achados, ...resto].map(publico) };
    if (tiposOk.length !== 1) return { pergunta: 'conta', opcoes: (tiposOk.length ? tiposOk : achados).map(publico) };
    if (tipo) limparTipo(t);
    return { destino: tiposOk[0], destinoTipo: tiposOk[0].tipo };
  }

  if (BANCOS_CONHECIDOS.some((b) => reNome(b).test(t.n))
      || /\b(?:conta|cartao|credito|debito|pelo|pela) (?:d[oae] )?(?:inter|caixa|will|next|neon|original|pan|stone|xp)\b|\bno (?:will|next|neon|xp)\b/.test(t.n)) {
    return { pergunta: 'conta_desconhecida', opcoes: todos.map(publico) };
  }
  if (quer) {
    const doTipo = todos.filter((d) => d.tipo === quer);
    if (!doTipo.length) return { pergunta: 'conta_desconhecida', opcoes: todos.map(publico) };
    // "no cartão da maria": citou um nome que o Fides não conhece.
    const m = /\bcartao(?: de credito)? (?:(?:d[oae]|meu|minha) )?([a-z]\w*)/.exec(t.n);
    if (quer === 'cartao' && m && !LIGACAO.has(m[1]) && !palavrasDeCategoria.has(m[1])) return { pergunta: 'conta', opcoes: doTipo.map(publico) };
    limparTipo(t);
    if (quer === 'cartao' && doTipo.length === 1) return { destino: doTipo[0], destinoTipo: quer };
    return { destino: null, destinoTipo: quer };
  }
  return { destino: null, destinoTipo: null };
}
const publico = ({ tipo, id, nome }) => ({ tipo, id, nome });
function limparTipo(t) {
  while (t.tirar(/\b(?:(?:no|na|em|pelo|pela|com) )?(?:cartao(?: de (?:credito|debito))?|credito|debito|em conta|conta corrente|conta(?! de ))\b/));
}

/** Único valor em dinheiro. Devolve { valor } | { pergunta } | { recusa }. */
function lerValor(t) {
  while (t.tirar(/\bas (?:[01]?\d|2[0-3])(?::[0-5]\d|h(?:[0-5]\d)?)\b|(?<![\d.,])\b(?:[01]?\d|2[0-3])h(?:[0-5]\d)?\b/)); // "às 14:30", "14h"
  t.tirar(/(?<![\d.,])(?:em )?1\s*x\b/); // "1x" é à vista
  if (/\d\s*(?:mil|milhao|milhoes|k)\b|\bcentavos?\b|\d\s*%|^\s*[-−]\s*(?:r\$\s*)?\d|r\$\s*[-−]/.test(t.n)) return { pergunta: 'valor' };
  if (/\d/.test(t.n) && new RegExp(`\\b(?:${POR_EXTENSO})\\b|\\b(?:reais|real) e (?:meio|pouco)\\b`).test(t.n)) return { pergunta: 'valor' };

  // Todo número da frase tem de ser explicado: ou é o valor, ou é claramente outra
  // coisa (medida, modelo). Nunca um pedaço: "1.500reais" é 1.500, jamais 1.
  const achados = [];
  for (const m of t.n.matchAll(/(r\$\s*)?(\d+(?:[.,]\d+)*)(\s*(?:reais|real|rs|contos?|pilas?)\b)?/g)) {
    const antes = t.n.slice(0, m.index); const depois = t.n.slice(m.index + m[0].length);
    const solto = !m[1] && !m[3];
    if (solto && /^\s*(?:ml|kg|g|gb|mg|cm|km|un|pol)\b|^(?:l|m|w)\b/.test(depois)) continue;   // "2 kg", "2l"
    if (solto && m[2].length <= 2 && /\b(?:iphone|galaxy|redmi|xbox|windows)\s*$/.test(antes)) continue;
    if (solto && m[2].length <= 2 && /(?<![a-z0-9])[a-z]{1,2}$/.test(antes)) continue;            // "s23", "mp3"
    if (/[a-z0-9.,:/]$/.test(antes) || /^(?:[a-z:/%]|[.,]+\d)/.test(depois)) return { pergunta: 'valor' };
    achados.push(m);
  }
  if (!achados.length) return { pergunta: 'sem_valor' };
  if (achados.length > 1) return { pergunta: 'varios_valores' };
  const m = achados[0];
  const valor = lerNumero(m[2]);
  if (valor === null || !(valor > 0)) return { pergunta: 'valor' };
  if (valor > VALOR_MAX) return { recusa: 'valor_alto' };
  t.apagar(m.index, m.index + m[0].length);
  return { valor };
}

function acharCategoria(n, categorias, receita) {
  const lista = Object.entries(categorias || {}).map(([id, c]) => ({ id, k: chave(c.label), custom: !!c.custom, grupo: c.group }))
    .filter((c) => c.k.length > 1 && !LIGACAO.has(c.k) && (c.grupo === 'receita') === receita);
  // Categoria criada pela pessoa ganha da padrão; nome mais longo ganha do mais curto.
  lista.sort((a, b) => (b.custom - a.custom) || (b.k.length - a.k.length));
  const exata = lista.find((c) => reNome(c.k).test(n));
  if (exata) return exata.id;
  for (const [id, palavras] of Object.entries(receita ? DICIONARIO_RECEITA : DICIONARIO)) {
    if (categorias && categorias[id] && palavras.some((p) => reNome(p).test(n))) return id;
  }
  return 'outros';
}

const RE_PONTA = /^(?:gastei|paguei|comprei|recebi|ganhei|entrou|caiu|vendi|lanca|lancar|lance|foi|foram|reais|r\$|no|na|nos|nas|de|do|da|dos|das|em|com|por|pelo|pela|para|pra|um|uma|e|a|o)(?![\p{L}\p{N}])\s*|^[^\p{L}\p{N}]+/u;
const RE_FIM = /\s*(?<![a-z0-9])(?:reais|r\$|no|na|nos|nas|de|do|da|dos|das|em|com|por|pelo|pela|para|pra|e|a|o)$|[^\p{L}\p{N})!]+$/u;

function lerDescricao(t) {
  let o = t.original.replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').trim();
  for (let antes = null; antes !== o;) {
    antes = o;
    let m = RE_PONTA.exec(norm(o));
    if (m) o = o.slice(m[0].length);
    m = RE_FIM.exec(norm(o));
    if (m) o = o.slice(0, m.index);
  }
  if (!o) return null;
  return (o[0].toUpperCase() + o.slice(1)).slice(0, 120);
}

/**
 * @param {object} p
 * @param {string} p.texto        mensagem da pessoa
 * @param {string} p.hoje         YYYY-MM-DD no fuso da pessoa, pela hora da mensagem
 * @param {{id,name}[]} p.contas
 * @param {{id,name,closing_day}[]} p.cartoes
 * @param {object} p.categorias   { chave: { label, group, custom } }
 */
function lerMensagem({ texto, hoje, contas, cartoes, categorias }) {
  const bruto = nfc(texto).trim();
  if (!bruto) return { tipo: 'pergunta', motivo: 'sem_valor' };
  if (bruto.length > TEXTO_MAX) return { tipo: 'pergunta', motivo: 'nao_entendi' };
  const t = new Texto(bruto.replace(/\s+/g, ' ').replace(/[’`´]/g, "'"));
  t.tirar(/^(?:(?:oi+|ola|opa|bom dia|boa tarde|boa noite)[\s,.!]*)+(?=.*\d)/);

  const recusa = recusar(t.n);
  if (recusa) return { tipo: 'recusa', motivo: recusa };

  const kind = lerTipo(t.n);
  if (!kind && /\d/.test(t.n)) return { tipo: 'pergunta', motivo: 'tipo' };
  const palavras = new Set([
    ...Object.values(DICIONARIO).flat(), ...Object.values(DICIONARIO_RECEITA).flat(),
    ...Object.values(categorias || {}).map((c) => chave(c.label)),
  ]);

  // A data sai primeiro ("no crédito ontem"); o destino, antes dos valores:
  // "Conta 2" e "99Pay" não são dinheiro.
  const data = lerData(t, hoje);
  if (data.recusa) return { tipo: 'recusa', motivo: data.recusa };
  if (data.pergunta) return { tipo: 'pergunta', motivo: data.pergunta };

  const dest = lerDestino(t, contas, cartoes, palavras);
  if (dest.recusa) return { tipo: 'recusa', motivo: dest.recusa };
  if (dest.pergunta) return { tipo: 'pergunta', motivo: dest.pergunta, opcoes: dest.opcoes };
  if (kind === 'receita' && dest.destinoTipo === 'cartao') return { tipo: 'recusa', motivo: 'receita_cartao' };

  const v = lerValor(t);
  if (v.recusa) return { tipo: 'recusa', motivo: v.recusa };
  if (v.pergunta) return { tipo: 'pergunta', motivo: v.pergunta };

  const { destino } = dest;
  const descricao = lerDescricao(t);
  // "800 cartão nubank": compra ou pagamento da fatura? Contar errado dobra o gasto.
  if (!descricao && dest.destinoTipo === 'cartao') return { tipo: 'pergunta', motivo: 'compra_ou_fatura' };
  return {
    tipo: 'lancamento',
    kind,
    valor: v.valor,
    descricao,
    categoria: acharCategoria(t.n, categorias, kind === 'receita'),
    data: data.iso,
    destino: destino ? publico(destino) : null,
    destinoTipo: dest.destinoTipo,
    mes: destino ? mesDoLancamento(data.iso, destino.tipo, destino.diaFechamento) : null,
  };
}

/** Conta: mês da data. Cartão: mês da fatura. Serve também quando a conta vem depois. */
function mesDoLancamento(iso, tipoDestino, diaFechamento) {
  return tipoDestino === 'cartao' ? mesFaturaFor(iso, diaFechamento) : iso.slice(0, 7);
}

module.exports = { lerMensagem, mesDoLancamento, lerNumero };
