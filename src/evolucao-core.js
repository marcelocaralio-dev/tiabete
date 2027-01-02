/* ================= Tratamento e evolução · núcleo (sem DOM, testável em Node) =================
   Só organiza o que foi registrado: medições, aplicações de insulina, tomadas de medicamentos e alterações do tratamento.
   Nada é estimado, interpolado ou atribuído como causa; prescrição (cadastro) nunca vira aplicação. */
const EV_NEAR_MS = 3 * 3600e3;  /* "próximo no tempo" nos detalhes */
const EV_ROLES = { basal: 'Basal', rapida: 'Rápida ou ultrarrápida', mista: 'Pré-misturada', outra: 'Outra' };
const EV_CATS = { start: 'Início', dose: 'Dose prescrita', schedule: 'Horários', freq: 'Frequência', type: 'Tipo de insulina', swap: 'Troca', pause: 'Suspensão', resume: 'Retomada', end: 'Encerramento', scheme: 'Esquema', other: 'Outra alteração' };
const evNorm = s => String(s || '').trim().toLowerCase();

/* aplicações do histórico (inslog) → itens com nome, categoria e quantidade como foram gravados */
/* hora local da aplicação, gravada junto da data: mudar o fuso do aparelho não desencontra o horário do dia. Registros antigos não têm `hm` e seguem pelo timestamp. */
const insHM = x => (x && /^\d\d:\d\d$/.test(x.hm || '') ? x.hm : HM(x.ts));
/* valores aceitos: só números de verdade (null, '', texto e NaN nunca viram zero) */
const evNum = v => typeof v === 'number' && Number.isFinite(v);
const evValidTs = v => evNum(v) && v > 0;
const evId = v => (typeof v === 'string' && v !== '') || evNum(v);
const EV_KINDS = ['basal', 'fast', 'lunch', 'dinner', 'extra'];
const EV_GLU = [10, 1000];
function evDoses(log, plan) {
  const items = [].concat((plan && plan.insulin) || [], (plan && plan.archive) || []), byId = new Map(items.map(i => [i.id, i]));
  return (log || []).filter(r => r && evValidTs(r.ts) && evId(r.id) && EV_KINDS.includes(r.kind)).map(r => {
    const it = r.insId ? byId.get(r.insId) : null, med = r.med || {};
    /* vale o que foi gravado com a aplicação (nome digitado e retrato r.med); o cadastro atual só preenche o que faltar */
    const typed = [r.name, r.insulin].find(v => v && !['insulina', 'outra insulina'].includes(evNorm(v)));
    const name = String(typed || med.n || med.name || med.brand || (it && it.name) || (r.kind === 'basal' ? 'Insulina basal (sem nome)' : r.kind === 'extra' ? 'Outra insulina' : 'Insulina (sem nome)'));
    /* classificação: r.role e o que foi gravado (r.kind, r.med.r); nas doses de refeição o cadastro atual não muda o passado */
    const role = EV_ROLES[r.role] ? r.role : r.kind === 'basal' ? 'basal' : EV_ROLES[med.r] ? med.r
      : /^(fast|lunch|dinner)$/.test(r.kind) ? (/\bmix|bif[aá]sica|70\/30/i.test(name) ? 'mista' : 'rapida')
      : it && EV_ROLES[it.role] ? it.role : r.kind === 'extra' ? 'outra' : 'rapida';
    const units = evNum(r.units) && r.units > 0 ? r.units : null;
    /* aplicação vinculada a um item atual e gravada com o nome comercial/genérico ou sem nome: o filtro do item a encontra (renomear para outro remédio não junta históricos) */
    const cur = it && ((plan && plan.insulin) || []).includes(it) && evNorm(it.name), alt = cur && (!typed || evNorm(name).includes(cur)) ? 'i:' + cur : '';
    return { id: r.id, ts: r.ts, ...(r.hm ? { hm: r.hm } : {}), name, role, units, alt, insId: r.insId || '', key: 'i:' + evNorm(name), prescrita: it && ((plan && plan.insulin) || []).includes(it) ? String(it.dose || '') : '' };
  }).sort((a, b) => a.ts - b.ts);
}
/* tomadas de medicamentos registradas pela pessoa (plan.intakes) */
function evIntakes(plan) {
  const byId = new Map(((plan && plan.meds) || []).map(m => [m.id, m]));
  return ((plan && plan.intakes) || []).filter(x => x && evValidTs(x.ts) && evId(x.id) && (x.name || byId.has(x.medId))).map(x => {
    const m = byId.get(x.medId), name = String(x.name || (m && m.name) || 'Medicamento');
    return { id: x.id, ts: x.ts, medId: x.medId || '', name, qty: String(x.qty || ''), key: 'm:' + evNorm(name), prescrita: m ? String(m.dose || '') : '' };
  }).sort((a, b) => a.ts - b.ts);
}
/* medicamentos que podem ser registrados: leitura direta de Meu tratamento (plan.insulin e plan.meds), sem cadastro próprio.
   Ficam de fora suspensos, encerrados, sugestões sem confirmação, itens sem nome e tipos desmarcados no tratamento. */
