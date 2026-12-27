/* ================= Tratamento e Evolução · núcleo (sem DOM, testável em Node) =================
   Só organiza o que foi registrado: medições, aplicações de insulina, tomadas de medicamentos e alterações do tratamento.
   Nada é estimado, interpolado ou atribuído como causa; prescrição (cadastro) nunca vira aplicação. */
const EV_NEAR_MS = 3 * 3600e3;  /* "próximo no tempo" nos detalhes */
const EV_ROLES = { basal: 'Basal', rapida: 'Rápida ou ultrarrápida', mista: 'Pré-misturada', outra: 'Outra' };
const EV_CATS = { start: 'Início', dose: 'Dose prescrita', schedule: 'Horários', freq: 'Frequência', type: 'Tipo de insulina', swap: 'Troca', pause: 'Suspensão', resume: 'Retomada', end: 'Encerramento', scheme: 'Esquema', other: 'Outra alteração' };
const evNorm = s => String(s || '').trim().toLowerCase();

/* aplicações do histórico (inslog) → itens com nome, categoria e quantidade como foram gravados */
function evDoses(log, plan) {
  const items = [].concat((plan && plan.insulin) || [], (plan && plan.archive) || []), byId = new Map(items.map(i => [i.id, i]));
  return (log || []).filter(r => r && isFinite(r.ts)).map(r => {
    const it = r.insId ? byId.get(r.insId) : null, med = r.med || {};
    /* vale o que foi gravado com a aplicação (nome digitado e retrato r.med); o cadastro atual só preenche o que faltar */
    const typed = [r.name, r.insulin].find(v => v && !['insulina', 'outra insulina'].includes(evNorm(v)));
    const name = String(typed || med.n || med.name || med.brand || (it && it.name) || (r.kind === 'basal' ? 'Insulina basal (sem nome)' : r.kind === 'extra' ? 'Outra insulina' : 'Insulina (sem nome)'));
    /* classificação: r.role e o que foi gravado (r.kind, r.med.r); nas doses de refeição o cadastro atual não muda o passado */
    const role = EV_ROLES[r.role] ? r.role : r.kind === 'basal' ? 'basal' : EV_ROLES[med.r] ? med.r
      : /^(fast|lunch|dinner)$/.test(r.kind) ? (/\bmix|bif[aá]sica|70\/30/i.test(name) ? 'mista' : 'rapida')
      : it && EV_ROLES[it.role] ? it.role : r.kind === 'extra' ? 'outra' : 'rapida';
    const units = typeof r.units === 'number' && isFinite(r.units) && r.units > 0 ? r.units : null;
    return { id: r.id, ts: r.ts, name, role, units, insId: r.insId || '', key: 'i:' + evNorm(name), prescrita: it ? String(it.dose || '') : '' };
  }).sort((a, b) => a.ts - b.ts);
}
/* tomadas de medicamentos registradas pela pessoa (plan.intakes) */
function evIntakes(plan) {
  const byId = new Map(((plan && plan.meds) || []).map(m => [m.id, m]));
  return ((plan && plan.intakes) || []).filter(x => x && isFinite(x.ts)).map(x => {
    const m = byId.get(x.medId), name = String((m && m.name) || x.name || 'Medicamento');
    return { id: x.id, ts: x.ts, medId: x.medId || '', name, qty: String(x.qty || ''), key: 'm:' + evNorm(name), prescrita: m ? String(m.dose || '') : '' };
  }).sort((a, b) => a.ts - b.ts);
}
/* opções do seletor: todos, basal, rápida, cada insulina e cada medicamento (cadastrado ou já registrado) */
function evOptions(plan, doses, intakes) {
  const ins = new Map(), med = new Map();
  ((plan && plan.insulin) || []).forEach(i => { if (i.name && !i.sug) ins.set('i:' + evNorm(i.name), i.name); });
  doses.forEach(d => { if (!ins.has(d.key)) ins.set(d.key, d.name); });
  ((plan && plan.meds) || []).forEach(m => { if (m.name && !m.sug) med.set('m:' + evNorm(m.name), m.name); });
  intakes.forEach(d => { if (!med.has(d.key)) med.set(d.key, d.name); });
  return [['all', 'Todos os tratamentos']].concat(ins.size ? [['basal', 'Insulina basal'], ['rapida', 'Insulina rápida']] : [], [...ins], [...med]);
}
const evDoseIn = (d, sel) => sel === 'all' || (sel === 'basal' || sel === 'rapida' ? d.role === sel : d.key === sel);
const evIntakeIn = (d, sel) => sel === 'all' || d.key === sel;
/* alterações do tratamento (linha do tempo terapêutica): só as que têm data; a seleção nunca mistura tratamentos */
function evEvents(events, plan, sel) {
  const items = [].concat((plan && plan.insulin) || [], (plan && plan.archive) || [], (plan && plan.meds) || []), byId = new Map(items.map(i => [i.id, i]));
  const roleTxt = { Basal: 'basal', 'Rápida ou ultrarrápida': 'rapida' };
  return (events || []).filter(e => {
    if (!e || e.ts == null) return false; if (sel === 'all') return true;
    if (e.cat === 'scheme') return false;
    const it = byId.get(e.itemId), group = (e.groups || [])[0];
    if (sel === 'basal' || sel === 'rapida') return group === 'insulin' && ((it && it.role === sel) || roleTxt[e.role] === sel || (e.cat === 'type' && (roleTxt[e.from] === sel || roleTxt[e.to] === sel)));
    const want = sel.slice(2), sameGroup = sel[0] === 'i' ? group === 'insulin' : group === 'med';
    return sameGroup && [e.name, e.from && e.cat === 'swap' ? e.from : '', e.to && e.cat === 'swap' ? e.to : '', it && it.name].some(n => evNorm(n) === want);
  }).slice().sort((a, b) => a.ts - b.ts);
}
/* medições reais com horário conhecido (sem horário não dá para posicionar) */
const evPoints = recs => (recs || []).filter(r => r && !r.noTime && isFinite(r.ts) && isFinite(r.glucose)).slice().sort((a, b) => a.ts - b.ts);
/* escala vertical única (card e tela): sempre contém a faixa-alvo e todas as medições */
function evRange(values, low, high) {
  return { lo: Math.max(0, Math.floor(Math.min(50, low - 20, ...values.map(v => v - 10)) / 10) * 10), hi: Math.ceil(Math.max(250, high + 20, ...values.map(v => v + 30)) / 10) * 10 };
}
const evY = (v, lo, hi, top, bottom) => top + (1 - (v - lo) / (hi - lo)) * (bottom - top);
/* rótulos de aplicações próximas viram um único grupo; as barras nunca mudam de lugar.
   xs em ordem crescente; width(n) = largura do rótulo com n itens */
