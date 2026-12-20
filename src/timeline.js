/* ================= Linha do tempo terapêutica · tela e registro ================= (núcleo: timeline-core.js)
   Registro "ther-hist" (meta): { v, since, snap, events }.  Alimentado por plSave (Meu tratamento) e pelos esquemas; nada é digitado duas vezes. */
const TH = { ready: false, rebase: false, since: 0, snap: null, events: [], key: '', open: null, f: { kind: '', range: 'all', from: '', to: '' }, days: 14, shown: 25, custom: false };
const TH_KINDS = [['', 'Todos'], ['insulin', 'Insulinas'], ['med', 'Medicamentos'], ['dose', 'Doses'], ['suspend', 'Suspensões'], ['start', 'Inícios']];
const TH_RANGES = [['all', 'Tudo'], ['30', '30 dias'], ['90', '90 dias'], ['365', '12 meses'], ['custom', 'Período']];
const TH_IC = { start: '<path d="M12 5v14M5 12h14"/>', dose: '<path d="M8 5v14M5 8l3-3 3 3M16 19V5M13 16l3 3 3-3"/>', schedule: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>', type: '<path d="M5 8h12l-3-3M19 16H7l3 3"/>', freq: '<path d="M6 12a6 6 0 0 1 11-3M18 12a6 6 0 0 1-11 3M17 5v4h-4M7 19v-4h4"/>', swap: '<path d="M5 8h12l-3-3M19 16H7l3 3"/>', pause: '<path d="M9 6v12M15 6v12"/>', resume: '<path d="M8 5l11 7-11 7z"/>', end: '<rect x="7" y="7" width="10" height="10" rx="1.5"/>', scheme: '<path d="M12 4l8 4-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4"/>', other: '<circle cx="12" cy="12" r="2.5"/>' };
const TH_MAJOR = ['start', 'end', 'scheme', 'pause', 'resume', 'swap', 'type'];
const thMonths = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const thMonthKey = e => e.ts == null ? 'sem-data' : thIso(e.ts).slice(0, 7);
const thMonthTxt = k => k === 'sem-data' ? 'Data não informada' : thMonths[+k.slice(5) - 1] + ' de ' + k.slice(0, 4);
const thPersist = async () => { try { await Store.put('meta', { id: 'ther-hist', value: { v: 1, since: TH.since, snap: TH.snap, events: TH.events } }); } catch (e) { } };

/* abertura: lê o registro; na primeira vez cria a base SEM eventos inventados (só o log de texto que já existia) */
function thLoad(doc) {
  try {
    if (doc && typeof doc === 'object') {
      const d = thClone(doc), cur = thSnap(S.plan), dr = thDrift(d.snap, cur); TH.since = d.since || Date.now(); TH.events = d.events; TH.snap = cur;
      /* o tratamento salvo difere do retrato do registro: um único marcador "parcial" (data desconhecida), sem inventar valores nem datas */
      if (dr) { TH.events = thAppend(TH.events, [{ ts: Date.now(), dateOnly: false, itemId: '', sec: '', groups: [], name: 'Tratamento', origin: 'auto', cat: 'other', field: 'drift', flags: ['parcial'], txt: 'Mudança sem registro automático (' + dr + '). A data exata não é conhecida.' }], uid); thPersist(); }
    }
    else { TH.since = Date.now(); TH.snap = thSnap(S.plan); TH.events = thAppend([], thFromLog(S.plan.log, S.plan, uid), uid); thPersist(); }
    TH.rebase = false; TH.ready = true;
  } catch (e) { console.error(e); }
}
/* chamado por plSave, ANTES de gravar: compara o tratamento anterior com o atual e registra o que mudou */
function thCapture(meta) {
  if (!TH.ready) return;
  try {
    const cur = thSnap(S.plan);
    if (TH.rebase) { TH.rebase = false; TH.snap = cur; thPersist(); return; }   /* restauração de cópia: troca de base, sem eventos falsos */
    const before = JSON.stringify([TH.snap, TH.events]), ev = thApplyMeta(thDiff(TH.snap, cur, Date.now()), meta); TH.snap = cur;
    if (ev.length) TH.events = thAppend(TH.events, ev, uid);
    if (JSON.stringify([TH.snap, TH.events]) !== before) { thPersist(); thRefresh(); }
  } catch (e) { console.error(e); }
}
const thRebase = () => { TH.rebase = true; };
function thRefresh() { try { if (S.route === 'linhatempo' && !document.getElementById('sheet-bg')) { const l = document.getElementById('th-list'); if (l) { l.innerHTML = thListHTML(); const c = document.getElementById('th-count'); if (c) { const v = thVisible(); c.textContent = v.list.length + ' de ' + v.all.length + (v.all.length === 1 ? ' evento' : ' eventos'); } } } } catch (e) { } }
/* cópia de segurança */
const thExport = () => TH.ready && TH.events.length ? { since: TH.since, events: TH.events } : undefined;
async function thImport(h, replace) {
  if (!TH.ready || !h || typeof h !== 'object') return;
  const inc = thClone({ events: h.events }).events;
  if (replace) { TH.events = inc; if (isFinite(+h.since) && +h.since > 0) TH.since = +h.since; }
  else { const have = new Set(TH.events.map(e => e.id)); TH.events = thAppend(TH.events, inc.filter(e => !have.has(e.id)).map(e => ({ ...e })), uid); if (isFinite(+h.since) && +h.since > 0 && +h.since < TH.since) TH.since = +h.since; }
  TH.snap = thSnap(S.plan); await thPersist();
}

/* ---------- lista ---------- */
function thRange() {
  const f = TH.f; if (f.range === 'custom') return { from: f.from, to: f.to };
  if (f.range === 'all') return { from: '', to: '' };
  return { from: isoDate(new Date(addDays(Date.now(), -(+f.range - 1)))), to: '' };
}
function thVisible() {
  const rg = thRange(), all = thTimeline(TH.events, S.schemes, isoDate(new Date()), isEx);
  return { all, list: thFilter(all, { kind: TH.f.kind, from: rg.from, to: rg.to }) };
}
const thWhen = e => e.ts == null ? 'Sem data' : e.dateOnly ? fmtDate(thIso(e.ts)) : fmtDate(thIso(e.ts)) + ' · ' + HM(e.ts);
function thCard(e) {
  const open = TH.open === e.id, cat = e.cat, tag = e.groups && e.groups[0] === 'insulin' ? 'Insulina' : e.groups && e.groups[0] === 'med' ? 'Medicamento' : e.cat === 'scheme' ? 'Esquema' : '';
  const nm = e.cat === 'scheme' || !e.name ? '' : `<span class="th-nm">${esc(e.name)}</span>`;
  return `<li class="th-ev th-c-${cat}${TH_MAJOR.includes(cat) ? ' major' : ''}${open ? ' open' : ''}" data-id="${esc(e.id)}"><span class="th-node" aria-hidden="true"><svg viewBox="0 0 24 24">${TH_IC[cat] || TH_IC.other}</svg></span>
    <div class="th-card"><button type="button" class="th-sum" data-act="th-open" data-id="${esc(e.id)}" aria-expanded="${open}"><span class="th-top"><span class="th-cat">${esc(TH_CATS[cat])}</span><span class="th-dt num">${thWhen(e)}</span></span>
      <span class="th-ds">${esc(thDesc(e))}</span>${nm || tag ? `<span class="th-meta">${tag ? `<span class="tag">${tag}</span>` : ''}${(e.flags || []).includes('parcial') ? '<span class="tag">registro parcial</span>' : ''}${e.origin === 'manual' ? '<span class="tag">manual</span>' : ''}</span>` : ''}<svg class="th-chv" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
    ${open ? `<div class="th-det">${thDetail(e)}</div>` : ''}</div></li>`;
}
function thListHTML() {
  const { all, list } = thVisible(), n = list.length;
  if (!all.length) return `<div class="card">${emptyBlock('Nenhum evento ainda', 'A linha do tempo começa agora: cada alteração que você fizer em Meu tratamento (dose, horário, suspensão, troca de insulina) passa a ser registrada aqui, sem digitar de novo. Esquemas cadastrados com data também aparecem. Nada é inventado para o passado.')}</div>`;
  if (TH.f.range === 'custom' && TH.f.from && TH.f.to && TH.f.from > TH.f.to) return `<div class="card">${emptyBlock('Período invertido', 'A data “De” está depois da data “Até”. Ajuste as datas.')}</div>`;
  if (!n) return `<div class="card">${emptyBlock('Nenhum evento neste filtro', 'Mude o filtro ou o período para ver mais eventos.')}</div>`;
  const show = list.slice(0, TH.shown); let h = '', cur = null;
  show.forEach(e => { const k = thMonthKey(e); if (k !== cur) { if (cur !== null) h += '</ul>'; cur = k; const c = list.filter(x => thMonthKey(x) === k).length; h += `<h3 class="th-m" id="th-m-${k}">${thMonthTxt(k)}<small>${c} ${c === 1 ? 'evento' : 'eventos'}</small></h3><ul class="th-ul">`; } h += thCard(e); });
  if (cur !== null) h += '</ul>';
  if (n > show.length) h += `<button class="btn full" data-act="th-more">Mostrar mais (${n - show.length} ${n - show.length === 1 ? 'evento' : 'eventos'})</button>`;
  return h;
}
function viewLinhaTempo() {
  const { all, list } = thVisible(), f = TH.f, months = [...new Set(list.map(thMonthKey))];
  const since = TH.since ? fmtDate(isoDate(new Date(TH.since))) : '';
  let h = banners() + `<p class="hint" style="margin:0 0 12px">A trajetória do seu tratamento, em ordem cronológica: início, mudança de dose ou horário, troca, suspensão e retomada. Tudo vem do que você já cadastra em <b>Meu tratamento</b> e nos esquemas; só o que foi registrado aparece.</p>`;
  h += `<div class="th-tools"><div class="th-chips" role="group" aria-label="Filtrar por tipo">${TH_KINDS.map(([k, l]) => `<button type="button" class="th-chip${f.kind === k ? ' on' : ''}" data-act="th-kind" data-k="${k}" aria-pressed="${f.kind === k}">${l}</button>`).join('')}</div>
    <div class="th-chips" role="group" aria-label="Período">${TH_RANGES.map(([k, l]) => `<button type="button" class="th-chip${f.range === k ? ' on' : ''}" data-act="th-range" data-k="${k}" aria-pressed="${f.range === k}">${l}</button>`).join('')}</div>
    ${f.range === 'custom' ? `<div class="form-grid th-dates"><div class="field"><label class="fl" for="th-f1">De</label><input class="in" type="date" id="th-f1" data-th-f="from" value="${esc(f.from)}"></div><div class="field"><label class="fl" for="th-f2">Até</label><input class="in" type="date" id="th-f2" data-th-f="to" value="${esc(f.to)}"></div></div>` : ''}
    <div class="th-row"><span class="dim num" id="th-count">${list.length} de ${all.length} ${all.length === 1 ? 'evento' : 'eventos'}</span>${months.length > 1 ? `<select class="in th-jump" data-th-jump aria-label="Ir para o mês"><option value="">Ir para o mês…</option>${months.map(k => `<option value="${k}">${thMonthTxt(k)}</option>`).join('')}</select>` : ''}</div></div>`;
  h += `<div class="th-actions"><button class="btn pri" data-act="th-new">Registrar evento</button><button class="btn" data-act="th-top">Mais recentes</button></div>`;
  h += `<div id="th-list">${thListHTML()}</div>`;
  h += `<details class="th-leg"><summary>Como ler esta linha do tempo</summary><div class="hint"><p>Círculos cheios marcam mudanças de situação (início, suspensão, retomada, troca, esquema, encerramento); círculos vazios, ajustes de dose, de horário e outros registros. Verde: início ou retomada · âmbar: dose · rosa: horário, tipo ou troca · cinza: suspensão · vermelho: encerramento.</p>
    <p>${since ? `O registro automático de alterações começou em <b>${since}</b>: antes disso aparecem só os esquemas com data, o log de texto antigo e o que você mesmo registrar. ` : ''}Eventos “parciais” vêm do log de texto antigo e não têm dose nem horário. Remover ou mudar o tratamento atual nunca apaga eventos passados. São guardados até ${TH_MAX} eventos; ao passar disso, os mais antigos saem.</p></div></details>`;
  return h;
}
TITLES.linhatempo = 'Linha do tempo terapêutica'; MI.linhatempo = '<path d="M6 3v18"/><circle cx="6" cy="7" r="2.2"/><circle cx="6" cy="16" r="2.2"/><path d="M11 7h9M11 16h6"/>'; VIEWS.linhatempo = viewLinhaTempo;

/* ---------- detalhes ---------- */
const thRow = (l, v) => v ? `<div class="th-r"><span>${l}</span><b>${esc(v)}</b></div>` : '';
function thDetail(e) {
  const grp = e.groups && e.groups[0], kind = grp === 'insulin' ? 'Insulina' : grp === 'med' ? 'Medicamento' : e.sec === 'others' ? 'Outro tratamento' : e.cat === 'scheme' ? 'Esquema terapêutico' : '';
  const when = e.ts == null ? '' : thWhen(e); let rows = '';
  const isStart = e.cat === 'start' || (e.cat === 'scheme' && e.sub === 'start');
  rows += thRow('Tratamento', e.name);
  rows += thRow('Tipo de tratamento', [kind, e.cat === 'start' ? e.role : ''].filter(Boolean).join(' · '));
  if (isStart) rows += thRow('Data de início', e.ts == null ? '' : fmtDate(thIso(e.ts))); else rows += thRow('Data do evento', when);
  if (e.cat === 'scheme' && e.sub === 'start') rows += thRow('Data de término', e.end ? fmtDate(e.end) : 'em uso (sem data de término)');
  if (e.cat === 'scheme' && e.sub === 'end') rows += thRow('Data de início do esquema', e.start ? fmtDate(e.start) : '');
  if (e.cat === 'dose') { rows += thRow('Dose anterior', e.from || 'não informada'); rows += thRow('Nova dose', e.to || 'não informada'); }
  else if (['schedule', 'freq', 'type', 'swap'].includes(e.cat)) { rows += thRow(e.cat === 'schedule' || e.cat === 'freq' ? 'Horário/frequência anterior' : e.cat === 'type' ? 'Tipo anterior' : 'Anterior', e.from); rows += thRow(e.cat === 'schedule' || e.cat === 'freq' ? 'Novo horário/frequência' : e.cat === 'type' ? 'Novo tipo' : 'Novo', e.to); if (e.field === 'sched' || e.cat === 'schedule' || e.cat === 'freq') rows += thRow('Observação do registro', e.txt); }
  else if (e.cat === 'scheme' && e.sub === 'change') { rows += thRow('Anterior', e.from); rows += thRow('Novo', e.to); }
  if (e.cat === 'start') { rows += thRow('Dose registrada', e.dose); rows += thRow('Horário ou frequência', e.sched); }
  if (e.cat === 'end' || e.field === 'gate' || e.field === 'pumpchange') rows += thRow('Registro', e.txt);
  if (e.cat === 'other' && e.origin === 'manual') { rows += thRow('Dose', e.dose); rows += thRow('Horário ou frequência', e.sched); rows += thRow('Anterior', e.from); rows += thRow('Novo', e.to); }
  else if (e.origin === 'manual' && e.cat !== 'dose' && e.cat !== 'schedule' && e.cat !== 'freq' && e.cat !== 'type' && e.cat !== 'swap') { rows += thRow('Dose', e.dose); rows += thRow('Horário ou frequência', e.sched); }
  if (e.cat === 'scheme') (e.det || []).forEach(d => { rows += thRow(d[0], d[1]); });
  const ch = (e.changes || []).length ? `<div class="th-sub"><b>Em relação ao esquema anterior${e.prevName ? ' (' + esc(e.prevName) + ')' : ''}</b>${e.changes.map(c => `<div class="th-r"><span>${esc(c.label)}</span><b>${esc(c.from || '—')} → ${esc(c.to || '—')}</b></div>`).join('')}</div>` : '';
  const org = TH_ORIGINS[e.origin] || '', conf = e.origin === 'manual' ? 'Informado por você' : 'Registro do aplicativo';
  let h = `<div class="th-blk"><div class="th-bh"><b>Dados registrados</b><span class="tag ${e.origin === 'manual' ? '' : 'ok'}">${conf}</span></div>${rows}${ch}${thRow('Origem da informação', org)}${e.edited ? thRow('Correção', 'Data ou texto corrigido por você em ' + fmtDate(isoDate(new Date(e.edited)))) : ''}${(e.flags || []).includes('parcial') ? '<p class="hint" style="margin:8px 0 0">Registro parcial: vem do log de texto antigo do tratamento, que guardava só o que foi feito, sem dose nem horário.</p>' : ''}${(e.flags || []).includes('sem-data') ? '<p class="hint" style="margin:8px 0 0">Este esquema não tem uma data de início válida; por isso não entra em períodos nem na comparação com a glicemia.</p>' : ''}</div>`;
  h += `<div class="th-blk th-free"><div class="th-bh"><b>Observação sua</b><span class="tag">texto livre, não verificado</span></div>${e.note ? `<p class="th-note">${esc(e.note)}</p>` : '<p class="hint" style="margin:0">Sem observação.</p>'}</div>`;
  h += thGlycHTML(e);
  const stored = e.origin !== 'scheme';
  if (grp === 'insulin' && e.itemId) h += `<button class="btn sm full" data-act="hx-goto" data-id="${esc(e.itemId)}">Ver histórico desta insulina</button>`;
  h += `<div class="th-acts">${stored ? `<button class="btn sm" data-act="th-edit" data-id="${esc(e.id)}">Editar</button><button class="btn sm danger" data-act="th-del" data-id="${esc(e.id)}">Excluir evento</button>` : `<button class="btn sm" data-act="sch-edit" data-id="${esc(e.schemeId)}">Editar esquema</button><span class="hint" style="margin:0;align-self:center">As datas vêm do esquema: mude lá e a linha do tempo acompanha.</span>`}</div>`;
  return h;
}

/* ---------- relação descritiva com a glicemia ---------- */
function thRecs() { return (S.records || []).filter(r => !isEx(r) && Number.isFinite(r.glucose) && Number.isFinite(r.ts)).sort((a, b) => a.ts - b.ts); }
function thGlycHTML(e) {
  if (e.ts == null) return '';
  const recs = thRecs(), { all } = thVisible(), g = thGlyc(e, recs, all, { days: TH.days, now: Date.now(), low: LIM.low, high: highOf, firstTs: recs.length ? recs[0].ts : null });
  const sel = `<div class="th-win" role="group" aria-label="Janela de análise">${[7, 14, 30].map(d => `<button type="button" class="th-chip${TH.days === d ? ' on' : ''}" data-act="th-days" data-d="${d}" aria-pressed="${TH.days === d}">${d} dias</button>`).join('')}</div>`;
  const side = (t, s) => `<div class="th-gs"><h4>${t}</h4>${s.n ? `<div class="th-gn"><b class="num">${s.n}</b><small>${s.n === 1 ? 'registro' : 'registros'}</small></div><div class="th-r"><span>Média</span><b class="num">${fm(s.mean)} mg/dL</b></div><div class="th-r"><span>Dias com registro</span><b class="num">${s.days}</b></div><div class="th-r"><span>Registros por dia</span><b class="num">${s.perDay != null ? fn(s.perDay, 1) : '—'}</b></div><div class="th-r"><span>Abaixo de ${LIM.low}</span><b class="num">${s.hypo}</b></div><div class="th-r"><span>Acima da meta</span><b class="num">${s.hyper}</b></div><div class="th-r"><span>Período considerado</span><b class="num">${fn(s.span, 1)} d</b></div>${s.level !== 'ok' ? `<p class="hint th-warn">${s.level === 'insuficiente' ? 'Menos de 5 registros: não dá para tirar conclusão.' : 'Menos de 10 registros: leia com cautela.'}</p>` : ''}` : '<p class="hint" style="margin:6px 0 0">Nenhum registro neste período.</p>'}</div>`;
  let h = `<div class="th-blk"><div class="th-bh"><b>Glicemias próximas ao evento</b></div>${sel}<div class="th-g2">${side('Antes', g.before)}${side('Depois', g.after)}</div>`;
  if (g.partialAfter) h += `<p class="hint th-warn">O período depois do evento ainda não terminou (só há dados até hoje).</p>`;
  if (g.ambig) h += `<p class="hint">${g.ambig} ${g.ambig === 1 ? 'medição' : 'medições'} no dia do evento ${e.dateOnly ? '(evento sem horário)' : 'sem horário registrado'} ficou de fora, porque não dá para saber se foi antes ou depois.</p>`;
  if (g.others.length) h += `<p class="hint th-warn">Houve ${g.others.length} ${g.others.length === 1 ? 'outra alteração registrada' : 'outras alterações registradas'} nesta janela (${esc(g.others.slice(0, 3).map(o => (o.name || TH_CATS[o.cat]) + ' · ' + fmtDM(o.ts)).join('; '))}${g.others.length > 3 ? '…' : ''}). Os períodos se misturam.</p>`;
  if (g.enough) h += `<div class="th-delta"><span>Diferença na média, apenas descritiva</span><b class="num">${fsign(g.delta)} mg/dL</b></div>`;
  h += thStrip(g);
  const ins = thInsLog(e);
  if (ins) h += `<p class="hint">${ins}</p>`;
  if (g.nearBefore.length || g.nearAfter.length) h += `<details class="th-more"><summary>Ver as medições mais próximas</summary><div class="th-g2">${[['Antes', g.nearBefore], ['Depois', g.nearAfter]].map(([t, a]) => `<div class="th-gs"><h4>${t}</h4>${a.length ? a.map(r => `<div class="th-r"><span class="num">${fmtDM(r.ts)}${r.noTime ? '' : ' ' + HM(r.ts)}</span><b class="num">${f0(r.glucose)}</b></div>`).join('') : '<p class="hint" style="margin:6px 0 0">Nenhuma.</p>'}</div>`).join('')}</div></details>`;
  h += `<p class="hint th-caut">Só descreve os registros próximos. A proximidade no tempo não prova que a mudança causou diferença na glicemia: alimentação, rotina, doença, quantidade de medições e outras alterações também influenciam. Converse com sua equipe de saúde.</p></div>`;
  return h;
}
/* aplicações registradas da própria insulina (histórico de insulinas), ligadas por insId; registros antigos sem insId não entram */
function thInsLog(e) {
  if (!e.itemId || e.sec !== 'insulin' || e.ts == null) return '';
  const L = (S.inslog || []).filter(x => x.insId === e.itemId && !x.example && Number.isFinite(x.ts)); if (!L.length) return '';
  const D = 864e5, B = e.dateOnly ? thStartOfDay(e.ts) : e.ts, b = L.filter(x => x.ts < B && x.ts >= B - TH.days * D), a = L.filter(x => x.ts >= B && x.ts <= B + TH.days * D);
  const u = arr => { const v = arr.filter(x => typeof x.units === 'number'); return v.length ? ' (dose média ' + fn(v.reduce((s, x) => s + x.units, 0) / v.length, 1) + ' Ui em ' + v.length + ')' : ''; };
  return `<b>Aplicações registradas desta insulina</b> (histórico de insulinas): ${b.length} antes${u(b)} · ${a.length} depois${u(a)}.`;
}
function thStrip(g) {
  const pts = g.ptsBefore.concat(g.ptsAfter); if (pts.length < 3) return '';
  const D = 864e5, W = 320, H = 96, x0 = g.B - g.days * D, x1 = Math.min(g.A0 + g.days * D, Date.now()), pad = 6;
  const lo = Math.min(40, ...pts.map(p => p[1])), hi = Math.min(400, Math.max(250, ...pts.map(p => p[1]))), X = t => pad + (t - x0) / (x1 - x0 || 1) * (W - 2 * pad), Y = v => H - pad - (Math.min(v, hi) - lo) / (hi - lo) * (H - 2 * pad);
  const dots = pts.map(p => `<circle cx="${X(p[0]).toFixed(1)}" cy="${Y(p[1]).toFixed(1)}" r="2.6" class="${p[1] < LIM.low ? 'lo' : p[1] > (p[2] ? FAST.high : LIM.high) ? 'hi' : 'ok'}"/>`).join('');
  return `<svg class="th-strip" viewBox="0 0 ${W} ${H}" role="img" aria-label="Medições antes e depois do evento: ${g.before.n} antes e ${g.after.n} depois"><rect x="${pad}" y="${Y(LIM.high).toFixed(1)}" width="${W - 2 * pad}" height="${(Y(LIM.low) - Y(LIM.high)).toFixed(1)}" class="band"/><line x1="${X(g.B).toFixed(1)}" x2="${X(g.B).toFixed(1)}" y1="${pad}" y2="${H - pad}" class="ev"/>${dots}</svg><div class="th-strip-l"><span>${g.days} d antes</span><span>evento</span><span>depois</span></div>`;
}

/* ---------- formulário (novo / editar) ---------- */
function thForm(e) {
  const man = !e || e.origin === 'manual', today = isoDate(new Date()), d = e && e.ts != null ? thIso(e.ts) : today, t = e && e.ts != null && !e.dateOnly ? HM(e.ts) : '';
  const names = [...new Set([...(S.plan.insulin || []), ...(S.plan.meds || []), ...(S.plan.others || [])].map(x => x.name).filter(Boolean))];
  const f = (id, lb, v, ph, full) => `<div class="field ${full ? 'full' : ''}"><label class="fl" for="${id}">${lb}</label><input class="in" id="${id}" value="${esc(v || '')}" maxlength="140" placeholder="${ph || ''}" autocomplete="off"></div>`;
  return `<h2>${e ? 'Editar evento' : 'Registrar evento'}</h2><p class="hint" style="margin:0 0 12px">${e && !man ? 'Este evento foi registrado pelo aplicativo. Você pode corrigir a data e a hora ou acrescentar uma observação; os dados registrados não mudam.' : 'Para algo que aconteceu no tratamento e não foi registrado automaticamente (por exemplo, uma mudança orientada na consulta). O app só guarda o que você informar.'}</p>
  <form id="th-form" data-id="${e ? esc(e.id) : ''}" novalidate><div class="form-grid">
  <div class="field"><label class="fl" for="th-d">Data</label><input class="in" type="date" id="th-d" value="${d}" max="${today}"></div>
  <div class="field"><label class="fl" for="th-t">Hora (opcional)</label><input class="in" type="time" id="th-t" value="${t}"></div>
  ${man ? `<div class="field full"><label class="fl" for="th-n">Medicamento ou insulina</label><input class="in" id="th-n" list="th-nl" maxlength="80" autocomplete="off" value="${esc(e ? e.name : '')}" placeholder="Escolha ou digite o nome"><datalist id="th-nl">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist></div>
  <div class="field"><label class="fl" for="th-c">Tipo de evento</label><select class="in" id="th-c">${Object.keys(TH_CATS).filter(k => k !== 'scheme').map(k => `<option value="${k}" ${(e ? e.cat : 'dose') === k ? 'selected' : ''}>${TH_CATS[k]}</option>`).join('')}</select></div>
  <div class="field"><label class="fl" for="th-g">Tratamento</label><select class="in" id="th-g">${[['insulin', 'Insulina'], ['med', 'Medicamento'], ['other', 'Outro']].map(([k, l]) => `<option value="${k}" ${((e && e.groups && e.groups[0]) || 'insulin') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
  ${f('th-fr', 'Valor anterior (se houver)', e && e.from, 'ex.: 20 U')}${f('th-to', 'Novo valor (se houver)', e && e.to, 'ex.: 22 U')}${f('th-do', 'Dose (opcional)', e && e.dose, '')}${f('th-sc', 'Horário ou frequência (opcional)', e && e.sched, 'ex.: 22:00')}` : ''}
  <div class="field full"><label class="fl" for="th-o">Observação (texto livre)</label><textarea class="in" id="th-o" maxlength="300" placeholder="Opcional">${esc(e ? e.note : '')}</textarea></div></div>
  <p class="err" id="th-err" role="alert"></p><div class="stack" style="margin-top:10px"><button class="btn pri full" type="submit">Salvar</button><button class="btn full" type="button" data-act="close">Cancelar</button></div></form>`;
}
document.addEventListener('submit', async ev => {
  if (ev.target.id !== 'th-form') return; ev.preventDefault();
  const id = ev.target.dataset.id, old = id ? TH.events.find(x => x.id === id) : null, err = m => { $('#th-err').textContent = m; };
  const d = $('#th-d').value, t = $('#th-t').value; if (!thDateOk(d)) return err('Informe a data.'); if (d > isoDate(new Date())) return err('A data não pode ser futura.');
  if (t && !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) return err('Hora inválida.');
  const note = ($('#th-o').value || '').trim().slice(0, 300), ts = t ? thMk(d, t) : thMk(d, '00:00'), man = !old || old.origin === 'manual'; if (t && ts > Date.now() + 60000) return err('Esse horário ainda não chegou.');
  let o;
  if (man) {
    const name = ($('#th-n').value || '').trim().slice(0, 80); if (name.length < 2) return err('Informe o medicamento ou a insulina.');
    const g = $('#th-g').value; o = { ...(old || {}), ...(old && old.name !== name ? { itemId: '', ref: '' } : {}), id: old ? old.id : uid(), ts, dateOnly: !t, cat: $('#th-c').value, groups: [g], name, from: $('#th-fr').value.trim(), to: $('#th-to').value.trim(), dose: $('#th-do').value.trim(), sched: $('#th-sc').value.trim(), note, origin: 'manual', edited: old ? Date.now() : 0 };
  } else { const sameDay = old.ts != null && thIso(old.ts) === d, sameT = old.ts != null && !old.dateOnly && t === HM(old.ts); o = { ...old, note, edited: (old.note !== note || !(sameDay && (sameT || (!t && old.dateOnly)))) ? Date.now() : old.edited }; if (!(sameDay && (sameT || (!t && old.dateOnly)))) { o.ts = ts; o.dateOnly = !t; } }
  const c = thClean(o); if (old) TH.events = TH.events.map(x => x.id === old.id ? c : x); else TH.events = TH.events.concat([c]).slice(-TH_MAX);
  TH.open = c.id; await thPersist(); closeSheet(); render(); toast(old ? 'Evento atualizado.' : 'Evento registrado.');
});

/* ---------- cliques ---------- */
document.addEventListener('click', async ev => {
  const el = ev.target.closest('[data-act^="th-"]'); if (!el) return; const a = el.dataset.act, id = el.dataset.id;
  try {
    if (a === 'th-open') { TH.open = TH.open === id ? null : id; const l = $('#th-list'); if (l) { l.innerHTML = thListHTML(); const c = l.querySelector(`.th-ev[data-id="${CSS.escape(id)}"]`); if (c && TH.open) c.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } }
    else if (a === 'th-kind') { TH.f.kind = el.dataset.k; TH.shown = 25; render(); }
    else if (a === 'th-range') { TH.f.range = el.dataset.k; TH.shown = 25; render(); }
    else if (a === 'th-more') { TH.shown += 25; const l = $('#th-list'); if (l) l.innerHTML = thListHTML(); }
    else if (a === 'th-top') { TH.f = { kind: '', range: 'all', from: '', to: '' }; TH.shown = 25; TH.open = null; render(); window.scrollTo({ top: 0 }); }
    else if (a === 'th-days') { TH.days = +el.dataset.d; const l = $('#th-list'); if (l) l.innerHTML = thListHTML(); }
    else if (a === 'th-new') openSheet(thForm(null));
    else if (a === 'th-edit') { const e = TH.events.find(x => x.id === id); if (e) openSheet(thForm(e)); }
    else if (a === 'th-del') {
      if (el.dataset.ask !== '1') { el.dataset.ask = '1'; el.textContent = 'Toque de novo para excluir'; setTimeout(() => { if (el.isConnected) { el.dataset.ask = ''; el.textContent = 'Excluir evento'; } }, 4000); return; }
      TH.events = TH.events.filter(x => x.id !== id); TH.open = null; await thPersist(); render(); toast('Evento excluído da linha do tempo. O tratamento atual não foi alterado.');
    }
  } catch (err) { console.error(err); toast('Algo deu errado: ' + (err && err.message || err)); }
});
document.addEventListener('change', ev => {
  const t = ev.target; if (!t.dataset) return;
  if (t.dataset.thF) { TH.f[t.dataset.thF] = t.value; TH.shown = 25; const l = $('#th-list'); if (l) l.innerHTML = thListHTML(); const c = $('#th-count'); if (c) { const v = thVisible(); c.textContent = v.list.length + ' de ' + v.all.length + (v.all.length === 1 ? ' evento' : ' eventos'); } }
  else if (t.dataset.thJump !== undefined && t.value) {
    const list = thVisible().list, i = list.findIndex(e => thMonthKey(e) === t.value); if (i >= TH.shown) TH.shown = i + 25;
    const l = $('#th-list'); if (l) l.innerHTML = thListHTML(); const m = document.getElementById('th-m-' + t.value); if (m) m.scrollIntoView({ block: 'start', behavior: 'smooth' }); t.value = '';
  }
});
