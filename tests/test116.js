// test116: Histórico — episódio na meia-noite, observações/tratamento/tomadas, filtros sem alterar dados e virada do mês com o app aberto.
process.removeAllListeners('warning');
const path = require('path'), fs = require('fs'), http = require('http');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { console.log('test116 ignorado: playwright não está instalado'); process.exit(0); }
const HTML = process.env.HTML || path.join(__dirname, '../www/index.html'); if (!fs.existsSync(HTML)) { console.log('test116 ignorado: compile o app web antes'); process.exit(0); }
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FALHOU:', m); } };
(async () => {
  const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(q.url === '/' ? fs.readFileSync(HTML) : ''); }); await new Promise(r => srv.listen(0, r));
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: Number(process.env.W || 360), height: 800 }, timezoneId: 'America/Fortaleza', colorScheme: process.env.TEMA || 'dark' }), pg = await ctx.newPage(), errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  await pg.clock.install({ time: new Date('2026-12-31T23:00:00-03:00') });
  await pg.goto('http://127.0.0.1:' + srv.address().port + '/'); await pg.clock.runFor(4000);
  const seed = pg.evaluate(async () => {
    await removeExamples();
    const rec = (id, date, time, glucose) => ({ id, date, time, ts: mkTs(date, time), glucose, source: 'manual' });
    await Store.putMany('records', [rec('a', '2026-12-15', '23:50', 60), rec('b', '2026-12-16', '00:10', 65), rec('c', '2026-12-16', '00:25', 95), rec('d', '2026-12-16', '08:00', 110)]);
    await Store.put('events', { id: 'ev1', date: '2026-12-16', text: 'Gripe com febre' });
    S.plan.types = ['insulina']; S.plan.intakes = [{ id: 'tk1', medId: 'm', name: 'Metformina', qty: '1 comprimido', ts: mkTs('2026-12-16', '12:00') }]; await plSave();
    TH.events = [{ id: 'th1', ts: mkTs('2026-12-16', '09:00'), cat: 'dose', name: 'Lantus', from: '26 U', to: '28 U', groups: ['insulin'], origin: 'manual', flags: [] }];
    await loadAll(); S.route = 'historico'; S.hist.ym = ''; render();
    const snap = async () => JSON.stringify([await Store.all('records'), await Store.all('events'), await Store.all('inslog'), S.plan.intakes]);
    const read = () => { const o = {}; let d = '', dup = 0; document.querySelectorAll('#h-list .day-h, #h-list .rec').forEach(e => { if (e.dataset.d) { d = e.dataset.d; if (o[d]) dup++; o[d] = []; } else o[d].push(e.textContent.replace(/\s+/g, ' ')); }); return { o, dup }; };
    const before = await snap(), all = read();
    const cats = {}; for (const k of ['tratamento', 'observacao', 'medicamento', 'hipoglicemia']) { hcToggleCat(k); cats[k] = document.querySelectorAll('#h-list .rec').length; hcClearCats(); }
    S.hist.q = 'gripe'; hcRefresh(); const q = document.querySelectorAll('#h-list .rec').length; S.hist.q = ''; hcRefresh();
    S.hist.band = 'baixa'; hcRefresh(); const band = document.querySelectorAll('#h-list .note').length; S.hist.band = ''; hcRefresh();
    return { all, cats, q, band, same: before === await snap() };
  });
  await pg.clock.runFor(3000); const o = await seed;
  const d15 = o.all.o['2026-12-15'] || [], d16 = o.all.o['2026-12-16'] || [];
  ok(o.all.dup === 0 && Object.keys(o.all.o).join() === '2026-12-16,2026-12-15', 'um cabeçalho por dia, em ordem: ' + Object.keys(o.all.o) + ' dup ' + o.all.dup);
  ok(d15.length === 1 && /23:50/.test(d15[0]) && !/00:10/.test(d15[0].split('Voltou')[0].split('00:25')[0].split('terminou')[1] || ''), 'dia 15 só com a medição das 23:50');
  ok(d16.some(t => /00:10/.test(t) && /meia-noite/.test(t)), 'dia 16 com a parte do episódio depois da meia-noite');
  ok(d16.some(t => /Gripe/.test(t)) && d16.some(t => /Metformina/.test(t)) && d16.some(t => /26 U → 28 U/.test(t)), 'observação, tomada e mudança de tratamento');
  ok(o.cats.tratamento === 1 && o.cats.observacao === 1 && o.cats.medicamento === 1 && o.cats.hipoglicemia === 2, 'filtros por categoria: ' + JSON.stringify(o.cats));
  ok(o.q === 1 && o.band === 0, 'busca e filtro de faixa: ' + o.q + '/' + o.band);
  ok(o.same, 'filtros não alteram os dados');
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#h-list .rec')].every(e => e.scrollWidth <= e.clientWidth + 1)), 'sem estouro horizontal: ' + await pg.evaluate(() => document.documentElement.scrollWidth + '/' + innerWidth));
  if (process.env.SHOT) { const c = pg.getByText('Continuar sem conta'); if (await c.isVisible().catch(() => false)) { await c.click(); await pg.clock.runFor(1500); await pg.evaluate(() => { S.route = 'historico'; render(); }); } await pg.screenshot({ path: process.env.SHOT, fullPage: true }); }
  /* virada do mês com o Histórico aberto */
  await pg.clock.setSystemTime(new Date('2027-01-01T00:00:10-03:00')); await pg.clock.runFor(31000);
  const add = pg.evaluate(async () => { await Store.put('records', { id: 'n', date: '2027-01-01', time: '00:00', ts: mkTs('2027-01-01', '00:00'), glucose: 100, source: 'manual' }); await loadAll(); render(); return [S.hist.ym, (document.querySelector('#h-list .day-h') || {}).dataset.d]; });
  await pg.clock.runFor(2000); const ym = await add;
  ok(ym.join() === '2027-01,2027-01-01', 'mês atualizado na virada: ' + ym);
  ok(!errs.length, 'erros na página: ' + errs.join(' | '));
  await b.close(); srv.close(); console.log(`test116: ${n - fail}/${n}`); process.exit(fail ? 1 : 0);
})();
