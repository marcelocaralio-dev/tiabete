/* ================= Alertas personalizados =================
   Condição (marcação do registro ou glicemia acima/abaixo de um valor) + momento + mensagem + frequência.
   O GLUXO NÃO calcula nem sugere doses: o texto é um lembrete escrito pelo próprio usuário, conforme o plano dele.
   A lista de avisos é sempre recalculada dos registros de hoje e de ontem; apagar ou editar o registro cancela ou atualiza o aviso.
   Criação em 4 passos (o que gera, quando, mensagem, frequência). Um mesmo acontecimento nunca gera dois avisos da mesma regra. */
S.ca = { rules: [], state: { once: {}, seen: {}, dis: {}, rec: {} }, seeded: false };
S._caList = [];
const caQuiet = () => { const c = alCfg(); return { on: !!c.quiet, from: c.qFrom, to: c.qTo }; };
async function caSave() { try { await Store.put('meta', { id: 'custom-alerts', value: S.ca }); } catch (e) { } }
function caLoad(v) {
  const st = (v && v.state) || {};
  /* o aviso de exemplo antigo (“Dia de perna”, criado pelo app) citava ajuste de insulina: se o texto original não foi editado, vira o lembrete neutro */
  const rules = ((v && v.rules) || []).slice(0, 30).map(x => { const c = caClean(x); if (c.id === 'ca-perna' && c.msg === CA_SEED_OLD) c.msg = caPresets()[0].msg; return c; });
  S.ca = { rules, seeded: !!(v && v.seeded), state: { once: st.once || {}, seen: st.seen || {}, dis: st.dis || {}, rec: st.rec || {} } };
}
/* Não cria mais alerta pronto: o aviso só existe se o usuário o criar (os modelos rápidos abrem o fluxo já preenchido). */
function caSeed() { if (S.ca.seeded) return false; S.ca.seeded = true; return true; }
function caPrune() { const lim = Date.now() - 3 * 864e5; for (const k of ['seen', 'dis']) for (const x of Object.keys(S.ca.state[k])) if (S.ca.state[k][x] < lim) delete S.ca.state[k][x]; for (const x of Object.keys(S.ca.state.rec)) if ((+x.split('|')[1] || 0) * 60000 < lim) delete S.ca.state.rec[x]; }
function caSync() {
  try { S._caList = caCompute(S.ca.rules, S.records, Date.now(), { state: S.ca.state, quiet: caQuiet() }); } catch (e) { S._caList = []; }
  try { if (typeof window.caNativeSync === 'function') window.caNativeSync(S._caList); } catch (e) { }
}
const caDue = () => { const n = Date.now(); return S._caList.filter(x => x.at <= n && n - x.at < 3 * 3600e3 && !S.ca.state.dis[x.key]); };
async function caTick() {
  const n = Date.now(); let dirty = false, day = isoDate(new Date(n));
  if (S._caDay !== day) { S._caDay = day; caSync(); } /* virada do dia: “hoje” e “ontem” mudam, recalcula */
  for (const x of S._caList) if (x.at <= n && S.ca.state.seen[x.key] && !S.ca.state.rec[x.key] && x.recIds) { S.ca.state.rec[x.key] = x.recIds.slice(0, 8); dirty = true; } /* avisos antigos ganham o vínculo com o registro */
  for (const x of S._caList) if (x.at <= n && !S.ca.state.seen[x.key]) { S.ca.state.seen[x.key] = n; if (x.recIds) S.ca.state.rec[x.key] = x.recIds.slice(0, 8); dirty = true; const r = S.ca.rules.find(y => y.id === x.ruleId); if (r && r.freq === 'once') S.ca.state.once[r.id] = n; }
  if (dirty) { caPrune(); await caSave(); caSync(); }
  const k = caDue().map(x => x.key).join(',');
  if (k !== (S._cak || '')) { S._cak = k; if ((S.route === 'painel' || S.route === 'alertasp') && !document.getElementById('sheet-bg') && !/INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) render(); }
}
setInterval(caTick, 30000);
(function () { const _l = loadAll; loadAll = async function () { const r = await _l.apply(this, arguments); caSync(); caTick(); return r; }; })();
function caBanner() {
  if (S.route !== 'painel' && !S._acCollect) return '';
  return caDue().slice(0, 2).map(x => `<div class="banner" data-occ="${esc('ca:' + x.key)}" data-rec="${esc(x.recId || '')}"><span><b>${esc(x.name)}.</b> ${esc(x.body)}</span><span class="row" style="gap:6px;flex-wrap:nowrap"><button class="btn sm" data-act="ca-see" data-rec="${esc(x.recId || '')}">Ver</button><button class="btn sm pri" data-act="ca-ok" data-key="${esc(x.key)}">Entendi</button></span></div>`).join('');
}
/* Estado de uma ocorrência de alerta personalizado (id "ca:regra|minuto") para a bolha */
function caOccStatus(occ, now) {
  const key = String(occ).replace(/^ca:/, ''), [rid, mn] = key.split('|'), r = S.ca.rules.find(x => x.id === rid);
  if (!r) return { st: 'cancelado', why: 'excluido' }; if (!r.on) return { st: 'desativado', why: 'config' };
  if (S.ca.state.dis[key]) return { st: 'concluido', why: 'confirmado' };
  const at = (+mn || 0) * 60000; if (now - at >= 3 * 3600e3) return { st: 'expirado', why: 'janela' };
  if (!S._caList.some(x => x.key === key)) return { st: 'cancelado', why: 'condicao' }; /* o registro que disparava o aviso foi apagado ou editado */
  return now < at ? { st: 'programado', why: '' } : { st: 'pendente', why: '' };
}
/* ----- texto das regras ----- */
const CA_FREQ = { each: 'A cada vez que acontecer', daily: 'No máximo uma vez por dia', once: 'Uma única vez' };
const caTrigTxt = r => r.trig.k === 'mark' ? `Quando eu marcar “${MARKS[r.trig.mark] || MARKS_OLD[r.trig.mark] || r.trig.mark}” no registro` : r.trig.k === 'low' ? `Quando a glicemia ficar abaixo de ${r.trig.v} mg/dL` : `Quando a glicemia ficar acima de ${r.trig.v} mg/dL`;
const caWhenTxt = r => { const w = r.when; return w.t === 'after' ? `${w.min} min depois do registro` : w.t === 'time' ? `às ${w.time}` : (w.meal === 'next' ? 'Na próxima refeição' : 'No ' + (MEALS[w.meal] || w.meal).toLowerCase()) + (w.lead ? ` (${w.lead} min antes)` : ''); };
const caFmtAt = at => { const d = new Date(at), td = isoDate(new Date()), dd = isoDate(d); return (dd === td ? 'hoje' : dd === isoDate(new Date(Date.now() + 864e5)) ? 'amanhã' : fmtDate(dd).slice(0, 5)) + ' às ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
function caRuleCard(r) {
  const nx = S._caList.filter(x => x.ruleId === r.id && x.at > Date.now())[0], due = caDue().some(x => x.ruleId === r.id), done = r.freq === 'once' && S.ca.state.once[r.id];
  const status = !r.on ? '<span class="atag">Desligado</span>' : done ? '<span class="atag">Já avisou (uma vez)</span>' : '<span class="atag on">Ativo</span>';
  return `<div class="card ca-card${r.on ? '' : ' off'}" data-tone="${r.on ? 'warn' : 'neu'}"><div class="sw-row" style="padding-top:0"><div style="min-width:0"><b>${esc(r.name)}</b><div style="margin-top:4px">${status}</div></div><button class="tgl" role="switch" aria-checked="${r.on}" aria-label="${esc(r.name)}: ${r.on ? 'ligado' : 'desligado'}" data-act="ca-tgl" data-id="${esc(r.id)}"><i>${r.on ? '✓' : ''}</i></button></div>
  <div class="kv ca-kv"><div><span>Condição</span><b>${esc(caTrigTxt(r))}</b></div><div><span>Quando avisar</span><b>${esc(caWhenTxt(r))}</b></div><div><span>Frequência</span><b>${CA_FREQ[r.freq]}</b></div><div><span>Mensagem</span><b>${esc(r.msg || 'Alerta personalizado: confira sua orientação.')}</b></div></div>
  <p class="hint" style="margin:8px 0 0">${r.on ? (due ? 'Há um aviso pendente agora.' : nx ? 'Próximo aviso: <b>' + caFmtAt(nx.at) + '</b>.' : 'Nenhum aviso agendado agora. Ele aparece quando a condição acontecer em um registro seu.') : 'Desligado: não avisa.'}</p>
  <div class="row" style="gap:8px;margin-top:10px"><button class="btn grow" data-act="ca-edit" data-id="${esc(r.id)}">Editar</button><button class="btn danger" data-act="ca-del" data-id="${esc(r.id)}">Excluir</button></div></div>`;
}
function viewAlertasP() {
  const rules = S.ca.rules, on = rules.filter(r => r.on).length;
  let h = banners() + `<h2 class="sec">Seus alertas</h2>`;
  h += `<div class="card"><p class="hint" style="margin:0"><b>${on}</b> ${on === 1 ? 'alerta ativo' : 'alertas ativos'} de ${rules.length}. Cada alerta liga algo dos seus registros a um aviso com o texto que você escrever.</p><button class="btn pri full" style="margin-top:10px" data-act="ca-new">+ Novo alerta</button></div>`;
  h += rules.length ? rules.map(caRuleCard).join('') : '<div class="card"><div class="empty">Nenhum alerta ainda. Toque em “Novo alerta” ou escolha um modelo.</div></div>';
  h += `<h2 class="sec">Modelos rápidos</h2><div class="card"><p class="hint" style="margin:0 0 10px">Atalhos para começar: abrem o alerta já preenchido. Confira os passos e ajuste a mensagem do seu jeito.</p><div class="chips">${caPresets().map((p, i) => `<button class="chip" data-act="ca-preset" data-i="${i}">${esc(p.name)}</button>`).join('')}</div></div>`;
  h += `<details class="pl-it" data-lb="ca-how" ${(S.lbOpen || {})['ca-how'] ? 'open' : ''} style="margin:10px 0"><summary><span class="pl-s"><b>Como funciona</b><small>Quando o aviso nasce, é atualizado ou cancelado</small></span></summary><div class="hint" style="margin-top:10px;line-height:1.5">• O aviso nasce de um registro de <b>hoje ou de ontem</b>. Se você apagar o registro ou tirar a marcação, ele é cancelado; se mudar o horário, ele é atualizado.<br>• Registros seguidos (até 1 hora) com a mesma condição contam como <b>um só acontecimento</b>.<br>• O silêncio noturno de “Alertas e lembretes” também vale aqui.<br>• Com o app aberto, o aviso aparece como faixa no Início ou na bolha. No aplicativo instalado (APK) ele também toca com o app fechado, e tocar nele abre o registro que o gerou. Os avisos já recebidos ficam no Histórico de alertas.<br>• <b>O GLUXO não calcula nem sugere doses de insulina.</b> A mensagem é um lembrete seu, conforme a orientação do seu médico. Em emergência, ligue 192 (SAMU).</div></details>`;
  return h;
}
/* ----- criação em 4 passos: o que gera o aviso, quando, mensagem e frequência (só aparecem os campos que a escolha pede) ----- */
const CA_STEPS = ['O que gera o aviso', 'Quando avisar', 'Mensagem', 'Frequência'], CA_Q = ['O que deve gerar o aviso?', 'Quando o aviso deve aparecer?', 'Qual mensagem você quer receber?', 'Com que frequência pode acontecer?'];
const CA_LEADS = [[0, 'Na hora da refeição'], [15, '15 min antes'], [30, '30 min antes'], [60, '1 h antes']], CA_AFTER = [15, 30, 45, 60, 90, 120, 180, 240];
function caDraft(r, blankName) {
  return { id: r.id, on: r.on, name: blankName ? '' : r.name, tk: r.trig.k, mark: r.trig.mark || 'perna', v: r.trig.v != null ? String(r.trig.v) : '', wt: r.when.t, meal: r.when.meal || 'next', lead: String(r.when.lead || 0), time: r.when.time || '12:00', min: String(r.when.min || 30), freq: r.freq, msg: r.msg };
}
const caAutoName = d => (d.tk === 'mark' ? (MARKS[d.mark] || MARKS_OLD[d.mark] || d.mark) : d.tk === 'low' ? 'Glicemia abaixo de ' + (d.v || '…') : 'Glicemia acima de ' + (d.v || '…')).slice(0, 60);
function caFromDraft(d) {
  return caClean({ id: d.id, name: String(d.name || '').trim() || caAutoName(d), on: d.on, trig: d.tk === 'mark' ? { k: 'mark', mark: d.mark } : { k: d.tk, v: d.v }, when: d.wt === 'meal' ? { t: 'meal', meal: d.meal, lead: +d.lead } : d.wt === 'time' ? { t: 'time', time: d.time } : { t: 'after', min: d.min }, freq: d.freq, msg: d.msg });
}
function caCheck(n, d) {
  if (n === 1 && d.tk !== 'mark') { const v = Number(String(d.v).trim()); if (!String(d.v).trim() || !isFinite(v) || v < 20 || v > 600) return 'Informe um valor de glicemia entre 20 e 600 mg/dL.'; }
  if (n === 2 && d.wt === 'time' && !/^\d\d:\d\d$/.test(d.time)) return 'Escolha o horário do aviso.';
  if (n === 2 && d.wt === 'after') { const m = +d.min; if (!(m >= 5 && m <= 720)) return 'Escolha quantos minutos depois (de 5 a 720).'; }
  return '';
}
const caOpt = (f, v, cur, t, sub) => `<button type="button" class="ca-opt" role="radio" aria-checked="${cur === v}" data-act="ca-pick" data-f="${f}" data-v="${v}"><b>${t}</b>${sub ? `<span>${sub}</span>` : ''}</button>`;
function caStepBody(n, d) {
  const opts = (o, cur) => o.map(([k, l]) => `<option value="${esc(k)}" ${String(cur) === String(k) ? 'selected' : ''}>${esc(l)}</option>`).join('');
  if (n === 1) {
    const marks = Object.entries(MARKS).filter(([k]) => k !== 'hipo' || d.mark === 'hipo'); /* “Reavaliação de hipoglicemia” é do protocolo de hipoglicemia: só aparece se uma regra antiga já a usa */
    if (!MARKS[d.mark]) marks.push([d.mark, MARKS_OLD[d.mark] || d.mark]);
    return `<div class="ca-grp" role="radiogroup" aria-labelledby="ca-st">${caOpt('tk', 'mark', d.tk, 'Uma marcação no registro', 'Ex.: Dia de perna, Atividade física')}${caOpt('tk', 'low', d.tk, 'Glicemia abaixo de um valor', 'Uma medição registrada abaixo do valor que você escolher')}${caOpt('tk', 'high', d.tk, 'Glicemia acima de um valor', 'Uma medição registrada acima do valor que você escolher')}</div>`
      + (d.tk === 'mark' ? `<div class="field"><label class="fl" for="ca-mark">Qual marcação?</label><select class="in" id="ca-mark" data-f="mark">${opts(marks, d.mark)}</select></div>`
        : `<div class="field"><label class="fl" for="ca-v">${d.tk === 'low' ? 'Abaixo de' : 'Acima de'} (mg/dL)</label><input class="in" id="ca-v" data-f="v" inputmode="numeric" maxlength="3" value="${esc(d.v)}" placeholder="Digite o valor"><p class="hint" style="margin:6px 0 0">Valor escolhido por você, de 20 a 600 mg/dL.</p></div>`);
  }
  if (n === 2) {
    const mt = caMealTimes(S.records, Date.now());
    let f = '';
    if (d.wt === 'meal') f = `<div class="field"><label class="fl" for="ca-meal">Qual refeição?</label><select class="in" id="ca-meal" data-f="meal">${opts([['next', 'A próxima refeição depois do registro'], ...Object.entries(MEALS).map(([k, l]) => [k, l + ' (no dia do registro)'])], d.meal)}</select></div><div class="field"><label class="fl" for="ca-lead">Antecedência</label><select class="in" id="ca-lead" data-f="lead">${opts(CA_LEADS, d.lead)}</select></div><p class="hint" style="margin:0">Seus horários habituais: ${Object.entries(mt).sort((a, b) => a[1] < b[1] ? -1 : 1).map(([k, hm]) => `${esc(MEALS[k])} ${hm}`).join(' · ')}. Vêm da mediana dos seus registros; sem histórico, o padrão é 07:00, 12:00, 16:00 e 19:00.</p>`;
    else if (d.wt === 'time') { const q = caQuiet(), inQ = /^\d\d:\d\d$/.test(d.time) && caInQuiet(mkTs(isoDate(new Date()), d.time), q); f = `<div class="field"><label class="fl" for="ca-time">Horário</label><input class="in" type="time" id="ca-time" data-f="time" value="${esc(d.time)}"></div><p class="hint" style="margin:0">Vale para o dia do registro: se esse horário já tiver passado quando você registrar, não há aviso.${inQ ? ` Esse horário cai no silêncio noturno (${esc(q.from)}–${esc(q.to)}): o aviso aparece quando ele terminar.` : ''}</p>`; }
    else { const l = CA_AFTER.includes(+d.min) ? CA_AFTER : [...CA_AFTER, +d.min].sort((a, b) => a - b); f = `<div class="field"><label class="fl" for="ca-min">Quanto tempo depois do registro?</label><select class="in" id="ca-min" data-f="min">${opts(l.map(m => [m, m >= 60 && m % 60 === 0 ? (m / 60) + ' h' : m + ' min']), d.min)}</select></div>`; }
    return `<div class="ca-grp" role="radiogroup" aria-labelledby="ca-st">${caOpt('wt', 'meal', d.wt, 'Em uma refeição', 'A próxima ou uma refeição escolhida')}${caOpt('wt', 'time', d.wt, 'Em um horário', 'Uma hora fixa do dia')}${caOpt('wt', 'after', d.wt, 'Um tempo depois do registro', 'Alguns minutos depois de registrar')}</div>` + f;
  }
  if (n === 3) return `<div class="field"><label class="fl" for="ca-msg">Mensagem do aviso</label><textarea class="in" id="ca-msg" data-f="msg" rows="4" maxlength="${CA_MAXMSG}" placeholder="Escreva o lembrete que quer receber">${esc(d.msg)}</textarea><p class="hint" style="margin:6px 0 0">Escreva apenas um lembrete seu. O GLUXO não define doses nem percentuais. Em branco, o aviso mostra: “Alerta personalizado: confira sua orientação.”</p></div><div class="field"><label class="fl" for="ca-name">Nome do alerta (opcional)</label><input class="in" id="ca-name" data-f="name" maxlength="60" value="${esc(d.name)}" placeholder="${esc(caAutoName(d))}"></div>`;
  const fr = [['daily', 'No máximo uma vez por dia', 'Um aviso por dia, mesmo com vários registros.'], ['each', 'A cada vez que acontecer', 'Registros seguidos em até 1 hora contam como um só acontecimento.'], ['once', 'Uma única vez', 'Depois do primeiro aviso o alerta fica concluído; ligue-o de novo para reativar.']].filter(x => !(x[0] === 'each' && d.wt === 'time'));
  const r = caFromDraft(d);
  return `<div class="ca-grp" role="radiogroup" aria-labelledby="ca-st">${fr.map(x => caOpt('freq', x[0], d.freq, x[1], x[2])).join('')}</div><div class="ca-sum"><span class="fl">Resumo</span><div class="kv ca-kv"><div><span>Condição</span><b>${esc(caTrigTxt(r))}</b></div><div><span>Quando avisar</span><b>${esc(caWhenTxt(r))}</b></div><div><span>Mensagem</span><b>${esc(r.msg || 'Alerta personalizado: confira sua orientação.')}</b></div></div></div>`;
}
function caWzHtml() {
  const W = S._caW, d = W.d, n = W.step;
  if (n === 4 && d.wt === 'time' && d.freq === 'each') d.freq = 'daily';
  const dots = CA_STEPS.map((t, i) => `<button type="button" class="ca-dot${i + 1 === n ? ' on' : ''}" data-act="ca-step" data-n="${i + 1}" ${i + 1 > W.max ? 'disabled' : ''} ${i + 1 === n ? 'aria-current="step"' : ''} aria-label="Passo ${i + 1}: ${t}"></button>`).join('');
  const nav = n === 1 ? '<button type="button" class="btn grow" data-act="ca-cancel">Cancelar</button>' : '<button type="button" class="btn grow" data-act="ca-back">Voltar</button>';
  return `<h3 style="margin:0">${W.isNew ? 'Novo alerta' : 'Editar alerta'}</h3><p class="ca-of">Passo ${n} de 4 · ${CA_STEPS[n - 1]}</p><div class="ca-dots">${dots}</div><h4 id="ca-st" tabindex="-1" class="ca-q">${CA_Q[n - 1]}</h4>${caStepBody(n, d)}<p class="err" id="ca-err" role="alert"></p><div class="row" style="gap:8px;margin-top:10px">${nav}${n === 4 ? '<button type="button" class="btn pri grow" data-act="ca-save">Salvar</button>' : '<button type="button" class="btn pri grow" data-act="ca-next">Continuar</button>'}</div>`;
}
function caWz(toTop) {
  const box = document.getElementById('ca-wz'); if (!box || !S._caW) return; box.innerHTML = caWzHtml();
  if (toTop) { const sh = document.querySelector('#sheet-bg .sheet'); if (sh) sh.scrollTop = 0; const h = document.getElementById('ca-st'); if (h) h.focus({ preventScroll: true }); }
}
function caOpen(r, isNew, blankName, step) { S._caW = { d: caDraft(r, blankName), isNew, step: step || 1, max: isNew && !step ? 1 : 4 }; openSheet('<div id="ca-wz"></div>'); caWz(); }
const caErr = m => { const e = document.getElementById('ca-err'); if (e) e.textContent = m; };
function caForget(id) { const p = id + '|', s = S.ca.state; for (const k of ['seen', 'dis', 'rec']) for (const x of Object.keys(s[k] || {})) if (x.startsWith(p)) delete s[k][x]; delete s.once[id]; }
document.addEventListener('input', e => { const el = e.target.closest && e.target.closest('#ca-wz [data-f]'); if (el && S._caW) S._caW.d[el.dataset.f] = el.value; });
document.addEventListener('change', e => { const el = e.target.closest && e.target.closest('#ca-wz [data-f]'); if (el && S._caW) S._caW.d[el.dataset.f] = el.value; });
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act^="ca-"]'); if (!el) return; const act = el.dataset.act, id = el.dataset.id, find = () => S.ca.rules.find(x => x.id === id), W = S._caW;
  const done = async msg => { await caSave(); caSync(); S._caW = null; closeSheet(); render(); if (msg) toast(msg); };
  if (act === 'ca-new') { if (S.ca.rules.length >= 30) { toast('Limite de 30 alertas.'); return; } caOpen(caClean({ name: '', trig: { k: 'mark', mark: 'perna' }, when: { t: 'meal', meal: 'next' }, freq: 'daily' }), true, true); }
  else if (act === 'ca-preset') { if (S.ca.rules.length >= 30) { toast('Limite de 30 alertas.'); return; } caOpen(caClean(caPresets()[+el.dataset.i]), true, false, 3); }
  else if (act === 'ca-edit') { const r = find(); if (r) caOpen(r, false); }
  else if (act === 'ca-cancel') { S._caW = null; closeSheet(); }
  else if (act === 'ca-pick' && W) { W.d[el.dataset.f] = el.dataset.v; if (W.d.wt === 'time' && W.d.freq === 'each') W.d.freq = 'daily'; caWz(); }
  else if (act === 'ca-next' && W) { const m = caCheck(W.step, W.d); if (m) { caErr(m); return; } W.step = Math.min(4, W.step + 1); W.max = Math.max(W.max, W.step); caWz(true); }
  else if (act === 'ca-back' && W) { W.step = Math.max(1, W.step - 1); caWz(true); }
  else if (act === 'ca-step' && W) { const n = +el.dataset.n; if (n >= 1 && n <= W.max) { W.step = n; caWz(true); } }
  else if (act === 'ca-save' && W) {
    for (const n of [1, 2]) { const m = caCheck(n, W.d); if (m) { W.step = n; caWz(true); caErr(m); return; } }
    const r = caFromDraft(W.d); if (S.ca.rules.length >= 30 && !S.ca.rules.some(x => x.id === r.id)) { toast('Limite de 30 alertas.'); return; }
    const i = S.ca.rules.findIndex(x => x.id === r.id), old = i >= 0 ? S.ca.rules[i] : null;
    if (old && JSON.stringify([old.trig, old.when, old.freq]) !== JSON.stringify([r.trig, r.when, r.freq])) caForget(r.id); /* regra mudou: o que já avisou antes não vale para a nova */
    if (i >= 0) S.ca.rules[i] = r; else S.ca.rules.push(r);
    if (r.freq === 'once') delete S.ca.state.once[r.id]; await done('Alerta salvo.');
  }
  else if (act === 'ca-tgl') { const r = find(); if (r) { r.on = !r.on; if (r.on) delete S.ca.state.once[r.id]; await done(r.on ? 'Alerta ligado.' : 'Alerta desligado.'); } }
  else if (act === 'ca-del') { const r = find(); if (!r) return; if (el.dataset.armed !== '1') { el.dataset.armed = '1'; el.textContent = 'Toque de novo para excluir'; setTimeout(() => { if (el.isConnected) { el.dataset.armed = ''; el.textContent = 'Excluir'; } }, 4000); return; } caForget(id); S.ca.rules = S.ca.rules.filter(x => x.id !== id); await done('Alerta excluído.'); }
  else if (act === 'ca-see') { const rid = el.dataset.rec; acNavigate(rid ? { v: 2, a: 'record', r: 'historico', p: { id: rid } } : { v: 2, r: 'historico', p: {} }); }
  else if (act === 'ca-ok') { S.ca.state.dis[el.dataset.key] = Date.now(); await caSave(); caSync(); render(); }
});
