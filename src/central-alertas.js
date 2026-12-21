/* ================= Alertas e lembretes: página única de configuração (0.43.0, etapa 1) =================
   Única tela de configuração de avisos do GLUXO. Substitui as antigas páginas separadas (Alertas e lembretes, Lembretes de insulina
   e Alertas personalizados). Os motores NÃO mudam: agendamento, estados, persistência e notificações continuam nos mesmos módulos
   (insrem*.js, plan.js, alertas.js, alertcenter.js, alertstate-core.js, native/*.js). Esta camada só monta a interface e liga cada
   controle ao mecanismo que já existia. Seis blocos, todos recolhidos até a pessoa abrir:
   1 Como receber os avisos · 2 Lembretes do tratamento · 3 Outros lembretes · 4 Alertas personalizados · 5 Horários de silêncio · 6 Alertas de segurança.
   Etapa 3 (0.49.0): canais de recebimento independentes (celular, bolha, dentro do app), alertas personalizados em um só formulário e silêncio noturno que nunca cala os alertas de segurança.
   Alterações são salvas na hora (sem botão “Salvar”). Rotas antigas (insrem, alertasp) viram atalhos para esta página (ROUTE_ALIAS em app.js). */

const AP_SAFE = { bHypo: 'a faixa de hipoglicemia', bHyper: 'a faixa de glicemia muito alta', hypo: 'a reavaliação depois de uma hipoglicemia' };
const AP_IC = {
  persist: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M5 3L2 6M19 3l3 3"/>',
  rec: '<path d="M6 17V11a6 6 0 0 1 12 0v6l2 2H4zM10 21h4M12 3v2"/>',
  trat: '<path d="M10.5 3.5l10 10a4.2 4.2 0 0 1-6 6l-10-10a4.2 4.2 0 0 1 6-6zM8 8l8 8"/>',
  outros: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pers: '<path d="M12 3l2.4 5.6L20 9l-4.2 3.8L17 18.5 12 15.6 7 18.5l1.2-5.7L4 9l5.6-.4z"/>',
  sil: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  seg: '<path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z"/><path d="M12 8v4M12 16h.01"/>'
};
const apIc = k => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${AP_IC[k]}</svg>`;
const apPl = (n, a, b) => n + ' ' + (n === 1 ? a : b);
const apOpenState = (id, force) => (S.lbOpen && S.lbOpen[id] !== undefined) ? S.lbOpen[id] : !!force;

/* ----- peças de layout ----- */
function apSec(id, title, desc, chip, body, force) {
  return `<details class="ap-sec" id="ap-${id}" data-lb="${id}" ${apOpenState(id, force) ? 'open' : ''}><summary><span class="ap-ic">${apIc(id)}</span><span class="ap-t"><b>${title}</b><small>${desc}</small></span><span class="ap-chip ${chip.cls || ''}" data-ap-chip="${id}">${esc(chip.t)}</span></summary><div class="ap-body">${body}</div></details>`;
}
function apSub(id, title, desc, chip, body, force) {
  return `<details class="ap-sub" id="ap-${id}" data-lb="${id}" ${apOpenState(id, force) ? 'open' : ''}><summary><span class="ap-t"><b>${title}</b>${desc ? `<small>${desc}</small>` : ''}</span>${chip ? `<span class="ap-chip ${chip.cls || ''}">${esc(chip.t)}</span>` : ''}</summary><div class="ap-subb">${body}</div></details>`;
}
const apRow = (k, on, t, d, extra) => `<div class="al-row ap-row"><label class="al-l"><input type="checkbox" class="al-on swt" role="switch" data-k="${k}" ${on ? 'checked' : ''}><span><b>${t}</b><small>${d}</small></span></label>${extra || ''}</div>`;
const apOpts = (arr, v, f) => arr.map(x => `<option value="${x}" ${+x === +v ? 'selected' : ''}>${f(x)}</option>`).join('');
const apEmpty = (t, btn) => `<p class="ap-p">${t}</p>${btn || ''}`;
const apTreatBtn = '<button type="button" class="btn full" data-act="go" data-r="esquemas">Abrir Meu tratamento</button>';

/* ----- resumos (o que aparece no cabeçalho de cada bloco) ----- */
function apState() {
  const c = alCfg(); let m = { ring: 0, on: 0 };
  try { m = lcModelNow(); } catch (e) { }
  const other = ['backup', 'rewards', 'bBasal', 'bMiss', 'bLabel', 'postFast', 'postLunch', 'postDinner'].filter(k => c[k]).length;
  const caOn = (S.ca.rules || []).filter(r => r.on).length, safe = Object.keys(AP_SAFE).filter(k => c[k]).length;
  return { c, trat: m.ring, tratOn: m.on, other, caOn, caN: (S.ca.rules || []).length, safe };
}
function apChipOf(id) {
  if (id === 'persist') { const n = window.gxPersistCount ? window.gxPersistCount() : 0; return n ? { t: apPl(n, 'ativo', 'ativos'), cls: 'ok' } : { t: 'Desligado' }; }
  const s = apState(), c = s.c;
  if (id === 'rec') {
    const st = window.TB_IR_ST, n = typeof irNative === 'function' ? irNative() : null, phone = alPhoneOn();
    if (phone && n && st && st.perm !== 'granted' && st.perm !== 'unknown') return { t: 'Falta permitir', cls: 'bad' };
    const k = (phone && !!n ? 1 : 0) + (acBubbleOn() ? 1 : 0) + (alInapp() ? 1 : 0);
    return k ? { t: k + (k === 1 ? ' canal ligado' : ' canais ligados'), cls: 'ok' } : { t: 'Só segurança', cls: 'warn' };
  }
  if (id === 'trat') return s.trat ? { t: apPl(s.trat, 'ativo', 'ativos'), cls: 'ok' } : s.tratOn ? { t: 'Ligado, mas não toca', cls: 'warn' } : { t: 'Nenhum ativo', cls: '' };
  if (id === 'outros') return { t: s.other + ' de 8 ligados', cls: s.other ? 'ok' : '' };
  if (id === 'pers') return s.caN ? { t: apPl(s.caOn, 'ativo', 'ativos'), cls: s.caOn ? 'ok' : '' } : { t: 'Nenhum', cls: '' };
  if (id === 'sil') return c.quiet ? { t: c.qFrom + ' às ' + c.qTo, cls: 'ok' } : { t: 'Desligado', cls: '' };
  return { t: s.safe + ' de 3 ligados', cls: s.safe === 3 ? 'ok' : 'warn' };
}
function apChips() {
  for (const id of ['rec', 'persist', 'trat', 'outros', 'pers', 'sil', 'seg']) {
    const el = document.querySelector(`[data-ap-chip="${id}"]`); if (!el) continue; const c = apChipOf(id);
    el.textContent = c.t; el.className = 'ap-chip ' + (c.cls || '');
  }
}

/* ----- bloco 1: como você quer receber os avisos? -----
   Três canais independentes. Um mesmo aviso pode aparecer em mais de um deles, mas é SEMPRE o mesmo item (mesma chave de ocorrência, mesmo estado):
   confirmar ou adiar em qualquer canal vale para todos. Alertas de segurança não dependem destas escolhas (ver bloco 6). */
function apChRow(on, t, d, sw, extra, cls) {
  return `<div class="ap-ch${on ? ' on' : ''}"><label class="al-l"><input type="checkbox" class="swt${cls ? ' ' + cls : ''}" role="switch" ${sw} ${on ? 'checked' : ''}><span><b>${t}</b><small>${d}</small></span></label>${extra ? `<div class="ap-ch-b">${extra}</div>` : ''}</div>`;
}
function apReceive() {
  const bub = acBubbleOn(), inapp = alInapp(), phone = alPhoneOn(), un = typeof acUnread === 'function' ? acUnread() : 0, pers = typeof mdEntryBtn === 'function' ? mdEntryBtn() : '';
  const phoneX = (phone ? '' : '<p class="ap-p">Desligado: nenhum lembrete é agendado no Android. A reavaliação depois de uma hipoglicemia continua tocando, se o Android permitir.</p>')
    + `<div id="ir-status">${irStatusBox()}</div>` + (IS_NATIVE ? apSub('diag', 'Testar e resolver problemas', 'Permissão, bateria, fila do Android e teste', null, '<div id="nt-diag"><p class="hint" style="margin:0">Verificando…</p></div>') : '');
  const bubX = bub ? `<p class="ap-p">${un ? `<b>${apPl(un, 'aviso pendente', 'avisos pendentes')}</b> agora.` : 'Nenhum aviso pendente agora.'} Toque na gota para consultar, confirmar ou adiar sem sair da tela.</p><div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn" data-acm-do="open">Ver avisos pendentes</button>${S.ac.hidden ? '<button type="button" class="btn" data-acm-do="show">Mostrar a bolha</button>' : ''}<button type="button" class="btn" data-acm-do="reset">Posição padrão da bolha</button></div><p class="hint" style="margin:0">Se você esconder a bolha, os alertas de segurança ainda voltam a aparecer nela.</p>` : '';
  const failBox = alAnyFail() ? '<div class="banner warn" style="margin:0 0 10px" role="alert"><span><b>' + (S.alSaveFail ? 'Preferência não salva.' : 'Alteração não salva.') + '</b> A última alteração vale agora, mas ainda não foi gravada no aparelho e pode se perder se você fechar o app.' + (Object.keys(S.msFail).length ? ' (' + Object.values(S.msFail).map(x => x.label).join(', ') + ')' : '') + '</span><button type="button" class="btn sm pri" data-act="al-retry">Tentar salvar de novo</button></div>' : '';
  const none = !bub && !inapp && !(phone && IS_NATIVE) ? '<div class="banner warn" style="margin:0"><span><b>Nenhum canal comum ligado.</b> Os avisos comuns ficam só no histórico. Os alertas de segurança continuam aparecendo na tela.</span></div>' : '';
  return failBox + `<p class="ap-p">Escolha uma ou mais formas. Cada uma funciona sozinha, e o mesmo aviso nunca vira duas confirmações: confirmar em um lugar vale para todos.</p>`
    + apChRow(phone, 'Notificações no celular', 'Aparecem na barra de notificações do Android e podem tocar com o aplicativo fechado. O Android precisa permitir as notificações do GLUXO.' + (IS_NATIVE ? '' : ' Neste navegador só o aplicativo Android entrega notificações com o app fechado.'), 'data-k="chPhone"' + (IS_NATIVE ? '' : ' disabled'), phoneX, 'al-on')
    + apChRow(bub, 'Bolha de alertas', 'Uma gota flutuante sobre as telas, com os avisos pendentes e as mesmas ações (confirmar, adiar, abrir).', 'data-ch-bubble="1"', bubX)
    + apChRow(inapp, 'Avisos dentro do aplicativo', 'Faixas e avisos nas telas do GLUXO. Respeitam as preferências de exibição que você escolheu.', 'data-k="chInapp"', '', 'al-on')
    + none
    + (pers ? `<div>${pers}</div>` : '')
    + `<h3 class="ap-h">Avisos que já chegaram</h3><button type="button" class="btn full" data-act="go" data-r="alertashist">Ver histórico de alertas${un ? ` (${apPl(un, 'não lido', 'não lidos')})` : ''}</button>`;
}

