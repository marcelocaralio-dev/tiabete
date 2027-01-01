// test114: a continuação do histórico para o mês anterior começa no que já está na tela (regressão: 01/01/2027 escondia o fim de dezembro).
process.removeAllListeners('warning');
const path = require('path'), fs = require('fs');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { console.log('test114 ignorado: playwright não está instalado'); process.exit(0); }
const HTML = process.env.HTML || path.join(__dirname, '../www/index.html'); if (!fs.existsSync(HTML)) { console.log('test114 ignorado: compile o app web antes'); process.exit(0); }
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FALHOU:', m); } };
(async () => {
  const b = await chromium.launch(), pg = await (await b.newContext({ viewport: { width: 360, height: 800 }, timezoneId: 'America/Fortaleza' })).newPage();
  await pg.clock.setFixedTime(new Date('2027-01-01T15:00:00-03:00'));
  await pg.goto('file://' + HTML); await pg.waitForTimeout(2000);
  const o = await pg.evaluate(async () => {
    await removeExamples(); const recs = [], ins = []; let k = 0;
    for (let i = 1; i <= 31; i++) { const d = '2026-12-' + String(i).padStart(2, '0');
      for (const t of ['00:00', '12:00', '23:59']) recs.push({ id: 'r' + k++, date: d, time: t, ts: mkTs(d, t), glucose: 100, source: 'manual' });
      for (const [t, kind] of [['08:10', 'fast'], ['12:10', 'lunch'], ['14:30', 'basal']]) ins.push({ id: 'i' + k++, kind, units: 4, date: d, ts: mkTs(d, t) }); }
    ins.push({ id: 'jan', kind: 'basal', units: 28, date: '2027-01-01', ts: mkTs('2027-01-01', '14:36') });
    await Store.putMany('records', recs); await Store.putMany('inslog', ins); await loadAll(); S.route = 'historico'; render();
    for (let i = 0; i < 20; i++) hcMore(); /* síncrono: nenhum redesenho no meio */
    const dia = {}, keys = []; let d = '', errado = 0;
    document.querySelectorAll('#h-list .day-h, #h-list .rec').forEach(e => { if (e.dataset.d) { d = e.dataset.d; dia[d] = 0; return; } dia[d]++; keys.push(e.dataset.key); if (isoDate(new Date(+e.dataset.ts)) !== d) errado++; });
    await loadAll(); return { dia, linhas: keys.length, unicas: new Set(keys).size, errado, total: S.records.length + S.inslog.length };
  });
  ok(o.total === 187, 'nada apagado no armazenamento: ' + o.total);
  ok(o.linhas === 187 && o.unicas === 187, 'todos os registros na lista, sem repetir: ' + o.linhas + '/' + o.unicas);
  ok(o.errado === 0, 'registros sob o dia errado: ' + o.errado);
  ok(o.dia['2027-01-01'] === 1 && o.dia['2026-12-31'] === 6 && o.dia['2026-12-23'] === 6 && Object.keys(o.dia).length === 32, 'um cabeçalho por dia com a contagem certa');
  await b.close(); console.log(`test114: ${n - fail}/${n}`); process.exit(fail ? 1 : 0);
})();
