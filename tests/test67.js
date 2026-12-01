// test67: biblioteca nutricional local (etapa 1): leitura TACO/USDA, validação, duplicação, busca, importação no banco, cópia para S.bl.foods e compatibilidade com blCalc.
// Amostras SINTÉTICAS no formato real das bases (valores inventados só para o teste; nada daqui vai para o app).
const fs = require('fs'), vm = require('vm'), path = require('path'), ROOT = path.join(__dirname, '..'), rd = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FALHOU:', m); } };
const F = require(ROOT + '/src/foodlib-core.js');

/* ---------- TACO (CSV com título de categoria, Tr, NA, *, parênteses e vírgula decimal) ---------- */
const csv = 'Número do Alimento;Descrição dos alimentos;Umidade (%);Energia (kcal);Energia (kJ);Proteína (g);Lipídeos (g);Colesterol (mg);Carboidrato (g);Fibra Alimentar (g);Saturados (g)\n'
  + 'Cereais e derivados;;;;;;;;;;\n'
  + '1;"Arroz, integral, cozido";70,1;124;519;2,6;1,0;NA;25,8;2,7;0,3\n'
  + '2;"Pão, francês";28,0;300;1255;8,0;3,1;Tr;58,6;2,3;Tr\n'
  + 'Verduras, hortaliças e derivados;;;;;;;;;;\n'
  + '3;"Batata, inglesa, cozida";80;52;218;1,2;Tr;0;11,9;1,3;0\n'
  + '4;"Alface, crespa, crua";95;11;46;1,3;0,2;0;(1,7);*;0,1\n'
  + '5;"Mandioca, cozida";60;125;523;0,6;0,3;0;30,1;1,6;0,1\n';
const t = F.flParseTaco(csv, { ts: 1000 }), T = id => t.records.find(r => r.id === id);
ok(t.records.length === 5, 'TACO: 5 alimentos, linhas de categoria não viram alimento');
ok(T('taco:1').name === 'Arroz integral cozido' && T('taco:1').desc === 'Arroz, integral, cozido' && T('taco:1').src.item === 'Arroz, integral, cozido', 'TACO: nome limpo e nome original preservado');
ok(T('taco:1').carb === 25.8 && T('taco:1').fiber === 2.7 && T('taco:1').prot === 2.6 && T('taco:1').fat === 1 && T('taco:1').kcal === 124 && T('taco:1').sat === 0.3, 'TACO: valores por 100 g, vírgula decimal, kcal (não kJ)');
ok(T('taco:1').basis === 'g' && T('taco:1').unit === 'g' && T('taco:1').ref === 100, 'TACO: unidade de referência 100 g');
ok(T('taco:1').src.ref === 'TACO' && T('taco:1').src.ver.includes('4ª edição') && T('taco:1').src.code === '1' && T('taco:1').src.k === 'tabela' && T('taco:1').src.cat === 1, 'TACO: fonte, edição e identificador original');
ok(T('taco:1').grp === 'cereal' && T('taco:2').grp === 'pao' && T('taco:3').grp === 'amil' && T('taco:4').grp === 'verd' && T('taco:5').grp === 'amil', 'TACO: grupos do GLUXO (cereal, pão, raízes, legumes)');
ok(T('taco:1').prep === 'cozido' && T('taco:1').kind === 'preparacao' && T('taco:4').prep === 'cru' && T('taco:4').kind === 'alimento', 'TACO: identifica preparação × alimento');
ok(T('taco:2').tr.join() === 'sat' && T('taco:2').sat === 0 && T('taco:3').tr.join() === 'fat' && T('taco:3').fat === 0, 'TACO: "Tr" vira 0 e fica marcado');
ok(T('taco:4').fiber === null && T('taco:4').inc.includes('fiber') && !F.flUsable(T('taco:4')), 'TACO: "*" é ausente (null, nunca 0) e o registro é incompleto');
ok(T('taco:4').carb === 1.7 && T('taco:4').w.includes('valor-estimado-na-fonte') && T('taco:4').src.conf !== 'alta', 'TACO: valor entre parênteses = estimado na fonte, confiabilidade reduzida');
ok(T('taco:1').src.conf === 'alta' && F.flUsable(T('taco:1')), 'TACO: registro completo e coerente = confiabilidade alta');
const tj = F.flParseTaco(JSON.stringify([{ id: 9, description: 'Banana, prata, crua', category: 'Frutas e derivados', energy: { kcal: 98, kj: 410 }, protein: { qty: 1.3, unit: 'g' }, lipid: { qty: 0.1 }, carbohydrate: { qty: 26 }, fiber: { qty: 2 } }]), { ts: 1 });
ok(tj.records.length === 1 && tj.records[0].carb === 26 && tj.records[0].kcal === 98 && tj.records[0].grp === 'fruta', 'TACO: JSON com valores aninhados');

