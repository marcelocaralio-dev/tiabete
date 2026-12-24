/* ================= Histórico de insulinas · telas ================= (núcleo: inshist-core.js)
   Abas: Por insulina · Comparar · Horários 30 dias (a tela anterior, mantida). Só registra e descreve: não recomenda troca nem dose,
   e não toca no cálculo de bolus. Tudo vem de Meu tratamento, da linha do tempo terapêutica e dos registros. */
const HX = { tab: 'ins', sel: '', range: 'all', from: '', to: '', open: null, secs: { alt: true }, cmp: null };
const HX_TABS = [['ins', 'Por insulina'], ['cmp', 'Comparar'], ['hor', 'Horários']];
const HX_GROUPS = [['now', 'Em utilização'], ['paused', 'Suspensas'], ['past', 'Utilizadas anteriormente'], ['name', 'Registradas só pelo nome'], ['tbd', 'A confirmar']];
const hxHorarios = VIEWS.insulinas;
const hxD = ts => fmtDate(hxIso(ts));
const hxEvents = () => thTimeline(TH.events, S.schemes, isoDate(new Date()), isEx);
const hxData = () => hxModel({ plan: S.plan, events: hxEvents(), inslog: S.inslog, now: Date.now(), isEx });
function hxRange() {
  if (HX.range === 'all') return { from: null, to: null };
  if (HX.range === 'custom') { const a = thDateOk(HX.from) ? thMk(HX.from, '00:00') : null; return { from: a, to: thDateOk(HX.to) ? addDays(thMk(HX.to, '00:00'), 1) : null }; }
  return { from: hxSod(addDays(Date.now(), -(+HX.range - 1))), to: null };
}
const hxCut = (rg, ts) => (rg.from == null || ts >= rg.from) && (rg.to == null || ts < rg.to);
/* recorte de uma insulina pelo período escolhido */
function hxView1(p, rg) {
  const segs = hxClip(p.segments, rg.from, rg.to);
  return { segs, logs: p.logs.filter(r => hxCut(rg, r.ts)), events: p.events.filter(e => rg.from == null && rg.to == null ? true : e.ts != null && hxCut(rg, e.ts)),
    g: hxGlyc(segs, thRecs(), { vlow: LIM.vlow, low: LIM.low, vhigh: LIM.vhigh, high: highOf, bounds: p.bounds }) };
}
const hxIdent = p => { const i = p.item || {}; return [i.role ? trRoleTxt(i.role) : '', i.brand, i.ingredient, i.conc, i.pres, i.maker].filter(Boolean); };
const hxPerTxt = p => !p.start ? (p.end ? 'início não registrado → ' + hxD(p.end.ts) : 'Período não registrado') : `${hxD(p.start.ts)} → ${p.ongoing ? 'em uso' : p.end ? hxD(p.end.ts) : 'fim não registrado'}`;
function hxScale(list) { const a = list.flatMap(p => p.segments.map(s => s.from)); return a.length ? { a: Math.min(...a), b: Date.now() } : null; }
const hxBar = (segs, sc) => sc && segs.length ? `<span class="hx-bar" aria-hidden="true">${segs.map(s => `<i style="left:${((s.from - sc.a) / (sc.b - sc.a || 1) * 100).toFixed(2)}%;width:${Math.max(.8, (s.to - s.from) / (sc.b - sc.a || 1) * 100).toFixed(2)}%"></i>`).join('')}</span>` : '';
const hxKv = (l, v) => v === '' || v == null ? '' : `<div class="th-r"><span>${l}</span><b>${esc(v)}</b></div>`;
const hxEmpty = t => `<p class="hint hx-none">${t}</p>`;

