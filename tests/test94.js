/* camada de apresentação dos nomes: preparo, TACO, valores intactos, busca e cópias da biblioteca */
const fn = require('../src/foodname-core.js'), fl = require('../src/foodlib-core.js'), j = require('../assets/foodlib/catalog.json');
let f = 0; const ok = (c, m) => { if (!c) { f++; console.log('FALHOU:', m); } };
ok(j.foods.length === 10229 && new Set(j.foods.map(x => x.id)).size === 10229, 'todos os registros e ids mantidos');
ok(j.foods.every(x => x.name && x.on), 'nome de exibição e original presentes');
ok(fn.fnTacoName('Frango, peito, sem pele, grelhado') === 'Peito de frango grelhado sem pele', 'TACO reordenado: ' + fn.fnTacoName('Frango, peito, sem pele, grelhado'));
ok(fn.fnPrepOf('Frango assado ou grelhado') === '' && fn.fnPrepOf('Arroz integral cozido') === 'cozido', 'preparo só com evidência única');
const idx = fl.flIndex(fl.flReadCatalog(j).foods), busca = q => fl.flSearch(idx, q, { limit: 8 });
['peito de frango grelhado', 'peito de frango frito', 'frango empanado', 'frango a milanesa', 'frango assado', 'frango cozido', 'arroz integral', 'aipim cozido'].forEach(q => { const r = busca(q); console.log(q, '→', r.slice(0, 4).map(x => x.name).join(' | ')); ok(r.length > 0, 'acha: ' + q); });
ok(busca('peito de frango grelhado')[0].prep === 'grelhado', 'preparo pedido vem primeiro');
ok(/empanad|milanesa/i.test(busca('frango a milanesa')[0].name), 'milanesa encontra empanado');
const r = fl.flReadCatalog(j).foods.find(x => x.id === 'taco:' + j.foods.find(y => y.ds === 'taco').sid), c = fl.flToFood(r, 1), antigo = { ...c, name: 'Nome antigo' }; antigo.ps = fl.flFoodSig(antigo);
ok(fl.flRename([antigo], () => r) === 1 && antigo.name === r.name && antigo.kcal === c.kcal && antigo.id === c.id && !fl.flModified(antigo), 'cópia sem edição recebe o nome novo');
const meu = { ...c, name: 'Meu nome' }; ok(fl.flRename([meu], () => r) === 0 && meu.name === 'Meu nome', 'nome editado pela pessoa fica');
const p = { id: 'x', name: 'Meu bolo da vovó', carb: 10 }; fn.fnApplyFood(p); ok(p.name === 'Meu bolo da vovó' && p.carb === 10, 'personalizado intacto');
const fs = require('fs'), path = require('path'), bytes = p => fs.readFileSync(path.join(__dirname, '..', p));
ok(bytes('assets/foodlib/catalog.json').equals(bytes('deploy/gluxo-worker/public/foodlib/catalog.json')), 'cópia do Worker idêntica ao catálogo de assets');
console.log(f ? f + ' falha(s)' : 'ok'); process.exit(f ? 1 : 0);
