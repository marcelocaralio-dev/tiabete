/* Regressão: episódios sem glicemia antes/depois não podem derrubar o cartão. */
const assert = require('node:assert/strict');
const R = require('../src/refeicoes-core.js');
assert.deepEqual(R.rfEpisodeReadings({ pre: null, post: null }), { pre: null, post: null, label: '— → —' });
assert.deepEqual(R.rfEpisodeReadings({ pre: { glucose: 110 }, post: null }), { pre: 110, post: null, label: '110 → —' });
assert.deepEqual(R.rfEpisodeReadings({ pre: null, post: { glucose: 145 } }), { pre: null, post: 145, label: '— → 145' });
assert.deepEqual(R.rfEpisodeReadings({ pre: { glucose: 110 }, post: { glucose: 145 } }), { pre: 110, post: 145, label: '110 → 145' });
assert.deepEqual(R.rfEpisodeReadings({ pre: { glucose: null }, post: null }), { pre: null, post: null, label: '— → —' });
const built = R.rfBuild([], { meals: [null, { id: 'bad', ts: NaN, net: NaN }, { id: 'ok', date: '2026-12-06', meal: 'almoco', ts: 1796572800000, net: 45, carb: 50 }] }, {});
assert.equal(built.eps.length, 1);
assert.equal(built.eps[0].pre, null);
assert.equal(built.eps[0].post, null);
assert.equal(R.rfDedupeMeals([null, { ts: NaN, net: 1 }, { ts: 1, net: 2 }]).meals.length, 0);
console.log('test83 OK (8 verificações de episódios sem glicemia e dados de refeição inválidos)');
