// test103: notificações de glicemia abrem o formulário e as de insulina o cartão certo (nativo, app fechado, bolha). Chromium, app montado.
const path = require('path'), fs = require('fs'), os = require('os');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { console.log('test103 ignorado: playwright não está instalado'); process.exit(0); }
const HTML = process.env.HTML || path.join(__dirname, '../www/index.html');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FALHOU:', m); } };
(async () => {
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'nv103-')), { viewport: { width: 390, height: 800 } }), pg = ctx.pages()[0] || await ctx.newPage(), errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file://' + HTML); await pg.waitForFunction(() => typeof S !== 'undefined' && S.irLive);
  await pg.evaluate(() => {
    S.plan.types = ['insulina'];
    S.plan.insulin = [{ id: 'A', name: 'Basal A', role: 'basal', times: ['22:00'], days: [], doses: {}, on: true }, { id: 'B', name: 'Rápida B', role: 'rapida', times: ['12:00'], days: [], doses: {}, on: true }];
    window.__seen = []; const o = Element.prototype.scrollIntoView; Element.prototype.scrollIntoView = function (a) { if (this.dataset && this.dataset.key) __seen.push(this.dataset.key); return o.call(this, a); };
  });
  const recs0 = await pg.evaluate(() => S.records.length);
  const reset = () => pg.evaluate(() => { closeSheet(); pmClose(true); go('mais'); __seen.length = 0; nvLast = { k: '', at: 0 }; });
  const st = () => pg.evaluate(() => ({ route: S.route, sheets: document.querySelectorAll('#sheet-bg').length, form: !!document.querySelector('#sheet-bg form'), seen: __seen.slice(), recs: S.records.length, logs: S.inslog.length }));
  const run = async (code) => { await reset(); await pg.evaluate(code); await pg.waitForTimeout(400); return st(); };
  for (const a of ['tap', 'medir']) { const s = await run(`tbNotif('${a}', { nv: { d: 'm' } })`); ok(s.form && s.sheets === 1, 'glicemia ' + a + ' ' + JSON.stringify(s)); }
  for (const [a, it, t] of [['tap', 'A', '22:00'], ['aplicar', 'B', '12:00']]) { const s = await run(`tbNotif('${a}', { nv: { d: 'i', it: '${it}', t: '${t}' } })`); ok(s.route === 'painel' && !s.sheets && s.seen.join() === `i:${it}@${t}`, 'insulina ' + a + ' ' + JSON.stringify(s)); }
  let s = await run(`tbNavUrl('gluxo://nav?d=i&it=B&t=12%3A00')`); ok(s.seen.join() === 'i:B@12:00', 'alarme persistente insulina ' + JSON.stringify(s));
  s = await run(`tbNavUrl('gluxo://nav?d=m')`); ok(s.form, 'alarme persistente glicemia');
  s = await run(`S.irLive = false; tbNotif('medir', { nv: { d: 'm' } }); if (document.querySelector('#sheet-bg')) throw 1; S.irLive = true; irFlushQueue()`); ok(s.form && s.sheets === 1, 'fila do app fechado');
  s = await run(`tbNotif('tap', { nv: { d: 'i', it: 'B', t: '12:00' } }); tbNotif('tap', { nv: { d: 'i', it: 'B', t: '12:00' } })`); ok(s.seen.length === 1, 'toque duplicado ' + JSON.stringify(s));
  s = await run(`acNavigate(acDest({ src: 'plano', title: 'Hora do tratamento', occ: plOccId(isoDate(new Date()), plCollect(true).find(a => a.itemId === 'B').key) }))`); ok(s.seen.join() === 'i:B@12:00' && !s.sheets, 'bolha insulina ' + JSON.stringify(s));
  s = await run(`acNavigate(acDest({ src: 'rem', text: 'antes do almoço' }))`); ok(s.form, 'bolha glicemia');
  s = await st(); ok(s.recs === recs0 && !s.logs, 'nada registrado sozinho');
  ok(!errs.length, 'sem erros: ' + errs.join(' | '));
  await ctx.close(); console.log(`test103: ${n - fail}/${n}`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