function evChoices(plan) {
  const out = [], seen = new Set(), types = (plan && plan.types) || [];
  const add = (t, list) => (list || []).forEach(it => {
    const name = String((it && it.name) || '').trim();
    if (!name || !it.id || it.paused || it.sug || it.end) return;
    const role = t === 'i' ? String(it.role || '') : '', k = [t, evNorm(name), role].join('|');
    if (seen.has(it.id) || seen.has(k)) return;
    seen.add(it.id); seen.add(k);
    out.push({ key: t + ':' + it.id, t, id: it.id, name, role });
  });
  if (types.includes('insulina')) add('i', plan.insulin);
  if (types.includes('remedios')) add('m', plan.meds);
  return out;
}
/* opções do seletor: somente o que está ativo em Meu tratamento (nunca o histórico, o catálogo ou categorias genéricas) */
function evOptions(plan) {
  const m = new Map();
  evChoices(plan).forEach(c => m.set(c.t + ':' + evNorm(c.name), c.name));
  return [['all', 'Todos os tratamentos']].concat([...m]);
}
/* tipo de apresentação dos indicadores: 'ins', 'med' ou 'mix', pelo tratamento cadastrado (ou pelo item filtrado).
   Sem nada cadastrado, vale o que há registrado. */
function evMode(plan, sel, doses, intakes) {
  if (sel && sel !== 'all') return sel[0] === 'm' ? 'med' : 'ins';
  const c = evChoices(plan), has = t => c.some(x => x.t === t);
  const i = c.length ? has('i') : !!(doses || []).length, m = c.length ? has('m') : !!(intakes || []).length;
  return i && m ? 'mix' : m ? 'med' : 'ins';
}
/* hoje, por medicamento: doses registradas e horários previstos na prescrição (dia da semana e período respeitados).
   Previsto nunca conta como tomado; horário ainda "a confirmar" não entra. */
