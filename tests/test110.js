// test110: rearme ao reabrir, falhas de cancelamento/canal/permissão, selo real do alerta e patch obrigatório do plugin. App montado com Android SIMULADO: fila comum + alarme próprio.
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const ROOT = path.join(__dirname, '..'), HTML = process.env.HTML || path.join(ROOT, 'www/index.html');
let fail = 0, n = 0; const ok = (c, m) => { n++; console.log((c ? 'ok     ' : 'FALHOU ') + m); if (!c) fail++; };
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { console.log('test110: playwright não está instalado'); process.exit(process.env.NV_EXIGIR ? 1 : 0); }
const MOCK = `(() => { const load = k => new Map(JSON.parse(localStorage.getItem(k) || '[]')); const pend = load('mock-pend'), gx = load('mock-gx'); window.__pend = pend; window.__gx = gx; window.__M = Object.assign({ fail: false, delay: 0, calls: 0, sched: [], exact: 'granted', exactThrow: false, cancelFail: false, chFail: false, shown: [] }, JSON.parse(localStorage.getItem('mock-m') || '{}'));
  const save = () => { localStorage.setItem('mock-pend', JSON.stringify([...pend])); localStorage.setItem('mock-gx', JSON.stringify([...gx])); };
  const LN = { checkPermissions: async () => ({ display: 'granted' }), requestPermissions: async () => ({ display: 'granted' }), createChannel: async () => { if (__M.chFail) throw new Error('canal recusado'); }, addListener: async () => ({ remove() {} }), registerActionTypes: async () => {},
    schedule: async o => { if (__M.delay) await new Promise(r => setTimeout(r, __M.delay)); if (__M.fail) throw new Error('falha simulada'); __M.calls += o.notifications.length; __M.sched.push(...o.notifications); o.notifications.forEach(x => pend.set(x.id, x)); save(); },
    cancel: async o => { if (__M.cancelFail) throw new Error('cancelamento recusado'); o.notifications.forEach(x => pend.delete(x.id)); save(); }, getPending: async () => ({ notifications: [...pend.values()] }),
    getDeliveredNotifications: async () => ({ notifications: __M.shown.map(id => ({ id })) }), removeDeliveredNotifications: async () => {}, checkExactNotificationSetting: async () => { if (__M.exactThrow) throw new Error('ponte'); return { exact_alarm: __M.exact }; }, listChannels: async () => ({ channels: [] }) };
  const Gx = { sync: async o => { for (const [id, v] of gx) if (v === o.cat) gx.delete(id); (o.items || []).forEach(x => gx.set(x.id, o.cat)); save(); }, drain: async () => ({ events: [] }), status: async o => ({ armed: o.ids.filter(i => gx.has(i)), done: [] }) };
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { LocalNotifications: LN, GxPersist: Gx } };
})();`;
(async () => {
  const srv = http.createServer((q, r) => { if (q.url.split('?')[0] !== '/index.html') { r.writeHead(404); return r.end(); } r.setHeader('content-type', 'text/html; charset=utf-8'); fs.createReadStream(HTML).pipe(r); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const URL_ = `http://127.0.0.1:${srv.address().port}/index.html`;
  const bctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'i110-')), { viewport: { width: 390, height: 800 } }), errs = [];
  await bctx.addInitScript(MOCK);
  let pg;
  const boot = async () => { if (pg) await pg.close(); pg = await bctx.newPage(); pg.on('pageerror', e => errs.push(e.message)); await pg.goto(URL_); await pg.waitForFunction(() => typeof S !== 'undefined' && S.irLive, null, { timeout: 30000 }); await pg.waitForTimeout(8000); };
  /* patch do plugin: aplica, reconhece já aplicado e interrompe em código incompatível */
  { const src = fs.readFileSync(path.join(ROOT, 'scripts/patch-android.js'), 'utf8'), fn = src.slice(src.indexOf('function patchLocalNotifications()'), src.indexOf('\npatchLocalNotifications();'));
    let file = 'alarmManager.setExact(AlarmManager.RTC, trigger, pendingIntent)\nalarmManager.set(AlarmManager.RTC, trigger, pendingIntent)';
    const fake = { existsSync: () => true, readFileSync: () => file, writeFileSync: (f, t) => { file = t; } };
    const run = () => new Function('fs', 'path', '__dirname', 'console', fn + '; patchLocalNotifications();')(fake, path, ROOT, { log() {} });
    const throws = () => { try { run(); return false; } catch (e) { return /Patch obrigatório/.test(e.message); } };
    run(); ok(/setExactAndAllowWhileIdle\(AlarmManager.RTC_WAKEUP/.test(file) && /setAndAllowWhileIdle\(AlarmManager.RTC_WAKEUP/.test(file), 'patch aplicado');
    const after = file; run(); ok(file === after, 'patch já aplicado é reconhecido');
    file = 'alarmManager.setOutraCoisa()'; ok(throws(), 'código incompatível interrompe a preparação'); }

  await boot();
  await pg.evaluate(async () => {
    const mk = (id, name, role, t) => Object.assign(plItem0({ name, role, times: [t], alarm: true, days: [], off: [] }), { id });
    S.plan.types = ['insulina']; S.plan.insulin = [mk('BA', 'Glargina', 'basal', '22:10'), mk('RA', 'Fiasp', 'rapida', '12:20')];
    S.ir.on = true; S.ir.items = [irItem({ id: 'b', itemId: 'BA', type: 'basal', time: '22:10', src: '22:10', name: 'Glargina' }, () => 'b')];
    S.alerts = { ...alCfg(), plan: true }; await irSave(); await alSave(); await plSave();
  });
  const resync = () => pg.evaluate(async () => { await window.tbResyncAll(); });
  const st = () => pg.evaluate(() => ({ ids: [...__pend.keys()].sort(), m: window.TB_RESYNC_MSG, fail: Object.keys(window.TB_SYNC_FAIL), sched: __M.sched.map(n => ({ id: n.id, ex: n.isExactNotification })) }));
  await pg.waitForTimeout(3000); await resync(); let x = await st(); const ids = x.ids;
  ok(ids.length > 0, 'avisos agendados (' + ids.length + ')');

  await boot(); x = await st();
  ok(ids.every(i => x.sched.some(n => n.id === i)) && x.ids.join() === ids.join(), 'ao reabrir, arma de novo com os mesmos ids, sem duplicar');
  await pg.evaluate(a => localStorage.setItem('mock-m', JSON.stringify({ shown: a })), ids); await boot(); x = await st();
  ok(!x.sched.some(n => ids.includes(n.id)), 'aviso que está na bandeja não é reagendado ao reabrir');
  await pg.evaluate(() => localStorage.removeItem('mock-m'));

  await pg.evaluate(() => { __M.exactThrow = true; __M.sched = []; }); await resync(); x = await st();
  ok(x.sched.length > 0 && x.sched.every(n => n.ex === false), 'permissão de horário exato desconhecida não é presumida');
  await pg.evaluate(() => { __M.exactThrow = false; __M.sched = []; }); await resync();

  await pg.evaluate(() => { __pend.set(600999, { id: 600999, schedule: {} }); __pend.set(IR_ID_MAX - 1, { id: IR_ID_MAX - 1, schedule: {} }); __M.cancelFail = true; }); await resync(); x = await st();
  ok(x.fail.includes('plan') && x.fail.includes('ir') && /Não foi agendado/.test(x.m), 'falha de cancelamento registrada e sem sucesso: ' + x.m);
  await pg.evaluate(() => { __M.cancelFail = false; }); await resync(); x = await st();
  ok(!x.fail.length && x.ids.join() === ids.join(), 'tentativa seguinte cancela o órfão e limpa a falha');

  await pg.evaluate(() => { __M.chFail = true; __pend.clear(); }); await resync(); x = await st();
  ok(x.fail.includes('plan') || x.fail.includes('ir'), 'falha ao criar canal aparece (' + x.fail.join() + ')');
  await pg.evaluate(() => { __M.chFail = false; }); await resync(); ok(!(await st()).fail.length, 'canal criado na nova tentativa');

  const chips = async () => { await pg.evaluate(() => { apGoSec('diag'); render(); }); await pg.waitForTimeout(800); await pg.evaluate(() => document.querySelectorAll('[data-ar="grp"][aria-expanded="false"]').forEach(b => document.querySelector('[data-ar="grp"][data-id="' + b.dataset.id + '"]').click())); await pg.waitForTimeout(2500); return pg.evaluate(() => [...document.querySelectorAll('[data-ar-row].on .ap-chip')].map(e => e.textContent)); };
  let c = await chips(); ok(c.includes('Agendado'), 'selo confirmado pelo Android: ' + c.join(', '));
  await pg.evaluate(() => document.querySelectorAll('[data-ar-row] .ap-chip').forEach(e => { e.textContent = 'antigo'; })); await resync(); await pg.waitForTimeout(2000);
  const after = await pg.evaluate(() => ({ old: [...document.querySelectorAll('[data-ar-row] .ap-chip')].filter(e => e.textContent === 'antigo').length, diag: (document.getElementById('nt-diag') || {}).textContent || '' }));
  ok(!after.old && !/Não foi possível verificar\./.test(after.diag), 'selos relidos com as linhas abertas, sem quebrar o diagnóstico (' + after.old + ' sem atualizar)');
  await pg.evaluate(() => { __M.fail = true; __pend.clear(); }); await resync(); c = await chips();
  ok(c.includes('Falha') && !c.includes('Agendado'), 'agendamento recusado não aparece como ligado/agendado: ' + c.join(', '));
  ok(!errs.length, 'sem erros de página ' + errs.join(' | '));
  await bctx.close(); srv.close(); console.log(`test110: ${n - fail}/${n}`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