/* ---------- USDA ---------- */
const nut = (num, id, amt, unit) => ({ nutrient: { id, number: String(num), unitName: unit || 'g' }, amount: amt });
const fo = (id, desc, cat, ns, extra) => ({ fdcId: id, description: desc, foodCategory: { description: cat }, foodNutrients: ns, ...(extra || {}) });
const base = [nut(203, 1003, 2.7), nut(204, 1004, 0.3), nut(205, 1005, 28), nut(291, 1079, 0.4), nut(208, 1008, 130, 'kcal'), nut(606, 1258, 0.1)];
const foundation = { FoundationFoods: [
  fo(1001, 'Rice, white, long-grain, cooked', 'Cereal Grains and Pasta', base, { ndbNumber: 20045 }),
  fo(1002, 'Apples, raw, with skin', 'Fruits and Fruit Juices', [nut(203, 1003, 0.3), nut(204, 1004, 0.2), nut(1050 / 1000 * 0 + 205.2, 1050, 14), nut(291, 1079, 2.1), nut(957, 2047, 55, 'kcal')]), /* sem 205: usa carboidrato por soma; energia Atwater */
  fo(1003, 'Kefir, no energy kcal', 'Dairy and Egg Products', [nut(203, 1003, 3), nut(204, 1004, 3), nut(205, 1005, 5), nut(291, 1079, 0), nut(208, 1062, 250, 'kJ')]) /* kJ nunca vira kcal */
] };
const sr = { SRLegacyFoods: [
  fo(2001, 'Rice, white, long-grain, regular, cooked', 'Cereal Grains and Pasta', base, { ndbNumber: '20045' }), /* mesmo registro USDA do Foundation */
  fo(2002, 'Beans, black, mature seeds, cooked, boiled', 'Legumes and Legume Products', [nut(203, 1003, 8.9), nut(204, 1004, 0.5), nut(205, 1005, 23.7), nut(291, 1079, 8.7), nut(208, 1008, 132, 'kcal')], { ndbNumber: 16015 }),
  fo(2003, 'KRAFT, KRAFT FREE Mayonnaise', 'Fats and Oils', base), /* marca */
  fo(2004, 'Chicken nuggets, frozen', 'Fast Foods', base), /* categoria fora do escopo */
  fo(2005, 'Babyfood, cereal, rice, dry', 'Baby Foods', base),
  fo(2006, 'Oil, olive', 'Fats and Oils', [nut(203, 1003, 0), nut(204, 1004, 100), nut(205, 1005, 0), nut(291, 1079, 0), nut(208, 1008, 884, 'kcal')]),
  fo(2007, 'Soup, vegetable, home-made', 'Soups, Sauces, and Gravies', [nut(203, 1003, 1), nut(204, 1004, 1), nut(205, 1005, 150), nut(291, 1079, 1), nut(208, 1008, 40, 'kcal')]) /* carboidrato > 100 g: inválido */
] };
const fndds = { SurveyFoods: [
  { fdcId: 3001, description: 'Rice, white, cooked, no added fat', wweiaFoodCategory: { wweiaFoodCategoryDescription: 'Rice' }, foodNutrients: base },
  { fdcId: 3002, description: 'Cola', wweiaFoodCategory: { wweiaFoodCategoryDescription: 'Soft drinks' }, foodNutrients: base }
] };
const uf = F.flParseUsda(foundation, { ts: 5 }), us = F.flParseUsda(sr, { ts: 5 }), un = F.flParseUsda(fndds, { ts: 5 }), U = (l, id) => l.records.find(r => r.id === id);
ok(uf.ds === 'usda-foundation' && us.ds === 'usda-sr' && un.ds === 'usda-fndds', 'USDA: detecta Foundation, SR Legacy e FNDDS');
ok(U(uf, 'usda-foundation:1001').carb === 28 && U(uf, 'usda-foundation:1001').fiber === 0.4 && U(uf, 'usda-foundation:1001').kcal === 130 && U(uf, 'usda-foundation:1001').sat === 0.1, 'USDA: por 100 g, carboidrato por diferença (total, com fibras)');
ok(U(uf, 'usda-foundation:1001').src.code === '1001' && U(uf, 'usda-foundation:1001').ndb === '20045' && U(uf, 'usda-foundation:1001').src.ref === 'USDA', 'USDA: identificador original (fdcId e ndbNumber) preservado');
ok(U(uf, 'usda-foundation:1002').carb === 14 && U(uf, 'usda-foundation:1002').kcal === 55 && U(uf, 'usda-foundation:1002').w.includes('nutriente-alternativo'), 'USDA: usa carboidrato por soma e energia Atwater quando faltam os principais');
ok(U(uf, 'usda-foundation:1003').kcal === null && U(uf, 'usda-foundation:1003').inc.includes('kcal'), 'USDA: kJ nunca é gravado como kcal (ausente, não zero)');
ok(!U(us, 'usda-sr:2003') && !U(us, 'usda-sr:2004') && !U(us, 'usda-sr:2005') && us.skipped.marca === 1 && us.skipped.categoria === 2, 'USDA: marcas, fast food e alimentos infantis não são importados');
ok(U(us, 'usda-sr:2007').bad.includes('carb>100') && !F.flUsable(U(us, 'usda-sr:2007')) && U(us, 'usda-sr:2007').carb === null, 'USDA: valor impossível é rejeitado (não vira número válido)');
ok(U(us, 'usda-sr:2006').carb === 0 && U(us, 'usda-sr:2006').fiber === 0 && F.flUsable(U(us, 'usda-sr:2006')), 'USDA: zero informado pela fonte continua sendo zero');
ok(un.records.length === 1 && un.skipped.categoria === 1 && un.records[0].src.conf === 'media', 'FNDDS: só categorias de alimentos/preparações; confiabilidade média');
ok(U(us, 'usda-sr:2002').syn && U(us, 'usda-sr:2002').syn[0].includes('feijão'), 'USDA: sinônimos em português para a busca (nome original preservado)');
ok(F.flParseUsda({ BrandedFoods: [] }).rejected, 'USDA: base de industrializados (Branded) é recusada');

