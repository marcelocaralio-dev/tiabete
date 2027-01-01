// test115: "Pular hoje" fica no histórico (várias doses, reabrir, desfazer, outro mês) sem contar como aplicação.
process.removeAllListeners('warning');
const path = require('path'), fs = require('fs'), http = require('http');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { console.log('test115 ignorado: playwright não está instalado'); process.exit(0); }
const HTML = process.env.HTML || path.join(__dirname, '../www/index.html'); if (!fs.existsSync(HTML)) { console.log('test115 ignorado: compile o app web antes'); process.exit(0); }
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FALHOU:', m); } };
(async () => {
  const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(q.url === '/' ? fs.readFileSync(HTML) : ''); }); await new Promise(r => srv.listen(0, r));
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 360, height: 800 }, timezoneId: 'America/Fortaleza', colorScheme: 'dark' }), pg = await ctx.newPage(), errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  const url = 'http://127.0.0.1:' + srv.address().port + '/', at = async iso => { await pg.clock.setFixedTime(new Date(iso)); await pg.goto(url); await pg.waitForTimeout(2000); };
  const hist = () => pg.evaluate(() => { S.route = 'historico'; S.hist.ym = ''; S.hist.day = ''; S.hist.cats = []; render(); const q = s => [...document.querySelectorAll('#h-list ' + s)]; return { sk: q('.rec.skip').map(e => e.textContent), ap: q('.rec.ins:not(.skip)').length, head: (q('.day-h')[0] || {}).textContent || '', log: skLog().length, inslog: S.inslog.length }; });
  await at('2026-12-31T15:00:00-03:00');
  await pg.evaluate(async () => {
    await removeExamples(); S.plan.types = ['insulina'];
    S.plan.insulin = [plItem0({ name: 'Lantus', role: 'basal', times: ['14:30'], dose: '28' }), plItem0({ name: 'Humalog', role: 'rapida', times: ['08:00', '12:00'] })]; await plSave();
    for (const s of trToday().sl) setSkip(s.key, true); setSkip('basal', true); setSkip(trToday().sl[0].key, true); await insSave();
  });
  let h = await hist();
  ok(h.sk.length === 3 && h.log === 3, 'basal e duas rápidas puladas, sem duplicar: ' + h.sk.length + '/' + h.log);
  ok(h.ap === 0 && h.inslog === 0 && /3\s*puladas/.test(h.head) && !/aplicaç/.test(h.head), 'não conta como aplicação: ' + h.head);
  ok(h.sk.some(t => /Lantus/.test(t) && /28/.test(t) && /14:30/.test(t) && /Basal/.test(t)), 'card basal com dose prevista e horário');
  if (process.env.SHOT) { const c = pg.getByText('Continuar sem conta'); if (await c.isVisible()) { await c.click(); await pg.waitForTimeout(800); await hist(); } await pg.locator('#h-list').screenshot({ path: process.env.SHOT }); }
  await at('2027-01-01T15:00:00-03:00'); h = await hist();
  ok(h.sk.length === 3, 'continua no dia anterior e em outro mês depois de reabrir: ' + h.sk.length);
  const u = await pg.evaluate(async () => { const s = trToday().sl[0]; setSkip(s.key, true); await insSave(); const a = skLog().length; setSkip(s.key, false); await insSave(); return [a, skLog().length, s.key]; });
  ok(u[0] === 4 && u[1] === 3, 'desfazer remove só a dose de hoje: ' + u.slice(0, 2));
  await pg.evaluate(async () => { const s = trToday().sl[0]; setSkip(s.key, true); await insSave(); await trRegister(s, Date.now(), 4); });
  h = await hist();
  ok(h.log === 3 && h.inslog === 1, 'fica só a aplicação: ' + h.log + '/' + h.inslog);
  /* versão anterior: pulo guardado só no mapa do dia, sem histórico */
  await pg.evaluate(async () => { const k = trToday().sl[1].key; S.ins.skip = { [k]: 1 }; S.ins.skipDay = isoDate(new Date()); S.ins.skipLog = []; await insSave(); });
  await at('2027-01-02T09:00:00-03:00'); h = await hist();
  ok(h.log === 4, 'recupera os pulos ainda guardados (último dia e o anterior): ' + h.log);
  ok(!errs.length, 'erros na página: ' + errs.join(' | '));
  await b.close(); srv.close(); console.log(`test115: ${n - fail}/${n}`); process.exit(fail ? 1 : 0);
})();
