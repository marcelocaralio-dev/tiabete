/* ================= Lembretes de insulina (PROMPT 22) =================
   Camada de tela e ações. A lógica pura está em insrem-core.js; o agendamento no Android, em native/insrem-native.js.
   · Usa as insulinas de "Meu tratamento" (sem cadastro duplicado) e nunca altera dose, horário ou prescrição.
   · Confirmar registra no histórico só que a pessoa informou ter aplicado (sem dose). Abrir a notificação não registra nada.
   · No Android as notificações são do sistema (tocam com o app fechado). No navegador/PWA só há aviso com o app aberto. */
S.ir = irClean(null, uid); S.irReady = false; S._irSeen = {}; window.TB_IR_ST = null;
const irNative = () => (typeof window !== 'undefined' && window.TB_IR_NATIVE) || null;
let irAdSig = null;
const irSave = async () => {
  try { await msSave('ins-rem', 'os lembretes de insulina', () => S.ir); } catch (e) { }
  if (typeof window.tbRemResync === 'function') window.tbRemResync(); /* a basal do lembrete diário não pode soar duas vezes com a da seção de insulina */
  const sg = irCoverSig(); if (irAdSig !== null && sg !== irAdSig && window.tbPlanSync) window.tbPlanSync(); irAdSig = sg; /* o conjunto de horários com lembrete próprio mudou: os alarmes antigos do tratamento saem (sem duplicar) */
};
const irLoad = v => { S.ir = irClean(v, uid); irAdSig = irCoverSig(); };
let irT = null;
function irSync(ms) { clearTimeout(irT); irT = setTimeout(() => { const n = irNative(); if (n) n.sync(); }, ms == null ? 250 : ms); }
const irCovers = id => !!(S.ir && S.ir.adopted.includes(id));
/* Um horário do tratamento é "coberto" quando existe um lembrete de insulina ligado a ele (ligado ou não): só esse lembrete responde por ele.
   Horários da mesma insulina SEM lembrete próprio continuam com o alarme do tratamento (antes ficavam sem aviso nenhum). */
const irCoversTime = (itemId, t) => !!(S.ir && S.ir.items.some(r => r.itemId === itemId && (r.src || r.time) === t));
const irCoverSig = () => S.ir.items.map(r => r.itemId + '@' + (r.src || r.time)).sort().join();
/* avisos pendentes agora, já descontando o que o histórico de insulinas mostra como aplicado */
const irDueNow = () => irDue(S.ir, S.plan, Date.now(), ocAppLogs()).filter(d => !(typeof insSkippedAt === 'function' && d.day === isoDate(new Date()) && insSkippedAt(d.r.itemId, d.r.time)));
const irName = r => irNameOf(S.plan, r);
const irById = id => S.ir.items.find(x => x.id === id);
const irRepOf = d => { const k = irDays(d).join(); return !k ? 'all' : k === '1,2,3,4,5' ? 'util' : k === '0,6' ? 'fds' : 'custom'; };
const irDaysTxt = r => { const k = irRepOf(r.days); return k === 'all' ? 'todos os dias' : k === 'util' ? 'dias úteis' : k === 'fds' ? 'fins de semana' : r.days.map(x => PL_WD[x]).join(', '); };
/* lembrete ligado a um horário que ainda existe em Meu tratamento: insulina e horário vêm de lá e não mudam aqui (só ligado, dias e antecedência) */
const irLinkLocked = r => !!(r && r.src && (S.plan.insulin || []).some(x => x.id === r.itemId && (x.times || []).includes(r.src)));
const irDueDay = r => { const now = Date.now(), t = mkTs(isoDate(new Date(now)), r.time); return t > now + 30 * 60000 ? isoDate(new Date(now - 864e5)) : isoDate(new Date(now)); };

/* ----- Sincronia com o tratamento ----- */
async function irAfterPlan() {
  if (!S.irReady) return;
  try {
    const res = irReconcile(S.ir, S.plan); if (res.changed) await irSave();
    try { const pr = lcPruneRp(alCfg().rp, S.plan); if (pr.changed) { S.alerts = { ...(S.alerts || {}), rp: pr.rp }; await alSave(); } } catch (e) { } /* dias do aviso de horários que saíram do tratamento */
    irSync(400);
    if (res.notes.length) { toast(res.notes[0]); if ((S.route === 'lembretes' || S.route === 'esquemas') && !document.getElementById('sheet-bg') && !/INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) render(); }
  } catch (e) { console.error(e); }
}
{ const _put = Store.put; Store.put = function (st, v) { const r = _put.apply(this, arguments); if (st === 'meta' && v && v.id === 'plan') setTimeout(irAfterPlan, 150); return r; }; }

