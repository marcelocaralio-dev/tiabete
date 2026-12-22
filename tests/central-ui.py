# Interface e agendamento no app montado (Chromium), com os plugins do Android SIMULADOS. Uso: python3 tests/central-ui.py (após o build:web)
import pathlib, sys
from playwright.sync_api import sync_playwright
HTML = pathlib.Path(__file__).resolve().parent.parent / 'www' / 'index.html'
STUB = """
window.__ln = new Map(); window.__gx = {}; window.__perm = 'granted';
const any = o => new Proxy(o, { get: (t, k) => k in t ? t[k] : (k === 'then' ? undefined : async () => ({})) });
const ln = any({ schedule: async o => { o.notifications.forEach(n => __ln.set(n.id, n)); return {}; }, cancel: async o => { o.notifications.forEach(n => __ln.delete(n.id)); },
  getPending: async () => ({ notifications: [...__ln.values()] }), getDeliveredNotifications: async () => ({ notifications: [] }),
  checkPermissions: async () => ({ display: __perm }), requestPermissions: async () => ({ display: __perm }), areEnabled: async () => ({ value: __perm === 'granted' }),
  checkExactNotificationSetting: async () => ({ exact_alarm: 'granted' }), addListener: () => ({}) });
const gx = any({ sync: async o => { __gx[o.cat] = o.items; }, drain: async () => ({ events: [] }) });
const P = { LocalNotifications: ln, GxPersist: gx };
window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', isPluginAvailable: n => n in P, Plugins: new Proxy(P, { get: (t, k) => t[k] || (t[k] = any({ addListener: () => ({}) })) }) };
"""
fails = 0
def ok(c, m):
    global fails; print(('ok: ' if c else 'FALHOU: ') + m); fails += 0 if c else 1
