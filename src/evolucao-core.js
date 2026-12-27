/* ================= Tratamento e Evolução · núcleo (sem DOM, testável em Node) =================
   Só organiza o que foi registrado: medições, aplicações de insulina, tomadas de medicamentos e alterações do tratamento.
   Nada é estimado, interpolado ou atribuído como causa; prescrição (cadastro) nunca vira aplicação. */
const EV_GAP_MS = 10 * 3600e3;  /* além disto a ligação é tracejada: não há medições no intervalo */
const EV_NEAR_MS = 3 * 3600e3;  /* "próximo no tempo" nos detalhes */
const EV_ROLES = { basal: 'Basal', rapida: 'Rápida ou ultrarrápida', mista: 'Pré-misturada', outra: 'Outra' };
const EV_CATS = { start: 'Início', dose: 'Dose prescrita', schedule: 'Horários', freq: 'Frequência', type: 'Tipo de insulina', swap: 'Troca', pause: 'Suspensão', resume: 'Retomada', end: 'Encerramento', scheme: 'Esquema', other: 'Outra alteração' };
const evNorm = s => String(s || '').trim().toLowerCase();
const evMed = list => { if (!list.length) return null; const v = list.slice().sort((a, b) => a - b); return (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2; };

/* aplicações do histórico (inslog) → itens com nome, categoria e quantidade como foram gravados */
function evDoses(log, plan) {
  const items = [].concat((plan && plan.insulin) || [], (plan && plan.archive) || []), byId = new Map(items.map(i => [i.id, i]));
  const kindRole = k => k === 'basal' ? 'basal' : k === 'extra' ? 'outra' : 'rapida';
  return (log || []).filter(r => r && isFinite(r.ts)).map(r => {
    const it = r.insId ? byId.get(r.insId) : null, med = r.med || {};
    const name = String((it && it.name) || r.name || r.insulin || med.name || med.brand || (r.kind === 'basal' ? 'Insulina basal (sem nome)' : r.kind === 'extra' ? 'Outra insulina' : 'Insulina (sem nome)'));
    const role = (it && EV_ROLES[it.role] && it.role) || kindRole(r.kind);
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
/* trechos ligados por linha: separa onde há lacuna grande */
function evSegments(pts, gap) {
  const out = []; let cur = [];
  for (const p of pts) { if (cur.length && p.ts - cur[cur.length - 1].ts > (gap || EV_GAP_MS)) { out.push(cur); cur = []; } cur.push(p); }
  if (cur.length) out.push(cur); return out;
}
/* escala vertical única (card e tela): sempre contém a faixa-alvo e todas as medições */
function evRange(values, low, high) {
  return { lo: Math.max(0, Math.floor(Math.min(50, low - 20, ...values.map(v => v - 10)) / 10) * 10), hi: Math.ceil(Math.max(250, high + 20, ...values.map(v => v + 30)) / 10) * 10 };
}
const evY = (v, lo, hi, top, bottom) => top + (1 - (v - lo) / (hi - lo)) * (bottom - top);
/* rótulos em até n linhas sem sobrepor; -1 = sem espaço (a barra continua desenhada) */
function evFit(xs, minGap, n) {
  const last = new Array(n).fill(-1e9);
  return xs.map(x => { const i = last.findIndex(l => x - l >= minGap); if (i >= 0) last[i] = x; return i; });
}
/* marcadores muito próximos viram um só, com a contagem */
function evGroup(list, X, gap) {
  const out = [];
  for (const e of list) { const x = X(e.ts), g = out[out.length - 1]; if (g && x - g.x < gap) g.items.push(e); else out.push({ x, items: [e] }); }
  return out;
}
/* linhas para marcadores próximos não se sobreporem, mantendo o x real; xs crescente */
function evLanes(xs, minGap, max) {
  const last = [];
  return xs.map(x => {
    let i = last.findIndex(l => x - l >= minGap);
    if (i < 0) { if (last.length < (max || 6)) i = last.length; else i = last.indexOf(Math.min(...last)); }
    last[i] = x; return i;
  });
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
/* consolidados por intervalo [edges[i], edges[i+1]) */
function evBuckets(pts, doses, intakes, edges) {
  return edges.slice(0, -1).map((a, i) => {
    const b = edges[i + 1], inB = x => x.ts >= a && x.ts < b, v = pts.filter(inB).map(p => p.glucose), d = doses.filter(inB);
    return { a, b, n: v.length, mean: v.length ? v.reduce((s, x) => s + x, 0) / v.length : null, min: v.length ? Math.min(...v) : null, max: v.length ? Math.max(...v) : null,
      doses: d.length, units: d.reduce((s, x) => s + (x.units || 0), 0) || null, intakes: intakes.filter(inB).length };
  });
}
/* números descritivos de um intervalo [a, b] */
function evSummary(pts, doses, intakes, a, b, low, high) {
  const p = pts.filter(r => r.ts >= a && r.ts <= b), v = p.map(r => r.glucose), n = v.length;
  const mean = n ? v.reduce((s, x) => s + x, 0) / n : null, sd = n > 1 ? Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1)) : null;
  return { n, mean, median: evMed(v), sd, cv: sd != null && mean > 0 ? sd / mean * 100 : null, inRange: n ? p.filter(r => r.glucose >= low && r.glucose <= high(r)).length / n * 100 : null,
    doses: doses.filter(d => d.ts >= a && d.ts <= b).length, intakes: intakes.filter(d => d.ts >= a && d.ts <= b).length };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { EV_GAP_MS, EV_NEAR_MS, evDoses, evIntakes, evOptions, evDoseIn, evIntakeIn, evEvents, evPoints, evSegments, evLanes, evSummary, evSmooth, evBuckets, evRange, evY, evFit, evGroup };