/* ----- bloco 2: lembretes do tratamento (etapa 2: todos configurados aqui, por categoria) -----
   A lista vem de lembretes-core.js (lcModel), que só LÊ o tratamento e os lembretes de insulina. Os interruptores gravam apenas campos de AVISO
   (alarme/horários desligados do item, "ligado" do lembrete de insulina e os dias do aviso em S.alerts.rp). Dose, horário e nome só mudam em Meu tratamento. */
const lcModelNow = () => lcModel(S.plan, S.ir, alCfg(), Date.now());
const LC_EMPTY = { basal: 'Nenhuma insulina basal cadastrada em Meu tratamento.', rapida: 'Nenhuma insulina rápida cadastrada em Meu tratamento.', outra: 'Nenhum outro tipo de insulina cadastrado em Meu tratamento.', med: 'Nenhum medicamento cadastrado em Meu tratamento.', medicao: 'Nenhuma medição programada cadastrada em Meu tratamento.', bomba: '' };
const LC_STATE = {
  paused: 'Suspenso em Meu tratamento: sem avisos enquanto estiver suspenso.', ended: 'Encerrado em Meu tratamento: sem avisos.', confirm: 'Item a confirmar em Meu tratamento: não gera avisos até você confirmar.',
  notimes: 'Sem horário fixo cadastrado. Para ter aviso, cadastre os horários em Meu tratamento.', nodate: 'Informe a data da última troca do cateter em Meu tratamento para ligar este aviso.',
  removed: 'A insulina destes lembretes saiu de Meu tratamento. Exclua o lembrete ou cadastre a insulina de novo.'
};
const lcStateTxt = it => it.state === 'typeoff' ? (it.sec === 'insulin' ? 'A insulina não está marcada como tipo de tratamento em Meu tratamento: sem avisos.' : 'Medicamentos não está marcado como tipo de tratamento em Meu tratamento: sem avisos.') : (LC_STATE[it.state] || '');
const LC_WHY = { masterPlan: 'A chave geral dos lembretes do tratamento está desligada.', masterIr: 'A chave geral dos lembretes de insulina está desligada.', type: 'O item está suspenso ou fora do tipo de tratamento em Meu tratamento.', removed: 'A insulina saiu de Meu tratamento.', timegone: 'O horário mudou em Meu tratamento: atualize o horário do aviso.' };
function lcNextTxt(r, now) {
  if (r.src === 'pump') return r.ring ? (r.overdue ? 'Troca prevista para ' + fmtDate(r.due) + ': o aviso fica até você tocar em “Feito”.' : 'Próxima troca: ' + fmtDate(r.due) + ' às ' + r.time + '.') : r.due ? 'Próxima troca prevista: ' + fmtDate(r.due) + '.' : '';
  return r.ring ? 'Próximo aviso: ' + irFmtNext(r.next, now) + '.' : '';
}
function lcRowHTML(it, r, now) {
  const st = r.ring ? 'Ativo' : r.switchOn ? 'Ligado, mas não toca' : 'Desligado', nx = lcNextTxt(r, now), why = LC_WHY[r.why] || '';
  const sw = r.src === 'pump' ? `data-pp="alarm" ${r.switchOn ? 'checked' : ''}` : `data-lc-row="${r.src}" data-item="${esc(r.itemId)}" data-ref="${esc(r.ref)}" ${r.switchOn ? 'checked' : ''} ${r.locked ? 'disabled' : ''}`;
  const btn = r.src === 'pump' ? `<label class="lc-pt"><span>Avisar às</span><input class="in" type="time" data-pp="siteTime" value="${esc(r.time)}" aria-label="Horário do aviso da troca do cateter"></label>`
    : r.src === 'ir' ? (r.why === 'removed' ? `<button type="button" class="btn sm danger" data-act="ir-del" data-id="${esc(r.ref)}">Excluir</button>` : `<button type="button" class="btn sm" data-act="ir-edit" data-id="${esc(r.ref)}">${r.why === 'timegone' ? 'Atualizar' : 'Configurar'}</button>`)
    : `<button type="button" class="btn sm" data-act="lc-cfg" data-item="${esc(r.itemId)}" data-ref="${esc(r.ref)}">Configurar</button>`;
  return `<div class="lc-r${r.ring ? ' on' : ''}"><label class="pl-rs"><input type="checkbox" class="swt" role="switch" ${sw} aria-label="Aviso de ${esc(it.name)} às ${esc(r.time)}"></label>
    <div class="lc-ri"><div class="lc-t"><span class="num lc-tm">${esc(r.time)}</span><span class="lc-d">${esc(r.daysTxt)}</span><span class="tag ${r.ring ? 'on' : ''}">${st}</span></div>${r.src === 'ir' ? `<small>Com confirmação da aplicação${r.irType === 'rapida' && r.meal ? ' · ' + esc(IR_MEALS[r.meal] || '') : ''}</small>` : ''}${nx || r.quiet ? `<small>${esc(nx)}${r.quiet ? ' Não toca no silêncio noturno.' : ''}</small>` : ''}${why ? `<small class="lc-w">${esc(why)}</small>` : ''}</div>${btn}</div>`;
}
function lcItemHTML(it, now) {
  const canSw = it.sec !== 'pump' && it.rows.some(r => !r.locked) && it.state !== 'removed';
  const tbd = it.tbd.length ? `<small class="lc-w">Horário a confirmar em Meu tratamento: ${esc(it.tbd.join(' · '))}. Sem aviso até ser confirmado.</small>` : '';
  const stx = lcStateTxt(it), more = it.state !== 'ok' || it.tbd.length;
  return `<div class="lc-it${it.ring ? ' on' : ''}"><div class="lc-ih">${canSw ? `<label class="pl-rs"><input type="checkbox" class="swt" role="switch" data-lc-item="${esc(it.id)}" ${it.on ? 'checked' : ''} aria-label="Todos os avisos de ${esc(it.name)}"></label>` : ''}<div class="lc-in"><b>${esc(it.name)}</b>${it.dose ? `<small>${esc(it.dose)}</small>` : ''}<small>${it.ring ? 'Ativo' + (it.next ? ' · próximo aviso: ' + irFmtNext(it.next, now) : '') : it.rows.length ? (it.on ? 'Ligado, mas não toca' : 'Avisos desligados') : ''}</small></div></div>
    ${stx ? `<p class="ap-p lc-sn">${esc(stx)}</p>` : ''}${tbd}${it.rows.length ? `<div class="lc-rows">${it.rows.map(r => lcRowHTML(it, r, now)).join('')}</div>` : ''}${more && it.state !== 'removed' ? '<button type="button" class="btn sm" data-act="go" data-r="esquemas">Abrir Meu tratamento</button>' : ''}</div>`;
}
function lcGroupHTML(g, now) {
  const ins = ['basal', 'rapida', 'outra'].includes(g.k), chip = !g.items.length ? { t: 'Nenhum' } : !g.rows ? { t: 'Sem horários' } : { t: g.on + ' de ' + g.rows + ' ligados', cls: g.ring ? 'ok' : g.on ? 'warn' : '' };
  const okOne = ins ? g.items.filter(i => i.state === 'ok' && i.sec === 'insulin') : [];
  const body = g.items.length ? g.items.map(i => lcItemHTML(i, now)).join('') + (okOne.length ? `<button type="button" class="btn full" data-act="ir-new" data-item="${okOne.length === 1 ? esc(okOne[0].id) : ''}">+ Lembrete extra de insulina</button>` : '') : apEmpty(LC_EMPTY[g.k], apTreatBtn);
  const attn = g.items.some(i => i.rows.some(r => r.why === 'removed' || r.why === 'timegone'));
  return apSub('trat-' + g.k, g.t, g.d, chip, body, attn);
}
function apTreat() {
  const c = alCfg(), ir = S.ir, now = Date.now(), m = lcModelNow(), due = irDueNow();
  const lost = (ir.items || []).filter(r => r.flag === 'removed' || r.flag === 'timegone' || irStatusOf(r, S.plan) === 'removed');
  let h = '';
  if (due.length) h += `<h3 class="ap-h">Pendentes agora</h3><div class="stack" style="gap:8px">${due.map(d => `<div class="ir-m"><span><b>${esc(irName(d.r))}</b><small>${esc(irTipo(d.r))} · ${d.r.time}${d.snoozed ? ' (adiado)' : ''}</small></span><span class="row" style="gap:6px;flex-wrap:nowrap"><button type="button" class="btn sm pri" data-act="ir-confirm" data-id="${esc(d.r.id)}" data-day="${d.day}">Confirmar</button><button type="button" class="btn sm" data-act="ir-open" data-id="${esc(d.r.id)}" data-day="${d.day}">Adiar ou ignorar</button></span></div>`).join('')}</div>`;
  h += `<label class="al-l pl-sw ap-master" style="margin-top:0"><input type="checkbox" class="swt" role="switch" data-plm="plan" ${c.plan ? 'checked' : ''}><span><b>Lembretes do tratamento</b><small>Liga ou desliga de uma vez os avisos de medicamentos, medições, bomba e horários de insulina.</small></span></label>`;
  if (ir.items.length) h += `<label class="al-l pl-sw ap-master" style="margin-top:0"><input type="checkbox" class="swt" role="switch" data-ir-master ${ir.on ? 'checked' : ''}><span><b>Lembretes de insulina com confirmação</b><small>Chave geral dos lembretes de insulina que pedem “Confirmar que apliquei”. Desligada, nenhum deles toca.</small></span></label>`;
  if (!m.items) h += `<div class="banner warn" style="margin:0"><span><b>Nada cadastrado ainda.</b> Os lembretes são feitos a partir do que você cadastrou em Meu tratamento: insulinas, medicamentos, medições e bomba. Cadastre lá e volte aqui para escolher quando ser avisado.</span><button type="button" class="btn sm pri" data-act="go" data-r="esquemas">Abrir Meu tratamento</button></div>`;
  if (m.items) h += m.groups.filter(g => g.k !== 'bomba' || g.items.length).map(g => lcGroupHTML(g, now)).join('');  /* sem nada cadastrado, só o aviso acima: nada de grupos vazios repetindo o mesmo botão */
  if (lost.length) h += `<button type="button" class="btn full" data-act="ir-clean">Excluir os lembretes que perderam o vínculo (${lost.length})</button>`;
  return h + `<p class="ap-p" style="margin-top:12px">Os lembretes usam só os medicamentos, doses e horários que <b>você</b> cadastrou. Aqui você escolhe se quer ser avisado e em quais dias; <b>horário e dose só mudam em Meu tratamento</b>, e os avisos se ajustam sozinhos quando você muda lá. O app não cria nem muda horários de dose e não indica doses.</p>`;
}
/* ----- ações do bloco 2 ----- */
function lcEditor(itemId, t) {
  const it = lcItemOf(S.plan, itemId); if (!it || !lcTime(t)) return '';
  const on = !!it.alarm && !(it.off || []).includes(t), base = lcEffDays(it.days), eff = lcEffDays(lcRemDays(it, t, alCfg().rp));
  const chips = LC_WD.map((w, d) => `<label class="bl-chk"><input type="checkbox" class="lc-d" data-d="${d}" ${eff.includes(d) ? 'checked' : ''} ${base.includes(d) ? '' : 'disabled'}><span>${w}</span></label>`).join('');
  return `<h2>Configurar lembrete</h2><p class="hint" style="margin:0 0 12px"><b>${esc(it.name || 'Sem nome')}</b>${it.dose && lcSecOf(S.plan, it.id) !== 'checks' ? ' · ' + esc(it.dose) : ''}</p>
    <div class="stack"><div class="field"><span class="fl">Horário do tratamento</span><div class="lc-fix"><b class="num">${esc(t)}</b></div><small class="hint" style="display:block;margin-top:4px">Este horário vem de Meu tratamento e não muda aqui. Para mudar o horário ou a dose, edite o item em Meu tratamento.</small></div>
    <label class="al-l pl-sw"><input type="checkbox" class="swt" role="switch" id="lc-on" ${on ? 'checked' : ''}><span><b>Lembrete ligado</b><small>Só liga ou desliga o aviso deste horário.</small></span></label>
    <div class="field"><span class="fl">Dias do aviso</span><div class="row" style="gap:6px">${chips}</div><small class="hint" style="display:block;margin-top:4px">${base.length < 7 ? 'Os dias desabilitados estão fora do tratamento deste item.' : 'Desmarque os dias em que não quer ser avisado. O tratamento cadastrado não muda.'}</small></div>
    <p class="err" id="lc-err" role="alert"></p><button type="button" class="btn pri full" data-act="lc-save" data-item="${esc(it.id)}" data-t="${esc(t)}">Salvar</button><button type="button" class="btn full" data-act="close">Cancelar</button></div>`;
}
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act="lc-cfg"],[data-act="lc-save"]'); if (!el) return;
  if (el.dataset.act === 'lc-cfg') { const h = lcEditor(el.dataset.item, el.dataset.ref); if (h) openSheet(h); return; }
  try {
    const it = lcItemOf(S.plan, el.dataset.item), t = el.dataset.t; if (!it) { closeSheet(); return; }
    const on = $('#lc-on').checked, days = [...document.querySelectorAll('.lc-d')].filter(x => x.checked && !x.disabled).map(x => +x.dataset.d);
    const res = lcSetDays(alCfg().rp, it, t, days); if (!res.ok) { $('#lc-err').textContent = res.err; return; }
    const sp = JSON.stringify([it.alarm, it.off]), ch = lcSetRow(S.plan, S.ir, it.id, 'pl', t, on), planCh = sp !== JSON.stringify([it.alarm, it.off]);
    const pr = lcPruneRp(res.rp, S.plan), rpCh = JSON.stringify(pr.rp) !== JSON.stringify(alCfg().rp || {});
    if (planCh) await plSave(); if (ch) await irSave(); if (rpCh) { S.alerts = { ...(S.alerts || {}), rp: pr.rp }; await alSave(); }
    irSync(100); closeSheet(); render(); toast('Lembrete atualizado. O tratamento não foi alterado.'); if (on) apPermNudge();
  } catch (err) { console.error(err); toast('Algo deu errado: ' + (err && err.message || err)); }
});
/* interruptores: de um item (todos os horários dele) e de um horário */
document.addEventListener('change', async e => {
  const el = e.target.closest && e.target.closest('[data-lc-row],[data-lc-item]'); if (!el) return;
  try {
    const id = el.dataset.lcItem !== undefined ? el.dataset.lcItem : el.dataset.item, it = lcItemOf(S.plan, id); if (!it) return;
    const sp = JSON.stringify([it.alarm, it.off]);
    const ch = el.dataset.lcItem !== undefined ? lcSetItem(S.plan, S.ir, id, el.checked) : lcSetRow(S.plan, S.ir, id, el.dataset.lcRow === 'ir' ? 'ir' : 'pl', el.dataset.ref, el.checked);
    if (ch) { if (sp !== JSON.stringify([it.alarm, it.off])) await plSave(); await irSave(); irSync(100); }
    render(); if (el.checked) apPermNudge();
  } catch (err) { console.error(err); toast('Algo deu errado: ' + (err && err.message || err)); }
});
/* bomba: alarme e horário do aviso usam o mesmo tratamento de plan.js; aqui só redesenha as linhas */
document.addEventListener('change', e => { const el = e.target.closest && e.target.closest('[data-pp="alarm"],[data-pp="siteTime"]'); if (el && S.route === 'lembretes') setTimeout(() => { if (S.route === 'lembretes') render(); }, 250); });

