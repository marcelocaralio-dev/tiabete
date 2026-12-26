// test106: diagnóstico e "Refazer agendamento" (Mais → Notificações). App montado com Android SIMULADO: fila comum + alarme próprio.
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const ROOT = path.join(__dirname, '..'), HTML = process.env.HTML || path.join(ROOT, 'www/index.html');
let fail = 0, n = 0; const ok = (c, m) => { n++; console.log((c ? 'ok     ' : 'FALHOU ') + m); if (!c) fail++; };
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { console.log('test106: playwright não está instalado'); process.exit(process.env.NV_EXIGIR ? 1 : 0); }
const MOCK = `(() => { const load = k => new Map(JSON.parse(localStorage.getItem(k) || '[]')); const pend = load('mock-pend'), gx = load('mock-gx'); window.__pend = pend; window.__gx = gx; window.__M = { fail: false, delay: 0, calls: 0 };
  const save = () => { localStorage.setItem('mock-pend', JSON.stringify([...pend])); localStorage.setItem('mock-gx', JSON.stringify([...gx])); };
  const LN = { checkPermissions: async () => ({ display: 'granted' }), requestPermissions: async () => ({ display: 'granted' }), createChannel: async () => {}, addListener: async () => ({ remove() {} }), registerActionTypes: async () => {},
    schedule: async o => { if (__M.delay) await new Promise(r => setTimeout(r, __M.delay)); if (__M.fail) throw new Error('falha simulada'); __M.calls += o.notifications.length; o.notifications.forEach(x => pend.set(x.id, x)); save(); },
    cancel: async o => { o.notifications.forEach(x => pend.delete(x.id)); save(); }, getPending: async () => ({ notifications: [...pend.values()] }),
    getDeliveredNotifications: async () => ({ notifications: [] }), removeDeliveredNotifications: async () => {}, checkExactNotificationSetting: async () => ({ exact_alarm: 'granted' }), listChannels: async () => ({ channels: [] }) };
  const Gx = { sync: async o => { for (const [id, v] of gx) if (v === o.cat) gx.delete(id); (o.items || []).forEach(x => gx.set(x.id, o.cat)); save(); }, drain: async () => ({ events: [] }), status: async o => ({ armed: o.ids.filter(i => gx.has(i)), done: [] }) };
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { LocalNotifications: LN, GxPersist: Gx } };
})();`;
(async () => {
  const srv = http.createServer((q, r) => { if (q.url.split('?')[0] !== '/index.html') { r.writeHead(404); return r.end(); } r.setHeader('content-type', 'text/html; charset=utf-8'); fs.createReadStream(HTML).pipe(r); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const URL_ = `http://127.0.0.1:${srv.address().port}/index.html`;
  const bctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'i106-')), { viewport: { width: 390, height: 800 } }), errs = [];
  await bctx.addInitScript(MOCK);
  let pg;
  const boot = async () => { if (pg) await pg.close(); pg = await bctx.newPage(); pg.on('pageerror', e => errs.push(e.message)); await pg.goto(URL_); await pg.waitForFunction(() => typeof S !== 'undefined' && S.irLive, null, { timeout: 30000 }); await pg.waitForTimeout(8000); };
  const open = async () => { await pg.evaluate(() => apGoSec('diag')); await pg.waitForTimeout(3000); };
  const read = () => pg.evaluate(() => { const t = id => (document.getElementById(id) || {}).textContent || ''; const sched = x => { const m = /Agendamento: (?:só )?(\d+) de (\d+)/.exec(x); return m ? m[1] + '/' + m[2] : /nenhum lembrete ligado/.test(x) ? '0/0' : '?'; };
    return { a: sched(t('nt-diag')), b: sched(t('nt-diag')), quadros: document.querySelectorAll('#ir-status, #nt-diag').length, tb: t('nt-diag'), pend: __pend.size, gx: __gx.size, ids: [...__pend.keys(), ...__gx.keys()] }; });
  const data = () => pg.evaluate(() => JSON.stringify([S.plan.insulin, S.ir.items, S.alerts.ch || null, S.icsPref]));
  const tap = async (sel) => { await pg.evaluate(s => document.querySelector(s).click(), sel || '[data-act="nt-resync"], [data-act="ir-resync"]'); };
  const done = () => pg.waitForFunction(() => window.TB_RESYNC_MSG, null, { timeout: 30000 }).then(() => pg.waitForTimeout(800));
  const msg = () => pg.evaluate(() => window.TB_RESYNC_MSG);
  const resync = async () => { await pg.evaluate(() => { window.TB_RESYNC_MSG = ''; window.tbResyncAll(); }); await done(); };

  await boot();
  await pg.evaluate(async () => {
    const mk = (id, name, role, t) => Object.assign(plItem0({ name, role, times: [t], alarm: true, days: [], off: [] }), { id });
    S.plan.types = ['insulina']; S.plan.insulin = [mk('BA', 'Glargina', 'basal', '22:10'), mk('RA', 'Fiasp', 'rapida', '12:20')];
    S.ir.on = true; S.ir.items = [irItem({ id: 'b', itemId: 'BA', type: 'basal', time: '22:10', src: '22:10', name: 'Glargina' }, () => 'b'), irItem({ id: 'r', itemId: 'RA', type: 'rapida', time: '12:20', src: '12:20', name: 'Fiasp' }, () => 'r'), irItem({ id: 'off', itemId: 'RA', type: 'rapida', time: '18:40', src: '', name: 'Fiasp', on: false }, () => 'off')];
    S.ir.items[2].on = false; S.alerts = { ...alCfg(), plan: true }; await irSave(); await alSave(); await plSave();
  });
  await pg.waitForTimeout(3000); await open();
  let x = await read(); ok(x.quadros === 1 && /^(\d+)\/\1$/.test(x.a) && x.a !== '0/0', `1. um só quadro de diagnóstico, com a conta certa (${x.quadros} quadro, ${x.a})`);

  /* o caso da tela: dose de hoje confirmada (o aviso de hoje passa para o alarme próprio) */
  await pg.evaluate(async () => { const d = isoDate(new Date()); for (const r of S.ir.items) S.ir.state[irKey(d, r.id, r.time)] = 'done'; await irSave(); irSync(10); });
  await pg.waitForTimeout(3000); await open(); x = await read();
  ok(x.gx > 0 && x.a === x.b && /^(\d+)\/\1$/.test(x.a), `1. dose já confirmada hoje: sem "0 de N" nem contas diferentes (${x.a} e ${x.b}; alarme próprio: ${x.gx})`);
  const before = await data(), full = x.a, ids = x.ids.length;

  /* Android perde a fila (forçar parada) */
  await pg.evaluate(() => { __pend.clear(); __gx.clear(); window.TB_RESYNC_MSG = ''; }); await pg.evaluate(() => apGoSec('diag'));
  await pg.evaluate(() => render()); await pg.waitForTimeout(3000); x = await read();
  ok(x.a === x.b && x.a !== full && /falta: /.test(x.tb), `1. fila perdida aparece igual nos dois (${x.a} e ${x.b})`);
  await pg.evaluate(() => { __M.delay = 1500; __M.calls = 0; });
  await tap(); await pg.waitForTimeout(400);
  const busy = await pg.evaluate(() => ({ dis: [...document.querySelectorAll('[data-act$="-resync"]')].map(b => b.disabled + ' ' + b.textContent), msg: window.TB_RESYNC_MSG, same: window.tbResyncAll() === window.tbResyncAll() }));
  ok(busy.dis.length && busy.dis.every(s => s === 'true Refazendo o agendamento…') && !busy.msg, '3. durante a execução: botão desabilitado, "Refazendo…" e nenhuma mensagem de sucesso');
  ok(busy.same, '5. toques repetidos usam a mesma execução');
  await tap(); await tap(); await done(); x = await read(); let m = await msg();
  ok(x.a === full && x.b === full && x.ids.length === ids && new Set(x.ids).size === x.ids.length, `2. fila reconstruída sem duplicar (${x.a}, ${x.ids.length} ids)`);
  ok(/^Agendamento refeito: (\d+) de \1 /.test(m), '3. mensagem só depois de conferir no Android: ' + m);
  ok(x.tb.includes(m), '9. a tela mostra o resultado mais recente sem sair e voltar');
  ok(await data() === before, '8. lembretes, horários e preferências intactos');

  await pg.evaluate(async () => { S.ir.state = {}; await irSave(); }); await resync(); /* volta para a fila comum, onde a falha é simulada */
  await pg.evaluate(() => { __M.delay = 0; __M.fail = true; __pend.clear(); __gx.clear(); }); await resync(); m = await msg(); x = await read();
  ok(/^Não foi agendado: .*Lembretes de insulina|^Não foi agendado: .*Meu tratamento/.test(m) && /falha simulada/.test(m) && x.a === x.b && x.a !== full, '4. falha mostra categoria e motivo: ' + m);
  await pg.evaluate(() => { __M.fail = false; }); await resync(); x = await read();
  ok(x.a === full && x.b === full, '4. depois da falha, nova tentativa recupera');

  await pg.evaluate(() => { __pend.set(600999, { id: 600999, title: 'velho', body: '', schedule: {} }); __pend.set(IR_ID_MAX - 1, { id: IR_ID_MAX - 1, title: 'velho', body: '', schedule: {} }); }); await resync(); x = await read();
  ok(!x.ids.includes(await pg.evaluate(() => IR_ID_MAX - 1)) && x.a === full && x.b === full, '6. aviso antigo é cancelado e não entra na conta');
  ok(!(await pg.evaluate(() => JSON.stringify([...__pend.values()]).includes('18:40'))), '7. lembrete desativado não é agendado');

  await boot(); await open(); x = await read(); ok(x.a === x.b && x.a === full, `10. igual depois de reiniciar (${x.a} e ${x.b})`);

  await pg.evaluate(async () => { S.ir.on = false; S.plan.insulin.forEach(i => { i.paused = true; }); await irSave(); await plSave(); }); await pg.waitForTimeout(3000); await resync(); x = await read(); m = await msg();
  ok(x.a === x.b && x.a === '0/0' && /não há avisos ativos/.test(m), `sem avisos ativos, sem erro (${x.a} e ${x.b}): ${m}`);
  ok(!errs.length, 'sem erros de página ' + errs.join(' | '));
  await bctx.close(); srv.close(); console.log(`test106: ${n - fail}/${n}`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
