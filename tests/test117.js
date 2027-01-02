// test117: os mesmos registros dão os mesmos números em todas as telas; horário da dose não muda com o fuso; backup preserva o horário local.
process.removeAllListeners('warning');
const path = require('path'), fs = require('fs'), http = require('http');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { console.log('test117 ignorado: playwright não está instalado'); process.exit(0); }
const HTML = process.env.HTML || path.join(__dirname, '../www/index.html'); if (!fs.existsSync(HTML)) { console.log('test117 ignorado: compile o app web antes'); process.exit(0); }
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FALHOU:', m); } };
(async () => {
  const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(q.url === '/' ? fs.readFileSync(HTML) : ''); }); await new Promise(r => srv.listen(0, r));
  const b = await chromium.launch(), url = 'http://127.0.0.1:' + srv.address().port + '/', errs = [];
  const ctx = await b.newContext({ viewport: { width: 360, height: 800 }, timezoneId: 'America/Fortaleza' });
  const open = async c => { const pg = await c.newPage(); pg.on('pageerror', e => errs.push(e.message)); await pg.clock.setFixedTime(new Date('2027-01-02T20:00:00-03:00')); await pg.goto(url); await pg.waitForTimeout(2000); return pg; };
  const pg = await open(ctx);
  const o = await pg.evaluate(async () => {
    await removeExamples(); S.plan.types = ['insulina'];
    S.plan.insulin = [plItem0({ name: 'Lantus', role: 'basal', times: ['14:30'], dose: '28' }), plItem0({ name: 'Humalog', role: 'rapida', times: ['08:00', '12:00'] })]; await plSave();
    const day = '2027-01-02';
    await Store.putMany('records', [['a', '00:00', 100], ['b', '12:00', 150], ['c', '19:00', 200]].map(([id, time, glucose]) => ({ id, date: day, time, ts: mkTs(day, time), glucose, source: 'manual' })));
    await loadAll();
    const sl = trToday().sl.filter(s => s.time);
    await trRegister(sl.find(s => s.time === '08:00'), mkTs(day, '08:05'), 4);
    await trRegister(sl.find(s => s.time === '14:30'), mkTs(day, '14:31'), 28);
    setSkip(sl.find(s => s.time === '12:00').key, true); await insSave();
    await loadAll(); S.route = 'historico'; render();
    const head = document.querySelector('#h-list .day-h').textContent.replace(/\s+/g, ' ');
    const hist = { n: document.querySelectorAll('#h-list .rec[class*="g-"]').length, ap: document.querySelectorAll('#h-list .rec.ins:not(.skip)').length, sk: document.querySelectorAll('#h-list .rec.skip').length };
    const T = inToday(S.records, Date.now()), ev = evData('all'), B = mtBuild(S.records, 7, Date.now(), MT_CFG, {});
    const hx = hxData().entries.reduce((t, p) => t + p.logs.length, 0);
    const p = pnDoses(Date.now());
    return { head, hist, hoje: [T.n, T.mean], metr: [B.m.n, B.m.mean], evo: [ev.doses.length, ev.doses.reduce((t, d) => t + d.units, 0), ev.pts.length], hx, prox: p && p.at, hm: S.inslog.map(x => x.hm), json: JSON.stringify(S.inslog) };
  });
  ok(o.hist.n === 3 && o.hoje[0] === 3 && o.metr[0] === 3 && o.evo[2] === 3, 'mesma quantidade de medições: ' + JSON.stringify([o.hist.n, o.hoje[0], o.metr[0], o.evo[2]]));
  ok(o.hoje[1] === 150 && o.metr[1] === 150 && /150 ?mg\/dL · média/.test(o.head), 'mesma média: ' + o.hoje[1] + ' ' + o.metr[1] + ' ' + o.head);
  ok(o.hist.ap === 2 && o.evo[0] === 2 && o.evo[1] === 32 && o.hx === 2, 'mesmas aplicações e unidades: ' + JSON.stringify([o.hist.ap, o.evo, o.hx]));
  ok(o.hist.sk === 1 && /1 ?pulada/.test(o.head) && /2 ?aplicações/.test(o.head), 'pulada fora das aplicações: ' + o.head);
  ok(!o.prox || o.prox > new Date('2027-01-02T20:00:00-03:00').getTime(), 'dose aplicada ou pulada não fica pendente nos avisos do dia');
  ok(o.hm.join() === '08:05,14:31', 'horário local gravado: ' + o.hm);
  /* mesmo banco, aparelho agora em outro fuso; um registro antigo (sem hm) não é regravado */
  await pg.evaluate(async () => { await Store.put('inslog', { id: 'velho', kind: 'basal', units: 20, date: '2027-01-01', ts: mkTs('2027-01-01', '14:30') }); });
  const state = await ctx.storageState({ indexedDB: true }), ctx2 = await b.newContext({ viewport: { width: 360, height: 800 }, timezoneId: 'Europe/Lisbon', storageState: state }), p2 = await open(ctx2);
  const f = await p2.evaluate(async () => { await loadAll(); S.route = 'historico'; S.hist.ym = ''; render(); const t = [...document.querySelectorAll('#h-list .rec.ins:not(.skip) .ic-hora')].map(e => e.textContent); return { t, velho: (await Store.all('inslog')).find(x => x.id === 'velho'), n: S.inslog.length }; });
  ok(f.n === 3 && f.t.includes('08:05') && f.t.includes('14:31'), 'horário igual em outro fuso: ' + f.t);
  ok(f.velho && !('hm' in f.velho), 'registro antigo intacto');
  ok(!errs.length, 'erros na página: ' + errs.join(' | '));
  await b.close(); srv.close(); console.log(`test117: ${n - fail}/${n}`); process.exit(fail ? 1 : 0);
})();
