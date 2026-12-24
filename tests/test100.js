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

/* rodada de correções: fabricante por produto, troca sem perda, nome personalizado */
const fab = it => C.insCadOptions('maker', it).map(o => o.v);
t('fabricante: só o do produto; marca própria sem sugestão e com digitação livre', () => {
  assert.deepStrictEqual(fab(set(novo('basal'), 'brand', 'Lantus')), ['Sanofi']);
  assert.deepStrictEqual(fab(set(novo('basal'), 'brand', 'Insunorm N')), []);
  assert.deepStrictEqual(fab(set(novo('rapida'), 'ingredient', 'Lispro')), ['Eli Lilly', 'Sanofi']);
  const it = set(novo('basal'), 'brand', 'Marca Nova'); assert.deepStrictEqual(fab(it), []); set(it, 'maker', 'Meu Lab'); assert.strictEqual(it.maker, 'Meu Lab');
});
t('troca de medicamento mantém o que é compatível', () => {
  const it = set(novo('basal'), 'brand', 'Lantus', 'pres', 'Refil (carpule)');
  set(it, 'brand', 'Basaglar'); assert.deepStrictEqual([it.pres, it.conc, it.maker], ['Refil (carpule)', 'U-100', 'Eli Lilly']);
  const p = set(novo('basal'), 'brand', 'Marca Nova', 'ingredient', 'Glargina'); assert.strictEqual(p.brand, 'Marca Nova');
  const q = set(novo('basal'), 'brand', 'Toujeo'); set(q, 'brand', 'Outra'); assert.deepStrictEqual([q.maker, q.conc, q.pres], ['', '', '']);
});
t('mista e outra: não sugerem produtos basais ou rápidos', () => {
  for (const role of ['mista', 'outra']) {
    const it = novo(role);
    for (const field of ['ingredient', 'brand', 'maker']) assert.deepStrictEqual(C.insCadOptions(field, it), []);
  }
});
t('mista e outra: troca não sugere nem apaga identificação manual', () => {
  const it = Object.assign(novo('rapida'), { ingredient: 'Insulina personalizada', brand: 'Minha mistura', maker: 'Meu laboratório' });
  C.insCadApply(it, 'role', 'mista');
  assert.deepStrictEqual([it.ingredient, it.brand, it.maker], ['Insulina personalizada', 'Minha mistura', 'Meu laboratório']);
  const catalogada = set(novo('basal'), 'brand', 'Lantus');
  C.insCadApply(catalogada, 'role', 'outra');
  assert.deepStrictEqual([catalogada.ingredient, catalogada.brand, catalogada.pres, catalogada.conc, catalogada.maker], ['', '', '', '', '']);
});
t('nome personalizado não muda nem apaga a identificação', () => {
  const it = set(Object.assign(novo('basal'), { name: 'Minha da noite' }), 'brand', 'Lantus', 'pres', 'SoloStar');
  set(it, 'brand', 'Basaglar'); assert.strictEqual(it.name, 'Minha da noite'); assert.deepStrictEqual([it.brand, it.ingredient, it.maker], ['Basaglar', 'Glargina', 'Eli Lilly']);
});
console.log(n + ' verificações ok (com as correções)');
