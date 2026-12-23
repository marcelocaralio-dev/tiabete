/* Disponibilidade de alimentos com carboidrato 0 e fibra não informada */
const fs = require('fs'), path = require('path'), crypto = require('crypto'), vm = require('vm');
const fl = require('../src/foodlib-core.js'), j = require('../assets/foodlib/catalog.json'), F = j.foods.map(fl.flUnpack);
const src = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
let f = 0, n = 0; const ok = (c, m) => { n++; if (!c) { f++; console.log('FALHA: ' + m); } };
const idx = fl.flIndex(F), busca = q => fl.flSearch(idx, q, { limit: 20 }), by = new Map(F.map(r => [r.id, r]));
const achou = (q, pred) => busca(q).find(r => r.carb === 0 && r.fiber === null && pred(r));
const carne = achou('picanha grelhada', r => r.ds === 'taco'), frango = achou('peito de frango cozido', r => r.ds === 'taco'), peixe = achou('merluza assado', r => r.ds === 'taco');
ok(carne, '1 carne com carb 0 e fibra null aparece'); ok(frango, '2 frango cozido da TACO aparece'); ok(peixe, '3 peixe com carb 0 e fibra null aparece');
const base = { carb: 0, fiber: null };
ok(fl.flUsable(base), 'carb 0 e fibra null utilizável');
ok(!fl.flUsable({ carb: 0.1, fiber: null }) && F.filter(r => r.carb > 0 && r.fiber == null).every(r => !fl.flUsable(r)), '4 carb positivo sem fibra continua fora');
ok(!fl.flUsable({ carb: null, fiber: 0 }) && !fl.flUsable({ carb: null, fiber: null }) && F.filter(r => r.carb == null).every(r => !fl.flUsable(r)), '5 carb null continua fora');
ok(!fl.flUsable({ ...base, bad: ['carb<0'] }) && F.filter(r => (r.bad || []).length).every(r => !fl.flUsable(r)), '6 inconsistentes continuam fora');
ok(F.filter(r => fl.flUsable(r) && r.fiber == null).length === 251, '251 liberados');
/* seleção real: flPromote (src/foodlib.js) e cálculo real: blCalc (src/bolus.js) */
const corta = (txt, ini) => { const a = txt.indexOf(ini); if (a < 0) throw new Error('não achei ' + ini); return txt.slice(a, txt.indexOf('\n}', a) + 2); };
const S = { bl: { foods: [] } }, ctx = { S, FL: { byId: by }, flUsable: fl.flUsable, flToFood: fl.flToFood, blSave() {}, blFood: id => S.bl.foods.find(x => x.id === id) || null, blNumV: v => Number(String(v).replace(',', '.')), Date };
vm.createContext(ctx); vm.runInContext(corta(src('src/foodlib.js'), 'function flPromote(') + '\n' + src('src/bolus.js').match(/^const blZeroSemFibra = .*$/m)[0] + '\n' + corta(src('src/bolus.js'), 'function blCalc('), ctx);
if (frango) {
  const id = ctx.flPromote(frango.id), c = ctx.blFood(id);
  ok(c && c.fiber === null && c.carb === 0 && frango.fiber === null && by.get(frango.id).fiber === null, '7 fibra continua null após busca e seleção');
  const r = ctx.blCalc({ f: id, q: 100 });
  ok(!r.inv && r.net === 0 && Number.isNaN(r.fiber) && r.fnd === true, '8 carboidrato 0 entra no cálculo sem transformar a fibra em zero');
}
/* 9: a razão/dose não mudou desde o commit dd9706b, e o líquido de dados válidos continua totais − fibras */
const b = src('src/bolus.js'), linha = re => (b.match(re) || [''])[0];
const formula = linha(/^const blExact = .*$/m) + linha(/^const blRoundBy = .*$/m) + corta(b, 'function blDoseOf(') + linha(/^function blDoseCalc[\s\S]*?\n}/m);
ok(crypto.createHash('sha256').update(formula).digest('hex') === '3be1b2adb3441ce94af792efde103b04be858d4da882dbb7acd363c7c9cb5f69', '9 fórmula inalterada');
let dif = 0; F.filter(r => fl.flUsable(r) && r.fiber != null).forEach(r => { S.bl.foods = [fl.flToFood(r, 1)]; const c = ctx.blCalc({ f: S.bl.foods[0].id, q: 137 }); if (c.inv || c.net !== Math.max(0, r.carb * 1.37 - r.fiber * 1.37)) dif++; });
ok(dif === 0, '9 mesmos carboidratos líquidos para todos os registros com fibra informada');
ok(busca('arroz integral cozido').length > 0 && busca('peito de frango grelhado')[0].prep === 'grelhado' && /empanad|milanesa/i.test(busca('frango a milanesa')[0].name), '10 demais critérios de busca');
console.log(f ? f + ' falha(s)' : `test96 ok (${n} verificações)`); process.exit(f ? 1 : 0);
