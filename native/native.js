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
    const SH = capP('Share');
    /* Menu de compartilhar: só serve de alternativa quando o Android não conseguiu gravar no destino escolhido. Não comprova o salvamento. */
    const viaShare = async (raw, msg) => {
      const FS = capP('Filesystem');
      if (!SH || !FS) return false;
      try {
        const w = await FS.writeFile({ path: name, directory: 'CACHE', data: raw });
        toast(msg + ' Abri o menu de compartilhar; o salvamento no dispositivo não foi confirmado.');
        await SH.share({ title: name, files: [w.uri], dialogTitle: 'Enviar ou salvar ' + name });
      } catch (e2) { console.error(e2); }
      return false;
    };
    let raw = '';
    try {
      /* Sempre bytes UTF-8 (TextEncoder não falha com caracteres soltos, ao contrário de encodeURIComponent). */
      const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data instanceof Uint8Array ? data : new Uint8Array(data.buffer ? data.buffer : data);
      if (!bytes.length) throw Object.assign(new Error('O conteúdo do arquivo está vazio.'), { code: 'SAVE_EMPTY' });
      raw = b64(bytes);
      const Exporter = capP('BackupExport');
      const mime = name.toLowerCase().endsWith('.json') ? 'application/json' : name.toLowerCase().endsWith('.csv') ? 'text/csv' : 'application/octet-stream';
      const fmtSize = n => n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
      /* 1º: grava direto em Downloads/GLUXO (Android 10 ou mais novo), sem depender do seletor de arquivos, e relê o arquivo para conferir o tamanho. */
      if (Exporter && typeof Exporter.saveToDownloads === 'function') {
        try {
          const r = await Exporter.saveToDownloads({ filename: name, mimeType: mime, data: raw, size: bytes.length });
          if (!r || !r.uri || Number(r.size) !== bytes.length) throw Object.assign(new Error('Tamanho gravado diferente do esperado.'), { code: 'SAVE_SIZE' });
          if (/^gluxo-backup-.*\.json$/i.test(name) && typeof markDeviceExport === 'function') await markDeviceExport(r.name || name, r.uri);
          toast('Salvo em Downloads/GLUXO: ' + (r.name || name) + ' (' + fmtSize(bytes.length) + ', conferido)');
          return true;
        } catch (e0) {
          if (!(e0 && /^SAVE_/.test(String(e0.code || '')))) throw e0;
          console.error(e0); /* sem Downloads neste aparelho ou gravação recusada: tenta o seletor de arquivos */
        }
      }
      if (Exporter && typeof Exporter.saveDocument === 'function') {
        const result = await Exporter.saveDocument({ filename: name, mimeType: mime, data: raw, size: bytes.length });
        if (!result || !result.uri) throw Object.assign(new Error('O Android não confirmou o arquivo salvo.'), { code: 'SAVE_UNCONFIRMED' });
        /* O plugin relê o arquivo gravado e devolve o tamanho real: arquivo vazio ou truncado nunca conta como salvo. */
        if (result.size != null && Number(result.size) !== bytes.length) throw Object.assign(new Error('Tamanho gravado diferente do esperado.'), { code: 'SAVE_SIZE' });
        if (/^gluxo-backup-.*\.json$/i.test(name) && typeof markDeviceExport === 'function') await markDeviceExport(name, result.uri);
        toast('Arquivo salvo no dispositivo: ' + name + ' (' + fmtSize(bytes.length) + ', conferido)');
        return true;
      }
      /* Sem o plugin SAF, o menu de compartilhamento não comprova que o usuário salvou o arquivo. */
      if (SH) {
        const FS = capP('Filesystem');
        if (!FS) throw new Error('Armazenamento indisponível.');
        const w = await FS.writeFile({ path: name, directory: 'CACHE', data: raw });
        await SH.share({ title: name, files: [w.uri], dialogTitle: 'Enviar ou salvar ' + name });
        toast('Menu de compartilhamento fechado. O salvamento no dispositivo não foi confirmado.');
        return false;
      }
      throw new Error('Salvamento de arquivos não está disponível neste aparelho.');
    } catch (e) {
      if (e && (e.code === 'USER_CANCELLED' || /cancel/i.test(String(e.message || e)))) { toast('Exportação cancelada.'); return false; }
      console.error(e);
      const code = e && e.code && /^SAVE_/.test(String(e.code)) ? String(e.code) : '';
      const msg = 'Não foi possível salvar o arquivo' + (code ? ' (código: ' + code + ').' : '.');
      if (code && code !== 'SAVE_EMPTY' && raw) return await viaShare(raw, msg);
      toast(msg); return false;
    }
  };

  const DOT = { ok: '✓', warn: '!', bad: '✕', note: '·' };
  async function diagFill() {
    const el = document.getElementById('nt-diag'); if (!el) return;
    if (!LN()) { el.innerHTML = '<p class="hint" style="margin:0">Notificações não estão disponíveis neste aparelho.</p>'; return; }
    try {
      const d = ntDiagnose(Object.assign(await diagRaw(), { pref: alPhoneOn() }), 'nt'), tr = await testReport();
      el.innerHTML = `<div class="ir-st ${d.lvl}" role="status"><span class="ir-dot" aria-hidden="true"></span><div><b>${esc(d.t)}</b>${d.d ? `<small>${esc(d.d)}</small>` : ''}</div></div>`
        + `<div class="hint" style="margin:10px 0 0;line-height:1.55">${d.lines.map(x => `<div>${DOT[x.lvl] || '·'} ${esc(x.t)}</div>`).join('')}</div>`
        + `<div class="stack" style="gap:8px;margin-top:12px">${d.b.map(([a, l, pr]) => `<button class="btn ${pr ? 'pri ' : ''}full" data-act="${a}">${esc(l)}</button>`).join('')}</div>`
        + (window.TB_RESYNC_MSG ? `<p class="hint" role="status" id="nt-result" style="margin:10px 0 0">${esc(window.TB_RESYNC_MSG)}</p>` : '')
        + (tr ? `<p class="hint" style="margin:10px 0 0">${esc(tr)}</p>` : '')
        + `<p class="hint" style="margin:10px 0 0">O teste manda um aviso identificado como “TESTE”, sem mexer nos seus lembretes. Toque em “Testar”, feche o app e espere 10 segundos. Ao reabrir, aqui aparece se ele chegou.</p>`;
      if (resyncing) paintBusy();
    } catch (e) { el.innerHTML = '<p class="hint" style="margin:0">Não foi possível verificar.</p>'; }
  }
  /* As sincronizações abaixo CANCELAM e refazem agendamentos a partir das configurações. Só podem rodar depois de as configurações salvas
     terem sido lidas do banco (S.irReady) e com o banco real aberto; senão usariam valores padrão e apagariam lembretes da pessoa. */
  const cfgOk = () => !!(S.irReady && Store.persistent && Store.metaOk);
  window.tbCfgReady = () => setTimeout(() => { remResync(); postSync(); postClean(); planSync(); hypoRun(); try { caSync(); } catch (e) { } }, 300);
  const REM_ID = { jejum: 101, almoco: 102, jantar: 103, deitar: 104, basal: 105 }, HYPO_ID = 201;
  /* A página única Alertas e lembretes (src/central-alertas.js) já monta os lembretes diários e o diagnóstico no modo Android; aqui só preenche o diagnóstico. */
  { const base = VIEWS.lembretes; VIEWS.lembretes = function () { const h = base(); setTimeout(diagFill, 60); return h; }; }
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
  /* Só confere (nunca abre o pedido do Android): usado nas sincronizações automáticas, que não podem surpreender a pessoa com um diálogo. */
  const hasPerm = async () => { const ln = LN(); if (!ln) return false; for (let i = 0; i < 2; i++) { try { return (await ln.checkPermissions()).display === 'granted'; } catch (e) { await new Promise(r => setTimeout(r, 400)); } } return false; };
  /* Alarme exato negado pelo Android: o plugin de notificações abriria a tela "Alarmes e lembretes" a CADA agendamento (inclusive os automáticos, ao abrir/retomar o app) e deixaria a sincronização esperando.
     Com o exato negado, agenda como aproximado (o diagnóstico já avisa que pode atrasar). Quem quiser o exato usa o botão "Permitir horários exatos" do diagnóstico. */
  /* true = concedida, false = negada, null = não foi possível saber. Desconhecido NUNCA conta como concedida. */
  async function exactState() {
    try { const t = capP('TbSettings'), st = t && await t.status(); if (st && typeof st.exact === 'boolean') return st.exact; } catch (e) { }
    try { const x = await LN().checkExactNotificationSetting(); return x.exact_alarm === 'granted'; } catch (e) { return null; }
  }
  window.tbExactState = exactState;
  /* Acrescenta à assinatura do agendamento que ele foi feito como aproximado: quando a permissão mudar, o aviso é refeito. Estado desconhecido mantém o que havia. */
  const sigEx = window.tbSigEx = (sg, ex, old) => sg + (ex === false || (ex === null && String(old || '').endsWith('|inx')) ? '|inx' : '');
  const NV_AT = { m: ['TB_MED', 'medir', 'Registrar glicemia'], i: ['TB_APL', 'aplicar', 'Registrar aplicação'] };
  const nvQs = n => n ? 'gluxo://nav?' + new URLSearchParams(n) : '';
  const nvAdd = (o, n) => n ? { ...o, actionTypeId: NV_AT[n.d][0], extra: { ...(o.extra || {}), nv: n } } : o;
  async function nvTypes() { try { await LN().registerActionTypes({ types: Object.values(NV_AT).map(([id, a, title]) => ({ id, actions: [{ id: a, title }] })) }); } catch (e) { } }
  async function lnSchedule(list) { if (list.some(n => n.extra && n.extra.nv)) await nvTypes(); const ex = (await exactState()) === true; return LN().schedule({ notifications: ex ? list : list.map(n => ({ ...n, isExactNotification: false })) }); }
  window.tbLnSchedule = lnSchedule;
  /* A lista "pendentes" do plugin vem do que ele gravou, não do AlarmManager: depois de "forçar parada" (ou se o reagendamento falhar) ela ainda lista alarmes que não existem mais, e o app achava que estava tudo agendado.
     Aqui pergunta ao Android quais alarmes existem DE VERDADE. Sem o método nativo (APK antigo), devolve null e vale a lista do plugin. */
  async function liveAlarms(ids) {
    try { const t = capP('TbSettings'); if (t && typeof t.alarmsExist === 'function' && ids.length) return new Set(((await t.alarmsExist({ ids })) || {}).ids || []); } catch (e) { }
    return null;
  }
  window.tbLiveAlarms = liveAlarms;
  /* Registro do que DEVERIA estar agendado em cada categoria ({id, at}: at = 0 para repetições; avisos únicos já passados não contam). Alimenta o diagnóstico. */
  const EXPECT = window.TB_EXPECT = window.TB_EXPECT || {};
  /* Cada categoria roda UMA por vez; chamada durante a execução vira uma nova passada e devolve a MESMA promessa, que só termina quando o agendamento acabou.
     A falha fica registrada por categoria (o botão "Refazer agendamento" e o diagnóstico informam o motivo). */
  const RUN = {}, FAIL = window.TB_SYNC_FAIL = {};
  const failMsg = e => String((e && (e.message || e.errorMessage)) || e || 'erro desconhecido').slice(0, 160);
  const syncFail = window.tbSyncFail = (cat, e) => { console.error(e); FAIL[cat] = failMsg(e); };
  const channel = window.tbChannel = async (cat, def) => { try { await LN().createChannel(def); return true; } catch (e) { syncFail(cat, e); return false; } };
  const serial = window.tbSerial = (cat, fn) => {
    let p = null, again = false, args = [];
    return (...a) => {
      args = a; if (p) { again = true; return p; }
      p = RUN[cat] = (async () => {
        await null;
        do { again = false; delete FAIL[cat]; try { await fn(...args); } catch (e) { syncFail(cat, e); } } while (again);
        p = null; delete RUN[cat]; if (!Object.keys(RUN).length) diagLater();
      })();
      return p;
    };
  };
  /* espera tudo o que está em andamento (com limite: uma ponte travada não pode prender a tela) */
  async function syncIdle(ms) {
    const end = Date.now() + (ms || 20000);
    while (Object.keys(RUN).length && Date.now() < end) await Promise.race([Promise.all(Object.values(RUN)), new Promise(r => setTimeout(r, Math.max(0, end - Date.now())))]);
    return !Object.keys(RUN).length;
  }
  const SIGK = 'tb-sig-';
  const sigOf = n => JSON.stringify([n.title, n.body, n.channelId, n.schedule && (n.schedule.on || (n.schedule.at ? +new Date(n.schedule.at) : 0)), n.actionTypeId || '', (n.extra && n.extra.nv) || 0]);
  const clearSigs = () => { try { Object.keys(localStorage).filter(k => k.startsWith(SIGK)).forEach(k => localStorage.removeItem(k)); } catch (e) { } };
  /* Sincroniza UMA categoria com o Android sem cancelamentos indiscriminados: só mexe nos ids da faixa da categoria (inRange);
     cancela o que sobrou de lá (lembrete excluído, categoria desligada), agenda só o que mudou ou sumiu e nunca duplica (ids estáveis).
     canSchedule=false (sem permissão): cancela o que sobrou e deixa o resto para quando a permissão voltar. */
  /* O Android não informa o que o AlarmManager guarda (o PendingIntent pode sobreviver ao alarme). Por isso, na primeira passada de cada abertura do app,
     cada categoria é armada de novo com os mesmos ids (substitui, não duplica). Ficam de fora: aviso que está na bandeja (reagendar o apagaria)
     e repetição cujo horário passou há menos de 1 h (pode estar atrasada; reagendar pularia o dia). */
  const ARMED = new Set();
  const justDue = s => { const on = s && s.on; if (!on) return false; const now = new Date(), d = new Date(now); d.setHours(on.hour || 0, on.minute || 0, 0, 0); if (d > now) d.setDate(d.getDate() - 1); return now - d < 3600e3 && (!on.weekday || d.getDay() + 1 === on.weekday); };
  const rearmSet = window.tbRearmSet = async (key, list) => {
    if (ARMED.has(key)) return new Set();
    let shown; try { shown = new Set(((await LN().getDeliveredNotifications()).notifications || []).map(n => n.id)); } catch (e) { return new Set(); }
    return new Set(list.filter(n => !shown.has(n.id) && !justDue(n.schedule)).map(n => n.id));
  };
  window.tbRearmed = key => ARMED.add(key);
  async function reconcile(key, inRange, want, canSchedule) {
    const ln = LN(); if (!ln) return null;
    EXPECT[key] = want.map(n => ({ id: n.id, at: n.schedule && n.schedule.at ? +new Date(n.schedule.at) : 0 }));
    const pend = (await ln.getPending()).notifications || [];
    const pendIds = new Set(pend.map(n => n.id).filter(inRange)), wantIds = new Set(want.map(n => n.id));
    const stale = [...pendIds].filter(id => !wantIds.has(id));
    let cancelErr = null; if (key === 'plsn') delete FAIL[key]; /* as demais chaves são limpas no início da própria passada; aqui não se apaga falha de canal */
    if (stale.length) { try { await ln.cancel({ notifications: stale.map(id => ({ id })) }); } catch (e) { cancelErr = e; } }
    let old = {}; try { old = JSON.parse(localStorage.getItem(SIGK + key) || '{}') || {}; } catch (e) { }
    const next = {}, todo = [], live = canSchedule ? await liveAlarms(want.map(n => n.id)) : null;
    if (canSchedule) {
      const ex = await exactState(), again = await rearmSet(key, want);
      for (const n of want) { const sg = sigEx(sigOf(n), ex, old[n.id]); next[n.id] = sg; if (again.has(n.id) || !(old[n.id] === sg && pendIds.has(n.id) && (!live || live.has(n.id)))) todo.push(n); }
    }
    if (todo.length) await lnSchedule(todo);
    if (canSchedule && want.length) ARMED.add(key);
    try { localStorage.setItem(SIGK + key, JSON.stringify(next)); } catch (e) { }
    if (cancelErr) syncFail(key, cancelErr); /* fica no diagnóstico; a próxima passada vê o aviso ainda pendente e cancela de novo */
    return { total: want.length, scheduled: todo.length, cancelled: cancelErr ? 0 : stale.length };
  }
  /* Fuso horário/horário de verão: os alarmes diários guardam o próximo disparo no fuso antigo. Ao detectar a mudança, refaz tudo (ids fixos, sem duplicar). */
  const tzKey = () => { let z = ''; try { z = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { } return z + '|' + new Date().getTimezoneOffset(); };
  function tzCheck() {
    const k = tzKey(); let old = null; try { old = localStorage.getItem('tb-tz'); localStorage.setItem('tb-tz', k); } catch (e) { }
    if (old && old !== k) { clearSigs(); if (typeof window.tbCfgReady === 'function') window.tbCfgReady(); }
  }
  tzCheck();
  /* Agenda os lembretes diários (ids 101-105). Os que cairiam no silêncio noturno, ou que a basal da seção de insulina já avisa no mesmo horário, ficam de fora. */
  const REM_IN = id => id >= 101 && id <= 105;
  /* Duplicidade: UMA regra, em alertreg-core.js. O lembrete diário que o tratamento (ou o lembrete de insulina, na basal) já cobre é absorvido na configuração (arReconcile)
     e aqui só há a rede de segurança arDailyOwner. O alarme do tratamento só em alguns dias cede ao lembrete diário do mesmo acontecimento (arPlanYields). */
  let remDaily = [];
  async function remTimesLoad() {
    try {
      const m = (await Store.all('meta')).find(x => x.id === 'rem-active'), out = [];
      if (m && m.value && alPhoneOn()) for (const it of m.value.items || []) { let [h, mi] = String(it.t).split(':').map(Number); mi -= (m.value.adv || 0); while (mi < 0) { mi += 60; h = (h + 23) % 24; } if (!window.arPhone('rem:' + it.k) || inQuiet(h, mi) || !arDailyAllowed(it.k, S.plan) || arDailyOwner(it.k, it.t, S.plan, S.ir)) continue; out.push({ k: it.k, t: it.t }); }
      remDaily = out;
    } catch (e) { }
  }
  async function remSchedule(items, adv) {
    const ln = LN(), granted = await hasPerm();
    if (granted) { await channel('rem', { id: 'lembretes_som', sound: 'gluxo_notification.wav', name: 'Lembretes', description: 'Horários de medir a glicemia e da insulina', importance: 4, vibration: true }); }
    const list = []; let quiet = 0, dup = 0;
    const gx = await window.gxApply(), gxList = [];
    if (!alPhoneOn()) { if (gx) await gx.sync({ cat: 'rem', items: [] }); await reconcile('rem', REM_IN, [], granted); return { n: 0, quiet: 0, dup: 0, off: true }; } /* canal “Notificações no celular” desligado: nada fica agendado no Android (as escolhas continuam salvas) */
    for (const it of items) {
      if (!arDailyAllowed(it.k, S.plan)) continue; /* lista antiga não vale mais que Meu tratamento */
      if (arDailyOwner(it.k, it.t, S.plan, S.ir)) { dup++; continue; } /* o mesmo acontecimento já tem alerta no tratamento: um só */
      let [h, m] = it.t.split(':').map(Number); m -= adv; while (m < 0) { m += 60; h = (h + 23) % 24; }
      if (inQuiet(h, m)) { quiet++; continue; }
      if (!window.arPhone('rem:' + it.k)) continue; /* a pessoa escolheu não receber este por notificação */
      const every = gx && window.gxPersistCfg()['rem:' + it.k];
      /* já cumprido hoje pelo histórico: o motor nativo assume e pula só a ocorrência de hoje (o agendamento repetitivo do Capacitor não pula) */
      const done = it.k === 'basal' ? ocAppLogs().some(l => l.kind === 'basal' && l.date === isoDate(new Date())) : plCheckDone(it.t, it.k);
      if (done) { try { await ln.removeDeliveredNotifications({ notifications: [{ id: REM_ID[it.k] }] }); } catch (e) { } }
      const RC = { jejum: { ctx: 'jejum', meal: 'cafe' }, almoco: { ctx: 'antes', meal: 'almoco' }, jantar: { ctx: 'antes', meal: 'jantar' } };
      const nv = it.k === 'basal' ? { d: 'i', ...nvBasal(it.t) } : { d: 'm', ...(RC[it.k] || {}) };
      if (every || (gx && done)) { gxList.push({ nav: nvQs(nv), id: REM_ID[it.k], ref: 'rem:' + it.k, title: 'GLUXO', body: it.title + '. Registre no app depois.', hour: h, minute: m, days: 127, min: every || 0, doneUntil: done ? new Date().setHours(23, 59, 59, 999) : 0 }); continue; }
      list.push(nvAdd({ id: REM_ID[it.k], title: 'GLUXO', body: it.title + '. Registre no app depois.', channelId: 'lembretes_som', schedule: { on: { hour: h, minute: m }, allowWhileIdle: true } }, nv));
    }
    await reconcile('rem', REM_IN, list, granted);
    if (gx) await gx.sync({ cat: 'rem', items: gxList });
    if (typeof window.tbPlanSync === 'function') window.tbPlanSync(); /* o tratamento confere de novo quais horários o lembrete diário já cobre */
    return { n: list.length, quiet, dup };
  }
  const remResync = serial('rem', async () => {
    if (!cfgOk() || !LN()) return;
    try {
      const m = (await Store.all('meta')).find(x => x.id === 'rem-active');
      if (!m || !m.value) { const gx = await window.gxApply(); if (gx) await gx.sync({ cat: 'rem', items: [] }); await reconcile('rem', REM_IN, [], true); return; }
      await remSchedule(m.value.items, m.value.adv);
    } catch (e) { syncFail('rem', e); }
  });
  window.tbRemResync = () => setTimeout(remResync, 400); /* chamado quando os lembretes de insulina mudam (evita avisar a basal duas vezes) */
  /* Reavaliação após hipoglicemia: enquanto a última medição do episódio estiver abaixo do limite, agenda o intervalo configurado. */
  const HYPO_IN = id => id === HYPO_ID;/* @publico:async function hypoSync() { } */
/* @clinico:inicio */
  async function hypoSync() {
    const ln = LN(); if (!ln || !cfgOk()) return;
    try {
      const c = alCfg(), ep = typeof hypoState === 'function' ? hypoState() : hypoEpisode(S.records, Date.now()), last = ep && ep.last; // só mantém o lembrete enquanto a última medição continuar abaixo do limite
      const low = !!(ep && last && ep.protocol && last.glucose < LIM.low);
      if (!c.hypo || !low) { await reconcile('hypo', HYPO_IN, [], true); return; }
      const at = last.ts + c.hypoMin * 60000; if (at <= Date.now() + 5000) { await reconcile('hypo', HYPO_IN, [], true); return; }
      const granted = await hasPerm();
      if (granted) { await channel('hypo', { id: 'hipo_som', sound: 'gluxo_notification.wav', name: 'Reavaliação de hipoglicemia', description: 'Aviso para medir de novo depois de uma glicemia baixa', importance: 5, vibration: true }); }
      await reconcile('hypo', HYPO_IN, [{ actionTypeId: 'TB_MED', extra: { nv: { d: 'm' } }, id: HYPO_ID, title: 'GLUXO · medir de novo', body: 'Passaram ' + c.hypoMin + ' minutos da glicemia baixa. Meça novamente e siga o protocolo do seu médico. Emergência: 192 (SAMU).', channelId: 'hipo_som', schedule: { at: new Date(at), allowWhileIdle: true } }], granted);
    } catch (e) { syncFail('hypo', e); }
  }
/* @clinico:fim */
  const hypoRun = serial('hypo', () => hypoSync());
  window.hypoSyncNow = hypoRun;
  /* O alerta do cronômetro já apareceu dentro do app: tira a notificação do sistema da mesma contagem para não repetir. */
  window.hypoNativeAck = async function () { const ln = LN(); if (!ln) return; try { await ln.cancel({ notifications: [{ id: HYPO_ID }] }); await ln.removeDeliveredNotifications({ notifications: [{ id: HYPO_ID }] }); } catch (e) { } };
  /* ---- Lembretes condicionais: medir 2 h depois da insulina rápida pré-prandial; some sozinho se passar 10 min sem medir ---- */
  const POST_MIN = 120, POST_WIN = 10, TBX = () => capP('TbExpire');
  const postId = ts => 310000 + (Math.floor(ts / 60000) % 100000);
  const rmDelivered = async ids => { try { if (ids.length) await LN().removeDeliveredNotifications({ notifications: ids.map(id => ({ id })) }); } catch (e) { } };
  const expCancel = async id => { try { const x = TBX(); if (x) await x.cancel({ id: String(id) }); } catch (e) { } };
  /* Existe alarme de medição "após/depois" do Meu tratamento até 45 min do horário deste aviso (nesse dia)? Então o aviso de 2 h depois da insulina não repete a mesma função. */
  const planPostCovers = (at, kind) => { try { if (!alCfg().plan) return false; const day = isoDate(new Date(at)); return arPostCovered(at, day, planAlarms(day).filter(a => window.arPhone('plan:' + a.key)), mkTs, kind); } catch (e) { return false; } };
  const postSync = serial('post', async () => {
    const ln = LN(); if (!ln || !cfgOk()) return;
    try {
      const c = alCfg(), now = Date.now(), recs = S.records.filter(r => !isEx(r) && !r.noTime && r.ts && r.glucose != null);
      const mm = (await Store.all('meta')).find(x => x.id === 'post-sched'), map = (mm && mm.value) || {};
      const want = {}, KEY = { fast: 'postFast', lunch: 'postLunch', dinner: 'postDinner' };
      const sig0 = JSON.stringify(map);
      for (const x of [...S.inslog].sort((p, q) => (p.ts || 0) - (q.ts || 0) || String(p.kind).localeCompare(String(q.kind)))) { /* ordem fixa: o id de cada aviso não muda de uma sincronização para outra */
        if (!alPhoneOn() || !KEY[x.kind] || !c[KEY[x.kind]] || !x.ts || !window.arPhone('post:' + x.kind)) continue;
        if (x.ts < now - (POST_MIN + POST_WIN + 5) * 60000 || x.ts > now + 60000) continue;
        const at = x.ts + POST_MIN * 60000; if (planPostCovers(at, x.kind)) continue; /* o tratamento já tem alarme de medição "após" por perto: um aviso só */
        let pid = postId(x.ts); while (want[pid]) pid = 310000 + ((pid - 310000 + 1) % 100000); /* duas insulinas no mesmo minuto não podem dividir o mesmo id (uma substituía a outra) */
        want[pid] = { at, kind: x.kind };
      }
      const hit = ocPostDone(Object.entries(want).map(([id, w]) => ({ id, ...w })), recs, 20, POST_WIN);
      for (const id of Object.keys(want)) want[id].done = !!hit[id];
      await rmDelivered(Object.keys(hit).map(Number));
      const gx = await window.gxApply(), cfg = gx ? window.gxPersistCfg() : {}, per = k => cfg['post:' + k], gxList = [], stop = [];
      /* o que DEVE estar na fila comum (vale mesmo que o agendamento falhe: é o que o diagnóstico cobra) */
      EXPECT.post = Object.entries(want).filter(([, w]) => { const d = new Date(w.at); return !w.done && !per(w.kind) && w.at > now + 3000 && !inQuiet(d.getHours(), d.getMinutes()); }).map(([id, w]) => ({ id: +id, at: w.at }));
      for (const [id, w] of Object.entries(want)) { if (w.done) stop.push(+id); else if (per(w.kind)) { const d = new Date(w.at); if (!inQuiet(d.getHours(), d.getMinutes())) gxList.push({ nav: nvQs({ d: 'm' }), id: +id, ref: 'post:' + w.kind, title: 'GLUXO · hora de medir', body: 'Meça a glicemia pós-prandial e registre no app.', once: w.at, min: per(w.kind) }); } }
      if (gx) await gx.sync({ cat: 'post', items: gxList, on: alPhoneOn() ? ['fast', 'lunch', 'dinner'].filter(k => c[KEY[k]] && per(k) && window.arPhone('post:' + k)).map(k => 'post:' + k) : [], stop });
      /* aviso que o app acha que agendou mas o Android não tem mais (forçar parada, falha anterior): entra de novo, com o mesmo id */
      const qNow = new Set(((await ln.getPending()).notifications || []).map(n => n.id)), alive = await liveAlarms(Object.keys(map).map(Number));
      for (const [id, v] of Object.entries(map)) if (v.at > now + 3000 && (!qNow.has(+id) || (alive && !alive.has(+id)))) delete map[id];
      const drop = [];
      for (const [id, v] of Object.entries(map)) {
        const w = want[id];
        if (!w || w.done || per(w.kind) || w.at !== v.at || now > v.at + POST_WIN * 60000) { drop.push(+id); delete map[id]; }
      }
      if (drop.length) {
        try { await ln.cancel({ notifications: drop.map(id => ({ id })) }); await rmDelivered(drop); for (const id of drop) await expCancel(id); }
        catch (e) { syncFail('post', e); } /* os ids continuam pendentes: a limpeza de sobras abaixo e a próxima passada tentam de novo */
      }
      const add = [];
      for (const [id, w] of Object.entries(want)) {
        if (w.done || per(w.kind) || map[id] || w.at <= now + 3000) continue;
        const d = new Date(w.at); if (inQuiet(d.getHours(), d.getMinutes())) continue;
        add.push({ id: +id, at: w.at, kind: w.kind });
      }
      if (add.length && (await hasPerm())) {
        await channel('post', { id: 'pos_som', sound: 'gluxo_notification.wav', name: 'Medir 2 horas depois', description: 'Lembrete para medir a glicemia 2 horas após a insulina rápida pré-prandial', importance: 4, vibration: true });
        await lnSchedule(add.map(a => ({ actionTypeId: 'TB_MED', extra: { nv: { d: 'm' } }, id: a.id, title: 'GLUXO · hora de medir', body: 'Faz 2 horas desde a insulina ' + ({ fast: 'do jejum', lunch: 'do almoço', dinner: 'do jantar' }[a.kind]) + '. Meça a glicemia pós-prandial e registre no app.', channelId: 'pos_som', schedule: { at: new Date(a.at), allowWhileIdle: true } })));
        for (const a of add) { map[a.id] = { at: a.at }; try { const x = TBX(); if (x) await x.schedule({ id: String(a.id), at: String(a.at + POST_WIN * 60000) }); } catch (e) { } }
      }
      if (JSON.stringify(map) !== sig0) await Store.put('meta', { id: 'post-sched', value: map }); /* só grava quando mudou (antes gravava a cada minuto) */
      /* sobras da faixa (ex.: o registro foi apagado e o mapa perdeu o id): só cancela ids desta categoria */
      try { const keep = new Set(Object.keys(map).map(Number)), pend = ((await ln.getPending()).notifications || []).map(n => n.id).filter(id => id >= 310000 && id < 410000 && !keep.has(id)); if (pend.length) await ln.cancel({ notifications: pend.map(id => ({ id })) }); } catch (e) { syncFail('post', e); }
    } catch (e) { syncFail('post', e); }
  });
  /* se a notificação já passou dos 10 minutos e o app estava fechado sem o relógio nativo, limpa ao voltar */
  async function postClean() {
    const ln = LN(); if (!ln || !cfgOk()) return;
    try {
      const mm = (await Store.all('meta')).find(x => x.id === 'post-sched'), map = (mm && mm.value) || {}, now = Date.now(), old = Object.entries(map).filter(([, v]) => now > v.at + POST_WIN * 60000).map(([id]) => +id);
      if (old.length) await rmDelivered(old);
    } catch (e) { }
  }
  /* Alarmes do "Meu tratamento": insulina, remédios, medições (diários) e troca do cateter da bomba (no dia) */
  const plDoneToday = a => { plDoneRoll(); const day = S.planDone.day; return plSkipped(a) || S.planDone.map[a.key] === 1 || (a.sec === 'Insulina' && !!plInsMatched(day)[plOccId(day, a.key)]) || (a.sec === 'Medição' && plCheckDone(a.time, a.label)); }; /* planAgain: uma mudança que chega durante a gravação não é mais descartada (antes o agendamento ficava com o estado antigo) */
  /* Faixa própria do tratamento: 500000-699999 e 900000 (cateter). A faixa 710000-789999 é dos alertas personalizados e não pode se cruzar com esta. */
  const PLAN_MIN = 500000, PLAN_MAX = 700000, PUMP_ID = 900000, inPlan = id => (id >= PLAN_MIN && id < PLAN_MAX) || id === PUMP_ID;
  const planHash = key => { let h = 0; for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return PLAN_MIN + (h % (PLAN_MAX - PLAN_MIN)); };
  /* insulina: a última dose registrada NAQUELE horário; a dose do cadastro (única para todos) só vale quando há um horário só */
  const plDoseTxt = a => {
    if (a.sec !== 'Insulina') return a.sec === 'Medição' ? '' : a.dose;
    const it = plItemOf(a); if (!it) return '';
    const u = trLastUnits(it, S.inslog, false, '', a.time);
    return u != null ? fU(u) : trTimes(it).length === 1 ? a.dose : '';
  };
  const plBase = a => ({ title: a.sec === 'Medição' ? 'GLUXO · hora de medir' : 'GLUXO · hora do tratamento', body: (a.label || a.sec) + ' · ' + a.time + (plDoseTxt(a) ? ' · ' + plDoseTxt(a) : ''), channelId: 'tratamento_som' });
  /* Adiar no app (10 min) também agenda um aviso ÚNICO no Android (faixa 800000-849999), para o adiamento valer com o app fechado */
  const PLS_MIN = 800000, PLS_MAX = 850000, inPlanSn = id => id >= PLS_MIN && id < PLS_MAX;
  window.TB_PLAN_IDS = {}; /* chave do alarme -> ids do Android (recorrentes e adiamento), para tirar da bandeja o que já foi confirmado */
  window.tbPlanAck = async key => {
    const ln = LN(); if (!ln || !key) return; const ids = (window.TB_PLAN_IDS[key] || []).slice();
    try { const d = ((await ln.getDeliveredNotifications()).notifications || []).filter(n => ids.includes(n.id)).map(n => ({ id: n.id })); if (d.length) await ln.removeDeliveredNotifications({ notifications: d }); } catch (e) { }
  };
  const planSync = serial('plan', async () => {
    const ln = LN(); if (!ln || !cfgOk() || typeof planAlarms !== 'function') return;
    try {
      await remTimesLoad();
      const gx = await window.gxApply(), gxList = [], gxPump = [], gxCfg = () => gx ? window.gxPersistCfg() : {};
      const mm = (await Store.all('meta')).find(x => x.id === 'plan-sched'), legacy = ((mm && mm.value) || []).filter(id => typeof id === 'number' && !inPlan(id) && id !== HYPO_ID);
      const pk = {}, used = new Set(), list = [], mkId = key => { let n = planHash(key); while (used.has(n)) n = n + 1 >= PLAN_MAX ? PLAN_MIN : n + 1; used.add(n); return n; };
      if (alCfg().plan && alPhoneOn()) {
        const p = S.plan, on = k => p.types.includes(k), seen = new Set();
        /* lista única vinda do cadastro (plCollect): só horários e doses que a pessoa definiu; desligados ficam de fora */
        const quietOn = !!alCfg().plQuiet;
        for (const a of plCollect(false)) {
          if (!parseTime(a.time) || seen.has(a.key)) continue; seen.add(a.key); const [h, m] = a.time.split(':').map(Number); if (quietOn && inQuiet(h, m)) continue;
          if (arPlanYields({ ...a, basal: a.sec === 'Insulina' && plAlarmKind(a) === 'basal' }, remDaily)) continue;
          const base = plBase(a);
          const days = a.days && a.days.length && a.days.length < 7 ? a.days : null;
          if (!window.arPhone('plan:' + a.key)) continue;
          const every = gxCfg()['plan:' + a.key];
          const done = plDoneToday(a);
          if (done) { const ids = days ? days.map(d => mkId(a.key + '#' + d)) : [mkId(a.key)]; try { await ln.removeDeliveredNotifications({ notifications: ids.map(id => ({ id })) }); } catch (e) { } ids.forEach(id => used.delete(id)); }
          if (every || (gx && done)) {
            const st = S.planDone.map[a.key], b = plBase(a);
            const it = a.sec === 'Insulina' ? plItemOf(a) : null;
            gxList.push({ nav: nvQs(nvPlan(a)), rec: a.sec === 'Insulina' ? { occ: plOccId('{day}', a.key), kind: plAlarmKind(a), name: it && it.name, insulin: it && it.name, insId: it ? it.id : '', sched: a.time, src: 'tratamento' } : null, id: mkId(a.key), ref: 'plan:' + a.key, key: a.key, title: b.title, body: b.body, hour: h, minute: m, min: every || 0, days: arDayMask(days), doneUntil: done ? new Date().setHours(23, 59, 59, 999) : plDoneBefore(a), snooze: !done && typeof st === 'number' && st > 1 ? st : 0 });
            continue;
          }
          const reg = id => { (pk[a.key] = pk[a.key] || []).push(id); return id; };
          if (!days) list.push(nvAdd({ id: reg(mkId(a.key)), ...base, schedule: { on: { hour: h, minute: m }, allowWhileIdle: true } }, nvPlan(a)));
          else for (const d of days) list.push(nvAdd({ id: reg(mkId(a.key + '#' + d)), ...base, schedule: { on: { weekday: d + 1, hour: h, minute: m }, allowWhileIdle: true } }, nvPlan(a))); /* weekday do Capacitor: 1 = domingo */
        }
        if (on('bomba') && p.pump.alarm && p.pump.lastChange) {
          const due = isoDate(new Date(addDays(mkTs(p.pump.lastChange, '12:00'), p.pump.siteDays))), at = mkTs(due, p.pump.siteTime || '08:00');
          const quiet = alCfg().plQuiet && inQuiet(new Date(at).getHours(), new Date(at).getMinutes());
          if (!window.arPhone('pump')) { } else if (!quiet && gxCfg().pump) gxPump.push({ id: PUMP_ID, ref: 'pump', title: 'GLUXO · bomba de insulina', body: 'Hora de trocar o cateter.', once: at, min: gxCfg().pump });
          else if (at > Date.now() && !quiet) list.push({ id: PUMP_ID, title: 'GLUXO · bomba de insulina', body: 'Hora de trocar o cateter.', channelId: 'tratamento_som', schedule: { at: new Date(at), allowWhileIdle: true } });
        }
      }
      const granted = list.length ? await hasPerm() : true;
      if (list.length && granted) { await channel('plan', { id: 'tratamento_som', sound: 'gluxo_notification.wav', name: 'Meu tratamento', description: 'Horários de insulina, remédios, medições e troca do cateter', importance: 4, vibration: true }); }
      await reconcile('plan', inPlan, list, granted);
      if (gx) {
        await gx.sync({ cat: 'plan', items: gxList });
        await gx.sync({ cat: 'pump', items: gxPump, on: alCfg().plan && alPhoneOn() && gxCfg().pump ? ['pump'] : [] });
      }
      { /* adiamentos pendentes do tratamento (um aviso único por alarme adiado) */
        const sn = [], usedSn = new Set(), snId = key => { let h = 0; for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0; let n = PLS_MIN + (h % (PLS_MAX - PLS_MIN)); while (usedSn.has(n)) n = n + 1 >= PLS_MAX ? PLS_MIN : n + 1; usedSn.add(n); return n; };
        if (alCfg().plan && alPhoneOn()) { plDoneRoll(); const nowS = Date.now(); for (const a of planAlarms(S.planDone.day)) { const st = S.planDone.map[a.key]; if (a.pump || plDoneToday(a) || gxCfg()['plan:' + a.key] || !window.arPhone('plan:' + a.key) || typeof st !== 'number' || st <= nowS + 3000) continue; const id = snId(a.key); (pk[a.key] = pk[a.key] || []).push(id); const b = plBase(a); sn.push(nvAdd({ id, ...b, body: b.body + ' (adiado)', schedule: { at: new Date(st), allowWhileIdle: true } }, nvPlan(a))); } }
        const grantedSn = sn.length ? await hasPerm() : true;
        await reconcile('plsn', inPlanSn, sn, grantedSn);
      }
      window.TB_PLAN_IDS = pk;
      if (legacy.length) { try { await ln.cancel({ notifications: legacy.map(id => ({ id })) }); } catch (e) { syncFail('plan', e); } try { caSync(); } catch (e) { } } /* ids do esquema antigo (faixa que cruzava com a dos alertas personalizados) */
      const n = granted ? list.length : 0, ch = window.TB_PLAN_N !== n || (list.length && window.TB_PLAN_PERM !== granted);
      window.TB_PLAN_N = n; if (list.length) window.TB_PLAN_PERM = granted; if (ch && S.route === 'esquemas' && !document.getElementById('sheet-bg') && !/INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) { try { render(); } catch (e) { } }
      await Store.put('meta', { id: 'plan-sched', value: list.map(x => x.id).concat(FAIL.plan ? legacy : []) });
    } catch (e) { syncFail('plan', e); }
  });
  { const _put = Store.put; Store.put = function (st, v) { const r = _put.apply(this, arguments); if (st === 'meta' && v && (v.id === 'plan' || v.id === 'alerts')) { setTimeout(planSync, 150); setTimeout(remResync, 300); } if (st === 'inslog') Promise.resolve(r).then(() => setTimeout(planSync, 400)); return r; }; }
  { const _del = Store.del; Store.del = function (st) { const r = _del.apply(this, arguments); if (st === 'inslog') Promise.resolve(r).then(() => setTimeout(planSync, 400)); return r; }; }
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
  const CA_IN = id => id >= 710000 && id < 790000; 
  window.caNativeSync = serial('ca', async list => { /* chamada durante a gravação: vale a última lista */
    const ln = LN(); if (!ln || !cfgOk()) return;
    try {
      const now = Date.now(), fut = alPhoneOn() ? (list || []).filter(x => x.at > now + 3000 && window.arPhone('ca:' + x.ruleId)) : [], granted = fut.length ? await hasPerm() : true;
      if (fut.length && granted) { await channel('ca', { id: 'alertasp_som', sound: 'gluxo_notification.wav', name: 'Alertas personalizados', description: 'Avisos que você configurou no GLUXO', importance: 4, vibration: true }); }
      const gx = await window.gxApply(), cfg = gx ? window.gxPersistCfg() : {}, per = x => cfg['ca:' + x.ruleId];
      if (gx) await gx.sync({ cat: 'ca', items: fut.filter(per).map(x => ({ nav: nvQs(nvCa(x.ruleId)), id: x.id, ref: 'ca:' + x.ruleId, title: x.title, body: x.body, once: x.at, min: per(x) })), on: alPhoneOn() ? (S.ca.rules || []).filter(r => r.on && cfg['ca:' + r.id] && window.arPhone('ca:' + r.id)).map(r => 'ca:' + r.id) : [], stop: S.caDoneIds || [] });
      const off = S.caDoneIds || [];
      await rmDelivered(off);
      await reconcile('ca', CA_IN, fut.filter(x => !per(x)).map(x => nvAdd({ id: x.id, title: x.title, body: x.body, largeBody: x.body, channelId: 'alertasp_som', extra: { route: 'alertasp', rule: x.ruleId, rec: x.recId || '' }, schedule: { at: new Date(x.at), allowWhileIdle: true } }, nvCa(x.ruleId))), granted);
    } catch (e) { syncFail('ca', e); }
  });
  /* Ouvinte ÚNICO dos toques: o Capacitor entrega o evento guardado (app fechado) só ao primeiro ouvinte registrado. */
  try { const l0 = LN(); if (l0 && l0.addListener) l0.addListener('localNotificationActionPerformed', ev => tbNotif(ev.actionId, ev && ev.notification && ev.notification.extra)); } catch (e) { }
  /* alarme persistente: evento próprio do GxPersist (um só ouvinte, guardado até o app carregar; não passa pelos links de login/pagamento) */
  try { const G = capP('GxPersist'); if (G && G.addListener) G.addListener('nav', e => tbNavUrl(e && e.url)); } catch (e) { }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) window.gxResync(); });
  setTimeout(notifInit, 5000);
  const gxRead = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  window.gxPersistCfg = () => window.arPsRead();
  window.gxPersistSet = (ref, min) => window.arChPut(ref, { r: min > 0 ? Math.min(10080, Math.round(min)) : 0 });
  async function gxEvent(e) {
    if (e.type === 'done' && e.rec) { /* a WebView em segundo plano pode já ter gravado: traz o registro para a memória e não duplica */
      const occ = e.rec.occ.replace('{day}', isoDate(new Date(e.base))), saved = (await Store.all('inslog')).find(x => x.occ === occ);
      if (saved && !S.inslog.some(x => x.occ === occ)) {
        S.inslog.push(saved); S.inslog.sort((a, b) => a.ts - b.ts);
        if (saved.kind === 'basal' && (!S.ins.basalTs || saved.ts > S.ins.basalTs)) S.ins.basalTs = saved.ts;
        if (saved.kind !== 'extra' && saved.date === isoDate(new Date())) setSkip(saved.kind, false);
        insSync(); await insSave();
      }
    }
    if (e.type === 'off') { await window.gxPersistSet(e.ref, 0); return; }
    const day = isoDate(new Date(e.base)), cat = e.ref.split(':')[0], id = e.ref.slice(cat.length + 1);
    if (cat === 'ir') {
      const r = irById(id); if (r) { const key = irKey(day, id, r.time), name = irName(r); await doseConfirm({ kind: irLogKind(r), name, occ: irOccId(key), rem: id, sched: r.time, insulin: name, insId: r.itemId || '', src: 'lembrete', ts: e.t }); S.ir.state[key] = 'done'; await irSave(); }
    } else if (cat === 'plan') {
      const a = plCollect(true).find(x => x.key === e.key);
      if (a && a.sec === 'Insulina') { const it = plItemOf(a); await doseConfirm({ kind: plAlarmKind(a), name: it && it.name, occ: plOccId(day, a.key), insulin: it && it.name, insId: it ? it.id : '', sched: a.time, src: 'tratamento', ts: e.t }); }
      if (day === S.planDone.day) S.planDone.map[e.key] = 1;
      await adSave();
    } else if (cat === 'pump') { S.plan.pump.lastChange = isoDate(new Date(e.t)); await plSave(); }
  }
  let gxChain = Promise.resolve();
  /* O que vai para o alarme próprio (repetição, ou ocorrência de hoje já cumprida) também é aviso esperado: registra junto com o que vai para a fila comum. */
  const gxTracked = gx => ({ drain: () => gx.drain(), sync: o => { EXPECT['gx:' + o.cat] = (o.items || []).map(x => ({ id: x.id, at: x.once || 0, gx: true })); return gx.sync(o); } });
  /* Aplica primeiro o que foi feito na notificação; só então alguém pode reagendar. */
  window.gxApply = () => {
    const run = gxChain.then(async () => {
      const gx = capP('GxPersist'); if (!gx || !cfgOk() || !S.adReady || !S.irReady) return null;
      plDoneRoll();
      const ev = gxRead('gx-queue', []).concat(((await gx.drain()) || {}).events || []), left = [];
      if (!ev.length) return gxTracked(gx);
      for (const e of ev) {
        try { await gxEvent(e); localStorage.setItem('gx-done', JSON.stringify([e].concat(gxRead('gx-done', [])).slice(0, 100))); } catch (x) { console.error(x); left.push(e); }
      }
      localStorage.setItem('gx-queue', JSON.stringify(left));
      try { render(); } catch (x) { }
      return gxTracked(gx);
    });
    gxChain = run.catch(() => null); return gxChain;
  };
  window.gxResync = () => { window.tbPlanSync(); remResync(); postSync(); try { caSync(); } catch (e) { } try { window.TB_IR_NATIVE.sync(); } catch (e) { } };
  { let t = 0; const later = st => { if (st === 'records' || st === 'inslog') { clearTimeout(t); t = setTimeout(() => window.gxResync(), 500); } };
    for (const fn of ['putMany', 'delMany']) { const orig = Store[fn]; Store[fn] = function (st) { const r = orig.apply(this, arguments); Promise.resolve(r).then(() => later(st), () => { }); return r; }; } }
  window.gxAvail = () => !!capP('GxPersist'); /* o alarme persistente (repetir a notificação) é uma opção de cada alerta na Central de Alertas */
  /* virada do dia com o app aberto: refaz os avisos com o estado do novo dia */
  let dayNow = isoDate(new Date());
  let retries = 0;
  setInterval(() => { if (!Object.keys(FAIL).length) retries = 0; else if (retries++ < 3) { window.gxResync(); hypoRun(); } tzCheck(); postClean(); postSync(); const d = isoDate(new Date()); if (d !== dayNow) { dayNow = d; window.gxResync(); } }, 60000);
  /* Permissão de notificações revogada/devolvida no Android: avisa uma vez por sessão (as configurações continuam salvas) e, quando voltar, refaz os agendamentos sem duplicar (ids fixos). */
  let permPrev = null, permWarned = false;
  async function permWatch() {
    const ln = LN(); if (!ln || !cfgOk()) return;
    try {
      const p = (await ln.checkPermissions()).display;
      if (p === 'granted') { if (permPrev && permPrev !== 'granted') { permWarned = false; window.tbCfgReady(); } }
      else if (!permWarned) {
        const rm = (await Store.all('meta')).find(x => x.id === 'rem-active');
        if (alPhoneOn() && ((rm && rm.value) || (S.ir && S.ir.on) || (alCfg().plan && typeof plCollect === 'function' && plCollect(false).length))) { permWarned = true; toast('As notificações do GLUXO estão desligadas no Android. Seus lembretes continuam salvos e voltam a tocar quando você permitir.'); }
      }
      permPrev = p;
    } catch (e) { }
  }
  window.tbPermWatch = permWatch;
  setTimeout(permWatch, 8000);
  /* Barra de status integrada ao app: fundo da janela = cor do cabeçalho (--bg), ícones brancos no tema escuro e escuros no claro (contraste). O Capacitor refaz o estilo ao girar a tela
     ou mudar o modo do sistema; por isso a sincronização também roda nesses eventos. */
  let barsLast = '';
  const barsSync = (() => {
    let t = 0, forcar = false;
    const run = force => {
      try {
        const TS = capP('TbSettings'); if (!TS || typeof TS.systemBars !== 'function') return;
        const d = document.documentElement;
        /* Splash e tela de entrada: barra preta e lisa (o brilho só aparece a partir da tela inicial). */
        const capa = !!(document.getElementById('tb-splash') || document.getElementById('tb-gate'));
        const claro = !capa && d.getAttribute('data-theme') === 'light';
        let bg = capa ? '#000000' : (getComputedStyle(d).getPropertyValue('--bg') || '').trim();
        if (!/^#[0-9a-f]{6}$/i.test(bg)) bg = claro ? '#F6F2F0' : '#08070A';
        /* Brilho do indicador geral (mesma cor que neon.css aplica no topo), só quando há estado ambiente na tela. */
        let glow = '';
        const am = capa ? null : ({ normal: '--amb-ok', attention: '--amb-warn', critical: '--amb-bad' })[d.getAttribute('data-amb')];
        if (am) {
          const m = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)/.exec(getComputedStyle(d).getPropertyValue(am) || '');
          if (m) {
            const a = m[4] === undefined ? 1 : (String(m[4]).endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4])), h = n => ('0' + Math.max(0, Math.min(255, Math.round(+n))).toString(16)).slice(-2);
            glow = '#' + h(a * 255) + h(m[1]) + h(m[2]) + h(m[3]);
          }
        }
        /* Só chama o nativo quando algo mudou (ou a pedido, após girar a tela / voltar ao app): chamadas repetidas mexem nos insets da janela. */
        const chave = bg + '|' + claro + '|' + glow; if (!force && chave === barsLast) return; barsLast = chave;
        const p = TS.systemBars({ bg, light: claro, glow }); if (p && p.catch) p.catch(() => { });
      } catch (e) { }
    };
    return force => { if (force === true) forcar = true; clearTimeout(t); t = setTimeout(() => { const f = forcar; forcar = false; run(f); }, 60); };
  })();
  try {
    barsSync(true);
    new MutationObserver(() => barsSync()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-amb'] });
    new MutationObserver(() => barsSync()).observe(document.body, { childList: true });  /* splash / tela de entrada saindo */
    window.addEventListener('orientationchange', () => { barsSync(true); setTimeout(() => barsSync(true), 500); });  /* sem 'resize': o teclado dispara resize em sequência */
    document.addEventListener('visibilitychange', () => { if (!document.hidden) barsSync(true); });
  } catch (e) { }
  const AP = capP('App'); if (AP && AP.addListener) AP.addListener('resume', () => { tzCheck(); permWatch(); remResync(); setTimeout(diagFill, 800); postClean(); postSync(); hypoRun(); planSync(); try { caSync(); } catch (e) { } setTimeout(() => { try { if (typeof drvAuto === 'function') drvAuto(); } catch (e) { } }, 1500); });
  /* A faixa da falha foi dispensada, ou a cópia deu certo: tira a notificação do sistema (a mesma falha não fica na bandeja depois de resolvida). */
  window.drvNativeAck = async function () { const ln = LN(); if (!ln) return; try { await ln.cancel({ notifications: [{ id: 998 }] }); } catch (e) { } try { await ln.removeDeliveredNotifications({ notifications: [{ id: 998 }] }); } catch (e) { } };
  /* backup programado no Drive falhou: avisa também com notificação do Android */
  window.addEventListener('tb-drv-fail', async ev => {
    try {
      const ln = LN(); if (!ln || !alPhoneOn() || !(await hasPerm())) return;
      try { await ln.createChannel({ id: 'backup', name: 'Cópia no Drive', description: 'Avisos de falha da cópia programada', importance: 3 }); } catch (e) { }
      await lnSchedule([{ id: 998, title: 'GLUXO · cópia não concluída', body: ((ev && ev.detail) || 'A cópia no Google Drive falhou.') + ' Abra o app para tentar de novo.', channelId: 'backup', schedule: { at: new Date(Date.now() + 1500) } }]);
    } catch (e) { console.error(e); }
  });
  const _loadAll = loadAll;
  loadAll = async function () { const r = await _loadAll.apply(this, arguments); hypoRun(); postSync(); return r; };
  setTimeout(hypoRun, 2000); setTimeout(() => { try { caSync(); } catch (e) { } }, 3000);
  document.addEventListener('change', e => { if (e.target.closest('.al-on, .al-sel, .al-tm')) setTimeout(() => { hypoRun(); postSync(); remResync(); try { caSync(); } catch (x) { } try { irSync(100); } catch (x) { } }, 60); });
  /* “Entendi” num alerta personalizado: tira da bandeja do Android o mesmo aviso (uma ocorrência, uma confirmação, em qualquer canal) */
  window.caNativeAck = async id => { const ln = LN(); if (!ln || !id) return; try { await ln.cancel({ notifications: [{ id }] }); await ln.removeDeliveredNotifications({ notifications: [{ id }] }); } catch (e) { } };
  /* ---- Diagnóstico: leitura real do Android (permissão, bloqueio, horário exato, bateria) e do que está de fato na fila ---- */
  const CH_IDS = ['lembretes_som', 'hipo_som', 'pos_som', 'tratamento_som', 'alertasp_som', 'backup', 'insrem_som', 'teste_som', 'persist_som'];
  const CAT = { rem: 'Lembretes diários', plan: 'Meu tratamento', plsn: 'Adiamentos do tratamento', pump: 'Troca do cateter', post: 'Medir 2 horas depois', hypo: 'Reavaliação', ca: 'Alertas personalizados', ir: 'Lembretes de insulina' };
  const catName = k => CAT[k.replace('gx:', '')] || k;
  /* Passada completa, na ordem (os lembretes diários vêm antes do tratamento, que depende deles). force = refaz mesmo o que parece igual; nada é apagado das configurações. */
  async function syncAll(force) {
    if (force) { clearSigs(); Object.keys(FAIL).forEach(k => delete FAIL[k]); }
    const ir = window.TB_IR_NATIVE;
    if (ir) await ir.sync(!!force);
    await remResync(); await planSync(); await postSync(); await postClean(); await hypoRun();
    try { caSync(); } catch (e) { syncFail('ca', e); }
    await new Promise(r => setTimeout(r, 600)); /* reagendamentos encadeados (150 a 400 ms) */
    if (!(await syncIdle())) throw new Error('o Android demorou demais para responder');
  }
  let booted = null, diagNow = null;
  /* A ÚNICA contagem usada pelos dois quadros: avisos que deveriam estar agendados (fila comum + alarme próprio) conferidos no Android.
     Leituras simultâneas compartilham o mesmo resultado. */
  function diagRaw() { if (!diagNow) diagNow = diagRead().finally(() => { diagNow = null; }); return diagNow; }
  async function diagRead() {
    const ln = LN(), r = { perm: 'denied', sysEnabled: null, blocked: [], exact: 'na', battery: null, expected: null, pending: null, missing: [] };
    if (!ln) return r;
    r.perm = 'unknown'; /* leitura que falha não pode virar "negada" */
    for (let i = 0; i < 3 && r.perm === 'unknown'; i++) { try { const p = (await ln.checkPermissions()).display; r.perm = p === 'granted' ? 'granted' : p === 'denied' ? 'denied' : 'prompt'; } catch (e) { await new Promise(x => setTimeout(x, 400 * (i + 1))); } }
    try { r.trace = JSON.parse(localStorage.getItem('tb-chtrace') || '[]'); } catch (e) { }
    try { const t = capP('TbSettings'), st = t && await t.status(); if (st) { r.sysEnabled = st.notifications !== false; if (typeof st.battery === 'boolean') r.battery = st.battery; if (typeof st.exact === 'boolean') r.exact = st.exact ? 'granted' : 'denied'; } } catch (e) { }
    if (r.exact === 'na') { try { const x = await ln.checkExactNotificationSetting(); r.exact = x.exact_alarm === 'granted' ? 'granted' : 'denied'; } catch (e) { r.exact = 'unknown'; } }
    try { r.blocked = ((await ln.listChannels()).channels || []).filter(c => CH_IDS.includes(c.id) && c.importance === 0).map(c => c.name || c.id); } catch (e) { }
    try {
      if (!cfgOk()) return r;
      /* logo depois de abrir, o registro ainda está incompleto: faz a passada completa antes de contar */
      if (!booted) booted = syncAll(false).catch(e => { console.error(e); });
      await booted; if (!(await syncIdle())) return r;
      const now = Date.now(), want = new Map();
      for (const k of Object.keys(EXPECT)) for (const x of EXPECT[k]) if (!x.at || x.at > now + 3000) want.set((x.gx ? 'gx:' : 'ln:') + x.id, { id: x.id, gx: !!x.gx, cat: k });
      const all = [...want.values()], lnW = all.filter(x => !x.gx), gxW = all.filter(x => x.gx);
      const pend = new Set(((await ln.getPending()).notifications || []).map(n => n.id)), live = await liveAlarms(lnW.map(x => x.id));
      let armed = new Set(), over = new Set();
      const GX = capP('GxPersist');
      if (gxW.length && GX && typeof GX.status === 'function') { const st = (await GX.status({ ids: gxW.map(x => x.id) })) || {}; armed = new Set(st.armed || []); over = new Set(st.done || []); }
      const due = all.filter(x => !(x.gx && over.has(x.id))); /* aviso único já concluído na notificação não é mais esperado */
      const miss = due.filter(x => x.gx ? !armed.has(x.id) : !(pend.has(x.id) && (!live || live.has(x.id))));
      r.expected = due.length; r.pending = due.length - miss.length;
      r.missing = [...new Set(miss.map(x => catName(x.cat)))];
      r.failed = [...new Set(Object.keys(FAIL).map(catName))];
      r.ids = due.map(x => x.id); r.missingIds = miss.map(x => x.id); r.failedCats = Object.keys(FAIL);
    } catch (e) { console.error(e); }
    window.TB_DEV = r; paintChips();
    return r;
  }
  window.TB_DIAG_RAW = diagRaw;
  /* Estado REAL de cada alerta da Central, pela última leitura do Android: ids do aviso x o que foi confirmado. */
  const alertIds = a => {
    if (a.src === 'rem') return [REM_ID[a.ref]];
    if (a.src === 'pump') return [PUMP_ID];
    if (a.src === 'ca') return (S._caList || []).filter(x => x.ruleId === a.ref).map(x => x.id);
    const ref = String(a.persistRef || '');
    if (ref.startsWith('plan:')) return window.TB_PLAN_IDS[ref.slice(5)] || [planHash(ref.slice(5))];
    if (ref.startsWith('ir:')) { const m = irIdMap(S.ir), p = ref.slice(3) + '#'; return Object.keys(m).filter(k => k.startsWith(p)).map(k => m[k]); }
    return [];
  };
  window.arDevState = a => {
    const d = window.TB_DEV; if (!d) return { t: 'Verificando', c: '' };
    if (d.perm === 'prompt') return { t: 'Sem permissão', c: 'bad' };
    if (d.perm === 'denied' || d.sysEnabled === false) return { t: 'Bloqueado', c: 'bad' };
    if (d.perm === 'unknown' || !d.ids) return { t: 'Verificando', c: '' };
    const cat = String(a.persistRef || (a.src === 'pump' ? 'pump' : a.src)).split(':')[0], ids = alertIds(a);
    if (ids.some(i => d.missingIds.includes(i)) || d.failedCats.some(k => k.replace('gx:', '') === cat || (cat === 'plan' && k === 'plsn'))) return { t: 'Falha', c: 'bad' };
    return ids.some(i => d.ids.includes(i)) ? { t: 'Agendado', c: 'ok' } : { t: 'Ligado', c: 'ok' };
  };
  function paintChips() {
    if (typeof arChip !== 'function' || !document.querySelector('[data-ar-row]')) return;
    const by = new Map(arNow().all.map(a => [String(a.id), a]));
    document.querySelectorAll('[data-ar-row]').forEach(row => { const a = by.get(row.getAttribute('data-ar-row')), el = row.querySelector('.ap-chip'); if (!a || !el) return; const c = arChip(a); el.textContent = c.t; el.className = 'ap-chip ' + c.c; });
  }
  /* ---- Teste isolado: id 999 e canal próprios, aviso único (não repete), identificado como TESTE e removido da bandeja depois ---- */
  const TEST_ID = 999, TEST_KEEP = 10 * 60000;
  let bgFrom = 0;
  { const AP0 = capP('App'); if (AP0 && AP0.addListener) AP0.addListener('appStateChange', st => { try { if (!st.isActive) { bgFrom = Date.now(); localStorage.setItem('tb-bg', JSON.stringify({ from: bgFrom, to: 0 })); } else { const o = JSON.parse(localStorage.getItem('tb-bg') || 'null'); if (o && !o.to) localStorage.setItem('tb-bg', JSON.stringify({ from: o.from, to: Date.now() })); } } catch (e) { } }); }
  async function notifTest() {
    const ln = LN(); if (!ln) return 'na';
    if (!(await ensurePerm())) return 'noperm';
    try { await ln.createChannel({ id: 'teste_som', sound: 'gluxo_notification.wav', name: 'Teste de notificações', description: 'Aviso de teste do GLUXO', importance: 4, vibration: true }); } catch (x) { }
    try { await ln.cancel({ notifications: [{ id: TEST_ID }] }); await ln.removeDeliveredNotifications({ notifications: [{ id: TEST_ID }] }); } catch (x) { }
    const at = Date.now() + 10000;
    await lnSchedule([{ id: TEST_ID, title: 'TESTE · GLUXO', body: 'Este é só um teste de notificação. Não é um lembrete e nada foi registrado.', channelId: 'teste_som', schedule: { at: new Date(at), allowWhileIdle: true } }]);
    try { const x = TBX(); if (x) await x.schedule({ id: String(TEST_ID), at: String(at + TEST_KEEP) }); } catch (x) { } /* o Android tira o aviso da bandeja sozinho, mesmo com o app fechado */
    try { localStorage.setItem('tb-test', JSON.stringify({ at })); localStorage.removeItem('tb-bg'); } catch (x) { }
    return 'ok';
  }
  window.TB_NOTIF_TEST = notifTest;
  /* Resultado do último teste: só afirma o que o Android confirma (aviso na bandeja) e se o app estava mesmo fechado na hora */
  async function testReport() {
    let t = null; try { t = JSON.parse(localStorage.getItem('tb-test') || 'null'); } catch (e) { } if (!t || !t.at) return '';
    const ln = LN(), now = Date.now(), hm = new Date(t.at).toTimeString().slice(0, 8); if (now < t.at) return 'Teste agendado para ' + hm + '. Feche o app e aguarde.';
    let pend = false, got = !!t.got; try { pend = ((await ln.getPending()).notifications || []).some(n => n.id === TEST_ID); } catch (e) { }
    if (!got) { try { got = ((await ln.getDeliveredNotifications()).notifications || []).some(n => n.id === TEST_ID); } catch (e) { } if (got) { t.got = true; try { localStorage.setItem('tb-test', JSON.stringify(t)); } catch (e) { } } }
    let bg = false; try { const o = JSON.parse(localStorage.getItem('tb-bg') || 'null'); bg = !!(o && o.from <= t.at && (!o.to || o.to >= t.at)); } catch (e) { }
    if (now > t.at + TEST_KEEP) { try { await ln.removeDeliveredNotifications({ notifications: [{ id: TEST_ID }] }); } catch (e) { } if (!got) return 'O último teste (' + hm + ') não chegou à bandeja. Veja as linhas acima e as configurações do Android.'; }
    if (got) return bg ? 'O aviso de teste chegou às ' + hm + ' com o app fechado. A entrega funcionou neste momento.' : 'O aviso de teste chegou às ' + hm + ', mas o app estava aberto. Para provar a entrega com o app fechado, repita o teste e feche o app.';
    if (pend) return 'O teste das ' + hm + ' ainda está na fila do Android e não foi entregue. Isso pode indicar atraso (bateria, economia de energia).';
    return 'O teste das ' + hm + ' não apareceu. Se você não viu o aviso, o Android pode estar bloqueando ou atrasando: veja as linhas acima.';
  }
  /* a tela nunca fica com número velho: os dois quadros são relidos juntos, do mesmo resultado */
  async function diagRefresh() { await Promise.all([diagFill(), typeof irStatusRefresh === 'function' ? irStatusRefresh() : null]); }
  let diagT = 0;
  function diagLater() { clearTimeout(diagT); diagT = setTimeout(() => { if (!resyncing && document.getElementById('nt-diag')) diagRefresh().catch(() => { }); }, 500); }
  let resyncing = null;
  const paintBusy = () => document.querySelectorAll('[data-act="nt-resync"], [data-act="ir-resync"]').forEach(b => { b.disabled = true; b.setAttribute('aria-busy', 'true'); b.textContent = 'Refazendo o agendamento…'; });
  /* "Refazer agendamento" (os dois quadros): reconstrói todas as categorias, espera terminar, relê o Android e só então informa o resultado. */
  window.tbResyncAll = () => {
    if (resyncing) return resyncing;
    window.TB_RESYNC_MSG = ''; paintBusy();
    resyncing = (async () => {
      await null; let msg;
      try {
        if (!cfgOk()) throw new Error('os dados do app ainda estão carregando. Tente de novo em instantes');
        await syncAll(true);
        const d = await diagRaw(), bad = [...new Set([...Object.keys(FAIL).map(catName), ...(d.missing || [])])];
        const why = Object.entries(FAIL).map(([k, v]) => catName(k) + ': ' + v).join('; ');
        if (!alPhoneOn()) msg = 'As notificações no celular estão desligadas por você: nada a agendar.';
        else if (d.perm !== 'granted' || d.sysEnabled === false) msg = 'Não foi possível agendar: o Android não está permitindo as notificações do GLUXO.';
        else if (d.expected === null) msg = 'Não foi possível confirmar o agendamento no Android.';
        else if (bad.length) msg = 'Não foi agendado: ' + bad.join(', ') + '. Motivo: ' + (why || 'o Android não confirmou o aviso na fila') + '.';
        else if (!d.expected) msg = 'Concluído: não há avisos ativos para agendar.';
        else msg = 'Agendamento refeito: ' + d.pending + ' de ' + d.expected + ' aviso' + (d.expected === 1 ? '' : 's') + ' confirmado' + (d.expected === 1 ? '' : 's') + ' no Android.';
      } catch (e) { console.error(e); msg = 'Não foi possível refazer o agendamento: ' + failMsg(e) + '.'; }
      window.TB_RESYNC_MSG = msg; resyncing = null;
      try { await diagRefresh(); } catch (e) { }
      toast(msg); return msg;
    })();
    return resyncing;
  };
  document.addEventListener('click', async e => {
    const el = e.target.closest('[data-act^="nt-"]'); if (!el) return; const ln = LN(); if (!ln) return toast('Notificações não estão disponíveis neste aparelho.');
    try {
      const a = el.dataset.act, TS = capP('TbSettings');
      if (a === 'nt-perm') { const ok = await ensurePerm(); toast(ok ? 'Notificações permitidas.' : 'Permissão negada. Ative em Configurações do Android → Apps → GLUXO → Notificações.'); if (ok) window.tbCfgReady(); }
      else if (a === 'nt-settings') { try { if (TS) await TS.openNotifications(); else toast('Abra Configurações do Android → Apps → GLUXO → Notificações.'); } catch (x) { toast('Abra Configurações do Android → Apps → GLUXO → Notificações.'); } }
      else if (a === 'nt-exact') { try { if (TS) await TS.openExactAlarms(); else await ln.changeExactNotificationSetting(); } catch (x) { toast('Neste Android não é preciso permitir horários exatos.'); } }
      else if (a === 'nt-battery') { try { if (TS) await TS.openBattery(); else toast('Abra Configurações do Android → Apps → GLUXO → Bateria e escolha “Sem restrições”.'); } catch (x) { toast('Abra Configurações do Android → Apps → GLUXO → Bateria e escolha “Sem restrições”.'); } }
      else if (a === 'nt-resync') { await window.tbResyncAll(); return; }
      else if (a === 'nt-test') {
        const r = await notifTest();
        toast(r === 'ok' ? 'Teste agendado. Feche o app e aguarde 10 segundos.' : 'Permita as notificações do GLUXO nas configurações do Android.');
      }
    } catch (x) { console.error(x); toast('Não consegui concluir.'); }
    setTimeout(diagFill, 500);
  });
}
