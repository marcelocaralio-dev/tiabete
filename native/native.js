/* ================= Camada nativa (Capacitor) =================
   Só age quando o app roda dentro do APK. No navegador comum, nada muda.
   - Arquivos (backup, PDF, Excel, CSV): abre o compartilhar do Android.
   - Lembretes: notificações locais que tocam com o app fechado. */
const CAP = window.Capacitor, NATIVE = IS_NATIVE;
const capP = n => (CAP && CAP.Plugins && CAP.Plugins[n]) || null;

function b64(data) {
  const u8 = data instanceof Uint8Array ? data : new Uint8Array(data.buffer ? data.buffer : data);
  let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
if (NATIVE) {
  saveFile = async function (name, data) {
    const FS = capP('Filesystem'), SH = capP('Share');
    if (!FS || !SH) { toast('Compartilhar arquivos não está disponível neste aparelho.'); return false; }
    try {
      const payload = typeof data === 'string' ? { data: btoa(unescape(encodeURIComponent(data))) } : { data: b64(data) };
      const w = await FS.writeFile({ path: name, directory: 'CACHE', ...payload });
      await SH.share({ title: name, files: [w.uri], dialogTitle: 'Salvar ou enviar ' + name });
      return true;
    } catch (e) {
      if (e && /cancel/i.test(String(e.message || e))) { toast('Compartilhamento cancelado.'); return false; }
      console.error(e); toast('Não foi possível salvar o arquivo.'); return false;
    }
  };

  const diagCard = () => `<h2 class="sec">Diagnóstico das notificações</h2><div class="card"><p class="hint" id="nt-status" style="margin:0 0 10px">Verificando…</p><div class="stack" style="gap:8px"><button class="btn full" data-act="nt-perm">Permitir notificações</button><button class="btn full" data-act="nt-exact">Permitir horários exatos</button><button class="btn pri full" data-act="nt-test">Testar aviso em 10 segundos</button></div><p class="hint" style="margin:10px 0 0">Se o teste não chegar: no Android, vá em Apps → GLUXO → Notificações (ligadas) e Bateria → “Sem restrições”. Alguns celulares (Xiaomi, Samsung, Motorola) fecham apps em segundo plano e bloqueiam avisos.</p></div>`;
  async function diagFill() {
    const el = document.getElementById('nt-status'), ln = LN(); if (!el) return;
    if (!ln) { el.textContent = 'Notificações não estão disponíveis neste aparelho.'; return; }
    try {
      const p = (await ln.checkPermissions()).display; let ex = 'não se aplica', n = '?';
      try { const r = await ln.checkExactNotificationSetting(); ex = r.exact_alarm === 'granted' ? 'permitidos' : 'não permitidos (podem atrasar alguns minutos)'; } catch (e) { }
      try { n = (await ln.getPending()).notifications.length; } catch (e) { }
      el.innerHTML = `Permissão de notificações: <b>${p === 'granted' ? 'concedida' : p === 'denied' ? 'negada' : 'ainda não pedida'}</b><br>Horários exatos: <b>${ex}</b><br>Notificações agendadas: <b>${n}</b>`;
    } catch (e) { el.textContent = 'Não foi possível verificar.'; }
  }
  /* As sincronizações abaixo CANCELAM e refazem agendamentos a partir das configurações. Só podem rodar depois de as configurações salvas
     terem sido lidas do banco (S.irReady) e com o banco real aberto; senão usariam valores padrão e apagariam lembretes da pessoa. */
  const cfgOk = () => !!(S.irReady && Store.persistent && Store.metaOk);
  window.tbCfgReady = () => setTimeout(() => { remResync(); postSync(); postClean(); planSync(); hypoSync(); try { caSync(); } catch (e) { } }, 300);
  const REM_ID = { jejum: 101, almoco: 102, jantar: 103, deitar: 104, basal: 105 }, HYPO_ID = 201;
  const remIntro = 'Estes lembretes diários tocam nos horários escolhidos, mesmo com o app fechado.';
  VIEWS.lembretes = function () {
    let h = viewLembretes();
    const k = h.indexOf('Os avisos dentro do app só aparecem'), a = h.lastIndexOf('<p', k), b = h.indexOf('</p>', k) + 4;
    if (k >= 0) h = h.slice(0, a) + `<p class="hint" style="margin:0 0 12px">${remIntro}</p>` + h.slice(b);
    h = h.replace('data-act="ics-make">Gerar arquivo de calendário</button>', 'data-act="rem-on">Ativar lembretes neste aparelho</button><button class="btn full" style="margin-top:8px" data-act="rem-off">Desligar todos os lembretes</button>');
    h = h.replace('<h2 class="sec">Lembretes de horário</h2>', diagCard() + '<h2 class="sec">Lembretes de horário</h2>');
    setTimeout(diagFill, 60);
    h = h.replace('Para parar os lembretes, apague os eventos “GLUXO” do calendário.', 'Para parar, use “Desligar todos os lembretes”.');
    return h;
  };
  const toMin = t => { const [h, m] = String(t || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
  const inQuiet = (h, m) => {
    const c = alCfg(); if (!c.quiet) return false;
    const x = h * 60 + m, f = toMin(c.qFrom), t = toMin(c.qTo);
    return f === t ? false : f < t ? (x >= f && x < t) : (x >= f || x < t);
  };
  const LN = () => capP('LocalNotifications');
  async function ensurePerm() {
    const ln = LN(); if (!ln) return false;
    let p = await ln.checkPermissions(); if (p.display !== 'granted') p = await ln.requestPermissions();
    return p.display === 'granted';
  }
  const readItems = () => {
    const items = [], pref = {};
    for (const x of ICS_ITEMS) {
      const on = $('.ics-on[data-k=' + x.k + ']').checked, t = parseTime($('#ics-' + x.k).value); pref[x.k] = { on, t: t || undefined };
      if (on) { if (!t) { toast('Informe um horário válido para: ' + x.t + '.'); return null; } items.push({ k: x.k, t, title: x.t }); }
    }
    return { items, pref, adv: +$('#ics-adv').value || 0 };
  };
  /* Agenda os lembretes diários; os que cairiam no silêncio noturno ficam de fora. Retorna quantos foram agendados. */
  async function remSchedule(items, adv) {
    const ln = LN(); await ln.cancel({ notifications: Object.values(REM_ID).map(id => ({ id })) });
    try { await ln.createChannel({ id: 'lembretes', name: 'Lembretes', description: 'Horários de medir a glicemia e da insulina', importance: 4, vibration: true }); } catch (x) { }
    const list = [];
    for (const it of items) {
      let [h, m] = it.t.split(':').map(Number); m -= adv; while (m < 0) { m += 60; h = (h + 23) % 24; }
      if (inQuiet(h, m)) continue;
      list.push({ id: REM_ID[it.k], title: 'GLUXO', body: it.title + '. Registre no app depois.', channelId: 'lembretes', schedule: { on: { hour: h, minute: m }, allowWhileIdle: true } });
    }
    if (list.length) await ln.schedule({ notifications: list });
    return list.length;
  }
  async function remResync() {
    if (!cfgOk()) return;
    try {
      const m = (await Store.all('meta')).find(x => x.id === 'rem-active'); if (!m || !m.value || !LN()) return;
      await remSchedule(m.value.items, m.value.adv);
    } catch (e) { console.error(e); }
  }
  /* Reavaliação após hipoglicemia: se a última medição (de hoje, com horário) foi abaixo de 70, avisa em X minutos. */
  async function hypoSync() {
    const ln = LN(); if (!ln || !cfgOk()) return;
    try {
      const c = alCfg(), ep = typeof hypoState === 'function' ? hypoState() : hypoEpisode(S.records, Date.now()), last = ep && ep.last; // reavalia toda glicemia abaixo de 70 (o episódio só existe com a última medição < 70)
      const low = !!(ep && ep.protocol && Date.now() - last.ts < 60 * 60000);
      if (!c.hypo || !low) { await ln.cancel({ notifications: [{ id: HYPO_ID }] }); return; }
      const at = last.ts + c.hypoMin * 60000; if (at <= Date.now() + 5000) return;
      if (!(await ensurePerm())) return;
      try { await ln.createChannel({ id: 'hipo', name: 'Reavaliação de hipoglicemia', description: 'Aviso para medir de novo depois de uma glicemia baixa', importance: 5, vibration: true }); } catch (x) { }
      await ln.schedule({ notifications: [{ id: HYPO_ID, title: 'GLUXO · medir de novo', body: 'Passaram ' + c.hypoMin + ' minutos da glicemia baixa. Meça novamente e siga o protocolo do seu médico. Emergência: 192 (SAMU).', channelId: 'hipo', schedule: { at: new Date(at), allowWhileIdle: true } }] });
    } catch (e) { console.error(e); }
  }
  window.hypoSyncNow = hypoSync;
  /* O alerta do cronômetro já apareceu dentro do app: tira a notificação do sistema da mesma contagem para não repetir. */
  window.hypoNativeAck = async function () { const ln = LN(); if (!ln) return; try { await ln.cancel({ notifications: [{ id: HYPO_ID }] }); await ln.removeDeliveredNotifications({ notifications: [{ id: HYPO_ID }] }); } catch (e) { } };
  /* ---- Lembretes condicionais: medir 2 h depois da insulina rápida pré-prandial; some sozinho se passar 10 min sem medir ---- */
  const POST_MIN = 120, POST_WIN = 10, TBX = () => capP('TbExpire');
  const postId = ts => 310000 + (Math.floor(ts / 60000) % 100000);
  const rmDelivered = async ids => { try { if (ids.length) await LN().removeDeliveredNotifications({ notifications: ids.map(id => ({ id })) }); } catch (e) { } };
  const expCancel = async id => { try { const x = TBX(); if (x) await x.cancel({ id: String(id) }); } catch (e) { } };
  let postBusy = false;
  async function postSync() {
    const ln = LN(); if (!ln || postBusy || !cfgOk()) return; postBusy = true;
    try {
      const c = alCfg(), now = Date.now(), recs = S.records.filter(r => !isEx(r) && !r.noTime && r.ts && r.glucose != null);
      const mm = (await Store.all('meta')).find(x => x.id === 'post-sched'), map = (mm && mm.value) || {};
      const want = {}, KEY = { fast: 'postFast', lunch: 'postLunch', dinner: 'postDinner' };
      for (const x of S.inslog) {
        if (!KEY[x.kind] || !c[KEY[x.kind]] || !x.ts) continue;
        if (x.ts < now - (POST_MIN + POST_WIN + 5) * 60000 || x.ts > now + 60000) continue;
        const at = x.ts + POST_MIN * 60000, done = recs.some(q => q.ts >= at - 20 * 60000 && q.ts <= at + POST_WIN * 60000);
        want[postId(x.ts)] = { at, kind: x.kind, done };
      }
      const drop = [];
      for (const [id, v] of Object.entries(map)) {
        const w = want[id];
        if (!w || w.done || w.at !== v.at || now > v.at + POST_WIN * 60000) { drop.push(+id); delete map[id]; }
      }
      if (drop.length) { try { await ln.cancel({ notifications: drop.map(id => ({ id })) }); } catch (e) { } await rmDelivered(drop); for (const id of drop) await expCancel(id); }
      const add = [];
      for (const [id, w] of Object.entries(want)) {
        if (w.done || map[id] || w.at <= now + 3000) continue;
        const d = new Date(w.at); if (inQuiet(d.getHours(), d.getMinutes())) continue;
        add.push({ id: +id, at: w.at, kind: w.kind });
      }
      if (add.length && (await ensurePerm())) {
        try { await ln.createChannel({ id: 'pos', name: 'Medir 2 horas depois', description: 'Lembrete para medir a glicemia 2 horas após a insulina rápida pré-prandial', importance: 4, vibration: true }); } catch (e) { }
        await ln.schedule({ notifications: add.map(a => ({ id: a.id, title: 'GLUXO · hora de medir', body: 'Faz 2 horas desde a insulina ' + ({ fast: 'do jejum', lunch: 'do almoço', dinner: 'do jantar' }[a.kind]) + '. Meça a glicemia pós-prandial e registre no app.', channelId: 'pos', schedule: { at: new Date(a.at), allowWhileIdle: true } })) });
        for (const a of add) { map[a.id] = { at: a.at }; try { const x = TBX(); if (x) await x.schedule({ id: String(a.id), at: String(a.at + POST_WIN * 60000) }); } catch (e) { } }
      }
      await Store.put('meta', { id: 'post-sched', value: map });
    } catch (e) { console.error(e); } finally { postBusy = false; }
  }
  /* se a notificação já passou dos 10 minutos e o app estava fechado sem o relógio nativo, limpa ao voltar */
  async function postClean() {
    const ln = LN(); if (!ln || !cfgOk()) return;
    try {
      const mm = (await Store.all('meta')).find(x => x.id === 'post-sched'), map = (mm && mm.value) || {}, now = Date.now(), old = Object.entries(map).filter(([, v]) => now > v.at + POST_WIN * 60000).map(([id]) => +id);
      if (old.length) await rmDelivered(old);
    } catch (e) { }
  }
  /* Alarmes do "Meu tratamento": insulina, remédios, medições (diários) e troca do cateter da bomba (no dia) */
  let planBusy = false, planAgain = false; /* planAgain: uma mudança que chega durante a gravação não é mais descartada (antes o agendamento ficava com o estado antigo) */
  const planId = key => { let h = 0; for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return 500000 + (h % 400000); };
  async function planSync() {
    const ln = LN(); if (!ln || !cfgOk() || typeof planAlarms !== 'function') return; if (planBusy) { planAgain = true; return; } planBusy = true;
    try {
      const mm = (await Store.all('meta')).find(x => x.id === 'plan-sched'), old = (mm && mm.value) || [];
      if (old.length) { try { await ln.cancel({ notifications: old.map(id => ({ id })) }); } catch (e) { } }
      const ids = [], list = [];
      if (alCfg().plan) {
        const p = S.plan, on = k => p.types.includes(k), day = isoDate(new Date()), seen = new Set();
        /* lista única vinda do cadastro (plCollect): só horários e doses que a pessoa definiu; desligados ficam de fora */
        const quietOn = !!alCfg().plQuiet;
        for (const a of plCollect(false)) {
          if (!parseTime(a.time) || seen.has(a.key)) continue; seen.add(a.key); const [h, m] = a.time.split(':').map(Number); if (quietOn && inQuiet(h, m)) continue;
          const base = { title: a.sec === 'Medição' ? 'GLUXO · hora de medir' : 'GLUXO · hora do tratamento', body: (a.label || a.sec) + ' · ' + a.time + (a.dose && a.sec !== 'Medição' ? ' · ' + a.dose : ''), channelId: 'tratamento' };
          const days = a.days && a.days.length && a.days.length < 7 ? a.days : null;
          if (!days) { const id = planId(a.key); ids.push(id); list.push({ id, ...base, schedule: { on: { hour: h, minute: m }, allowWhileIdle: true } }); }
          else for (const d of days) { const id = planId(a.key + '#' + d); ids.push(id); list.push({ id, ...base, schedule: { on: { weekday: d + 1, hour: h, minute: m }, allowWhileIdle: true } }); } /* weekday do Capacitor: 1 = domingo */
        }
        if (on('bomba') && p.pump.alarm && p.pump.lastChange) {
          const due = isoDate(new Date(addDays(mkTs(p.pump.lastChange, '12:00'), p.pump.siteDays))), at = mkTs(due, p.pump.siteTime || '08:00');
          if (at > Date.now() && !(alCfg().plQuiet && inQuiet(new Date(at).getHours(), new Date(at).getMinutes()))) { ids.push(900000); list.push({ id: 900000, title: 'GLUXO · bomba de insulina', body: 'Hora de trocar o cateter.', channelId: 'tratamento', schedule: { at: new Date(at), allowWhileIdle: true } }); }
        }
      }
      let granted = true;
      if (list.length) { granted = !!(await ensurePerm()); if (granted) {
        try { await ln.createChannel({ id: 'tratamento', name: 'Meu tratamento', description: 'Horários de insulina, remédios, medições e troca do cateter', importance: 4, vibration: true }); } catch (e) { }
        await ln.schedule({ notifications: list });
      } }
      const n = granted ? list.length : 0, ch = window.TB_PLAN_N !== n || (list.length && window.TB_PLAN_PERM !== granted);
      window.TB_PLAN_N = n; if (list.length) window.TB_PLAN_PERM = granted; if (ch && S.route === 'esquemas' && !document.getElementById('sheet-bg') && !/INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) { try { render(); } catch (e) { } }
      await Store.put('meta', { id: 'plan-sched', value: ids });
    } catch (e) { console.error(e); } finally { planBusy = false; if (planAgain) { planAgain = false; setTimeout(planSync, 50); } }
  }
  { const _put = Store.put; Store.put = function (st, v) { const r = _put.apply(this, arguments); if (st === 'meta' && v && (v.id === 'plan' || v.id === 'alerts')) setTimeout(planSync, 150); return r; }; }
  window.tbPlanSync = () => setTimeout(planSync, 150); /* chamado quando muda quais insulinas passam a ter lembrete próprio (insrem.js): refaz os alarmes do tratamento sem duplicar */
  let notifTries = 0;
  async function notifInit() {
    const ln = LN(); if (!ln) return;
    if (!cfgOk()) { if (++notifTries < 40) setTimeout(notifInit, 3000); return; }
    try {
      const done = (await Store.all('meta')).some(x => x.id === 'perm-asked' && x.value);
      const p = (await ln.checkPermissions()).display;
      if (p !== 'granted' && !done) { await Store.put('meta', { id: 'perm-asked', value: true }); await ln.requestPermissions(); }
    } catch (e) { }
    remResync(); postSync(); postClean(); planSync();
  }
  /* ---- Alertas personalizados: agenda no Android (toca com o app fechado), cancela os que deixaram de valer e abre a tela ao tocar ---- */
  const CA_KEY = 'tb-ca-ids'; let caBusy = false, caNext = null;
  window.caNativeSync = async list => {
    const ln = LN(); if (!ln || !cfgOk()) return; if (caBusy) { caNext = { list }; return; } caBusy = true; /* chamada durante a gravação: guarda a última lista e refaz depois */
    try {
      const now = Date.now(), fut = (list || []).filter(x => x.at > now + 3000); let old = [];
      try { old = JSON.parse(localStorage.getItem(CA_KEY) || '[]'); } catch (e) { }
      const keep = new Set(fut.map(x => x.id)), stale = old.filter(id => !keep.has(id));
      if (stale.length) await ln.cancel({ notifications: stale.map(id => ({ id })) });
      if (!fut.length) { try { localStorage.setItem(CA_KEY, '[]'); } catch (e) { } return; }
      if (!(await ensurePerm())) return;
      try { await ln.createChannel({ id: 'alertasp', name: 'Alertas personalizados', description: 'Avisos que você configurou no GLUXO', importance: 4, vibration: true }); } catch (e) { }
      await ln.schedule({ notifications: fut.map(x => ({ id: x.id, title: x.title, body: x.body, largeBody: x.body, channelId: 'alertasp', extra: { route: 'alertasp', rule: x.ruleId }, schedule: { at: new Date(x.at), allowWhileIdle: true } })) });
      try { localStorage.setItem(CA_KEY, JSON.stringify(fut.map(x => x.id))); } catch (e) { }
    } catch (e) { console.error(e); } finally { caBusy = false; if (caNext) { const n = caNext; caNext = null; setTimeout(() => window.caNativeSync(n.list), 50); } }
  };
  try { const l0 = LN(); if (l0 && l0.addListener) l0.addListener('localNotificationActionPerformed', ev => { const x = ev && ev.notification && ev.notification.extra; if (x && x.route === 'alertasp' && typeof go === 'function') go('alertasp'); }); } catch (e) { }
  setTimeout(notifInit, 5000);
  setInterval(() => { postClean(); postSync(); }, 60000);
  /* Permissão de notificações revogada/devolvida no Android: avisa uma vez por sessão (as configurações continuam salvas) e, quando voltar, refaz os agendamentos sem duplicar (ids fixos). */
  let permPrev = null, permWarned = false;
  async function permWatch() {
    const ln = LN(); if (!ln || !cfgOk()) return;
    try {
      const p = (await ln.checkPermissions()).display;
      if (p === 'granted') { if (permPrev && permPrev !== 'granted') { permWarned = false; window.tbCfgReady(); } }
      else if (!permWarned) {
        const rm = (await Store.all('meta')).find(x => x.id === 'rem-active');
        if ((rm && rm.value) || (S.ir && S.ir.on) || (alCfg().plan && typeof plCollect === 'function' && plCollect(false).length)) { permWarned = true; toast('As notificações do GLUXO estão desligadas no Android. Seus lembretes continuam salvos e voltam a tocar quando você permitir.'); }
      }
      permPrev = p;
    } catch (e) { }
  }
  window.tbPermWatch = permWatch;
  setTimeout(permWatch, 8000);
  const AP = capP('App'); if (AP && AP.addListener) AP.addListener('resume', () => { permWatch(); postClean(); postSync(); hypoSync(); planSync(); try { caSync(); } catch (e) { } setTimeout(() => { try { if (typeof drvAuto === 'function') drvAuto(); } catch (e) { } }, 1500); });
  /* A faixa da falha foi dispensada, ou a cópia deu certo: tira a notificação do sistema (a mesma falha não fica na bandeja depois de resolvida). */
  window.drvNativeAck = async function () { const ln = LN(); if (!ln) return; try { await ln.cancel({ notifications: [{ id: 998 }] }); } catch (e) { } try { await ln.removeDeliveredNotifications({ notifications: [{ id: 998 }] }); } catch (e) { } };
  /* backup programado no Drive falhou: avisa também com notificação do Android */
  window.addEventListener('tb-drv-fail', async ev => {
    try {
      const ln = LN(); if (!ln || !(await ensurePerm())) return;
      try { await ln.createChannel({ id: 'backup', name: 'Cópia no Drive', description: 'Avisos de falha da cópia programada', importance: 3 }); } catch (e) { }
      await ln.schedule({ notifications: [{ id: 998, title: 'GLUXO · cópia não concluída', body: ((ev && ev.detail) || 'A cópia no Google Drive falhou.') + ' Abra o app para tentar de novo.', channelId: 'backup', schedule: { at: new Date(Date.now() + 1500) } }] });
    } catch (e) { console.error(e); }
  });
  const _loadAll = loadAll;
  loadAll = async function () { const r = await _loadAll.apply(this, arguments); hypoSync(); postSync(); return r; };
  setTimeout(hypoSync, 2000); setTimeout(() => { try { caSync(); } catch (e) { } }, 3000);
  document.addEventListener('change', e => { if (e.target.closest('.al-on, .al-sel, .al-tm')) setTimeout(() => { hypoSync(); postSync(); remResync(); }, 60); });
  document.addEventListener('click', async e => {
    const el = e.target.closest('[data-act^="nt-"]'); if (!el) return; const ln = LN(); if (!ln) return toast('Notificações não estão disponíveis neste aparelho.');
    try {
      if (el.dataset.act === 'nt-perm') { const p = await ln.requestPermissions(); toast(p.display === 'granted' ? 'Notificações permitidas.' : 'Permissão negada. Ative em Configurações do Android → Apps → GLUXO → Notificações.'); }
      else if (el.dataset.act === 'nt-exact') { try { await ln.changeExactNotificationSetting(); } catch (x) { toast('Neste Android não é preciso permitir horários exatos.'); } }
      else if (el.dataset.act === 'nt-test') {
        if (!(await ensurePerm())) return toast('Permita as notificações do GLUXO nas configurações do Android.');
        try { await ln.createChannel({ id: 'lembretes', name: 'Lembretes', description: 'Horários de medir a glicemia e da insulina', importance: 4, vibration: true }); } catch (x) { }
        await ln.schedule({ notifications: [{ id: 999, title: 'GLUXO', body: 'Teste: as notificações estão funcionando.', channelId: 'lembretes', schedule: { at: new Date(Date.now() + 10000), allowWhileIdle: true } }] }); toast('Teste agendado. Pode fechar o app e aguardar 10 segundos.');
      }
    } catch (x) { console.error(x); toast('Não consegui concluir.'); }
    setTimeout(diagFill, 500);
  });
  document.addEventListener('click', async e => {
    const el = e.target.closest('[data-act="rem-on"],[data-act="rem-off"]'); if (!el) return;
    if (el.dataset.k) return; /* "Dispensar" do aviso na tela inicial (data-k) só esconde o aviso; não desliga os lembretes */
    e.stopImmediatePropagation();
    if (!LN()) { toast('Notificações não estão disponíveis neste aparelho.'); return; }
    try {
      if (el.dataset.act === 'rem-off') {
        await LN().cancel({ notifications: Object.values(REM_ID).map(id => ({ id })) });
        await Store.put('meta', { id: 'rem-active', value: null }); toast('Lembretes desligados.'); return;
      }
      const r = readItems(); if (!r) return; if (!r.items.length) { toast('Marque pelo menos um lembrete.'); return; }
      if (!(await ensurePerm())) { toast('Permita as notificações do GLUXO nas configurações do Android.'); return; }
      const n = await remSchedule(r.items, r.adv);
      S.icsPref = r.pref; try { await Store.put('meta', { id: 'ics-pref', value: r.pref }); await Store.put('meta', { id: 'rem-active', value: { items: r.items, adv: r.adv } }); } catch (x) { }
      const sk = r.items.length - n;
      toast(`${n} lembrete${n === 1 ? '' : 's'} ativado${n === 1 ? '' : 's'}.` + (sk ? ` ${sk} ficou fora por cair no silêncio noturno.` : ''));
    } catch (err) { console.error(err); toast('Não consegui programar os lembretes.'); }
  }, true);
}