/* ---------- gráfico de doses ---------- */
function hxDoseChart(d, steps, segs) {
  const sv = steps.flatMap(s => [s.from, s.to]).filter(v => v != null);
  if (d.points.length < 2 && !sv.length) return hxEmpty('O gráfico aparece com 2 aplicações com unidades, ou com uma alteração de dose registrada em Ui.');
  const times = d.points.map(p => p[0]).concat(steps.map(s => s.ts), segs.flatMap(s => [s.from, s.to])), a = Math.min(...times), b = Math.max(...times, a + 1);
  const max = Math.max(1, ...d.points.map(p => p[1]), ...sv) * 1.15, W = 340, H = 150, L = 30, R = 8, T = 8, B = 20;
  const X = t => (L + (t - a) / (b - a) * (W - L - R)).toFixed(1), Y = v => (H - B - v / max * (H - T - B)).toFixed(1);
  let s = [0, max / 2, max].map(v => `<line class="g" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 4}" y="${+Y(v) + 3}" text-anchor="end">${fn(v, 0)}</text>`).join('');
  steps.forEach((st, i) => {
    const prev = i ? steps[i - 1].ts : (segs.length ? segs[0].from : st.ts), next = i + 1 < steps.length ? steps[i + 1].ts : (segs.length ? segs[segs.length - 1].to : st.ts);
    s += `<line class="ch" x1="${X(st.ts)}" x2="${X(st.ts)}" y1="${T}" y2="${H - B}"/>`;
    if (!i && st.from != null) s += `<line class="st" x1="${X(Math.min(prev, st.ts))}" x2="${X(st.ts)}" y1="${Y(st.from)}" y2="${Y(st.from)}"/>`;
    if (st.to != null) s += `<line class="st" x1="${X(st.ts)}" x2="${X(Math.max(next, st.ts))}" y1="${Y(st.to)}" y2="${Y(st.to)}"/>`;
  });
  s += d.points.map(p => `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="2.8"/>`).join('');
  s += `<text x="${L}" y="${H - 5}">${fmtDM(a)}/${String(new Date(a).getFullYear()).slice(2)}</text><text x="${W - R}" y="${H - 5}" text-anchor="end">${fmtDM(b)}/${String(new Date(b).getFullYear()).slice(2)}</text>`;
  return `<svg class="hx-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolução da dose: ${d.points.length} aplicações com unidades e ${steps.length} alterações de dose cadastrada">${s}</svg><p class="hint hx-leg">● aplicação registrada (Ui, cada uma) · linha tracejada: dose cadastrada · linha vertical: alteração de dose</p>`;
}
function hxDist(g) {
  const k = [['vlow', `< ${LIM.vlow}`], ['low', `${LIM.vlow}–${LIM.low - 1}`], ['ok', 'na faixa'], ['high', 'acima da meta'], ['vhigh', `> ${LIM.vhigh}`]];
  return `<div class="hx-dist" aria-hidden="true">${k.map(([c]) => g.dist[c] ? `<i class="${c}" style="flex:${g.dist[c]}"></i>` : '').join('')}</div><div class="hx-dl">${k.map(([c, l]) => `<span><i class="${c}"></i>${l}: <b class="num">${g.dist[c]}</b> (${fn(g.dist[c] / g.n * 100, 0)}%)</span>`).join('')}</div>`;
}
const hxStats = g => hxKv('Medições', g.n) + hxKv('Dias com medição', `${g.measured} de ${g.days}`) + hxKv('Medições por dia do período', g.perDay != null ? fn(g.perDay, 1) : '') + hxKv('Média', g.n ? fm(g.mean) + ' mg/dL' : '') + hxKv('Mediana', g.n ? fm(g.median) + ' mg/dL' : '') + hxKv('Menor – maior', g.n ? f0(g.min) + ' – ' + f0(g.max) : '') + hxKv(`Hipoglicemias (< ${LIM.low})`, g.n ? g.hypo : '') + hxKv('Hiperglicemias (acima da meta)', g.n ? g.hyper : '');
const hxMeas = (t, a) => a.length ? `<div class="th-gs"><h4>${t}</h4>${a.map(r => `<div class="th-r"><span class="num">${fmtDM(r.ts)}${r.noTime ? '' : ' ' + HM(r.ts)}</span><b class="num">${f0(r.glucose)}</b></div>`).join('')}</div>` : '';

