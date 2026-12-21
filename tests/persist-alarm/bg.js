/* Gravação em segundo plano (src/gx-bg.js) sobre um IndexedDB mínimo em memória. */
const apply = require('../../src/gx-bg.js');
const data = { inslog: new Map(), meta: new Map([['ins-rem', { id: 'ins-rem', value: { state: {} } }], ['alert-day', { id: 'alert-day', value: { day: '2000-01-01', plan: {}, rem: {} } }]]) };
const req = v => { const r = {}; queueMicrotask(() => { r.result = v; r.onsuccess(); }); return r; };
const idb = { open: () => req({ close() { }, transaction() { const tx = { abort() { }, objectStore: n => ({ get: k => req(structuredClone(data[n].get(k))), getAll: () => req([...data[n].values()]), put: o => data[n].set(o.id, structuredClone(o)) }) }; setTimeout(() => tx.oncomplete(), 20); return tx; } }) };
let fails = 0; const ok = (c, m) => { console.log((c ? 'OK    ' : 'FALHA ') + m); if (!c) fails++; };
const now = Date.now(), ev = [
  { type: 'done', ref: 'ir:r1', base: now, t: now, rec: { occ: 'ir:{day}|r1@08:00', kind: 'fast', name: 'X', insulin: 'X', insId: 'i1', rem: 'r1', sched: '08:00', src: 'lembrete' } },
  { type: 'done', ref: 'plan:m@09:00', key: 'm@09:00', base: now, t: now },
  { type: 'off', ref: 'rem:basal', base: now, t: now }];
(async () => {
  await apply(idb, ev); await apply(idb, ev);
  const log = [...data.inslog.values()];
  ok(log.length === 1 && log[0].status === 'confirmada' && log[0].units === undefined, 'insulina: um registro, sem dose, mesmo repetindo');
  ok(Object.values(data.meta.get('ins-rem').value.state).join() === 'done', 'lembrete de insulina marcado como feito');
  ok(data.meta.get('alert-day').value.plan['m@09:00'] === 1, 'tarefa do tratamento concluída no banco sem abrir o app');
  ok(data.meta.get('gx-done').value.length === 2, 'histórico de conclusões sem duplicar; "desativar" não conta como concluída');
  process.exit(fails ? 1 : 0);
})();
