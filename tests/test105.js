// test105: "Meu tratamento" x "Meus alertas" (basal/rápida suspensa, encerrada, a confirmar, removida, reativada). Núcleo em Node + app montado com Android SIMULADO.
const vm = require('vm'), fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const ROOT = path.join(__dirname, '..'), rd = f => fs.readFileSync(path.join(ROOT, 'src', f), 'utf8');
let fail = 0, n = 0; const ok = (c, m) => { n++; console.log((c ? 'ok     ' : 'FALHOU ') + m); if (!c) fail++; };
const L = require('../src/logic.js'), cp = x => JSON.parse(JSON.stringify(x)), J = JSON.stringify;
const ctx = vm.createContext({ ...L, module: { exports: {} }, console }), C = {};
for (const f of ['alertstate-core.js', 'insrem-core.js', 'lembretes-core.js', 'alertreg-core.js']) { ctx.module.exports = {}; vm.runInContext(rd(f), ctx); Object.assign(C, ctx.module.exports); }

/* ---------- núcleo ---------- */
const NOW = new Date(2026, 11, 25, 10, 0).getTime();
const ins = (id, role, t, o = {}) => ({ id, name: id, role, times: [t], days: [], off: [], alarm: true, paused: false, sug: false, guess: [], end: '', ...o });
const rem = (id, itemId, type, t, o = {}) => ({ id, itemId, type, meal: '', time: t, src: t, days: [], on: true, name: itemId, flag: '', ...o });
const mk = (list, items = []) => ({ plan: { types: ['insulina'], insulin: list, meds: [], checks: [], pump: {} }, ir: { v: 1, on: true, adopted: [], state: {}, items } });
const DF = () => '22:00', pref = () => ({ _v: 2, basal: { on: true, t: '22:00' } });
const see = (s, p = pref(), cfg = {}) => C.arModel({ plan: s.plan, ir: s.ir, cfg: { plan: true, bBasal: true, ...cfg }, pref: p, ca: { rules: [] }, now: NOW, dflt: DF });
const basalIds = m => m.all.filter(a => a.id === 'cfg:bBasal' || a.id === 'rem:basal' || /Basal/i.test(a.itemId || '')).map(a => a.id);
const sched = s => C.irNotifPlan(s.ir, s.plan).map(x => x.rid);

let s = mk([ins('BasalA', 'basal', '22:00')], [rem('a', 'BasalA', 'basal', '22:00')]);
ok(basalIds(see(s)).join() === 'ir:a' && sched(s).join() === 'a', '1. basal ativa: só o alerta dela (sem genérico nem diário repetidos)');
for (const [nome, o] of [['2. suspensa', { paused: true }], ['3. encerrada', { paused: true, end: '2026-12-20' }], ['4. a confirmar', { sug: true }]]) {
  s = mk([ins('BasalA', 'basal', '22:00', o)], [rem('a', 'BasalA', 'basal', '22:00')]);
  ok(!basalIds(see(s)).length && !see(s).all.some(a => a.src === 'ir') && !sched(s).length && !C.arDailyActive(pref(), DF, s.plan, s.ir).length, `${nome}: nada de basal na lista nem agendado`);
  ok(C.arDailyOwner('basal', '22:00', s.plan, s.ir) === null, `5. ${nome}: registro antigo em ir.items não vira responsável`);
}
for (const [nome, st] of [['removida', mk([], [rem('a', 'sumiu', 'basal', '22:00')])], ['sem vínculo', mk([], [rem('a', '', 'basal', '22:00')])], ['tipo sem insulina', (() => { const x = mk([ins('BasalA', 'basal', '22:00')], [rem('a', 'BasalA', 'basal', '22:00')]); x.plan.types = []; return x; })()]])
  ok(C.arDailyOwner('basal', '22:00', st.plan, st.ir) === null && !basalIds(see(st)).length && !C.arDailyActive(pref(), DF, st.plan, st.ir).length, `basal ${nome}: sem alerta e sem responsável`);
s = mk([ins('BasalA', 'basal', '21:00', { paused: true }), ins('BasalB', 'basal', '23:00')], [rem('a', 'BasalA', 'basal', '21:00'), rem('b', 'BasalB', 'basal', '23:00')]);
ok(basalIds(see(s)).join() === 'ir:b' && C.arDailyOwner('basal', '21:00', s.plan, s.ir).id === 'ir:b' && sched(s).join() === 'b', '6. outra basal ativa continua e é a responsável');
s = mk([ins('BasalSemHora', 'basal', '', { times: [] })]);
ok(!!see(s, { _v: 2 }).byId['cfg:bBasal'], 'basal ativa sem horário: o genérico de 24 h continua justificado');
s = mk([ins('R1', 'rapida', '07:00', { paused: true }), ins('R2', 'rapida', '12:00')], [rem('r1', 'R1', 'rapida', '07:00'), rem('x', 'R1', 'rapida', '09:00', { src: '' }), rem('r2', 'R2', 'rapida', '12:00')]);
ok(see(s).all.filter(a => a.src === 'ir').map(a => a.id).join() === 'ir:r2', '8. rápida suspensa: lembretes vinculados e extras não aparecem');
ok(sched(s).join() === 'r2', '9. rápida ativa: horário continua agendado, e só o dela');