/* ---------- seções do detalhe ---------- */
function hxEventLi(e, p) {
  const stored = e.origin !== 'scheme', rn = e.cat === 'swap' && e.field === 'name' && e.itemId;
  return `<li class="th-c-${e.cat}"><span class="hx-dt num">${e.ts == null ? 'Sem data' : e.dateOnly ? hxD(e.ts) : hxD(e.ts) + ' · ' + HM(e.ts)}${hxHas(e, 'informado') ? ' · data informada' : ''}</span><b>${esc(thDesc(e))}</b>${e.note ? `<span class="hx-note">${esc(e.note)}</span>` : ''}${stored ? `<span class="hx-ea"><button class="btn sm" data-act="th-edit" data-id="${esc(e.id)}">Corrigir data ou nota</button>${rn ? `<button class="btn sm" data-act="hx-same" data-id="${esc(e.id)}">${hxHas(e, 'mesma') ? 'Separar históricos' : 'Foi só correção do nome'}</button>` : ''}</span>` : ''}</li>`;
}
function hxSec(k, title, sub, body) { return `<details class="hx-sec" data-hx-sec="${k}" ${HX.secs[k] ? 'open' : ''}><summary><b>${title}</b><small>${sub}</small></summary><div>${body}</div></details>`; }
function hxDetail(p, v) {
  const i = p.item, d = hxDoses(v.logs), steps = hxSteps(v.events), g = v.g, ev = v.events.slice().reverse();
  let h = '';
  h += hxSec('alt', 'Alterações', `${ev.length} no histórico`, ev.length ? `<ol class="hx-tl">${ev.map(e => hxEventLi(e, p)).join('')}</ol><p class="hint">São os mesmos eventos da linha do tempo terapêutica. Para excluir um, use a linha do tempo.</p>` : hxEmpty('Nenhuma alteração registrada neste período.'));
  const recent = v.logs.slice(-10).reverse();
  h += hxSec('dose', 'Doses', d.withUnits ? `média ${fn(d.mean, 1)} Ui em ${d.withUnits}` : `${d.n} aplicações`, hxKv('Dose cadastrada hoje', i && p.status !== 'past' ? i.dose : '') + hxKv('Aplicações registradas', d.n) + hxKv('Com unidades informadas', d.withUnits) + hxKv('Menor – maior por aplicação', d.withUnits ? fn(d.min, 1) + ' – ' + fn(d.max, 1) + ' Ui' : '') + hxDoseChart(d, steps, v.segs)
    + (recent.length ? `<p class="hx-h">Últimas aplicações</p><div class="hx-logs">${recent.map(r => `<button class="btn sm" data-act="ins-log-edit" data-id="${esc(r.id)}">${fmtDM(r.ts)} ${HM(r.ts)} · ${r.units != null ? fU(r.units) : 'sem Ui'}</button>`).join('')}</div>` : ''));
  const tm = hxTimes(v.logs), plan = i ? trTimes(i) : [];
  h += hxSec('time', 'Horários', plan.length ? plan.join(' · ') : 'sem horário cadastrado', hxKv(p.status === 'now' ? 'Cadastrados' : 'Últimos cadastrados', plan.join(' · ')) + (i && i.days && i.days.length ? hxKv('Dias', plDaysTxt(i)) : '') + (tm.length ? '<p class="hx-h">Horários em que as aplicações foram registradas</p>' + tm.map(t => hxKv(t.label, `${t.n}× · ${hhmm(t.min)}${t.max !== t.min ? ' a ' + hhmm(t.max) : ''}`)).join('') : hxEmpty('Nenhuma aplicação registrada neste período.')));
  const first = v.segs.length ? v.segs[0].from : null, last = v.segs.length ? v.segs[v.segs.length - 1].to : null, recs = thRecs();
  const bef = first == null ? [] : recs.filter(r => r.ts < first && r.ts >= addDays(first, -7)).slice(-5), aft = last == null || (p.ongoing && HX.range !== 'custom') ? [] : recs.filter(r => r.ts >= last && r.ts < addDays(last, 7)).slice(0, 5);
  h += hxSec('gly', 'Glicemia no período', g.n ? `${g.n} medições · média ${f0(g.mean)}` : 'sem medições', (g.n ? hxStats(g) + hxDist(g) : hxEmpty(p.start ? 'Nenhuma medição registrada nos trechos de uso deste período.' : 'Sem data de início registrada: informe em “Editar identificação e datas” para ver as medições do período.'))
    + (g.few && g.n ? '<p class="hint th-warn">Menos de 20 medições: leia com cautela.</p>' : '')
    + (g.n || bef.length || aft.length ? `<details class="th-more"><summary>Ver medições próximas</summary><div class="th-g2">${hxMeas('Até 7 dias antes', bef)}${hxMeas('Últimas no período', g.list.slice(-8))}${hxMeas('Até 7 dias depois', aft)}</div></details>` : '')
    + '<p class="hint">São medições pontuais: as porcentagens são das medições, não do tempo em faixa. Nada é estimado entre elas, e outras insulinas, alimentação e rotina também influenciam. Dias de troca, suspensão ou retomada sem horário ficam de fora.</p>');
  const bi = p.item || {};
  h += hxSec('id', 'Identificação e observações', hxIdent(p).length ? hxIdent(p).join(' · ') : 'não informada', p.item ? hxKv('Nome no cadastro', p.name) + hxKv('Nome comercial', bi.brand || 'não informado') + hxKv('Princípio ativo', bi.ingredient || 'não informado') + hxKv('Tipo ou classificação', bi.role ? trRoleTxt(bi.role) : 'não informado') + hxKv('Concentração', bi.conc || 'não informada') + hxKv('Apresentação', bi.pres || 'não informada') + hxKv('Data de início', thDateOk(bi.start) && p.k === 0 ? fmtDate(bi.start) : 'não informada') + hxKv('Data de encerramento', thDateOk(bi.end) ? fmtDate(bi.end) : 'não informada') + hxKv('Observações', bi.notes) : hxEmpty(p.onlyName ? (p.ambiguous ? 'Há mais de uma insulina com este nome: estes registros ficam separados para não misturar históricos.' : 'Não há cadastro com este nome; só existem os registros.') : 'Os dados do cadastro atual não se aplicam a este nome anterior.'));
  const ux = (S.events || []).filter(e => { const t = thDateOk(e.date) ? thMk(e.date, '12:00') : null; return t != null && v.segs.some(s => t >= hxSod(s.from) && t < s.to); });
  const sch = hxEvents().filter(e => e.cat === 'scheme' && (e.det || []).some(x => /Insulina/.test(x[0]) && hxNorm(x[1]) === hxNorm(p.name)) && (e.ts == null || hxCut(hxRange(), e.ts)));
  if (ux.length || sch.length) h += hxSec('ev', 'Eventos relacionados', `${ux.length + sch.length}`, ux.slice(-15).reverse().map(e => hxKv(fmtDate(e.date), e.text)).join('') + sch.map(e => hxKv(e.ts == null ? 'Sem data' : hxD(e.ts), thDesc(e))).join('') + '<p class="hint">Eventos que você anotou no período e esquemas que citam este nome. Estar no mesmo período não indica relação.</p>');
  const real = p.item && !p.archived;
  h += `<div class="hx-acts">${real && !bi.sug ? `<button class="btn pri full" data-act="hx-chg" data-id="${esc(p.itemId)}">Registrar alteração</button>` : ''}${real ? `<button class="btn sm" data-act="hx-ident" data-id="${esc(p.itemId)}">Editar identificação e datas</button>` : ''}<button class="btn sm" data-act="go" data-r="linhatempo">Linha do tempo</button></div>`;
  return h;
}
function hxCard(p, sc, rg) {
  const open = HX.open === p.key, v = hxView1(p, rg), days = hxDaySet(v.segs).size, ch = hxChanges(v.events).length;
  return `<article class="hx-card hx-st-${p.status}" data-key="${esc(p.key)}"><button type="button" class="hx-sum" data-act="hx-open" data-k="${esc(p.key)}" aria-expanded="${open}"><span class="hx-top"><b>${esc(p.name || 'Insulina sem nome')}</b><span class="hx-badge">${p.statusTxt}</span></span>
    ${hxIdent(p).length ? `<span class="hx-id">${esc(hxIdent(p).join(' · '))}</span>` : ''}<span class="hx-per num">${hxPerTxt(p)}${days ? ` · ${days} ${days === 1 ? 'dia' : 'dias'}${HX.range === 'all' ? '' : ' no filtro'}` : ''}</span>${p.start ? `<span class="hx-src">Início: ${p.start.src}${p.end ? ' · fim: ' + p.end.src : ''}</span>` : ''}${hxBar(v.segs, sc)}
    <span class="hx-meta"><span class="tag">${v.logs.length} ${v.logs.length === 1 ? 'aplicação' : 'aplicações'}</span><span class="tag">${ch} ${ch === 1 ? 'alteração' : 'alterações'}</span>${p.item && p.item.dose && p.status !== 'past' ? `<span class="tag">${esc(p.item.dose)}</span>` : ''}</span></button>
    ${open ? `<div class="hx-det">${hxDetail(p, v)}</div>` : ''}</article>`;
}
function hxListHTML(m) {
  const rg = hxRange(), sc = hxScale(m.entries), filtered = HX.range !== 'all';
  const list = m.entries.filter(p => (!HX.sel || p.key === HX.sel) && (!filtered || hxClip(p.segments, rg.from, rg.to).length || p.logs.some(r => hxCut(rg, r.ts)) || p.events.some(e => e.ts != null && hxCut(rg, e.ts))));
  if (!m.entries.length) return `<div class="card">${emptyBlock('Nenhuma insulina ainda', 'Cadastre em Meu tratamento a insulina que você usa, ou registre uma insulina anterior.')}</div>`;
  let h = HX_GROUPS.map(([k, t]) => { const l = list.filter(p => p.status === k); return l.length ? `<h3 class="hx-g">${t}<small>${l.length}</small></h3>${l.map(p => hxCard(p, sc, rg)).join('')}` : ''; }).join('');
  if (!h) h = `<div class="card">${emptyBlock('Nada neste filtro', 'Mude a insulina ou o período.')}</div>`;
  const u = m.unidentified.filter(r => hxCut(rg, r.ts));
  if (u.length && !HX.sel) h += `<details class="hx-sec hx-un" data-hx-sec="un" ${HX.secs.un ? 'open' : ''}><summary><b>Aplicações sem identificação da insulina</b><small>${u.length}</small></summary><div><p class="hint">Registros antigos que não dizem qual insulina foi usada. Ficam à parte: o app não adivinha.</p><div class="hx-logs">${u.slice(-30).reverse().map(r => `<button class="btn sm" data-act="ins-log-edit" data-id="${esc(r.id)}">${fmtDM(r.ts)} ${HM(r.ts)} · ${esc(insName(r))}${r.units != null ? ' · ' + fU(r.units) : ''}</button>`).join('')}</div></div></details>`;
  return h;
}

