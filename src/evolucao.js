/* ================= Tratamento e Evolução · card do Início e tela completa ================= (núcleo: evolucao-core.js)
   UM ÚNICO gráfico: curva sólida das medições, faixa de referência, barras das aplicações (sempre no horário real) e marcadores de alteração.
   Exclusivamente histórico: não classifica, não recomenda, não interpreta. */
/* acompanhamento por hora: uma única linha de tempo contínua; nada é agrupado nem comparado entre períodos */
const EV = { sel: null, end: '', goto: 0, picked: null, scrollT: null, sig: '', g: null, n: 0 };
const EV_DAY = 864e5, EV_HR = 36e5, EV_SPAN = 21, EV_PAD = 28;
/* pixels por hora: ajusta para o último dia registrado caber na tela do celular, sem apertar os horários */
let EV_PX_H = 28;
function evFitPx(D, vw) {
  const ts = D.pts.concat(evActs(D)).map(x => x.ts).filter(t => !EV.goto || t <= EV.goto + EV_DAY);
  const last = ts.length ? Math.max(...ts) : 0, first = Math.min(...ts.filter(t => t > last - EV_DAY), last);
  EV_PX_H = ts.length ? Math.max(21, Math.min(30, Math.floor(vw / ((last - first) / EV_HR + 4)))) : 28;
}
/* nome curto do cartão: a marca conhecida entre parênteses; o nome completo continua na lista e nos detalhes */
const evShort = name => { const s = icSplit(name, ''); return s.b || s.n; };
/* classificação única (curva, pontos, rótulos, tabela, resumos): respeita o contexto da medição (jejum: até FAST.high) */
const evZ = p => evZone(p.glucose, LIM.low, highOf(p));
/* geometria (px): a área da glicemia é fixa; a das aplicações cresce só o necessário para os rótulos */
const EV_GT = 26, EV_GB = 160, EV_BAR = 34, EV_SQ = 48;
const evSel = () => { if (EV.sel == null) { try { EV.sel = localStorage.getItem('tb-ev-sel') || 'all'; } catch (e) { EV.sel = 'all'; } } return EV.sel; };
const evDay0 = ts => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
const evH0 = ts => { const d = new Date(ts); d.setMinutes(0, 0, 0); return d.getTime(); };
const evWhen = ts => `${fmtDate(isoDate(new Date(ts)))} às ${HM(ts)}`;
const evUI = u => fn(u, 1) + ' UI';

function evData(only) {
  const plan = S.plan, doses = evDoses(S.inslog, plan), intakes = evIntakes(plan), opts = evOptions(plan);
  const want = only || evSel(), sel = opts.some(o => o[0] === want) ? want : 'all';
  const all = typeof thTimeline === 'function' && typeof TH !== 'undefined' ? thTimeline(TH.events, S.schemes, isoDate(new Date()), isEx) : [];
  return { opts, sel, name: (opts.find(o => o[0] === sel) || opts[0])[1], pts: evPoints((S.records || []).filter(r => !isEx(r))), noTime: (S.records || []).filter(r => !isEx(r) && r.noTime).length,
    doses: doses.filter(d => evDoseIn(d, sel)), intakes: intakes.filter(d => evIntakeIn(d, sel)), events: evEvents(all, plan, sel) };
}
const evActs = D => D.doses.map(d => ({ ...d, t: 'dose' })).concat(D.intakes.map(d => ({ ...d, t: 'med' }))).sort((x, y) => x.ts - y.ts);
/* trecho carregado da linha do tempo (os trechos se sucedem sem cortar a sequência nem reiniciar à meia-noite) */
function evWindow(D, vw) {
  const ts = D.pts.concat(evActs(D), D.events).map(x => x.ts), first = ts.length ? Math.min(...ts) : Date.now(), last = ts.length ? Math.max(...ts) : Date.now();
  const top = evH0(Math.max(Date.now(), last)) + 2 * EV_HR;
  const b = EV.end ? Math.min(top, evDay0(addDays(mkTs(EV.end, '12:00'), 1))) : top;
  const start = evDay0(addDays(b, -EV_SPAN)), a = Math.min(Math.max(start, evH0(first) - 2 * EV_HR), b - Math.ceil(vw / EV_PX_H) * EV_HR);
  return { a, b, older: first < a, newer: b < top };
}
/* ---------- desenho ---------- */
function evYScale(pts, top = EV_GT, bottom = EV_GB) {
  const { lo, hi } = evRange(pts.map(p => p.glucose), LIM.low, LIM.high);
  return { lo, hi, y: g => evY(g, lo, hi, top, bottom) };
}
const evTicks = sc => [LIM.low, LIM.high, 100, 250, 300, 400, 500].filter(t => t > sc.lo && t <= sc.hi).reduce((l, t) => l.some(u => Math.abs(u - t) < (sc.hi - sc.lo) / 7) ? l : l.concat(t), []);
const evTone = p => evZ(p) === 'ok' ? '' : ' ' + evZ(p);
const EV_ICON = {
  start: 'M-4 -5L5 0L-4 5Z', dose: 'M0 -6L6 0L0 6L-6 0Z', swap: 'M-5 -5H5V5H-5Z', pause: 'M-5 -5H-1V5H-5ZM1 -5H5V5H1Z', resume: 'M-5 -5L0 0L-5 5ZM0 -5L5 0L0 5Z', end: 'M-5 -2H5V2H-5Z', other: 'M0 -5A5 5 0 1 0 0.1 -5Z'
};
const evIcon = cat => EV_ICON[cat] || (cat === 'schedule' || cat === 'freq' || cat === 'type' ? EV_ICON.dose : EV_ICON.other);
const n1 = v => v.toFixed(1);
/* 00h (ou a data, no card do Início) num selo, para não se confundir com as horas vizinhas */
const evMidnight = (x, y, txt = '00h', w = 30) => `<rect class="ev-mid" x="${n1(x - w / 2)}" y="${y - 12}" width="${w}" height="16" rx="5"/><text class="ev-ax ev-midtx" x="${n1(x)}" y="${y}" text-anchor="middle">${txt}</text>`;
function evBubbles(pts, X, sc, W, limit = EV_GB + 8) {
  const used = [];
  return pts.slice().sort((p, q) => (evZ(q) !== 'ok') - (evZ(p) !== 'ok')).map(p => {
    const x = X(p.ts); if (x < 0 || x > W) return '';
    const cx = Math.max(17, Math.min(W - 17, x)), y = sc.y(p.glucose), top = [y - 29, y + 11].find(t => t > 0 && t + 19 <= limit && !used.some(u => Math.abs(u.x - cx) < 36 && Math.abs(u.y - t) < 22));
    if (top == null) return '';
    used.push({ x: cx, y: top });
    return `<g class="ev-bub z-${evZ(p)}"><path d="M${n1(x - 4)} ${n1(top < y ? top + 18 : top + 1)}l4 ${top < y ? 4 : -4}l4 ${top < y ? -4 : 4}Z"/><rect x="${n1(cx - 17)}" y="${n1(top)}" width="34" height="19" rx="6"/><text x="${n1(cx)}" y="${n1(top + 14)}" text-anchor="middle">${fn(p.glucose, 0)}</text></g>`;
  }).join('');
}
/* curva única pelas medições em ordem. Degradê vertical preso à escala: cada altura tem a cor do seu valor (faixa 70–180),
   com transição suave nos limites. O contexto de jejum só muda os marcadores (evZ), nunca a curva. */