/* ----- bloco 3: outros lembretes ----- */
function apDaily() {
  const sv = S.icsPref || {}, nat = IS_NATIVE;
  const rows = ICS_ITEMS.map(x => { const p = sv[x.k] || {}, on = p.on !== undefined ? p.on : x.k !== 'deitar'; return `<div class="ap-dl"><label class="ap-dl-l"><input type="checkbox" class="ics-on swt" role="switch" data-k="${x.k}" ${on ? 'checked' : ''}><span>${x.t}</span></label><input class="in ics-t" type="time" id="ics-${x.k}" value="${p.t || icsDefault(x.k)}" aria-label="Horário: ${esc(x.t)}"></div>`; }).join('');
  const adv = `<div class="field" style="margin-top:12px"><label class="fl" for="ics-adv">Avisar com antecedência</label><select class="in" id="ics-adv"><option value="0">Na hora</option><option value="5">5 minutos antes</option><option value="10">10 minutos antes</option><option value="15">15 minutos antes</option></select></div>`;
  const intro = nat ? 'Tocam todos os dias nos horários escolhidos, mesmo com o app fechado. Se Meu tratamento ou os lembretes de insulina já avisam no mesmo horário, o diário não repete.' : 'Os avisos dentro do app só aparecem com ele aberto. Para ser lembrado com o app fechado, gere um arquivo de calendário e abra no celular: ele cria eventos diários com alarme.';
  const btns = nat ? '<button type="button" class="btn pri full" style="margin-top:12px" data-act="rem-on">Ativar lembretes neste aparelho</button><button type="button" class="btn full" style="margin-top:8px" data-act="rem-off">Desligar todos os lembretes</button><p class="hint" style="margin:10px 0 0">Depois de ativados, mudar um horário ou um interruptor atualiza os avisos na hora.</p>'
    : '<button type="button" class="btn pri full" style="margin-top:12px" data-act="ics-make">Gerar arquivo de calendário</button><p class="hint" style="margin:10px 0 0">O horário da basal vem da sua média registrada, quando existe. Os horários são só avisos seus: o app não indica doses.</p><p class="hint" style="margin:10px 0 0"><b>Depois de importado, o evento é do calendário do aparelho.</b> O GLUXO não consegue mudar nem apagar esses eventos. Para mudar um horário ou parar, edite ou apague os eventos “GLUXO” no calendário. Gerar o arquivo de novo atualiza os mesmos eventos na maioria dos calendários; se aparecerem repetidos, apague os antigos. Os horários seguem o fuso do aparelho.</p>';
  return `<p class="ap-p">${intro}</p>${nat ? '<p id="ap-rem-st" class="ap-p"></p>' : ''}<div class="ap-dls">${rows}</div>${adv}${btns}`;
}
function apOthers() {
  const c = alCfg();
  return `<h3 class="ap-h">Cópia e conquistas</h3>`
    + apRow('backup', c.backup, 'Lembrar de fazer cópia de segurança', 'Mostra um aviso quando a última cópia está antiga.', `<select class="in al-sel" data-k="backupDays" aria-label="Intervalo da cópia">${apOpts([3, 7, 14, 30], c.backupDays, x => 'a cada ' + x + ' dias')}</select>`)
    + apRow('rewards', c.rewards, 'Comemorar conquistas', 'Mostra uma tela de comemoração quando você atinge um marco.')
    + `<h3 class="ap-h">Registros do dia</h3>`
    + apRow('bBasal', c.bBasal, 'Insulina basal: aviso de 24 horas', 'Avisa quando está perto de completar 24 horas desde a última dose de basal registrada.')
    + apRow('bMiss', c.bMiss, 'Medição esquecida', 'Avisa quando ainda não há glicemia registrada no horário em que você costuma medir.')
    + apRow('bLabel', c.bLabel, 'Medições sem classificação', 'Lembra de indicar se a medição foi em jejum, antes ou depois da refeição.')
    + `<h3 class="ap-h">Medir depois da insulina</h3>`
    + apRow('postFast', c.postFast, 'Medir 2 h depois da insulina do jejum', 'Avisa 2 horas depois de você registrar a insulina rápida do jejum. Se medir em até 10 minutos depois do aviso, ele some.')
    + apRow('postLunch', c.postLunch, 'Medir 2 h depois da insulina do almoço', 'Avisa 2 horas depois de você registrar a insulina rápida do almoço. Some sozinho após 10 minutos sem medição.')
    + apRow('postDinner', c.postDinner, 'Medir 2 h depois da insulina do jantar', 'Avisa 2 horas depois de você registrar a insulina rápida do jantar. Some sozinho após 10 minutos sem medição.')
    + (IS_NATIVE ? '' : '<p class="ap-p">No navegador estas escolhas ficam salvas, mas só o aplicativo Android avisa com o app fechado.</p>')
    + `<h3 class="ap-h">Horários fixos de todo dia</h3>` + apDaily();
}

