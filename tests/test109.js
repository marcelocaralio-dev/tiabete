// test109: configurações de alertas sobrevivem a reabrir e restaurar backup (app montado, Android SIMULADO).
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { console.log('test109: playwright não está instalado'); process.exit(process.env.NV_EXIGIR ? 1 : 0); }
const HTML = process.env.HTML || path.join(__dirname, '..', 'www/index.html');
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok     ' : 'FALHOU ') + m); if (!c) fail++; };
const MOCK = `(() => { const pend = new Map(JSON.parse(localStorage.getItem('mock-pend') || '[]')); const gxs = window.__gx = {}; window.__pend = pend; const save = () => localStorage.setItem('mock-pend', JSON.stringify([...pend]));
  const LN = { checkPermissions: async () => ({ display: 'granted' }), requestPermissions: async () => ({ display: 'granted' }), createChannel: async () => {}, addListener: async () => ({ remove() {} }), registerActionTypes: async () => {},
    schedule: async o => { o.notifications.forEach(x => pend.set(x.id, x)); save(); }, cancel: async o => { o.notifications.forEach(x => pend.delete(x.id)); save(); }, getPending: async () => ({ notifications: [...pend.values()] }),
    getDeliveredNotifications: async () => ({ notifications: [] }), removeDeliveredNotifications: async () => {}, checkExactNotificationSetting: async () => ({ exact_alarm: 'granted' }), areEnabled: async () => ({ value: true }) };
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { LocalNotifications: LN, GxPersist: { sync: async o => { gxs[o.cat] = o.items; }, drain: async () => ({ events: [] }) } } };
})();`;
(async () => {
  const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); fs.createReadStream(HTML).pipe(r); }); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const b = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'i109-')), { viewport: { width: 390, height: 800 } }), errs = []; await b.addInitScript(MOCK);
  let pg; const boot = async () => { if (pg) await pg.close(); pg = await b.newPage(); pg.on('pageerror', e => errs.push(e.message)); await pg.goto('http://127.0.0.1:' + srv.address().port + '/index.html'); await pg.waitForFunction(() => typeof S !== 'undefined' && S.irLive, null, { timeout: 30000 }); await pg.waitForTimeout(8000); };
  const state = () => pg.evaluate(() => ({ cfg: JSON.stringify(['chPhone', 'plan', 'bBasal', 'bHypo', 'postFast', 'quiet', 'hypo', 'ch'].map(k => alCfg()[k])), plan: [...__pend.values()].filter(x => /Lantus/.test(x.body)).length, phone: alPhoneOn() }));
  await boot();
  await pg.evaluate(async () => { S.plan.types = ['insulina']; S.plan.insulin = [Object.assign(plItem0({ name: 'Lantus', role: 'basal', times: ['23:50'], alarm: true, days: [], off: [] }), { id: 'BA' })];
    S.alerts = { ...alCfg(), plan: true, chPhone: true, postFast: false, quiet: false, hypo: false, ch: { 'plan:BA@23:50': { r: 10 } } }; await alSave(); await plSave(); });
  await pg.waitForTimeout(4000); const a = await state();
  await boot(); await boot(); let x = await state();
  ok(x.cfg === a.cfg, 'escolhas iguais depois de fechar e reabrir duas vezes');
  ok(x.phone && x.cfg.includes('"r":10'), 'notificações no celular e repetição continuam ligadas');
  /* a pessoa desligou por toque e depois restaurou uma cópia com a opção ligada */
  await pg.evaluate(async () => { localStorage.setItem('tb-chpref', JSON.stringify({ v: false, t: 1 })); S.alerts = { ...alCfg(), chPhone: false }; await alSave(); await applyBackupState({ alerts: { ...alCfg(), chPhone: true } }, true); });
  await boot(); x = await state(); ok(x.phone, 'restauração com "Notificações no celular" ligada continua ligada após reabrir');
  await pg.evaluate(async () => { await applyBackupState({ alerts: { ...alCfg(), chPhone: false } }, true); });
  await boot(); x = await state(); ok(!x.phone && x.plan === 0, 'restauração com a opção desligada continua desligada e sem agendamento');
  ok(!errs.length, 'sem erros na página ' + errs.slice(0, 2).join(' | '));
  await b.close(); srv.close(); process.exit(fail ? 1 : 0);
})();