function evCurve(pts, X, sc, id) {
  if (pts.length < 2) return '';
  const p = pts.map(q => [X(q.ts), sc.y(q.glucose)]), d = evSmooth(p), H = 220, last = p.length - 1, top = sc.y(LIM.high);
  const stops = evCurveStops(LIM.low, LIM.high).map(([v, z]) => `<stop offset="${Math.max(0, Math.min(1, sc.y(v) / H)).toFixed(4)}" class="ev-z-${z}"/>`).join('');
  return `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="${H}">${stops}</linearGradient><clipPath id="${id}-c"><rect x="0" y="0" width="100000" height="${n1(top)}"/></clipPath></defs>
    <path class="ev-over" clip-path="url(#${id}-c)" d="${d}L${n1(p[last][0])} ${n1(top)}L${n1(p[0][0])} ${n1(top)}Z"/><path class="ev-line" stroke="url(#${id})" d="${d}"/>`;
}
/* limite de jejum: referência própria, sempre visível; não interfere na cor da curva */
const evFastTick = sc => `<span class="ev-y-fast" style="top:${n1(sc.y(FAST.high))}px">${FAST.high}</span>`;
const evFast = (sc, W) => `<line class="ev-fast" x1="0" x2="${W}" y1="${n1(sc.y(FAST.high))}" y2="${n1(sc.y(FAST.high))}"/>`;
/* linha-guia de cada aplicação, no horário real, da base ao topo (atrás da curva; mesma espessura para todas).
   No mesmo minuto os traços se alternam, para as duas cores continuarem visíveis sem deslocar nada. */
const evGuides = (acts, X, top, base) => {
  const seen = {};
  return acts.filter(d => d.t === 'dose').map(d => { const k = Math.round(X(d.ts)), n = seen[k] = (seen[k] || 0) + 1; return `<line class="ev-guide ${d.role}" x1="${n1(X(d.ts))}" x2="${n1(X(d.ts))}" y1="${top}" y2="${base}"${n > 1 ? ` stroke-dashoffset="${(n - 1) * 4}"` : ''}/>`; }).join('');
};
/* rótulo de uma aplicação: quadrado do mesmo tamanho para todas, só quantidade e horário (nome e tipo completos ficam nos detalhes) */
function evDoseCard(d, x, left, y) {
  const cx = left + EV_SQ / 2, end = y + EV_SQ;
  return `<g class="ev-dose ${d.role}" data-dose="${esc(d.id)}"><path class="pin ${d.role}" d="M${n1(cx)} ${n1(end)}L${n1(x)} ${n1(end + 9)}"/><rect class="card" x="${n1(left)}" y="${n1(y)}" width="${EV_SQ}" height="${EV_SQ}" rx="9"/><rect class="tag" x="${n1(left + 9)}" y="${n1(y + 5)}" width="${EV_SQ - 18}" height="3.5" rx="1.75"/>
    <text class="u" x="${n1(cx)}" y="${n1(y + 26)}" text-anchor="middle">${d.units ? fn(d.units, 1) : '—'}<tspan class="un" dx="2">UI</tspan></text><text class="t" x="${n1(cx)}" y="${n1(y + 41)}" text-anchor="middle">${HM(d.ts)}</text></g>`;
}
/* uma barra por aplicação, no horário registrado; só os rótulos se agrupam quando próximos */
function evBars(acts, X, W, o) {
  const meds = acts.filter(d => d.t === 'med'), doses = acts.filter(d => d.t !== 'med');
  const items = doses.map(d => { const h = d.units ? evDoseH(d.units, o.max) : 6; return { d, x: X(d.ts), y: o.base - h, h }; });
  /* a basal é mais larga e fica atrás: duas aplicações no mesmo minuto continuam visíveis. Sem dose: só um anel, sem altura fictícia */
  const bars = items.slice().sort((p, q) => (q.d.role === 'basal') - (p.d.role === 'basal')).map(({ d, x, y, h }) => { const w = d.role === 'basal' ? o.wb : o.wr;
    return !d.units ? `<circle class="ev-bar none ${d.role}" data-bar="${esc(d.id)}" cx="${n1(x)}" cy="${o.base - 3.5}" r="3"/>` : `<rect class="ev-bar ${d.role}" data-bar="${esc(d.id)}" x="${n1(x - w / 2)}" y="${n1(y)}" width="${w}" height="${n1(h)}" rx="2"/>${d.units > EV_DOSE_REF ? `<path class="ev-cap ${d.role}" d="M${n1(x - 4)} ${n1(y - 1)}l4 -5l4 5Z"/>` : ''}`; }).join('');
  const lefts = evRowLefts(items.map(i => i.x), EV_SQ, W, 4);
  const boxes = items.map((it, i) => evDoseCard(it.d, it.x, lefts[i], o.base - o.max - 10 - EV_SQ)).join('');
  return bars + boxes + meds.map(d => `<path class="ev-med" d="M${n1(X(d.ts))} ${o.base - 13}l6.5 6.5-6.5 6.5-6.5-6.5z"/>`).join('');
}
/* faixa translúcida do intervalo longo: da última medição antes dele até a primeira depois */
const evGapBands = (pts, X, W, y1, y2) => evGaps(pts).map(g => {
  const x0 = Math.max(0, X(g.a)), x1 = Math.min(W, X(g.b));
  return x1 > x0 ? `<rect class="ev-gapband" x="${n1(x0)}" y="${y1}" width="${n1(x1 - x0)}" height="${y2 - y1}"/>` : '';
}).join('');
/* aviso de intervalo sem medições, no topo da área (repetido em intervalos largos, para aparecer ao deslizar) */
function evGapMarks(pts, X, W, y) {
  return evGaps(pts).map(g => {
    const x0 = Math.max(0, X(g.a)), x1 = Math.min(W, X(g.b)), n = Math.max(1, Math.round((x1 - x0) / 300));
    return x1 - x0 < 90 ? '' : Array.from({ length: n }, (_, i) => { const x = x0 + (x1 - x0) * (i + .5) / n; return `<rect class="ev-gapbg" x="${n1(x - 49)}" y="${y - 10}" width="98" height="14" rx="7"/><text class="ev-gaptx" x="${n1(x)}" y="${y}" text-anchor="middle">${g.h} h sem medições</text>`; }).join('');
  }).join('');
}
function evMarks(events, X, W, y) {
  return evGroup(events, X, 18).map(g => {
    const x = n1(Math.max(9, Math.min(W - 9, g.x)));
    return `<g class="ev-mk"><circle cx="${x}" cy="${y}" r="7.5"/>${g.items.length > 1 ? `<text x="${x}" y="${y + 3.5}" text-anchor="middle">${g.items.length}</text>` : `<path transform="translate(${x} ${y}) scale(.7)" d="${evIcon(g.items[0].cat)}"/>`}</g>`;
  }).join('');
}
const evBand = (sc, x, w) => `<rect class="ev-band" x="${x}" width="${w}" y="${n1(sc.y(LIM.high))}" height="${n1(sc.y(LIM.low) - sc.y(LIM.high))}"/>` + [LIM.high, LIM.low].map(t => `<line class="ev-lim" x1="${x}" x2="${x + w}" y1="${n1(sc.y(t))}" y2="${n1(sc.y(t))}"/>`).join('');