/* ----- bloco 4: alertas personalizados ----- */
function apCaRow(r) {
  const n = Date.now(), nx = S._caList.filter(x => x.ruleId === r.id && x.at > n)[0], due = caDue().some(x => x.ruleId === r.id), done = r.freq === 'once' && S.ca.state.once[r.id];
  const st = !r.on ? 'Pausado' : done ? 'Já avisou (uma vez)' : due ? 'Aviso pendente agora' : nx ? 'Próximo aviso: ' + caFmtAt(nx.at) : 'Aguardando acontecer';
  return `<div class="ap-ca${r.on ? '' : ' off'}"><div class="ap-ca-h"><div class="ap-ca-t"><b>${esc(r.name)}</b><small>${esc(caTrigTxt(r))} · ${esc(caWhenTxt(r))}</small><small class="ap-msg">“${esc(r.msg || 'Alerta personalizado: confira sua orientação.')}”</small><small class="ap-st">${esc(st)} · ${esc(CA_FREQ[r.freq] || '')}</small></div><button type="button" class="tgl" role="switch" aria-checked="${r.on}" aria-label="${esc(r.name)}: ${r.on ? 'ativo, toque para pausar' : 'pausado, toque para ativar'}" data-act="ca-tgl" data-id="${esc(r.id)}"><i>${r.on ? '✓' : ''}</i></button></div><div class="ap-ca-b"><button type="button" class="btn sm" data-act="ca-edit" data-id="${esc(r.id)}">Editar</button><button type="button" class="btn sm danger" data-act="ca-del" data-id="${esc(r.id)}">Excluir</button></div></div>`;
}
function apCustom() {
  const rules = S.ca.rules, on = rules.filter(r => r.on).length;
  const how = `<div class="hint" style="line-height:1.5">• O aviso nasce de um registro de <b>hoje ou de ontem</b>. Se você apagar o registro ou tirar a marcação, ele é cancelado; se mudar o horário, ele é atualizado.<br>• Registros seguidos (até 1 hora) com a mesma condição contam como <b>um só acontecimento</b>.<br>• O silêncio noturno só adia alertas por <b>marcação</b>; alertas por <b>valor de glicemia</b> avisam a qualquer hora.<br>• O aviso aparece nos canais que você escolheu em “Como você quer receber os avisos?”. No aplicativo instalado (APK), com as notificações do celular ligadas, ele também toca com o app fechado, e tocar nele abre o registro que o gerou. Confirmar em um canal vale para todos. Os avisos já recebidos ficam no histórico de alertas.<br>• <b>O GLUXO não calcula nem sugere doses de insulina.</b> A mensagem é um lembrete seu, conforme a orientação do seu médico. Em emergência, ligue 192 (SAMU).</div>`;
  return `<p class="ap-p">Crie, edite, pause ou exclua avisos que ligam algo dos seus registros a uma mensagem escrita por você. ${rules.length ? `<b>${on}</b> de ${rules.length} ${rules.length === 1 ? 'alerta ativo' : 'alertas ativos'}.` : ''}</p>`
    + (rules.length ? `<div class="ap-cas">${rules.map(apCaRow).join('')}</div>` : '<p class="ap-p">Nenhum alerta ainda. Toque em “Novo alerta” ou escolha um modelo.</p>')
    + `<button type="button" class="btn pri full" style="margin-top:12px" data-act="ca-new">+ Novo alerta</button>`
    + `<h3 class="ap-h">Modelos rápidos</h3><p class="ap-p">Atalhos para começar: abrem o formulário já preenchido. Ajuste a mensagem do seu jeito e salve.</p><div class="chips">${caPresets().map((p, i) => `<button type="button" class="chip" data-act="ca-preset" data-i="${i}">${esc(p.name)}</button>`).join('')}</div>`
    + apSub('ca-how', 'Como funciona', 'Quando o aviso nasce, é atualizado ou cancelado', null, how);
}

