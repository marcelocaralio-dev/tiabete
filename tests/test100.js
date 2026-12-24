'use strict';
const assert = require('assert');
const C = require('../src/insulin-catalog.js');
let n = 0; const t = (nome, f) => { f(); n++; console.log('ok', nome); };
const novo = role => ({ id: 'a', name: '', role, brand: '', ingredient: '', conc: '', pres: '', maker: '', times: ['22:00'], dose: '10 Ui' });
const set = (it, ...p) => { for (let i = 0; i < p.length; i += 2) C.insCadApply(it, p[i], p[i + 1]); return it; };
t('catálogo: 10+ basais e rápidas, sem duplicata', () => {
  for (const r of ['basal', 'rapida']) assert(C.INSC_CAT.filter(x => x.t === r && x.n !== 'Descontinuada no Brasil').length >= 10);
  assert.strictEqual(new Set(C.INSC_CAT.map(x => x.b)).size, C.INSC_CAT.length);
  C.INSC_CAT.forEach(x => assert(C.INSC_ING[x.t].includes(x.i), x.b));
});
t('basal: encadeamento, fabricante automático e horários/dose preservados', () => {
  const it = set(novo('basal'), 'ingredient', 'Glargina');
  assert(C.insCadOptions('brand', it).every(o => C.insCadProduct(o.v).i === 'Glargina'));
  set(it, 'brand', 'Lantus', 'pres', 'SoloStar');
  assert.deepStrictEqual([it.maker, it.conc, it.pres, it.name, it.dose, it.times[0]], ['Sanofi', 'U-100', 'SoloStar', 'Lantus', '10 Ui', '22:00']);
});
t('rápida: só sugestões rápidas e compatíveis', () => {
  const it = novo('rapida');
  assert(C.insCadOptions('ingredient', it).every(o => !['Glargina', 'NPH'].includes(o.v)));
  set(it, 'brand', 'Humalog');
  assert.strictEqual(it.maker, 'Eli Lilly'); assert(C.insCadOptions('pres', it).some(o => o.v === 'KwikPen')); assert(!C.insCadOptions('pres', it).some(o => o.v === 'SoloStar'));
});
t('trocar princípio ativo ou tipo limpa o incompatível', () => {
  const it = set(novo('basal'), 'brand', 'Toujeo');
  assert.strictEqual(it.conc, 'U-300'); set(it, 'ingredient', 'NPH'); assert.deepStrictEqual([it.brand, it.pres, it.conc, it.maker], ['', '', '', '']);
  set(it, 'role', 'rapida'); assert.strictEqual(it.ingredient, '');
});
t('cadastro manual, editável; nome da pessoa não é trocado', () => {
  const it = set(Object.assign(novo('rapida'), { name: 'Insulina rápida · café' }), 'brand', 'Marca Nova', 'pres', 'Caneta X', 'maker', 'Lab');
  assert.deepStrictEqual([it.brand, it.pres, it.maker, it.name], ['Marca Nova', 'Caneta X', 'Lab', 'Insulina rápida · café']);
});
console.log(n + ' verificações ok');
