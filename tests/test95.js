/* Auditoria final dos nomes: empanados, preparos, termos pendentes e integridade */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const fl = require('../src/foodlib-core.js'), j = require('../assets/foodlib/catalog.json'), F = j.foods;
let f = 0; const ok = (c, m) => { if (!c) { f++; console.log('FALHA: ' + m); } };
const un = F.map(fl.flUnpack), idx = fl.flIndex(un), busca = q => fl.flSearch(idx, q, { limit: 8 });
const emp = n => /empanad[oa]|à milanesa/i.test(n) && !/empanado retirado/i.test(n);
/* integridade: impressão dos ids e de todos os dados que não são de apresentação (conferida contra o commit e4ee810) */
const dados = F.map(x => [x.id, x.sid, x.ds, x.on, x.desc, x.kcal, x.carb, x.prot, x.fat, x.sat, x.fiber, x.h, x.rv, x.src]);
ok(F.length === 10229 && new Set(F.map(x => x.id)).size === 10229, '10.229 ids únicos');
ok(crypto.createHash('sha256').update(JSON.stringify(dados)).digest('hex') === '959faf9ade68784c20279a1f0a93b2b1fcf719f2c42aadbd65aca45408f5bd8b', 'nutrientes, porções, origem e fonte inalterados');
/* frango com cobertura */
const fr = F.filter(x => /^Chicken.*\b(coated|breaded)\b/.test(x.on));
ok(fr.length > 50 && fr.every(x => /empanad|empanado/i.test(x.name) || /tempur|parmegiana/i.test(x.name)), 'todo frango coated/breaded mantém o empanamento no nome');
ok(fr.filter(x => /coating not eaten/.test(x.on)).every(x => /empanado retirado/.test(x.name) && !(x.car || []).includes('Empanado') && !(x.syn || []).includes('à milanesa')), 'empanado retirado não é classificado como empanado');
ok(F.filter(x => /cooked, fried, batter/.test(x.on)).every(x => /empanad[oa] em massa/.test(x.name)), 'batter = empanado em massa');
ok(F.filter(x => /not breaded/.test(x.on)).every(x => /sem empanamento/.test(x.name)), 'not breaded = sem empanamento');
ok(F.filter(x => emp(x.name)).every(x => /coat|bread|batter|milanes|empan|country fried|nugget|tender|flour/i.test(x.on)), 'nada é chamado de empanado sem evidência no original');
/* busca */
ok(!emp(busca('frango frito')[0].name), 'frango frito: primeiro não é empanado');
ok(busca('frango frito empanado')[0].name === 'Frango frito empanado, com pele', 'frango frito empanado');
ok(emp(busca('frango a milanesa')[0].name), 'à milanesa acha empanado');
ok(busca('frango frito sem empanamento').length > 0 && busca('frango frito sem empanamento').every(r => !emp(r.name)), 'sem empanamento exclui empanados');
['grelhado', 'assado'].forEach(p => ok(busca('frango ' + p).slice(0, 4).every(r => r.prep === p && !emp(r.name)), 'frango ' + p));
ok(['cozido', 'ensopado', 'fervido', 'vapor'].includes(busca('frango cozido')[0].prep), 'frango cozido');
/* termos pendentes */
ok(!F.some(x => /fast.?food|corned/i.test(x.name)), 'sem "fast food" nem "corned beef" nos nomes');
ok(busca('corned beef').length > 0 && busca('corned beef').every(r => /curad/i.test(r.name)), 'corned beef continua pesquisável');
ok(F.filter(x => /^Pasta.*(cream|tomato)/.test(x.on)).every(x => /^Macarrão( integral)? ao molho (branco|de tomate)/.test(x.name)), 'massas: tipo e molho primeiro');
ok(F.filter(x => /ready-to-heat/.test(x.on) && /^Pasta/.test(x.on)).every(x => !/congelad/.test(x.name)), 'ready-to-heat não vira congelado');
ok(!F.some(x => /\b(gord|de|com|sem)$/i.test(x.name) || x.name.length < 2), 'nenhum nome cortado');
ok(F.filter(x => x.nr).length === 11, 'pendências: 11');
ok(fs.readFileSync(path.join(__dirname, '../assets/foodlib/catalog.json')).equals(fs.readFileSync(path.join(__dirname, '../deploy/gluxo-worker/public/foodlib/catalog.json'))), 'catálogos idênticos');
console.log(f ? f + ' falha(s)' : 'ok'); process.exit(f ? 1 : 0);
