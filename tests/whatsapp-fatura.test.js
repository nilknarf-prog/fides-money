// Datas e fatura do robô do WhatsApp. Rodar: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { dataNoFuso, isoValida, diasEntre, somarDias, mesFaturaFor } = require('../api/_lib/whatsapp/fatura');

// A função REAL do app, recortada do arquivo do navegador.
function mesFaturaForDoApp() {
  const src = fs.readFileSync(path.join(__dirname, '../assets/fides-data.jsx'), 'utf8');
  const ymOf = src.match(/const ymOf\s*=.*;/);
  const fn = src.match(/function mesFaturaFor\([\s\S]*?\n}/);
  assert.ok(ymOf && fn, 'mesFaturaFor mudou de lugar em assets/fides-data.jsx');
  return new Function(`${ymOf[0]}\n${fn[0]}\nreturn mesFaturaFor;`)();
}

test('fatura igual à do app: 2 anos × fechamento 1 a 31 e sem fechamento', () => {
  const app = mesFaturaForDoApp();
  let n = 0;
  for (let iso = '2027-01-01'; iso <= '2028-12-31'; iso = somarDias(iso, 1)) {
    const [a, m, d] = iso.split('-');
    for (const f of [null, 0, ...Array.from({ length: 31 }, (_, i) => i + 1)]) {
      assert.equal(mesFaturaFor(iso, f), app(`${d}/${m}`, { diaFechamento: f }, Number(a)), `${iso} fecha ${f}`);
      n++;
    }
  }
  assert.equal(n, 731 * 33);
});

test('fatura: dia do fechamento vai para a próxima e vira o ano', () => {
  assert.equal(mesFaturaFor('2026-12-18', 19), '2026-12');
  assert.equal(mesFaturaFor('2026-12-19', 19), '2027-01');
  assert.equal(mesFaturaFor('2026-12-31', 31), '2027-01');
});

test('hoje é o dia da pessoa, não o do servidor', () => {
  const instante = new Date('2026-12-31T03:30:00Z'); // 23h30 em Manaus, 0h30 em SP
  assert.equal(dataNoFuso(instante, 'America/Manaus'), '2026-12-30');
  assert.equal(dataNoFuso(instante, 'America/Sao_Paulo'), '2026-12-31');
  assert.equal(dataNoFuso(instante, null), '2026-12-31');
  assert.equal(dataNoFuso(instante, 'Fuso/Quebrado'), '2026-12-31');
});

test('calendário', () => {
  assert.equal(isoValida(2027, 2, 29), null);
  assert.equal(isoValida(2028, 2, 29), '2028-02-29');
  assert.equal(diasEntre('2026-12-30', '2027-01-02'), 3);
  assert.equal(somarDias('2027-01-01', -1), '2026-12-31');
});