/* ---------- comparação ---------- */
function hxCmpHTML(m) {
  const rg = hxRange(), able = m.entries.filter(p => p.segments.length);
  if (able.length < 2) return `<div class="card">${emptyBlock('Ainda não há o que comparar', 'A comparação aparece quando duas ou mais insulinas tiverem período de uso registrado.')}</div>`;
  const keys = (HX.cmp || able.slice(0, 4).map(p => p.key)).filter(k => able.some(p => p.key === k));
  let h = `<div class="th-chips hx-pick" role="group" aria-label="Insulinas comparadas">${able.map(p => `<button type="button" class="th-chip${keys.includes(p.key) ? ' on' : ''}" aria-pressed="${keys.includes(p.key)}" data-act="hx-pick" data-k="${esc(p.key)}">${esc(p.name || 'Sem nome')}${p.status === 'past' ? ' (anterior)' : ''}</button>`).join('')}</div>`;
  const rows = able.filter(p => keys.includes(p.key)).sort((a, b) => a.segments[0].from - b.segments[0].from).map(p => ({ p, v: hxView1(p, rg) }));
  if (rows.length < 2) return h + '<p class="hint">Escolha ao menos duas insulinas.</p>';
  const withUse = rows.filter(r => r.v.segs.length), sc = hxScale(withUse.map(r => ({ segments: r.v.segs })));
  h += `<div class="card"><p class="hx-h" style="margin-top:0">Períodos em ordem cronológica</p>${rows.map(r => `<div class="hx-gantt"><span>${esc(r.p.name)}</span>${r.v.segs.length ? hxBar(r.v.segs, sc) : '<small class="dim">sem uso no filtro</small>'}</div>`).join('')}${sc ? `<div class="th-strip-l"><span>${hxD(sc.a)}</span><span>hoje</span></div>` : ''}</div>`;
  const w = [], days = withUse.map(r => r.v.g.days), ns = rows.map(r => r.v.g.n);
  if (days.length > 1 && Math.min(...days) !== Math.max(...days)) w.push(`Os períodos têm durações diferentes: de ${Math.min(...days)} a ${Math.max(...days)} dias.`);
  if (Math.min(...ns) !== Math.max(...ns)) w.push(`A quantidade de medições é diferente: de ${Math.min(...ns)} a ${Math.max(...ns)}.`);
  rows.forEach((a, i) => rows.slice(i + 1).forEach(b => { const n = hxOverlap(a.v.segs, b.v.segs); if (n) w.push(`${a.p.name} e ${b.p.name} têm ${n} ${n === 1 ? 'dia' : 'dias'} em comum: as medições desses dias entram nas duas.`); }));
  if (rows.some(r => r.v.g.few || r.v.g.short)) w.push('Há período curto (menos de 14 dias) ou com menos de 20 medições.');
  h += `<div class="hx-warn" role="note">${w.map(t => `<p>${esc(t)}</p>`).join('')}<p><b>Comparação apenas descritiva.</b> Ela não mostra que uma insulina foi mais eficaz nem que causou algum resultado.</p></div>`;
  h += `<div class="hx-cg">${rows.map(({ p, v }) => { const g = v.g, d = hxDoses(v.logs), ch = hxChanges(v.events), st = hxSteps(v.events); return `<div class="card hx-st-${p.status}"><span class="hx-top"><b>${esc(p.name)}</b><span class="hx-badge">${p.statusTxt}</span></span>${hxKv('Período', hxPerTxt(p))}${hxKv('Dias de uso considerados', g.days)}${hxKv('Aplicações registradas', d.n)}${hxKv('Dose média por aplicação', d.withUnits ? fn(d.mean, 1) + ' Ui (' + fn(d.min, 1) + '–' + fn(d.max, 1) + ')' : 'sem unidades')}${hxKv('Alterações registradas', ch.length)}${hxKv('Alterações de dose', st.length)}${hxStats(g)}${g.n ? hxKv('% das medições: baixas / acima', fn(g.hypo / g.n * 100, 0) + '% / ' + fn(g.hyper / g.n * 100, 0) + '%') + hxDist(g) : ''}</div>`; }).join('')}</div>`;
  const all = rows.flatMap(r => hxChanges(r.v.events)).filter((e, i, a) => a.findIndex(x => x.id === e.id) === i && e.ts != null).sort((a, b) => a.ts - b.ts);
  if (all.length) h += `<details class="hx-sec" data-hx-sec="cmpev" ${HX.secs.cmpev ? 'open' : ''}><summary><b>Alterações realizadas</b><small>${all.length}</small></summary><div><ol class="hx-tl">${all.map(e => `<li class="th-c-${e.cat}"><span class="hx-dt num">${hxD(e.ts)}</span><b>${esc(thDesc(e))}</b></li>`).join('')}</ol></div></details>`;
  return h;
}

