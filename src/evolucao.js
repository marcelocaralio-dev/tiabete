/* ================= Tratamento e Evolução · card do Início e tela completa ================= (núcleo: evolucao-core.js)
   UM ÚNICO gráfico: curva das medições, faixa de referência, barras das aplicações e marcadores de alteração no MESMO eixo de tempo.
   Exclusivamente histórico: não classifica, não recomenda, não interpreta. */
const EV = { sel: null, mode: 'cont', days: 7, day: '', end: '', from: '', to: '', picked: null, full: false, scroll: null, sig: '', g: null, all: false };
const EV_DAY = 864e5, EV_MAX_DAYS = 365;
/* geometria do gráfico (px): área da glicemia, linha de base das aplicações, marcadores e eixo */
const EV_H = 372, EV_GT = 30, EV_GB = 214, EV_BASE = 322, EV_MKY = 337, EV_AXY = 362;
const evUI = u => fn(u, 1) + ' UI';
const EV_MODES = [['cont', 'Contínuo'], ['dia', 'Diário'], ['per', 'Períodos']];
const evSel = () => { if (EV.sel == null) { try { EV.sel = localStorage.getItem('tb-ev-sel') || 'all'; } catch (e) { EV.sel = 'all'; } } return EV.sel; };
const evDay0 = ts => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
const evWhen = ts => `${fmtDate(isoDate(new Date(ts)))} às ${HM(ts)}`;
const evSplitNow = () => evDay0(addDays(Date.now(), 1));

function evData() {
  const plan = S.plan, doses = evDoses(S.inslog, plan), intakes = evIntakes(plan), opts = evOptions(plan, doses, intakes);
  const sel = opts.some(o => o[0] === evSel()) ? evSel() : 'all';
  const all = typeof thTimeline === 'function' && typeof TH !== 'undefined' ? thTimeline(TH.events, S.schemes, isoDate(new Date()), isEx) : [];
  return { opts, sel, name: (opts.find(o => o[0] === sel) || opts[0])[1], pts: evPoints((S.records || []).filter(r => !isEx(r))), noTime: (S.records || []).filter(r => !isEx(r) && r.noTime).length,
    doses: doses.filter(d => evDoseIn(d, sel)), intakes: intakes.filter(d => evIntakeIn(d, sel)), events: evEvents(all, plan, sel) };
}
/* intervalo [a, b) escolhido: nunca vai além do que a pessoa selecionou */
function evWindow() {
  const tomorrow = evSplitNow();
  if (EV.mode === 'dia') { const a = EV.day ? mkTs(EV.day, '00:00') : evDay0(Date.now()); return { a, b: evDay0(addDays(a, 1)) }; }
  if (EV.mode === 'per' && EV.days === 0 && EV.from && EV.to && EV.from <= EV.to) { const a = mkTs(EV.from, '00:00'); return { a, b: Math.min(evDay0(addDays(mkTs(EV.to, '12:00'), 1)), evDay0(addDays(a, EV_MAX_DAYS))) }; }
  const b = EV.end ? evDay0(addDays(mkTs(EV.end, '12:00'), 1)) : tomorrow; return { a: evDay0(addDays(b, -(EV.days || 30))), b };
}
/* Períodos: cada item é um consolidado do dia (ou da semana, em intervalos longos), nunca uma medição individual */
function evAgg(D, a, b) {
  const step = (b - a) / EV_DAY > 45 ? 7 : 1, edges = [a];
  while (edges[edges.length - 1] < b) edges.push(Math.min(b, evDay0(addDays(edges[edges.length - 1], step))));
  return { step, list: evBuckets(D.pts, D.doses, D.intakes, edges) };
}
/* ---------- desenho ---------- */
function evYScale(pts, top = EV_GT, bottom = EV_GB) {
  const { lo, hi } = evRange(pts.map(p => p.glucose), LIM.low, LIM.high);
  return { lo, hi, y: g => evY(g, lo, hi, top, bottom) };
}
const evTicks = sc => [LIM.low, 100, 150, 200, 250, 300, 400, 500].filter(t => t > sc.lo && t <= sc.hi).reduce((l, t) => l.some(u => Math.abs(u - t) < (sc.hi - sc.lo) / 9) ? l : l.concat(t), []);
const evTone = p => p.glucose < LIM.low ? ' low' : p.glucose > highOf(p) ? ' high' : '';
const EV_ICON = {
  start: 'M-4 -5L5 0L-4 5Z', dose: 'M0 -6L6 0L0 6L-6 0Z', swap: 'M-5 -5H5V5H-5Z', pause: 'M-5 -5H-1V5H-5ZM1 -5H5V5H1Z', resume: 'M-5 -5L0 0L-5 5ZM0 -5L5 0L0 5Z', end: 'M-5 -2H5V2H-5Z', other: 'M0 -5A5 5 0 1 0 0.1 -5Z'
};
const evIcon = cat => EV_ICON[cat] || (cat === 'schedule' || cat === 'freq' || cat === 'type' ? EV_ICON.dose : EV_ICON.other);
const n1 = v => v.toFixed(1);