function evMedToday(plan, intakes, now, sel) {
  const d = new Date(now), day0 = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const iso = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  const taken = (intakes || []).filter(x => x.ts >= day0 && x.ts <= now + 5 * 60000), rows = new Map();
  const row = name => { const k = evNorm(name); if (!rows.has(k)) rows.set(k, { name, taken: 0, times: [] }); return rows.get(k); };
  const active = evChoices(plan).filter(c => c.t === 'm' && (!sel || sel === 'all' || sel === 'm:' + evNorm(c.name)));
  active.forEach(c => row(c.name));
  ((plan && plan.meds) || []).forEach(it => {
    if (!rows.has(evNorm(it.name)) || it.paused || it.sug || it.end || (it.start && it.start > iso) || (it.days && it.days.length && !it.days.includes(d.getDay()))) return;
    const r = row(it.name); r.times = [...new Set(r.times.concat((it.times || []).filter(t => !(it.guess || []).includes(t))))].sort();
  });
  taken.forEach(x => row(x.name).taken++);
  return { total: taken.length, rows: [...rows.values()] };
}
const EV_SEL_ROLES = ['basal', 'rapida', 'mista'];
const evDoseIn = (d, sel) => sel === 'all' || (EV_SEL_ROLES.includes(sel) ? d.role === sel : d.key === sel || d.alt === sel);
const evIntakeIn = (d, sel) => sel === 'all' || d.key === sel;
/* alterações do tratamento (linha do tempo terapêutica): só as que têm data; a seleção nunca mistura tratamentos */
function evEvents(events, plan, sel) {
  const items = [].concat((plan && plan.insulin) || [], (plan && plan.archive) || [], (plan && plan.meds) || []), byId = new Map(items.map(i => [i.id, i]));
  const roleTxt = { Basal: 'basal', 'Rápida ou ultrarrápida': 'rapida' };
  return (events || []).filter(e => {
    if (!e || !evValidTs(e.ts)) return false; if (sel === 'all') return true;
    if (e.cat === 'scheme') return false;
    const it = byId.get(e.itemId), group = (e.groups || [])[0];
    if (EV_SEL_ROLES.includes(sel)) return group === 'insulin' && ((it && it.role === sel) || roleTxt[e.role] === sel || (e.cat === 'type' && (roleTxt[e.from] === sel || roleTxt[e.to] === sel)));
    const want = sel.slice(2), sameGroup = sel[0] === 'i' ? group === 'insulin' : group === 'med';
    return sameGroup && [e.name, e.from && e.cat === 'swap' ? e.from : '', e.to && e.cat === 'swap' ? e.to : '', it && it.name].some(n => evNorm(n) === want);
  }).slice().sort((a, b) => a.ts - b.ts);
}
/* medições reais com horário conhecido (sem horário não dá para posicionar) */
const evPoints = recs => (recs || []).filter(r => r && !r.noTime && evId(r.id) && evValidTs(r.ts) && evNum(r.glucose) && r.glucose >= EV_GLU[0] && r.glucose <= EV_GLU[1]).slice().sort((a, b) => a.ts - b.ts);
/* cor da curva: depende só do VALOR em cada altura (nunca do contexto da medição). Verde de low a high; fora disso,
   degradê até o vermelho em EV_FADE mg/dL. Devolve os pontos do degradê, do maior valor para o menor. */
const EV_FADE = 12;
const evCurveStops = (low, high) => [[high + EV_FADE, 'high'], [high, 'ok'], [low, 'ok'], [low - EV_FADE, 'low']];
/* os últimos n dias do calendário que têm algum registro (meia-noite local), em ordem */
const evLastDays = (times, n) => [...new Set(times.filter(evValidTs).map(t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }))].sort((a, b) => a - b).slice(-n);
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
const EV_DOSE_REF = 30, EV_LONG_GAP = 10 * 3600e3;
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
/* rótulos quadrados numa única linha: só os muito próximos se afastam para os lados (a ligação continua no horário real).
   xs em ordem crescente; devolve a borda esquerda de cada um. */
function evRowLefts(xs, size, W, gap) {
  const out = [];
  evClusters(xs, n => n * size + (n - 1) * gap, W, gap).forEach(g => g.idx.forEach((i, k) => { out[i] = g.cx - g.w / 2 + k * (size + gap); }));
  return out;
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
if (typeof module !== 'undefined' && module.exports) module.exports = { EV_NEAR_MS, evDoses, evIntakes, evOptions, evDoseIn, evIntakeIn, evEvents, evPoints, evSmooth, evRange, evY, evClusters, evGroup, EV_DOSE_REF, evDoseH, evGaps, evWrap, evHit, evSpanPts, evLegRoles, evZone, evRowLefts, evLastDays, evCurveStops, EV_FADE, evChoices, evMode, evMedToday };