/* ---------- duplicações e atualização sem duplicar ---------- */
const all = t.records.concat(uf.records, us.records, un.records, [{ ...T('taco:1') }]);
const dd = F.flDedupe(all);
ok(dd.removed.id === 1 && dd.removed.ndb === 1, 'dedup: mesmo id e mesmo registro USDA entre bases removidos');
ok(dd.records.some(r => r.id === 'usda-foundation:1001') && !dd.records.some(r => r.id === 'usda-sr:2001'), 'dedup: Foundation prevalece sobre SR Legacy');
ok(new Set(dd.records.map(r => r.id)).size === dd.records.length, 'dedup: nenhum id repetido');
const cat = F.flCatalog(dd.records, { ver: 1, builtAt: 9 }), rc = F.flReadCatalog(JSON.parse(JSON.stringify(cat)));
ok(rc.ok && rc.foods.length === dd.records.length && rc.foods.every((r, i) => JSON.stringify(Object.keys(r).sort().map(k => [k, r[k]])) === JSON.stringify(Object.keys(dd.records[i]).sort().map(k => [k, dd.records[i][k]]))), 'arquivo do catálogo: ida e volta idêntica (nulos preservados)');
ok(!F.flReadCatalog({ schema: 99, foods: [] }).ok && !F.flReadCatalog(null).ok, 'arquivo inválido ou de outra versão é recusado');
ok(cat.fontes.taco.cred.includes('TACO') && cat.fontes['usda-foundation'].cred.includes('FoodData Central'), 'atribuição das fontes no catálogo');
const ex = new Map(rc.foods.map(r => [r.id, r])), same = F.flUpsertPlan(ex, rc.foods, 50);
ok(same.add.length === 0 && same.upd.length === 0 && same.same.length === rc.foods.length, 'reimportar a mesma base: nada novo, nada regravado');
const chg = rc.foods.map(r => r.id === 'taco:1' ? { ...r, carb: 26.5, h: 'zzzz' } : r).concat([{ ...T('taco:3'), id: 'taco:77', sid: '77' }]), pl = F.flUpsertPlan(ex, chg, 50);
ok(pl.add.length === 1 && pl.upd.length === 1 && pl.upd[0].rv === 2 && pl.upd[0].ts === 50, 'atualização: novo entra, alterado ganha revisão +1, igual não é tocado');