function evGraph(D, vw) {
  evFitPx(D, vw);
  const win = evWindow(D, vw), { a, b } = win;
  const W = Math.round((b - a) / EV_HR * EV_PX_H) + 2 * EV_PAD, X = ts => EV_PAD + (ts - a) / EV_HR * EV_PX_H;
  const inW = x => x.ts >= a && x.ts < b, curve = evSpanPts(D.pts, a, b), pts = D.pts.filter(inW), acts = evActs(D).filter(inW), events = D.events.filter(inW);
  const sc = evYScale(curve);
  /* altura sob medida: o maior grupo de rótulos define a área das aplicações */
  const doses = acts.filter(d => d.t !== 'med'), hasUI = doses.some(d => d.units);
  /* altura fixa: os rótulos ficam numa linha só */
  const base = EV_GB + 10 + EV_SQ + 10 + EV_BAR, H = base + 56, mky = base + 12, axy = base + 29;
  let grid = '', axis = '';
  for (let t = evH0(a); t <= b; t += EV_HR) {
    const x = X(t); if (x < 0 || x > W) continue;
    const h = new Date(t).getHours(), anchor = 'middle';
    grid += `<line class="ev-grid${h ? '' : ' d'}" x1="${n1(x)}" x2="${n1(x)}" y1="${EV_GT - 16}" y2="${base}"/>`;
    if (!h) axis += `${evMidnight(x, axy)}<text class="ev-ax d" x="${n1(x)}" y="${axy + 18}" text-anchor="${anchor}">${fmtDM(t)}</text>`;
    else if (h !== 1 && h !== 23 && (EV_PX_H >= 26 || h % 2 === 1)) axis += `<text class="ev-ax" x="${n1(x)}" y="${axy}" text-anchor="${anchor}">${pad(h)}h</text>`;
  }
  const bars = evBars(acts, X, W, { base, max: EV_BAR, wb: 14, wr: 9 });
  EV.g = { a, b, W, pad: EV_PAD, X, pts, acts, events, sc, base, H };
  const yax = evTicks(sc).map(t => `<span style="top:${n1(sc.y(t))}px">${t}</span>`).join('');
  return { ...win, html: `<div class="ev-plot"><div class="ev-y" aria-hidden="true" style="height:${H}px"><b>mg/dL</b>${yax}${evFastTick(sc)}${hasUI ? `<em style="top:${base - EV_BAR - 24}px">UI</em><span style="top:${base - EV_BAR}px">${EV_DOSE_REF}</span><span style="top:${base - EV_BAR / 2}px">${EV_DOSE_REF / 2}</span>` : ''}</div>
    <div class="ev-scroll" data-noswipe tabindex="0" aria-label="Linha do tempo por hora. Deslize para os lados."><svg class="ev-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${pts.length} medições, ${acts.length} registros de aplicação ou medicamento, ${events.length} alterações do tratamento">
      ${evBand(sc, 0, W)}${evGapBands(curve, X, W, EV_GT - 16, base)}${grid}${evGuides(acts, X, EV_GT - 16, base)}${evCurve(curve, X, sc, 'ev-zf')}${evFast(sc, W)}${evGapMarks(curve, X, W, EV_GT - 6)}<line class="ev-base" x1="0" x2="${W}" y1="${base}" y2="${base}"/>${hasUI ? `<line class="ev-ref" x1="0" x2="${W}" y1="${base - EV_BAR}" y2="${base - EV_BAR}"/>` : ''}${bars}${evMarks(events, X, W, mky)}
      <line class="ev-cur" y1="${EV_GT - 16}" y2="${base}" hidden/>${pts.map(p => `<circle class="ev-pt z-${evZ(p)}" cx="${n1(X(p.ts))}" cy="${n1(sc.y(p.glucose))}" r="5"/>`).join('')}${evBubbles(pts, X, sc, W)}${axis}</svg></div></div>` };
}
/* legenda por categoria visual (nomes completos ficam na lista e nos detalhes) */
function evLegend(acts, events, short) {
  const have = evLegRoles(acts), noIns = evMode(S.plan, 'all', acts.filter(d => d.t === 'dose'), acts.filter(d => d.t === 'med')) === 'med' && !have.length;
  const roles = EV_LEG.filter(([r]) => (!noIns && (r === 'rapida' || r === 'basal')) || have.some(h => h[0] === r));
  const zones = `<span class="ev-lg-g"><svg class="ev-lg-c" viewBox="0 0 26 12" aria-hidden="true"><path class="ev-z-low" d="M1 9Q4 11 8 8"/><path class="ev-z-ok" d="M8 8Q13 3 17 5"/><path class="ev-z-high" d="M17 5Q21 7 25 2"/></svg><span>Glicemia<small>linha verde de ${LIM.low} a ${LIM.high} · vai a vermelho forte acima e fraco abaixo · pontos em jejum: vermelho acima de ${FAST.high}</small></span></span>`;
  const dose = acts.some(d => d.t === 'dose') ? roles.map(([r, l]) => `<span><i class="ln ${r}"></i>Horário: ${l.replace('Insulina ', '').toLowerCase()}</span>`).join('') + '<span><i class="r bar"></i>Barra: quantidade</span>' : '';
  return `<div class="ev-leg${short ? '' : ' box'}">${zones}<span><i class="f"></i>Faixa de referência: ${LIM.low}–${LIM.high} mg/dL</span><span><i class="fast"></i>Limite de jejum: ${FAST.high} mg/dL</span><span><i class="day"></i>Virada do dia (00h)</span><span><i class="gap"></i>Mais de 10 h sem medições</span>${roles.map(([r, l]) => `<span><i class="r ${r}"></i>${l}</span>`).join('')}${dose}${acts.some(d => d.t === 'med') ? '<span><i class="m"></i>Medicamento utilizado</span>' : ''}${events.length ? '<span><i class="e"></i>Alteração do tratamento</span>' : ''}</div>`;
}
function evHelp(D) {
  const mode = evMode(S.plan, D.sel, D.doses, D.intakes), med = mode === 'med';
  return `<details class="card ev-help"${EV.help === false ? '' : ' open'}><summary>Como interpretar</summary><div class="ev-help-b">
    ${med ? '' : `<p><i class="ln rapida"></i>Linha tracejada azul: horário da insulina rápida.</p><p><i class="ln basal"></i>Linha tracejada roxa: horário da insulina basal. O quadro da aplicação usa a mesma cor.</p>`}<p><i class="day"></i>Linha branca contínua (escura no tema claro) e selo 00h: virada do dia.</p>${med ? '' : `<p><i class="bar"></i>Barra inferior: quantidade aplicada (topo = ${EV_DOSE_REF} UI; ▲ passa disso). ○ = dose não informada.</p>`}
    <p>◆ Medicamento utilizado. Círculo com símbolo: alteração do tratamento (não é aplicação).</p><p>A cor da linha segue a faixa ${LIM.low}–${LIM.high}. A linha tracejada ciano é o limite de jejum (${FAST.high} mg/dL): medição em jejum acima dele tem o ponto vermelho.</p>
    <p>${med ? '“Última dose” mostra o medicamento registrado; “Últimas 24 h” conta as doses registradas; “Doses tomadas hoje” compara com os horários de Meu tratamento. Confirmar o aviso do lembrete não cria registro.' : mode === 'mix' ? '“Resumo de hoje” separa as UI de insulina das doses de medicamentos; elas nunca são somadas entre si. Confirmar o aviso do lembrete não cria registro.' : 'Os cards “Última aplicação” e “Últimas 24 h” têm a cor da insulina aplicada por último. “UI aplicadas hoje” soma as doses informadas desde 00h até agora; não é insulina ainda ativa.'}</p>
    <p><i class="gap"></i>Faixa branca translúcida (cinza no tema claro): mais de 10 h sem medições. A linha só liga os registros.</p><p>↔ Deslize para ver as horas. Toque numa medição ou aplicação para ver os detalhes.${D.noTime ? ` ${D.noTime} medição(ões) sem horário não aparecem.` : ''}</p></div></details>`;
}
/* por que não há o que mostrar */
function evNotes(D, pts, acts, events) {
  const out = [], med = evMode(S.plan, D.sel, D.doses, D.intakes) === 'med', doses = acts.filter(d => d.t === 'dose'), takes = acts.filter(d => d.t === 'med');
  if (!pts.length && !acts.length && !events.length) out.push('Nenhum registro neste período.');
  if (!pts.length) out.push(!D.pts.length && D.noTime ? 'Nenhuma medição com horário válido (há medições sem horário).' : 'Nenhuma medição com horário neste período.');
  if (!med && !doses.length) out.push('Nenhuma aplicação de insulina registrada neste período.');
  else if (!med && doses.every(d => !d.units)) out.push('Nenhuma dose informada neste período.');
  if ((med || (D.sel === 'all' && (S.plan.meds || []).some(m => m.name && !m.sug))) && !takes.length) out.push('Nenhum medicamento utilizado registrado neste período.');
  if (!events.length) out.push('Nenhuma alteração do tratamento neste período.');
  return out.map(t => `<p class="hint ev-note">${t}</p>`).join('');
}
/* ---------- card do Início: os últimos 3 dias COM registros, lado a lado, com rolagem lateral. Ignora o filtro da tela. ---------- */
const EV_MDAYS = 3, EV_MPAD = 28, EV_MSKIP = 28;
function evCard() {
  const D = evData('all'), all = evActs(D), rec = D.pts.concat(all).map(x => x.ts);
  const days = evLastDays(rec, EV_MDAYS), list = days.length ? days : [evDay0(Date.now())];
  const next = d => evDay0(addDays(d, 1)), inDays = x => list.some(d => x.ts >= d && x.ts < next(d));
  const pts = D.pts.filter(inDays), acts = all.filter(inDays), events = D.events.filter(inDays);
  const last = days.length ? Math.max(...pts.concat(acts).map(x => x.ts)) : 0;
  /* cerca de um dia aparece de cada vez; os outros estão ao deslizar */
  const view = document.getElementById('view'), vw = Math.max(220, ((view && view.clientWidth) || 360) - 96), pxh = Math.max(18, vw / 24), DW = 24 * pxh;
  let off = EV_MPAD; const at = list.map((d, i) => { if (i && next(list[i - 1]) !== d) off += EV_MSKIP; const x = off; off += DW; return x; });
  const W = Math.round(off + EV_MPAD), X = t => { let i = list.length - 1; while (i && t < list[i]) i--; return at[i] + (t - list[i]) / EV_HR * pxh; };
  const sc = evYScale(pts, 30, 110);
  const hasDose = acts.some(d => d.t === 'dose'), hasUI = acts.some(d => d.t === 'dose' && d.units), strip = !hasDose && (acts.length || events.length);
  /* a área de UI só existe com aplicação; tomadas e alterações sozinhas usam uma faixa baixa, sem escala */
  const base = hasDose ? 110 + 10 + EV_SQ + 10 + 30 : 140, axisY = hasDose || strip ? base + 29 : 130, H = axisY + 17, bottom = hasDose || strip ? base : 112;
  const step = pxh >= 30 ? 2 : 3;
  let m = evBand(sc, 0, W);
  list.forEach((d, i) => {
    for (let h = 0; h < 24; h += step) { const x = at[i] + h * pxh; m += `<line class="ev-grid${h ? '' : ' d'}" x1="${n1(x)}" x2="${n1(x)}" y1="14" y2="${bottom}"/>${h ? `<text class="ev-ax" x="${n1(x)}" y="${axisY}" text-anchor="middle">${pad(h)}h</text>` : evMidnight(x, axisY, fmtDM(d), 38)}`; }
    if (i && next(list[i - 1]) !== d) m += `<line class="ev-base" x1="${n1(at[i] - EV_MSKIP / 2)}" x2="${n1(at[i] - EV_MSKIP / 2)}" y1="14" y2="${bottom}" stroke-dasharray="2 5"/><text class="ev-gaptx ev-skip" x="${n1(at[i] - EV_MSKIP / 2)}" y="10" text-anchor="middle">⋯</text>`;
  });
  /* a curva nunca atravessa dias sem registro */
  const runs = list.reduce((l, d) => { const r = l[l.length - 1]; if (r && r[1] === d) r[1] = next(d); else l.push([d, next(d)]); return l; }, []).map(([a, b]) => pts.filter(p => p.ts >= a && p.ts < b));
  m += runs.map(r => evGapBands(r, X, W, 14, bottom)).join('') + evGuides(acts, X, 14, base) + runs.map((r, i) => evCurve(r, X, sc, 'ev-zm' + i) + evGapMarks(r, X, W, 10)).join('') + evFast(sc, W); // limite de jejum por cima da curva
  if (hasDose || strip) m += `<line class="ev-base" x1="0" x2="${W}" y1="${base}" y2="${base}"/>`;
  if (hasUI) m += `<line class="ev-ref" x1="0" x2="${W}" y1="${base - 30}" y2="${base - 30}"/>`;
  m += evBars(acts, X, W, { base, max: 30, wb: 12, wr: 8 }) + evMarks(events, X, W, base + 12);
  m += pts.map(p => `<circle class="ev-pt z-${evZ(p)}" cx="${n1(X(p.ts))}" cy="${n1(sc.y(p.glucose))}" r="4"/>`).join('') + evBubbles(pts, X, sc, W, 130);
  if (!pts.length) m += `<text class="ev-ax" x="${n1(W - EV_MPAD - 90)}" y="58" text-anchor="middle">Sem medições nestes dias</text>`;
  const yax = [LIM.high, LIM.low].map(t => `<span style="top:${n1(sc.y(t))}px">${t}</span>`).join('') + evFastTick(sc) + (hasUI ? `<em style="top:${base - 54}px">UI</em><span style="top:${base - 30}px">${EV_DOSE_REF}</span>` : '');
  /* resumo do card recolhido no Início: a última glicemia e a última aplicação ou tomada, sem novos cálculos */
  const lp = D.pts[D.pts.length - 1], la = all.filter(x => x.t !== 'alt' && x.ts <= Date.now() + 5 * 60000).pop();
  const cpCol = (t, v, q, tom = '') => `<span class="ev-cpc sp${tom}"><small>${t}</small><b class="num">${v}</b><small class="num">${q ? `${fmtDM(q)} ${HM(q)}` : 'sem registros'}</small></span>`;
  const resumo = `<span class="ev-cp">${cpCol('Última glicemia', lp ? `${fn(lp.glucose, 0)} mg/dL` : '—', lp && lp.ts, lp ? spTom(evZ(lp) === 'ok') : '')}${cpCol(la && la.t !== 'dose' ? 'Última tomada' : 'Última aplicação', la ? (la.units ? evUI(la.units) : 'registrada') : '—', la && la.ts)}</span>`;
  const upTo = last ? `até ${fmtDM(last)} ${HM(last)}` : 'sem registros';
  const which = !days.length ? 'Nenhum registro ainda' : `${days.length > 1 ? `Últimos ${days.length} dias` : 'Último dia'} com registros (${days.map(d => fmtDM(d)).join(' · ')})`;
  const where = days.length > 1 ? 'nos dias mostrados' : 'no dia mostrado';
  const none = !days.length ? '' : !hasDose ? `Nenhuma aplicação de insulina ${where}.` : !hasUI ? `Nenhuma dose informada ${where}.` : '';
  return `<div class="pn-c pn-evotrat wide" role="button" tabindex="0" data-act="go" data-r="evolucao" aria-label="Tratamento e Evolução, ${upTo}. Toque para abrir.">${pnHead('trend', 'Tratamento e Evolução')}
    <span class="pn-sub ev-cs"><b>${esc(D.name)}</b><span class="num">${upTo}</span></span>
    ${resumo}<div class="ev-mwrap" style="height:${H}px"><div class="ev-y" aria-hidden="true">${yax}</div>
      <div class="ev-mscroll" data-noswipe data-last="${last ? n1(X(last)) : ''}"><svg class="ev-mini" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${m}</svg></div></div>
    ${evLegend(acts, events, true)}${none ? `<span class="pn-sub">${none}</span>` : ''}
    <span class="pn-sub ev-prev">${which} · deslize ↔ · <b>Ver histórico completo ›</b></span></div>`;
}

