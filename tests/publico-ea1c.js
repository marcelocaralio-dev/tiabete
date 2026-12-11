/* Verificações direcionadas dos critérios da eA1c e dos níveis de hipoglicemia do app público (funções puras de src/publico-neutro.js). */
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const ctx = { esc: s => s, LIM: { vlow: 54, low: 70 }, console }; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../src/publico-neutro.js', 'utf8').replace(/^const /gm, 'var ').replace(/^function (\w+)/gm, 'var $1 = function $1'), ctx);
const day = i => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
const mk = (dias, horas, porDia = 2) => { const r = []; for (let i = 0; i < dias.length; i++) for (let k = 0; k < porDia; k++) r.push({ date: day(dias[i]), time: String(horas[(i + k) % horas.length]).padStart(2, '0') + ':30', glucose: 120 }); return r; };
const seq = (n, passo = 1) => Array.from({ length: n }, (_, i) => i * passo);
const casos = [
  ['30 medições em 20 dias, só dois períodos do dia', mk(seq(20, 3), [8, 14]), false, /3 períodos/],
  ['30 medições em 20 dias, menos de quatro semanas', mk(seq(20, 1), [2, 8, 14, 20]), false, /4 semanas/],
  ['critérios completos', mk(seq(20, 2), [2, 8, 14, 20]), true, null],
  ['dados insuficientes', mk(seq(5, 1), [8]), false, /30 medições/]
];
let ok = 0;
for (const [nome, r, esperado, falta] of casos) {
  const a = ctx.pubEstAvalia(r); assert.strictEqual(a.ok, esperado, nome + ': ok=' + a.ok + ' ' + a.falta.join('|'));
  assert.strictEqual(ctx.pubEstDistrib(r), esperado, nome + ': pubEstDistrib');
  if (falta) assert.ok(a.falta.some(f => falta.test(f)), nome + ': requisito que falta não apontado: ' + a.falta.join('|'));
  console.log('OK:', nome, esperado ? '(mostra eA1c)' : '(sem eA1c; falta: ' + a.falta.join('; ') + ')'); ok++;
}
/* níveis de hipoglicemia */
const rec = (g, marks, ts) => ({ glucose: g, marks: marks || [], ts: ts || 0 });
const nv = ctx.pubHipoNiveisContagem([rec(60), rec(54), rec(53), rec(100, ['hipo3'], 1), rec(45, ['hipo3'], 2)]);
assert.deepStrictEqual([nv.n1, nv.n2], [2, 2]); console.log('OK: níveis 1 e 2'); ok++;
const g = ctx.pubHipoNiveisContagem([rec(100, ['hipo3'], 1000), rec(45, ['hipo3'], 1000 + 3600e3), rec(110, ['hipo3'], 1000 + 20 * 3600e3), rec(50, ['hipo3'], 1000 + 24 * 3600e3 + 1)]);
assert.strictEqual(g.n3, 2, 'nível 3: registros do mesmo evento (até 12 h) contam uma vez; independe do valor'); console.log('OK: nível 3 por evento, independente do valor'); ok++;
console.log('Total:', ok, 'verificações');