/* ---------- busca local ---------- */
const idx = F.flIndex(rc.foods);
ok(F.flSearch(idx, 'arroz').map(r => r.id).includes('taco:1') && F.flSearch(idx, 'ARROZ integral')[0].id === 'taco:1', 'busca: sem acento/caixa e todas as palavras');
ok(F.flSearch(idx, 'mandi')[0].id === 'taco:5' && F.flSearch(idx, 'batatas')[0].id === 'taco:3', 'busca: início de palavra e plural');
ok(F.flSearch(idx, 'rice').some(r => r.ds.startsWith('usda')) && F.flSearch(idx, 'feijão preto').some(r => r.id === 'usda-sr:2002'), 'busca: nome original e sinônimo em português (USDA)');
ok(!F.flSearch(idx, 'alface').length && F.flSearch(idx, 'alface', { incomplete: true }).length === 1, 'busca: incompleto (sem fibra) fica fora do bolus por padrão');
ok(!F.flSearch(idx, 'arroz', { skip: r => r.id === 'taco:1' }).some(r => r.id === 'taco:1') && F.flSearch(idx, 'zzzz').length === 0, 'busca: filtro de já existentes e sem resultado');

/* ---------- cópia para S.bl.foods e compatibilidade com o cálculo ---------- */
const src = rd('src/bolus.js');
function grab(re) { const m = src.match(re); if (!m) throw new Error('não achei ' + re); let i = m.index, s = src.indexOf('{', src.indexOf(')', i)), d = 0, j = s; for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; } return src.slice(i, j + 1); }
const line = re => { const m = src.match(re); if (!m) throw new Error('não achei ' + re); return m[0]; };
const S = { bl: { foods: [{ id: 'pao', name: 'Meu pão', basis: 'un', unit: 'un', gpu: 50, carb: 30, fiber: 2, prot: 4, fat: 1, kcal: 150, usr: true, at: 1.7e12 }] } };
const cx = vm.createContext({ S, isFinite, Math, Number, String });
vm.runInContext([line(/const blNumV = .*\n/), line(/const blFood = .*\n/), grab(/function blCalc\(it\)/)].join('\n'), cx);
const arroz = F.flToFood(T('taco:1'), 77); S.bl.foods.push(arroz);
const c = vm.runInContext('blCalc({ f: "taco-1", q: 200 })', cx);
ok(!c.inv && Math.abs(c.carb - 51.6) < 1e-9 && Math.abs(c.fiber - 5.4) < 1e-9 && Math.abs(c.net - 46.2) < 1e-9, 'cópia: blCalc usa carb total − fibras (200 g de arroz = 46,2 g líquidos)');
ok(arroz.id === 'taco-1' && arroz.cid === 'taco:1' && arroz.basis === 'g' && arroz.est === false && arroz.src.cat === 1, 'cópia: mesma estrutura dos alimentos do app, id derivado da fonte');
ok(F.flToFood(T('taco:1'), 99).id === arroz.id, 'cópia repetida gera o mesmo id (nunca duplica)');
const fa = F.flToFood(T('taco:4'), 1); S.bl.foods.push(fa);
ok(vm.runInContext('blCalc({ f: "taco-4", q: 100 })', cx).inv === true, 'cópia de incompleto: o cálculo trata como dado ausente, nunca como zero');
const origFoods = JSON.stringify(S.bl.foods.filter(f => !f.cid));
/* reconciliação: marca, não sobrescreve */
const upd = { ...T('taco:1'), carb: 27, h: 'novo', rv: 2 }, look = id => id === 'taco:1' ? upd : null;
ok(F.flReconcile(S.bl.foods, look) === 1 && arroz.cu && arroz.cu.mod === 0 && arroz.carb === 25.8, 'reconciliação: sinaliza atualização sem alterar valores');
arroz.carb = 24; /* edição pessoal */
ok(F.flModified(arroz) && F.flReconcile(S.bl.foods, look) === 1 && arroz.cu.mod === 1 && arroz.carb === 24, 'reconciliação: edição pessoal é detectada e preservada');
ok(F.flApplyUpdate(arroz, upd) === false && arroz.carb === 24 && F.flApplyUpdate(arroz, upd, true) === true && arroz.carb === 27 && !arroz.cu && !F.flModified(arroz), 'atualização só se aplica com autorização quando há edição pessoal');
ok(JSON.stringify(S.bl.foods.filter(f => !f.cid)) === origFoods, 'alimentos pessoais e antigos nunca são alterados');
/* fila de sincronização */
let q = F.flQueueAdd([], 'upsert', 'f1', 1); q = F.flQueueAdd(q, 'upsert', 'f2', 2); q = F.flQueueAdd(q, 'delete', 'f1', 3);
ok(q.length === 2 && q.find(x => x.id === 'f1').op === 'delete' && F.flQueueClean([{ op: 'x', id: 'a', ts: 1 }, ...q]).length === 2, 'fila: uma entrada por alimento, última operação vence, lixo descartado');

