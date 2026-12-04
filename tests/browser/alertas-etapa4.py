"""Etapa 4 · cenários integrados da central de alertas (Chromium real + Android simulado por LocalNotifications falso).
Uso: python3 tests/browser/alertas-etapa4.py   (usa www/index.html já compilado; sem esperas acima de 10 s)
NÃO substitui validação em aparelho Android real."""
from playwright.sync_api import sync_playwright
import tempfile, os
URL = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', 'www', 'index.html'))
bad = 0
def ok(c, m):
    global bad; bad += (not c); print(('OK   ' if c else 'FALHA'), m)
FAKE = """(()=>{const KEY='__fp',pend=()=>JSON.parse(localStorage.getItem(KEY)||'{}'),sp=o=>localStorage.setItem(KEY,JSON.stringify(o));
 const LN={checkPermissions:async()=>({display:localStorage.getItem('__perm')||'granted'}),requestPermissions:async()=>({display:localStorage.getItem('__perm')||'granted'}),
 createChannel:async()=>{},registerActionTypes:async()=>{},checkExactNotificationSetting:async()=>({exact_alarm:'granted'}),addListener:()=>{},removeDeliveredNotifications:async()=>{},
 getPending:async()=>({notifications:Object.values(pend())}),cancel:async o=>{const p=pend();(o.notifications||[]).forEach(n=>delete p[n.id]);sp(p);},
 schedule:async o=>{if((localStorage.getItem('__perm')||'granted')!=='granted')return;const p=pend();o.notifications.forEach(n=>p[n.id]=n);sp(p);}};
 window.Capacitor={isNativePlatform:()=>true,getPlatform:()=>'android',Plugins:{LocalNotifications:LN,App:{addListener:()=>{}}}};})();"""
def boot(ctx):
    pg = ctx.new_page(); pg.errs = []; pg.on('pageerror', lambda e: pg.errs.append(str(e)))
    pg.add_init_script(FAKE); pg.goto(URL)
    pg.wait_for_function("typeof S!=='undefined' && S.irReady===true", timeout=20000)
    pg.evaluate("for(const i of ['tb-gate','tb-splash']){const e=document.getElementById(i);e&&e.remove();}")
    return pg
def pend(pg, wait=3500):
    pg.wait_for_timeout(wait)
    return sorted(int(x) for x in pg.evaluate("Object.keys(JSON.parse(localStorage.getItem('__fp')||'{}'))"))
def reopen(ctx, pg):
    pg.wait_for_timeout(400); pg.close(); return boot(ctx)
