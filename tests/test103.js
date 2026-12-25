// test103: toque em notificação/bolha leva a glicemia ao formulário e insulina ao cartão certo. Chromium com o Android SIMULADO
// (entrega de eventos como no Capacitor: guardado até o 1º ouvinte). Não substitui teste em aparelho.
const path = require('path'), fs = require('fs'), os = require('os'), http = require('http');
let chromium; try { ({ chromium } = require('playwright')); }
catch (e) { console.log('test103: playwright não está instalado'); process.exit(process.env.NV_EXIGIR ? 1 : 0); }
const HTML = process.env.HTML || path.join(__dirname, '../www/index.html');
let fail = 0, n = 0; const ok = (c, m) => { n++; console.log((c ? 'ok     ' : 'FALHOU ') + m); if (!c) fail++; };
/* Android simulado; o que "o aparelho" entregaria na abertura vem de localStorage.__cold = [plugin, evento, dados] */
const MOCK = `(() => {
  const ls = {}, held = {}, pend = new Map(); window.__types = {};
  const on = p => async (ev, f) => { const k = p + ':' + ev; (ls[k] = ls[k] || []).push(f); if (ls[k].length === 1) (held[k] || []).splice(0).forEach(d => setTimeout(() => f(d), 0)); return { remove() {} }; };
  window.__emit = (p, ev, d) => { const k = p + ':' + ev; if (ls[k]) ls[k].forEach(f => f(d)); else (held[k] = held[k] || []).push(d); };
  const c = localStorage.getItem('__cold'); if (c) { localStorage.removeItem('__cold'); const [p, ev, d] = JSON.parse(c); __emit(p, ev, d); }
  const LN = { checkPermissions: async () => ({ display: 'granted' }), requestPermissions: async () => ({ display: 'granted' }), createChannel: async () => {}, addListener: on('LN'),
    registerActionTypes: async o => { o.types.forEach(t => __types[t.id] = t.actions.map(a => a.title)); }, schedule: async o => o.notifications.forEach(x => pend.set(x.id, x)), cancel: async o => o.notifications.forEach(x => pend.delete(x.id)),
    getPending: async () => ({ notifications: [...pend.values()] }), getDeliveredNotifications: async () => ({ notifications: [] }), removeDeliveredNotifications: async () => {}, checkExactNotificationSetting: async () => ({ exact_alarm: 'granted' }), areEnabled: async () => ({ value: true }) };
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { LocalNotifications: LN, GxPersist: { addListener: on('GX'), sync: async () => {}, drain: async () => ({ events: [] }) } } };
})();`;
(async () => {
  const srv = http.createServer((q, r) => { if (q.url.split('?')[0] !== '/index.html') { r.writeHead(404); return r.end(); } r.setHeader('content-type', 'text/html; charset=utf-8'); fs.createReadStream(HTML).pipe(r); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const URL_ = `http://127.0.0.1:${srv.address().port}/index.html`;
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'nv103-')), { viewport: { width: 390, height: 800 } }), errs = [];
  await ctx.addInitScript(MOCK);
  const boot = async pg => { pg.on('pageerror', e => errs.push(e.message)); await pg.goto(URL_); await pg.waitForFunction(() => typeof S !== 'undefined' && S.irLive, null, { timeout: 30000 }); await pg.waitForTimeout(1200); return pg; };
  let pg = await boot(await ctx.newPage());
  await pg.evaluate(async () => {
    S.plan.types = ['insulina', 'medicoes'];
    S.plan.insulin = [{ id: 'A', name: 'Basal A', role: 'basal', times: ['22:00'], days: [], doses: {}, on: true }, { id: 'B', name: 'Rápida B', role: 'rapida', times: ['12:00'], days: [], doses: {}, on: true }];
    S.ir.items = [{ id: 'ir-b', itemId: 'B', type: 'rapida', meal: '', time: '12:00', src: '', days: [], on: true, name: 'Rápida B', flag: '' }];
    await Store.put('meta', { id: 'plan', value: S.plan }); await irSave();
  });
  await pg.close();

  const card = 'i:B@12:00';
  const st = p => p.evaluate(k => { const c = document.querySelector('.tc[data-key="' + k + '"]'), b = c && c.getBoundingClientRect();
    return { route: S.route, form: !!document.querySelector('#sheet-bg form'), sheets: document.querySelectorAll('#sheet-bg').length, card: !!b && b.height > 0 && b.top < innerHeight && b.bottom > 0, logs: S.inslog.length, recs: S.records.length }; }, card);
  const isForm = s => s.form && s.sheets === 1, isCard = s => s.route === 'painel' && s.card && !s.sheets;
  const LNev = (actionId, extra) => ['LN', 'localNotificationActionPerformed', { actionId, notification: { extra } }];
  const GXev = url => ['GX', 'nav', { url }];
  const M = { nv: { d: 'm' } }, I = { nv: { d: 'i', it: 'B', t: '12:00' } };
  const cases = [
    ['glicemia, corpo', LNev('tap', M), isForm], ['glicemia, botão', LNev('medir', M), isForm],
    ['insulina, corpo', LNev('tap', I), isCard], ['insulina, botão', LNev('aplicar', I), isCard],
    ['lembrete de insulina, corpo', LNev('tap', { kind: 'insrem', rid: 'ir-b' }), isCard], ['lembrete de insulina, botão', LNev('open', { kind: 'insrem', rid: 'ir-b' }), isCard],
    ['persistente glicemia', GXev('gluxo://nav?d=m'), isForm], ['persistente insulina', GXev('gluxo://nav?d=i&it=B&t=12%3A00'), isCard]
  ];
  let base;
  for (const [name, ev, want] of cases) { /* app FECHADO: o evento já existe quando a página começa a carregar */
    const p0 = await ctx.newPage(); await p0.goto(URL_.replace('index.html', 'x')); await p0.evaluate(e => localStorage.setItem('__cold', e), JSON.stringify(ev)); await p0.close();
    pg = await boot(await ctx.newPage()); const s = await st(pg); base = base || s;
    ok(want(s) && s.logs === 0 && s.recs === base.recs, `fechado: ${name} ${JSON.stringify(s)}`);
    await pg.close();
  }
  pg = await boot(await ctx.newPage());
  const reset = () => pg.evaluate(() => { closeSheet(); pmClose(true); go('mais'); nvLast = { k: '', at: 0 }; });
  for (const [name, ev, want] of cases) { await reset(); await pg.evaluate(e => __emit(...e), ev); await pg.waitForTimeout(500); const s = await st(pg); ok(want(s) && s.logs === 0, `aberto/segundo plano: ${name} ${JSON.stringify(s)}`); }
  await reset(); await pg.reload(); await pg.waitForFunction(() => typeof S !== 'undefined' && S.irLive); await pg.waitForTimeout(800); let s = await st(pg); ok(!s.sheets, 'recarregar a tela não repete o toque anterior');

  /* duplicidade */
  await pg.evaluate(() => { window.__n = 0; const o = window.openSheet; window.openSheet = h => { __n++; return o(h); }; });
  await reset(); await pg.evaluate(() => { __n = 0; const e = { actionId: 'medir', notification: { extra: { nv: { d: 'm' } } } }; __emit('LN', 'localNotificationActionPerformed', e); __emit('LN', 'localNotificationActionPerformed', e); __emit('GX', 'nav', { url: 'gluxo://nav?d=m' }); });
  await pg.waitForTimeout(400); ok(await pg.evaluate(() => __n) === 1, 'mesmo destino entregue 3 vezes abre uma vez');
  await reset(); await pg.evaluate(() => { __n = 0; __emit('LN', 'localNotificationActionPerformed', { actionId: 'tap', notification: { extra: { nv: { d: 'm' } } } }); __emit('GX', 'nav', { url: 'gluxo://nav?d=i&it=B&t=12%3A00' }); });
  await pg.waitForTimeout(500); ok(isCard(await st(pg)), 'duas notificações diferentes: a última não é descartada');

  /* bolha: toques reais na interface */
  /* a simulação não tem conta Google: retira só a tela de entrada, como num aparelho já conectado */
  await pg.evaluate(() => { const g = document.getElementById('tb-gate'); if (g) g.remove(); acSetMode('bubble'); });
  const bubble = async (name, item, how, want) => {
    await reset();
    await pg.evaluate(o => { window.__src = window.__src || acSources; window.acSources = () => [o]; S.ac.items = []; S.ac.hidden = false; acSync(); AC.only = null; acOpen(60000); }, Object.assign({ cat: 'lembrete', prio: 2, html: '<div class="banner"><span><b>' + item.title + '.</b> ' + item.text + '</span></div>', key: name }, item));
    await pg.waitForTimeout(300); await pg.click(`#acp [data-ac="${how}"]`); await pg.waitForTimeout(600);
    const r = await st(pg); ok(want(r) && r.logs === 0, `bolha (${how}): ${name} ${JSON.stringify(r)}`);
  };
  const occ = await pg.evaluate(() => `ir:${isoDate(new Date())}|ir-b@12:00`);
  for (const how of ['open', 'go']) {
    await bubble('glicemia ' + how, { src: 'rem', title: 'Medição', text: 'Ainda sem glicemia antes do almoço.' }, how, isForm);
    await bubble('insulina ' + how, { src: 'insrem', title: 'Hora da insulina', text: 'Rápida B · 12:00', occ }, how, isCard);
  }
  ok(await pg.evaluate(() => Object.values(__types).flat().join('|')).then(t => /Registrar glicemia|Registrar aplicação/.test(t)), 'botões registrados no sistema de notificações');
  ok(!errs.length, 'sem erros na página ' + errs.slice(0, 3).join(' | '));
  await ctx.close(); srv.close(); console.log(`test103: ${n - fail}/${n}`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
