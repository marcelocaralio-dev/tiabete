/* ================= Lembretes de insulina · camada Android (PROMPT 22) =================
   Notificações locais do sistema (Capacitor LocalNotifications + AlarmManager): tocam com o app fechado, em segundo plano,
   aparecem na tela de bloqueio (conforme o aparelho) e são restauradas pelo Android após reiniciar.
   O app só confere/refaz os agendamentos (ids estáveis, sem duplicar) ao abrir, voltar do segundo plano, mudar o tratamento,
   mudar o fuso horário ou depois de uma reinicialização. A confirmação da aplicação só acontece por escolha explícita da pessoa. */
if (typeof NATIVE !== 'undefined' && NATIVE) (function () {
  const LN = () => capP('LocalNotifications'), TBS = () => capP('TbSettings');
  const CH = 'insrem', AT = 'TB_INSREM', SIG_KEY = 'tb-ir-sig';
  let busy = false, again = false, force = false, setupDone = false, unkTries = 0;
  const sigs = () => { try { return JSON.parse(localStorage.getItem(SIG_KEY) || '{}') || {}; } catch (e) { return {}; } };
  const saveSigs = o => { try { localStorage.setItem(SIG_KEY, JSON.stringify(o)); } catch (e) { } };
  /* Falha ao LER a permissão (ponte do Android ainda não pronta na abertura) não é "negada": tenta de novo e, se continuar falhando, devolve 'unknown'. */
  async function permission() {
    const ln = LN(); if (!ln) return 'denied';
    for (let i = 0; i < 3; i++) {
      try { const p = (await ln.checkPermissions()).display; return p === 'granted' ? 'granted' : p === 'denied' ? 'denied' : 'prompt'; } catch (e) { await new Promise(r => setTimeout(r, 400 * (i + 1))); }
    }
    return 'unknown';
  }
  async function setup() {
    if (setupDone) return; const ln = LN(); if (!ln) return;
    try { await ln.createChannel({ id: CH, name: 'Lembretes de insulina', description: 'Avisos de aplicação de insulina basal e rápida', importance: 4, visibility: 1, vibration: true }); } catch (e) { }
    try { await ln.registerActionTypes({ types: [{ id: AT, actions: [{ id: 'confirm', title: 'Já apliquei' }, { id: 'snooze', title: 'Adiar' }, { id: 'open', title: 'Abrir tratamento' }] }] }); } catch (e) { }
    setupDone = true;
  }
  async function status() {
    const st = { perm: 'denied', sys: null, blocked: [], exact: 'na', battery: null, pending: 0, want: 0, at: Date.now() }, ln = LN(); if (!ln) return st;
    st.perm = 'unknown'; /* só vira concedida/negada/pendente quando a leitura do Android funcionar */
    /* leitura real do Android (permissão, bloqueio do sistema e dos canais, horário exato, bateria): a mesma do diagnóstico geral */
    try { const d = typeof window.TB_DIAG_RAW === 'function' ? await window.TB_DIAG_RAW() : null; if (d) { st.perm = d.perm; st.sys = d.sysEnabled; st.blocked = d.blocked; st.exact = d.exact; st.battery = d.battery; } } catch (e) { }
    try { st.pending = ((await ln.getPending()).notifications || []).filter(n => n.id >= IR_ID_MIN && n.id < IR_ID_MAX).length; } catch (e) { }
    try { const now = Date.now(); const c = window.gxPersistCfg ? window.gxPersistCfg() : {}, ln2 = n => !c['ir:' + n.extra.rid] && window.arPhone('ir:' + n.extra.rid); st.want = S.ir.on && alPhoneOn() ? irNotifPlan(S.ir, S.plan, { quiet: t => plQuietAt(t) }).filter(ln2).length + irSnoozes(S.ir, S.plan, now).filter(ln2).length : 0; } catch (e) { }
    return st;
  }
  /* Refaz o que falta, cancela o que sobrou e nunca agenda o mesmo aviso duas vezes (ids estáveis + assinatura) */
  async function syncOnce() {
    const ln = LN(); if (!ln || !S.irReady || !Store.persistent || !Store.metaOk) return; /* sem o banco real, nada é cancelado nem refeito */
    const now = Date.now(), on = S.ir.on && alPhoneOn(), gx = window.gxApply ? await window.gxApply() : null, cfg = gx ? window.gxPersistCfg() : {}, per = n => cfg['ir:' + n.extra.rid];
    const phone = n => window.arPhone('ir:' + n.extra.rid);
    let want = on ? irNotifPlan(S.ir, S.plan, { quiet: t => plQuietAt(t) }).filter(phone) : [], snz = on ? irSnoozes(S.ir, S.plan, now).filter(phone) : [];
    if (gx) {
      const day = isoDate(new Date()), mt = irMatched(S.ir, S.plan, now, ocAppLogs()), snzOf = new Map(snz.map(n => [n.extra.rid, n.at]));
      const done = n => { const key = irKey(day, n.extra.rid, n.extra.time), st = S.ir.state[key]; return st === 'done' || st === 'ignored' || !!mt[irOccId(key)]; };
      const eng = n => !!per(n) || done(n);
      const gone = want.filter(done).map(n => ({ id: n.nid })); if (gone.length) { try { await ln.removeDeliveredNotifications({ notifications: gone }); } catch (e) { } }
      await gx.sync({ cat: 'ir', items: want.filter(eng).map(n => { const key = irKey(day, n.extra.rid, n.extra.time), st = S.ir.state[key]; const r = irById(n.extra.rid), name = irName(r);
        return { rec: { occ: irOccId(irKey('{day}', r.id, r.time)), kind: irLogKind(r), name, insulin: name, insId: r.itemId || '', rem: r.id, sched: r.time, src: 'lembrete' }, id: n.nid, ref: 'ir:' + n.extra.rid, title: n.title, body: n.body, hour: n.hour, minute: n.minute, days: n.weekday ? 1 << (n.weekday - 1) : 127, min: per(n) || 0, doneUntil: done(n) ? new Date().setHours(23, 59, 59, 999) : 0, snooze: done(n) ? 0 : snzOf.get(n.extra.rid) || 0 }; }) });
      want = want.filter(n => !eng(n)); snz = snz.filter(n => !eng(n));
    }
    const all = want.map(n => ({ ...n, snooze: false })).concat(snz.map(n => ({ ...n, snooze: true }))), wantIds = new Set(all.map(n => n.nid));
    let pend = []; try { pend = (await ln.getPending()).notifications || []; } catch (e) { }
    if (window.TB_EXPECT) window.TB_EXPECT.ir = all.map(n => ({ id: n.nid, at: n.snooze ? n.at : 0 }));
    const pendIds = new Set(pend.map(n => n.id)), live = window.tbLiveAlarms ? await window.tbLiveAlarms(all.map(n => n.nid)) : null, stale = pend.filter(n => n.id >= IR_ID_MIN && n.id < IR_ID_MAX && !wantIds.has(n.id)).map(n => ({ id: n.id }));
    if (stale.length) { try { await ln.cancel({ notifications: stale }); } catch (e) { } }
    const perm = all.length ? await permission() : 'none';
    if (perm !== 'unknown') unkTries = 0;
    if (perm === 'granted') {
      await setup();
      const old = force ? {} : sigs(), next = {}, todo = [];
      for (const n of all) {
        const sig = JSON.stringify([n.title, n.body, n.snooze ? n.at : [n.weekday, n.hour, n.minute]]); next[n.nid] = sig;
        if (old[n.nid] === sig && pendIds.has(n.nid) && (!live || live.has(n.nid))) continue; /* só vale se o alarme existe de verdade no Android */
        const schedule = n.snooze ? { at: new Date(n.at), allowWhileIdle: true } : { on: n.weekday ? { weekday: n.weekday, hour: n.hour, minute: n.minute } : { hour: n.hour, minute: n.minute }, allowWhileIdle: true };
        todo.push({ id: n.nid, title: n.title, body: n.body, largeBody: n.largeBody, channelId: CH, actionTypeId: AT, extra: n.extra, schedule });
      }
      if (todo.length) await (window.tbLnSchedule || (l => ln.schedule({ notifications: l })))(todo);
      saveSigs(next);
    } else if (perm === 'unknown' && unkTries < 6) { unkTries++; setTimeout(() => { sync(); }, 5000); /* leitura falhou: mantém o que já está agendado e tenta de novo */ }
    else saveSigs({});
    force = false;
  }
  async function sync() {
    if (busy) { again = true; return; } busy = true;
    try { do { again = false; try { await syncOnce(); } catch (e) { console.error(e); } } while (again); }
    finally { busy = false; }
    try { window.TB_IR_ST = await status(); if (typeof irStatusRefresh === 'function') irStatusRefresh(); } catch (e) { }
  }
  async function request() {
    const ln = LN(); if (!ln) return false;
    let p = (await ln.checkPermissions()).display; if (p !== 'granted') p = (await ln.requestPermissions()).display;
    return p === 'granted';
  }
  const guide = m => { try { toast(m); } catch (e) { } };
  window.TB_IR_NATIVE = {
    sync: f => { if (f) force = true; return sync(); },
    status, request,
    /* tira da bandeja os avisos já entregues deste lembrete (o agendamento recorrente não é mexido) */
    clear: async (rid, idm) => {
      const ln = LN(); if (!ln) return; const ids = idm || irIdMap(S.ir), list = [0, 1, 2, 3, 4, 5, 6, 'a', 'z'].map(w => ids[rid + '#' + w]).filter(Boolean).map(id => ({ id }));
      try { if (list.length) await ln.removeDeliveredNotifications({ notifications: list }); } catch (e) { }
    },
    openSettings: async () => { const t = TBS(); try { if (t) { await t.openNotifications(); return; } } catch (e) { } guide('Abra Configurações do Android → Apps → GLUXO → Notificações e ative.'); },
    openExact: async () => { const t = TBS(); try { if (t) { await t.openExactAlarms(); return; } } catch (e) { } try { await LN().changeExactNotificationSetting(); } catch (e) { guide('Neste Android não é preciso permitir horários exatos.'); } },
    openBattery: async () => { const t = TBS(); try { if (t) { await t.openBattery(); return; } } catch (e) { } guide('Abra Configurações do Android → Apps → GLUXO → Bateria e escolha “Sem restrições”.'); },
    /* teste único e identificado (TESTE · GLUXO), com id e canal próprios: não toca em nenhum lembrete real e sai da bandeja sozinho */
    test: async () => typeof window.TB_NOTIF_TEST === 'function' && (await window.TB_NOTIF_TEST()) === 'ok'
  };
  /* toque na notificação ou num dos botões: fica na fila até o app terminar de carregar */
  try {
    const l = LN(); if (l && l.addListener) l.addListener('localNotificationActionPerformed', ev => {
      const x = ev && ev.notification && ev.notification.extra; if (!x || x.kind !== 'insrem') return;
      if (S.irLive && typeof irNotifAction === 'function') irNotifAction(ev.actionId, x); else (window.__irQ = window.__irQ || []).push([ev.actionId, x]);
    });
  } catch (e) { }
  { const AP = capP('App'); if (AP && AP.addListener) AP.addListener('resume', () => { try { irResume(); } catch (e) { } }); }
  setTimeout(() => sync(), 6500);   /* depois de reiniciar o celular ou abrir o app: confere e refaz o que faltar */
})();
