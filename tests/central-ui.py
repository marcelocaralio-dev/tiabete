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
    pg.evaluate("() => { S.arG = { pers: true }; render(); }"); pg.wait_for_timeout(300)
    gap = pg.evaluate("""() => [...document.querySelectorAll('.ar-gb')].filter(g => g.querySelector('.ar-ex .btn') && g.querySelector('.ar-c')).map(g => { const b = g.querySelector('.ar-ex .btn').getBoundingClientRect(), c = g.querySelector('.ar-rows').getBoundingClientRect(); return [Math.round(b.top - c.bottom), Math.round(b.width - c.width), Math.round(b.height)]; })""")
    ok(gap and all(t >= 8 and abs(w) <= 1 and h >= 34 for t, w, h in gap), f'botões no fim da lista: [espaço, diferença de largura, altura] {gap}')
    ok(not errors, 'sem erros de JavaScript: ' + '; '.join(errors[:3]))
sys.exit(1 if fails else 0)