/* eixo do tempo: horas quando há largura, datas sempre na virada do dia */
function evTimeAxis(a, b, X, W, pxDay) {
  let g = '', t = '';
  const every = pxDay >= 280 ? (pxDay >= 960 ? 1 : 2) : pxDay >= 200 ? 6 : pxDay >= 140 ? 12 : 24, dstep = every < 24 ? 1 : Math.max(1, Math.ceil(56 / pxDay));
  for (let d = a, i = 0; d < b; d = evDay0(addDays(d, 1)), i++) {
    for (let h = 0; h < 24; h += every) {
      if (h === 0 && i % dstep) continue;
      const x = X(d + h * 3600e3), one = b - a <= EV_DAY * 1.5;
      g += `<line class="ev-grid" x1="${n1(x)}" x2="${n1(x)}" y1="${EV_GT - 16}" y2="${EV_BASE}"/>`;
      t += `<text class="ev-ax${h === 0 && !one ? ' d' : ''}" x="${n1(Math.max(2, Math.min(W - 2, x)))}" y="${EV_AXY}" text-anchor="${x < 14 ? 'start' : x > W - 14 ? 'end' : 'middle'}">${h === 0 && !one ? fmtDM(d) : pad(h) + 'h'}</text>`;
    }
  }
  return { g, t };
}
/* balões de valor: os extremos primeiro; os que se sobrepõem ficam só no toque */
function evBubbles(pts, X, sc, W) {
  if (!pts.length) return '';
  const by = pts.slice().sort((p, q) => (evTone(q) ? 1 : 0) - (evTone(p) ? 1 : 0) || Math.abs(q.glucose - 125) - Math.abs(p.glucose - 125)), used = [];
  return by.map(p => {
    const x = X(p.ts), cx = Math.max(17, Math.min(W - 17, x)), y = sc.y(p.glucose);
    const top = [y - 27, y + 9].find(t => t > 0 && t + 18 <= EV_GB + 6 && !used.some(u => Math.abs(u.x - cx) < 34 && Math.abs(u.y - t) < 20));
    if (top == null) return '';
    used.push({ x: cx, y: top });
    return `<g class="ev-bub${evTone(p)}"><rect x="${n1(cx - 16)}" y="${n1(top)}" width="32" height="18" rx="6"/><text x="${n1(cx)}" y="${n1(top + 13)}" text-anchor="middle">${fn(p.glucose, 0)}</text></g>`;
  }).join('');
}
/* curva única, sólida, pelas medições em ordem; a suavização é só visual e não cria valores */
function evCurve(pts, X, sc, bottom) {
  if (pts.length < 2) return '';
  const p = pts.map(q => [X(q.ts), sc.y(q.glucose)]), d = evSmooth(p);
  return `${bottom ? `<path class="ev-area" d="${d}L${n1(p[p.length - 1][0])} ${bottom}L${n1(p[0][0])} ${bottom}Z"/>` : ''}<path class="ev-line" d="${d}"/>`;
}
/* barras de dose: escala própria (Ui), altura proporcional à quantidade, sem relação com mg/dL */
function evBars(acts, X, W, o) {
  const meds = acts.filter(d => d.t === 'med'), doses = acts.filter(d => d.t !== 'med'), maxU = Math.max(1, ...doses.map(d => d.units || 0));
  /* barras coladas recebem um pequeno deslocamento só no desenho; o horário real continua nos detalhes */
  let last = -99;
  const xs = doses.map(d => { const real = X(d.ts), x = real - last < o.bw + 1 ? Math.min(last + o.bw + 1, real + 9) : real; last = x; return x; });
  const txt = d => d.units ? fn(d.units, 1) + (o.unit ? ' UI' : '') : '?', wid = o.unit ? 40 : 20;
  const cx = xs.map(x => Math.max(wid / 2, Math.min(W - wid / 2, x))), lanes = evFit(cx, wid + 2, o.rows);
  const html = doses.map((d, i) => {
    const x = xs[i], h = d.units ? Math.max(3, d.units / maxU * o.max) : 10, y = o.base - h, top = lanes[i] > 0 ? o.base - o.max - 21 - 19 * lanes[i] : y - 20;
    return `<rect class="ev-bar ${d.role}${d.units ? '' : ' none'}" x="${n1(x - o.bw / 2)}" y="${n1(y)}" width="${o.bw}" height="${n1(h)}" rx="${o.bw / 3}"/>${lanes[i] < 0 ? '' : `${lanes[i] > 0 ? `<line class="ev-lead" x1="${n1(x)}" x2="${n1(x)}" y1="${n1(top + 17)}" y2="${n1(y)}"/>` : ''}<g class="ev-dose"><rect x="${n1(cx[i] - wid / 2)}" y="${n1(top)}" width="${wid}" height="17" rx="6"/><text x="${n1(cx[i])}" y="${n1(top + 12.5)}" text-anchor="middle">${txt(d)}</text></g>`}`;
  }).join('') + meds.map(d => `<path class="ev-med" d="M${n1(X(d.ts))} ${o.base - 13}l6.5 6.5-6.5 6.5-6.5-6.5z"/>`).join('');
  return { html, hidden: lanes.filter(l => l < 0).length };
}
/* alterações do tratamento: só marcadores compactos, sem linhas sobre a curva */
function evMarks(events, X, W, y) {
  return evGroup(events, X, 14).map(g => {
    const x = Math.max(7, Math.min(W - 14, g.x));
    return `<path class="ev-mk" transform="translate(${n1(x)} ${y})" d="${evIcon(g.items[0].cat)}"/>${g.items.length > 1 ? `<text class="ev-n" x="${n1(x + 7)}" y="${y + 4}">${g.items.length}</text>` : ''}`;
  }).join('');
}
/* o gráfico único; devolve o HTML e guarda a geometria para os toques */
function evGraph(D, vw) {
  const { a, b } = evWindow(), span = (b - a) / EV_DAY, agg = EV.mode === 'per' ? evAgg(D, a, b) : null;
  const inW = x => x.ts >= a && x.ts < b, events = D.events.filter(inW);
  const pts = agg ? agg.list.filter(k => k.n).map(k => ({ id: 'b' + k.a, ts: (k.a + k.b) / 2, glucose: k.mean, context: '' })) : D.pts.filter(inW);
  const acts = agg ? agg.list.filter(k => k.doses || k.intakes).map(k => ({ id: 'b' + k.a, ts: (k.a + k.b) / 2, t: k.doses ? 'dose' : 'med', role: 'rapida', units: k.units }))
    : D.doses.filter(inW).map(d => ({ ...d, t: 'dose' })).concat(D.intakes.filter(inW).map(d => ({ ...d, t: 'med' }))).sort((x, y) => x.ts - y.ts);
  /* como na referência: cerca de 16 h por tela, com rolagem pelo período; "Ver período inteiro" comprime */
  const W = Math.round(EV.mode === 'dia' ? vw : agg ? Math.max(vw, agg.list.length * 38) : EV.full ? vw : Math.max(vw, Math.max(360, vw * 1.22) * span));
  const X = ts => (ts - a) / (b - a) * W, sc = evYScale(pts), pxDay = W / span;
  const axis = agg ? { g: '', t: agg.list.map((k, i) => i % Math.ceil(42 / (W / agg.list.length)) ? '' : `<text class="ev-ax" x="${n1(Math.max(17, Math.min(W - 17, X((k.a + k.b) / 2))))}" y="${EV_AXY}" text-anchor="middle">${fmtDM(k.a)}</text>`).join('') } : evTimeAxis(a, b, X, W, pxDay);
  const band = `<rect class="ev-band" x="0" width="${W}" y="${n1(sc.y(LIM.high))}" height="${n1(sc.y(LIM.low) - sc.y(LIM.high))}"/>` + [LIM.high, LIM.low].map(t => `<line class="ev-lim" x1="0" x2="${W}" y1="${n1(sc.y(t))}" y2="${n1(sc.y(t))}"/>`).join('');
  const bars = evBars(acts, X, W, { base: EV_BASE, max: 36, rows: 3, bw: pxDay >= 140 ? 10 : 4, unit: pxDay >= 280 });
  const dots = pts.map(p => `<circle class="ev-pt${agg ? ' agg' : ''}" cx="${n1(X(p.ts))}" cy="${n1(sc.y(p.glucose))}" r="${agg || pxDay >= 140 ? 5 : 2.5}"/>`).join('');
  EV.g = { a, b, W, X, pts, acts, events, sc, agg, hidden: bars.hidden };
  const yax = evTicks(sc).map(t => `<span style="top:${n1(sc.y(t))}px">${t}</span>`).join('');
  const empty = [pts.length ? '' : 'sem medições', acts.length ? '' : 'sem aplicações ou tomadas'].filter(Boolean).join(' · ');
  return { a, b, html: `<div class="ev-plot"><div class="ev-y" aria-hidden="true" style="height:${EV_H}px"><b>mg/dL</b>${yax}<em style="top:${EV_BASE - 40}px">${D.sel[0] === 'm' ? 'Tomadas' : 'Aplicações'}</em></div>
    <div class="ev-scroll" data-noswipe tabindex="0" aria-label="Gráfico no tempo. Deslize para os lados."><svg class="ev-svg" width="${W}" height="${EV_H}" viewBox="0 0 ${W} ${EV_H}" role="img" aria-label="${pts.length} ${agg ? 'médias' : 'medições'}, ${acts.length} registros de aplicação ou tomada, ${events.length} alterações do tratamento">
      <defs><linearGradient id="ev-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="ev-s0"/><stop offset="1" class="ev-s1"/></linearGradient></defs>
      ${band}${axis.g}${evCurve(pts, X, sc, EV_GB)}<line class="ev-base" x1="0" x2="${W}" y1="${EV_BASE}" y2="${EV_BASE}"/>${bars.html}${evMarks(events, X, W, EV_MKY)}
      <line class="ev-cur" y1="${EV_GT - 16}" y2="${EV_BASE}" hidden/>${dots}${evBubbles(pts, X, sc, W)}${axis.t}</svg></div></div>${empty ? `<p class="hint ev-empty">Neste intervalo: ${empty} registradas.</p>` : ''}` };
}