/* ---------- tela ---------- */
function hxRedraw() { const b = document.getElementById('hx-body'); if (!b) return render(); const m = hxData(); b.innerHTML = HX.tab === 'cmp' ? hxCmpHTML(m) : hxListHTML(m); }
function viewHistIns() {
  const tabs = `<div class="th-chips hx-tabs" role="group" aria-label="Visão do histórico">${HX_TABS.map(([k, l]) => `<button type="button" class="th-chip${HX.tab === k ? ' on' : ''}" aria-pressed="${HX.tab === k}" data-act="hx-tab" data-k="${k}">${l}</button>`).join('')}</div>`;
  if (HX.tab === 'hor') return tabs + hxHorarios();
  const m = hxData(); if (HX.sel && !m.entries.some(p => p.key === HX.sel)) HX.sel = '';
  let h = banners() + tabs + `<div class="th-tools">${HX.tab === 'ins' ? `<select class="in" data-hx-f="sel" aria-label="Filtrar por insulina"><option value="">Todas as insulinas</option>${m.entries.map(p => `<option value="${esc(p.key)}" ${HX.sel === p.key ? 'selected' : ''}>${esc(p.name || 'Sem nome')} · ${p.statusTxt.toLowerCase()}</option>`).join('')}</select>` : ''}<div class="th-chips" role="group" aria-label="Período">${TH_RANGES.map(([k, l]) => `<button type="button" class="th-chip${HX.range === k ? ' on' : ''}" aria-pressed="${HX.range === k}" data-act="hx-range" data-k="${k}">${l}</button>`).join('')}</div>
    ${HX.range === 'custom' ? `<div class="form-grid th-dates"><div class="field"><label class="fl" for="hx-f1">De</label><input class="in" type="date" id="hx-f1" data-hx-f="from" value="${esc(HX.from)}"></div><div class="field"><label class="fl" for="hx-f2">Até</label><input class="in" type="date" id="hx-f2" data-hx-f="to" value="${esc(HX.to)}"></div></div>` : ''}</div>`;
  h += `<div id="hx-body">${HX.tab === 'cmp' ? hxCmpHTML(m) : hxListHTML(m)}</div>`;
  h += `<div class="stack hx-foot"><button class="btn pri full" data-act="ins-log-new">Registrar dose passada</button><button class="btn full" data-act="go" data-r="esquemas">Cadastrar insulina em uso (Meu tratamento)</button><button class="btn full" data-act="hx-old">Registrar insulina usada antes</button><button class="btn full" data-act="go" data-r="linhatempo">Ver linha do tempo terapêutica</button><p class="hint">O app só registra e descreve. Não indica troca de insulina nem calcula ou sugere dose.</p></div>`;
  return h;
}
VIEWS.insulinas = viewHistIns;

