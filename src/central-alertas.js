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
const arLegacy = () => { try { return JSON.parse(localStorage.getItem('gx-persist') || '{}') || {}; } catch (e) { return {}; } };
/* preferências por alerta: ficam no registro de alertas (meta "alerts" → ch). O antigo "gx-persist" só é lido até ser migrado. */
const arPsRead = () => { const out = arLegacy(), ch = alCfg().ch || {}; for (const k in ch) if (ch[k].r !== undefined) { if (ch[k].r > 0) out[k] = ch[k].r; else delete out[k]; } return out; };
window.arPsRead = arPsRead;
window.arPhone = ref => arChGet(alCfg(), ref).p;
async function arChPut(ref, patch) { S.alerts = { ...(S.alerts || {}), ch: arChSet(alCfg().ch, ref, patch) }; return alSave(); }
window.arChPut = arChPut;
const arBubbleOk = x => { if (x.src === 'toast') return true; const ref = arBubbleRef(x.src, x.occ, x.text); return !ref || arChGet(alCfg(), ref).b; };
/* lembretes que não têm faixa própria nas telas (diários e "2 h depois"): entram na bolha quando a pessoa escolhe */
function arBubbleBanner() {
  if (!S._acCollect || !acBubbleOn()) return '';
  const now = Date.now(), day = isoDate(new Date()), c = alCfg(), out = [];
  const b = (ref, title, text) => `<div class="banner" data-occ="ar:${day}|${ref}"><span><b>${title}.</b> ${text}</span></div>`;
  for (const d of arDailyActive(arPref(), icsDefault, S.plan, S.ir)) {
    const at = mkTs(day, d.t); if (!arChGet(c, 'rem:' + d.k).b || now < at || now > at + 3 * 3600e3) continue;
    if (d.k === 'basal' ? S.inslog.some(x => x.kind === 'basal' && x.date === day) : S.records.some(r => !r.noTime && Math.abs(r.ts - at) <= 3600e3)) continue;
    out.push(b('rem:' + d.k, 'Lembrete', d.title));
  }
  for (const [k, key] of [['fast', 'postFast'], ['lunch', 'postLunch'], ['dinner', 'postDinner']]) {
    if (!c[key] || !arChGet(c, 'post:' + k).b) continue;
    const x = S.inslog.find(x => x.kind === k && now >= x.ts + 2 * 3600e3 && now <= x.ts + 3 * 3600e3);
    if (x && !S.records.some(r => !r.noTime && r.ts > x.ts + 90 * 60000)) out.push(b('post:' + k, 'Medir', AR_POST[k][1]));
  }
  return out.join('');
}
const arGx = () => !!(window.gxAvail && window.gxAvail());
function arCaSub(r) {
  const n = Date.now(), nx = (S._caList || []).filter(x => x.ruleId === r.id && x.at > n)[0], due = caDue().some(x => x.ruleId === r.id), done = r.freq === 'once' && S.ca.state.once[r.id];
  return caWhenTxt(r) + ' · ' + (!r.on ? 'Desligado' : done ? 'Já avisou' : due ? 'Pendente agora' : nx ? 'Próximo: ' + caFmtAt(nx.at) : 'Ativo');
}
const arNow = () => arModel({ plan: S.plan, ir: S.ir, cfg: alCfg(), pref: arPref(), ca: S.ca, now: Date.now(), dflt: icsDefault, persist: arPsRead(), caNext: arCaSub });
const LC_WHY_SHORT = { suspended: 'Item suspenso no tratamento', confirm: 'Item aguardando confirmação', type: 'Tipo de tratamento incompatível', removed: 'Insulina removida do tratamento', timegone: 'Horário mudou no tratamento' };
function arStatus(a) {
  if (a.src === 'ca') return a.sub;
  const st = a.why && LC_WHY_SHORT[a.why] ? LC_WHY_SHORT[a.why] : !a.on ? 'Desligado' : a.ring ? (IS_NATIVE ? '' : 'Ativo') : 'Ligado, sem notificação'; /* no APK o estado real é o selo da linha: "Ativo" o contradizia */
  const parts = [];
  if (a.src === 'pump') parts.push(a.due ? (a.overdue ? 'Troca prevista: ' + fmtDate(a.due) : 'Próxima troca: ' + fmtDate(a.due)) : 'Informe a última troca em Meu tratamento');
  else if (a.src !== 'post' && a.src !== 'cfg' && a.src !== 'rem' && a.daysTxt && a.daysTxt !== 'todos os dias') parts.push(a.daysTxt);
  if (a.src === 'pump' && !a.due) return parts[0];
  if (st) parts.push(st); if (a.quiet) parts.push('mudo à noite');
  return parts.join(' · ');
}
/* Selo da linha: fora do APK só Ligado/Desligado; no Android, o estado confirmado pelo aparelho. */
function arChip(a) {
  if (!a.on) return { t: 'Desligado', c: '' };
  if (a.why && LC_WHY_SHORT[a.why]) return { t: 'Suspenso', c: 'warn' };
  if (!IS_NATIVE || !window.arDevState) return { t: 'Ligado', c: 'ok' };
  if (a.src === 'cfg' || !a.phone || !alPhoneOn()) return { t: 'Só no app', c: '' };
  if (!a.ring) return { t: 'Sem aviso', c: 'warn' };
  return window.arDevState(a);
}
function arRowHTML(a) {
  const open = S.arOpen === a.id;
  return `<div class="ar-c${a.on ? ' on' : ''}${open ? ' open' : ''}" data-ar-row="${esc(a.id)}"><button type="button" class="ar-h" data-ar="exp" data-id="${esc(a.id)}" aria-expanded="${open}"><span class="ar-n">${esc(a.title)}</span>${a.time ? `<span class="num ar-t">${esc(a.time)}</span>` : ''}<span class="ap-chip ${arChip(a).c}">${arChip(a).t}</span><span class="ar-x" aria-hidden="true">▾</span></button>${open ? `<div class="ar-b">${arBodyHTML(a)}</div>` : ''}</div>`;
}
const arSwitch = (label, attrs, on, note) => `<label class="ar-line"><span>${label}${note ? `<small>${note}</small>` : ''}</span><input type="checkbox" role="switch" ${attrs} ${on ? 'checked' : ''}></label>`;
function arBodyHTML(a) {
  const st = window.TB_IR_ST, denied = IS_NATIVE && st && st.perm && st.perm !== 'granted' && st.perm !== 'unknown', inApp = a.src === 'cfg';
  const main = a.src === 'post' || a.src === 'cfg' ? `class="al-on swt" data-k="${esc(a.ref)}"` : `class="swt" data-ar="on" data-id="${esc(a.id)}"`;
  const bNote = !acBubbleOn() ? 'A bolha geral está desligada. Sua escolha fica salva.' : '';
  const pNote = inApp ? 'Este aviso não tem notificação do Android.' : !IS_NATIVE ? 'Só no aplicativo Android.' : !alPhoneOn() ? 'As notificações gerais estão desligadas. Sua escolha fica salva.' : (denied && a.phone) ? 'Ligada, mas o Android está bloqueando as notificações.' : '';
  let h = arSwitch('Alerta ligado', main + (a.locked ? ' disabled' : ''), a.on, a.src === 'ca' ? esc(a.sub || '') : esc(arStatus(a)))
    + '<div class="ar-sec">Onde receber</div>'
    + arSwitch('Bolha de alertas', `class="swt" data-ar="ch-b" data-id="${esc(a.id)}"`, a.bubble, bNote)
    + arSwitch('Notificação do celular', `class="swt" data-ar="ch-p" data-id="${esc(a.id)}"${inApp ? ' disabled' : ''}`, a.phone && !inApp, pNote)
    + arPsHTML(a);
  if (a.src === 'rem' && IS_NATIVE) h += `<label class="ar-line"><span>Avisar</span><select class="in" data-ar="adv">${[[0, 'na hora'], [5, '5 min antes'], [10, '10 min antes'], [15, '15 min antes']].map(([v, l]) => `<option value="${v}" ${(+arPref().adv || 0) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
  if (a.src === 'rem' || a.src === 'pump') h += `<label class="ar-line"><span>Horário</span><input class="in ar-tm" type="time" data-ar="time" data-id="${esc(a.id)}" value="${esc(a.time)}"></label>`;
  if (a.src === 'pl') {
    const it = lcItemOf(S.plan, a.itemId), base = lcEffDays(it && it.days), inh = arInheritable(it, a.ref), eff = lcEffDays(lcRemDays(it, a.ref, alCfg().rp, lcExtraOf(alCfg(), it, a.ref)));
    h += `<div class="ar-sec">Dias</div><div class="row ar-days">${LC_WD.map((w, d) => `<label class="bl-chk"><input type="checkbox" data-ar="day" data-id="${esc(a.id)}" data-d="${d}" ${eff.includes(d) ? 'checked' : ''} ${base.includes(d) || inh.includes(d) ? '' : 'disabled'}><span>${w}</span></label>`).join('')}</div>`;
  }
  if (a.src === 'cfg' && a.ref === 'backup') h += `<label class="ar-line"><span>Lembrar a cada</span><select class="in al-sel" data-k="backupDays">${apOpts([3, 7, 14, 30], alCfg().backupDays, x => x + ' dias')}</select></label>`;
  if (a.src === 'ir') h += a.orphan || a.why === 'removed' ? '' : `<button type="button" class="btn full" data-act="ir-edit" data-id="${esc(a.ref)}">Mudar horário e dias</button>`;
  if (a.src === 'ca') h += `<button type="button" class="btn full" data-act="ca-edit" data-id="${esc(a.ref)}">Editar</button><button type="button" class="btn danger full" data-act="ca-del" data-id="${esc(a.ref)}">Excluir</button>`;
  if (a.src === 'ir') h += `<button type="button" class="btn danger full" data-act="ir-del" data-id="${esc(a.ref)}">Excluir lembrete</button>`;
  return h;
}
function arGroupHTML(g, m) {
  let extra = '';
  if (g.id === 'ins' && (S.plan.insulin || []).some(x => lcActive(x))) extra += '<button type="button" class="btn full" data-act="ir-new">+ Lembrete extra de insulina</button>';
  if (g.id === 'pers') extra += '<button type="button" class="btn pri full" data-act="ca-new">+ Novo alerta</button>';
  if (g.id === 'med' && !IS_NATIVE && m.all.some(a => a.src === 'rem')) extra += '<button type="button" class="btn full" data-act="ics-make">Gerar arquivo de calendário</button>';
  const open = !!(S.arG || {})[g.id];
  return `<div class="card ar-g${open ? ' open' : ''}" id="ap-${g.id}"><button type="button" class="ar-gh" data-ar="grp" data-id="${g.id}" aria-expanded="${open}"><b>${esc(g.t)}</b>${g.items.length ? `<span class="ap-chip ${g.on ? 'ok' : ''}">${g.on} de ${g.items.length}</span>` : ''}<span class="ar-x" aria-hidden="true">▾</span></button>${open ? `<div class="ar-gb"><div class="ar-rows">${g.items.map(arRowHTML).join('')}</div>${extra ? `<div class="ar-ex">${extra}</div>` : ''}</div>` : ''}</div>`;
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
/* Mantém o "rem-active" (o que o Android agenda) igual ao que vale agora: suspender ou reativar uma insulina não muda preferência nenhuma, mas muda esta lista. */
async function arRemSync(cur) {
  if (!IS_NATIVE || arPref()._v !== AR_VERSION) return;
  const items = arDailyActive(arPref(), icsDefault, S.plan, S.ir), key = l => JSON.stringify((l || []).map(x => [x.k, x.t]));
  if (key(cur && cur.items) !== key(items)) await arRemApply();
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
/* dias que este alerta pode herdar: só quando absorveu um lembrete diário; são os dias fora do tratamento */
function arInheritable(it, t) {
  if (!it) return [];
  const ref = 'plan:' + lcKey(it.id, t), cur = lcDaySet((lcExtraOf(alCfg(), it, t) || {}).d), pref = arPref();
  const linked = Object.values(pref).some(p => p && typeof p === 'object' && p.ref === ref && p.was);
  return linked ? LC_ALL.filter(d => !lcEffDays(it.days).includes(d)).concat(cur.filter(d => lcEffDays(it.days).includes(d))).filter((d, i, l) => l.indexOf(d) === i).sort() : cur;
}
async function arSetDays(a, days) {
  const it = lcItemOf(S.plan, a.itemId); if (!it) return false;
  const base = lcEffDays(it.days), sel = lcDaySet(days), own = sel.filter(d => base.includes(d)), inh = sel.filter(d => !base.includes(d) && arInheritable(it, a.ref).includes(d));
  let rp = alCfg().rp;
  if (own.length) { const res = lcSetDays(rp, it, a.ref, own); if (!res.ok) { toast(res.err); return false; } rp = lcPruneRp(res.rp, S.plan).rp; }
  else if (!inh.length) { toast('Marque pelo menos um dia.'); return false; }
  /* sem dias do tratamento marcados, avisa só nos herdados (x); os dias do tratamento e as preferências deles não são tocados */
  S.alerts = { ...(S.alerts || {}), rp, ch: arChSet(alCfg().ch, 'plan:' + lcKey(it.id, a.ref), { d: inh, x: own.length ? 0 : 1 }) };
  await alSave(); irSync(100); if (window.gxResync) window.gxResync(); return true;
}

function arPsHTML(a) {
  if (!a.persistRef || !arGx()) return '';
  const min = +arPsRead()[a.persistRef] || 0, h = min >= 60 && min % 60 === 0;
  return `<div class="ar-ps"><label class="al-l"><input type="checkbox" class="swt" role="switch" data-ar="ps-on" ${min ? 'checked' : ''}><span><b>Repetir até concluir</b><small>${a.phone ? 'A notificação volta a tocar até você concluir ou desligar.' : 'Só repete com a notificação do celular ligada.'}</small></span></label>${min ? `<div class="ar-psv"><span>a cada</span><input type="number" class="in" data-ar="ps-val" min="1" step="1" inputmode="numeric" value="${h ? min / 60 : min}" aria-label="Intervalo"><select class="in" data-ar="ps-unit" aria-label="Unidade"><option value="1">minutos</option><option value="60" ${h ? 'selected' : ''}>horas</option></select></div>` : ''}</div>`;
}
document.addEventListener('click', e => {
  const el = e.target.closest && e.target.closest('[data-ar="exp"]'); if (!el) return;
  const id = el.dataset.id, top = el.getBoundingClientRect().top; S.arOpen = S.arOpen === id ? null : id;
  const list = document.getElementById('ar-list'); if (!list) return; list.innerHTML = arListHTML();
  const now = [...list.querySelectorAll('[data-ar="exp"]')].find(x => x.dataset.id === id); if (now) window.scrollBy(0, now.getBoundingClientRect().top - top);
});
document.addEventListener('click', e => {
  const el = e.target.closest && e.target.closest('[data-ar="grp"]'); if (!el) return;
  const id = el.dataset.id, top = el.getBoundingClientRect().top; S.arG = { ...(S.arG || {}), [id]: !(S.arG || {})[id] };
  const list = document.getElementById('ar-list'); if (!list) return; list.innerHTML = arListHTML();
  const now = list.querySelector(`[data-ar="grp"][data-id="${id}"]`); if (now) window.scrollBy(0, now.getBoundingClientRect().top - top);
});
function arSheetRefresh() { arListRefresh(); }
document.addEventListener('change', async e => {
  const el = e.target.closest && e.target.closest('[data-ar]'); if (!el) return; const k = el.dataset.ar;
  try {
    if (k === 'on') await arToggle(el.dataset.id, el.checked);
    else if (k === 'time') await arSetTime(el.dataset.id, el.value);
    else if (k === 'adv') { S.icsPref = { ...arPref(), _v: AR_VERSION, adv: +el.value }; await arPrefSave(); await arRemApply(); }
    else if (k === 'ch-b' || k === 'ch-p') { const a = arNow().byId[el.dataset.id]; if (!a) return; await arChPut(a.chRef, k === 'ch-b' ? { b: el.checked ? 1 : 0 } : { p: el.checked ? 1 : 0 }); try { acRefresh(); } catch (x) { } if (window.gxResync) window.gxResync(); else { try { irSync(100); caSync(); } catch (x) { } } arListRefresh(); if (k === 'ch-p' && el.checked) apPhoneOnFlow(); }
    else if (k === 'day') { const sh = el.closest('[data-ar-row]'), a = sh && arNow().byId[sh.dataset.arRow]; if (!a) return; const days = [...sh.querySelectorAll('[data-ar="day"]')].filter(x => x.checked && !x.disabled).map(x => +x.dataset.d); if (!(await arSetDays(a, days))) { el.checked = true; } else arSheetRefresh(); }
    else if (k === 'ps-on' || k === 'ps-val' || k === 'ps-unit') {
      const sh = el.closest('[data-ar-row]'), a = sh && arNow().byId[sh.dataset.arRow]; if (!a) return;
      const on = sh.querySelector('[data-ar="ps-on"]').checked, v = sh.querySelector('[data-ar="ps-val"]'), u = sh.querySelector('[data-ar="ps-unit"]');
      await arChPut(a.persistRef, { r: on ? Math.min(10080, Math.max(1, (v && +v.value) || 5) * (u ? +u.value : 1)) : 0 }); if (window.gxResync) window.gxResync(); arSheetRefresh();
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
    + (IS_NATIVE ? apSub('diag', 'Testar e resolver problemas', '', `<div id="nt-diag"><p class="hint" style="margin:0">Verificando…</p></div>`, !!permBad) : '')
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
  S.arG = { ...(S.arG || {}), [sec]: true };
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
    const legacy = arLegacy(); let ch0 = alCfg().ch || {}; for (const k in legacy) if (!ch0[k] || ch0[k].r === undefined) ch0 = arChSet(ch0, k, { r: legacy[k] });
    const rc = arReconcile({ plan: S.plan, ir: S.ir, pref: arPref(), rem, cfg: { ...alCfg(), ch: ch0 }, native: IS_NATIVE, dflt: icsDefault });
    if (Object.keys(legacy).length) { rc.cfgPatch.ch = rc.cfgPatch.ch || ch0; rc.dirty.cfg = true; }
    const marked = metas.some(x => x.id === 'alerts-mig2');
    if (!rc.dirty.plan && !rc.dirty.ir && !rc.dirty.pref && !rc.dirty.cfg) { await arRemSync(find('rem-active')); if (!marked && Store.persistent) await Store.put('meta', { id: 'alerts-mig2', v: AR_VERSION, at: Date.now(), n: 0 }); return { ok: true, changes: [] }; }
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
    if (rc.dirty.cfg && (await alSave()) && Object.keys(legacy).length) localStorage.removeItem('gx-persist');
    await msPut('ics-pref', S.icsPref); await arRemApply();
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
window.addEventListener('tb-alerts-saved', () => { try { arListRefresh(); } catch (e) { } });