/* ----- bloco 5: silenciar avisos durante a noite -----
   O silêncio atinge SÓ avisos não urgentes (lembretes diários, medir depois da insulina, alertas personalizados por marcação e, se a pessoa escolher, os lembretes do tratamento).
   Nunca atinge: faixa de hipoglicemia, glicemia muito alta, reavaliação depois de hipoglicemia (hypoSync não consulta o silêncio), alertas personalizados por valor de glicemia. */
function apQuiet() {
  const c = alCfg();
  return apRow('quiet', c.quiet, 'Silenciar avisos durante a noite', 'Nesse período, os avisos comuns não tocam no celular. Quando o silêncio termina, eles voltam ao normal.')
    + `<div class="ap-time${c.quiet ? '' : ' dim'}"><label>Início <input class="in al-tm ap-q" data-k="qFrom" type="time" value="${esc(c.qFrom)}" aria-label="Início do silêncio" ${c.quiet ? '' : 'disabled'}></label><label>Término <input class="in al-tm ap-q" data-k="qTo" type="time" value="${esc(c.qTo)}" aria-label="Fim do silêncio" ${c.quiet ? '' : 'disabled'}></label></div>`
    + `<label class="al-l pl-sw ap-row"><input type="checkbox" class="swt ap-q" role="switch" data-plm="plQuiet" ${c.plQuiet ? 'checked' : ''} ${c.quiet ? '' : 'disabled'}><span><b>Incluir os lembretes do tratamento</b><small>Ligado, os horários de insulina, remédios e medições também ficam em silêncio nesse período. Desligado (o padrão), eles tocam mesmo à noite.</small></span></label>`
    + `<div class="ap-who"><p class="ap-p"><b>Ficam em silêncio:</b> lembretes de horários fixos, “medir 2 h depois da insulina”, alertas personalizados por marcação e, se você ligar a opção acima, os lembretes do tratamento.</p><p class="ap-p"><b>Nunca ficam em silêncio:</b> hipoglicemia, glicemia muito alta, medir de novo depois de uma hipoglicemia e alertas personalizados por valor de glicemia. Esses avisos exigem atenção e avisam a qualquer hora.</p></div>`
    + (IS_NATIVE ? '' : '<p class="ap-p">No navegador estas escolhas ficam salvas, mas só o aplicativo Android avisa com o app fechado.</p>');
}