/* ---------- card do Início (largura total): miniatura do mesmo gráfico ---------- */
function evCard() {
  const D = evData(), b = evSplitNow(), a = evDay0(addDays(b, -7)), W = 320, H = 178, inW = x => x.ts >= a && x.ts < b;
  const pts = D.pts.filter(inW), events = D.events.filter(inW);
  /* mesma escala, curva, barras e marcadores da tela completa, só com geometria menor */
  const sc = evYScale(pts, 20, 90), L = 24, X = ts => L + (ts - a) / (b - a) * (W - L - 4);
  const acts = D.doses.filter(inW).map(d => ({ ...d, t: 'dose' })).concat(D.intakes.filter(inW).map(d => ({ ...d, t: 'med' }))).sort((x, y) => x.ts - y.ts);
  let m = `<rect class="ev-band" x="${L}" width="${W - L}" y="${n1(sc.y(LIM.high))}" height="${n1(sc.y(LIM.low) - sc.y(LIM.high))}"/>`;
  m += [LIM.high, LIM.low].map(t => `<line class="ev-lim" x1="${L}" x2="${W}" y1="${n1(sc.y(t))}" y2="${n1(sc.y(t))}"/><text class="ev-ax" x="0" y="${n1(sc.y(t) + 4)}">${t}</text>`).join('');
  m += evCurve(pts, X, sc, 90);
  m += pts.map(p => `<circle class="ev-pt${evTone(p)}" cx="${n1(X(p.ts))}" cy="${n1(sc.y(p.glucose))}" r="2.6"/>`).join('');
  /* valores: menor, maior e a última medição, sem sobrepor */
  const used = [], by = pts.slice().sort((p, q) => p.glucose - q.glucose);
  [pts[pts.length - 1], by[0], by[by.length - 1]].filter(Boolean).forEach(p => {
    const x = Math.max(L + 9, Math.min(W - 10, X(p.ts))), y = sc.y(p.glucose) - 7;
    if (used.some(u => Math.abs(u[0] - x) < 24 && Math.abs(u[1] - y) < 13)) return;
    used.push([x, y]); m += `<text class="ev-val" x="${n1(x)}" y="${n1(y)}" text-anchor="middle">${fn(p.glucose, 0)}</text>`;
  });
  m += `<line class="ev-base" x1="${L}" x2="${W}" y1="150" y2="150"/><text class="ev-ax" x="0" y="148">UI</text>`;
  m += evBars(acts, X, W, { base: 150, max: 18, rows: 2, bw: 4, unit: false }).html + evMarks(events, X, W, 159);
  for (let d = a; d < b; d = evDay0(addDays(d, 1))) m += `<text class="ev-ax" x="${n1(X(d + EV_DAY / 2))}" y="174" text-anchor="middle">${fmtDM(d).slice(0, 2)}</text>`;
  const per = `${fmtDM(a)} – ${fmtDM(Date.now())} · 7 dias`;
  return `<button type="button" class="pn-c pn-evotrat wide" data-act="go" data-r="evolucao" aria-label="Tratamento e Evolução: ${esc(D.name)}, ${per}. Toque para abrir.">${pnHead('trend', 'Tratamento e Evolução')}
    <span class="pn-sub ev-cs"><b>${esc(D.name)}</b><span class="num">${per}</span></span>
    <svg class="ev-mini" viewBox="0 0 ${W} ${H}" aria-hidden="true"><defs><linearGradient id="ev-mfill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="ev-s0"/><stop offset="1" class="ev-s1"/></linearGradient></defs>${m}${pts.length || doses.length || D.intakes.some(inW) ? '' : `<text class="ev-ax" x="${W / 2}" y="60" text-anchor="middle">Sem registros nos últimos 7 dias</text>`}</svg></button>`;
}