function evClusters(xs, width, W, gap) {
  const place = idx => { const w = width(idx.length), mean = idx.reduce((s, i) => s + xs[i], 0) / idx.length; return { idx, w, cx: Math.max(w / 2, Math.min(W - w / 2, mean)) }; };
  const out = [];
  xs.forEach((x, i) => {
    let g = place([i]), p;
    while ((p = out[out.length - 1]) && g.cx - g.w / 2 < p.cx + p.w / 2 + gap) { out.pop(); g = place(p.idx.concat(g.idx)); }
    out.push(g);
  });
  return out;
}
/* escala de dose FIXA: a mesma quantidade tem sempre a mesma altura; acima de EV_DOSE_REF a barra para no topo (com marca) */
const EV_DOSE_REF = 30, EV_LONG_GAP = 12 * 3600e3;
const evDoseH = (units, max) => Math.max(2, Math.min(units, EV_DOSE_REF) / EV_DOSE_REF * max);
/* intervalos longos sem medição: só para avisar; a curva continua ligando os registros reais */
const evGaps = pts => pts.slice(1).map((p, i) => ({ a: pts[i].ts, b: p.ts, h: Math.round((p.ts - pts[i].ts) / 3600e3) })).filter(g => g.b - g.a > EV_LONG_GAP);
/* medições do trecho [a, b); a vizinha de fora só entra se estiver perto da borda (nunca puxa a linha para um registro distante) */
const EV_EDGE_MS = 6 * 3600e3;
const evSpanPts = (pts, a, b) => pts.filter(p => p.ts >= a - EV_EDGE_MS && p.ts < b + EV_EDGE_MS).filter((p, i, l) => (p.ts >= a || !(l[i + 1] && l[i + 1].ts < a)) && (p.ts < b || !(l[i - 1] && l[i - 1].ts >= b)));
/* categorias presentes, para a legenda (uma entrada por categoria, nunca por nome comercial) */
const EV_LEG = [['rapida', 'Insulina rápida'], ['basal', 'Insulina basal'], ['mista', 'Insulina pré-misturada'], ['outra', 'Outra insulina']];
const evLegRoles = acts => EV_LEG.filter(([r]) => acts.some(d => d.t === 'dose' && d.role === r));
/* cor da curva por faixa: abaixo, dentro (limites inclusive) ou acima da referência */
const evZone = (g, low, high) => g < low ? 'low' : g > high ? 'high' : 'ok';
/* cartões das aplicações. items em ordem de x: {x, w, h}; y = distância do cartão até o piso (cresce para cima).
   Cada cartão fica centrado na sua linha ou ao lado dela. Nunca cobre outro cartão nem a ligação de outro:
   não invade a linha de quem ainda vai ser colocado, e sobe quando precisa passar por cima de uma já colocada. */
