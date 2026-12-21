/* ================= Central de Alertas (0.50.0): a ÚNICA área de configuração de avisos do GLUXO =================
   Todos os alertas e lembretes são ligados, desligados e ajustados aqui. Meu tratamento só guarda os dados do tratamento.
   A lista vem do registro central (alertreg-core.js, arModel): cada alerta tem UMA identificação, UMA configuração e UM agendamento; acontecimentos
   repetidos entre fontes são juntados na lógica (arReconcile), não escondidos na tela. Os motores (plan.js, insrem*.js, alertas.js, native/*.js)
   continuam executando e leem os mesmos campos que esta tela grava.
   Estrutura: Notificações · Meus alertas (por categoria; repetição persistente dentro de cada alerta) · Silêncio noturno · Segurança.
   Tudo é salvo na hora (sem botão “Salvar”) e atualiza os agendamentos na hora. Rotas antigas (insrem, alertasp) abrem esta página (ROUTE_ALIAS em app.js). */

const AP_SAFE = { bHypo: 'a faixa de hipoglicemia', bHyper: 'a faixa de glicemia muito alta', hypo: 'a reavaliação depois de uma hipoglicemia' };
const apPl = (n, a, b) => n + ' ' + (n === 1 ? a : b);
const apOpenState = (id, force) => (S.lbOpen && S.lbOpen[id] !== undefined) ? S.lbOpen[id] : !!force;
const apOpts = (arr, v, f) => arr.map(x => `<option value="${x}" ${+x === +v ? 'selected' : ''}>${f(x)}</option>`).join('');
function apSub(id, title, desc, body, force) {
  return `<details class="ap-sub" id="ap-${id}" data-lb="${id}" ${apOpenState(id, force) ? 'open' : ''}><summary><span class="ap-t"><b>${title}</b>${desc ? `<small>${desc}</small>` : ''}</span></summary><div class="ap-subb">${body}</div></details>`;
}
const apRow = (k, on, t, d, extra) => `<div class="al-row ap-row"><label class="al-l"><input type="checkbox" class="al-on swt" role="switch" data-k="${k}" ${on ? 'checked' : ''}><span><b>${t}</b>${d ? `<small>${d}</small>` : ''}</span></label>${extra || ''}</div>`;