/* ---------- tela completa ---------- */
/* indicadores do intervalo escolhido (números descritivos) */
function evKpis(D, a, b) {
  const s = evSummary(D.pts, D.doses, D.intakes, a, b - 1, LIM.low, highOf), med = D.sel[0] === 'm';
  const list = (med ? D.intakes : D.doses).filter(x => x.ts >= a && x.ts < b), last = list[list.length - 1];
  const ic = { g: 'M3 17l6-7 4 4 8-9', f: 'M12 3a9 9 0 1 0 .1 0M12 8a4 4 0 1 0 .1 0M12 11.9v.2', a: 'M18 3l3 3M19.5 4.5L15 9M9 7l8 8-7 3-4-4zM6 18l-3 3M10 10l2 2' };
  const k = (cls, l, v, sub) => `<div class="ev-kpi ${cls}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ic[cls]}"/></svg><div><span>${l}</span><b class="num">${v}</b>${sub ? `<small>${sub}</small>` : ''}</div></div>`;
  return `<div class="ev-kpis">${k('g', 'Média glicêmica', s.mean == null ? '—' : fn(s.mean, 0), s.mean == null ? 'sem medições' : `mg/dL · ${s.n} medições`)}
    ${k('f', `Na faixa (${LIM.low}–${LIM.high})`, s.inRange == null ? '—' : fn(s.inRange, 0) + '%', s.n ? 'das medições' : 'sem medições')}
    ${k('a', med ? 'Tomadas' : 'Aplicações', list.length, 'registradas no período')}
    ${k('a', med ? 'Última tomada' : 'Última aplicação', !last ? '—' : med ? esc(last.qty || HM(last.ts)) : last.units ? evUI(last.units) : '?', last ? `${fmtDM(last.ts)} às ${HM(last.ts)}` : 'nenhuma no período')}</div>`;
}
const evNear = (D, x) => { const around = D.pts.filter(r => Math.abs(r.ts - x.ts) <= EV_NEAR_MS); return { bef: around.filter(r => r.ts <= x.ts).pop(), aft: around.find(r => r.ts > x.ts) }; };
/* tabela do intervalo: dose efetivamente registrada e a glicemia mais próxima antes e depois (só descritivo) */
function evTable(D, a, b) {
  const list = D.doses.map(d => ({ ...d, t: 'dose' })).concat(D.intakes.map(d => ({ ...d, t: 'med' }))).filter(x => x.ts >= a && x.ts < b).sort((x, y) => y.ts - x.ts);
  if (!list.length) return '<div class="card ev-tab"><b class="ev-th">Registros do período</b><p class="hint">Nenhuma aplicação ou tomada registrada neste intervalo. Isso não quer dizer que não houve uso.</p></div>';
  const show = EV.all ? list : list.slice(0, 6);
  const g = r => r ? `<i class="${evTone(r).trim()}">${fn(r.glucose, 0)}</i>` : '—';
  return `<div class="card ev-tab"><div class="row sp"><b class="ev-th">Registros do período</b>${list.length > 6 ? `<button type="button" class="ev-more" data-act="ev-all">${EV.all ? 'Ver menos' : 'Ver todos'} ›</button>` : ''}</div>
    <table><thead><tr><th>Data</th><th>Horário</th><th>Tratamento</th><th>Dose</th><th>Glicemia próxima</th></tr></thead><tbody>${show.map(x => { const { bef, aft } = evNear(D, x);
      return `<tr data-act="ev-row" data-k="${x.t}" data-id="${esc(x.id)}" tabindex="0" role="button" aria-label="${esc(x.name)}, ${evWhen(x.ts)}. Ver detalhes"><td class="num">${fmtDM(x.ts)}</td><td class="num">${HM(x.ts)}</td><td>${esc(x.name)}</td><td class="num"><b>${x.t === 'med' ? esc(x.qty || '—') : x.units ? evUI(x.units) : '—'}</b></td><td class="num">${bef || aft ? `${g(bef)} → ${g(aft)}` : '—'} ›</td></tr>`; }).join('')}</tbody></table>
    <p class="hint">Dose é a registrada, não a prescrita. Glicemia próxima (mg/dL): até 3 h antes e depois, sem relação de causa.</p></div>`;
}
function evStats(D, a, b) {
  const s = evSummary(D.pts, D.doses, D.intakes, a, b - 1, LIM.low, highOf), len = b - a, p = evSummary(D.pts, D.doses, D.intakes, a - len, a - 1, LIM.low, highOf);
  const cv = typeof mtAllowed === 'function' && mtAllowed();
  const rows = [['Média glicêmica', x => x.mean == null ? '—' : fm(x.mean) + ' mg/dL'], ['Mediana', x => x.median == null ? '—' : fn(x.median, 0) + ' mg/dL'], ['Medições na faixa', x => x.inRange == null ? '—' : fn(x.inRange, 0) + '%'],
    ['Variabilidade (desvio-padrão)', x => x.sd == null ? '—' : fn(x.sd, 0) + ' mg/dL']].concat(cv ? [['Coeficiente de variação', x => x.cv == null ? '—' : fn(x.cv, 0) + '%']] : [],
    [['Medições', x => x.n], ['Aplicações registradas', x => x.doses], ['Tomadas registradas', x => x.intakes]]);
  return `<details class="card ev-stats"${EV.mode === 'per' ? ' open' : ''}><summary>Comparação com o período anterior</summary><div class="tbl-wrap"><table class="t"><thead><tr><th></th><th>Período<small>${fmtDM(a)}–${fmtDM(b - 1)}</small></th><th>Anterior<small>${fmtDM(a - len)}–${fmtDM(a - 1)}</small></th></tr></thead>
    <tbody>${rows.map(([l, f]) => `<tr><td>${l}</td><td>${f(s)}</td><td class="dim">${f(p)}</td></tr>`).join('')}</tbody></table></div>
    <p class="hint">Números descritivos dos seus registros. Alimentação, atividade, outros medicamentos e a rotina também influenciam a glicemia.${s.n < 10 || p.n < 10 ? ' <b>Poucas medições</b> em um dos períodos.' : ''}</p></details>`;
}
function evMedsHTML() {
  const meds = (S.plan.meds || []).filter(m => m.name && !m.sug), list = (S.plan.intakes || []).slice().sort((a, b) => b.ts - a.ts).slice(0, 5);
  if (!meds.length && !list.length) return '';
  return `<div class="card ev-meds"><b>Tomadas de medicamentos</b><p class="hint">Só entram no gráfico as tomadas que você registrar. Sem registro não quer dizer que não houve uso.</p>
    ${meds.length ? '<button type="button" class="btn full" data-act="ev-take">Registrar tomada</button>' : ''}
    ${list.map(x => `<div class="row sp ev-mr"><span>${esc(x.name)}${x.qty ? ' · ' + esc(x.qty) : ''}<small class="dim num">${evWhen(x.ts)}</small></span><button type="button" class="btn sm" data-act="ev-take-del" data-id="${esc(x.id)}">Excluir</button></div>`).join('')}</div>`;
}
const EV_MI = { cont: 'M3 16l6-6 4 3 7-7M15 6h5v5', dia: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5', per: 'M5 20v-6M11 20V9M17 20V5M3 20h18' };
function viewEvolucao() {
  const D = evData();
  let h = banners() + `<div class="ev-top"><p>Glicemia × tratamento utilizado</p><select class="in" id="ev-sel" data-ev="sel" aria-label="Tratamento">${D.opts.map(([k, l]) => `<option value="${esc(k)}"${k === D.sel ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
  h += `<div class="seg ev-seg" role="group" aria-label="Navegação no tempo">${EV_MODES.map(([k, l]) => `<button type="button" data-act="ev-mode" data-k="${k}" aria-pressed="${EV.mode === k}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${EV_MI[k]}"/></svg>${l}</button>`).join('')}</div>`;
  const opt = (l) => l.map(([k, t]) => `<option value="${k}"${+EV.days === k ? ' selected' : ''}>${t}</option>`).join('');
  const range = EV.mode === 'dia' ? `<input class="in" type="date" data-ev="day" aria-label="Dia" value="${esc(EV.day || isoDate(new Date()))}" max="${isoDate(new Date())}">`
    : `<select class="in" data-ev="days" aria-label="Intervalo">${opt([[7, 'Últimos 7 dias'], [15, 'Últimos 15 dias'], [30, 'Últimos 30 dias'], [90, 'Últimos 90 dias']].concat(EV.mode === 'per' ? [[0, 'Personalizado']] : []))}</select>`;
  const w = evWindow(), custom = EV.mode === 'per' && EV.days === 0;
  h += `<div class="ev-nav">${custom ? '' : '<button type="button" class="btn sm" data-act="ev-step" data-k="-1" aria-label="Período anterior">‹</button>'}${range}${custom ? '' : `<button type="button" class="btn sm" data-act="ev-step" data-k="1" aria-label="Próximo período"${w.b >= evSplitNow() ? ' disabled' : ''}>›</button>`}</div>`;
  if (custom) h += `<div class="form-grid"><div class="field"><label class="fl" for="ev-from">De</label><input class="in" type="date" id="ev-from" data-ev="from" value="${esc(EV.from)}"></div><div class="field"><label class="fl" for="ev-to">Até</label><input class="in" type="date" id="ev-to" data-ev="to" value="${esc(EV.to)}"></div></div>`;
  const vw = Math.max(240, ((document.getElementById('view') || document.body).clientWidth || 360) - 52), G = evGraph(D, vw), agg = EV.g.agg, unit = agg && agg.step > 1 ? 'semana' : 'dia';
  h += `<div class="card ev-card"><div class="ev-range num">${EV.mode === 'dia' ? fmtDate(isoDate(new Date(G.a))) : fmtDM(G.a) + ' – ' + fmtDM(G.b - 1)}${agg ? ` · consolidado por ${unit}` : ''}</div>${G.html}
    <div class="ev-leg"><span><i class="g"></i>${agg ? `Média por ${unit}` : 'Glicemia (medições)'}</span><span><i class="f"></i>Faixa alvo (${LIM.low} – ${LIM.high} mg/dL)</span><span><i class="r"></i>${agg ? `UI somadas por ${unit}` : 'Aplicação de insulina (UI)'}</span>${D.intakes.length ? '<span><i class="m"></i>Medicamento</span>' : ''}${EV.g.events.length ? '<span><i class="e"></i>Alteração</span>' : ''}${EV.g.W > vw ? '<span>↔ Deslize para ver mais</span>' : ''}</div>
    ${EV.mode === 'cont' ? `<button type="button" class="btn sm ev-zoom" data-act="ev-zoom" aria-pressed="${EV.full}">${EV.full ? 'Voltar à visão por horas' : 'Ver período inteiro'}</button>` : ''}
    <p class="hint">Toque no gráfico para ver os detalhes.${EV.g.hidden ? ` ${EV.g.hidden} quantidade(s) sem espaço: veja na tabela.` : ''}${D.noTime ? ` ${D.noTime} medição(ões) sem horário não aparecem.` : ''}</p></div>`;
  h += `<div id="ev-det" aria-live="polite">${evDetail(D)}</div>` + `<p class="hint ev-kper">Indicadores do período completo: ${fmtDM(G.a)} a ${fmtDM(G.b - 1)}</p>` + evKpis(D, G.a, G.b) + evTable(D, G.a, G.b) + evStats(D, G.a, G.b) + evMedsHTML();
  h += `<button type="button" class="btn full" data-act="go" data-r="linhatempo" style="margin-top:12px">Ver linha do tempo terapêutica</button>`;
  return h;
}

/* ---------- detalhes do item tocado ---------- */
const evRow = (l, v) => v ? `<div class="ev-r"><span>${l}</span><b>${esc(String(v))}</b></div>` : '';
const evMealTxt = ts => {
  const near = (S.bl && S.bl.meals || []).filter(m => Math.abs(m.ts - ts) <= 90 * 60000).sort((a, b) => Math.abs(a.ts - ts) - Math.abs(b.ts - ts))[0];
  if (near) return (MEALS[near.meal] || near.name || 'Refeição registrada') + ' às ' + HM(near.ts) + (isFinite(near.net) ? ` · ${fn(near.net, 0)} g de carboidratos` : '');
  const r = (S.records || []).filter(x => !isEx(x) && !x.noTime && MEALS[x.meal] && Math.abs(x.ts - ts) <= 90 * 60000).sort((a, b) => Math.abs(a.ts - ts) - Math.abs(b.ts - ts))[0];
  return r ? MEALS[r.meal] + ' (anotada na medição das ' + HM(r.ts) + ')' : '';
};
const evCtx = r => [r.context === 'jejum' ? 'Jejum' : r.context === 'antes' ? 'Antes da refeição' : r.context === 'depois' ? 'Depois da refeição' : '', MEALS[r.meal] || '', r.note || r.obs || ''].filter(Boolean).join(' · ');
function evDetail(D, pick) {
  const p = pick || EV.picked; if (!p) return '';
  if (p.t === 'b') return evBucketDetail(D, p.id);
  const list = p.t === 'g' ? D.pts : p.t === 'e' ? D.events : p.t === 'med' ? D.intakes : D.doses, x = list.find(i => i.id === p.id); if (!x) return '';
  let title = '', rows = '';
  if (p.t === 'g') {
    title = 'Medição';
    const near = D.doses.filter(d => Math.abs(d.ts - x.ts) <= EV_NEAR_MS);
    rows = evRow('Valor', fn(x.glucose, 0) + ' mg/dL') + evRow('Data e horário', evWhen(x.ts)) + evRow('Contexto', evCtx(x)) + evRow('Refeição', evMealTxt(x.ts))
      + evRow('Aplicações próximas (até 3 h)', near.map(d => `${d.name} ${d.units ? fU(d.units) : 'sem quantidade'} às ${HM(d.ts)}`).join('; '));
  } else if (p.t === 'e') {
    title = 'Alteração do tratamento';
    rows = evRow('Tipo', EV_CATS[x.cat] || EV_CATS.other) + evRow('O que mudou', thDesc(x)) + evRow('Tratamento', x.name) + evRow('Data efetiva', x.dateOnly ? fmtDate(thIso(x.ts)) : evWhen(x.ts))
      + (x.cat === 'dose' ? evRow('Dose prescrita anterior', x.from || 'não informada') + evRow('Nova dose prescrita', x.to || 'não informada') : evRow('Dose cadastrada', x.dose))
      + evRow('Horários', x.sched) + evRow('Observação', x.note);
  } else {
    const dose = p.t === 'dose', around = D.pts.filter(r => Math.abs(r.ts - x.ts) <= EV_NEAR_MS), bef = around.filter(r => r.ts <= x.ts).pop(), aft = around.find(r => r.ts > x.ts);
    title = dose ? 'Aplicação registrada' : 'Tomada registrada';
    rows = evRow(dose ? 'Insulina' : 'Medicamento', x.name) + (dose ? evRow('Quantidade aplicada', x.units ? fU(x.units) : 'não informada') + evRow('Tipo', EV_ROLES[x.role]) : evRow('Quantidade tomada', x.qty || 'não informada'))
      + evRow('Data e horário', evWhen(x.ts)) + evRow('Dose no cadastro atual (prescrição)', x.prescrita)
      + evRow('Medição antes (até 3 h)', bef ? `${fn(bef.glucose, 0)} mg/dL às ${HM(bef.ts)}` : 'nenhuma registrada') + evRow('Medição depois (até 3 h)', aft ? `${fn(aft.glucose, 0)} mg/dL às ${HM(aft.ts)}` : 'nenhuma registrada') + evRow('Refeição', evMealTxt(x.ts));
  }
  return `<div class="card ev-det"><div class="row sp"><b>${title}</b>${pick ? '' : '<span class="row ev-pn"><button type="button" class="btn sm" data-act="ev-pn" data-k="-1" aria-label="Anterior">‹</button><button type="button" class="btn sm" data-act="ev-pn" data-k="1" aria-label="Seguinte">›</button></span>'}</div>${rows}</div>`;
}
function evBucketDetail(D, id) {
  const w = evWindow(), k = evAgg(D, w.a, w.b).list.find(i => 'b' + i.a === id); if (!k) return '';
  return `<div class="card ev-det"><div class="row sp"><b>Consolidado de ${fmtDM(k.a)}${k.b - k.a > EV_DAY * 1.5 ? ' a ' + fmtDM(k.b - 1) : ''}</b></div>${evRow('Média glicêmica', k.n ? fn(k.mean, 0) + ' mg/dL' : 'sem medições')}${evRow('Menor e maior', k.n ? `${fn(k.min, 0)} e ${fn(k.max, 0)} mg/dL` : '')}${evRow('Medições', String(k.n))}${evRow('Aplicações registradas', String(k.doses))}${evRow('Unidades somadas', k.units ? fU(k.units) : '')}${evRow('Tomadas registradas', String(k.intakes))}</div>`;
}
/* linha vertical no item escolhido */
function evCursor() {
  const c = document.querySelector('.ev-svg .ev-cur'), p = EV.picked, G = EV.g; if (!c || !G) return;
  const list = !p ? [] : p.t === 'g' || p.t === 'b' ? G.pts.concat(G.acts) : p.t === 'e' ? G.events : G.acts, x = list.find(i => i.id === (p && p.id));
  if (x) { c.setAttribute('x1', G.X(x.ts)); c.setAttribute('x2', G.X(x.ts)); c.removeAttribute('hidden'); c.style.display = ''; } else c.style.display = 'none';
}
function evPick(t, id) {
  EV.picked = { t, id }; const d = document.getElementById('ev-det'); if (d) d.innerHTML = evDetail(evData()); evCursor();
}
document.addEventListener('click', e => {
  const s = e.target.closest && e.target.closest('.ev-svg');
  if (!s || !EV.g) return;
  const r = s.getBoundingClientRect(), x = (e.clientX - r.left) * (EV.g.W / r.width), y = (e.clientY - r.top) * (EV_H / r.height), G = EV.g;
  /* a faixa tocada decide o que procurar: marcadores embaixo, aplicações no meio, medições em cima */
  const near = (list, dist) => list.reduce((b, i) => { const d = dist(i); return d < b.d ? { i, d } : b; }, { i: null, d: 1e9 });
  const ev = near(G.events, i => Math.abs(G.X(i.ts) - x)), act = near(G.acts, i => Math.abs(G.X(i.ts) - x)), pt = near(G.pts, i => Math.hypot(G.X(i.ts) - x, (G.sc.y(i.glucose) - y) * .5));
  if (y > EV_BASE && ev.d <= 22) return evPick('e', ev.i.id);
  if (y > EV_GB - 6 && act.d <= 22) return evPick(G.agg ? 'b' : act.i.t, act.i.id);
  if (pt.d <= 28) return evPick(G.agg ? 'b' : 'g', pt.i.id);
  if (act.d <= 16) return evPick(G.agg ? 'b' : act.i.t, act.i.id);
  if (ev.d <= 12) evPick('e', ev.i.id);
});

/* ---------- posição da rolagem: começa no mais recente e se mantém nos redesenhos ---------- */
function evAfterRender() {
  const sc = document.querySelector('.ev-scroll'); if (!sc || !EV.g) return;
  const sig = [EV.full, EV.mode, EV.days, EV.day, EV.end, EV.from, EV.to, evSel()].join('|');
  /* abre no registro mais recente, não nas horas futuras vazias de hoje */
  const last = Math.max(0, ...EV.g.pts.concat(EV.g.acts).map(x => x.ts));
  sc.scrollLeft = sig === EV.sig && EV.scroll != null ? EV.scroll : last ? EV.g.X(last) - sc.clientWidth + 30 : sc.scrollWidth; EV.sig = sig; EV.scroll = sc.scrollLeft;
  sc.addEventListener('scroll', () => { EV.scroll = sc.scrollLeft; }, { passive: true }); evCursor();
}
new MutationObserver(() => { const sc = document.querySelector('.ev-scroll:not([data-ready])'); if (sc) { sc.dataset.ready = '1'; evAfterRender(); } }).observe(document.documentElement, { childList: true, subtree: true });

/* ---------- controles ---------- */
document.addEventListener('change', e => {
  const el = e.target.closest && e.target.closest('[data-ev]'); if (!el) return; const k = el.dataset.ev;
  if (k === 'sel') { EV.sel = el.value; EV.picked = null; try { localStorage.setItem('tb-ev-sel', el.value); } catch (x) { } }
  else { EV[k] = k === 'days' ? +el.value : el.value; EV.picked = null; EV.all = false; }
  render();
});
function evTakeSheet() {
  const meds = (S.plan.meds || []).filter(m => m.name && !m.sug), now = Date.now();
  openSheet(`<h2>Registrar tomada</h2><form id="ev-take-f"><div class="field"><label class="fl" for="ev-tm">Medicamento</label><select class="in" id="ev-tm">${meds.map(m => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')}</select></div>
    <div class="field"><label class="fl" for="ev-tq">Quantidade tomada</label><input class="in" id="ev-tq" maxlength="60" placeholder="Ex.: 1 comprimido"></div>
    <div class="form-grid"><div class="field"><label class="fl" for="ev-td">Data</label><input class="in" type="date" id="ev-td" value="${isoDate(new Date(now))}" max="${isoDate(new Date(now))}" required></div><div class="field"><label class="fl" for="ev-th">Horário</label><input class="in" type="time" id="ev-th" value="${HM(now)}" required></div></div>
    <p class="hint" id="ev-te" role="alert"></p><button type="submit" class="btn pri full">Salvar</button></form>`);
}
document.addEventListener('submit', async e => {
  if (e.target.id !== 'ev-take-f') return; e.preventDefault();
  const med = (S.plan.meds || []).find(m => m.id === $('#ev-tm').value), d = $('#ev-td').value, t = $('#ev-th').value, err = m => { $('#ev-te').textContent = m; };
  if (!med || !d || !t) return err('Escolha o medicamento, a data e o horário.');
  const ts = mkTs(d, t); if (ts > Date.now() + 5 * 60000) return err('O horário ainda não chegou.');
  S.plan.intakes = (S.plan.intakes || []).concat([{ id: uid(), medId: med.id, name: med.name, qty: $('#ev-tq').value.trim().slice(0, 60), ts }]);
  await plSave(); closeSheet(); render(); toast('Tomada registrada.');
});
document.addEventListener('click', async e => {
  const el = e.target.closest && e.target.closest('[data-act^="ev-"]'); if (!el) return; const a = el.dataset.act, k = el.dataset.k;
  if (a === 'ev-mode') { EV.mode = k; EV.picked = null; EV.all = false; if (k === 'cont' && !EV.days) EV.days = 7; }
  else if (a === 'ev-zoom') { EV.full = !EV.full; EV.scroll = null; }
  else if (a === 'ev-all') EV.all = !EV.all;
  else if (a === 'ev-row') return openSheet(evDetail(evData(), { t: k, id: el.dataset.id }) + '<button type="button" class="btn full" data-act="close" style="margin-top:12px">Fechar</button>');
  else if (a === 'ev-step') {
    const w = evWindow(), n = EV.mode === 'dia' ? +k : +k * EV.days, to = Math.min(addDays(EV.mode === 'dia' ? w.a : w.b - EV_DAY / 2, n), Date.now());
    if (EV.mode === 'dia') EV.day = isoDate(new Date(to)); else EV.end = isoDate(new Date(to));
    EV.picked = null;
  } else if (a === 'ev-pn') {
    const D = evData(), p = EV.picked; if (!p) return;
    const list = p.t === 'g' ? D.pts : p.t === 'e' ? D.events : p.t === 'med' ? D.intakes : D.doses, i = list.findIndex(x => x.id === p.id), n = list[i + +k];
    if (n) { evPick(p.t, n.id); const sc = document.querySelector('.ev-scroll'); if (sc && EV.g && n.ts >= EV.g.a && n.ts < EV.g.b) sc.scrollLeft = EV.g.X(n.ts) - sc.clientWidth / 2; }
    return;
  } else if (a === 'ev-take') return evTakeSheet();
  else if (a === 'ev-take-del') { if (!window.confirm('Excluir esta tomada?')) return; S.plan.intakes = (S.plan.intakes || []).filter(x => x.id !== el.dataset.id); EV.picked = null; await plSave(); }
  else return;
  render();
});
document.addEventListener('keydown', e => { const r = (e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('tr[data-act="ev-row"]'); if (r) { e.preventDefault(); r.click(); } });
TITLES.evolucao = 'Tratamento e Evolução'; MI.evolucao = '<path d="M3 17l5-6 4 3 4-7 5 5M3 21h18"/>'; VIEWS.evolucao = viewEvolucao;
