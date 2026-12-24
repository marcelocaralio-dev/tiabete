/* ================= Alertas personalizados =================
   Condição (marcação do registro ou glicemia acima/abaixo de um valor) + momento + mensagem + frequência.
   O GLUXO NÃO calcula nem sugere doses: o texto é um lembrete escrito pelo próprio usuário, conforme o plano dele.
   A lista de avisos é sempre recalculada dos registros de hoje e de ontem; apagar ou editar o registro cancela ou atualiza o aviso.
   Criação e edição em um único formulário compacto (o que gera, quando, mensagem; frequência e nome em “Mais opções”). Um mesmo acontecimento nunca gera dois avisos da mesma regra. */
S.ca = { rules: [], state: { once: {}, seen: {}, dis: {}, rec: {} }, seeded: false };
S._caList = [];
const caQuiet = () => { const c = alCfg(); return { on: !!c.quiet, from: c.qFrom, to: c.qTo }; };
function caSave() { return msSave('custom-alerts', 'os alertas personalizados', () => S.ca); }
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
  /* avisos cuja condição escolhida já foi cumprida saem da lista: bolha, central e Android */
  try {
    S._caDone = ocCaDone(S._caList, S.ca.rules, S.records.filter(r => !isEx(r)), ocAppLogs(), Date.now());
    S.caDoneIds = S._caList.filter(x => S._caDone[x.key]).map(x => x.id); S._caList = S._caList.filter(x => !S._caDone[x.key]);
  } catch (e) { S._caDone = {}; S.caDoneIds = []; console.error(e); }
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
  if (k !== (S._cak || '')) { S._cak = k; if ((S.route === 'painel' || S.route === 'lembretes') && !document.getElementById('sheet-bg') && !/INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) render(); }
}
setInterval(caTick, 30000);
(function () { let t = 0; for (const fn of ['putMany', 'delMany']) { const orig = Store[fn]; Store[fn] = function (st) { const r = orig.apply(this, arguments); if (st === 'records' || st === 'inslog') Promise.resolve(r).then(() => { clearTimeout(t); t = setTimeout(() => { caSync(); try { render(); } catch (e) { } }, 300); }, () => { }); return r; }; } })();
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
  if (S._caDone && S._caDone[key]) return { st: 'concluido', why: 'registro' };
  const at = (+mn || 0) * 60000; if (now - at >= 3 * 3600e3) return { st: 'expirado', why: 'janela' };
  if (!S._caList.some(x => x.key === key)) return { st: 'cancelado', why: 'condicao' }; /* o registro que disparava o aviso foi apagado ou editado */
  return now < at ? { st: 'programado', why: '' } : { st: 'pendente', why: '' };
}
/* ----- texto das regras ----- */
const CA_FREQ = { each: 'A cada vez que acontecer', daily: 'No máximo uma vez por dia', once: 'Uma única vez' };
const caTrigTxt = r => r.trig.k === 'mark' ? `Quando eu marcar “${MARKS[r.trig.mark] || MARKS_OLD[r.trig.mark] || r.trig.mark}” no registro` : r.trig.k === 'low' ? `Quando a glicemia ficar abaixo de ${r.trig.v} mg/dL` : `Quando a glicemia ficar acima de ${r.trig.v} mg/dL`;
const caWhenTxt = r => { const w = r.when; return w.t === 'after' ? `${w.min} min depois do registro` : w.t === 'time' ? `às ${w.time}` : (w.meal === 'next' ? 'Na próxima refeição' : 'No ' + (MEALS[w.meal] || w.meal).toLowerCase()) + (w.lead ? ` (${w.lead} min antes)` : ''); };
const caFmtAt = at => { const d = new Date(at), td = isoDate(new Date()), dd = isoDate(d); return (dd === td ? 'hoje' : dd === isoDate(new Date(Date.now() + 864e5)) ? 'amanhã' : fmtDate(dd).slice(0, 5)) + ' às ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
/* ----- criação e edição em UM formulário compacto e progressivo (0.49.0, etapa 3): só aparecem os campos que a escolha pede; frequência e nome ficam em “Mais opções” ----- */
const CA_LEADS = [[0, 'Na hora da refeição'], [15, '15 min antes'], [30, '30 min antes'], [60, '1 h antes']], CA_AFTER = [15, 30, 45, 60, 90, 120, 180, 240];
const CA_FQ = [['daily', 'No máximo uma vez por dia'], ['each', 'A cada vez que acontecer'], ['once', 'Uma única vez']];
function caDraft(r, blankName) {
  return { done: r.done || '', id: r.id, on: r.on, name: blankName ? '' : r.name, tk: r.trig.k, mark: r.trig.mark || 'perna', v: r.trig.v != null ? String(r.trig.v) : '', wt: r.when.t, meal: r.when.meal || 'next', lead: String(r.when.lead || 0), time: r.when.time || '12:00', min: String(r.when.min || 30), freq: r.freq, msg: r.msg };
}
const caAutoName = d => (d.tk === 'mark' ? (MARKS[d.mark] || MARKS_OLD[d.mark] || d.mark) : d.tk === 'low' ? 'Glicemia abaixo de ' + (d.v || '…') : 'Glicemia acima de ' + (d.v || '…')).slice(0, 60);
function caFromDraft(d) {
  return caClean({ done: d.done, id: d.id, name: String(d.name || '').trim() || caAutoName(d), on: d.on, trig: d.tk === 'mark' ? { k: 'mark', mark: d.mark } : { k: d.tk, v: d.v }, when: d.wt === 'meal' ? { t: 'meal', meal: d.meal, lead: +d.lead } : d.wt === 'time' ? { t: 'time', time: d.time } : { t: 'after', min: d.min }, freq: d.freq, msg: d.msg });
}
/* devolve a primeira orientação de preenchimento, ou '' quando está tudo certo */
function caCheck(d) {
  if (d.tk !== 'mark') { const v = Number(String(d.v).trim()); if (!String(d.v).trim() || !isFinite(v) || v < 20 || v > 600) return 'Informe um valor de glicemia entre 20 e 600 mg/dL.'; }
  if (d.wt === 'time' && !/^\d\d:\d\d$/.test(d.time)) return 'Escolha o horário do aviso.';
  if (d.wt === 'after') { const m = +d.min; if (!(m >= 5 && m <= 720)) return 'Escolha quantos minutos depois (de 5 a 720).'; }
  return '';
}
const caSumHtml = d => { const r = caFromDraft(d); return `<span class="fl">Resumo</span><div class="kv ca-kv"><div><span>Condição</span><b>${esc(caTrigTxt(r))}</b></div><div><span>Quando avisar</span><b>${esc(caWhenTxt(r))}</b></div><div><span>Mensagem</span><b>${esc(r.msg || 'Alerta personalizado: confira sua orientação.')}</b></div><div><span>Frequência</span><b>${esc(CA_FREQ[r.freq] || '')}</b></div></div>`; };
function caFormHtml() {
  const W = S._caW, d = W.d, opts = (o, cur) => o.map(([k, l]) => `<option value="${esc(k)}" ${String(cur) === String(k) ? 'selected' : ''}>${esc(l)}</option>`).join('');
  if (d.wt === 'time' && d.freq === 'each') d.freq = 'daily';
  const marks = Object.entries(MARKS).filter(([k]) => k !== 'hipo' || d.mark === 'hipo'); /* “Reavaliação de hipoglicemia” é do protocolo de hipoglicemia: só aparece se uma regra antiga já a usa */
  if (!MARKS[d.mark]) marks.push([d.mark, MARKS_OLD[d.mark] || d.mark]);
  const what = `<div class="field"><label class="fl" for="ca-tk">O que gera o aviso?</label><select class="in" id="ca-tk" data-f="tk" data-rr="1">${opts([['mark', 'Uma marcação no registro (ex.: Dia de perna)'], ['low', 'Glicemia abaixo de um valor'], ['high', 'Glicemia acima de um valor']], d.tk)}</select></div>`
    + (d.tk === 'mark' ? `<div class="field"><label class="fl" for="ca-mark">Qual marcação?</label><select class="in" id="ca-mark" data-f="mark">${opts(marks, d.mark)}</select></div>`
      : `<div class="field"><label class="fl" for="ca-v">${d.tk === 'low' ? 'Abaixo de' : 'Acima de'} (mg/dL)</label><input class="in" id="ca-v" data-f="v" inputmode="numeric" maxlength="3" value="${esc(d.v)}" placeholder="Digite o valor"><p class="hint" style="margin:6px 0 0">Valor escolhido por você, de 20 a 600 mg/dL. Vale para medições registradas hoje ou ontem.</p></div>`);
  let when = `<div class="field"><label class="fl" for="ca-wt">Quando avisar?</label><select class="in" id="ca-wt" data-f="wt" data-rr="1">${opts([['meal', 'Em uma refeição'], ['time', 'Em um horário do dia'], ['after', 'Um tempo depois do registro']], d.wt)}</select></div>`;
  if (d.wt === 'meal') { const mt = caMealTimes(S.records, Date.now()); when += `<div class="field"><label class="fl" for="ca-meal">Qual refeição?</label><select class="in" id="ca-meal" data-f="meal">${opts([['next', 'A próxima refeição depois do registro'], ...Object.entries(MEALS).map(([k, l]) => [k, l + ' (no dia do registro)'])], d.meal)}</select></div><div class="field"><label class="fl" for="ca-lead">Antecedência</label><select class="in" id="ca-lead" data-f="lead">${opts(CA_LEADS, d.lead)}</select></div><p class="hint" style="margin:0">Seus horários habituais: ${Object.entries(mt).sort((a, b) => a[1] < b[1] ? -1 : 1).map(([k, hm]) => `${esc(MEALS[k])} ${hm}`).join(' · ')}. Vêm dos seus registros; sem histórico, o padrão é 07:00, 12:00, 16:00 e 19:00.</p>`; }
  else if (d.wt === 'time') { const q = caQuiet(), inQ = d.tk === 'mark' && /^\d\d:\d\d$/.test(d.time) && caInQuiet(mkTs(isoDate(new Date()), d.time), q); when += `<div class="field"><label class="fl" for="ca-time">Horário</label><input class="in" type="time" id="ca-time" data-f="time" value="${esc(d.time)}"></div><p class="hint" style="margin:0">Vale para o dia do registro: se esse horário já tiver passado quando você registrar, não há aviso.${inQ ? ` Esse horário cai no silêncio noturno (${esc(q.from)}–${esc(q.to)}): o aviso aparece quando ele terminar.` : ''}</p>`; }
  else { const l = CA_AFTER.includes(+d.min) ? CA_AFTER : [...CA_AFTER, +d.min].sort((a, b) => a - b); when += `<div class="field"><label class="fl" for="ca-min">Quanto tempo depois do registro?</label><select class="in" id="ca-min" data-f="min">${opts(l.map(m => [m, m >= 60 && m % 60 === 0 ? (m / 60) + ' h' : m + ' min']), d.min)}</select></div>`; }
  const msg = `<div class="field"><label class="fl" for="ca-msg">Mensagem do aviso</label><textarea class="in" id="ca-msg" data-f="msg" rows="3" maxlength="${CA_MAXMSG}" placeholder="Ex.: Lembrar de levar um lanche para o treino.">${esc(d.msg)}</textarea><p class="hint" style="margin:6px 0 0">Escreva apenas um lembrete seu. O GLUXO não define doses nem percentuais. Em branco, o aviso mostra: “Alerta personalizado: confira sua orientação.”</p></div>`;
  const dn = [['', 'Não concluir sozinho'], ['check', 'Quando eu registrar uma medição'], ['ins', 'Quando eu registrar uma aplicação de insulina'], ...((S.plan && S.plan.insulin) || []).filter(x => x.id && x.name).map(x => ['ins:' + x.id, 'Quando eu registrar ' + x.name])];
  const doneF = `<div class="field"><label class="fl" for="ca-done">Concluir o aviso sozinho?</label><select class="in" id="ca-done" data-f="done">${opts(dn, d.done)}</select></div>`;
  const fq = CA_FQ.filter(x => !(x[0] === 'each' && d.wt === 'time'));
  const more = `<details class="ca-more" id="ca-more" ${W.more ? 'open' : ''}><summary>Mais opções: frequência e nome</summary><div class="field"><label class="fl" for="ca-freq">Com que frequência pode avisar?</label><select class="in" id="ca-freq" data-f="freq">${opts(fq, d.freq)}</select><p class="hint" style="margin:6px 0 0">${d.freq === 'each' ? 'Registros seguidos em até 1 hora contam como um só acontecimento.' : d.freq === 'once' ? 'Depois do primeiro aviso o alerta fica concluído; reative-o para voltar a avisar.' : 'Um aviso por dia, mesmo com vários registros.'}</p></div><div class="field"><label class="fl" for="ca-name">Nome do alerta (opcional)</label><input class="in" id="ca-name" data-f="name" maxlength="60" value="${esc(d.name)}" placeholder="${esc(caAutoName(d))}"></div></details>`;
  return `<h3 style="margin:0">${W.isNew ? 'Novo alerta' : 'Editar alerta'}</h3><p class="hint" style="margin:4px 0 12px">Preencha de cima para baixo. O resumo no fim mostra como o aviso vai ficar.</p><div class="stack ca-form">${what}${when}${msg}${doneF}${more}<div class="ca-sum" id="ca-sumv">${caSumHtml(d)}</div></div><p class="err" id="ca-err" role="alert"></p><div class="row" style="gap:8px;margin-top:10px"><button type="button" class="btn grow" data-act="ca-cancel">Cancelar</button><button type="button" class="btn pri grow" data-act="ca-save">Salvar</button></div>`;
}
function caWz() { const box = document.getElementById('ca-wz'); if (!box || !S._caW) return; box.innerHTML = caFormHtml(); }
function caOpen(r, isNew, blankName) { const d = caDraft(r, blankName); S._caW = { d, isNew, more: !!(d.name && !blankName) || d.freq !== 'daily' }; openSheet('<div id="ca-wz"></div>'); caWz(); }
const caErr = m => { const e = document.getElementById('ca-err'); if (e) e.textContent = m; };
function caForget(id) { const p = id + '|', s = S.ca.state; for (const k of ['seen', 'dis', 'rec']) for (const x of Object.keys(s[k] || {})) if (x.startsWith(p)) delete s[k][x]; delete s.once[id]; }
const caSumRefresh = () => { const el = document.getElementById('ca-sumv'); if (el && S._caW) el.innerHTML = caSumHtml(S._caW.d); const e = document.getElementById('ca-err'); if (e) e.textContent = ''; };
document.addEventListener('input', e => { const el = e.target.closest && e.target.closest('#ca-wz [data-f]'); if (el && S._caW) { S._caW.d[el.dataset.f] = el.value; caSumRefresh(); } });
document.addEventListener('change', e => { const el = e.target.closest && e.target.closest('#ca-wz [data-f]'); if (el && S._caW) { S._caW.d[el.dataset.f] = el.value; if (el.dataset.rr) { if (S._caW.d.wt === 'time' && S._caW.d.freq === 'each') S._caW.d.freq = 'daily'; caWz(); const nx = document.getElementById(el.id); if (nx) nx.focus({ preventScroll: true }); } else caSumRefresh(); } });
document.addEventListener('toggle', e => { const el = e.target; if (el && el.id === 'ca-more' && S._caW) S._caW.more = el.open; }, true);
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act^="ca-"]'); if (!el) return; const act = el.dataset.act, id = el.dataset.id, find = () => S.ca.rules.find(x => x.id === id), W = S._caW;
  const done = async msg => { await caSave(); caSync(); S._caW = null; closeSheet(); render(); if (msg) toast(msg); };
  if (act === 'ca-new') { if (S.ca.rules.length >= 30) { toast('Limite de 30 alertas.'); return; } caOpen(caClean({ name: '', trig: { k: 'mark', mark: 'perna' }, when: { t: 'meal', meal: 'next' }, freq: 'daily' }), true, true); }
  else if (act === 'ca-preset') { if (S.ca.rules.length >= 30) { toast('Limite de 30 alertas.'); return; } caOpen(caClean(caPresets()[+el.dataset.i]), true, false); }
  else if (act === 'ca-edit') { const r = find(); if (r) caOpen(r, false); }
  else if (act === 'ca-cancel') { S._caW = null; closeSheet(); }
  else if (act === 'ca-save' && W) {
    const m = caCheck(W.d); if (m) { caErr(m); const f = document.getElementById(W.d.tk !== 'mark' && /glicemia/.test(m) ? 'ca-v' : W.d.wt === 'time' ? 'ca-time' : 'ca-min'); if (f) f.focus(); return; }
    const r = caFromDraft(W.d); if (S.ca.rules.length >= 30 && !S.ca.rules.some(x => x.id === r.id)) { toast('Limite de 30 alertas.'); return; }
    const i = S.ca.rules.findIndex(x => x.id === r.id), old = i >= 0 ? S.ca.rules[i] : null;
    if (old && JSON.stringify([old.trig, old.when, old.freq]) !== JSON.stringify([r.trig, r.when, r.freq])) caForget(r.id); /* regra mudou: o que já avisou antes não vale para a nova */
    if (i >= 0) S.ca.rules[i] = r; else S.ca.rules.push(r);
    if (r.freq === 'once') delete S.ca.state.once[r.id]; await done('Alerta salvo.');
  }
  else if (act === 'ca-tgl') { const r = find(); if (r) { r.on = !r.on; if (r.on) delete S.ca.state.once[r.id]; await done(r.on ? 'Alerta ligado.' : 'Alerta desligado.'); } }
  else if (act === 'ca-del') { const r = find(); if (!r) return; if (el.dataset.armed !== '1') { el.dataset.armed = '1'; el.textContent = 'Toque de novo para excluir'; setTimeout(() => { if (el.isConnected) { el.dataset.armed = ''; el.textContent = 'Excluir'; } }, 4000); return; } caForget(id); S.ca.rules = S.ca.rules.filter(x => x.id !== id); await done('Alerta excluído.'); }
  else if (act === 'ca-see') { const rid = el.dataset.rec; acNavigate(rid ? { v: 2, a: 'record', r: 'historico', p: { id: rid } } : { v: 2, r: 'historico', p: {} }); }
  else if (act === 'ca-ok') { const k = el.dataset.key, o = S._caList.find(x => x.key === k); S.ca.state.dis[k] = Date.now(); await caSave(); caSync(); try { if (o && typeof window.caNativeAck === 'function') window.caNativeAck(o.id); } catch (e) { } render(); } /* uma confirmação vale em todos os canais: some da faixa, da bolha e da bandeja do Android */
});