with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(tempfile.mkdtemp(), viewport={'width': 400, 'height': 860}, args=['--no-sandbox'])
    ctx.pages[0].close(); pg = boot(ctx)
    # 1 e 11: lembretes ligados agendam; reiniciar mantém sem duplicar
    pg.evaluate("""async()=>{S.alerts={...alCfg(),hypo:false,quiet:false};await alSave();await Store.put('meta',{id:'rem-active',value:{items:[{k:'jejum',t:'07:00',title:'Jejum'},{k:'jantar',t:'20:00',title:'Jantar'}],adv:0}});}""")
    pg = reopen(ctx, pg); a = pend(pg)
    ok(101 in a and 103 in a, '1: lembretes ligados foram agendados (%s)' % a)
    pg = reopen(ctx, pg); b = pend(pg)
    ok(b == a and len(set(b)) == len(b), '11: reiniciar/abrir de novo não duplica nem perde agendamentos')
    # 3: configuração permanece após reiniciar
    pg.evaluate("async()=>{S.alerts={...alCfg(),quiet:true,qFrom:'03:00',qTo:'04:00',plQuiet:true};await alSave();}")
    pg = reopen(ctx, pg)
    ok(pg.evaluate("alCfg().quiet===true&&alCfg().qFrom==='03:00'&&alCfg().plQuiet===true"), '3: alteração de configuração permanece após reiniciar')
    # 6: alterar horário não mantém o antigo
    pg.evaluate("async()=>{await Store.put('meta',{id:'rem-active',value:{items:[{k:'jejum',t:'08:15',title:'Jejum'},{k:'jantar',t:'20:00',title:'Jantar'}],adv:0}});tbRemResync();}")
    pg.wait_for_timeout(1500)
    n = pg.evaluate("(()=>{const o=JSON.parse(localStorage.getItem('__fp')||'{}');return {c:Object.keys(o).filter(k=>+k===101).length,on:o[101]&&o[101].schedule.on}})()")
    ok(n['c'] == 1 and n['on'] == {'hour': 8, 'minute': 15}, '6: horário alterado substitui o agendamento antigo (um só, 08:15)')
    # 8: silêncio noturno: lembrete dentro do silêncio não é agendado
    pg.evaluate("async()=>{await Store.put('meta',{id:'rem-active',value:{items:[{k:'jejum',t:'03:30',title:'Jejum'},{k:'jantar',t:'20:00',title:'Jantar'}],adv:0}});tbRemResync();}")
    pg.wait_for_timeout(1500)
    c = pend(pg, 200)
    ok(101 not in c and 103 in c, '8: lembrete dentro do silêncio noturno não toca; o de fora segue (%s)' % c)
    # 2: desativar remove
    pg.evaluate("async()=>{await Store.put('meta',{id:'rem-active',value:{items:[],adv:0}});tbRemResync();}")
    d = pend(pg, 1500)
    ok(101 not in d and 103 not in d, '2: lembrete desativado deixa de ser agendado (%s)' % d)
    # 9: alerta personalizado integrado: salva, sobrevive ao reinício, aparece na central e some ao excluir (o disparo é testado em ca-sim.py)
    pg.evaluate("async()=>{S.ca.rules.push(caClean({id:'etp4',name:'Teste etapa 4',on:true,trig:{k:'mark',mark:'perna'},when:{t:'meal',meal:'next',lead:0},freq:'daily',msg:'x'}));await caSave();caSync();}")
    pg = reopen(ctx, pg)
    e1 = pg.evaluate("S.ca.rules.some(r=>r.id==='etp4')")
    pg.evaluate("go('lembretes')"); pg.wait_for_timeout(400)
    e2 = 'Teste etapa 4' in pg.evaluate("document.getElementById('view').innerHTML")
    pg.evaluate("async()=>{S.ca.rules=S.ca.rules.filter(r=>r.id!=='etp4');await caSave();caSync();}")
    pg = reopen(ctx, pg)
    ok(e1 and e2 and not pg.evaluate("S.ca.rules.some(r=>r.id==='etp4')") and not pg.errs, '9: alerta personalizado persiste, aparece na central e some ao excluir (%s %s)' % (e1, e2))
    # 7: notificações e bolha juntas
    r = pg.evaluate("async()=>{S.alerts={...alCfg(),chPhone:true,chInapp:true};await alSave();acSetMode('bubble');return [alPhoneOn(),S.ac.mode]}")
    ok(r == [True, 'bubble'], '7: notificações do celular e bolha ligadas ao mesmo tempo')
    # 4 e 5: registrar aplicação resolve o lembrete; confirmar duas vezes não duplica
    pg.evaluate("""async()=>{const d=new Date(Date.now()-10*60000),hm=pad(d.getHours())+':'+pad(d.getMinutes());
      S.plan=plClean({types:['insulina'],insulin:[{id:'b1',name:'Lantus',role:'basal',times:[hm],alarm:true,dose:'10 Ui'}]});await plSave();
      irLoad(irClean({on:true,adopted:['b1'],items:[{id:'r1',itemId:'b1',type:'basal',time:hm,src:hm,on:true,name:'Lantus'}]},uid));await irSave();S.ins.basalTs=null;}""")
    r = pg.evaluate("(async()=>{const d=isoDate(new Date());await Promise.all([irConfirm('r1',d),irConfirm('r1',d)]);await irConfirm('r1',d);return [S.inslog.filter(x=>x.kind==='basal').length,irDueNow().length]})()")
    ok(r == [1, 0], '4/5: confirmação resolve o lembrete e três toques geram um único registro %s' % r)
    # 10: alerta crítico (reavaliação de hipoglicemia) continua agendado com canais desligados e silêncio noturno ligado
    pg.evaluate("localStorage.removeItem('__fp')")
    pg.evaluate("async()=>{S.alerts={...alCfg(),hypo:true,hypoMin:15,chPhone:false,chInapp:false,quiet:true,qFrom:'00:00',qTo:'23:59',plQuiet:true};await alSave();const rec={id:'etp4g',ts:Date.now()-60000,glucose:52,marks:[],date:isoDate(new Date()),time:HM(Date.now()-60000)};S.records.push(rec);await heOnSaved(rec);await hypoSyncNow();}")
    h = pend(pg, 1500)
    ok(201 in h, '10: reavaliação de hipoglicemia agendada mesmo com canais desligados e silêncio noturno (%s)' % h)
    pg.evaluate("S.records=S.records.filter(r=>r.id!=='etp4g')")
    # 12: permissão negada: nada agendado, configuração preservada, página abre sem erro
    pg.evaluate("async()=>{localStorage.setItem('__perm','denied');localStorage.removeItem('__fp');S.alerts={...alCfg(),quiet:false,chPhone:true,hypo:false};await alSave();await Store.put('meta',{id:'rem-active',value:{items:[{k:'jejum',t:'07:00',title:'Jejum'}],adv:0}});}")
    pg = reopen(ctx, pg); f = pend(pg, 3000)
    pg.evaluate("go('lembretes')"); pg.wait_for_timeout(500)
    txt = pg.evaluate("document.getElementById('view').innerText")
    ok(f == [] and 'Alertas e lembretes' in txt and pg.evaluate("alCfg().chPhone===true") and not pg.errs, '12: permissão negada: nada agendado, ajustes preservados, página abre sem erro (%s)' % pg.errs)
    pg.evaluate("localStorage.removeItem('__perm')")
    # unificação: sem rotas/atalhos antigos e a página tem uma única central
    pg.evaluate("go('lembretes')"); pg.wait_for_timeout(300)
    ok(pg.evaluate("[...document.querySelectorAll('[data-r]')].filter(e=>['insrem','alertasp'].includes(e.dataset.r)).length")==0, 'unificação: nenhum botão leva às telas antigas')
    ok('Alertas de segurança sempre ativos' not in txt or txt.count('Alertas de segurança') <= 2, 'visual: aviso de segurança não repete no topo')
    print('FALHAS:', bad); ctx.close()
raise SystemExit(1 if bad else 0)
