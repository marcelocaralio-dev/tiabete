/* etiquetas de identificação: interpretação a partir da descrição original, três estados, ids e valores */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ft = require('../src/foodtag-core.js'), fl = require('../src/foodlib-core.js'), { build } = require('../scripts/foodtags-build.js');
const raw = fs.readFileSync(path.join(__dirname, '../assets/foodlib/catalog.json'));
const F = fl.flReadCatalog(JSON.parse(raw)).foods, byId = new Map(F.map(r => [r.id, r])), antes = JSON.stringify(F);
let n = 0; const ok = (c, m) => { n++; if (!c) { console.error('FALHOU: ' + m); process.exit(1); } };
const P = id => ft.ftParse(byId.get(id)), C = id => P(id).c;
/* 1–3 */
ok(P('usda-fndds:2705973').a === 'frango' && C('usda-fndds:2705973').corte === 'peito' && C('usda-fndds:2705973').preparo === 'frito' && C('usda-fndds:2705973').cob === 'empanado', 'peito de frango frito empanado');
ok(P('taco:410').a === 'frango' && C('taco:410').preparo === 'grelhado' && C('taco:410').pele === 'sem' && P('taco:3').a === 'arroz' && C('taco:3').tipo === 'branco', 'TACO');
ok(C('usda-sr:171476').cob === 'enfarinhado' && C('usda-sr:171475').cob === 'empanado', '4 empanado x enfarinhado');
ok(C('usda-fndds:2705974').cob === 'retirado' && C('usda-fndds:2705974').pele === 'sem', '5 empanamento removido');
/* 6, 7 */
ok(C('usda-sr:171078').cob === undefined && C('usda-fndds:2705953').preparo === undefined && C('usda-fndds:2705973').osso === undefined, '6 desconhecido fica ausente');
ok(ft.ftParse({ ds: 'usda-sr', desc: 'Chicken, broilers or fryers, breast, cooked' }).c.preparo === undefined && ft.ftParse({ name: 'Peito de frango frito' }).c.cob === undefined && ft.ftParse({ name: 'Frango frito' }).c.pele === undefined, '7 nada inventado');
['Chicken salad', 'Chicken nuggets', 'Cream, sour, cultured', 'Peppers, jalapeno, raw', 'Potato chips, plain'].forEach(d => ok(!ft.ftParse({ ds: 'usda-sr', desc: d }).a, 'outro alimento: ' + d));
['Leite de coco', 'Pão de queijo', 'Arroz doce', 'Bolo de frango'].forEach(x => ok(ft.ftParse({ name: x }).a !== 'leite' && ft.ftParse({ name: x }).a !== 'pao' && ft.ftParse({ name: x }).a !== 'arroz' && ft.ftParse({ name: x }).a !== 'frango', 'não confunde: ' + x));
/* 8 */
ok(ft.ftQuery('macaxeira cozida').a === 'mandioca' && ft.ftQuery('galinha frita').a === 'frango' && ft.ftQuery('frango à milanesa').c.cob === 'milanesa' && ft.ftQuery('frango empanado').c.cob === 'empanado' && ft.ftQuery('bolo de frango') === null, 'sinônimos sem equivalência nutricional');
/* 9, 10, 11, 13 */
const L = F.map(r => ({ r, p: ft.ftParse(r) })).filter(x => x.p.a);
const sel = { corte: 'peito', preparo: 'frito', cob: 'empanado' }, hit = L.filter(x => ft.ftMatch(x.p, 'frango', sel));
ok(hit.length > 2 && hit.every(x => byId.get(x.r.id) === x.r && !/not eaten.*coat|flour$/.test(x.r.desc)), '9 ids originais');
ok(JSON.stringify(F) === antes, '10 valores intactos');
ok(ft.ftParse({ name: 'Sobrecoxa de frango frita' }).c.corte === 'sobrecoxa' && ft.ftParse({ name: 'Leite em pó integral Itambé' }).c.forma === 'po', '11 nativos');
ok(!L.some(x => ft.ftMatch(x.p, 'frango', { corte: 'peito', cob: 'milanesa' })), '13 sem correspondência exata');
ok(ft.ftFacets(L.map(x => x.p), 'frango', sel).every(g => g.opts.every(o => o.n > 0 || o.on)), 'sem etiqueta vazia');
/* situação: seguro, parcial, ambíguo, composto, não identificado */
const st = d => ft.ftParse({ ds: 'usda-sr', desc: d }).st;
ok(st('Chicken, broilers or fryers, breast, meat and skin, cooked, fried, flour') === 'seguro' && st('Chicken, broilers or fryers, breast, cooked') === 'parcial' && st('Chicken or turkey salad') === 'ambiguo' && st('Potato salad, made with creamy dressing') === 'composto' && st('Fireweed, leaves, raw') === 'nao', 'cinco situações');
ok(ft.ftParse({ name: 'Arroz com feijão' }).st === 'composto' && !ft.ftParse({ name: 'Arroz com feijão' }).a && !ft.ftParse({ name: 'Estrogonofe de frango' }).a, 'prato misto não vira um alimento só');
const e = d => ft.ftParse({ ds: 'usda-fndds', desc: d });
ok(e('Candies, sugar coated almonds').c.cob === undefined && e('Chicken breast, coated').c.cob === undefined && e('Chicken breast, fried, coated').c.cob === 'empanado', '"coated" sozinho não é empanado');
ok(e('Fish, cod, baked or broiled').c.preparo === undefined && e('Egg omelet or scrambled egg, made with animal fat or meat drippings').c.comp !== 'carnes', 'não escolhe entre dois preparos; gordura animal não é carne');
ok(ft.ftParse({ ds: 'usda-sr', desc: 'Chicken, broilers or fryers, meat and skin, cooked, fried, flour' }).c.corte === undefined, '"meat and skin" não é "só a pele"');
ok(ft.ftParse(byId.get('taco:140')).a === 'pao-queijo' && ft.ftQuery('salmão grelhado').c.tipo === 'salmao' && ft.ftQuery('macaxeira').a === 'mandioca' && ft.ftQuery('siri').a === 'caranguejo', 'nomes compostos e regionais em português');
/* três estados e etiqueta de desconhecido */
ok(ft.ftState({ c: {} }, 'cob') === 'desconhecido' && ft.ftState({ c: { cob: 'sem' } }, 'cob') === 'inexistente' && ft.ftState({ c: { cob: 'retirado' } }, 'cob') === 'removido', 'desconhecido, inexistente e removido');
ok(ft.ftFacets(L.map(x => x.p), 'frango', {}).every(g => g.opts.every(o => o.v !== '?' && !/informado/i.test(o.label))), 'sem "Não informado" selecionável');
ok(ft.ftLabel('preparo', 'braseado') === 'Cozido lentamente' && ft.ftLabel('preparo', 'poche', 'ovo') === 'Poché' && ft.ftShow('Coxa braseada, empanado retirado') === 'Coxa cozida lentamente, empanamento removido', 'vocabulário');
ok(!F.some(r => /\b(chicken|breast|fried|coated|raw|half and half|salt pork|NFS)\b/i.test(ft.ftShow(r.name))), 'nenhum nome exibido com termo técnico em inglês');
/* deduplicação: só o próprio registro ou cópia idêntica sem origem */
const r0 = byId.get('taco:410'), k = x => ft.ftShow(x).toLowerCase(), vals = { name: r0.name, basis: 'g', kcal: r0.kcal, carb: r0.carb, prot: r0.prot, fat: r0.fat, fiber: r0.fiber };
ok(fl.flMine([{ ...vals, cid: r0.id }], k)(r0) && fl.flMine([vals], k)(r0) && !fl.flMine([{ ...vals, kcal: r0.kcal + 1 }], k)(r0) && !fl.flMine([{ name: r0.name }], k)(r0) && !fl.flMine([{ ...vals, basis: 'un' }], k)(r0), 'nome igual com valores diferentes não esconde');
/* 12: arquivo preparado confere com o catálogo e com o interpretador; o catálogo não mudou */
const saved = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/foodlib/tags.json')));
ok(JSON.stringify(saved) === JSON.stringify(build()), '12 tags.json atualizado');
ok(saved.catalog === crypto.createHash('sha256').update(raw).digest('hex') && saved.catalog.startsWith('878f71c1'), 'catálogo intacto');
/* Etapa 2.1: nome na biblioteca, cópia pessoal, histórico, IA e indicadores */
const rn = F.find(r => ft.ftShow(r.name) !== r.name), f0 = fl.flToFood(rn, 1), N = ['kcal', 'carb', 'prot', 'fat', 'fiber'];
ok(f0.name === ft.ftShow(rn.name) && f0.cid === rn.id && N.every(k => f0[k] === rn[k]) && F.includes(rn) && rn.name !== f0.name, '21.1 nome salvo igual ao exibido; original, id e valores preservados');
ok(fl.flRename([f0], () => rn) === 0 && f0.name === ft.ftShow(rn.name), '21.2 reconciliar não restaura o nome antigo');
const ed = { ...f0, carb: f0.carb + 7, name: 'Meu nome' };
ok(fl.flRename([ed], () => rn) === 0 && ed.name === 'Meu nome' && fl.flTag(ed, [ed]) === 'Sua versão', '21.3 cópia editada mantém nome e é identificada');
ok(!fl.flMine([ed], k)(rn) && fl.flMine([f0], k)(rn) && fl.flMine([ed, f0], k)(rn), '21.4 cópia editada não esconde o original; equivalente não duplica');
ok(fl.flTag(f0, [ed, f0]) === 'Original' && ed.carb !== f0.carb && f0.carb === rn.carb, '21.5 valores separados');
const item = { f: f0.id, n: rn.name }, cru = JSON.stringify(item);
ok(fl.flLogName(item) === ft.ftShow(rn.name) && JSON.stringify(item) === cru && fl.flLogName({ f: 'f123', n: rn.name }) === rn.name, '21.6 histórico: só a exibição muda; alimento manual intacto');
const fai = fs.readFileSync(path.join(__dirname, '../src/foodai.js'), 'utf8'), faiItemHtml = new Function('esc', fai.slice(fai.indexOf('function faiItemHtml'), fai.indexOf('\n}', fai.indexOf('function faiItemHtml')) + 2) + 'return faiItemHtml;')(x => x);
const us = faiItemHtml({ tipo: 'tabela', ref: 'USDA FoodData Central', item: 'Chicken, fried', code: '999' }), br = faiItemHtml({ tipo: 'tabela', ref: 'TACO', item: 'Frango frito', code: '410' });
ok(/não é um alimento do catálogo/.test(us) && /<details>.*Chicken, fried/.test(us) && !/999/.test(us) && /Item na fonte: Frango frito/.test(br) && !/410/.test(br) && /não é um alimento/.test(faiItemHtml({})), '21.8 resultado externo identificado, origem preservada, sem código');
const { indicators, quality } = require('../scripts/foodtags-build.js'), I = indicators(quality());
ok(I.total === F.length && I.comPrincipal + I.semPrincipal === I.total && Object.values(I.situacao).reduce((a, b) => a + b, 0) === I.total && I.revisaoManual === I.situacao.parcial + I.situacao.ambiguo + I.situacao.nao && !I.contraditorios, '21.10 indicadores consistentes');
[['Chicken, meatless', 'frango'], ['Sausage, meatless', 'linguica'], ['Crab, imitation', 'caranguejo']].forEach(([d, a]) => ok(e(d).a !== a, 'substituto vegetal/imitação: ' + d));
ok(e('Pasta, dry').c.forma !== 'po' && e('Milk, dry, nonfat').c.forma === 'po' && e('Sweet potatoes, raw').a === 'batata-doce', 'seco x em pó; plural');
console.log('test98 ok (' + n + ')', saved.total, saved.identified, JSON.stringify(saved.review));
