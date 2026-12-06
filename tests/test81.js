/* Integridade dos dados clínicos no carregamento e na entrada do IndexedDB. */
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const src = fs.readFileSync('src/app.js', 'utf8');
const start = src.indexOf('function runtimeDate(');
const end = src.indexOf('async function removeExamples()', start);
assert(start >= 0 && end > start, 'helpers de integridade e loadAll encontrados');

const data = {
  records: [null, 7, {}, { id: 'missing-glucose', date: '2026-12-06' }, { id: 'bad-glucose', date: '2026-12-06', glucose: NaN }, { id: 'ok', date: '2026-12-06', time: '08:30', glucose: 123 }],
  hba1c: [null, {}, { id: 'hba', date: '2026-12-06', value: 6.5 }],
  schemes: [null, { id: 'scheme', name: 'Plano', start: '2026-01-01' }],
  exams: [null, { id: 'exam', items: [] }],
  events: [null, { id: 'event', date: '2026-12-06', text: 'Consulta' }],
  inslog: [null, { id: 'ins', kind: 'fast', ts: 1000 }]
};
const S = {};
const Store = { all: async name => data[name] };
const ctx = {
  S, Store, GLU_MIN: 10, GLU_MAX: 1000,
  parseDate: value => /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null,
  parseTime: value => /^\d{2}:\d{2}$/.test(value) ? value : null,
  mkTs: () => 1234,
  insSync() {}, heAfterLoad() {}
};
vm.createContext(ctx);
vm.runInContext(src.slice(start, end), ctx);

(async () => {
  await ctx.loadAll();
  assert.deepEqual(S.records.map(r => r.id), ['ok']);
  assert.equal(S.records[0].ts, 1234, 'timestamp ausente é reconstruído em memória');
  assert.equal(S.hba.length, 1);
  assert.equal(S.schemes.length, 1);
  assert.equal(S.exams.length, 1);
  assert.equal(S.events.length, 1);
  assert.equal(S.inslog.length, 1);
  assert.equal(data.records.length, 6, 'a leitura não apaga nem altera o banco original');
  assert.equal(ctx.storeItemValid('records', { id: 'valid', date: '2026-12-06', glucose: 120 }), true);
  assert.equal(ctx.storeItemValid('records', { id: 'invalid', date: '2026-12-06' }), false);
  assert.match(src, /arr\.every\(o => storeItemValid\(store, o\)\)/, 'gravações passam pela validação central');
  console.log('test81 OK (10 verificações de integridade)');
})().catch(error => { console.error(error); process.exitCode = 1; });