/* ---------- tela completa ---------- */
function evKpis(D) {
  const mode = evMode(S.plan, D.sel, D.doses, D.intakes), med = mode === 'med', mix = mode === 'mix';
  const list = evActs(D).filter(x => mode === 'mix' || x.t === (med ? 'med' : 'dose')), last = list.filter(x => x.ts <= Date.now() + 5 * 60000).pop(), p = D.pts[D.pts.length - 1];
  const day = list.filter(x => x.ts > Date.now() - EV_DAY && x.ts <= Date.now()), basal = day.filter(x => x.role === 'basal').length;
  const takes = day.filter(x => x.t === 'med'), apps = day.length - takes.length, today = evMedToday(S.plan, D.intakes, Date.now(), D.sel);
  const names = l => [...new Set(l.map(x => x.name))].map(n => `${esc(n)} ${l.filter(x => x.name === n).length}`).join(' · ');
  const medLines = today.rows.map(r => `${esc(r.name)}: ${r.times.length ? `${r.taken} de ${r.times.length} (${r.times.join(', ')})` : `${r.taken} · sem horário previsto`}`).join('<br>');
  const lastMed = last && last.t === 'med';
  /* soma das UI informadas hoje (desde 00h), por tipo: só descreve o que foi registrado (não é insulina ativa) */
  const ins = D.doses.filter(x => x.ts >= evDay0(Date.now()) && x.ts <= Date.now() + 5 * 60000), sum = l => l.reduce((t, x) => t + (x.units || 0), 0);
  const parts = [['rapida', 'rápida'], ['basal', 'basal'], ['mista', 'pré-misturada'], ['outra', 'outra']].map(([r, n]) => [sum(ins.filter(x => x.role === r)), n]).filter(([u]) => u).map(([u, n]) => `${fn(u, 1)} ${n}`);
  const noDose = ins.filter(x => !x.units).length;
  const uiSub = [parts.join(' · '), noDose ? `${noDose} sem dose` : ''].filter(Boolean).join(' · ') || 'nenhuma aplicação hoje';
  /* cor dos cards de insulina: a da última aplicação */
  const role = !last ? '' : lastMed ? ' ins med' : ` ins ${last.role}`;
  const IC = { drop: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.500 6-11 6-11z', sum: 'M17 5H7l6 7-6 7h10', clock: 'M12 3a9 9 0 1 0 .1 0M12 7v5l3 2' };
  /* última medição: mesmas bordas e cores dos cards do Início (verde dentro da faixa, vermelho fora) */
  const zp = p ? evZ(p) : '', st = !p ? '' : zp === 'ok' ? ' st-ok' : ` st-bad ${zp}`;
  const k = (l, v, sub, cls, ic) => `<div class="card ev-kpi ${cls || ''}">${ic ? `<svg viewBox="0 0 24 24" aria-hidden="true">${ic === 'syr' ? MIC.seringa : `<path d="${IC[ic]}"/>`}</svg>` : ''}<div><span>${l}</span><b class="num">${v}</b><small>${sub}</small></div></div>`;
  return `<div class="ev-kpis">${k('Última medição', p ? `${fn(p.glucose, 0)} <em>mg/dL</em>` : '—', p ? `${fmtDM(p.ts)} ${HM(p.ts)}` : 'nenhuma', 'm' + st, 'drop')}
    ${k(med ? 'Última dose' : mix ? 'Última aplicação ou dose' : 'Última aplicação', !last ? '—' : lastMed ? esc(last.qty || last.name) : `${last.units ? evUI(last.units) : 'sem dose'} <em>– ${esc(evShort(last.name))}</em>`, last ? `${lastMed ? esc(last.name) + ' · ' : ''}${fmtDM(last.ts)} ${HM(last.ts)}` : 'nenhum registro', 'a' + role, lastMed ? '' : 'syr')}
    ${k('Últimas 24 h', day.length, med ? (day.length ? `doses · ${names(takes)}` : 'nenhuma dose registrada') : mix ? `${apps} ${apps === 1 ? 'aplicação' : 'aplicações'} · ${takes.length} ${takes.length === 1 ? 'dose' : 'doses'} de medicamento` : D.sel === 'all' ? `aplicações · ${basal} basal` : 'aplicações', 'd' + role, 'clock')}${med ? k('Doses tomadas hoje', today.total, medLines || 'nenhuma dose registrada', 'u ins med', 'clock') : mix ? k('Resumo de hoje', sum(ins) ? `${fn(sum(ins), 1)} <em>UI</em>` : '—', `${uiSub}<br>${medLines}`, 'u ins', 'sum') : k('UI aplicadas hoje', sum(ins) ? `${fn(sum(ins), 1)} <em>UI</em>` : '—', uiSub, 'u ins', 'sum')}</div>`;
}
const evNear = (D, x) => { const around = D.pts.filter(r => Math.abs(r.ts - x.ts) <= EV_NEAR_MS); return { bef: around.filter(r => r.ts <= x.ts).pop(), aft: around.find(r => r.ts > x.ts) }; };
function evTable(D) {
  const list = evActs(D).reverse();
  if (!list.length) return '<div class="card ev-tab"><b class="ev-th">Registros</b><p class="hint">Nenhuma aplicação ou medicamento utilizado registrado. Isso não quer dizer que não houve uso.</p></div>';
  const show = list.slice(0, 6 + EV.n), g = (l, r) => `<span><em>${l}:</em> ${r ? `<i class="${evTone(r).trim()}">${fn(r.glucose, 0)}</i> às ${HM(r.ts)}${evDay0(r.ts) === evDay0(r.x) ? '' : ` (${fmtDM(r.ts)})`}` : 'sem medição'}</span>`;
  return `<div class="card ev-tab"><div class="row sp"><b class="ev-th">Registros</b><span class="row ev-pn">${EV.n ? '<button type="button" class="btn sm" data-act="ev-less">Ver menos</button>' : ''}${show.length < list.length ? '<button type="button" class="btn sm" data-act="ev-all">Ver mais</button>' : ''}</span></div>
    <div class="ev-list"><div class="ev-head" aria-hidden="true"><span>Data</span><span>Horário</span><span>Tratamento</span><span>Dose</span><span>Glicemia antes e depois</span></div>${show.map(x => { const { bef, aft } = evNear(D, x), dose = x.t === 'dose';
      const tipo = !dose ? 'medicamento' : x.role === 'basal' ? 'basal' : x.role === 'rapida' ? 'rápida' : x.role === 'mista' ? 'pré-misturada' : 'outra';
      return `<button type="button" class="ev-item" data-act="ev-row" data-k="${x.t}" data-id="${esc(x.id)}"><span class="d num">${fmtDM(x.ts)}</span><span class="h num">${HM(x.ts)}</span><span class="n">${esc(x.name)} <small class="${dose ? x.role : 'med'}">${tipo}</small></span><b class="q num">${!dose ? esc(x.qty || 'não informada') : x.units ? evUI(x.units) : 'não informada'}</b><span class="g num">${g('Antes', bef && { ...bef, x: x.ts })}${g('Depois', aft && { ...aft, x: x.ts })}</span></button>`; }).join('')}</div>
    <p class="hint">Dose é a registrada, não a prescrita. Antes e depois (mg/dL): medição mais próxima em até 3 h. A proximidade no tempo não indica causa.</p></div>`;
}
function evMedsHTML() {
  const meds = evChoices(S.plan), list = evIntakes(S.plan).reverse().slice(0, 5);
  if (!meds.length && !list.length) return '';
  return `<div class="card ev-meds"><b>Medicamentos utilizados</b><p class="hint">Só entram no gráfico os medicamentos utilizados que você registrar. Sem registro não quer dizer que não houve uso.</p>
    ${meds.length ? '<button type="button" class="btn full" data-act="ev-take">Registrar medicamento utilizado</button>' : ''}
    ${list.map(x => `<div class="row sp ev-mr"><span>${esc(x.name)}${x.qty ? ' · ' + esc(x.qty) : ''}<small class="dim num">${evWhen(x.ts)}</small></span><button type="button" class="btn sm" data-act="ev-take-del" data-id="${esc(x.id)}">Excluir</button></div>`).join('')}</div>`;
}
function viewEvolucao() {
  const D = evData(), vw = Math.max(240, ((document.getElementById('view') || document.body).clientWidth || 360) - 68), G = evGraph(D, vw);
  let h = banners() + `<div class="ev-top"><p>Glicemia e aplicações por horário</p><select class="in" id="ev-sel" data-ev="sel" aria-label="Tratamento">${D.opts.map(([k, l]) => `<option value="${esc(k)}"${k === D.sel ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
    <div class="ev-nav"><button type="button" class="btn sm" data-act="ev-move" data-k="-1" aria-label="Horas anteriores">‹</button><input class="in" type="date" data-ev="day" aria-label="Ir para o dia" value="${esc(EV.end ? isoDate(new Date(EV.goto)) : '')}" max="${isoDate(new Date())}"><button type="button" class="btn sm" data-act="ev-move" data-k="1" aria-label="Horas seguintes">›</button><button type="button" class="btn sm" data-act="ev-now">Recente</button></div>`;
  h += `<div class="card ev-card"><div class="ev-hd"><svg viewBox="0 0 24 24" class="ev-hi" aria-hidden="true"><path d="M5 20v-6M12 20V9M19 20V4"/></svg><b>Glicemia × Tratamento</b><span class="ev-per"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16v14H4zM4 10h16M8 3v5M16 3v5"/></svg><span class="ev-range num" aria-live="off"></span></span></div>
    ${G.html}${evLegend(EV.g.acts, EV.g.events)}
    ${evNotes(D, EV.g.pts, EV.g.acts, EV.g.events)}</div>`;
  h += `<div id="ev-det" aria-live="polite">${evDetail(D)}</div>` + evKpis(D) + evHelp(D) + evTable(D) + evMedsHTML();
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
  if (p.t === 'multi') return `<div class="card ev-det"><b>Registros nesse ponto. Qual deseja ver?</b>${p.list.map(c => { const g = c.t === 'g', r = (g ? D.pts : c.t === 'e' ? D.events : c.t === 'med' ? D.intakes : D.doses).find(i => i.id === c.id); return !r ? '' : `<button type="button" class="btn full ev-opt" data-act="ev-choose" data-k="${c.t}" data-id="${esc(c.id)}">${HM(r.ts)} · ${g ? fn(r.glucose, 0) + ' mg/dL (medição)' : c.t === 'e' ? 'Alteração: ' + esc(r.name) : c.t === 'med' ? 'Medicamento: ' + esc(r.name) : (r.units ? evUI(r.units) : 'sem dose') + ' ' + esc(r.name)}</button>`; }).join('')}</div>`;
  const list = p.t === 'g' ? D.pts : p.t === 'e' ? D.events : p.t === 'med' ? D.intakes : D.doses, x = list.find(i => i.id === p.id); if (!x) return '';
  let title = '', rows = '';
  if (p.t === 'g') {
    title = 'Medição';
    const near = D.doses.filter(d => Math.abs(d.ts - x.ts) <= EV_NEAR_MS), meds = D.intakes.filter(d => Math.abs(d.ts - x.ts) <= EV_NEAR_MS);
    rows = evRow('Valor', fn(x.glucose, 0) + ' mg/dL') + evRow('Em relação à referência', `${{ low: 'Abaixo', ok: 'Dentro', high: 'Acima' }[evZ(x)]} (${LIM.low}–${highOf(x)} mg/dL${x.context === 'jejum' ? ', jejum' : ''})`) + evRow('Data e horário', evWhen(x.ts)) + evRow('Contexto', evCtx(x)) + evRow('Refeição', evMealTxt(x.ts))
      + evRow('Aplicações de insulina próximas (até 3 h)', near.map(d => `${d.name} ${d.units ? evUI(d.units) : 'dose não informada'} às ${HM(d.ts)}`).join('; ') || 'nenhuma registrada')
      + evRow('Medicamentos utilizados próximos (até 3 h)', meds.map(d => `${d.name} ${d.qty || 'quantidade não informada'} às ${HM(d.ts)}`).join('; ') || 'nenhuma registrada');
  } else if (p.t === 'e') {
    title = 'Alteração do tratamento';
    rows = evRow('Tipo', EV_CATS[x.cat] || EV_CATS.other) + evRow('O que mudou', thDesc(x)) + evRow('Tratamento', x.name) + evRow('Data efetiva', x.dateOnly ? fmtDate(thIso(x.ts)) : evWhen(x.ts))
      + (x.cat === 'dose' ? evRow('Dose prescrita anterior', x.from || 'não informada') + evRow('Nova dose prescrita', x.to || 'não informada') : evRow('Dose cadastrada', x.dose))
      + evRow('Horários', x.sched) + evRow('Observação', x.note);
  } else {
    const dose = p.t === 'dose', { bef, aft } = evNear(D, x);
    title = dose ? 'Aplicação registrada' : 'Medicamento utilizado';
    rows = evRow(dose ? 'Insulina' : 'Medicamento', x.name) + (dose ? evRow('Quantidade aplicada', x.units ? evUI(x.units) : 'não informada') + evRow('Classificação', EV_ROLES[x.role]) : evRow('Quantidade utilizada', x.qty || 'não informada'))
      + evRow('Data e horário', evWhen(x.ts)) + evRow(dose ? 'Dose prescrita no cadastro atual' : 'Prescrição no cadastro atual', !x.prescrita ? 'não informada' : /^\d+([.,]\d+)?$/.test(String(x.prescrita).trim()) ? `${x.prescrita} UI` : x.prescrita)
      + evRow('Medição antes (até 3 h)', bef ? `${fn(bef.glucose, 0)} mg/dL às ${HM(bef.ts)}` : 'nenhuma registrada') + evRow('Medição depois (até 3 h)', aft ? `${fn(aft.glucose, 0)} mg/dL às ${HM(aft.ts)}` : 'nenhuma registrada') + evRow('Refeição', evMealTxt(x.ts)) + (x.prescrita ? '<p class="hint">A prescrição acima é a do cadastro de hoje; o registro não guarda a que valia na data.</p>' : '');
  }
  return `<div class="card ev-det"><div class="row sp"><b>${title}</b>${pick ? '' : '<span class="row ev-pn"><button type="button" class="btn sm" data-act="ev-pn" data-k="-1" aria-label="Anterior">‹</button><button type="button" class="btn sm" data-act="ev-pn" data-k="1" aria-label="Seguinte">›</button></span>'}</div>${rows}</div>`;
}
/* linha vertical no item escolhido */
function evCursor() {
  const c = document.querySelector('.ev-svg .ev-cur'), p = EV.picked, G = EV.g; if (!c || !G) return;
  document.querySelectorAll('.ev-svg [data-dose], .ev-svg [data-bar]').forEach(el => el.classList.toggle('sel', !!p && p.t === 'dose' && (el.dataset.dose || el.dataset.bar) === p.id));
  const list = !p || p.t === 'multi' ? [] : p.t === 'g' ? G.pts : p.t === 'e' ? G.events : G.acts, x = list.find(i => i.id === (p && p.id));
  if (x) { c.setAttribute('x1', G.X(x.ts)); c.setAttribute('x2', G.X(x.ts)); c.removeAttribute('hidden'); c.style.display = ''; } else c.style.display = 'none';
}
function evPick(t, id) {
  EV.picked = { t, id }; const d = document.getElementById('ev-det'); if (d) d.innerHTML = evDetail(evData()); evCursor();
}
document.addEventListener('click', e => {
  const s = e.target.closest && e.target.closest('.ev-svg');
  if (!s || !EV.g) return;
  const r = s.getBoundingClientRect(), x = (e.clientX - r.left) * (EV.g.W / r.width), y = (e.clientY - r.top) * (EV.g.H / r.height), G = EV.g;
  const row = e.target.closest('[data-dose]'); if (row) return evPick('dose', row.dataset.dose);   /* rótulo tocado: sem dúvida */
  const pt = (t, i, px, y0, y1) => ({ t, id: i.id, x: px, y0, y1 });
  const hit = evHit(G.pts.map(i => pt('g', i, G.X(i.ts), G.sc.y(i.glucose), G.sc.y(i.glucose)))
    .concat(G.acts.map(i => i.t === 'dose' ? pt('dose', i, G.X(i.ts), EV_GT - 16, G.base) : pt('med', i, G.X(i.ts), G.base - 7, G.base - 7)),
      G.events.map(i => pt('e', i, G.X(i.ts), G.base + 12, G.base + 12))), x, y);
  if (hit.length === 1) evPick(hit[0].t, hit[0].id);
  else if (hit.length) { EV.picked = { t: 'multi', list: hit.map(c => ({ t: c.t, id: c.id })) }; const d = document.getElementById('ev-det'); if (d) d.innerHTML = evDetail(evData()); evCursor(); }
});

/* ---------- posição da rolagem: abre no registro mais recente e se mantém nos redesenhos ---------- */
function evRangeText(sc) {
  const el = document.querySelector('.ev-range'), G = EV.g; if (!el || !G) return;
  const t0 = G.a + Math.max(0, sc.scrollLeft - G.pad) / EV_PX_H * EV_HR, t1 = Math.min(G.b, t0 + sc.clientWidth / EV_PX_H * EV_HR);
  /* hora ou data que ficaria pela metade na borda da rolagem some até caber inteira */
  sc.querySelectorAll('text.ev-ax').forEach(x => { const c = +x.getAttribute('x') - sc.scrollLeft, h = x.classList.contains('d') ? 17 : 11; x.style.visibility = c - h < 0 || c + h > sc.clientWidth ? 'hidden' : ''; });
  const f = t => `${fmtDM(t)} ${pad(new Date(t).getHours())}h`; el.textContent = f(t0) + ' – ' + f(t1);
}
/* ao abrir: nenhum rótulo fica pela metade na borda, sem tirar o último registro da tela */
function evSnapCards(el, lastX) {
  const cards = [...el.querySelectorAll('.ev-dose .card')].map(c => [+c.getAttribute('x'), +c.getAttribute('x') + +c.getAttribute('width')]);
  for (let i = 0; i < cards.length; i++) {
    const sl = el.scrollLeft, cut = cards.find(([l, r]) => l < sl && r > sl); if (!cut) return;
    el.scrollLeft = lastX - (cut[0] - 4) <= el.clientWidth - 14 ? cut[0] - 4 : cut[1] + 4;
    if (el.scrollLeft === sl) return;
  }
}
function evAfterRender() {
  const sc = document.querySelector('.ev-scroll'), G = EV.g; if (!sc || !G) return;
  const sig = [EV.end, evSel()].join('|'), last = Math.max(0, ...G.pts.concat(G.acts).map(x => x.ts)), keep = sig === EV.sig && EV.scrollT != null;
  sc.scrollLeft = keep ? G.X(EV.scrollT) : EV.goto ? G.X(EV.goto) : last ? G.X(last) - sc.clientWidth + 36 : sc.scrollWidth;
  if (!keep) evSnapCards(sc, last ? G.X(last) : 0);
  const save = () => { EV.scrollT = G.a + (sc.scrollLeft - G.pad) / EV_PX_H * EV_HR; evRangeText(sc); };
  EV.sig = sig; save();
  sc.addEventListener('scroll', save, { passive: true }); evCursor();
}
/* card do Início: abre no registro mais recente e mantém a posição nos redesenhos */
function evFitMini() {
  document.querySelectorAll('.ev-mscroll:not([data-ready])').forEach(el => {
    if (!el.clientWidth) return; el.dataset.ready = '1';
    const last = +el.dataset.last, key = el.dataset.last + '|' + evSel();
    if (EV.mkey === key) el.scrollLeft = EV.mscroll;
    else { el.scrollLeft = last ? last - el.clientWidth + 36 : el.scrollWidth; if (last) evSnapCards(el, last); }
    EV.mkey = key; EV.mscroll = el.scrollLeft;
    el.onscroll = () => { EV.mscroll = el.scrollLeft; evMiniLabels(el); }; evMiniLabels(el);
  });
}
/* hora, data ou rótulo de medição que ficaria pela metade na borda some até caber inteiro */
function evMiniLabels(el) {
  el.querySelectorAll('text.ev-ax, text.ev-gaptx, .ev-bub').forEach(n => { const r = n.getBBox(), l = r.x - el.scrollLeft; n.style.visibility = l < -1 || l + r.width > el.clientWidth + 1 ? 'hidden' : ''; });
}
window.addEventListener('resize', () => { document.querySelectorAll('.ev-mscroll[data-ready]').forEach(s => s.removeAttribute('data-ready')); evFitMini(); });
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('pn-evotrat') && e.target.dataset.act) { e.preventDefault(); e.target.click(); } });
new MutationObserver(() => { evFitMini(); const sc = document.querySelector('.ev-scroll:not([data-ready])'); if (sc) { sc.dataset.ready = '1'; evAfterRender(); } }).observe(document.documentElement, { childList: true, subtree: true });

/* ---------- controles ---------- */
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-r="evolucao"]')) { EV.sig = ''; EV.scrollT = null; EV.end = ''; EV.goto = 0; EV.picked = null; } }, true);
document.addEventListener('toggle', e => { if (e.target.classList && e.target.classList.contains('ev-help')) EV.help = e.target.open; }, true);
document.addEventListener('change', e => {
  const el = e.target.closest && e.target.closest('[data-ev]'); if (!el) return;
  if (el.dataset.ev === 'sel') { EV.sel = el.value; EV.end = ''; EV.goto = 0; try { localStorage.setItem('tb-ev-sel', el.value); } catch (x) { } }
  else if (el.value) { EV.goto = mkTs(el.value, '00:00'); EV.end = isoDate(new Date(addDays(mkTs(el.value, '12:00'), EV_SPAN >> 1))); EV.sig = ''; }
  else { EV.end = ''; EV.goto = 0; }
  EV.picked = null; render();
});
function evTakeSheet() {
  const meds = evChoices(S.plan), now = Date.now();
  if (!meds.length) return toast('Cadastre um medicamento em Meu tratamento.');
  const role = { basal: ' · basal', rapida: ' · rápida', mista: ' · pré-misturada' };
  openSheet(`<h2>Registrar medicamento utilizado</h2><form id="ev-take-f"><div class="field"><label class="fl" for="ev-tm">Medicamento</label><select class="in" id="ev-tm">${meds.map(m => `<option value="${esc(m.key)}">${esc(m.name)}${role[m.role] || ''}</option>`).join('')}</select></div>
    <div class="field"><label class="fl" for="ev-tq">Quantidade utilizada</label><input class="in" id="ev-tq" maxlength="60" placeholder="${evQtyHint(meds[0].key)}"></div>
    <div class="form-grid"><div class="field"><label class="fl" for="ev-td">Data</label><input class="in" type="date" id="ev-td" value="${isoDate(new Date(now))}" max="${isoDate(new Date(now))}" required></div><div class="field"><label class="fl" for="ev-th">Horário</label><input class="in" type="time" id="ev-th" value="${HM(now)}" required></div></div>
    <p class="hint" id="ev-te" role="alert"></p><button type="submit" class="btn pri full">Salvar</button></form>`);
}
document.addEventListener('submit', async e => {
  if (e.target.id !== 'ev-take-f') return; e.preventDefault();
  const med = evChoices(S.plan).find(m => m.key === $('#ev-tm').value), d = $('#ev-td').value, t = $('#ev-th').value, err = m => { $('#ev-te').textContent = m; };
  if (!med || !d || !t) return err('Escolha o medicamento, a data e o horário.');
  const ts = mkTs(d, t); if (ts > Date.now() + 5 * 60000) return err('O horário ainda não chegou.');
  const qty = $('#ev-tq').value.trim().slice(0, 60);
  if (e.target.dataset.busy) return;
  if (med.t === 'i') {
    /* insulina vai para o mesmo histórico de aplicações usado no restante do app */
    const un = parseUnits(qty.replace(/\s*(ui|u|unidades?)$/i, ''));
    if (un === 'bad') return err('Unidades: informe um número entre 0,5 e 300 (ou deixe em branco).');
    e.target.dataset.busy = '1';
    const kind = ocDoseKind(med.role, med.name, '');
    const r = await logAdd(kind, ts, un == null ? undefined : un, undefined, { insId: med.id, name: med.name, insulin: med.name, src: 'manual' });
    if (kind === 'basal' && (!S.ins.basalTs || r.ts > S.ins.basalTs)) S.ins.basalTs = r.ts;
    insSync(); await insSave(); closeSheet(); render(); return toast('Aplicação registrada.');
  }
  e.target.dataset.busy = '1';
  S.plan.intakes = (S.plan.intakes || []).concat([{ id: uid(), medId: med.id, name: med.name, qty, ts }]);
  await plSave(); closeSheet(); render(); toast('Medicamento utilizado registrado.');
});
const evQtyHint = key => String(key).startsWith('i:') ? 'Ex.: 8 UI' : 'Ex.: 1 comprimido';
document.addEventListener('change', e => { if (e.target.id === 'ev-tm') $('#ev-tq').placeholder = evQtyHint(e.target.value); });
document.addEventListener('click', async e => {
  const el = e.target.closest && e.target.closest('[data-act^="ev-"]'); if (!el) return; const a = el.dataset.act, k = el.dataset.k;
  if (a === 'ev-all') EV.n += 50;
  else if (a === 'ev-less') EV.n = 0;
  else if (a === 'ev-now') { EV.end = ''; EV.goto = 0; EV.sig = ''; EV.picked = null; }
  else if (a === 'ev-move') {
    const sc = document.querySelector('.ev-scroll'), G = EV.g; if (!sc || !G) return;
    const edge = +k < 0 ? sc.scrollLeft <= 1 : sc.scrollLeft >= sc.scrollWidth - sc.clientWidth - 1, D = evData(), w = evWindow(D, sc.clientWidth);
    if (!edge || !(+k < 0 ? w.older : w.newer)) { sc.scrollLeft += +k * sc.clientWidth * .8; return; }
    /* borda do trecho carregado: carrega o vizinho e continua na mesma hora */
    const at = +k < 0 ? G.a : G.b; EV.goto = at - (+k < 0 ? sc.clientWidth / EV_PX_H * EV_HR : 0);
    EV.end = isoDate(new Date(addDays(at, +k < 0 ? 1 : EV_SPAN - 1))); EV.sig = ''; EV.picked = null;
  }
  else if (a === 'ev-choose') evPick(k, el.dataset.id);
  else if (a === 'ev-row') return openSheet(evDetail(evData(), { t: k, id: el.dataset.id }) + '<button type="button" class="btn full" data-act="close" style="margin-top:12px">Fechar</button>');
  else if (a === 'ev-pn') {
    const D = evData(), p = EV.picked; if (!p) return;
    const list = p.t === 'g' ? D.pts : p.t === 'e' ? D.events : p.t === 'med' ? D.intakes : D.doses, i = list.findIndex(x => x.id === p.id), n = list[i + +k];
    if (n && EV.g && (n.ts < EV.g.a || n.ts >= EV.g.b)) { EV.picked = { t: p.t, id: n.id }; EV.goto = n.ts - 6 * EV_HR; EV.end = isoDate(new Date(addDays(n.ts, EV_SPAN >> 1))); EV.sig = ''; render(); return; }
    if (n) { evPick(p.t, n.id); const sc = document.querySelector('.ev-scroll'); if (sc && EV.g && n.ts >= EV.g.a && n.ts < EV.g.b) sc.scrollLeft = EV.g.X(n.ts) - sc.clientWidth / 2; }
    return;
  } else if (a === 'ev-take') return evTakeSheet();
  else if (a === 'ev-take-del') { if (!window.confirm('Excluir este registro de medicamento utilizado?')) return; S.plan.intakes = (S.plan.intakes || []).filter(x => x.id !== el.dataset.id); EV.picked = null; await plSave(); }
  else return;
  render();
});
TITLES.evolucao = 'Tratamento e Evolução'; MI.evolucao = '<path d="M3 17l5-6 4 3 4-7 5 5M3 21h18"/>'; VIEWS.evolucao = viewEvolucao;