/* ----- bloco 6: alertas de segurança ----- */
function apSafety() {
  const c = alCfg();
  return `<div class="ap-safe" role="note"><b>Proteções que não dependem das suas escolhas de canal ou de silêncio.</b> Mesmo com todos os canais desligados e o silêncio noturno ligado, estes avisos continuam aparecendo na tela, e a reavaliação depois de uma hipoglicemia continua tocando no celular. Não existe uma chave que desligue todas as proteções de uma vez.</div><p class="ap-p">Para desligar qualquer um dos avisos abaixo, o app pede uma confirmação. Os limites de glicemia que disparam esses alertas não mudam aqui.</p>`
    + apRow('bHypo', c.bHypo, 'Faixa de hipoglicemia', 'Alerta vermelho quando a última medição está abaixo de 70 mg/dL.')
    + apRow('bHyper', c.bHyper, 'Faixa de glicemia muito alta', 'Alerta quando a última medição está muito elevada.')
    + apRow('hypo', c.hypo, 'Medir de novo depois de uma hipoglicemia', 'Depois de uma medição abaixo de 70 mg/dL, avisa para medir novamente. Segue o protocolo de hipoglicemia; não indica doses.', `<select class="in al-sel" data-k="hypoMin" aria-label="Minutos para medir de novo">${apOpts([10, 15, 20], c.hypoMin, x => x + ' min depois')}</select>`);
}