/* ---------- runtime: importação em lotes, persistência após reinício, offline, cópia e limpeza ---------- */
const bigRecs = []; for (let i = 0; i < 1000; i++) bigRecs.push(F.flBuild({ ds: 'taco', sid: String(100 + i), desc: 'Alimento teste ' + i, name: 'Alimento teste ' + i, cat: 'Miscelâneas', grp: 'outros', vals: { carb: 10, fiber: 1, prot: 2, fat: 1, kcal: 55, sat: 0.2 }, tr: [], par: [], ts: 1 }));
const catalog = JSON.stringify(F.flCatalog(dd.records.concat(bigRecs), { ver: 7, builtAt: 1 }));
const db = { foodlib: new Map(), meta: new Map() }, calls = { put: 0 };
function mkRt(fetchImpl, bl) {
  const Store = { persistent: true, metaOk: true,
    all: async s => [...db[s].values()], put: async (s, o) => { db[s].set(o.id, o); }, putMany: async (s, a) => { calls.put++; a.forEach(o => db[s].set(o.id, o)); } };
  const SS = { bl: bl || { foods: [], days: {}, tpl: { sem: {}, fds: {} }, meals: [] } };
  const cx = vm.createContext({ Store, S: SS, fetch: fetchImpl, document: { addEventListener() { }, getElementById: () => null }, setTimeout, requestIdleCallback: undefined, esc: s => String(s), blNm: s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim(), blSave() { }, blFood: id => SS.bl.foods.find(f => f.id === id) || null, module: undefined, console, Map, Set, Promise, Date, Math, JSON, Array, Object, String, Number, isFinite, parseFloat, parseInt, require: p => require(path.join(ROOT, 'src', p.replace('./', ''))) });
  vm.runInContext(rd('src/foodai-core.js').replace(/if \(typeof module[^\n]*\n?$/m, '') + '\n' + rd('src/foodlib-core.js').replace(/if \(typeof module[^\n]*\n?$/m, '') + '\n' + rd('src/foodlib.js').replace(/if \(typeof module[^\n]*\n?$/m, ''), cx);
  return { cx, S: SS, run: s => vm.runInContext(s, cx) };
}
(async () => {
  const online = async () => ({ ok: true, json: async () => JSON.parse(catalog) });
  let R = mkRt(online);
  const r1 = await R.run('flImport()');
  ok(r1.ok && r1.add === dd.records.length + 1000 && db.foodlib.size === r1.add && calls.put >= 3, 'importação: grava tudo em lotes (sem um bloco único)');
  const man = db.meta.get('foodlib-manifest').value; ok(man.done === true && man.ver === 7 && man.n === r1.add && man.fontes.taco.cred, 'importação: versão da base e créditos guardados no manifesto');
  const puts = calls.put, r2 = await R.run('flImport()');
  ok(r2.same === true && calls.put === puts && db.foodlib.size === r1.add, 'reimportar a mesma versão: nada é regravado, nada duplica');
  /* reinício do app + sem internet: o catálogo vem do banco local */
  const off = async () => { throw new Error('offline'); };
  R = mkRt(off); await R.run('flEnsure()');
  ok(R.run('FL.idx.length') === r1.add, 'persistência: índice reconstruído do banco local após reinício');
  const hit = R.run('flFind("arroz integral", 5)'); ok(hit.length === 1 && hit[0].id === 'taco:1', 'offline: busca local pelo catálogo, sem internet');
  const id1 = R.run('flPromote("taco:1", true)'), id2 = R.run('flPromote("taco:1", true)');
  ok(id1 === 'taco-1' && id2 === id1 && R.S.bl.foods.length === 1, 'cópia para a biblioteca: uma vez só, mesmo tocando de novo');
  ok(R.run('flFind("arroz integral", 5)').length === 0, 'busca: o que já está na biblioteca não aparece de novo do catálogo');
  ok(R.run('flPromote("taco:4", true)') === null, 'cópia: registro incompleto (sem fibra) não entra na biblioteca');
  /* nova versão da base: alimento copiado e depois editado não é sobrescrito */
  R.S.bl.foods[0].carb = 20; db.foodlib.set('taco:1', { ...db.foodlib.get('taco:1'), carb: 99, h: 'v2', rv: 2 }); R.run('FL.byId = null; FL.idx = null'); await R.run('flEnsure()');
  ok(R.run('flReconcileLib()') === 1 && R.S.bl.foods[0].carb === 20 && R.S.bl.foods[0].cu.mod === 1, 'nova versão da base: edição pessoal preservada e atualização sinalizada');
  /* limpeza de cópia só por visualização */
  R.run('flPromote("taco:3", true)'); R.run('flPromote("taco:5", false)'); const fav = R.run('flPromote("taco:77", true)'); /* inexistente */
  R.S.bl.days = { '2026-12-01': { cafe: [{ f: 'taco-3', q: 100 }] } };
  const ids0 = R.S.bl.foods.map(f => f.id).sort().join(); ok(ids0 === 'taco-1,taco-3,taco-5', 'limpeza: estado inicial');
  R.run('flPromote("taco:2", true)'); ok(R.run('flPrune()') === 1 && R.S.bl.foods.map(f => f.id).sort().join() === 'taco-1,taco-3,taco-5', 'limpeza: só sai o que foi copiado por visualização e nunca usado (usado em refeição e editado ficam; copiado fora da busca fica)');
  /* sem catálogo instalado: tudo continua como antes */
  const none = async () => ({ ok: false }); R = mkRt(none); const r0 = await R.run('flImport(true)');
  ok(r0.code === 'sem-arquivo' && R.run('flFind("arroz", 5)').length === 0, 'sem arquivo de catálogo: importação não faz nada e a busca devolve vazio');
  ok(R.run('FoodSync.pull(1)') && (await R.run('FoodSync.pull(1)')).code === 'sem-nuvem' && (await R.run('FoodSync.push([])')).code === 'sem-nuvem' && R.run('flSyncInfo()').nuvem === false, 'sincronização: sem nuvem declarada, interface pronta e honesta');
  /* integração estática */
  const bw = rd('scripts/build-web.js'), ord = bw.match(/const order = \[([^\]]*)\]/)[1];
  ok(ord.indexOf('src/foodai-core.js') < ord.indexOf('src/foodlib-core.js') && ord.indexOf('src/foodlib-core.js') < ord.indexOf('src/bolusfoods.js') && ord.indexOf('src/foodlib.js') > ord.indexOf('src/foodai.js'), 'build: núcleo carrega depois do foodai-core e antes da biblioteca; runtime depois da tela de IA');
  ok(/SCHEMA_VERSION = 6/.test(rd('src/logic.js')) && /'inslog', 'foodlib'\]\.forEach/.test(rd('src/app.js')) && /deleteDatabase|\.clear\(/.test(rd('src/foodlib.js')) === false, 'banco: store foodlib só é adicionado (migração aditiva), nada é apagado');
  const fc = require(ROOT + '/src/foodai-core.js');
  ok(fc.faiOrigin({ k: 'tabela', ref: 'TACO', ver: '4ª edição ampliada e revisada', cat: 1 }) === 'Tabela TACO · 4ª edição ampliada e revisada' && fc.faiOrigin({ k: 'tabela', ref: 'TACO' }) === 'Tabela TACO (informada pela IA)', 'origem: catálogo mostra a tabela; dado da IA continua marcado como informado pela IA');
  console.log(fail ? `test67: ${fail} falha(s) de ${n}` : `test67 OK (${n} verificações)`); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('ERRO:', e); process.exit(1); });