function evCardLayout(items, W, gap) {
  const n = items.length, ltr = items.map((_, i) => i), ends = [];
  for (let i = 0, j = n - 1; i <= j; i++, j--) { ends.push(i); if (i < j) ends.push(j); }
  /* três ordens de colocação; fica a que ocupa menos altura */
  const score = r => [r.bad, Math.max(0, ...r.out.map(c => c.y + c.h)), r.out.reduce((t, c) => t + c.y + (c.side === 'c' ? 0 : 1), 0)];
  return [ltr, ltr.slice().reverse(), ends].map(o => evPlace(items, o, W, gap))
    .sort((p, q) => { const a = score(p), b = score(q); return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]; })[0].out;
}
function evPlace(items, order, W, gap) {
  const done = [], out = []; let bad = 0;
  order.forEach((idx, k) => {
    const { x, w, h } = items[idx], rest = order.slice(k + 1).map(i => items[i]);
    const opts = [['c', Math.max(0, Math.min(W - w, x - w / 2))], ['l', x - w - 5], ['r', x + 5]].filter(([s, left]) => left >= 0 && left + w <= W
      && !rest.some(m => m.x > left - 3 && m.x < left + w + 3) && (s !== 'c' || (x >= left + 6 && x <= left + w - 6)));
    if (!opts.length) bad++;
    let best = null;
    for (const [side, left] of (opts.length ? opts : [['c', Math.max(0, Math.min(W - w, x - w / 2))]])) {
      const near = done.filter(p => left < p.left + p.w + gap && p.left < left + w + gap), poles = done.filter(p => p.x > left - 3 && p.x < left + w + 3);
      /* a própria ligação também não pode passar por dentro de um cartão já colocado */
      const over = done.filter(p => x > p.left - 3 && x < p.left + p.w + 3), free = v => over.every(p => p.y >= v + (side === 'c' ? 0 : h / 2) + gap);
      const ys = [0].concat(near.map(p => p.y + p.h + gap), poles.map(p => p.top + gap)).sort((a, b) => a - b)
        .filter(v => near.every(p => v >= p.y + p.h + gap || v + h + gap <= p.y) && poles.every(p => v >= p.top + gap));
      let y = ys.find(free), blocked = y == null; if (blocked) y = ys[0];
      if (!best || (blocked ? 1 : 0) < best.blocked || ((blocked ? 1 : 0) === best.blocked && y < best.y)) best = { side, left, y, blocked: blocked ? 1 : 0 };
    }
    bad += best.blocked;
    const c = { x, w, h, side: best.side, left: best.left, y: best.y, top: best.y + (best.side === 'c' ? 0 : h / 2) };
    done.push(c); out[idx] = c;
  });
  return { out, bad };
}
/* nome em até `lines` linhas de `n` letras; só abrevia se não couber (o nome inteiro fica nos detalhes) */
function evWrap(name, n, lines) {
  const out = ['']; 
  for (let w of String(name).split(/\s+/).filter(Boolean)) {
    while (w) {
      const cur = out[out.length - 1], room = n - cur.length - (cur ? 1 : 0);
      if (w.length <= room) { out[out.length - 1] = cur ? cur + ' ' + w : w; w = ''; }
      else if (cur) out.push('');
      else { out[out.length - 1] = w.slice(0, n); w = w.slice(n); if (w) out.push(''); }
    }
  }
  if (out.length > lines) { out.length = lines; out[lines - 1] = out[lines - 1].slice(0, n - 1) + '…'; }
  return out;
}
/* o que foi tocado. cands: { t, id, x, y0, y1 } (ponto: y0 = y1; linha-guia: trecho vertical).
   Um ponto tocado vence a linha que passa por ele; havendo empate real devolve vários, para a pessoa escolher. */
