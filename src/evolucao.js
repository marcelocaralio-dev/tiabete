/* ================= Tratamento e Evolução · card do Início e tela completa ================= (núcleo: evolucao-core.js)
   Três camadas (glicemia, aplicações/tomadas, alterações do tratamento) no MESMO eixo de tempo e dentro da mesma área de rolagem.
   Exclusivamente histórico: não classifica, não recomenda, não interpreta. */
const EV = { sel: null, mode: 'cont', days: 7, day: '', end: '', from: '', to: '', picked: null, scroll: null, sig: '', g: null };
const EV_DAY = 864e5, EV_MAX_DAYS = 365, EV_H = 190;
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
/* intervalo [a, b) mostrado no modo atual */
function evWindow(D) {
  const tomorrow = evSplitNow();
  if (EV.mode === 'dia') { const a = EV.day ? mkTs(EV.day, '00:00') : evDay0(Date.now()); return { a, b: evDay0(addDays(a, 1)) }; }
  if (EV.mode === 'per') {
    if (EV.days === 0 && EV.from && EV.to && EV.from <= EV.to) { const a = mkTs(EV.from, '00:00'); return { a, b: Math.min(evDay0(addDays(mkTs(EV.to, '12:00'), 1)), addDays(a, EV_MAX_DAYS)) }; }
    const b = EV.end ? evDay0(addDays(mkTs(EV.end, '12:00'), 1)) : tomorrow; return { a: evDay0(addDays(b, -(EV.days || 30))), b };
  }
  const firsts = [D.pts[0], D.doses[0], D.intakes[0], D.events[0]].filter(Boolean).map(x => x.ts), first = firsts.length ? Math.min(...firsts) : Date.now();
  const limit = evDay0(addDays(tomorrow, -EV_MAX_DAYS)), view = evDay0(addDays(tomorrow, -(EV.days || 7)));
  return { a: Math.max(limit, Math.min(evDay0(first), view)), b: tomorrow, cut: first < limit };
}

/* ---------- desenho ---------- */
function evYScale(pts) {
  const v = pts.map(p => p.glucose), lo = Math.floor((Math.min(50, ...v) - 10) / 10) * 10, hi = Math.ceil((Math.max(200, ...v) + 10) / 10) * 10;
  return { lo, hi, y: g => 10 + (1 - (g - lo) / (hi - lo)) * (EV_H - 20) };
}
const evTicks = (lo, hi) => { const t = [LIM.low, 180]; if (hi > 260) t.push(Math.floor(hi / 100) * 100); return t.filter(x => x > lo && x < hi); };
function evDateAxis(a, b, X, W, pxDay, hourly) {
  let h = '';
  if (hourly) { for (let k = 0; k <= 24; k += 3) { const x = X(a + k * 3600e3); h += `<text class="ev-ax" x="${Math.min(W - 16, Math.max(16, x))}" y="12" text-anchor="middle">${pad(k)}h</text>`; } }
  else {
    const step = Math.max(1, Math.ceil(44 / pxDay));
    for (let t = a, i = 0; t < b; t = evDay0(addDays(t, 1)), i++) if (i % step === 0) h += `<text class="ev-ax" x="${X(t) + 3}" y="12">${fmtDM(t)}</text>`;
  }
  return h;
}
function evGrid(a, b, X, height, hourly, pxDay) {
  let h = '';
  if (hourly) for (let k = 0; k <= 24; k += 3) h += `<line class="ev-grid" x1="${X(a + k * 3600e3)}" x2="${X(a + k * 3600e3)}" y1="0" y2="${height}"/>`;
  else { const step = pxDay < 8 ? 7 : 1; for (let t = a, i = 0; t < b; t = evDay0(addDays(t, 1)), i++) if (i % step === 0) h += `<line class="ev-grid" x1="${X(t)}" x2="${X(t)}" y1="0" y2="${height}"/>`; }
  return h;
}
function evGlucoseSVG(pts, sc, X, W, r) {
  let h = evTicks(sc.lo, sc.hi).map(t => `<line class="ev-ref" x1="0" x2="${W}" y1="${sc.y(t)}" y2="${sc.y(t)}"/>`).join('');
  h += evSegments(pts).filter(s => s.length > 1).map(s => `<polyline class="ev-line" points="${s.map(p => X(p.ts).toFixed(1) + ',' + sc.y(p.glucose).toFixed(1)).join(' ')}"/>`).join('');
  return h + pts.map(p => `<circle class="ev-pt" cx="${X(p.ts).toFixed(1)}" cy="${sc.y(p.glucose).toFixed(1)}" r="${r}"/>`).join('');
}
const EV_ICON = {
  start: 'M-4 -5L5 0L-4 5Z', dose: 'M0 -6L6 0L0 6L-6 0Z', swap: 'M-5 -5H5V5H-5Z', pause: 'M-5 -5H-1V5H-5ZM1 -5H5V5H1Z', resume: 'M-5 -5L0 0L-5 5ZM0 -5L5 0L0 5Z', end: 'M-5 -2H5V2H-5Z', other: 'M0 -5A5 5 0 1 0 0.1 -5Z'
};
const evIcon = cat => EV_ICON[cat] || (cat === 'schedule' || cat === 'freq' || cat === 'type' ? EV_ICON.dose : EV_ICON.other);

