#!/usr/bin/env node
// Conta cores e tamanhos de fonte "soltos" nos CSS de assets/ (fora de tokens.css).
// Solto = valor literal numa declaração comum. Não conta definições de variável
// (--x: ...) nem o valor reserva dentro de var(--x, reserva).
// Uso: node scripts/contar-tokens.js [--lista]
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', 'assets');
const lista = process.argv.includes('--lista');
const COR = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)/g;

function semReservas(v) {
  // remove "var(--x, ...)" mantendo só o nome, com parênteses aninhados
  let out = '', i = 0;
  while (i < v.length) {
    if (v.startsWith('var(', i)) {
      let d = 0, j = i;
      for (; j < v.length; j++) { if (v[j] === '(') d++; else if (v[j] === ')') { d--; if (d === 0) break; } }
      out += 'VAR'; i = j + 1;
    } else out += v[i++];
  }
  return out;
}

const cores = new Map(), fontes = new Map();
let totalCores = 0, totalFontes = 0;
for (const f of fs.readdirSync(dir).filter(n => n.endsWith('.css') && n !== 'tokens.css').sort()) {
  const css = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of css.matchAll(/([a-zA-Z-]+)\s*:\s*([^;{}]+)/g)) {
    const prop = m[1], val = m[2].trim();
    if (prop.startsWith('--')) continue;
    if (/^(hover|focus|active|before|after|not|is|where|nth|first|last|root|checked|disabled|has)/.test(prop)) continue;
    const limpo = semReservas(val);
    for (const c of (limpo.match(COR) || []).filter(c => !c.includes("VAR"))) {
      const k = c.toLowerCase().replace(/\s/g, '');
      totalCores++; cores.set(k, (cores.get(k) || []).concat(f));
    }
    if (prop === 'font-size' && !/^VAR(\s*!important)?$/.test(limpo) && limpo !== 'inherit') {
      totalFontes++; fontes.set(limpo, (fontes.get(limpo) || []).concat(f));
    }
  }
}
console.log(`Cores soltas: ${totalCores} usos, ${cores.size} valores diferentes`);
console.log(`Tamanhos de fonte soltos: ${totalFontes} usos, ${fontes.size} valores diferentes`);
if (lista) {
  const ord = m => [...m].sort((a, b) => b[1].length - a[1].length);
  console.log('\nCores:'); for (const [k, v] of ord(cores)) console.log(`  ${v.length}× ${k}  (${[...new Set(v)].join(', ')})`);
  console.log('\nFontes:'); for (const [k, v] of ord(fontes)) console.log(`  ${v.length}× ${k}  (${[...new Set(v)].join(', ')})`);
}