/* ciclo completo com a reconciliação: preferências preservadas, sem religar nada */
const rec = (st, p, cfg) => { const r = C.arReconcile({ plan: st.plan, ir: st.ir, pref: p, rem: null, cfg, native: true, dflt: DF }); return { st: { plan: r.plan, ir: r.ir }, p: r.pref, cfg: { ...cfg, ...r.cfgPatch } }; };
let v = rec(mk([ins('BasalA', 'basal', '22:00')]), pref(), { plan: true, ch: { 'rem:basal': { p: true, b: false, r: 15 } } });
ok(v.p.basal.into && v.cfg.ch['plan:BasalA@22:00'].r === 15, 'diário absorvido pela basal; preferências seguem o alerta');
const prefs = J(v.cfg.ch);
v.st.plan.insulin[0].paused = true; v = rec(v.st, v.p, v.cfg);
ok(!v.p.basal.on && !C.arDailyActive(v.p, DF, v.st.plan, v.st.ir).length && !basalIds(see(v.st, v.p, v.cfg)).length, 'suspender não religa o diário da basal');
v.st.plan.insulin[0].paused = false; v = rec(v.st, v.p, v.cfg);
ok(see(v.st, v.p, v.cfg).all.filter(a => a.src === 'pl').length === 1 && !see(v.st, v.p, v.cfg).byId['rem:basal'] && !C.arDupIds(see(v.st, v.p, v.cfg)).length && J(v.cfg.ch) === prefs, '7. reativada: um alerta só, com as mesmas preferências');
v.st.plan.insulin[0].alarm = false; v.st.plan.insulin[0].paused = true; v = rec(v.st, v.p, v.cfg); v.st.plan.insulin[0].paused = false; v = rec(v.st, v.p, v.cfg);
ok(see(v.st, v.p, v.cfg).all.filter(a => a.src === 'pl').every(a => !a.on) && !C.arDailyActive(v.p, DF, v.st.plan, v.st.ir).length, '12. desligado pela pessoa continua desligado após reativar');
/* troca de responsável: as preferências da suspensa não migram para a outra */
v = rec(mk([ins('BasalA', 'basal', '22:00'), ins('BasalB', 'basal', '08:00')]), pref(), { plan: true, ch: { 'rem:basal': { r: 10 } } });
v.st.plan.insulin[0].paused = true; v = rec(v.st, v.p, v.cfg);
ok(v.cfg.ch['plan:BasalA@22:00'].r === 10 && !(v.cfg.ch['plan:BasalB@08:00'] || {}).r && v.p.basal.item === 'BasalB', 'cada insulina mantém suas preferências quando a outra assume o diário');

