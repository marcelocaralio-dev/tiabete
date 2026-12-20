/* ================= GLUXO · substitutos neutros FINAIS do build PÚBLICO (entram antes de init.js) =================
   Dependem de VIEWS/TITLES (app.js), por isso entram depois dele. O build oficial nunca inclui este arquivo. */

/* Página "Alimentos": a biblioteca de alimentos e refeições salvas que vivia dentro da página do Bolus. Sem razão, dose ou cálculo. */
TITLES.bolus = 'Alimentos';

/* ---------- Protocolo de hipoglicemia (app público): opcional e educativo. Convite após glicemia baixa e cronômetro circular manual. ----------
   O cronômetro só conta o tempo (regressivo de 5 a 30 min ou progressivo): não lê glicemias, episódios nem configurações, não gera avisos, sons ou notificações e não grava nada.
   Fica sempre parado até o toque em Iniciar. */
const HT = { mode: 'down', mins: 15, run: false, t0: 0, acc: 0, done: false, ended: false, iv: 0 };
const HT_MINS = [5, 10, 15, 20, 30];
const htTotal = () => HT.mins * 60000;
const htElapsed = () => HT.acc + (HT.run ? Date.now() - HT.t0 : 0);
const htLeft = () => Math.max(0, htTotal() - htElapsed());
function htFmt(ms, up) { const s = up ? Math.floor(ms / 1000) : Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60, p = n => String(n).padStart(2, '0'); return (h ? h + ':' : '') + p(m) + ':' + p(x); }
const htClock = () => HT.mode === 'down' ? htFmt(htLeft()) : htFmt(htElapsed(), true);
const htPct = () => HT.mode === 'down' ? Math.round(100 * htLeft() / htTotal() * 10) / 10 : Math.round(100 * (htElapsed() % 60000) / 600) / 10;
const htLabel = () => HT.done ? 'Tempo terminado' : HT.run ? (HT.mode === 'down' ? 'Tempo restante' : 'Tempo decorrido') : 'Parado';
function htReset() { HT.run = false; HT.acc = 0; HT.t0 = 0; HT.done = false; HT.ended = false; }
function htHTML() {
  if (HT.ended) return `<div class="hpt" data-ht-box><h3 class="hpt-h">Cronômetro</h3><p class="hpt-end" role="status">Cronômetro encerrado.</p><button type="button" class="hpt-b" data-ht="use">Usar o cronômetro</button></div>`;
  const down = HT.mode === 'down', mode = (k, t) => `<button type="button" data-ht="mode-${k}" aria-pressed="${HT.mode === k}">${t}</button>`;
  const pre = down ? `<div class="hpt-pre" role="group" aria-label="Intervalo da contagem regressiva">${HT_MINS.map(m => `<button type="button" data-ht="min" data-m="${m}" aria-pressed="${HT.mins === m}">${m} min</button>`).join('')}</div>` : '';
  return `<div class="hpt" data-ht-box><h3 class="hpt-h">Cronômetro</h3>
    <div class="hpt-modes" role="group" aria-label="Modo do cronômetro">${mode('down', 'Regressiva')}${mode('up', 'Progressiva')}</div>${pre}
    <div class="hc-tm hpt-dial${HT.done ? ' due' : ''}" role="timer" aria-label="Cronômetro ${down ? 'regressivo' : 'progressivo'}"><svg class="hc-dial" viewBox="0 0 100 100" aria-hidden="true"><circle class="trk" cx="50" cy="50" r="45"/><circle class="prg" data-ht-ring cx="50" cy="50" r="45" pathLength="100" stroke-dasharray="${htPct()} 100"${down ? '' : ' style="transition:none"'}/></svg><span class="hc-dc"><span class="hc-tl" data-ht-label>${htLabel()}</span><span class="hc-tn num" data-ht-clock>${htClock()}</span></span></div>
    <p class="hpt-msg" role="status" aria-live="polite">${HT.done ? 'O tempo terminou.' : ''}</p>
    <div class="hpt-ctl"><button type="button" class="hpt-b pri" data-ht="start"${HT.run ? ' disabled' : ''}>Iniciar</button><button type="button" class="hpt-b" data-ht="reset">Reiniciar</button><button type="button" class="hpt-b end" data-ht="end">Encerrar</button></div>
    <p class="hpt-note">O cronômetro só conta o tempo. Ele começa quando você toca em Iniciar e não usa as suas medições.</p></div>`;
}
function htRefresh(focus) {
  const els = document.querySelectorAll('[data-ht-box]'); if (!els.length) return;
  els.forEach(o => { o.outerHTML = htHTML(); });
  if (focus) { const b = document.querySelector('[data-ht-box] ' + focus + ':not([disabled])') || document.querySelector('[data-ht-box] [data-ht="reset"]'); if (b) try { b.focus({ preventScroll: true }); } catch (e) { } }
}
function htTick() {
  if (HT.run && HT.mode === 'down' && htLeft() <= 0) { HT.run = false; HT.done = true; HT.acc = htTotal(); htRefresh('[data-ht="reset"]'); return; }
  document.querySelectorAll('[data-ht-clock]').forEach(n => { const t = htClock(); if (n.textContent !== t) n.textContent = t; });
  if (HT.run) document.querySelectorAll('[data-ht-ring]').forEach(r => r.setAttribute('stroke-dasharray', htPct() + ' 100'));
}
setInterval(htTick, 250);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') htTick(); });
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-ht]'); if (!b || b.disabled) return; const a = b.dataset.ht;
  if (a === 'start') { if (!HT.run) { if (HT.done) htReset(); HT.run = true; HT.t0 = Date.now(); } }
  else if (a === 'reset') htReset();
  else if (a === 'end') { htReset(); HT.ended = true; }
  else if (a === 'use') htReset();
  else if (a === 'mode-down' || a === 'mode-up') { const m = a === 'mode-down' ? 'down' : 'up'; if (HT.mode !== m) { HT.mode = m; htReset(); } }
  else if (a === 'min') { const m = +b.dataset.m; if (HT_MINS.includes(m) && HT.mins !== m) { HT.mins = m; htReset(); } }
  htRefresh(a === 'end' ? '[data-ht="use"]' : a === 'use' ? '[data-ht="start"]' : a === 'min' ? '[data-ht="min"][data-m="' + b.dataset.m + '"]' : '[data-ht="' + a + '"]');
});
/* Ao abrir o protocolo o cronômetro começa parado; uma contagem que o usuário deixou em andamento não é interrompida. */
function htFresh() { if (!HT.run) htReset(); }