with sync_playwright() as p:
    pg = p.chromium.launch().new_page(viewport={'width': 390, 'height': 800})
    errors = []; pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.add_init_script(STUB)
    pg.route('https://localhost/**', lambda r: r.fulfill(path=str(HTML), content_type='text/html') if r.request.url.endswith('/') else r.fulfill(status=404))
    pg.goto('https://localhost/'); pg.wait_for_function('() => typeof S !== "undefined" && S.adReady && S.irReady', timeout=20000)
    pg.evaluate("""async () => { S.ca.rules = []; S.plan.types = ['insulina'];
      S.plan.checks = [{ id: 'c1', name: 'Glicemia em jejum', role: '', times: ['23:50'], days: [], off: [], dose: '', notes: '', alarm: true, paused: false, sug: false, gate: null }];
      await plSave(); go('lembretes'); }""")
    pg.wait_for_selector('.ar-g', state='attached'); pg.wait_for_timeout(1500); pg.evaluate("() => document.getElementById('tb-gate')?.remove()")
    ok(pg.locator('.ar-c').count() == 0 and pg.locator('[data-act="acc-all"]').count() == 0, 'categorias recolhidas e sem "Expandir tudo"')
    def grupos():
        for g in pg.locator('.ar-gh[aria-expanded="false"]').evaluate_all("l => l.map(e => e.dataset.id)"): pg.click(f'.ar-gh[data-id="{g}"]')
    grupos()
    ok(pg.locator('#ap-dia').count() == 0 and pg.evaluate("() => arNow().byId['rem:deitar'].group === 'med' && !arNow().groups.some(g => g.id === 'dia')"), 'lembrete "ao deitar" dentro de Glicemia e medições; sem o card Lembretes diários')
    ok(pg.locator('.ar-b').count() == 0, '17. cards recolhidos por padrão')
    plan = '[data-ar-row="pl:c1@23:50"]'
    pg.click(plan + ' .ar-h'); ok(pg.locator('.ar-b').count() == 1, '18. expande individualmente')
    pg.click('[data-ar-row="post:fast"] .ar-h'); ok(pg.locator('.ar-b').count() == 1 and pg.locator(plan + ' .ar-b').count() == 0, '19. abrir outro recolhe o anterior')
    pg.click(plan + ' .ar-h')
    sync = "async () => { window.gxResync(); await new Promise(r => setTimeout(r, 1500)); }"
    state = "() => ({ ln: [...__ln.values()].filter(n => /jejum/i.test(n.body + n.title + JSON.stringify(n.extra || {}))).length, gx: (__gx.plan || []).length, ch: (S.alerts.ch || {})['plan:c1@23:50'] || {} })"
    def setch(kind, on):
        box = pg.locator(plan + f' [data-ar="{kind}"]')
        if box.is_checked() != on: box.click()
        pg.wait_for_timeout(300)
    for b, ph in [(True, False), (False, True), (True, True), (False, False)]:
        setch('ch-b', b); setch('ch-p', ph); pg.evaluate(sync); s = pg.evaluate(state)
        bubble = pg.evaluate("() => arBubbleOk({ src: 'plano', occ: 'pl:2026-01-01|c1@23:50' })")
        ok(bubble == b and (s['ln'] > 0) == ph, f'6–9. bolha={b} celular={ph}: entrega na bolha={bubble}, notificações agendadas={s["ln"]}')
    setch('ch-b', True); setch('ch-p', True)
    before = pg.evaluate(state)['ch']
    pg.evaluate("async () => { S.alerts.chPhone = false; await alSave(); }"); pg.evaluate(sync); off = pg.evaluate(state)
    ok(off['ln'] == 0 and off['ch'] == before, '10. canal geral desligado: nada agendado, escolha mantida')
    pg.evaluate("async () => { S.alerts.chPhone = true; await alSave(); }"); pg.evaluate(sync); ok(pg.evaluate(state)['ln'] > 0, '11. religar restaura')
    pg.evaluate("() => { __perm = 'denied'; }"); pg.evaluate(sync); ok(pg.evaluate(state)['ch'] == before, '12. sem permissão a preferência não muda')
    pg.evaluate("() => { __perm = 'granted'; }")
    pg.locator(plan + ' [data-ar="ps-on"]').click(); pg.wait_for_timeout(2000); s = pg.evaluate(state)
    ok(s['gx'] == 1 and s['ln'] == 0 and s['ch'].get('r') == 5, '16. com repetição: um agendamento só (motor persistente), sem notificação duplicada')
    setch('ch-p', False); pg.evaluate(sync); s = pg.evaluate(state); ok(s['gx'] == 0 and s['ch'].get('r') == 5, '15. desligar o celular para a repetição e guarda o intervalo')
    pg.click('[data-ar-row="cfg:rewards"] .ar-h'); ok(pg.locator('[data-ar-row="cfg:rewards"] [data-ar="ch-p"]').is_disabled(), 'aviso sem notificação Android: controle explicado e bloqueado')
    pg.click(plan + ' .ar-h')
    pg.wait_for_timeout(300)
    sw = pg.evaluate("""() => [...document.querySelectorAll('.ap-ch input.swt, .ar-line input.swt')].filter(i => i.checked && !i.disabled).map(i => getComputedStyle(i).backgroundColor !== getComputedStyle(i, '::before').backgroundColor && getComputedStyle(i, '::before').transform !== 'none')""")
    ok(len(sw) >= 2 and all(sw), f'interruptor ligado: círculo distinto do trilho e à direita ({len(sw)} conferidos)')
    for w in (320, 360, 412):
        pg.set_viewport_size({'width': w, 'height': 800}); pg.wait_for_timeout(200)
        r = pg.evaluate("""() => { const q = s => [...document.querySelectorAll(s)];
          const ch = q('.ap-ch').map(c => { const b = c.getBoundingClientRect(), l = c.querySelector('.al-l'), i = l.querySelector('input').getBoundingClientRect(), t = l.querySelector('span').getBoundingClientRect();
            return { left: t.left - b.left, right: b.right - i.right, mid: Math.abs((i.top + i.bottom) / 2 - (t.top + t.bottom) / 2), h: Math.round(b.height), x: Math.round(t.left) }; });
          const out = q('.ar-c, .ar-b *, .ap-ch *').filter(e => e.getBoundingClientRect().right > innerWidth + 1).length;
          return { ch, out, scroll: document.documentElement.scrollWidth - innerWidth }; }""")
        c = r['ch']
        ok(len(c) == 3 and all(x['left'] >= 11 and x['right'] >= 11 and x['mid'] <= 2 for x in c) and len({x['x'] for x in c}) == 1, f'20. {w}px: margens {[(round(x["left"]), round(x["right"])) for x in c]}, centralizados, alturas {[x["h"] for x in c]}, desvio {[round(x["mid"],1) for x in c]}, texto em {[round(x["x"]) for x in c]}')
        ok(r['out'] == 0 and r['scroll'] <= 0, f'21/22. {w}px: sem corte nem rolagem horizontal')
    pg.evaluate("""async () => { localStorage.setItem('gx-persist', JSON.stringify({ 'plan:c1@23:50': 7, 'ca:z1': 15 })); S.alerts.ch = {};
      S.arG = {}; S.ca.rules = [{ id: 'z1', name: 'Beber água', on: true, freq: 'daily', trig: { k: 'mark', mark: 'perna' }, when: { t: 'time', time: '23:40' } }]; await arLive(true); }""")
    pg.wait_for_timeout(2500)
    m = pg.evaluate("() => ({ ch: S.alerts.ch, old: localStorage.getItem('gx-persist'), ca: !!arNow().byId['ca:z1'] })")
    ok(m['ch']['plan:c1@23:50']['r'] == 7 and m['ch']['ca:z1']['r'] == 15 and m['old'] is None, '23. intervalos antigos migrados para o registro único')
    pg.evaluate("async () => { await arChPut('ca:z1', { b: 0 }); }")
    ok(pg.evaluate("async () => ((await Store.get('meta', 'alerts')).value.ch['ca:z1'] || {}).b === 0"), 'preferência por alerta realmente gravada no banco')
    ok(m['ca'], '24. alerta personalizado continua na lista')
    ok(pg.evaluate("() => ['bHypo', 'bHyper', 'hypo'].every(k => !!document.querySelector('[data-k=' + k + ']')) && arBubbleOk({ src: 'hipo', occ: '', text: '' })"), '25. alertas de segurança sem filtro por alerta')
    pg.evaluate("async () => { S.arG = {}; S.icsPref = { _v: 2, jejum: { on: true, t: '07:00' }, almoco: { on: true, t: '11:45' } }; await arChPut('plan:c1@23:50', { p: 1, r: 0 }); await msPut('ics-pref', S.icsPref); await msPut('rem-active', true); await arLive(true); window.gxResync(); }"); pg.wait_for_timeout(3000)
    n = pg.evaluate("() => ({ ln: [...__ln.values()].filter(n => /jejum/i.test(n.body + n.title + JSON.stringify(n.extra || {}))).map(n => n.id), pref: S.icsPref.jejum, active: arDailyActive(S.icsPref, icsDefault, S.plan, S.ir).map(d => d.k) })")
    ok(n['pref'].get('into') and 'jejum' not in n['active'] and len(n['ln']) == 1, f'agendador: lembrete diário de jejum absorvido, notificações de jejum = {n["ln"]}')
    # ---- telas estreitas: cabeçalhos dos cards com nomes longos ----
    pg.evaluate("""async () => { S.plan.checks[0].name = 'Glicemia pré prandial do almoço com nome muito longo para testar a quebra'; await plSave(); S.arG = { med: true, ins: true, pers: true }; S.arOpen = null; render(); }""")
    pg.wait_for_timeout(500)
    for w in (320, 340, 360):
        pg.set_viewport_size({'width': w, 'height': 800}); pg.wait_for_timeout(250)
        r = pg.evaluate("""() => { const hs = [...document.querySelectorAll('.ar-h')], bad = [];
          const rows = hs.map(h => { const b = h.getBoundingClientRect(), n = h.querySelector('.ar-n').getBoundingClientRect(), t = h.querySelector('.ar-t'), c = h.querySelector('.ap-chip').getBoundingClientRect(), x = h.querySelector('.ar-x').getBoundingClientRect(), tr = t && t.getBoundingClientRect();
            const hit = (a, z) => a && z && a.left < z.right - 0.5 && z.left < a.right - 0.5 && a.top < z.bottom - 0.5 && z.top < a.bottom - 0.5;
            if (hit(n, c) || hit(n, tr) || hit(tr, c) || hit(c, x) || c.right > b.right + 0.5 || x.right > b.right + 0.5 || n.left < b.left) bad.push(h.querySelector('.ar-n').textContent);
            return { arrow: Math.round(x.right), chip: Math.round(c.right), card: Math.round(b.right), h: Math.round(b.height), mid: Math.abs((x.top + x.bottom) / 2 - (b.top + b.bottom) / 2) }; });
          return { rows, bad, scroll: document.documentElement.scrollWidth - innerWidth, empty: [...document.querySelectorAll('.ar-g')].filter(g => !g.querySelector('.ar-gh .ap-chip') && !g.querySelector('.ar-ex')).length }; }""")
        arrows = {x['arrow'] for x in r['rows']}; chips = {x['chip'] for x in r['rows']}
        ok(len(r['rows']) >= 5 and not r['bad'] and len(arrows) == 1 and len(chips) == 1 and r['scroll'] <= 0, f'{w}px: cabeçalhos sem sobreposição, setas e status alinhados (alturas {sorted({x["h"] for x in r["rows"]})}), sem rolagem lateral {r["bad"]}')
        ok(all(x['mid'] <= 2 for x in r['rows']) and r['empty'] == 0, f'{w}px: seta centralizada e nenhuma categoria vazia sem função')
    pg.evaluate("() => { S.arOpen = 'pl:c1@23:50'; render(); }"); pg.wait_for_timeout(300)
    pg.click('.ar-gh[data-id="med"]'); pg.click('.ar-gh[data-id="med"]'); pg.wait_for_timeout(200)
    ok(pg.locator('[data-ar-row="pl:c1@23:50"] .ar-b').count() == 1, 'recolher e reabrir a categoria mantém o alerta que estava aberto')
    pg.evaluate("""async () => { S.icsPref = { _v: 2 }; await msPut('ics-pref', S.icsPref); S.plan.checks[0].days = [1, 3]; S.plan.checks[0].off = []; await plSave();
      S.alerts = { ...S.alerts, rp: {}, ch: { ...(S.alerts.ch || {}), 'plan:c1@23:50': { p: 1, b: 1, r: 5, d: [6] } } }; await alSave(); window.gxResync(); }"""); pg.wait_for_timeout(2500)
    g = pg.evaluate("() => ({ gx: (__gx.plan || []).map(i => ({ ref: i.ref, days: i.days })), row: arNow().byId['pl:c1@23:50'].days, txt: arNow().byId['pl:c1@23:50'].daysTxt })")
    ok(g['gx'] and g['gx'][0]['days'] == 74 and g['row'] == [1, 3, 6], f'8/9. dias exibidos {g["txt"]} = dias enviados ao agendador (máscara {g["gx"][0]["days"] if g["gx"] else None} = dias 1, 3 e 6)')
    pg.evaluate("() => { S.arG = { pers: true }; render(); }"); pg.wait_for_timeout(300)
    gap = pg.evaluate("""() => [...document.querySelectorAll('.ar-gb')].filter(g => g.querySelector('.ar-ex .btn') && g.querySelector('.ar-c')).map(g => { const b = g.querySelector('.ar-ex .btn').getBoundingClientRect(), c = g.querySelector('.ar-rows').getBoundingClientRect(); return [Math.round(b.top - c.bottom), Math.round(b.width - c.width), Math.round(b.height)]; })""")
    ok(gap and all(t >= 8 and abs(w) <= 1 and h >= 34 for t, w, h in gap), f'botões no fim da lista: [espaço, diferença de largura, altura] {gap}')
    # ================= edição de dias herdados (tratamento seg–sex; sáb e dom herdados) =================
    ID = 'pl:c1@06:50'; ROW = f'[data-ar-row="{ID}"]'
    def boot():
        pg.wait_for_function('() => typeof S !== "undefined" && S.adReady && S.irReady', timeout=20000); pg.wait_for_timeout(1500)
        pg.evaluate("() => document.getElementById('tb-gate')?.remove()")
    def abrir():
        pg.evaluate("(id) => { S.arG = { med: true }; S.arOpen = id; go('lembretes'); render(); }", ID); pg.wait_for_selector(ROW + ' .ar-b', timeout=8000)
    pg.evaluate("""async () => { S.plan.checks = [{ id: 'c1', name: 'Glicemia em jejum', role: '', times: ['06:50'], days: [1, 2, 3, 4, 5], off: [], dose: '', notes: '', alarm: true, paused: false, sug: false, gate: null }]; await plSave();
      S.alerts = { ...S.alerts, rp: {}, ch: { 'plan:c1@06:50': { p: 1, b: 1, r: 5 } }, slots: {} }; await alSave();
      S.icsPref = { _v: 2, jejum: { on: true, t: '07:00' } }; await msPut('ics-pref', S.icsPref); await msPut('rem-active', true); await arLive(true); }"""); pg.wait_for_timeout(1500)
    abrir()
    st = "() => { const it = S.plan.checks[0], c = (S.alerts.ch || {})['plan:c1@06:50'] || {}, a = arNow().byId['pl:c1@06:50']; return { item: it.days, d: c.d || [], x: c.x || 0, days: a.days, txt: a.daysTxt, rp: S.alerts.rp || {} }; }"
    s0 = pg.evaluate(st); ok(s0['d'] == [0, 6] and s0['days'] == [] and s0['item'] == [1, 2, 3, 4, 5], f'dias herdados prontos: tratamento {s0["item"]}, herdados {s0["d"]}, exibido {s0["txt"]}')
    for d in (1, 2, 3, 4, 5, 0):
        pg.locator(ROW + f' [data-ar="day"][data-d="{d}"]').uncheck(); pg.wait_for_timeout(450)
    s1 = pg.evaluate(st)
    marc = pg.evaluate("(r) => [...document.querySelectorAll(r + ' [data-ar=day]')].filter(x => x.checked).map(x => +x.dataset.d)", ROW)
    ok(s1['d'] == [6] and s1['x'] == 1 and s1['days'] == [6] and marc == [6], f'principal: só sábado foi salvo (herdados {s1["d"]}, só-herdados {s1["x"]}, exibido {s1["txt"]}, marcados {marc})')
    ok(s1['item'] == [1, 2, 3, 4, 5], '6. dias originais do tratamento intactos')
    pg.evaluate("() => window.gxResync()"); pg.wait_for_timeout(2500)
    occ = pg.evaluate("""() => { const has = day => planAlarms(day).some(a => a.key === 'c1@06:50'), why = day => plOccStatus('pl:' + day + '|c1@06:50', Date.now()).why;
      return { sat: has('2026-12-26'), mon: has('2026-12-28'), monWhy: why('2026-12-28'), satWhy: why('2026-12-26'), mask: ((__gx.plan || [])[0] || {}).days, ln: [...__ln.values()].filter(n => /jejum/i.test(n.body + n.title)).length }; }""")
    ok(occ['sat'] and not occ['mon'] and occ['monWhy'] == 'dia' and occ['satWhy'] != 'dia', f'8. ocorrências: sábado avisa, segunda não ({occ})')
    ok(occ['mask'] == 64, f'9. máscara enviada ao agendador Android: {occ["mask"]} (sábado = 64)')
    pg.reload(); boot(); abrir()
    s2 = pg.evaluate(st); marc2 = pg.evaluate("(r) => [...document.querySelectorAll(r + ' [data-ar=day]')].filter(x => x.checked).map(x => +x.dataset.d)", ROW)
    ok(s2['d'] == [6] and s2['x'] == 1 and s2['days'] == [6] and marc2 == [6] and s2['item'] == [1, 2, 3, 4, 5], '7. persistência: depois de reabrir o app continua só sábado')
    pg.evaluate("() => window.gxResync()"); pg.wait_for_timeout(2500); ok(pg.evaluate("() => ((__gx.plan || [])[0] || {}).days") == 64, '7/9. máscara 64 também após reabrir')
    cen = [('1. só dias originais [seg, qua]', [1, 3], [1, 3], [], 0, 10), ('2. só dias herdados [sáb]', [6], [6], [6], 1, 64),
           ('3. originais + herdado [seg, qua, sáb]', [1, 3, 6], [1, 3, 6], [6], 0, 74), ('4. remover o herdado [seg, qua]', [1, 3], [1, 3], [], 0, 10),
           ('5. um único herdado [dom]', [0], [0], [0], 1, 1), ('3b. originais + dois herdados [ter, dom, sáb]', [2, 0, 6], [0, 2, 6], [0, 6], 0, 69)]
    for nome, sel, dias, d, x, mask in cen:
        r = pg.evaluate("async (sel) => { const ok = await arSetDays(arNow().byId['pl:c1@06:50'], sel); await new Promise(z => setTimeout(z, 300)); window.gxResync(); await new Promise(z => setTimeout(z, 1800)); const s = (" + st + ")(); return { ok, ...s, mask: ((__gx.plan || [])[0] || {}).days }; }", sel)
        ok(r['ok'] and r['days'] == dias and r['d'] == d and r['x'] == x and r['mask'] == mask and r['item'] == [1, 2, 3, 4, 5], f'{nome}: exibido {r["days"]}, herdados {r["d"]}, só-herdados {r["x"]}, máscara {r["mask"]}, tratamento {r["item"]}')
    rej = pg.evaluate("async () => { const antes = JSON.stringify((await Store.get('meta', 'alerts')).value); const ok = await arSetDays(arNow().byId['pl:c1@06:50'], []); return { ok, igual: antes === JSON.stringify((await Store.get('meta', 'alerts')).value) }; }")
    ok(rej['ok'] is False and rej['igual'], 'seleção vazia é recusada sem alterar nada')
    idem = pg.evaluate("async () => { const f = async () => JSON.stringify((await Store.get('meta', 'alerts')).value); await arSetDays(arNow().byId['pl:c1@06:50'], [6]); const a = await f(); await arSetDays(arNow().byId['pl:c1@06:50'], [6]); await arLive(true); const b = await f(); return a === b; }")
    ok(idem, '10. salvar a mesma seleção de novo (e reconciliar) não altera o registro')
    ok(not errors, 'sem erros de JavaScript: ' + '; '.join(errors[:3]))
sys.exit(1 if fails else 0)