/* ---------- formulários ---------- */
const hxField = (id, lb, v, extra, full) => `<div class="field${full ? ' full' : ''}"><label class="fl" for="${id}">${lb}</label><input class="in" id="${id}" value="${esc(v || '')}" autocomplete="off" ${extra || ''}></div>`;
const hxRoleSel = (id, v) => `<div class="field full"><label class="fl" for="${id}">Tipo ou classificação</label><select class="in" id="${id}">${(v ? '' : '<option value="">Não informado</option>')}${Object.keys(TR_ROLES).map(k => `<option value="${k}" ${v === k ? 'selected' : ''}>${TR_ROLES[k]}</option>`).join('')}</select></div>`;
const hxBtns = txt => `<p class="err" id="hx-err" role="alert"></p><div class="stack" style="margin-top:10px"><button class="btn pri full" type="submit">${txt}</button><button class="btn full" type="button" data-act="close">Cancelar</button></div></form>`;
function hxIdentForm(it) {
  const today = isoDate(new Date()), dt = `type="date" max="${today}"`;
  return `<h2>${it ? 'Identificação e datas' : 'Insulina usada antes'}</h2><p class="hint" style="margin:0 0 12px">Preencha só o que você souber e puder confirmar (rótulo, receita). ${it ? 'Informar o encerramento suspende os cartões e lembretes desta insulina.' : 'Ela entra no histórico como anterior, sem cartões nem lembretes.'}</p>
  <form id="hx-ident-form" data-id="${it ? esc(it.id) : ''}" novalidate><div class="form-grid">${it ? '' : hxField('hxi-name', 'Nome da insulina', '', 'maxlength="80"', true)}
  ${hxField('hxi-brand', 'Nome comercial', it && it.brand, 'maxlength="80"', true)}${hxField('hxi-ingredient', 'Princípio ativo', it && it.ingredient, 'maxlength="80"', true)}${hxRoleSel('hxi-role', it && it.role)}
  ${hxField('hxi-conc', 'Concentração', it && it.conc, 'maxlength="40" placeholder="como no rótulo"')}${hxField('hxi-pres', 'Apresentação', it && it.pres, 'maxlength="80" placeholder="caneta, frasco, refil…"')}
  ${hxField('hxi-start', 'Data de início', it && it.start, dt)}${hxField('hxi-end', 'Data de encerramento', it && it.end, dt)}
  <div class="field full"><label class="fl" for="hxi-notes">Observações</label><textarea class="in" id="hxi-notes" maxlength="200">${esc(it ? it.notes : '')}</textarea></div></div>${hxBtns('Salvar')}`;
}
const HX_TYPES = [['dose', 'Alteração de dose'], ['sched', 'Horário ou frequência'], ['subst', 'Substituição por outra insulina'], ['pause', 'Suspensão'], ['resume', 'Retomada'], ['end', 'Encerramento do uso']];
function hxChgForm(it) {
  const today = isoDate(new Date()), def = it.paused ? 'resume' : 'dose', times = trTimes(it), slots = Math.min(8, Math.max(3, times.length + 2));
  const others = (S.plan.insulin || []).filter(x => x.id !== it.id && !x.sug);
  const grp = (k, html) => `<div class="full hx-grp" data-hx-g="${k}" ${k === def ? '' : 'hidden'}>${html}</div>`;
  return `<h2>Registrar alteração</h2><p class="hint" style="margin:0 0 12px"><b>${esc(it.name || 'Insulina sem nome')}</b>. Registre o que foi orientado ou já aconteceu. O valor anterior continua no histórico.</p>
  <form id="hx-chg-form" data-id="${esc(it.id)}" novalidate><div class="form-grid">
  <div class="field full"><label class="fl" for="hxc-t">O que mudou</label><select class="in" id="hxc-t">${HX_TYPES.map(([k, l]) => `<option value="${k}" ${k === def ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
  ${grp('dose', `${hxKv('Dose cadastrada hoje', it.dose || 'não informada')}${hxField('hxc-dose', 'Nova dose', '', 'maxlength="120" placeholder="como a equipe indicou"', true)}<div data-hx-old hidden>${hxField('hxc-dold', 'Dose anterior', '', 'maxlength="120"', true)}</div>`)}
  ${grp('sched', `${hxKv('Cadastrado hoje', times.join(' · ') || 'sem horário fixo')}<span class="fl">Novos horários (deixe em branco o que não usar)</span><div class="hx-times">${Array.from({ length: slots }, (_, i) => `<input class="in hxc-time" type="time" aria-label="Horário ${i + 1}" value="${times[i] || ''}">`).join('')}</div><span class="fl">Dias da semana</span><div class="row" style="gap:6px;flex-wrap:wrap">${PL_WD.map((w, d) => `<label class="bl-chk"><input type="checkbox" class="hxc-day" data-d="${d}" ${!it.days.length || it.days.includes(d) ? 'checked' : ''}><span>${w}</span></label>`).join('')}</div>`)}
  ${grp('subst', `<div class="field"><label class="fl" for="hxc-to">Nova insulina</label><select class="in" id="hxc-to"><option value="">Digitar outra</option>${others.map(x => `<option value="${esc(x.id)}">${esc(x.name || 'Sem nome')}</option>`).join('')}</select></div><div class="form-grid hx-new">${hxField('hxc-name', 'Nome da nova insulina', '', 'maxlength="80"', true)}${hxRoleSel('hxc-role', '')}${hxField('hxc-ndose', 'Dose (opcional)', '', 'maxlength="120"', true)}</div><p class="hint">A insulina atual fica no histórico como substituída. Horários e lembretes da nova você define em Meu tratamento.</p>`)}
  ${hxField('hxc-d', 'Data', today, `type="date" max="${today}"`)}${hxField('hxc-h', 'Hora (opcional)', '', 'type="time"')}
  <div class="field full"><label class="fl" for="hxc-note">Observação (opcional)</label><textarea class="in" id="hxc-note" maxlength="300"></textarea></div></div>
  <label class="al-l pl-sw"><input type="checkbox" class="swt" role="switch" id="hxc-apply" checked><span><b>Aplicar ao tratamento atual</b><small>Desligue para anotar uma mudança antiga só no histórico, sem alterar cartões, doses ou lembretes de hoje.</small></span></label>${hxBtns('Registrar')}`;
}
async function hxSaveIdent(form) {
  const id = form.dataset.id, it = id ? (S.plan.insulin || []).find(x => x.id === id) : null, err = m => { $('#hx-err').textContent = m; };
  if (id && !it) return err('Esta insulina não está mais no cadastro.');
  const val = k => ($('#hxi-' + k).value || '').trim(), today = isoDate(new Date()), start = val('start'), end = val('end'), name = it ? it.name : val('name');
  if (!it && name.length < 2) return err('Informe o nome da insulina.');
  if ([start, end].some(d => d && (!thDateOk(d) || d > today))) return err('Use datas válidas, até hoje.');
  if (start && end && end < start) return err('O encerramento não pode ser antes do início.');
  const data = { brand: val('brand'), ingredient: val('ingredient'), role: val('role'), conc: val('conc'), pres: val('pres'), start, end, notes: val('notes') };
  if (it && ['brand', 'ingredient', 'role', 'conc', 'pres'].some(k => (it[k] || '') !== data[k])) { data.identAt = Date.now(); if ((it.brand || '') !== data.brand) { const pr = insCadProduct(data.brand); data.maker = pr ? pr.f : ''; } }
  if (it) { const newEnd = end && !it.end, hadEnd = !!it.end; Object.assign(it, data); if (end) it.paused = true; else if (hadEnd) it.paused = false; plLog((newEnd ? 'Encerrou: ' : 'Atualizou a identificação de: ') + (name || 'item')); }
  else { const n = plItem0({ ...data, name, times: [], alarm: false, paused: true }); S.plan.insulin.push(n); plLog('Cadastrou insulina anterior: ' + name); HX.open = 'i:' + n.id; HX.tab = 'ins'; HX.sel = ''; HX.range = 'all'; }
  await plSave(); closeSheet(); render(); toast(it ? (end ? 'Salvo. A insulina está encerrada e o histórico foi mantido.' : 'Identificação salva.') : 'Insulina anterior registrada no histórico.');
}
async function hxSaveChange(form) {
  const id = form.dataset.id, it = (S.plan.insulin || []).find(x => x.id === id), err = m => { $('#hx-err').textContent = m; };
  if (!it) return err('Esta insulina não está mais no cadastro.');
  const type = $('#hxc-t').value, d = $('#hxc-d').value, t = $('#hxc-h').value, apply = $('#hxc-apply').checked, note = $('#hxc-note').value.trim().slice(0, 300), today = isoDate(new Date());
  if (!thDateOk(d) || d > today) return err('Informe uma data até hoje.');
  const ts = thMk(d, t || '00:00'); if (ts > Date.now() + 60000) return err('Esse horário ainda não chegou.');
  const cats = { dose: ['dose'], sched: ['schedule', 'freq'], subst: ['pause', 'resume', 'end', 'swap'], pause: ['pause', 'resume', 'end'], resume: ['pause', 'resume', 'end'], end: ['pause', 'resume', 'end'] }[type];
  if (apply) {
    const later = TH.events.filter(e => (e.itemId === id || e.ref === id) && (cats.includes(e.cat) || (cats.includes('pause') && e.field === 'subst')) && e.ts && (t ? e.ts > ts : thIso(e.ts) > d)).sort((a, b) => b.ts - a.ts)[0];
    if (later) return err(`Há uma alteração mais recente (${hxD(later.ts)}). Para registrar esta data, desligue “Aplicar ao tratamento atual”.`);
  }
  const dose = $('#hxc-dose').value.trim().slice(0, 120), times = [...new Set([...document.querySelectorAll('.hxc-time')].map(x => x.value).filter(plTime))].sort(), days = [...document.querySelectorAll('.hxc-day')].filter(x => x.checked).map(x => +x.dataset.d);
  const toId = $('#hxc-to').value, target = toId ? (S.plan.insulin || []).find(x => x.id === toId) : null, newName = target ? target.name : $('#hxc-name').value.trim().slice(0, 80);
  if (type === 'dose' && !dose) return err('Informe a nova dose.');
  if (type === 'sched' && !days.length) return err('Marque pelo menos um dia.');
  if (type === 'subst' && (!newName || newName.length < 2)) return err('Informe a nova insulina.');
  if (type === 'subst' && !target && hxNorm(newName) === hxNorm(it.name)) return err('A nova insulina precisa ter outro nome.');
  if (it.start && d < it.start) return err('A data é anterior ao início informado desta insulina.');
  const daysV = days.length === 7 ? [] : days, schedTxt = () => thSchedTxt({ times, days: daysV.join(',') });
  if (apply) {
    const meta = { ids: [id], ts, dateOnly: !t, note };
    if (type === 'dose') { if (dose === it.dose) return err('A nova dose é igual à cadastrada.'); it.dose = dose; }
    else if (type === 'sched') { if (times.join() === trTimes(it).join() && daysV.join() === (it.days || []).join()) return err('Nada mudou nos horários.'); it.times = times; it.days = daysV; it.guess = []; it.off = (it.off || []).filter(x => times.includes(x)); if (!times.length) it.alarm = false; }
    else if (type === 'pause') { if (it.paused) return err('Esta insulina já está suspensa ou encerrada.'); it.paused = true; }
    else if (type === 'resume') { if (!it.paused) return err('Esta insulina já está em uso.'); it.paused = false; it.end = ''; }
    else if (type === 'end') { if (it.end) return err('Esta insulina já tem data de encerramento.'); it.end = d; it.paused = true; }
    else {
      if (it.end) return err('Esta insulina já está encerrada. Para anotar a troca, desligue “Aplicar ao tratamento atual”.');
      it.end = d; it.paused = true; let n = target;
      if (n) { n.paused = false; n.end = ''; }
      else { n = plItem0({ name: newName, role: $('#hxc-role').value || 'outra', dose: $('#hxc-ndose').value.trim(), times: [], alarm: false, start: d }); S.plan.insulin.push(n); if (!S.plan.types.includes('insulina')) S.plan.types.push('insulina'); }
      meta.ids.push(n.id); meta.subst = { oldId: id, newId: n.id, from: it.name, to: n.name };
    }
    plLog((HX_TYPES.find(x => x[0] === type) || [])[1] + ': ' + (it.name || 'item'));
    await plSave(meta);
  } else {
    const cat = { sched: 'schedule', subst: 'swap' }[type] || type, o = { id: uid(), ts, dateOnly: !t, cat, itemId: id, sec: 'insulin', groups: ['insulin'], name: it.name, note, origin: 'manual', flags: ['informado'] };
    if (type === 'dose') Object.assign(o, { from: $('#hxc-dold').value.trim(), to: dose });
    if (type === 'sched') o.to = schedTxt();
    if (type === 'subst') Object.assign(o, { field: 'subst', from: it.name, to: newName, ref: target ? target.id : '' });
    TH.events = TH.events.concat([thClean(o)]).slice(-TH_MAX); await thPersist();
  }
  closeSheet(); render(); toast(apply ? 'Alteração registrada no histórico e na linha do tempo.' : 'Anotado só no histórico. O tratamento atual não mudou.');
}
let hxBusy = false;
document.addEventListener('submit', async e => {
  const f = e.target; if (f.id !== 'hx-ident-form' && f.id !== 'hx-chg-form') return; e.preventDefault(); if (hxBusy) return; hxBusy = true;
  try { await (f.id === 'hx-ident-form' ? hxSaveIdent(f) : hxSaveChange(f)); } catch (x) { console.error(x); toast('Não foi possível salvar: ' + (x && x.message || x)); } finally { hxBusy = false; }
});
document.addEventListener('click', async ev => {
  const el = ev.target.closest('[data-act^="hx-"]'); if (!el) return; const a = el.dataset.act, k = el.dataset.k, id = el.dataset.id;
  try {
    if (a === 'hx-tab') { HX.tab = k; render(); }
    else if (a === 'hx-range') { HX.range = k; render(); }
    else if (a === 'hx-open') { HX.open = HX.open === k ? null : k; hxRedraw(); const c = document.querySelector(`.hx-card[data-key="${CSS.escape(k)}"]`); if (c) c.scrollIntoView({ block: 'nearest' }); }
    else if (a === 'hx-pick') { const m = hxData(), cur = HX.cmp || m.entries.filter(p => p.segments.length).slice(0, 4).map(p => p.key); HX.cmp = cur.includes(k) ? cur.filter(x => x !== k) : cur.concat([k]); hxRedraw(); }
    else if (a === 'hx-goto') { HX.tab = 'ins'; HX.range = 'all'; HX.sel = ''; HX.open = 'i:' + id; go('insulinas'); }
    else if (a === 'hx-old') openSheet(hxIdentForm(null));
    else if (a === 'hx-ident' || a === 'hx-chg') { const it = (S.plan.insulin || []).find(x => x.id === id); if (it) openSheet(a === 'hx-ident' ? hxIdentForm(it) : hxChgForm(it)); }
    else if (a === 'hx-same') { const e = TH.events.find(x => x.id === id); if (!e) return; const on = !hxHas(e, 'mesma'); e.flags = on ? e.flags.concat(['mesma']) : e.flags.filter(f => f !== 'mesma'); HX.open = 'i:' + e.itemId; await thPersist(); render(); toast(on ? 'Históricos unidos como a mesma insulina.' : 'Históricos separados por nome.'); }
  } catch (err) { console.error(err); toast('Algo deu errado: ' + (err && err.message || err)); }
});
document.addEventListener('change', ev => {
  const t = ev.target; if (!t || !t.dataset) return;
  if (t.dataset.hxF) { HX[t.dataset.hxF] = t.value; hxRedraw(); }
  else if (t.id === 'hxc-t') document.querySelectorAll('[data-hx-g]').forEach(g => { g.hidden = g.dataset.hxG !== t.value; });
  else if (t.id === 'hxc-apply') { const o = document.querySelector('[data-hx-old]'); if (o) o.hidden = t.checked; }
  else if (t.id === 'hxc-to') { const n = document.querySelector('.hx-new'); if (n) n.hidden = !!t.value; }
});
document.addEventListener('toggle', e => { const d = e.target; if (d.dataset && d.dataset.hxSec) HX.secs[d.dataset.hxSec] = d.open; }, true);