/* Convite opcional após registrar glicemia abaixo de 70 mg/dL: nada abre nem começa sem a escolha da pessoa. Só é chamado ao salvar o registro, então
   atualizações de tela e sincronizações não o repetem. */
const hypoInvited = new Set();
function hypoInvite(rec) {
  if (!rec || typeof heDialog !== 'function' || hypoInvited.has(rec.id)) return; hypoInvited.add(rec.id);
  heDialog('hy-inv', `<h2 class="hr-t"><span>${hyIc('book', 26)}</span>Glicemia baixa registrada</h2>
    <p class="hpi-q">Você registrou <b class="num">${f0(rec.glucose)}</b> mg/dL. Deseja abrir o protocolo de hipoglicemia?</p>
    <p class="hint hpi-h">É opcional. O protocolo traz informações educativas e um cronômetro que só começa quando você tocar em Iniciar. O seu registro já está salvo.</p>
    <div class="hr-b"><button type="button" class="btn" data-hi="no">Agora não</button><button type="button" class="btn pri" data-hi="open">Abrir protocolo</button></div>`);
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-hi]'); if (!b) return; const o = document.getElementById('hy-inv'); if (o) o.remove();
  if (b.dataset.hi === 'open') hypoOpen();
});
/* "Ver orientações": painel próprio com o conteúdo educativo e de emergência (antes fixo na tela principal do protocolo). Botão Fechar usa data-he="proto-x". */
function hypoProtoDialog() {
  if (typeof heDialog !== 'function') return;
  heDialog('hy-proto', `<h2 class="hr-t"><span>${hyIc('book', 26)}</span>Ver orientações</h2><div class="hpt-edu">${hypoEduHTML()}</div><button type="button" class="btn full" data-he="proto-x" style="margin-top:14px">Fechar</button>`);
}
function hypoOpen() { htFresh(); if (document.getElementById('rec-form')) glHypoOver(); else openSheet(hypoSheet()); }
async function hypoAfterSave(rec) { if (!rec || typeof heOnSaved !== 'function') return; const k = await heOnSaved(rec); if (k === 'start' || k === 'attach') hypoInvite(rec); else if (k === 'recovery') heAskRecovery(rec); }
