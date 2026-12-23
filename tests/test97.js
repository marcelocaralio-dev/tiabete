/* biblioteca nativa: IDs, cadastros sobrepostos, procedência TACO, porções, busca, inicialização e preservação */
const fs = require('fs'), vm = require('vm'), path = require('path');
const rd = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let n = 0; const ok = (c, m) => { n++; if (!c) { console.error('FALHOU: ' + m); process.exit(1); } };
const bl = rd('src/bolus.js'), bf = rd('src/bolusfoods.js');
const cut = (t, a, b) => t.slice(t.indexOf(a), t.indexOf(b, t.indexOf(a)));
const fn = require('../src/foodname-core.js'), fai = require('../src/foodai-core.js');
const cx = vm.createContext({ isFinite, Math, Number, String, JSON });
vm.runInContext(cut(bf, 'const BL_MKEY', 'const blL = ') + cut(bl, 'const BL_FOODS', 'const BL_TPL')
  + bl.match(/^const blNumV = .*$/m)[0] + '\n' + bl.match(/^const blZeroSemFibra = .*$/m)[0] + '\n' + cut(bl, 'function blCalc(', '\n}\n') + '\n}\n'
  + 'const S={bl:{foods:[]}};const blFood=id=>S.bl.foods.find(f=>f.id===id);this.api={BL_PRE_ROWS,BL_FOODS,BL_ANTES,blPreParse,blSeed,blAjusta,blCalc,S};', cx);
const { BL_PRE_ROWS, BL_FOODS, BL_ANTES, blPreParse, blSeed, blAjusta, blCalc, S } = cx.api;
const PRE = BL_PRE_ROWS.map(r => blPreParse(r).food), clone = o => JSON.parse(JSON.stringify(o));
const uniq = a => new Set(a).size === a.length;
/* 1, 2 */
ok(uniq(PRE.map(f => f.id)) && uniq(BL_FOODS.map(f => f.id)), 'IDs únicos');
const pub = blSeed({ foods: [] }).foods, ofi = blSeed({ foods: clone(BL_FOODS) }).foods;
ok(pub.length === 63 && ofi.length === 71 && uniq(ofi.map(f => f.id)) && uniq(ofi.map(f => fn.fnKey(f.name))) && uniq(pub.map(f => fn.fnKey(f.name))), 'sem duplicação');
/* 3, 10: mesmo id = mesmos dados nas duas versões */
pub.forEach(p => { const o = ofi.find(f => f.id === p.id); ok(['name', 'basis', 'unit', 'kcal', 'carb', 'prot', 'fat', 'fiber', 'grp', 'ref'].every(k => o[k] === p[k]) && (o.gpu || 0) === (p.gpu || 0), 'igual nas duas versões: ' + p.id); });
/* 4: conferência com a TACO do próprio repositório */
const T = JSON.parse(rd('assets/foodlib/catalog.json')).foods.filter(f => f.ds === 'taco');
const taco = { pao: 53, ovo: 488, pipoca: 61, beter: 97, abob: 70, farofa: 122, amend: 558, 'cast-c': 588 };
Object.entries(taco).forEach(([id, sid]) => { const r = T.find(x => String(x.sid) === String(sid)), row = BL_PRE_ROWS.find(x => x.startsWith(id + '|')).split('|').slice(4, 9).map(Number);
  ok([r.kcal, r.carb, r.prot, r.fat, r.fiber || 0].every((v, i) => Math.abs(v - row[i]) < 0.051), 'TACO: ' + id); });