/* ----- a página ----- */
function viewLembretes() {
  const st = window.TB_IR_ST, permBad = IS_NATIVE && st && st.perm && st.perm !== 'granted';
  setTimeout(() => { try { irStatusRefresh(); } catch (e) { } }, 60);
  setTimeout(() => { try { apRemStatus(); } catch (e) { } }, 90);
  const s = apState(), sec = (id, t, d, body, force) => apSec(id, t, d, apChipOf(id), body, force);
  return banners()
    + `<p class="ap-intro">Tudo o que avisa você fica aqui. As mudanças são salvas na hora.</p>`
    + `<div class="card ap-top" id="lb-ov">${lbOverviewHTML()}</div>`
    + sec('rec', 'Como você quer receber os avisos?', 'Notificações do celular, bolha e avisos nas telas', apReceive(), permBad)
    + (window.gxPanel && window.gxPanel() ? sec('persist', 'Alarme persistente', 'Repete a notificação até você concluir ou desativar', window.gxPanel(), false) : '')
    + sec('trat', 'Lembretes do tratamento', 'Insulina, medicamentos, medições e bomba', apTreat(), false)
    + sec('outros', 'Outros lembretes', 'Cópia de segurança, registros do dia e horários fixos', apOthers(), false)
    + sec('pers', 'Alertas personalizados', 'Avisos criados por você, com a sua mensagem', apCustom(), false)
    + sec('sil', 'Silenciar avisos durante a noite', 'Início, término e quais avisos respeitam', apQuiet(), false)
    + sec('seg', 'Alertas de segurança', 'Sempre ativos, independentes dos canais e do silêncio', apSafety(), s.safe < 3);
}