/* monta as três camadas; devolve o HTML e guarda a geometria para os toques */
function evGraph(D, vw) {
  const { a, b, cut } = evWindow(D), hourly = EV.mode === 'dia', span = (b - a) / EV_DAY;
  const pxDay = hourly ? Math.max(vw, 720) : EV.mode === 'per' ? Math.max(vw / span, Math.min(vw / 7, 56)) : vw / (EV.days || 7);
  const W = Math.max(vw, Math.round(pxDay * span)), X = ts => (ts - a) / (b - a) * W, inW = x => x.ts >= a && x.ts < b;
  const pts = D.pts.filter(inW), sc = evYScale(pts), events = D.events.filter(inW);
  const acts = D.doses.filter(inW).map(d => ({ ...d, t: 'dose' })).concat(D.intakes.filter(inW).map(d => ({ ...d, t: 'med' }))).sort((x, y) => x.ts - y.ts);
  const rows = evLanes(acts.map(d => X(d.ts)), 22, 5), nr = Math.max(1, ...rows.map(r => r + 1)), RH = 34, AH = nr * RH + 4, maxU = Math.max(1, ...acts.map(d => d.units || 0));
  const label = pxDay >= 18;   /* dias muito comprimidos: os números se sobreporiam */
  const marks = acts.map((d, i) => {
    const x = X(d.ts), base = (rows[i] + 1) * RH;
    if (d.t === 'med') return `<path class="ev-med" d="M${x} ${base - 14}l6 6-6 6-6-6z"/>`;
    const bh = d.units ? 5 + d.units / maxU * 14 : 10;
    return `<rect class="ev-bar ${d.role}${d.units ? '' : ' none'}" x="${(x - 3.5).toFixed(1)}" y="${(base - 2 - bh).toFixed(1)}" width="7" height="${bh.toFixed(1)}" rx="2"/>${label ? `<text class="ev-val" x="${x.toFixed(1)}" y="${(base - 5 - bh).toFixed(1)}" text-anchor="middle">${d.units ? fn(d.units, 1) : '?'}</text>` : ''}`;
  }).join('');
  const lanes = [];   /* faixa pela extensão real do rótulo (à direita do marcador, ou à esquerda perto da borda) */
  const erows = events.map(e => { const x = X(e.ts), w = 16 + (EV_CATS[e.cat] || EV_CATS.other).length * 6.4, l = x > W - 74 ? x - w : x - 7, r = x > W - 74 ? x + 7 : x + w;
    let i = lanes.findIndex(end => l > end + 4); if (i < 0) i = lanes.length < 5 ? lanes.length : lanes.indexOf(Math.min(...lanes)); lanes[i] = r; return i; }), ne = Math.max(1, ...erows.map(r => r + 1)), EH = ne * 30 + 4;
  const emarks = events.map((e, i) => {
    const x = X(e.ts), y = erows[i] * 30 + 13, right = x > W - 74;
    return `<line class="ev-stem" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="0" y2="${y}"/><path class="ev-mk ${e.cat}" transform="translate(${x.toFixed(1)} ${y})" d="${evIcon(e.cat)}"/><text class="ev-lab" x="${(right ? x - 9 : x + 9).toFixed(1)}" y="${y + 4}"${right ? ' text-anchor="end"' : ''}>${esc(EV_CATS[e.cat] || EV_CATS.other)}</text>`;
  }).join('');
  EV.g = { a, b, W, X, pts, acts, events, sc };
  const svg = (layer, h, body, label) => `<svg class="ev-svg" data-ev-layer="${layer}" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" role="img" aria-label="${label}">${evGrid(a, b, X, h, hourly, pxDay)}${body}</svg>`;
  const axis = evTicks(sc.lo, sc.hi).map(t => `<span style="top:${sc.y(t)}px">${t}</span>`).join('');
  const lane = (t, sub) => `<div class="ev-lt"><b>${t}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;
  return { a, b, cut, html: `<div class="ev-plot"><div class="ev-y" aria-hidden="true"><div class="ev-yb" style="height:${EV_H}px">${axis}</div></div>
    <div class="ev-scroll" data-noswipe tabindex="0" aria-label="Gráfico no tempo. Deslize para os lados."><div class="ev-in" style="width:${W}px">
      ${lane('Glicemia (mg/dL)', pts.length ? '' : 'sem medições neste período')}${svg('g', EV_H, evGlucoseSVG(pts, sc, X, W, pxDay < 20 ? 2.5 : 4), pts.length + ' medições')}
      ${lane('Aplicações e tomadas registradas', acts.length ? '' : 'nenhum registro neste período')}${svg('a', AH, marks, acts.length + ' registros')}
      ${lane('Alterações do tratamento', events.length ? '' : 'nenhuma neste período')}${svg('e', EH, emarks, events.length + ' alterações')}
      <svg class="ev-svg" width="${W}" height="18" viewBox="0 0 ${W} 18" aria-hidden="true">${evDateAxis(a, b, X, W, pxDay, hourly)}</svg>
      <div class="ev-cur" hidden></div></div></div></div>` };
}

/* ---------- card do Início (largura total) ---------- */
function evCard() {
  const D = evData(), b = evSplitNow(), a = evDay0(addDays(b, -7)), W = 320, H = 96, X = ts => (ts - a) / (b - a) * W, inW = x => x.ts >= a && x.ts < b;
  const pts = D.pts.filter(inW), sc = evYScale(pts), y = g => 4 + (sc.y(g) - 10) / (EV_H - 20) * 56;
  let m = evSegments(pts).filter(s => s.length > 1).map(s => `<polyline class="ev-line" points="${s.map(p => X(p.ts).toFixed(1) + ',' + y(p.glucose).toFixed(1)).join(' ')}"/>`).join('');
  m += pts.map(p => `<circle class="ev-pt" cx="${X(p.ts).toFixed(1)}" cy="${y(p.glucose).toFixed(1)}" r="2.4"/>`).join('');
  m += D.doses.filter(inW).map(d => `<rect class="ev-bar ${d.role}" x="${(X(d.ts) - 1.2).toFixed(1)}" y="66" width="2.4" height="12" rx="1"/>`).join('');
  m += D.intakes.filter(inW).map(d => `<path class="ev-med" d="M${X(d.ts).toFixed(1)} 68l3.5 3.5-3.5 3.5-3.5-3.5z"/>`).join('');
  m += D.events.filter(inW).map(e => `<path class="ev-mk" transform="translate(${X(e.ts).toFixed(1)} 87) scale(.8)" d="${evIcon(e.cat)}"/>`).join('');
  const per = `${fmtDM(a)} – ${fmtDM(Date.now())} · 7 dias`;
  return `<button type="button" class="pn-c pn-evotrat wide" data-act="go" data-r="evolucao" aria-label="Tratamento e Evolução: ${esc(D.name)}, ${per}. Toque para abrir.">${pnHead('trend', 'Tratamento e Evolução')}
    <span class="pn-sub ev-cs"><b>${esc(D.name)}</b><span class="num">${per}</span></span>
    <svg class="ev-mini" viewBox="0 0 ${W} ${H}" aria-hidden="true">${m}${pts.length || D.doses.some(inW) || D.intakes.some(inW) ? '' : `<text class="ev-ax" x="${W / 2}" y="40" text-anchor="middle">Sem registros nos últimos 7 dias</text>`}</svg></button>`;
}

/* ---------- tela completa ---------- */
function evStats(D, a, b) {
  const s = evSummary(D.pts, D.doses, D.intakes, a, b, LIM.low, highOf), len = b - a, p = evSummary(D.pts, D.doses, D.intakes, a - len, a - 1, LIM.low, highOf);
  const cv = typeof mtAllowed === 'function' && mtAllowed();
  const rows = [['Média glicêmica', x => x.mean == null ? '—' : fm(x.mean) + ' mg/dL'], ['Mediana', x => x.median == null ? '—' : fn(x.median, 0) + ' mg/dL'], ['Medições na faixa', x => x.inRange == null ? '—' : fn(x.inRange, 0) + '%'],
    ['Variabilidade (desvio-padrão)', x => x.sd == null ? '—' : fn(x.sd, 0) + ' mg/dL']].concat(cv ? [['Coeficiente de variação', x => x.cv == null ? '—' : fn(x.cv, 0) + '%']] : [],
    [['Medições', x => x.n], ['Aplicações registradas', x => x.doses], ['Tomadas registradas', x => x.intakes]]);
  return `<details class="card ev-stats"><summary>Indicadores e comparação</summary><div class="tbl-wrap"><table class="t"><thead><tr><th></th><th>Período<small>${fmtDM(a)}–${fmtDM(b - 1)}</small></th><th>Anterior<small>${fmtDM(a - len)}–${fmtDM(a - 1)}</small></th></tr></thead>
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
const evChips = (act, list, cur, label) => `<div class="ev-chips" role="group" aria-label="${label}">${list.map(([k, l]) => `<button type="button" class="th-chip${String(cur) === String(k) ? ' on' : ''}" data-act="${act}" data-k="${k}" aria-pressed="${String(cur) === String(k)}">${l}</button>`).join('')}</div>`;
function viewEvolucao() {
  const D = evData();
  let h = banners() + `<div class="field"><label class="fl" for="ev-sel">Tratamento</label><select class="in" id="ev-sel" data-ev="sel">${D.opts.map(([k, l]) => `<option value="${esc(k)}"${k === D.sel ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
  h += evChips('ev-mode', EV_MODES, EV.mode, 'Navegação no tempo');
  if (EV.mode === 'cont') h += evChips('ev-days', [[7, '7 dias'], [15, '15 dias'], [30, '30 dias'], [90, '90 dias']], EV.days || 7, 'Quantos dias cabem na tela');
  if (EV.mode === 'per') h += evChips('ev-days', [[7, '7 dias'], [15, '15 dias'], [30, '30 dias'], [90, '90 dias'], [0, 'Personalizado']], EV.days, 'Tamanho do período');
  if (EV.mode === 'per' && EV.days === 0) h += `<div class="form-grid"><div class="field"><label class="fl" for="ev-from">De</label><input class="in" type="date" id="ev-from" data-ev="from" value="${esc(EV.from)}"></div><div class="field"><label class="fl" for="ev-to">Até</label><input class="in" type="date" id="ev-to" data-ev="to" value="${esc(EV.to)}"></div></div>`;
  const vw = Math.max(240, ((document.getElementById('view') || document.body).clientWidth || 360) - 64), G = evGraph(D, vw);
  if (EV.mode === 'dia' || (EV.mode === 'per' && EV.days)) h += `<div class="ev-nav"><button type="button" class="btn sm" data-act="ev-step" data-k="-1" aria-label="Período anterior">‹ Anterior</button><b class="num">${EV.mode === 'dia' ? fmtDate(isoDate(new Date(G.a))) : fmtDM(G.a) + ' – ' + fmtDM(G.b - 1)}</b><button type="button" class="btn sm" data-act="ev-step" data-k="1" aria-label="Próximo período"${G.b >= evSplitNow() ? ' disabled' : ''}>Próximo ›</button></div>`;
  h += `<div class="card ev-card">${G.html}
    <div class="ev-leg"><span><i class="g"></i>glicemia</span><span><i class="b"></i>basal</span><span><i class="r"></i>rápida e outras</span><span><i class="m"></i>medicamento</span><span><i class="e"></i>alteração</span></div>
    <p class="hint">Números nas barras são as unidades registradas (? = sem quantidade); com 30 ou 90 dias na tela eles ficam só nos detalhes. A linha só liga medições com até 6 h de intervalo.</p>
    ${G.cut ? '<p class="hint">A visão contínua mostra os últimos 12 meses. Para datas anteriores, use Períodos.</p>' : ''}${D.noTime ? `<p class="hint">${D.noTime} medição(ões) sem horário não aparecem no gráfico.</p>` : ''}</div>`;
  h += `<div id="ev-det" aria-live="polite">${evDetail(D)}</div>` + evStats(D, G.a, G.b) + evMedsHTML();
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
function evDetail(D) {
  const p = EV.picked; if (!p) return '<p class="hint ev-tip">Toque em uma medição, aplicação ou alteração para ver os detalhes.</p>';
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
  return `<div class="card ev-det"><div class="row sp"><b>${title}</b><span class="row ev-pn"><button type="button" class="btn sm" data-act="ev-pn" data-k="-1" aria-label="Anterior">‹</button><button type="button" class="btn sm" data-act="ev-pn" data-k="1" aria-label="Seguinte">›</button></span></div>${rows}</div>`;
}
/* linha vertical que atravessa as três camadas no item escolhido */
function evCursor() {
  const c = document.querySelector('.ev-cur'), p = EV.picked, G = EV.g; if (!c || !G) return;
  const list = !p ? [] : p.t === 'g' ? G.pts : p.t === 'e' ? G.events : G.acts, x = list.find(i => i.id === (p && p.id) && (p.t === 'g' || p.t === 'e' || i.t === p.t));
  c.hidden = !x; if (x) c.style.left = G.X(x.ts) + 'px';
}
function evPick(t, id) {
  EV.picked = { t, id }; const d = document.getElementById('ev-det'); if (d) d.innerHTML = evDetail(evData()); evCursor();
}
document.addEventListener('click', e => {
  const s = e.target.closest && e.target.closest('svg[data-ev-layer]');
  if (!s || !EV.g) return;
  const r = s.getBoundingClientRect(), x = (e.clientX - r.left) * (EV.g.W / r.width), y = (e.clientY - r.top) * (s.viewBox.baseVal.height / r.height), layer = s.dataset.evLayer, G = EV.g;
  const list = layer === 'g' ? G.pts : layer === 'a' ? G.acts : G.events;
  let best = null, bd = 1e9;
  list.forEach(i => { const d = Math.hypot(G.X(i.ts) - x, layer === 'g' ? (G.sc.y(i.glucose) - y) * .5 : 0); if (d < bd) { bd = d; best = i; } });
  if (best && bd <= (layer === 'e' ? 40 : 22)) evPick(layer === 'g' ? 'g' : layer === 'e' ? 'e' : best.t, best.id);
});

/* ---------- posição da rolagem: começa no mais recente e se mantém nos redesenhos ---------- */
function evAfterRender() {
  const sc = document.querySelector('.ev-scroll'); if (!sc || !EV.g) return;
  const sig = [EV.mode, EV.days, EV.day, EV.end, EV.from, EV.to].join('|');
  sc.scrollLeft = sig === EV.sig && EV.scroll != null ? EV.scroll : sc.scrollWidth; EV.sig = sig; EV.scroll = sc.scrollLeft;
  sc.addEventListener('scroll', () => { EV.scroll = sc.scrollLeft; }, { passive: true }); evCursor();
}
new MutationObserver(() => { const sc = document.querySelector('.ev-scroll:not([data-ready])'); if (sc) { sc.dataset.ready = '1'; evAfterRender(); } }).observe(document.documentElement, { childList: true, subtree: true });

/* ---------- controles ---------- */
document.addEventListener('change', e => {
  const el = e.target.closest && e.target.closest('[data-ev]'); if (!el) return; const k = el.dataset.ev;
  if (k === 'sel') { EV.sel = el.value; EV.picked = null; try { localStorage.setItem('tb-ev-sel', el.value); } catch (x) { } }
  else EV[k] = el.value;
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
  if (a === 'ev-mode') { EV.mode = k; EV.picked = null; if (k === 'cont' && !EV.days) EV.days = 7; }
  else if (a === 'ev-days') { EV.days = +k; EV.picked = null; }
  else if (a === 'ev-step') {
    const w = evWindow(evData()), n = EV.mode === 'dia' ? +k : +k * EV.days, to = Math.min(addDays(EV.mode === 'dia' ? w.a : w.b - EV_DAY / 2, n), Date.now());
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
TITLES.evolucao = 'Tratamento e Evolução'; MI.evolucao = '<path d="M3 17l5-6 4 3 4-7 5 5M3 21h18"/>'; VIEWS.evolucao = viewEvolucao;
