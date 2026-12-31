// api/_lib/whatsapp/fatura.js — CommonJS, não roteável.
// Datas do robô do WhatsApp: "hoje" no fuso da pessoa e mês da fatura do cartão.
//
// mesFaturaFor é CÓPIA da regra de assets/fides-data.jsx (o servidor não carrega
// os .jsx do navegador). tests/whatsapp-fatura.test.js compara as duas em todos os
// dias de 2 anos × fechamento 1..31: mudou lá, o teste quebra aqui.

const FUSO_PADRAO = 'America/Sao_Paulo';

const pad2 = (n) => String(n).padStart(2, '0');

/** Data civil (YYYY-MM-DD) de um instante no fuso dado; fuso inválido usa São Paulo. */
function dataNoFuso(instante, fuso) {
  const formatar = (tz) => {
    const partes = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(instante);
    const p = (tipo) => partes.find((x) => x.type === tipo).value;
    return `${p('year')}-${p('month')}-${p('day')}`;
  };
  try {
    return formatar(fuso || FUSO_PADRAO);
  } catch (_) {
    return formatar(FUSO_PADRAO);
  }
}

/** Valida a data no calendário e devolve YYYY-MM-DD, ou null (ex.: 31/02). */
function isoValida(ano, mes, dia) {
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return null;
  return `${ano}-${pad2(mes)}-${pad2(dia)}`;
}

const emDias = (iso) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86400000);

/** Dias de `de` até `ate` (positivo quando `ate` é depois). */
const diasEntre = (de, ate) => emDias(ate) - emDias(de);

const somarDias = (iso, n) => new Date((emDias(iso) + n) * 86400000).toISOString().slice(0, 10);

/**
 * Mês (YYYY-MM) da fatura em que a compra entra. O dia exato do fechamento já
 * pertence à fatura seguinte; cartão sem fechamento usa 5, como no app.
 */
function mesFaturaFor(iso, diaFechamento) {
  const [ano, mes, dia] = iso.split('-').map(Number);
  const fechamento = Number(diaFechamento) || 5;
  if (dia < fechamento) return `${ano}-${pad2(mes)}`;
  return mes === 12 ? `${ano + 1}-01` : `${ano}-${pad2(mes + 1)}`;
}

module.exports = { FUSO_PADRAO, dataNoFuso, isoValida, diasEntre, somarDias, mesFaturaFor };