/* ----- Fuso horário: refaz os horários se o fuso (ou o horário de verão) mudou ----- */
const irTzKey = () => { let z = ''; try { z = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { } return z + '|' + new Date().getTimezoneOffset(); };
function irTzCheck() {
  const k = irTzKey(); if (S.ir.tz === k) return; const first = !S.ir.tz; S.ir.tz = k; irSave();
  if (!first && S.ir.items.length) { const n = irNative(); if (n) n.sync(true); try { toast('O fuso horário mudou. Os horários dos lembretes de insulina foram refeitos.'); } catch (e) { } }
}
function irResume() { try { irTzCheck(); irPrune(S.ir, Date.now()); irSync(300); } catch (e) { } }
setInterval(() => { try { irTzCheck(); } catch (e) { } }, 60000);

/* ----- Aviso dentro do app (Início e central de alertas) ----- */
function irBanner() {
  if (S.route !== 'painel' && !S._acCollect) return '';
  const l = irDueNow(); S._irk = l.map(x => x.key).join(','); const cap = S._acCollect ? l.length : 2, more = l.length - cap;
  return l.slice(0, cap).map(d => {
    const tx = irText(d.r, irName(d.r), d.snoozed), a = `data-id="${esc(d.r.id)}" data-day="${d.day}"`;
    return `<div class="banner" data-occ="${esc(d.occ)}"><span><b>${esc(tx.title)}.</b> ${esc(irName(d.r))} · ${esc(irTipo(d.r))} · <span class="num">${d.r.time}</span>${d.snoozed ? ' (adiado)' : ''}</span><span class="row" style="gap:6px;flex-wrap:nowrap"><button class="btn sm pri" data-act="ir-confirm" ${a}>Confirmar</button><button class="btn sm" data-act="ir-open" ${a}>Adiar ou ignorar</button></span></div>`;
  }).join('') + (more > 0 ? `<div class="banner"><span><b>Insulina.</b> Mais ${more} lembrete${more === 1 ? '' : 's'} pendente${more === 1 ? '' : 's'}.</span><button class="btn sm" data-act="ap-open" data-s="trat">Ver</button></div>` : '');
}
/* Navegador/PWA: sem servidor só dá para avisar com a página aberta */
setInterval(() => {
  try {
    const now = Date.now(), due = irDueNow();
    if (!irNative() && typeof Notification !== 'undefined' && Notification.permission === 'granted') for (const d of due) {
      if (now - d.at > 3 * 60000) continue; const k = d.key + '|' + d.at; if (S._irSeen[k]) continue; S._irSeen[k] = 1;
      const tx = irText(d.r, irName(d.r), d.snoozed);
      try { const n = new Notification(tx.title, { body: tx.body, tag: 'tb-ir-' + d.r.id }); n.onclick = () => { try { window.focus(); } catch (e) { } irGoCard(d.r); n.close(); }; } catch (e) { }
    }
    if (S.route === 'painel' && !document.getElementById('sheet-bg')) { const k = due.map(x => x.key).join(','); if (k !== (S._irk || '')) render(); }
  } catch (e) { }
}, 20000);

/* ----- Menu de resposta (abrir a notificação não registra nada; só as escolhas abaixo agem) ----- */
function irSheet(r, day) {
  const tx = irText(r, irName(r)), a = `data-id="${esc(r.id)}" data-day="${esc(day)}"`;
  return `<h2>${esc(tx.title)}</h2><p class="hint" style="margin:0 0 12px"><b>${esc(irName(r))}</b> · ${esc(irTipo(r))} · programada para <b class="num">${r.time}</b>.</p>
  <div class="stack" style="gap:8px"><button class="btn pri full" data-act="ir-confirm" ${a}>Confirmar que apliquei</button>
  <div class="row" style="gap:8px;flex-wrap:nowrap">${IR_SNOOZE.map(m => `<button class="btn" style="flex:1" data-act="ir-snooze" ${a} data-m="${m}">Adiar ${m} min</button>`).join('')}</div>
  <button class="btn full" data-act="ir-ignore" ${a}>Ignorar este lembrete</button><button class="btn full" data-act="ir-treat">Abrir meu tratamento</button></div>
  <p class="hint" style="margin:12px 0 0">“Confirmar” registra no histórico só que você informou ter aplicado. A dose não é preenchida: se quiser, informe as unidades depois no histórico. Abrir este aviso não registra nada.</p>`;
}
function irNativeClear(r) { const n = irNative(); if (n) n.clear(r.id); irSync(150); }
/* Confirmar a aplicação (bolha, faixa, notificação do Android). É a MESMA ação lógica de registrar em Meu tratamento: se o histórico já tem essa
   aplicação (feita em qualquer tela), só reconhece; senão cria exatamente um registro, ligado à ocorrência, e toques repetidos não criam outro. */
async function irConfirm(rid, day) {
  const r = irById(rid); if (!r) { closeSheet(); toast('Este lembrete não existe mais.'); return false; }
  day = day || irDueDay(r); const key = irKey(day, rid, r.time), occ = irOccId(key);
  if (S.ir.state[key] === 'done') { closeSheet(); toast('Esta aplicação já foi confirmada.'); return false; }
  const have = irMatched(S.ir, S.plan, Date.now(), ocAppLogs())[occ];
  if (have) { closeSheet(); render(); toast('Esta aplicação já estava registrada no histórico (' + HM(have.ts) + '). Nada foi duplicado.'); irNativeClear(r); return false; }
  const name = irName(r), kind = irLogKind(r), res = await doseConfirm({ kind, name, occ, rem: r.id, sched: r.time, insulin: name, insId: r.itemId || '', src: 'lembrete' });
  if (res.dup && !res.rec) return false; /* outro toque do mesmo aviso ainda está registrando */
  S.ir.state[key] = 'done';
  await irSave(); irNativeClear(r); closeSheet(); render();
  toast(res.dup ? 'Esta aplicação já estava registrada. Nada foi duplicado.' : 'Aplicação confirmada e registrada no histórico. A dose não foi preenchida.'); return !res.dup;
}
async function irSnoozeDo(rid, day, m) {
  const r = irById(rid); if (!r || !IR_SNOOZE.includes(m)) return; day = day || irDueDay(r);
  S.ir.state[irKey(day, rid, r.time)] = { snooze: Date.now() + m * 60000 }; await irSave(); irNativeClear(r); closeSheet(); render(); toast('Lembrete adiado por ' + m + ' minutos.');
}
async function irIgnoreDo(rid, day) {
  const r = irById(rid); if (!r) return; day = day || irDueDay(r);
  S.ir.state[irKey(day, rid, r.time)] = 'ignored'; await irSave(); irNativeClear(r); closeSheet(); render(); toast('Lembrete ignorado. Nada foi registrado.');
}
/* ===== Destino das notificações (nativas e bolha). Só navega: nada é registrado aqui. ===== */
/* cartão da própria insulina/horário em Meu tratamento, no Início */
function nvCard(itemId, time) {
  const find = () => itemId ? document.querySelector('.tc[data-key="' + trSlotKey(itemId, time) + '"]') : null;
  const show = c => c.scrollIntoView({ block: 'center', behavior: 'smooth' });
  closeSheet(); pmClose(true); go('painel');
  /* no painel moderno os cartões ficam na janela "Meu tratamento" do Início: abre já no cartão */
  if (!find()) { S.pm = 'trat'; pmDraw(); }
  const c = find(); if (c) { show(c); return; }
  setTimeout(() => { if (S.route !== 'painel') return; const c2 = find(); if (c2) show(c2); else { const w = document.querySelector('.tc-list'); if (w) show(w); toast('O cartão desta aplicação não está disponível hoje.'); } }, 250);
}
const irGoCard = r => nvCard(r.itemId, r.time);
/* horário da basal cadastrada (lembrete diário de basal e aviso de 24 h não dizem qual é) */
function nvBasal(time) {
  const l = (S.plan.insulin || []).flatMap(it => (it.times || []).filter(t => ocDoseKind(it.role, it.name, t) === 'basal').map(t => ({ it: it.id, t })));
  return l.find(x => x.t === time) || l[0] || {};
}
/* destino de um alarme do Meu tratamento: medição ou insulina (outros itens não têm destino aqui) */
const nvPlan = a => a.sec === 'Medição' ? { d: 'm' } : a.sec === 'Insulina' ? { d: 'i', it: a.itemId || '', t: a.time } : null;
/* alerta personalizado: o destino vem da condição de conclusão escolhida na regra */
function nvCa(ruleId) {
  const d = String((((S.ca && S.ca.rules) || []).find(r => r.id === ruleId) || {}).done || '');
  if (d === 'check') return { d: 'm' };
  if (!d.startsWith('ins:')) return null;
  const it = (S.plan.insulin || []).find(x => x.id === d.slice(4)); return { d: 'i', it: d.slice(4), t: ((it && it.times) || [])[0] || '' };
}
let nvLast = { k: '', at: 0 };
function nvOpen(n) {
  if (!n || (n.d !== 'm' && n.d !== 'i')) return false;
  const k = JSON.stringify(n), now = Date.now(); if (k === nvLast.k && now - nvLast.at < 1500) return true; /* mesmo toque entregue duas vezes */
  nvLast = { k, at: now };
  if (n.d === 'i') nvCard(n.it, n.t); else pmClose(true), openSheet(recordForm(null, n.ctx ? { context: n.ctx, meal: n.meal || undefined } : undefined));
  return true;
}
/* toque no corpo ou num botão de qualquer notificação do Android (ouvinte único em native/native.js) */
function tbNotif(actionId, x) {
  if (!x) return;
  if (!S.irLive) { (window.__irQ = window.__irQ || []).push([actionId, x]); return; } /* espera o app carregar */
  if (x.kind === 'insrem') {
    const k = actionId + '|' + x.rid, now = Date.now(); if (k === nvLast.k && now - nvLast.at < 1500) return; /* mesmo toque entregue duas vezes */
    nvLast = { k, at: now }; return irNotifAction(actionId, x);
  }
  if (x.nv) return nvOpen(x.nv);
  if (x.route === 'alertasp') acNavigate(x.rec ? { v: 2, a: 'record', r: 'historico', p: { id: x.rec } } : { v: 2, r: 'historico', p: {} });
}
/* notificação do alarme persistente: abre o app com gluxo://nav?d=…  */
function tbNavUrl(url) {
  if (!String(url || '').startsWith('gluxo://nav?')) return;
  tbNotif('tap', { nv: Object.fromEntries(new URLSearchParams(String(url).split('?')[1])) });
}
/* ação tocada no lembrete de insulina */
async function irNotifAction(actionId, x) {
  const r = irById(x && x.rid);
  if (!r) { go('painel'); toast('Este lembrete não existe mais.'); return; }
  if (actionId === 'confirm') { irGoCard(r); await irConfirm(r.id, irDueDay(r)); return; }
  irGoCard(r);
  if (actionId === 'snooze') openSheet(irSheet(r, irDueDay(r))); /* corpo e "Registrar aplicação": só o cartão */
}
window.irFlushQueue = () => { const q = window.__irQ || []; window.__irQ = []; q.forEach(([a, x]) => { try { tbNotif(a, x); } catch (e) { console.error(e); } }); };

/* ----- Indicador de situação das notificações ----- */
function irStatus() {
  const n = irNative(), st = window.TB_IR_ST, b = [];
  if (n) {
    if (!st) return { lvl: 'info', t: 'Verificando as notificações do celular…', d: '', b };
    if (st.perm === 'unknown') return { lvl: 'info', t: 'Verificando as notificações do celular…', d: '', b };
    if (st.perm !== 'granted') {
      b.push(st.perm === 'prompt' ? ['ir-perm', 'Permitir notificações', 1] : ['ir-settings', 'Abrir configurações do aparelho', 1]);
      return { lvl: 'bad', t: 'Notificações desativadas', d: st.perm === 'prompt' ? 'O GLUXO ainda não tem permissão. Sem ela, os lembretes não tocam.' : 'O Android está bloqueando os avisos do GLUXO. Ative-os nas configurações para os lembretes tocarem com o app fechado.', b };
    }
    /* permissão, bloqueio do Android, horário exato, bateria e agendamento são verificados separados; "permitido" nunca vira "funcionando" */
    return ntDiagnose({ perm: st.perm, sysEnabled: st.sys, blocked: st.blocked, exact: st.exact, battery: st.battery, expected: st.want, pending: st.pending, missing: st.missing, pref: alPhoneOn() }, 'ir');
  }
  const supported = typeof Notification !== 'undefined', perm = supported ? Notification.permission : 'unsupported';
  const lim = 'Este navegador não consegue agendar avisos para quando o app está fechado: eles só aparecem com o GLUXO aberto. Para receber com o app fechado, use o aplicativo Android.';
  if (!supported) return { lvl: 'warn', t: 'Este navegador não oferece notificações', d: lim, b };
  if (perm === 'granted') { b.push(['ir-test', 'Testar aviso agora', 0]); return { lvl: 'warn', t: 'Avisos do navegador ligados, só com o app aberto', d: lim, b }; }
  if (perm === 'denied') return { lvl: 'bad', t: 'Notificações bloqueadas no navegador', d: 'Libere as notificações deste site nas configurações do navegador. ' + lim, b };
  b.push(['ir-perm', 'Ativar avisos do navegador', 1]);
  return { lvl: 'warn', t: 'Avisos do navegador ainda não ativados', d: lim, b };
}
function irStatusBox() {
  const s = irStatus();
  const ln = (s.lines || []).map(x => `<div>${({ ok: '✓', warn: '!', bad: '✕' })[x.lvl] || '·'} ${esc(x.t)}</div>`).join('');
  return `<div class="ir-st ${s.lvl}" role="status"><span class="ir-dot" aria-hidden="true"></span><div><b>${esc(s.t)}</b>${s.d ? `<small>${esc(s.d)}</small>` : ''}</div></div>${ln ? `<div class="hint" style="margin:10px 0 0;line-height:1.55">${ln}</div>` : ''}${s.b.length ? `<div class="stack" style="gap:8px;margin-top:12px">${s.b.map(([a, l, p]) => `<button class="btn ${p ? 'pri ' : ''}full" data-act="${a}">${esc(l)}</button>`).join('')}</div>` : ''}`;
}
async function irStatusRefresh() {
  const n = irNative(); if (n) { try { window.TB_IR_ST = await n.status(); } catch (e) { window.TB_IR_ST = { perm: 'prompt', exact: 'na', battery: null, pending: 0 }; } }
  const el = document.getElementById('ir-status'); if (el) el.innerHTML = irStatusBox();
  /* leitura do Android ainda não funcionou: nova tentativa em 3 s (até 6 vezes), sem mostrar "desativadas" por engano */
  if (window.TB_IR_ST && window.TB_IR_ST.perm === 'unknown' && (window.__irUnk = (window.__irUnk || 0) + 1) <= 6) setTimeout(() => { try { irStatusRefresh(); } catch (e) { } }, 3000); else if (window.TB_IR_ST && window.TB_IR_ST.perm !== 'unknown') window.__irUnk = 0;
  if (typeof lbOverviewRefresh === 'function') lbOverviewRefresh();
}

/* ----- Telas ----- */
const irRoleTxt = role => role === 'basal' ? 'Basal' : role === 'rapida' ? 'Rápida' : role === 'mista' ? 'Pré-misturada' : 'Insulina';
/* ----- Editor ----- */
function irEditor(r, pre) {
  const lst = S.plan.insulin || [], cur = r || pre || {}, it0 = lst.find(x => x.id === cur.itemId) || lst[0], it = it0 || {}, role = irRoleType(it.role);
  const type = cur.type || role || 'rapida', time = cur.time || (it.times && it.times[0]) || '08:00', days = cur.days || (it.days || []), on = r ? r.on : true;
  const meal = type === 'rapida' ? (cur.meal !== undefined && cur.meal !== '' ? cur.meal : irMealGuess(it.name, time)) : '';
  const lock = irLinkLocked(r), rep = irRepOf(days), eff = days.length ? days : [0, 1, 2, 3, 4, 5, 6], removed = r && !lst.some(x => x.id === r.itemId);
  const opts = lst.map(x => `<option value="${esc(x.id)}" data-role="${esc(x.role || '')}" ${it0 && x.id === it0.id && !removed ? 'selected' : ''}>${esc(x.name || 'Sem nome')} (${esc(irRoleTxt(x.role))})</option>`).join('');
  return `<h2>${r ? 'Editar lembrete' : 'Novo lembrete de insulina'}</h2><p class="hint" style="margin:0 0 12px">A insulina vem de Meu tratamento. Aqui você só define quando ser lembrado.</p>
  <div class="stack"><div class="field"><label class="fl" for="irf-i">Insulina</label><select class="in" id="irf-i" ${lock ? 'disabled' : ''}>${removed ? '<option value="" selected>Escolha uma insulina…</option>' : ''}${opts}</select></div>
  <div class="field"><label class="fl" for="irf-ty">Tipo</label><select class="in" id="irf-ty" ${role ? 'disabled' : ''}><option value="basal" ${type === 'basal' ? 'selected' : ''}>Basal</option><option value="rapida" ${type === 'rapida' ? 'selected' : ''}>Rápida</option></select>${role ? '<small class="hint" style="display:block;margin-top:4px">O tipo segue o cadastro da insulina em Meu tratamento.</small>' : ''}</div>
  <div class="field" id="irf-mw" ${type === 'rapida' ? '' : 'hidden'}><label class="fl" for="irf-m">Refeição</label><select class="in" id="irf-m">${Object.entries(IR_MEALS).map(([k, v]) => `<option value="${k}" ${meal === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
  <div class="field"><label class="fl" for="irf-t">Horário da aplicação</label><input class="in" type="time" id="irf-t" value="${esc(time)}" ${lock ? 'disabled' : ''}>${lock ? '<small class="hint" style="display:block;margin-top:4px">Este horário vem de Meu tratamento e não muda aqui. Para mudá-lo, edite a insulina em Meu tratamento: o lembrete acompanha.</small>' : ''}</div>
  <div class="field"><label class="fl" for="irf-r">Repetição</label><select class="in" id="irf-r">${[['all', 'Todos os dias'], ['util', 'Dias úteis'], ['fds', 'Fins de semana'], ['custom', 'Personalizada']].map(([k, v]) => `<option value="${k}" ${rep === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
  <div class="field"><span class="fl">Dias da semana</span><div class="row" style="gap:6px">${PL_WD.map((w, d) => `<label class="bl-chk"><input type="checkbox" class="irf-d" data-d="${d}" ${eff.includes(d) ? 'checked' : ''}><span>${w}</span></label>`).join('')}</div></div>
  <label class="al-l pl-sw"><input type="checkbox" class="swt" role="switch" id="irf-on" ${on ? 'checked' : ''}><span><b>Lembrete ligado</b></span></label>
  <p class="err" id="irf-err" role="alert"></p><button class="btn pri full" data-act="ir-save" ${r ? `data-id="${esc(r.id)}"` : ''} ${pre && pre.src ? `data-src="${esc(pre.src)}"` : ''}>Salvar</button>${r ? `<button class="btn full danger" data-act="ir-del" data-id="${esc(r.id)}" data-sheet="1">Excluir lembrete</button>` : ''}<button class="btn full" data-act="close">Cancelar</button></div>`;
}
async function irSaveForm(el) {
  const err = m => { $('#irf-err').textContent = m; return false; }, id = el.dataset.id, lk = id && irLinkLocked(irById(id)), itemId = lk ? irById(id).itemId : $('#irf-i').value, it = (S.plan.insulin || []).find(x => x.id === itemId);
  if (!it) return err('Escolha a insulina. Se ela não estiver na lista, cadastre em Meu tratamento.');
  const time = lk ? irById(id).time : $('#irf-t').value; if (!irTime(time)) return err('Informe um horário válido.');
  const days = [...document.querySelectorAll('.irf-d')].filter(x => x.checked).map(x => +x.dataset.d); if (!days.length) return err('Marque pelo menos um dia.');
  const role = irRoleType(it.role), type = role || $('#irf-ty').value, meal = type === 'rapida' ? $('#irf-m').value : '', dd = irDays(days);
  const clash = S.ir.items.find(x => x.id !== id && x.itemId === itemId && x.time === time && irEffDays(x).some(d => days.includes(d)));
  if (clash) return err('Já existe um lembrete desta insulina nesse horário e dia.');
  const old = id ? irById(id) : null, src = irRealTimes(it).includes(time) ? time : '';
  const rec = { id: old ? old.id : uid(), itemId, type, meal, time, src, days: dd, on: $('#irf-on').checked, name: (it.name || '').slice(0, 80), flag: '' };
  if (old) S.ir.items = S.ir.items.map(x => x.id === old.id ? irItem(rec, uid) : x); else S.ir.items.push(irItem(rec, uid));
  if (!S.ir.adopted.includes(itemId)) S.ir.adopted.push(itemId);
  await irSave(); irSync(150); closeSheet(); render(); toast(old ? 'Lembrete atualizado.' : 'Lembrete criado.'); return true;
}
async function irMake(itemId) {
  const m = irMissing(S.ir, S.plan).find(x => x.it.id === itemId); if (!m) return 0; const it = m.it, role = irRoleType(it.role);
  if (!role) { openSheet(irEditor(null, { itemId: it.id, time: m.times[0], src: m.times[0], days: it.days || [] })); return 0; } /* mista/outra: a pessoa escolhe o tipo */
  for (const t of m.times) S.ir.items.push(irItem({ itemId: it.id, type: role, meal: role === 'rapida' ? irMealGuess(it.name, t) : '', time: t, src: t, days: it.days || [], on: true, name: it.name }, uid));
  if (!S.ir.adopted.includes(it.id)) S.ir.adopted.push(it.id); return m.times.length;
}
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act^="ir-"]'); if (!el) return; const a = el.dataset.act, n = irNative();
  try {
    if (a === 'ir-open') { const r = irById(el.dataset.id); if (r) openSheet(irSheet(r, el.dataset.day)); }
    else if (a === 'ir-confirm') await irConfirm(el.dataset.id, el.dataset.day);
    else if (a === 'ir-snooze') await irSnoozeDo(el.dataset.id, el.dataset.day, +el.dataset.m);
    else if (a === 'ir-ignore') await irIgnoreDo(el.dataset.id, el.dataset.day);
    else if (a === 'ir-treat') { closeSheet(); go('esquemas'); }
    else if (a === 'ir-new') openSheet(irEditor(null, el.dataset.item ? { itemId: el.dataset.item } : null));
    else if (a === 'ir-edit') { const r = irById(el.dataset.id); if (r) openSheet(irEditor(r)); }
    else if (a === 'ir-save') await irSaveForm(el);
    else if (a === 'ir-del') {
      const r = irById(el.dataset.id); if (!r) return;
      if (el.dataset.ask !== '1') { const t0 = el.textContent; el.dataset.ask = '1'; el.textContent = 'Toque de novo para excluir'; setTimeout(() => { if (el.isConnected) { el.dataset.ask = ''; el.textContent = t0; } }, 4000); return; }
      const idm = irIdMap(S.ir); /* ids do Android ANTES de excluir: depois o lembrete some do mapa e a notificação já entregue ficaria na bandeja */
      S.ir.items = S.ir.items.filter(x => x.id !== r.id); for (const k of Object.keys(S.ir.state)) if (irStateRid(k) === r.id) delete S.ir.state[k];
      await irSave(); if (n) n.clear(r.id, idm); irSync(150); closeSheet(); render(); toast('Lembrete excluído.');
    }
    else if (a === 'ir-clean') {
      const gone = S.ir.items.filter(r => r.flag === 'removed' || r.flag === 'timegone' || irStatusOf(r, S.plan) === 'removed'), ids = new Set(gone.map(r => r.id)); if (!ids.size) return;
      if (el.dataset.ask !== '1') { const t0 = el.textContent; el.dataset.ask = '1'; el.textContent = 'Toque de novo para excluir ' + ids.size; setTimeout(() => { if (el.isConnected) { el.dataset.ask = ''; el.textContent = t0; } }, 4000); return; }
      const idm = irIdMap(S.ir);
      S.ir.items = S.ir.items.filter(r => !ids.has(r.id)); for (const k of Object.keys(S.ir.state)) if (ids.has(irStateRid(k))) delete S.ir.state[k];
      await irSave(); if (n) ids.forEach(id => n.clear(id, idm)); irSync(150); render(); toast(ids.size + ' lembrete' + (ids.size === 1 ? ' excluído' : 's excluídos') + '. O tratamento não foi alterado.');
    }
    else if (a === 'ir-make') { const c = await irMake(el.dataset.item); if (c) { await irSave(); irSync(150); render(); toast(c + ' lembrete' + (c === 1 ? '' : 's') + ' criado' + (c === 1 ? '' : 's') + '.'); } }
    else if (a === 'ir-make-all') { let c = 0; for (const m of irMissing(S.ir, S.plan)) c += await irMake(m.it.id); if (c) { await irSave(); irSync(150); render(); toast(c + ' lembrete' + (c === 1 ? '' : 's') + ' criado' + (c === 1 ? '' : 's') + '.'); } }
    else if (a === 'ir-perm') {
      if (n) { await n.request(); irSync(100); }
      else if (typeof Notification !== 'undefined') { try { await Notification.requestPermission(); } catch (x) { } }
      await irStatusRefresh(); if (!n) { const el2 = document.getElementById('ir-status'); if (el2) el2.innerHTML = irStatusBox(); }
    }
    else if (a === 'ir-settings') { if (n) await n.openSettings(); }
    else if (a === 'ir-exact') { if (n) await n.openExact(); }
    else if (a === 'ir-battery') { if (n) await n.openBattery(); }
    else if (a === 'ir-resync') { if (window.tbResyncAll) await window.tbResyncAll(); }
    else if (a === 'ir-test') {
      if (n) { const ok = await n.test(); toast(ok ? 'Teste agendado. Feche o app e aguarde 10 segundos. Ao reabrir, o resultado aparece em Alertas e lembretes → Como receber os avisos.' : 'Permita as notificações do GLUXO nas configurações do Android.'); }
      else if (typeof Notification !== 'undefined' && Notification.permission === 'granted') { try { new Notification('TESTE · GLUXO', { body: 'Teste do navegador: ele mostra avisos com o app aberto. Com o app fechado, só o aplicativo Android avisa.' }); } catch (x) { toast('O navegador não permitiu mostrar o aviso.'); } }
    }
  } catch (err) { console.error(err); toast('Algo deu errado: ' + (err && err.message || err)); }
});
document.addEventListener('change', async e => {
  const t = e.target; if (!t || !t.dataset && !t.id) return;
  if (t.dataset && t.dataset.irMaster !== undefined) { S.ir.on = t.checked; await irSave(); irSync(100); render(); return; }
  if (t.id === 'irf-i') { const o = t.selectedOptions[0], role = irRoleType(o && o.dataset.role), ty = $('#irf-ty'); if (ty) { ty.disabled = !!role; if (role) ty.value = role; } const it = (S.plan.insulin || []).find(x => x.id === t.value); if (it) { const dd = it.days && it.days.length ? it.days : [0, 1, 2, 3, 4, 5, 6]; document.querySelectorAll('.irf-d').forEach(x => { x.checked = dd.includes(+x.dataset.d); }); const rp = $('#irf-r'); if (rp) rp.value = irRepOf(dd.length === 7 ? [] : dd); const m = $('#irf-m'); if (m && ty && ty.value === 'rapida') m.value = irMealGuess(it.name, $('#irf-t').value) || m.value; if (it.times && it.times[0] && !irTime($('#irf-t').value)) $('#irf-t').value = it.times[0]; } const w = $('#irf-mw'); if (w && ty) w.hidden = ty.value !== 'rapida'; return; }
  if (t.id === 'irf-ty') { const w = $('#irf-mw'); if (w) w.hidden = t.value !== 'rapida'; return; }
  if (t.id === 'irf-r') { const set = { all: [0, 1, 2, 3, 4, 5, 6], util: [1, 2, 3, 4, 5], fds: [0, 6] }[t.value]; if (set) document.querySelectorAll('.irf-d').forEach(x => { x.checked = set.includes(+x.dataset.d); }); return; }
  if (t.classList && t.classList.contains('irf-d')) { const d = [...document.querySelectorAll('.irf-d')].filter(x => x.checked).map(x => +x.dataset.d), r = $('#irf-r'); if (r) r.value = irRepOf(d); }
});

/* ----- Visão geral da área Lembretes: o que está ativo, o próximo, o que depende de configuração e o que impede o aviso ----- */
S.lbOpen = {};
document.addEventListener('toggle', e => { const d = e.target; if (d && d.matches && d.matches('details[data-lb]')) S.lbOpen[d.dataset.lb] = d.open; }, true);
function lbPlanNext(now) {
  let best = null;
  if (!alCfg().plan) return null;
  for (const a of plCollect(false)) {
    if (a.off) continue;
    for (let d = 0; d < 8; d++) { const x = new Date(new Date(now).getFullYear(), new Date(now).getMonth(), new Date(now).getDate() + d); if (a.days.length && !a.days.includes(x.getDay())) continue; const ts = mkTs(isoDate(x), a.time); if (ts > now) { if (!best || ts < best.ts) best = { ts, label: a.label }; break; } }
  }
  return best;
}
function lbIssues() {
  const out = [], ir = S.ir, now = Date.now(), st = window.TB_IR_ST;
  if (irNative() && st && st.perm !== 'granted') out.push({ lvl: 'bad', t: 'Notificações do celular desativadas: os lembretes não tocam com o app fechado.', a: 'ir-' + (st.perm === 'prompt' ? 'perm' : 'settings'), l: st.perm === 'prompt' ? 'Permitir' : 'Configurações' });
  else if (irNative() && st && st.perm === 'granted') { const ds = irStatus(); if (ds.lvl === 'bad' || ds.lvl === 'warn') out.push({ lvl: ds.lvl, t: 'Notificações: ' + ds.t.charAt(0).toLowerCase() + ds.t.slice(1) + '.', a: 'lb-diag', l: 'Ver' }); } /* estado real do Android (bloqueio, horário exato, fila) no resumo; o detalhe fica no diagnóstico */
  const g = irGroups(ir, S.plan, now); g.attention = g.attention.filter(e => e.st !== 'removed'); /* insulina que saiu do tratamento não é assunto de Alertas */
  if (g.attention.length) out.push({ lvl: 'warn', t: g.attention.length + ' lembrete' + (g.attention.length === 1 ? '' : 's') + ' de insulina sem aviso por causa de Meu tratamento.', a: 'ap-open', s: 'trat', l: 'Ver' });
  const tbd = ['insulin', 'meds', 'checks'].reduce((n, k) => n + (S.plan[k] || []).filter(x => !x.paused && (x.sug || (x.guess || []).length)).length, 0);
  if (tbd) out.push({ lvl: 'info', t: tbd + ' item' + (tbd === 1 ? '' : 'ns') + ' do tratamento a confirmar: sem lembrete até você confirmar.', a: 'go', r: 'esquemas', l: 'Abrir' });
  return out;
}
function lbOverviewHTML() {
  const now = Date.now(), ir = S.ir; let nx = null;
  for (const r of ir.items) if (irActive(ir, r, S.plan)) { const t = irNextShown(ir, r, now); if (t && (!nx || t < nx.ts)) nx = { ts: t, label: irName(r) }; }
  const pn = lbPlanNext(now); if (pn && (!nx || pn.ts < nx.ts)) nx = pn;
  const is = lbIssues(), lvl = is.some(x => x.lvl === 'bad') ? 'bad' : is.some(x => x.lvl === 'warn') ? 'warn' : 'ok';
  return `<div class="ir-st ${lvl}"><span class="ir-dot" aria-hidden="true"></span><div><b>${nx ? 'Próximo lembrete: ' + esc(nx.label) + ', ' + irFmtNext(nx.ts, now) : 'Nenhum lembrete programado'}</b><small>${is.length ? is.length + ' ponto' + (is.length === 1 ? '' : 's') + ' de atenção.' : 'Tudo certo.'}${irNative() ? '' : ' No navegador, só com o app aberto.'}</small></div></div>`
    + (is.length ? `<div class="stack" style="gap:8px;margin-top:12px">${is.map(x => `<div class="ir-m"><span><small style="margin:0">${esc(x.t)}</small></span>${x.l ? `<button class="btn sm ${x.lvl === 'bad' ? 'pri' : ''}" data-act="${x.a}" ${x.r ? `data-r="${x.r}"` : ''} ${x.s ? `data-s="${x.s}"` : ''}>${esc(x.l)}</button>` : ''}</div>`).join('')}</div>` : '');
}
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act="lb-diag"]'); if (!el) return;
  S.lbOpen.rec = true; S.lbOpen.diag = true; render(); setTimeout(() => { const d = document.getElementById('nt-diag'); if (d) d.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 120);
});
function lbOverviewRefresh() { const el = document.getElementById('lb-ov'); if (el) el.innerHTML = lbOverviewHTML(); }