ofi.forEach(f => ok(['kcal', 'carb', 'prot', 'fat', 'fiber'].every(k => typeof f[k] === 'number' && f[k] >= 0) && f.fiber <= f.carb + 0.01, 'dados válidos: ' + f.id));
/* 5, 6 */
ofi.forEach(f => ok(f.ref > 0 && (f.basis === 'g' ? f.unit === 'g' : f.gpu > 0 && !!f.unit), 'porção e peso por unidade: ' + f.id));
S.bl.foods = ofi;
const u = blCalc({ f: 'pao', q: 1.5 }), g = blCalc({ f: 'pao', q: 75, u: 'g' });
ok(Math.abs(u.carb - 43.95) < 1e-9 && Math.abs(u.carb - g.carb) < 1e-9 && Math.abs(u.net - (43.95 - 1.725)) < 1e-9, 'unidade e gramas, fração');
/* 7, 8 */
const acha = q => ofi.filter(f => fai.faiLocalMatch(f, q)).map(f => f.id);
ok(acha('feijao de corda').includes('feijao') && acha('aipim').includes('mand') && acha('bolacha').includes('cracker') && acha('feijao carioca').includes('fj-car'), 'nomes e sinônimos');
ok(!acha('arroz integral').includes('arroz-b') && !acha('frango grelhado').includes('frango') && !acha('frango frito').includes('frgr') && !acha('farofa').includes('farofa'), 'preparos diferentes não se confundem');
/* 9 */
const G = id => ofi.find(f => f.id === id).grp;
ok(G('cracker') === 'pao' && G('barra') === 'cereal' && G('maria') === 'dce', 'categorias');
/* 11, 12: dados antigos */
const velho = BL_ANTES.map(r => blPreParse(r).food);
velho.push({ ...blPreParse(BL_ANTES[3]).food, id: 'meu', name: 'Farofa de mandioca', usr: true });
const editado = { ...blPreParse(BL_ANTES[3]).food, fat: 9 };
const d = { foods: clone(velho), meals: [{ n: 'x' }] }; blAjusta(d); blAjusta(d);
d.foods.forEach((f, i) => ok(f.id === velho[i].id && ['kcal', 'carb', 'prot', 'fat', 'fiber', 'gpu', 'ref'].every(k => f[k] === velho[i][k]), 'valores preservados: ' + f.id));
ok(d.foods.find(f => f.id === 'farofa').name === 'Farinha de mandioca torrada' && d.foods.find(f => f.id === 'meu').name === 'Farofa de mandioca', 'só o cadastro de fábrica é renomeado');
ok(blAjusta({ foods: [clone(editado)] }).foods[0].name === 'Farofa de mandioca', 'editado pela pessoa não é renomeado');
ok(blSeed({ seed: 1, foods: clone(velho) }).foods.length === velho.length, 'nada é duplicado ao reabrir');
/* 13 */
S.bl.foods = [{ id: 'z', basis: 'g', carb: 0, fiber: 0, kcal: 1, prot: 0, fat: 0 }, { id: 'n', basis: 'g', carb: 0, fiber: null, kcal: 1, prot: 0, fat: 0 }, { id: 'x', basis: 'g', carb: null, fiber: 0, kcal: 1, prot: 0, fat: 0 }];
ok(blCalc({ f: 'z', q: 100 }).fiber === 0 && Number.isNaN(blCalc({ f: 'n', q: 100 }).fiber) && blCalc({ f: 'x', q: 100 }).inv, 'zero e null');
/* nome da IA */
const longo = 'Peito de frango frito (empanado ou à milanesa não; grelhado na chapa)';
ok(fai.faiName(longo) === 'Peito de frango frito' && fai.faiName('Arroz (branco) cozido') === 'Arroz (branco) cozido', 'nome da IA não é cortado no meio');
console.log('test97 ok (' + n + ' verificações)');
/* sincronização: cadastro de fábrica antigo ou atual, sem edição, não vira alimento pessoal */
const sy = rd('src/foodsync.js'), sc = vm.createContext({ fnApplyFood: fn.fnApplyFood, BL_PUBLIC: false, window: {}, FS: {}, flModified: () => false, module: { exports: {} }, isFinite, Math, Number, String, JSON });
vm.runInContext(rd('src/foodsync-core.js') + '\n' + cut(bf, 'const BL_MKEY', 'const blL = ') + cut(bl, 'const BL_FOODS', 'const BL_TPL') + cut(sy, 'function fsFactory()', 'const fsViewOnly') + ';this.a={fsPristine,blPreParse,BL_ANTES,BL_PRE_ROWS,fnApplyFood}', sc);
const A = sc.a;
A.BL_PRE_ROWS.concat(A.BL_ANTES).forEach(r => { const f = clone(A.blPreParse(r).food); A.fnApplyFood(f); ok(A.fsPristine(f), 'fábrica intacta: ' + f.id); });
ok(!A.fsPristine({ ...A.blPreParse(A.BL_ANTES[3]).food, fat: 9 }), 'editado é pessoal');
console.log('test97 sync ok (' + n + ')');
