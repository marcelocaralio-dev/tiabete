# Integração no app montado, com o Android simulado. Uso: GLUXO_PUBLICO=1 node scripts/build-web.js && python3 tests/reconhecimento-native.py
import asyncio, functools, http.server, os, threading, sys
from playwright.async_api import async_playwright
MOCK = r"""
window.__pend = new Map(); window.__removed = []; window.__gx = {}; window.__stop = [];
const LN = { checkPermissions: async () => ({ display: 'granted' }), requestPermissions: async () => ({ display: 'granted' }), createChannel: async () => {}, registerActionTypes: async () => {}, addListener: () => {},
  schedule: async o => { for (const n of o.notifications) __pend.set(n.id, n); }, cancel: async o => { for (const n of o.notifications) __pend.delete(n.id); },
  getPending: async () => ({ notifications: [...__pend.values()] }), getDeliveredNotifications: async () => ({ notifications: [] }),
  removeDeliveredNotifications: async o => { __removed.push(...o.notifications.map(n => n.id)); }, checkExactNotificationSetting: async () => ({ exact_alarm: 'granted' }), areEnabled: async () => ({ value: true }), listChannels: async () => ({ channels: [] }) };
window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { LocalNotifications: LN,
  GxPersist: { sync: async o => { __gx[o.cat] = o.items; __stop.push(...(o.stop || [])); }, drain: async () => ({ events: [] }) } } };
"""
async def main():
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory='www'); h.log_message = lambda *a: None
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8799), h); threading.Thread(target=srv.serve_forever, daemon=True).start()
    fails = 0
    def ok(c, m):
        nonlocal fails; print(('OK    ' if c else 'FALHA ') + m); fails += 0 if c else 1
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox']); pg = await b.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.add_init_script(MOCK); await pg.clock.install(time='2026-12-24T12:00:00'); await pg.goto('http://127.0.0.1:8799/index.html')
        await pg.clock.run_for(9000)
        ready = await pg.evaluate("!!(S.irReady && S.adReady && Store.persistent)"); ok(ready, 'app carregado')
        run = lambda js: pg.evaluate(js)
        async def settle():
            for _ in range(8): await pg.clock.run_for(1000); await asyncio.sleep(0.15)
        await run("""(async()=>{ S.plan.types=['insulina','medicoes']; S.plan.insulin=[{id:'A',name:'Insulina A',role:'rapida',times:['12:30'],alarm:true,days:[]}];
          S.plan.checks=[{id:'c',name:'Antes do almoço',times:['12:30'],alarm:true,days:[]}]; S.alerts={...alCfg(),plan:true};
          await Store.put('meta',{id:'plan',value:S.plan}); await Store.put('meta',{id:'alerts',value:S.alerts});
          S.ca.rules=[caClean({id:'r1',name:'Depois da baixa',trig:{k:'low',v:70},when:{t:'after',min:30},msg:'Meça de novo',done:'check'}), caClean({id:'r2',name:'Outro',trig:{k:'low',v:70},when:{t:'after',min:30},msg:'x'})]; await caSave(); gxResync(); })()""")
        await settle()
        planned = lambda: run("[...__pend.values()].filter(n=>n.id>=500000&&n.id<700000).length")
        ca = lambda: run("[...__pend.values()].filter(n=>n.id>=710000&&n.id<790000).length")
        base = await planned(); ok(base >= 2, 'tratamento agendado (%s)' % base)
        rec = "(async()=>{const d=isoDate(new Date()),r={id:'%s',date:d,time:'%s',ts:mkTs(d,'%s'),glucose:%d,context:'%s',meal:'almoco',source:'manual'};await Store.put('records',r);S.records.push(r);})()"
        await run(rec % ('low', '11:55', '11:55', 60, 'outro')); await settle()
        ok(await ca() == 2, 'dois alertas personalizados pendentes')
        await run(rec % ('pre', '11:59', '11:59', 110, 'antes')); await settle()
        ok(await planned() == base - 1, 'medição cancela só o aviso de medição')
        ok(len(await run("__gx.plan||[]")) == 1, 'ocorrência cumprida passa ao motor, sem repetição')
        ok(await run("(__gx.plan||[]).every(x=>x.min===0 && x.doneUntil>Date.now())"), 'só hoje é pulado')
        await run(rec % ('n', '12:00', '12:00', 100, 'outro')); await settle()
        ok(await ca() == 1, 'alerta com condição é cancelado; o sem condição continua')
        ok(await run("__stop.length>0 && __removed.some(i=>i>=710000)"), 'alerta personalizado: parada e remoção da bandeja')
        await run("logAdd('lunch', Date.now(), undefined, undefined, {insId:'B', name:'Insulina B'})"); await settle()
        ok(len(await run("__gx.plan||[]")) == 1, 'insulina diferente não conclui')
        await run("logAdd('lunch', Date.now()+1000, undefined, undefined, {insId:'A', name:'Insulina A'})"); await settle()
        ok(len(await run("__gx.plan||[]")) == 2 and await planned() == 0, 'insulina correta conclui')
        await run("document.dispatchEvent(new Event('visibilitychange'))"); await settle()
        ok(await planned() == 0 and await ca() == 1, 'retorno do segundo plano não duplica')
        await run("(async()=>{await Store.del('records','pre');S.records=S.records.filter(r=>r.id!=='pre');await Store.del('records','n');S.records=S.records.filter(r=>r.id!=='n');})()"); await settle()
        ok(await planned() == 1, 'exclusão devolve o aviso de medição')
        ok(not errs, 'sem erros na página %s' % errs[:3])
        await b.close()
    srv.shutdown(); sys.exit(1 if fails else 0)
asyncio.run(main())
