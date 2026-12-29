/* ================= Episódio de hipoglicemia persistente + bolha contextual vermelha =================
   Regras puras: hypoepisode-core.js. Aqui ficam: gravação, ganchos nos fluxos existentes, bolha, menu, consulta e confirmações.
   Armazenamento: o MESMO mecanismo do app (IndexedDB, loja "meta", registro "hypo-episodes") + espelho síncrono em localStorage ("tb-he"),
   igual ao da bolha de alertas: vale o estado gravado mais recentemente (campo ts), então nada se perde se o sistema encerrar o app antes
   de a gravação assíncrona terminar. As medições continuam na loja "records"; o episódio guarda um instantâneo (id, data, hora, valor).
   A bolha é independente da bolha de alertas (#acb): não altera o código nem o comportamento dela. */
const HE = { st: heEmpty(), ready: false, open: false, timer: null, fresh: null };
/* A saudação (saudacao.js) pergunta UMA vez se a medição recém-salva é a de recuperação. */
function heTakeRecovery(id) { const yes = !!id && HE.fresh === id; if (yes) HE.fresh = null; return yes; }
const HE_ID = 'hypo-episodes', HE_MIR = 'tb-he', HB_W = 270, HB_H = 78;   /* cápsula da bolha de hipoglicemia (a bolha de alertas tem 56): grande o bastante para ler glicemia e tempo de relance */
const heId = () => 'he' + uid();
const heTm = ts => { const d = new Date(ts); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const heDt = ts => fmtDM(ts) + ' ' + heTm(ts);
const heSvg = (p, s) => `<svg viewBox="0 0 24 24" width="${s || 22}" height="${s || 22}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
/* ícones próprios (traço 24×24, padrão do iconset): escudo com sinal de atenção na bolha — nada de gota */
const HE_IC = {
  shield: '<path d="M12 3 4.5 6v5.5c0 4.6 3.1 8 7.5 9.5 4.4-1.5 7.5-4.9 7.5-9.5V6L12 3z"/><path d="M12 8.2v4.4"/><path d="M12 15.6h.01"/>',
  aid: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  list: '<rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 4.5h6M8.5 10h7M8.5 14h7M8.5 17.5h4"/>'
};

/* ---------- gravação ---------- */
const heMirrorRead = () => { try { return heClean(JSON.parse(localStorage.getItem(HE_MIR) || 'null')); } catch (e) { return null; } };
let heSaveP = Promise.resolve();
function heSave() {
  HE.st.ts = Date.now();
  try { localStorage.setItem(HE_MIR, JSON.stringify(HE.st)); } catch (e) { } /* espelho síncrono: sobrevive a encerramento forçado */
  heSaveP = heSaveP.then(() => Store.put('meta', { id: HE_ID, value: HE.st })).catch(e => { console.error(e); });
  return heSaveP;
}
/* Abertura do app: lê o estado (banco x espelho), adota o episódio que já estava em andamento antes da atualização (uma única vez) e mostra a bolha. */
async function heBoot() {
  let db = null; try { const m = (await Store.all('meta')).find(x => x.id === HE_ID); if (m) db = heClean(m.value); } catch (e) { }
  HE.st = heNewer(db, heMirrorRead()) || heEmpty();
  if (!HE.st.migrated) HE.st = heAdopt(HE.st, hypoEpisode(S.records, Date.now()), heId);
  HE.ready = true;
  HE.st = heReconcile(HE.st, new Set(S.records.map(r => r.id)));
  await heSave(); heRefresh();
}
/* chamado no fim de loadAll(): medição apagada sai do episódio ativo */
function heAfterLoad() {
  if (!HE.ready) return;
  const ns = heReconcile(HE.st, new Set(S.records.map(r => r.id)));
  if (ns !== HE.st) { HE.st = ns; heSave(); heRefresh(); }
}
async function heWipe() { HE.st = { ...heEmpty(), migrated: true, pos: HE.st.pos }; await heSave(); heRefresh(); }

/* Estado no formato que o protocolo (extras.js) já usa: { last, start, ep, id, protocol }. Vem do episódio persistente, não da tela. */
function heHypoState() {
  const a = HE.st.active; if (!a) return null;
  const by = new Map(S.records.map(r => [r.id, r]));
  const ep = a.ms.map(m => by.get(m.id) || { id: m.id, ts: m.ts, date: m.date, time: m.time, glucose: m.glucose }).sort((x, y) => x.ts - y.ts);
  const last = ep[ep.length - 1]; return { last, start: ep[0], ep, id: a.id, protocol: last.glucose < LIM.low, episode: a };
}
const heActive = () => HE.st.active;

/* Medição registrada (formulário normal ou formulário do protocolo). Devolve 'start' | 'attach' | 'recovery' | 'update' | 'none'. */
async function heOnSaved(rec) {
  HE.fresh = null; if (!HE.ready) return 'none';
  const r = heRecord(HE.st, rec, Date.now(), heId); if (r.kind === 'none') return 'none';
  if (r.kind === 'recovery' && heFirstRecovery(r.state.active, rec)) HE.fresh = rec.id;
  HE.st = HE.st.active || r.state.active ? heDraft(r.state, '') : r.state; await heSave(); heRefresh();
  try { if (typeof hypoSyncNow === 'function') hypoSyncNow(); } catch (e) { }
  if (r.kind !== 'update') { try { render(); } catch (e) { } }
  return r.kind;
}
async function heCloseEpisode(reason) {
  if (!HE.st.active) return false;
  HE.st = heClose(HE.st, reason, Date.now()); await heSave(); hbCollapse(true); heRefresh();
  ['he-ask', 'he-conf', 'hy-reg', 'hy-proto'].forEach(i => { const o = document.getElementById(i); if (o) o.remove(); });
  const o = document.getElementById('gl-over'); if (o) o.remove(); else if (document.getElementById('hypo-form') || document.getElementById('hypo-sheet')) closeSheet();
  try { if (typeof hypoNativeAck === 'function') hypoNativeAck(); if (typeof hypoSyncNow === 'function') hypoSyncNow(); } catch (e) { }
  try { render(); } catch (e) { }
  toast(reason === 'recovery' ? 'Recuperação confirmada. Episódio encerrado.' : 'Episódio encerrado por decisão sua.');
  return true;
}

/* ---------- diálogos (por cima de qualquer folha aberta) ---------- */
function heDialog(id, html, onBack) {
  const old = document.getElementById(id); if (old) old.remove();
  const bg = document.createElement('div'); bg.className = 'sheet-bg'; bg.id = id; bg.style.zIndex = '50';
  bg.innerHTML = `<div class="sheet he-dlg" role="alertdialog" aria-modal="true" tabindex="-1"><div class="grab"></div>${html}</div>`;
  bg._back = () => { bg.remove(); if (onBack) onBack(); };
  bg.addEventListener('pointerdown', e => { if (e.target === bg) bg._back(); });
  document.body.appendChild(bg); const sh = bg.querySelector('.sheet'); if (sh) sh.focus({ preventScroll: true }); return bg;
}
/* Medição >= 70 dentro de um episódio ativo: NUNCA encerra sozinho; a pessoa confirma ou mantém o acompanhamento. */
function heAskRecovery(rec) {
  if (!HE.st.active) return;
  heDialog('he-ask', `<h2>Glicemia de volta a ${LIM.low} mg/dL ou mais?</h2>
    <p style="margin:8px 0">Você registrou <b class="num">${f0(rec.glucose)}</b> mg/dL às <b class="num">${esc(rec.time || heTm(rec.ts))}</b>.</p>
    <p class="hint" style="margin:0 0 12px">Se confirmar, o episódio de hipoglicemia é encerrado e a bolha vermelha some. As medições e o histórico continuam salvos. Se quiser continuar medindo, mantenha o acompanhamento.</p>
    <div class="stack" style="gap:8px"><button class="btn pri full" type="button" data-he="recover-yes">Confirmar resolução e encerrar</button><button class="btn full" type="button" data-he="recover-keep">Manter acompanhamento</button></div>`,
  () => { HE.st = heKeep(HE.st, Date.now()); heSave(); });
}
function heAskDiscard() {
  if (!HE.st.active) return; const ep = HE.st.active, ms = ep.ms.slice().sort((x, y) => x.ts - y.ts), last = ms[ms.length - 1];
  heDialog('he-conf', `<h2 class="hr-t"><span>${hyIc('ok', 26)}</span>Encerrar episódio</h2>
    <p class="hd-q">Encerrar episódio?</p><p class="hd-s">Isso finalizará o acompanhamento desta hipoglicemia.</p>
    <dl class="hd-kv"><div><dt>${hyIc('drop', 22)}Última glicemia</dt><dd class="num"><b>${f0(last.glucose)}</b> mg/dL</dd></div><div><dt>${hyIc('watch', 22)}Duração</dt><dd class="num">${heDur(Date.now() - ep.startTs)}</dd></div><div><dt>${hyIc('list', 22)}Total de medições</dt><dd class="num">${ms.length}</dd></div></dl>
    <p class="hint" style="margin:0 0 12px">Encerrar por decisão sua <b>não conta como recuperação glicêmica</b>. As medições e o histórico continuam salvos e o episódio fica disponível para consulta.</p>
    <div class="hr-b"><button class="btn" type="button" data-he="back">Cancelar</button><button class="btn pri" type="button" data-he="discard-do">Encerrar</button></div>`);
}

/* ---------- consulta do episódio ---------- */
const heDur = ms => { const m = Math.max(0, Math.round(ms / 60000)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + pad(m % 60) + ' min'; };
function heEvText(e) {
  const g = e.g != null ? `<b class="num">${f0(e.g)}</b> mg/dL` : '';
  return { start: 'Episódio iniciado com ' + g, low: 'Nova medição abaixo de ' + LIM.low + ': ' + g, high: 'Medição de ' + g + ' (' + LIM.low + ' ou mais)', keep: 'Acompanhamento mantido', recovered: 'Recuperação confirmada', discarded: 'Encerrado por decisão do usuário' }[e.type] || esc(e.type);
}
function heViewHTML(ep) {
  const act = ep.state === 'active', end = act ? Date.now() : ep.closedTs || ep.ms[ep.ms.length - 1].ts;
  const ms = ep.ms.slice().sort((x, y) => x.ts - y.ts), min = Math.min(...ms.map(m => m.glucose));
  const ev = ep.events.slice().sort((a, b) => a.ts - b.ts), st = act && typeof hypoState === 'function' ? hypoState() : null, mins = Number(alCfg().hypoMin) || 15;/* @publico:const pend = ''; */
/* @clinico:inicio */
  const pend = st && st.protocol ? `<li class="tl-i next"><i class="tl-d" aria-hidden="true"></i><div class="tl-b"><div class="tl-r"><span class="num tl-t">${heTm(st.last.ts + HYPO_STEP())}</span><b>Próxima medição</b></div><span class="dim tl-s">Reavaliar em ${mins} minutos</span></div></li>` : '';
/* @clinico:fim */
  return `<h2 class="hr-t"><span>${hyIc('list', 26)}</span>Ver episódio</h2><h3 class="hp-st">Episódio de Hipoglicemia</h3>
  <span class="he-st${act ? '' : ' end'}">${act ? 'Em andamento' : esc(HE_REASON[ep.closeReason] || 'Encerrado')}</span>
  <ol class="tl">${ms.map((m, i) => `<li class="tl-i"><i class="tl-d ${m.glucose < LIM.low ? 'lo' : 'ok'}" aria-hidden="true"></i><div class="tl-b"><div class="tl-r"><span class="num tl-t">${esc(m.time || heTm(m.ts))}</span><b class="num">${f0(m.glucose)} mg/dL</b>${badge(m.glucose)}</div>${i === 0 ? '<span class="dim tl-s">Início do episódio</span>' : ''}</div></li>`).join('')}${pend}</ol>
  <div class="hd-sum"><span class="hd-si">${hyIc('list', 26)}</span><div><div>Total de medições: <b class="num">${ms.length}</b></div><div>${act ? 'Duração: em andamento' : 'Duração: <b class="num">' + heDur(end - ep.startTs) + '</b>'}</div></div></div>
  <dl class="he-kv"><dt>Início</dt><dd class="num">${heDt(ep.startTs)}</dd><dt>Glicemia inicial</dt><dd class="num"><b>${f0(ep.startGlucose)}</b> mg/dL</dd><dt>Menor valor</dt><dd class="num">${f0(min)} mg/dL</dd>${act ? `<dt>Duração até agora</dt><dd class="num">${heDur(end - ep.startTs)}</dd>` : `<dt>Encerrado em</dt><dd class="num">${heDt(ep.closedTs || end)}</dd>`}</dl>
  <details class="he-evd"><summary>Acontecimentos</summary><ul class="he-ev">${ev.map(e => `<li><time class="num">${heTm(e.ts)}</time><span>${heEvText(e)}</span></li>`).join('') || '<li class="dim">Nenhum acontecimento registrado.</li>'}</ul></details>
  ${act ? '<button class="btn pri full" type="button" data-he="open" style="margin-top:14px">Abrir protocolo</button>' : ''}<button class="btn full" type="button" data-act="close" style="margin-top:${act ? 8 : 14}px">Fechar</button>`;
}
function heView(id) { const ep = heFind(HE.st, id); if (ep) openSheet(heViewHTML(ep)); }
/* Histórico: o cartão de episódio ganha o estado e o acesso à consulta quando existe episódio persistido para aquelas medições. */
function heEpiLink(e) {
  const ep = (e.members || []).map(m => heByRec(HE.st, m.id)).find(Boolean); if (!ep) return '';
  return `<div class="epi-f he-lk"><span>${ep.state === 'active' ? 'Em acompanhamento' : esc(HE_REASON[ep.closeReason] || 'Encerrado')}</span><button class="btn sm" type="button" data-he="view" data-id="${ep.id}">Consultar episódio</button></div>`;
}

/* ---------- bolha ---------- */
/* Cápsula flutuante: última glicemia, tempo para a próxima medição e "Hipoglicemia ativa". Toque = abrir a tela de hipoglicemia ativa. Arrastar move; ao soltar ela encosta
   na lateral mais próxima, sempre com folga das bordas, da barra de navegação e das áreas seguras do Android. Só o encerramento confirmado do episódio a remove. */
const hbEl = () => document.getElementById('hyb');
const hbK = b => typeof acK === 'function' ? acK(b) : 1;
function hbBlocked() { return (typeof SEC !== 'undefined' && SEC.locked) || !!(document.getElementById('lk') || document.getElementById('tb-gate') || document.getElementById('tb-splash')); }
function hbInset() { /* áreas seguras (recorte da câmera, barras do sistema) em px reais */
  let e = document.getElementById('hyb-probe');
  if (!e && document.body) { e = document.createElement('div'); e.id = 'hyb-probe'; e.setAttribute('aria-hidden', 'true'); e.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)'; document.body.appendChild(e); }
  if (!e) return { t: 0, r: 0, b: 0, l: 0 }; const c = getComputedStyle(e); return { t: parseFloat(c.paddingTop) || 0, r: parseFloat(c.paddingRight) || 0, b: parseFloat(c.paddingBottom) || 0, l: parseFloat(c.paddingLeft) || 0 };
}
function hbHTML(st) {
  return `<span class="hyb-d">${hyIc('drop', 38)}</span><span class="hyb-m"><span class="hyb-r"><span class="hyb-g num">${f0(st.last.glucose)}<small>mg/dL</small></span><i class="hyb-sep" aria-hidden="true"></i><span class="hyb-c">${hyIc('watch', 22)}<span class="hyb-t num" data-hy-clock>${st.protocol ? hypoClock(st) : '—'}</span></span></span><span class="hyb-l">Hipoglicemia ativa</span></span><span class="hyb-ch">${hyIc('chev', 22)}</span>`;
}
function hbFill(st) {
  const b = hbEl(); if (!b || !st) return; const key = st.last.id + '|' + st.last.glucose + '|' + (st.protocol ? 1 : 0);
  if (b.dataset.k === key) return; b.dataset.k = key; b.innerHTML = hbHTML(st);
  b.setAttribute('aria-label', `Hipoglicemia ativa. Última glicemia ${f0(st.last.glucose)} miligramas por decilitro. Toque para abrir a tela do episódio.`);
}
function hbEnsure() {
  if (hbEl() || !document.body) return;
  document.body.insertAdjacentHTML('beforeend', `<button id="hyb" class="hyb" type="button" aria-label="Hipoglicemia ativa. Toque para abrir a tela do episódio." hidden></button>`);
  hbBind(hbEl());
  addEventListener('resize', () => hbPlace());
  addEventListener('orientationchange', () => setTimeout(() => hbPlace(), 200));
}
/* Posição: lateral esquerda/direita e altura livre (fração entre o topo e a barra de navegação). Em repouso, se a bolha de alertas estiver no mesmo ponto, sobe/desce para não sobrepor. */
function hbPlace(left, top, free) {
  const b = hbEl(); if (!b) return null; const k = b._k = hbK(b), w = HB_W * k, h = HB_H * k, vw = innerWidth, vh = innerHeight, ins = hbInset();
  const bd = typeof acBounds === 'function' ? acBounds(k) : { TOP: 64 * k, BOT: 74 * k }, M = 16 * k, GAP = 14 * k;
  const ML = Math.max(M, ins.l + 8 * k), MR = Math.max(M, ins.r + 8 * k), TOP = bd.TOP + ins.t + 8 * k, BOT = bd.BOT + GAP;
  const p = HE.st.pos || { fx: 1, fy: 1 }, side = p.fx >= .5 ? 1 : 0, span = Math.max(0, vh - h - TOP - BOT);
  const L = left != null ? left : (side ? vw - w - MR : ML), T = top != null ? top : TOP + p.fy * span;
  const l = free ? Math.min(vw - w, Math.max(0, L)) : Math.min(vw - w - MR, Math.max(ML, L));
  let t = free ? Math.min(vh - h, Math.max(0, T)) : Math.min(vh - h - BOT, Math.max(TOP, T));
  if (!free && left == null) {
    const o = document.getElementById('acb');
    if (o && !o.hidden && !o.classList.contains('drag')) {
      const r = o.getBoundingClientRect(), g = 8 * k;
      if (r.width > 0 && l < r.right + g && l + w > r.left - g && t < r.bottom + g && t + h > r.top - g) {
        const up = r.top - h - g, down = r.bottom + g, maxT = vh - h - BOT;
        t = up >= TOP ? up : Math.min(maxT, down);
      }
    }
  }
  b.style.left = l / k + 'px'; b.style.top = t / k + 'px'; b.dataset.side = side ? 'r' : 'l'; return { left: l, top: t };
}
/* Toque: abre a tela de hipoglicemia ativa, do mesmo jeito que o protocolo abria no app oficial (folha por cima da tela atual). */
function hbGo() { try { hypoOpen(); } catch (e) { } }
/* O toque na bolha abre a folha no pointerup; o "click" sintético que o navegador dispara em seguida cairia no botão da folha que apareceu embaixo da bolha (ex.: "Encerrar episódio"). Esse clique é engolido. */
function hbSwallowClick() {
  const h = ev => { ev.stopImmediatePropagation(); ev.preventDefault(); };
  document.addEventListener('click', h, true); setTimeout(() => document.removeEventListener('click', h, true), 450);
}
function hbBind(b) {
  let d = null;
  b.addEventListener('pointerdown', e => { if (e.button > 0) return; try { b.setPointerCapture(e.pointerId); } catch (x) { } b._k = hbK(b); const r = b.getBoundingClientRect(); d = { sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top, moved: false, left: r.left, top: r.top, side: r.left + r.width / 2 < innerWidth / 2 ? 0 : 1 }; });
  b.addEventListener('pointermove', e => {
    if (!d) return; const dx = e.clientX - d.sx, dy = e.clientY - d.sy, k = b._k || 1, w = HB_W * k;
    if (!d.moved && Math.hypot(dx, dy) > 9) { d.moved = true; b.classList.add('hyb-drag'); document.body.classList.add('hyb-dragging'); }
    if (!d.moved) return;
    const p = hbPlace(d.ox + dx, d.oy + dy, true); d.left = p.left; d.top = p.top; d.side = p.left + w / 2 < innerWidth / 2 ? 0 : 1; b.dataset.side = d.side ? 'r' : 'l';
  });
  const end = e => {
    if (!d) return; const g = d; d = null; b.classList.remove('hyb-drag'); document.body.classList.remove('hyb-dragging');
    const cancel = e.type === 'pointercancel' || e.type === 'lostpointercapture';
    if (!g.moved) { if (cancel) { hbPlace(); return; } hbSwallowClick(); hbGo(); return; }
    const k = b._k || hbK(b), bd = typeof acBounds === 'function' ? acBounds(k) : { TOP: 64 * k, BOT: 74 * k }, ins = hbInset(), TOP = bd.TOP + ins.t + 8 * k, BOT = bd.BOT + 14 * k, span = innerHeight - HB_H * k - TOP - BOT;
    HE.st.pos = { fx: g.side, fy: span > 0 ? Math.min(1, Math.max(0, (g.top - TOP) / span)) : 1 }; heSave();
    b.classList.add('snap'); hbPlace(); setTimeout(() => b.classList.remove('snap'), 340);
  };
  b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end); b.addEventListener('lostpointercapture', e => { if (d) end(e); });
  b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); hbGo(); } });
}
function hbCollapse() { /* o menu da bolha foi substituído pela tela do episódio; mantida porque outros fluxos ainda a chamam */ }
/* A bolha existe SÓ com episódio ativo; some com PIN/abertura/login (operações importantes) e, por CSS, com o teclado aberto ou o menu lateral. */
function heRefresh() {
  if (!document.body) return;
  const show = HE.ready && !!HE.st.active && !hbBlocked();
  hyTone();
  if (show) hbEnsure();
  const b = hbEl(); if (!b) return;
  if (b.hidden === show) b.hidden = !show;
  if (show) { try { hbFill(typeof hypoState === 'function' ? hypoState() : null); } catch (e) { } if (!b.classList.contains('hyb-drag')) hbPlace(); }
}
/* glicemia ≥ 70 no episódio: bolha, telas e botões do protocolo passam para o verde (volta ao vermelho se cair de novo) */
function hyTone() { try { const st = hypoState(), on = !!(HE.ready && HE.st.active && st && st.last.glucose >= LIM.low); document.body.classList.toggle('hy-ok', on); } catch (e) { } }
setInterval(() => { try { heRefresh(); } catch (e) { } }, 1000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') heRefresh(); });

/* ---------- ações ---------- */
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-he]'); if (!el) return; const a = el.dataset.he;
  try {
    if (a === 'open') hypoOpen();
    else if (a === 'reg') hypoRegDialog();
    else if (a === 'reg-x') hypoRegClose();
    else if (a === 'proto') hypoProtoDialog();
    else if (a === 'proto-x') { const o = document.getElementById('hy-proto'); if (o) o.remove(); }
    else if (a === 'new') openSheet(recordForm(null)); /* o mesmo formulário de "Nova medição"; ao salvar, a medição entra no episódio ativo */
    else if (a === 'view-act') { if (HE.st.active) heView(HE.st.active.id); }
    else if (a === 'view') heView(el.dataset.id);
    else if (a === 'discard') heAskDiscard();
    else if (a === 'discard-do') { el.disabled = true; await heCloseEpisode('manual'); }
    else if (a === 'recover-yes') { el.disabled = true; await heCloseEpisode('recovery'); }
    else if (a === 'recover-keep') { HE.st = heKeep(HE.st, Date.now()); heSave(); const o = document.getElementById('he-ask'); if (o) o.remove(); toast('Acompanhamento mantido.'); }
    else if (a === 'back') { const o = document.getElementById('he-conf'); if (o) o.remove(); }
  } catch (x) { console.error(x); }
});
/* o que já foi digitado no protocolo fica guardado no episódio (não se perde ao sair da tela) */
let heDraftT = null;
document.addEventListener('input', e => {
  if (!e.target || e.target.id !== 'hy-g' || !HE.ready || !HE.st.active) return;
  const v = e.target.value; clearTimeout(heDraftT); heDraftT = setTimeout(() => { if (HE.st.active) { HE.st = heDraft(HE.st, v); heSave(); } }, 300);
});