/* ----- estado: tudo sai do registro central ----- */
const arPref = () => (S.icsPref && typeof S.icsPref === 'object') ? S.icsPref : {};
const arPsRead = () => { try { return (window.gxPersistCfg ? window.gxPersistCfg() : JSON.parse(localStorage.getItem('gx-persist') || '{}')) || {}; } catch (e) { return {}; } };
const arGx = () => !!(window.gxAvail && window.gxAvail());
function arCaSub(r) {
  const n = Date.now(), nx = (S._caList || []).filter(x => x.ruleId === r.id && x.at > n)[0], due = caDue().some(x => x.ruleId === r.id), done = r.freq === 'once' && S.ca.state.once[r.id];
  return caWhenTxt(r) + ' · ' + (!r.on ? 'Desligado' : done ? 'Já avisou' : due ? 'Pendente agora' : nx ? 'Próximo: ' + caFmtAt(nx.at) : 'Ativo');
}
const arNow = () => arModel({ plan: S.plan, ir: S.ir, cfg: alCfg(), pref: arPref(), ca: S.ca, now: Date.now(), dflt: icsDefault, persist: arPsRead(), caNext: arCaSub });
const LC_WHY_SHORT = { type: 'Item suspenso no tratamento', removed: 'Insulina removida do tratamento', timegone: 'Horário mudou no tratamento' };
function arStatus(a) {
  if (a.src === 'ca') return a.sub;
  const st = !a.on ? 'Desligado' : a.ring ? 'Ativo' : (LC_WHY_SHORT[a.why] || 'Ligado, sem notificação');
  const parts = [];
  if (a.src === 'pump') parts.push(a.due ? (a.overdue ? 'Troca prevista: ' + fmtDate(a.due) : 'Próxima troca: ' + fmtDate(a.due)) : 'Informe a última troca em Meu tratamento');
  else if (a.src !== 'post' && a.src !== 'cfg' && a.src !== 'rem' && a.daysTxt && a.daysTxt !== 'todos os dias') parts.push(a.daysTxt);
  if (a.src === 'pump' && !a.due) return parts[0];
  parts.push(st); if (a.quiet) parts.push('mudo à noite');
  return parts.join(' · ');
}
function arRowHTML(a) {
  const own = a.src === 'rem' || a.src === 'pump';
  const tm = own ? `<input class="in ar-tm" type="time" data-ar="time" data-id="${esc(a.id)}" value="${esc(a.time)}" aria-label="Horário: ${esc(a.title)}">` : a.time ? `<span class="num ar-t">${esc(a.time)}</span>` : '';
  const ps = a.persistMin ? '<span class="ar-ps-tag" title="Repete até concluir">↻</span>' : '';
  const canCfg = a.src === 'pl' || a.src === 'ir' || a.src === 'ca' || (a.src === 'cfg' && a.ref === 'backup') || (arGx() && a.persistRef);
  const btn = a.orphan || a.why === 'removed' ? `<button type="button" class="btn sm danger" data-act="ir-del" data-id="${esc(a.ref)}">Excluir</button>` : canCfg ? `<button type="button" class="btn sm" data-ar="cfg" data-id="${esc(a.id)}" aria-label="Ajustar: ${esc(a.title)}">Ajustar</button>` : '';
  const sw = a.src === 'post' || a.src === 'cfg' ? `class="al-on swt" data-k="${esc(a.ref)}"` : `class="swt" data-ar="on" data-id="${esc(a.id)}"`;
  const lead = !own && a.src !== 'ca' && a.time ? `<span class="num">${esc(a.time)}</span>` : '', st = arStatus(a);
  return `<div class="ar-r${a.on ? ' on' : ''}" data-ar-row="${esc(a.id)}"><label class="ar-sw"><input type="checkbox" ${sw} role="switch" ${a.on ? 'checked' : ''} ${a.locked ? 'disabled' : ''} aria-label="${esc(a.title)}"></label><div class="ar-i"><b>${esc(a.title)} ${ps}</b><small>${lead}${lead && st ? ' · ' : ''}${esc(st || '')}</small></div>${own ? tm : ''}${btn}</div>`;
}
function arGroupHTML(g, m) {
  let extra = '';
  if (g.id === 'ins' && (S.plan.insulin || []).some(x => lcActive(x))) extra += '<button type="button" class="btn full" data-act="ir-new">+ Lembrete extra de insulina</button>';
  if (g.id === 'pers') extra += '<button type="button" class="btn pri full" data-act="ca-new">+ Novo alerta</button>';
  if (g.id === 'dia') extra += IS_NATIVE
    ? `<div class="ar-adv"><label for="ar-adv">Avisar</label><select class="in" id="ar-adv" data-ar="adv">${[[0, 'na hora'], [5, '5 min antes'], [10, '10 min antes'], [15, '15 min antes']].map(([v, l]) => `<option value="${v}" ${(+arPref().adv || 0) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`
    : '<button type="button" class="btn full" data-act="ics-make">Gerar arquivo de calendário</button>';
  return `<div class="card ar-g" id="ap-${g.id}"><div class="ar-gh"><b>${esc(g.t)}</b>${g.items.length ? `<span class="ap-chip ${g.on ? 'ok' : ''}">${g.on} de ${g.items.length}</span>` : ''}</div><div class="ar-rows">${g.items.map(arRowHTML).join('')}</div>${extra}</div>`;
}
function arListHTML() {
  const m = arNow(), groups = m.groups;
  const noTrat = !m.all.some(a => a.src === 'pl' || a.src === 'ir' || a.src === 'pump');
  const hint = noTrat ? '<div class="banner" style="margin:0 0 10px"><span>Cadastre insulinas, medicamentos e medições em Meu tratamento para ter os lembretes deles aqui.</span><button type="button" class="btn sm pri" data-act="go" data-r="esquemas">Abrir</button></div>' : '';
  const fail = alAnyFail() ? '<div class="banner warn" style="margin:0 0 10px" role="alert"><span><b>' + (S.alSaveFail ? 'Preferência não salva.' : 'Alteração não salva.') + '</b> Ela vale agora, mas pode se perder ao fechar o app.</span><button type="button" class="btn sm pri" data-act="al-retry">Tentar de novo</button></div>' : '';
  return fail + hint + groups.map(g => arGroupHTML(g, m)).join('');
}
function arListRefresh() {
  const el = document.getElementById('ar-list'); if (!el || S.route !== 'lembretes') return;
  const y = el.getBoundingClientRect().top; el.innerHTML = arListHTML(); try { lbOverviewRefresh(); } catch (e) { }
  if (typeof window.scrollBy === 'function') { const d = el.getBoundingClientRect().top - y; if (d) window.scrollBy(0, d); }
}

/* ----- gravações (uma função por tipo de alerta; tudo imediato) ----- */
const arPrefSave = () => msSave('ics-pref', 'os lembretes diários', () => S.icsPref);
function arPrefSet(k, patch) { S.icsPref = { ...arPref(), _v: AR_VERSION }; S.icsPref[k] = { ...(S.icsPref[k] || {}), ...patch }; }
async function arRemApply() {
  if (!IS_NATIVE) return;
  const items = arDailyActive(arPref(), icsDefault, S.plan, S.ir);
  await msPut('rem-active', items.length ? { items, adv: [0, 5, 10, 15].includes(+arPref().adv) ? +arPref().adv : 0 } : null);
  if (typeof window.tbRemResync === 'function') window.tbRemResync();
}
function arMovePersist(moves) {
  if (!moves || !moves.length) return;
  try {
    const c = JSON.parse(localStorage.getItem('gx-persist') || '{}') || {}; let ch = false;
    for (const mv of moves) if (c[mv.from]) { if (!c[mv.to]) c[mv.to] = c[mv.from]; delete c[mv.from]; ch = true; }
    if (ch) localStorage.setItem('gx-persist', JSON.stringify(c));
  } catch (e) { }
}
async function arToggle(id, on) {
  const a = arNow().byId[id]; if (!a) return;
  if (a.src === 'pl' || a.src === 'ir') {
    const it = lcItemOf(S.plan, a.itemId); if (!it) return; const sp = JSON.stringify([it.alarm, it.off]);
    if (lcSetRow(S.plan, S.ir, a.itemId, a.src, a.ref, on)) { if (sp !== JSON.stringify([it.alarm, it.off])) await plSave(); await irSave(); irSync(100); }
  } else if (a.src === 'pump') { S.plan.pump.alarm = on; await plSave(); }
  else if (a.src === 'rem') { arPrefSet(a.ref, { on, t: a.time }); await arPrefSave(); await arRemApply(); if (on) apPhoneOnFlow(); }
  else if (a.src === 'ca') { const r = S.ca.rules.find(x => x.id === a.ref); if (!r) return; r.on = on; if (on) delete S.ca.state.once[r.id]; await caSave(); caSync(); }
  arListRefresh(); if (on) apPermNudge();
}
async function arSetTime(id, t) {
  const a = arNow().byId[id]; if (!a || !arTime(t)) return;
  if (a.src === 'pump') { S.plan.pump.siteTime = t; await plSave(); }
  else if (a.src === 'rem') { arPrefSet(a.ref, { t, on: a.on }); await arPrefSave(); await arRemApply(); arLive(); }
  arListRefresh();
}
async function arSetDays(a, days) {
  const it = lcItemOf(S.plan, a.itemId); if (!it) return false;
  const res = lcSetDays(alCfg().rp, it, a.ref, days); if (!res.ok) { toast(res.err); return false; }
  const pr = lcPruneRp(res.rp, S.plan); S.alerts = { ...(S.alerts || {}), rp: pr.rp }; await alSave(); irSync(100); return true;
}

/* ----- “Ajustar”: folha curta, salva a cada toque ----- */
function arSheetBody(a) {
  let h = `<h2 style="margin:0 0 4px">${esc(a.title)}</h2><p class="hint" style="margin:0 0 12px">${a.time ? esc(a.time) + ' · ' : ''}${esc(a.daysTxt && a.src !== 'ca' ? a.daysTxt : '')}${a.src === 'pl' ? (a.daysTxt ? ' · ' : '') + 'horário de Meu tratamento' : ''}</p><div class="stack">`;
  if (a.src === 'pl') {
    const it = lcItemOf(S.plan, a.itemId), base = lcEffDays(it && it.days), eff = lcEffDays(lcRemDays(it, a.ref, alCfg().rp));
    h += `<div class="field"><span class="fl">Dias do aviso</span><div class="row" style="gap:6px;flex-wrap:wrap">${LC_WD.map((w, d) => `<label class="bl-chk"><input type="checkbox" data-ar="day" data-d="${d}" ${eff.includes(d) ? 'checked' : ''} ${base.includes(d) ? '' : 'disabled'}><span>${w}</span></label>`).join('')}</div></div>`;
  } else if (a.src === 'ir') {
    h += `<button type="button" class="btn full" data-act="ir-edit" data-id="${esc(a.ref)}">Mudar horário e dias</button>`;
  } else if (a.src === 'ca') {
    h += `<button type="button" class="btn full" data-act="ca-edit" data-id="${esc(a.ref)}">Editar</button>`;
  } else if (a.src === 'cfg' && a.ref === 'backup') {
    h += `<div class="field"><label class="fl" for="ar-bk">Lembrar a cada</label><select class="in al-sel" id="ar-bk" data-k="backupDays">${apOpts([3, 7, 14, 30], alCfg().backupDays, x => x + ' dias')}</select></div>`;
  }
  h += `<div id="ar-ps">${arPsHTML(a)}</div>`;
  if (a.src === 'ir') h += `<button type="button" class="btn danger full" data-act="ir-del" data-id="${esc(a.ref)}" data-sheet="1">Excluir lembrete</button>`;
  if (a.src === 'ca') h += `<button type="button" class="btn danger full" data-act="ca-del" data-id="${esc(a.ref)}">Excluir</button>`;
  return h + '<button type="button" class="btn full" data-ar="close">Fechar</button></div>';
}
function arPsHTML(a) {
  if (!a.persistRef || !arGx()) return '';
  const min = +arPsRead()[a.persistRef] || 0, h = min >= 60 && min % 60 === 0;
  return `<div class="ar-ps"><label class="al-l"><input type="checkbox" class="swt" role="switch" data-ar="ps-on" ${min ? 'checked' : ''}><span><b>Repetir até concluir</b><small>A notificação volta a tocar até você concluir ou desligar.</small></span></label>${min ? `<div class="ar-psv"><span>a cada</span><input type="number" class="in" data-ar="ps-val" min="1" step="1" inputmode="numeric" value="${h ? min / 60 : min}" aria-label="Intervalo"><select class="in" data-ar="ps-unit" aria-label="Unidade"><option value="1">minutos</option><option value="60" ${h ? 'selected' : ''}>horas</option></select></div>` : ''}</div>`;
}
document.addEventListener('click', e => {
  const el = e.target.closest('[data-ar="cfg"],[data-ar="close"]'); if (!el) return;
  if (el.dataset.ar === 'close') { closeSheet(); arListRefresh(); return; }
  const a = arNow().byId[el.dataset.id]; if (a) openSheet(`<div id="ar-sheet" data-id="${esc(a.id)}">${arSheetBody(a)}</div>`);
});
function arSheetRefresh() { const sh = document.getElementById('ar-sheet'); if (!sh) return; const a = arNow().byId[sh.dataset.id]; if (a) { const ps = document.getElementById('ar-ps'); if (ps) ps.innerHTML = arPsHTML(a); } arListRefresh(); }
document.addEventListener('change', async e => {
  const el = e.target.closest && e.target.closest('[data-ar]'); if (!el) return; const k = el.dataset.ar;
  try {
    if (k === 'on') await arToggle(el.dataset.id, el.checked);
    else if (k === 'time') await arSetTime(el.dataset.id, el.value);
    else if (k === 'adv') { S.icsPref = { ...arPref(), _v: AR_VERSION, adv: +el.value }; await arPrefSave(); await arRemApply(); }
    else if (k === 'day') { const sh = document.getElementById('ar-sheet'), a = sh && arNow().byId[sh.dataset.id]; if (!a) return; const days = [...sh.querySelectorAll('[data-ar="day"]')].filter(x => x.checked && !x.disabled).map(x => +x.dataset.d); if (!(await arSetDays(a, days))) { el.checked = true; } else arSheetRefresh(); }
    else if (k === 'ps-on' || k === 'ps-val' || k === 'ps-unit') {
      const sh = document.getElementById('ar-sheet'), a = sh && arNow().byId[sh.dataset.id]; if (!a || !window.gxPersistSet) return;
      const on = sh.querySelector('[data-ar="ps-on"]').checked, v = sh.querySelector('[data-ar="ps-val"]'), u = sh.querySelector('[data-ar="ps-unit"]');
      window.gxPersistSet(a.persistRef, on ? Math.max(1, (v && +v.value) || 5) * (u ? +u.value : 1) : 0); if (window.gxResync) window.gxResync(); arSheetRefresh();
    }
  } catch (err) { console.error(err); toast('Algo deu errado: ' + (err && err.message || err)); }
});

/* ----- notificações: como receber ----- */
function apChRow(on, t, d, sw, cls, extra) {
  return `<div class="ap-ch${on ? ' on' : ''}"><label class="al-l"><input type="checkbox" class="swt${cls ? ' ' + cls : ''}" role="switch" ${sw} ${on ? 'checked' : ''}><span><b>${t}</b><small>${d}</small></span></label>${extra || ''}</div>`;
}
function apReceive() {
  const bub = acBubbleOn(), inapp = alInapp(), phone = alPhoneOn(), st = window.TB_IR_ST, permBad = IS_NATIVE && phone && st && st.perm && st.perm !== 'granted' && st.perm !== 'unknown';
  const none = !bub && !inapp && !(phone && IS_NATIVE) ? '<div class="banner warn" style="margin:0"><span><b>Nenhum canal ligado.</b> Só os alertas de segurança aparecem.</span></div>' : '';
  return apChRow(phone, 'Notificações no celular', IS_NATIVE ? 'Tocam mesmo com o app fechado.' : 'Só no aplicativo Android.', 'data-k="chPhone"' + (IS_NATIVE ? '' : ' disabled'), 'al-on', permBad ? '<p class="ap-p ap-bad">O Android não permite as notificações do GLUXO. Abra “Testar e resolver problemas”.</p>' : '')
    + apChRow(bub, 'Bolha de alertas', 'Gota flutuante com os avisos pendentes.', 'data-ch-bubble="1"')
    + apChRow(inapp, 'Avisos no aplicativo', 'Faixas dentro das telas.', 'data-k="chInapp"', 'al-on')
    + none
    + (IS_NATIVE ? apSub('diag', 'Testar e resolver problemas', '', `<div id="ir-status">${irStatusBox()}</div><div id="nt-diag"><p class="hint" style="margin:0">Verificando…</p></div>`, !!permBad) : '')
    + '<button type="button" class="btn full" data-act="go" data-r="alertashist">Histórico de alertas</button>';
}
/* ----- silêncio noturno ----- */
function apQuiet() {
  const c = alCfg();
  return apRow('quiet', c.quiet, 'Silenciar à noite', 'Os avisos comuns não tocam nesse período.')
    + `<div class="ap-time${c.quiet ? '' : ' dim'}"><label>Início <input class="in al-tm ap-q" data-k="qFrom" type="time" value="${esc(c.qFrom)}" aria-label="Início do silêncio" ${c.quiet ? '' : 'disabled'}></label><label>Término <input class="in al-tm ap-q" data-k="qTo" type="time" value="${esc(c.qTo)}" aria-label="Fim do silêncio" ${c.quiet ? '' : 'disabled'}></label></div>`
    + `<div class="al-row ap-row"><label class="al-l"><input type="checkbox" class="al-on swt ap-q" role="switch" data-k="plQuiet" ${c.plQuiet ? 'checked' : ''} ${c.quiet ? '' : 'disabled'}><span><b>Incluir lembretes do tratamento</b><small>Insulina, remédios e medições também ficam em silêncio.</small></span></label></div>`
    + '<p class="ap-p">Alertas de segurança nunca ficam em silêncio.</p>';
}
/* ----- segurança ----- */
function apSafety() {
  const c = alCfg();
  return apRow('bHypo', c.bHypo, 'Hipoglicemia', 'Alerta quando a medição está abaixo de 70 mg/dL.')
    + apRow('bHyper', c.bHyper, 'Glicemia muito alta', 'Alerta quando a medição está muito elevada.')
    + apRow('hypo', c.hypo, 'Medir de novo após hipoglicemia', 'Segue o protocolo de hipoglicemia.', `<select class="in al-sel" data-k="hypoMin" aria-label="Minutos para medir de novo">${apOpts([10, 15, 20], c.hypoMin, x => x + ' min depois')}</select>`)
    + '<p class="ap-p">Não dependem dos canais nem do silêncio. Desligar pede confirmação.</p>';
}

/* ----- a página ----- */
function viewLembretes() {
  setTimeout(() => { try { irStatusRefresh(); } catch (e) { } }, 60);
  return banners()
    + `<div class="card ap-top" id="lb-ov">${lbOverviewHTML()}</div>`
    + `<h2 class="sec" id="ap-rec">Notificações</h2><div class="card ap-card">${apReceive()}</div>`
    + `<h2 class="sec">Meus alertas</h2><div id="ar-list">${arListHTML()}</div>`
    + `<h2 class="sec" id="ap-sil">Silêncio noturno</h2><div class="card ap-card">${apQuiet()}</div>`
    + `<h2 class="sec" id="ap-seg">Segurança</h2><div class="card ap-card">${apSafety()}</div>`
    + (typeof mdEntryBtn === 'function' ? `<div style="margin-top:12px">${mdEntryBtn()}</div>` : '');
}

/* ----- navegação ----- */
const AP_SEC_ALIAS = { trat: 'ins', rec: 'rec', diag: 'rec' };
function apGoSec(id) {
  const sec = AP_SEC_ALIAS[id] || id; if (id === 'diag' || id === 'rec') S.lbOpen.diag = true;
  if (S.route !== 'lembretes') go('lembretes'); else render();
  setTimeout(() => { const el = document.getElementById('ap-' + sec); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 120);
}
window.apGoSec = apGoSec;
document.addEventListener('click', e => { const el = e.target.closest('[data-act="ap-open"]'); if (el) apGoSec(el.dataset.s || 'ins'); });

/* alertas de segurança: desligar pede confirmação (capturado antes do salvamento) */
document.addEventListener('change', e => {
  const el = e.target.closest && e.target.closest('.al-on'); if (!el) return;
  if (el.dataset.apOk) { delete el.dataset.apOk; return; }
  const k = el.dataset.k; if (!AP_SAFE[k] || el.checked) return;
  e.stopImmediatePropagation(); el.checked = true;
  const run = () => { el.dataset.apOk = '1'; el.checked = false; el.dispatchEvent(new Event('change', { bubbles: true })); };
  const msg = 'Este é um aviso de segurança. Desligando, o GLUXO deixa de mostrar ' + AP_SAFE[k] + '. Só desligue se a sua equipe de saúde concordar.';
  if (typeof gxoAsk === 'function') gxoAsk('Desligar este alerta de segurança?', msg, run); else if (window.confirm(msg)) run();
}, true);
/* depois de salvar uma preferência: atualiza a lista e habilita/desabilita os campos do silêncio */
document.addEventListener('change', e => {
  const el = e.target.closest && e.target.closest('.al-on, .al-sel, .al-tm'); if (!el || S.route !== 'lembretes') return;
  setTimeout(() => {
    if (el.dataset && el.dataset.k === 'quiet') { const on = !!alCfg().quiet; document.querySelectorAll('.ap-q').forEach(x => { x.disabled = !on; }); const t = document.querySelector('.ap-time'); if (t) t.classList.toggle('dim', !on); }
    if (!document.getElementById('sheet-bg')) arListRefresh(); else arSheetRefresh();
    if (el.checked) apPermNudge();
  }, 40);
});
/* canais: a bolha é um interruptor próprio; celular e telas usam o salvamento comum das preferências */
document.addEventListener('change', async e => {
  const b = e.target.closest && e.target.closest('[data-ch-bubble]'); if (!b) return;
  alChFreeze(); acSetMode(b.checked ? 'bubble' : 'classic'); const saved = await alSave();
  if (saved) toast(b.checked ? 'Bolha ligada.' : 'Bolha desligada.');
});
document.addEventListener('change', e => {
  const el = e.target.closest && e.target.closest('[data-k="chPhone"],[data-k="chInapp"]'); if (!el || S.route !== 'lembretes') return;
  setTimeout(() => { try { alChFreeze(); acRefresh(); render(); if (el.dataset.k === 'chPhone' && el.checked) apPhoneOnFlow(); } catch (x) { } }, 150);
});
document.addEventListener('click', e => { const el = e.target.closest('[data-act="ca-tgl"],[data-act="ca-new"],[data-act="ca-save"],[data-act="ca-del"]'); if (el && S.route === 'lembretes') setTimeout(() => { try { arListRefresh(); } catch (x) { } }, 150); });
/* nova tentativa de gravar as preferências de alertas (falha anterior) */
document.addEventListener('click', async e => { const b = e.target.closest && e.target.closest('[data-act="al-retry"]'); if (!b) return; const ok = await alRetryAll(); if (ok) toast('Tudo salvo.'); try { render(); } catch (x) { } });
/* Ao LIGAR "Notificações no celular" (ou um lembrete diário): se o Android ainda não deu permissão, pede na hora; depois refaz os agendamentos. */
async function apPhoneOnFlow() {
  try {
    const n = typeof irNative === 'function' ? irNative() : null; if (!n) return;
    let st = window.TB_IR_ST; try { st = await n.status(); window.TB_IR_ST = st; } catch (e) { }
    if (st && (st.perm === 'prompt' || st.perm === 'unknown')) { try { await n.request(); } catch (e) { } try { window.TB_IR_ST = await n.status(); } catch (e) { } }
    try { irSync(100); } catch (e) { } try { if (typeof window.tbCfgReady === 'function') window.tbCfgReady(); } catch (e) { } try { irStatusRefresh(); } catch (e) { }
  } catch (e) { }
  apPermNudge();
}
/* permissão do Android: avisa quando o que a pessoa ligou ainda não pode tocar com o app fechado */
function apPermNudge() {
  try {
    const n = typeof irNative === 'function' ? irNative() : null, st = window.TB_IR_ST;
    if (alPhoneOn() && n && st && st.perm && st.perm !== 'granted' && st.perm !== 'unknown') { S.lbOpen.diag = true; toast('Falta permitir as notificações do Android para este aviso tocar com o app fechado.'); }
  } catch (e) { }
}

/* ================= Reconciliação: um acontecimento, um alerta =================
   Roda na abertura (antes de qualquer agendamento), depois de restaurar uma cópia e a cada mudança no tratamento, nos lembretes de insulina ou nos lembretes diários.
   Idempotente: sem diferença, não grava nada. Antes da primeira alteração guarda UMA cópia do que existia (meta "alerts-mig2-orig", nunca sobrescrita). */
let arLiveT = null, arLiveBusy = false, arLiveAgain = false;
function arLiveSched(ms) { clearTimeout(arLiveT); arLiveT = setTimeout(() => arLive(), ms == null ? 300 : ms); }
async function arLive(force) {
  if (arLiveBusy) { arLiveAgain = true; return { skipped: 'busy' }; }
  if (!force && !(S.adReady && S.irReady)) return { skipped: 'boot' };
  if (Store.persistent && !Store.metaOk) return { skipped: 'meta' };
  arLiveBusy = true;
  try {
    const metas = await Store.all('meta'), find = id => (metas.find(x => x.id === id) || {}).value;
    const rem = arPref()._v === AR_VERSION ? null : (find('rem-active') || null);
    const rc = arReconcile({ plan: S.plan, ir: S.ir, pref: arPref(), rem, cfg: alCfg(), native: IS_NATIVE, dflt: icsDefault });
    const marked = metas.some(x => x.id === 'alerts-mig2');
    if (!rc.dirty.plan && !rc.dirty.ir && !rc.dirty.pref && !rc.dirty.cfg) { if (!marked && Store.persistent) await Store.put('meta', { id: 'alerts-mig2', v: AR_VERSION, at: Date.now(), n: 0 }); return { ok: true, changes: [] }; }
    if (!metas.some(x => x.id === 'alerts-mig2-orig')) await Store.put('meta', { id: 'alerts-mig2-orig', v: AR_VERSION, at: Date.now(), data: { plan: JSON.parse(JSON.stringify(S.plan)), 'ins-rem': JSON.parse(JSON.stringify(S.ir)), 'ics-pref': find('ics-pref') === undefined ? null : find('ics-pref'), 'rem-active': rem || find('rem-active') || null, alerts: find('alerts') === undefined ? null : find('alerts') } });
    if (rc.dirty.plan) {
      for (const sec of ['insulin', 'meds', 'checks']) for (const it of S.plan[sec] || []) { const n = (rc.plan[sec] || []).find(x => x.id === it.id); if (n) { it.alarm = n.alarm; it.off = n.off; } }
      if (rc.plan.pump) S.plan.pump.alarm = rc.plan.pump.alarm;
    }
    if (rc.dirty.ir) { S.ir.on = rc.ir.on; for (const r of S.ir.items) { const n = rc.ir.items.find(x => x.id === r.id); if (n) r.on = n.on; } }
    if (rc.dirty.cfg) { S.alerts = { ...(S.alerts || {}), ...rc.cfgPatch }; }
    S.icsPref = rc.pref;
    if (rc.dirty.plan) await plSave();
    if (rc.dirty.ir) await irSave();
    if (rc.dirty.cfg) await alSave();
    await msPut('ics-pref', S.icsPref); arMovePersist(rc.moves); await arRemApply();
    await Store.put('meta', { id: 'alerts-mig2', v: AR_VERSION, at: Date.now(), n: rc.changes.length, changes: rc.changes.slice(0, 20) });
    try { irSync(200); if (typeof window.tbPlanSync === 'function') window.tbPlanSync(); } catch (e) { }
    if (S.route === 'lembretes' && !document.getElementById('sheet-bg')) { try { render(); } catch (e) { } }
    return { ok: true, changes: rc.changes };
  } catch (e) { console.error(e); return { ok: false, error: String(e && e.message || e) }; }
  finally { arLiveBusy = false; if (arLiveAgain) { arLiveAgain = false; arLiveSched(200); } }
}
window.arLive = arLive;
{ const _put = Store.put; Store.put = function (st, v) { const r = _put.apply(this, arguments); if (st === 'meta' && v && (v.id === 'plan' || v.id === 'ins-rem' || v.id === 'ics-pref' || v.id === 'alerts')) arLiveSched(400); return r; }; }

/* o aviso de "não salvo" aparece/some quando a gravação termina */
window.addEventListener('tb-alerts-saved', () => { try { if (!document.getElementById('ar-sheet')) arListRefresh(); } catch (e) { } });