/* ----- ações ----- */
function apGoSec(id) {
  const top = id.split('-')[0]; S.lbOpen[top] = true; if (top !== id) S.lbOpen[id] = true;
  if (S.route !== 'lembretes') go('lembretes'); else render();
  setTimeout(() => { const el = document.getElementById('ap-' + id); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 120);
}
window.apGoSec = apGoSec;
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act="ap-open"]'); if (!el) return;
  apGoSec(el.dataset.s || 'trat');
});
async function apRemStatus() {
  const el = document.getElementById('ap-rem-st'); if (!el || !IS_NATIVE) return;
  try { const m = (await Store.all('meta')).find(x => x.id === 'rem-active'), on = !!(m && m.value); el.dataset.on = on ? '1' : ''; el.innerHTML = on ? '<span class="ap-chip ok">Ligados neste aparelho</span>' : '<span class="ap-chip">Desligados neste aparelho</span>'; } catch (e) { }
}
document.addEventListener('click', e => { if (e.target.closest('[data-act="rem-on"],[data-act="rem-off"]') && !e.target.closest('[data-k]')) setTimeout(apRemStatus, 900); }, true);
/* lembretes diários já ativados: mudar horário, interruptor ou antecedência refaz os avisos sozinho */
let apRemT = null;
document.addEventListener('change', e => {
  if (!IS_NATIVE || !e.target.closest || !e.target.closest('.ics-on, .ics-t, #ics-adv')) return;
  const st = document.getElementById('ap-rem-st'); if (!st || st.dataset.on !== '1') return;
  clearTimeout(apRemT); apRemT = setTimeout(() => { const b = document.querySelector('[data-act="rem-on"]'); if (b) b.click(); }, 700);
});
/* alertas de segurança: desligar pede confirmação (capturado antes do salvamento) */
document.addEventListener('change', e => {
  const el = e.target.closest && e.target.closest('.al-on'); if (!el) return;
  if (el.dataset.apOk) { delete el.dataset.apOk; return; }
  const k = el.dataset.k; if (!AP_SAFE[k] || el.checked) return;
  e.stopImmediatePropagation(); el.checked = true;
  const run = () => { el.dataset.apOk = '1'; el.checked = false; el.dispatchEvent(new Event('change', { bubbles: true })); setTimeout(() => { try { apChips(); } catch (x) { } }, 50); };
  const msg = 'Este é um aviso de segurança. Desligando, o GLUXO deixa de mostrar ' + AP_SAFE[k] + '. Só desligue se a sua equipe de saúde concordar.';
  if (typeof gxoAsk === 'function') gxoAsk('Desligar este alerta de segurança?', msg, run); else if (window.confirm(msg)) run();
}, true);
/* depois de salvar: atualiza os resumos e habilita/desabilita os campos do silêncio */
document.addEventListener('change', e => {
  const el = e.target.closest && e.target.closest('.al-on, .al-sel, .al-tm, [data-plm], [data-ir-master], [data-lc-row], [data-lc-item], [data-pp="alarm"]'); if (!el || S.route !== 'lembretes') return;
  setTimeout(() => {
    try { apChips(); } catch (x) { }
    if (el.dataset && el.dataset.k === 'quiet') { const on = !!alCfg().quiet; document.querySelectorAll('.ap-q').forEach(x => { x.disabled = !on; }); const t = document.querySelector('.ap-time'); if (t) t.classList.toggle('dim', !on); }
    if (el.checked) apPermNudge();
  }, 30);
});
/* canais: a bolha é um interruptor próprio (não troca mais com as faixas); celular e telas usam o salvamento comum das preferências */
document.addEventListener('change', async e => {
  const b = e.target.closest && e.target.closest('[data-ch-bubble]'); if (!b) return;
  alChFreeze(); acSetMode(b.checked ? 'bubble' : 'classic'); const saved = await alSave(); setTimeout(() => { try { apChips(); } catch (x) { } }, 30);
  if (saved) toast(b.checked ? 'Bolha ligada.' : 'Bolha desligada.');
});
document.addEventListener('change', e => {
  const el = e.target.closest && e.target.closest('[data-k="chPhone"],[data-k="chInapp"]'); if (!el || S.route !== 'lembretes') return;
  setTimeout(() => { try { alChFreeze(); acRefresh(); apChips(); render(); if (el.dataset.k === 'chPhone' && el.checked) apPhoneOnFlow(); } catch (x) { } }, 150);
});
document.addEventListener('click', e => { const el = e.target.closest('[data-act="ca-tgl"],[data-act="ca-new"]'); if (el && S.route === 'lembretes') setTimeout(() => { try { apChips(); } catch (x) { } }, 120); });
/* nova tentativa de gravar as preferências de alertas (falha anterior) */
document.addEventListener('click', async e => { const b = e.target.closest && e.target.closest('[data-act="al-retry"]'); if (!b) return; const ok = await alRetryAll(); if (ok) toast('Tudo salvo.'); try { render(); } catch (x) { } });
/* Ao LIGAR "Notificações no celular": se o Android ainda não deu permissão, pede na hora (antes só avisava); depois refaz os agendamentos. */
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
    if (alPhoneOn() && n && st && st.perm && st.perm !== 'granted' && st.perm !== 'unknown') { S.lbOpen.rec = true; toast('Falta permitir as notificações do Android para este aviso tocar com o app fechado. Veja “Como você quer receber os avisos?”.'); }
  } catch (e) { }
}
