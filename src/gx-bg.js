/* Grava no banco do GLUXO a conclusão feita na notificação com o app fechado (roda numa WebView invisível, origem https://localhost).
   Só repete o que o app faria: nunca preenche dose. O app reaplica a fila ao abrir (idempotente). */
function gxBgApply(idb, events) {
  const p2 = n => String(n).padStart(2, '0'), iso = t => { const d = new Date(t); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
  const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const open = () => new Promise((ok, no) => { const r = idb.open('glicotrack'); r.onupgradeneeded = () => r.transaction.abort(); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  return open().then(db => new Promise((ok, no) => {
    const tx = db.transaction(['inslog', 'meta'], 'readwrite'), log = tx.objectStore('inslog'), meta = tx.objectStore('meta');
    tx.oncomplete = () => { db.close(); ok(true); }; tx.onabort = tx.onerror = () => { db.close(); no(tx.error); };
    (async () => {
      for (const e of events) {
        if (e.type !== 'done') continue;
        const day = iso(e.base), cat = e.ref.split(':')[0];
        if (e.rec) {
          const r = e.rec, occ = r.occ.replace('{day}', day), all = await req(log.getAll());
          const has = all.some(x => x.occ === occ || (x.kind === r.kind && (!r.insId || x.insId === r.insId) && Math.abs(x.ts - e.base) <= 120 * 60000));
          if (!has) {
            const rec = { id: 'gx-' + occ, kind: r.kind, ts: e.t, date: iso(e.t), at: e.t, occ, src: r.src, status: 'confirmada', sched: r.sched, insulin: r.insulin };
            if (r.rem) rec.rem = r.rem; if (r.insId) { rec.insId = r.insId; rec.name = r.name; } else if (r.kind === 'extra') rec.name = r.name;
            log.put(rec);
          }
        }
        if (cat === 'ir') { const m = await req(meta.get('ins-rem')); if (m && m.value && m.value.state) { const id = e.ref.slice(3), time = e.rec && e.rec.sched; m.value.state[day + '|' + id + (time ? '@' + time : '')] = 'done'; meta.put(m); } }
        if (cat === 'plan') {
          const m = (await req(meta.get('alert-day'))) || { id: 'alert-day', value: null }, v = m.value || { day, plan: {}, rem: {} };
          if (v.day < day) { v.day = day; v.plan = {}; }
          if (v.day === day) { v.plan = v.plan || {}; v.plan[e.key] = 1; m.value = v; meta.put(m); }
        }
        if (cat === 'pump') { const m = await req(meta.get('plan')); if (m && m.value && m.value.pump) { m.value.pump.lastChange = iso(e.t); m.value.updated = e.t; meta.put(m); } }
        const j = (await req(meta.get('gx-done'))) || { id: 'gx-done', value: [] };
        if (!j.value.some(x => x.ref === e.ref && x.t === e.t)) { j.value = [e].concat(j.value).slice(0, 100); meta.put(j); }
      }
    })().catch(x => { try { tx.abort(); } catch (y) { } no(x); });
  }));
}
if (typeof module !== 'undefined') module.exports = gxBgApply;