function evHit(cands, x, y) {
  const list = cands.map(c => ({ ...c, d: Math.hypot(c.x - x, y < c.y0 ? c.y0 - y : y > c.y1 ? y - c.y1 : 0) })).sort((a, b) => a.d - b.d);
  const pick = (set, max) => set.length && set[0].d <= max ? set.filter(c => c.d <= set[0].d + 5) : null;
  return pick(list.filter(c => c.t === 'g'), 12) || pick(list.filter(c => c.t !== 'g' && c.y0 === c.y1), 9) || pick(list.filter(c => c.t !== 'g'), 14) || pick(list, 22) || [];
}
/* marcadores muito próximos viram um só, com a contagem */
function evGroup(list, X, gap) {
  const out = [];
  for (const e of list) { const x = X(e.ts), g = out[out.length - 1]; if (g && x - g.x < gap) g.items.push(e); else out.push({ x, items: [e] }); }
  return out;
}
/* curva suave que passa exatamente pelas medições e nunca ultrapassa os valores registrados (cúbica monótona) */
function evSmooth(xy) {
  const n = xy.length, f = v => Math.round(v * 10) / 10; if (!n) return '';
  const d = []; for (let i = 0; i < n - 1; i++) d.push((xy[i + 1][1] - xy[i][1]) / Math.max(.001, xy[i + 1][0] - xy[i][0]));
  const m = xy.map((p, i) => !i ? d[0] || 0 : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
  for (let i = 0; i < n - 1; i++) { if (!d[i]) { m[i] = m[i + 1] = 0; continue; } const h = Math.hypot(m[i] / d[i], m[i + 1] / d[i]); if (h > 3) { m[i] *= 3 / h; m[i + 1] *= 3 / h; } }
  let out = 'M' + f(xy[0][0]) + ' ' + f(xy[0][1]);
  for (let i = 0; i < n - 1; i++) { const [x0, y0] = xy[i], [x1, y1] = xy[i + 1], k = (x1 - x0) / 3; out += 'C' + [x0 + k, y0 + m[i] * k, x1 - k, y1 - m[i + 1] * k, x1, y1].map(f).join(' '); }
  return out;
}
if (typeof module !== 'undefined' && module.exports) module.exports = { EV_NEAR_MS, evDoses, evIntakes, evOptions, evDoseIn, evIntakeIn, evEvents, evPoints, evSmooth, evRange, evY, evClusters, evGroup, EV_DOSE_REF, evDoseH, evGaps, evWrap, evHit, evSpanPts, evLegRoles, evZone, evCardLayout };
