// test66: edição retroativa dos alimentos de refeições registradas (mfSave): só a composição muda; id, data, hora, aplicação e cálculo ficam intactos.
const fs = require('fs'), vm = require('vm'), path = require('path'), ROOT = path.join(__dirname, '..'), rd = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FALHOU:', m); } };
const src = rd('src/bolus.js') + '\n' + rd('src/refcomp.js');
function grab(re) { const m = src.match(re); if (!m) throw new Error('não achei ' + re); let i = m.index, s = src.indexOf('{', src.indexOf(')', i)), d = 0, j = s; for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; } return src.slice(i, j + 1); }
const line = re => { const m = src.match(re); if (!m) throw new Error('não achei ' + re); return m[0]; };
const code = [line(/const blFood = .*\n/), line(/const blUnit = .*\n/), line(/const mcNum = .*\n/), line(/const mcRound = .*\n/), 'const MC_MAXQ = 10000;', line(/const blNumV = .*\n/) || '',
  line(/const blZeroSemFibra = .*\n/), line(/const blFib = .*\n/), line(/const blRecFib = .*\n/), grab(/function blCalc\(it\)/), grab(/function blSum\(id, mm\)/), line(/const mcLogItem = .*\n/), grab(/function mfSave\(\)/)].join('\n');
const errEl = { textContent: '' }, S = { bl: { foods: [
  { id: 'pao', name: 'Pão', basis: 'un', unit: 'un', gpu: 50, carb: 30, fiber: 2, prot: 4, fat: 1, kcal: 150 },
  { id: 'ovo', name: 'Ovo', basis: 'un', unit: 'un', gpu: 50, carb: 0.4, fiber: 0, prot: 6, fat: 5, kcal: 70 },
  { id: 'arroz', name: 'Arroz', basis: 'g', carb: 28, fiber: 1.6, prot: 2.5, fat: 0.2, kcal: 128 },
  { id: 'sem', name: 'Sem dado', basis: 'un', unit: 'un', gpu: 10, carb: null, fiber: null }] } };
const ctx = { S, $: () => errEl, closeSheet() { }, mcD: null, isFinite, Math, Number, String, Array, Object, blNumV: v => { const t = String(v).trim().replace(',', '.'); return t === '' ? NaN : Number(t); }, blMeals: () => S.bl.meals };
vm.createContext(ctx);
try { vm.runInContext(code.replace(/const blNumV = .*\n/, ''), ctx); } catch (e) { console.log('ERRO ao carregar:', e.message); process.exit(1); }
const run = s => vm.runInContext(s, ctx);
S.bl.meals = [{ id: 'm1', ts: 1000, date: '2026-11-01', time: '07:00', meal: 'cafe', net: 56.4, carb: 60.4, fiber: 4, prot: 14, fat: 11, kcal: 370, ui: null, calcTs: 5, ex: 3.76, adj: null, rnd: null, ratio: 15, app: { st: 'sim', u: 4, it: 'X', tm: '07:05' }, its: [{ f: 'pao', n: 'Pão', q: 2, ul: 'un' }, { f: 'ovo', n: 'Ovo', q: 1, ul: 'un' }] }];
const snap = JSON.stringify(S.bl.meals[0]), keep = ['id', 'ts', 'date', 'time', 'meal', 'ui', 'calcTs', 'ex', 'adj', 'rnd', 'ratio', 'app'];
const before = JSON.parse(snap);
// 1) adicionar alimento + alterar quantidade + remover outro
ctx.mcD = { log: 'm1', items: [{ f: 'pao', q: 3, n: 'Pão' }, { f: 'arroz', q: 100, n: 'Arroz' }] };
ok(run('mfSave()') === true, 'salva edição válida');
const m = S.bl.meals[0];
ok(keep.every(k => JSON.stringify(m[k]) === JSON.stringify(before[k])), 'id, data, hora, aplicação e cálculo originais intactos');
ok(Math.abs(m.net - ((3 * 30 - 3 * 2) + (28 - 1.6))) < 1e-9, 'carboidratos líquidos recalculados: ' + m.net);
ok(Math.abs(m.kcal - (450 + 128)) < 1e-9 && Math.abs(m.prot - (12 + 2.5)) < 1e-9, 'calorias e proteínas recalculadas');
ok(m.its.length === 2 && m.its[0].n === 'Pão' && m.its[1].f === 'arroz' && m.its[1].ul === 'g', 'lista de alimentos guardada com nome e unidade');
ok(typeof m.fed === 'number' && m.onet === 56.4, 'marca de correção e carboidratos do cálculo original guardados');
ok(S.bl.meals.length === 1, 'não duplicou a refeição');
// 2) segunda edição não sobrescreve onet
const net1 = m.net; ctx.mcD = { log: 'm1', items: [{ f: 'ovo', q: 2, n: 'Ovo' }] }; run('mfSave()');
ok(S.bl.meals[0].onet === 56.4 && S.bl.meals[0].net !== net1, 'onet preservado em novas edições');
// 3) validações
const bad = (items, re, msg) => { ctx.mcD = { log: 'm1', items }; errEl.textContent = ''; const snapB = JSON.stringify(S.bl.meals[0]); ok(run('mfSave()') === false && re.test(errEl.textContent) && JSON.stringify(S.bl.meals[0]) === snapB, msg + ' (' + errEl.textContent + ')'); };
bad([], /pelo menos um/, 'bloqueia lista vazia');
bad([{ f: 'pao', q: 0 }], /quantidade/, 'bloqueia quantidade zero');
bad([{ f: 'inexistente', q: 1, n: 'Fantasma' }], /removido do cadastro/, 'bloqueia alimento removido do cadastro');
bad([{ f: 'sem', q: 1 }], /sem carboidrato/, 'bloqueia alimento sem dado nutricional');
bad([{ f: 'pao', q: 20000 }], /muito alta/, 'bloqueia quantidade absurda');
// 4) registro antigo sem lista de alimentos e sem cálculo: edita sem criar onet
S.bl.meals.push({ id: 'old', ts: 1, date: '2026-10-01', time: '12:00', meal: 'almoco', net: 40, carb: 42, fiber: 2, prot: 0, fat: 0, kcal: 0, ui: 5 });
ctx.mcD = { log: 'old', items: [{ f: 'arroz', q: 150, n: 'Arroz' }] }; ok(run('mfSave()') === true, 'registro antigo sem lista é editável');
const o = S.bl.meals[1]; ok(o.ui === 5 && o.onet === undefined && o.its.length === 1 && o.id === 'old', 'registro antigo: ui preservado, sem onet, lista criada');
// 5) o reconhecimento de composição das análises aceita o registro corrigido (total bate)
const rf = require('../src/refeicoes-core.js');
if (typeof rf.rfFoodsOf === 'function') { const r = rf.rfFoodsOf(S.bl.meals[1], S.bl, rf.rfCalcDefault(S.bl.foods)); ok(r && r.src === 'registro' && Math.abs(r.rows.reduce((s, x) => s + x.net, 0) - S.bl.meals[1].net) < 1e-9, 'análises usam a composição corrigida do registro'); } else console.log('(rfFoodsOf não exportada: etapa ignorada)');
// 6) persistência: blCleanMeals preserva fed/onet/its
ok(/fed: m\.fed/.test(src) && /onet: m\.onet/.test(src), 'blCleanMeals mantém fed e onet (backup/exportação)');
console.log(fail ? fail + ' falha(s) de ' + n : 'test66 ok (' + n + ' verificações)'); process.exit(fail ? 1 : 0);
