/* Etapa 4: normalização central de nomes (rápido, sem rede) */
const fn = require('../src/foodname-core.js'), fl = require('../src/foodlib-core.js'), cat = require('../assets/foodlib/catalog.json');
let ok = 0, bad = 0; const t = (c, m) => { if (c) ok++; else { bad++; console.log('FALHOU:', m); } };
const N = (s, o) => fn.fnNormalize(s, o).name;
t(N('peito de frango grelhado') === 'Peito de frango grelhado', 'capitalização');
t(N('CHICKEN BREAST, GRILLED') === 'Peito de frango grelhado', 'tradução');
t(N('banana prata') === 'Banana-prata', 'hífen');
t(N('MACA FUJI') === 'Maçã Fuji', 'acento e variedade');
t(N('leite integral uht') === 'Leite integral UHT', 'sigla');
t(N('Arroz Integral Cozido') === 'Arroz integral cozido', 'title case');
t(N('Espinafre Nova Zelândia cru', { ds: 'taco' }) === 'Espinafre Nova Zelândia cru', 'não destrói nome próprio correto');
t(N('Rice, brown, long-grain, cooked') === 'Arroz integral de grão longo cozido', 'USDA');
t(fn.fnNormalize('Brand X Weird Bar', { ds: 'usda-sr' }).st === 'rev', 'dúvida → revisão, nome original preservado');
['pão   de  queijo ,', 'CHICKEN BREAST, GRILLED', 'Kale, raw'].forEach(s => { const a = N(s), b = N(a); t(a === b, 'idempotente: ' + s); });
t(fn.fnKey('Banana-prata') === fn.fnKey('banana prata'), 'chave de duplicados');
/* catálogo: ids, hash e nutrientes intactos; nome original guardado */
t(cat.n === 10229 && cat.foods.length === 10229, '10.229 alimentos');
t(cat.foods.every(f => f.on && f.nv === fn.FN_VER && typeof f.h === 'string'), 'campos de normalização');
t(new Set(cat.foods.map(f => f.id)).size === 10229, 'ids únicos');
const f1 = cat.foods.find(f => f.id === 'usda-sr:168521'); t(f1.on.startsWith('Cauliflower') && /^Couve-flor/.test(f1.name) && f1.carb != null, 'cópia USDA traduzida com original e valores');
/* busca por nome original e sem duplicar */
const idx = fl.flIndex(fl.flReadCatalog(cat).foods);
const r = fl.flSearch(idx, 'chicken breast', { limit: 10 }); t(r.length > 0 && /frango/i.test(r[0].name), 'busca em inglês devolve nome em português: ' + (r[0] && r[0].name));
const keys = r.map(x => fl.flKey(x.name) + '|' + fl.flNutSig(x)); /* mesmo nome com valores diferentes fica separado */ t(new Set(keys).size === keys.length, 'sem duplicados na busca');
/* biblioteca do usuário: só o nome muda; id, valores, porção e favoritos ficam */
const foods = [
  { id: 'a1', name: 'arroz integral cozido', basis: 'g', unit: 'g', carb: 25.8, fiber: 2.7, fav: true, meals: ['almoco'] },
  { id: 'usda-sr-168521', cid: 'usda-sr:168521', name: 'Cauliflower, frozen, cooked, boiled, drained, with salt', basis: 'g', unit: 'g', carb: 4, fiber: 2, src: { k: 'tabela', ds: 'usda-sr', item: 'Cauliflower, frozen, cooked, boiled, drained, with salt' } },
  { id: 'u2', name: 'Meu bolo da vovó', basis: 'g', unit: 'g', carb: 50, fiber: 1 }
];
const before = JSON.stringify(foods.map(f => [f.id, f.carb, f.fiber, f.basis, f.unit, f.fav, f.meals]));
const n1 = fl.flNormLib(foods), n2 = fl.flNormLib(foods);
t(foods[0].name === 'Arroz integral cozido' && /^Couve-flor/.test(foods[1].name) && foods[2].name === 'Meu bolo da vovó', 'nomes da biblioteca');
t(n1 >= 2 && n2 === 0, 'idempotente na biblioteca (' + n1 + '/' + n2 + ')');
t(before === JSON.stringify(foods.map(f => [f.id, f.carb, f.fiber, f.basis, f.unit, f.fav, f.meals])), 'ids, valores e favoritos intactos');
t(foods[1].src.item.startsWith('Cauliflower'), 'nome original preservado em src.item');
console.log(`test69: ${ok} ok, ${bad} falhas`); if (bad) process.exit(1);
