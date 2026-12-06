/* Regressão: a Análise nunca recebe linhas nulas ou glicemias incompletas. */
const assert = require('node:assert/strict');
const A = require('../src/analise-core.js');
const D = require('../src/descobertas-core.js');
const valid = { id: 'ok', date: '2026-12-06', ts: 1796572800000, glucose: 123, time: '08:00' };
const rows = [null, undefined, {}, { ...valid, glucose: null }, { ...valid, glucose: NaN }, { ...valid, ts: null }, { ...valid, date: null }, valid];
assert.deepEqual(A.anValidRecords(rows).map(r => r.id), ['ok']);
assert.deepEqual(A.anReal([null, valid]).map(r => r.id), ['ok']);
assert.deepEqual(A.anBase([null, valid]).map(r => r.id), ['ok']);
assert.equal(D.dsRecSig(null), 0);
assert.equal(D.dsRecSig({ ...valid, marks: null }) >= 0, true);
assert.equal(D.dsRecSig({ ...valid, marks: 'invalid' }) >= 0, true);
const M = A.anWindows(rows, 'all', Date.now());
assert.deepEqual(M.cur.map(r => r.id), ['ok']);
console.log('test82 OK (7 verificações de isolamento de registros inválidos)');