/* ---------- app montado ---------- */
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { console.log('test105: playwright não está instalado'); process.exit(process.env.NV_EXIGIR || fail ? 1 : 0); }
const HTML = process.env.HTML || path.join(ROOT, 'www/index.html');
const MOCK = `(() => { const pend = new Map(JSON.parse(localStorage.getItem('mock-pend') || '[]')); const gxs = window.__gx = {}; window.__pend = pend; const save = () => localStorage.setItem('mock-pend', JSON.stringify([...pend]));
  const LN = { checkPermissions: async () => ({ display: 'granted' }), requestPermissions: async () => ({ display: 'granted' }), createChannel: async () => {}, addListener: async () => ({ remove() {} }), registerActionTypes: async () => {},
    schedule: async o => { o.notifications.forEach(x => pend.set(x.id, x)); save(); }, cancel: async o => { o.notifications.forEach(x => pend.delete(x.id)); save(); }, getPending: async () => ({ notifications: [...pend.values()] }),
    getDeliveredNotifications: async () => ({ notifications: [] }), removeDeliveredNotifications: async () => {}, checkExactNotificationSetting: async () => ({ exact_alarm: 'granted' }), areEnabled: async () => ({ value: true }) };
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { LocalNotifications: LN, GxPersist: { sync: async o => { gxs[o.cat] = o.items; }, drain: async () => ({ events: [] }) } } };
})();`;
(async () => {
  const srv = http.createServer((q, r) => { if (q.url.split('?')[0] !== '/index.html') { r.writeHead(404); return r.end(); } r.setHeader('content-type', 'text/html; charset=utf-8'); fs.createReadStream(HTML).pipe(r); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const URL_ = `http://127.0.0.1:${srv.address().port}/index.html`;
  const bctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'i105-')), { viewport: { width: 390, height: 800 } }), errs = [];
  await bctx.addInitScript(MOCK);
  let pg;
  const boot = async () => { if (pg) await pg.close(); pg = await bctx.newPage(); pg.on('pageerror', e => errs.push(e.message)); await pg.goto(URL_); await pg.waitForFunction(() => typeof S !== 'undefined' && S.irLive, null, { timeout: 30000 }); await pg.waitForTimeout(8000); };
  const state = () => pg.evaluate(() => { S.ins.basalTs = Date.now() - 25 * 3600e3; const all = arNow().all, notif = JSON.stringify([[...__pend.values()].map(x => [x.title, x.body, x.extra]), __gx]);
    return { ids: all.map(a => a.id), basal: all.filter(a => a.id === 'rem:basal' || a.id === 'cfg:bBasal' || a.itemId === 'BA').map(a => a.id + (a.on ? '+' : '-')), dup: arDupIds(arNow()), banner: basalBanner(),
      daily: /Hora da insulina basal/.test(notif), basalSched: /Glarg|Hora da insulina basal/.test(notif), rapid: /Fiasp/.test(notif), stored: S.ir.items.length }; });
  const apply = async (fn) => { await pg.evaluate(fn); await pg.waitForTimeout(3500); };

  await boot();
  await apply(async () => {
    const mkI = (id, name, role, t) => Object.assign(plItem0({ name, role, times: [t], alarm: true, days: [], off: [] }), { id });
    S.plan.types = ['insulina']; S.plan.insulin = [mkI('BA', 'Glargina', 'basal', '22:10'), mkI('RA', 'Fiasp', 'rapida', '12:20')];
    S.ir.items = [irItem({ id: 'ex', itemId: 'BA', type: 'basal', time: '20:40', src: '', name: 'Glargina' }, () => 'ex')];
    S.alerts = { ...alCfg(), plan: true, bBasal: true }; S.icsPref = { _v: 2, basal: { on: true, t: '06:30' } };
    await msPut('ics-pref', S.icsPref); await irSave(); await alSave(); await plSave();
  });
  let x = await state(); ok(x.basal.length >= 1 && !x.basal.some(i => /cfg:bBasal|rem:basal/.test(i)) && x.basalSched && x.rapid && !x.dup.length, 'app 1: basal ativa e rápida ativa, sem duplicidade (' + x.basal.join() + ')');
  const before = x.basal.join();
  await apply(async () => { S.plan.insulin[0].paused = true; await plSave(); });
  x = await state(); ok(!x.basal.length && !x.basalSched && !x.banner && x.rapid && x.stored === 1, 'app 2: suspensa sai da lista, do Android e da faixa de 24 h (registro guardado) ' + x.basal.join());
  await boot(); x = await state(); ok(!x.basal.length && !x.basalSched && !x.banner && x.rapid, 'app 10: nada reaparece ao reiniciar');
  await apply(async () => { const m = await Store.get('meta', 'ins-rem'); m.value.items.forEach(r => { r.on = true; r.flag = ''; }); await Store.put('meta', m); await msPut('rem-active', { items: [{ k: 'basal', t: '06:30', title: 'Hora da insulina basal' }], adv: 0 }); });
  await boot(); x = await state(); ok(!x.basal.length && !x.basalSched && !x.banner, 'app 11: dados antigos sincronizados (ins-rem e rem-active) não restauram alerta');
  await apply(async () => { S.plan.insulin[0].paused = false; await plSave(); });
  x = await state(); ok(x.basal.join() === before && x.basalSched && !x.dup.length, 'app 7: reativada volta igual, sem duplicar (' + x.basal.join() + ')');
  await apply(async () => { S.plan.insulin = S.plan.insulin.filter(i => i.id !== 'BA'); await plSave(); });
  x = await state(); ok(!x.basal.length && !x.basalSched && !x.banner && x.stored === 1, 'app: removida não aparece nem é agendada; registro preservado');

  /* lembrete diário sozinho (basal ativa sem horário): agenda; suspende: cancela; reativa: volta */
  await apply(async () => { S.plan.insulin.push(Object.assign(plItem0({ name: 'Tresiba', role: 'basal', times: [], alarm: true, days: [], off: [] }), { id: 'BA' })); S.ir.items = []; await irSave(); S.icsPref = { _v: 2, basal: { on: true, t: '06:30' } }; await msPut('ics-pref', S.icsPref); await plSave(); });
  x = await state(); ok(x.ids.includes('rem:basal') && x.daily, 'app: diário da basal agendado quando há basal ativa sem horário');
  await apply(async () => { S.plan.insulin.find(i => i.id === 'BA').paused = true; await plSave(); });
  x = await state(); ok(!x.ids.includes('rem:basal') && !x.ids.includes('cfg:bBasal') && !x.daily && !x.banner, 'app: suspender cancela o diário no Android');
  await apply(async () => { S.plan.insulin.find(i => i.id === 'BA').paused = false; await plSave(); });
  x = await state(); ok(x.ids.includes('rem:basal') && x.daily, 'app: reativar reconstrói o diário com a preferência guardada');
  ok(!errs.length, 'sem erros na página ' + errs.slice(0, 3).join(' | '));
  await bctx.close(); srv.close(); console.log(`test105: ${n - fail}/${n}`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
