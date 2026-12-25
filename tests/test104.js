// test104: insulina suspensa ou removida de "Meu tratamento" não aparece em Alertas. App montado, Chromium, Android SIMULADO.
const path = require('path'), fs = require('fs'), os = require('os'), http = require('http');
let chromium; try { ({ chromium } = require('playwright')); }
catch (e) { console.log('test104: playwright não está instalado'); process.exit(process.env.NV_EXIGIR ? 1 : 0); }
const HTML = process.env.HTML || path.join(__dirname, '../www/index.html');
let fail = 0, n = 0; const ok = (c, m) => { n++; console.log((c ? 'ok     ' : 'FALHOU ') + m); if (!c) fail++; };
const MOCK = `(() => { const pend = new Map(); window.__pend = pend; window.__gx = {};
  const LN = { checkPermissions: async () => ({ display: 'granted' }), requestPermissions: async () => ({ display: 'granted' }), createChannel: async () => {}, addListener: async () => ({ remove() {} }), registerActionTypes: async () => {},
    schedule: async o => o.notifications.forEach(x => pend.set(x.id, x)), cancel: async o => o.notifications.forEach(x => pend.delete(x.id)), getPending: async () => ({ notifications: [...pend.values()] }),
    getDeliveredNotifications: async () => ({ notifications: [] }), removeDeliveredNotifications: async () => {}, checkExactNotificationSetting: async () => ({ exact_alarm: 'granted' }), areEnabled: async () => ({ value: true }) };
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { LocalNotifications: LN, GxPersist: { sync: async o => { __gx[o.cat] = o.items; }, drain: async () => ({ events: [] }) } } };
})();`;
(async () => {
  const srv = http.createServer((q, r) => { if (q.url.split('?')[0] !== '/index.html') { r.writeHead(404); return r.end(); } r.setHeader('content-type', 'text/html; charset=utf-8'); fs.createReadStream(HTML).pipe(r); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const URL_ = `http://127.0.0.1:${srv.address().port}/index.html`;
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'i104-')), { viewport: { width: 390, height: 800 } }), errs = [];
  await ctx.addInitScript(MOCK);
  let pg;
  const boot = async () => { if (pg) await pg.close(); pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message)); await pg.goto(URL_); await pg.waitForFunction(() => typeof S !== 'undefined' && S.irLive, null, { timeout: 30000 }); await pg.waitForTimeout(2500); };
  /* o que a pessoa vê em Alertas + o que fica agendado */
  const see = async () => { await pg.evaluate(() => { S.arG = { ins: true, med: true, pos: true, pers: true, out: true }; go('mais'); go('lembretes'); }); await pg.waitForTimeout(900);
    return pg.evaluate(() => { const list = document.getElementById('ar-list'), page = list.parentElement;
      return { list: list.textContent, page: page.textContent, ids: arNow().all.filter(a => a.src === 'ir' || a.src === 'pl').map(a => a.itemId), rows: arNow().all.filter(a => a.src === 'ir' || a.src === 'pl').map(a => a.id),
        notif: JSON.stringify([[...__pend.values()].map(x => [x.body, x.largeBody, x.extra]), __gx]), stored: S.ir.items.length }; }); };
  const HIDDEN = /Apidra|Bion/;
  await boot();
  await pg.evaluate(async () => {
    const ins = (id, name, t, paused) => Object.assign(plItem0({ name, role: 'rapida', times: [t], alarm: true, days: [], off: [], paused }), { id });
    S.plan.types = ['insulina']; S.plan.insulin = [ins('AP', 'Apidra', '07:10', true), ins('BI', 'Insulina Bion', '12:20', true), ins('AT', 'Fiasp', '19:30', false)];
    const rem = (id, itemId, name, time, flag) => irItem({ id, itemId, type: 'rapida', meal: 'almoco', time, src: time, on: !flag, name, flag: flag || '' }, () => id);
    /* vinculados + antigos: cadastro anterior da Apidra (id que não existe mais) e lembrete manual sem vínculo */
    S.ir.items = [rem('r1', 'AP', 'Apidra', '07:10'), rem('r2', 'BI', 'Insulina Bion', '12:20'), rem('r3', 'AT', 'Fiasp', '19:30'), rem('r4', 'antigo', 'Apidra', '08:40', 'removed'), rem('r5', '', 'Apidra', '09:50')];
    S.alerts = { ...alCfg(), plan: true }; await Store.put('meta', { id: 'plan', value: S.plan }); await Store.put('meta', { id: 'ins-rem', value: S.ir }); await Store.put('meta', { id: 'alerts', value: S.alerts });
  });
  const check = async (label) => { const s = await see();
    ok(!HIDDEN.test(s.list), `${label}: Apidra e Bion fora da lista`); ok(!/sem insulina no tratamento/i.test(s.page), `${label}: nenhum lembrete órfão`);
    ok(/Fiasp/.test(s.list), `${label}: insulina ativa continua`); ok(s.ids.every(i => i === 'AT') && s.rows.length >= 1, `${label}: só alertas da insulina ativa (${s.rows.join()})`);
    ok(!HIDDEN.test(s.notif) && !/07:10|12:20|08:40|09:50/.test(s.notif), `${label}: nada de suspensa/removida agendado`); return s; };
  await boot(); const s0 = await check('app reaberto'); ok(s0.stored === 5, 'lembretes guardados não são apagados');
  await boot(); await check('segunda reabertura');
  /* cópia/sincronização devolvendo dados antigos: regrava o lembrete antigo como LIGADO e sem marca, e reabre */
  await pg.evaluate(async () => { const m = await Store.get('meta', 'ins-rem'); m.value.items.forEach(r => { if (r.name === 'Apidra') { r.on = true; r.flag = ''; } }); await Store.put('meta', m); });
  await boot(); await check('dados antigos restaurados');
  /* reativação */
  await pg.evaluate(async () => { S.plan.insulin[0].paused = false; await plSave(); }); await pg.waitForTimeout(2500);
  let s = await see(); ok(/Apidra/.test(s.list) && s.rows.includes('ir:r1') && /07:10/.test(s.notif), 'Apidra reativada volta com o horário configurado e é agendada'); ok(!/Bion/.test(s.list) && !/08:40|09:50/.test(s.list), 'reativar não traz Bion nem lembretes antigos');
  await boot(); s = await see(); ok(s.rows.includes('ir:r1'), 'reativada continua após reabrir');
  /* remoção */
  await pg.evaluate(async () => { S.plan.insulin = S.plan.insulin.filter(x => x.id !== 'AP'); await plSave(); }); await pg.waitForTimeout(2500);
  s = await see(); ok(!/Apidra/.test(s.list) && !/sem insulina no tratamento/i.test(s.page) && !/07:10/.test(s.notif), 'removida: não aparece, nem como órfã, e deixa de ser agendada');
  ok(!errs.length, 'sem erros na página ' + errs.slice(0, 3).join(' | '));
  await ctx.close(); srv.close(); console.log(`test104: ${n - fail}/${n}`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
