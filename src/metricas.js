/* ================= Central de métricas Glicêmicas · Premium (licença vitalícia) =================
   Indicadores calculados SÓ com as medições reais do histórico do usuário, organizados em seis grupos (MT_GROUPS):
   controle glicêmico (TIR, média, mediana, menor e maior) · variabilidade (DP, CV) · hipoglicemia e hiperglicemia (TBR, TAR, frequência)
   · distribuição temporal (horário, refeição, dia da semana) · evolução e comparação entre períodos · consistência dos registros.
   Só TIR, TBR, TAR, DP e CV têm meta e classificação (MT_KEYS). Os demais são descritivos: não viram "melhor" ou "pior".
   Períodos: 7, 14, 30, 90 dias, 6 meses e personalizado; a comparação usa o período anterior ou outro escolhido (sem sobreposição).
   Reaproveita da Análise (analise-core.js) os agrupamentos por horário/contexto e o motor de episódios de hipoglicemia.

   · O app registra medições pontuais (glicosímetro, tira, leitura do sensor), não o sensor contínuo. Por isso TIR, TBR e TAR são
     PERCENTUAIS DE MEDIÇÕES (medições na faixa ÷ total), nunca "tempo" real. A tela diz isso claramente.
   · Nada é inventado nem preenchido: dia sem medição fica sem barra; menos de 2 medições = sem DP/CV; zero medições = mensagem.
   · Registros de exemplo ficam de fora.
   · Referências: Consenso Internacional de Tempo na faixa (Battelino et al., Diabetes Care 2019). Os limites de "Atenção" e
     "Fora da meta" são escolha deste projeto (mesma lógica do indicador geral, ambient.js) e precisam de validação clínica.
   · Licenciamento: usa SOMENTE licAllowed('metricas') (license.js; recurso listado em LIC_PREMIUM e liberado no teste de 14 dias e na licença vitalícia).
     Este módulo não lê nem grava nada do licenciamento. Cálculo, telas e o reflexo no indicador geral passam pelo mesmo portão.
   · Os dados de saúde só são LIDOS (S.records). Só a preferência de metas é gravada (meta "metrics-cfg"), sem dado de saúde. */

const MT_KEYS = ['tir', 'tbr', 'tar', 'dp', 'cv'];   /* com meta e classificação (Na meta · Atenção · Fora da meta) */
const MT_PERIODS = [7, 14, 30, 90, 180];            /* 180 = 6 meses; 'custom' = personalizado (até MT_MAXDAYS dias) */
const MT_MAXDAYS = 366;
const MT_GROUPS = [
  { k: 'ctl', i: 'tir', t: 'Controle glicêmico', s: 'Onde ficam as suas medições', keys: ['tir', 'media', 'mediana', 'faixa'] },
  { k: 'var', i: 'cv', t: 'Variabilidade', s: 'O quanto as medições oscilam', keys: ['dp', 'cv'] },
  { k: 'hh', i: 'hiper', t: 'Hipoglicemia e hiperglicemia', s: 'Medições abaixo e acima da faixa', keys: ['tbr', 'tar', 'hipo', 'hiper'] },
  { k: 'tmp', i: 'hor', t: 'Distribuição temporal', s: 'Quando as medições acontecem', keys: ['hor', 'ref', 'sem'] },
  { k: 'evo', i: 'evo', t: 'Evolução histórica', s: 'Como o período se compara', keys: ['evo'] },
  { k: 'cns', i: 'reg', t: 'Consistência dos registros', s: 'Quantos dados sustentam os números', keys: ['reg'] }
];
const MT_ALL = MT_GROUPS.flatMap(g => g.keys);
const mtGrpOf = k => MT_GROUPS.find(g => g.keys.includes(k)) || MT_GROUPS[0];
const MT_L2 = 54, MT_H2 = 250;            /* limites dos níveis 2 (muito baixa / muito elevada) */
const MT_MIN_N = 10, MT_MIN_DAYS = 3;     /* abaixo disso os números aparecem com aviso de base pequena */
const MT_SIZE = { 7: 1, 14: 2, 30: 5, 90: 15, 180: 30 }; /* dias por barra na evolução (6 ou 7 barras; outras durações: mtSize) */

/* Metas por perfil (consenso de Battelino et al., 2019). Tudo em % das medições, exceto cv. */
const MT_PRESETS = {
  padrao: { name: 'Metas gerais', who: 'Adultos com diabetes tipo 1 ou tipo 2', low: 70, high: 180, tir: 70, tbr: 4, tbr2: 1, tar: 25, tar2: 5, cv: 36, derived: [] },
  idoso: { name: 'Idosos ou maior risco de hipoglicemia', who: 'Metas mais flexíveis, com mais cuidado com as baixas', low: 70, high: 180, tir: 50, tbr: 1, tbr2: null, tar: 50, tar2: 10, cv: 36, derived: ['tar'] },
  gestacao: { name: 'Gestação com diabetes tipo 1', who: 'Faixa mais estreita (63–140 mg/dL)', low: 63, high: 140, tir: 70, tbr: 4, tbr2: 1, tar: 25, tar2: null, cv: 36, derived: [] }
};
let MT_CFG = { preset: 'padrao', low: null, high: null };
function mtCleanCfg(c) {
  const o = { preset: 'padrao', low: null, high: null };
  if (!c || typeof c !== 'object') return o;
  if (MT_PRESETS[c.preset]) o.preset = c.preset;
  const lo = Number(c.low), hi = Number(c.high);
  if (c.low != null && c.high != null && Number.isInteger(lo) && lo >= 60 && lo <= 100 && Number.isInteger(hi) && hi >= 120 && hi <= 240 && hi - lo >= 30) { o.low = lo; o.high = hi; }
  const fj = Number(c.fast);
  if (c.fast != null && Number.isInteger(fj) && fj >= 90 && fj <= 180) o.fast = fj;
  return o;
}
function mtGoals(cfg) {
  const c = mtCleanCfg(cfg), p = MT_PRESETS[c.preset], custom = c.low != null;
  const high = custom ? c.high : p.high;
  return Object.assign({}, p, { key: c.preset, low: custom ? c.low : p.low, high, fast: Math.min(c.fast != null ? c.fast : 130, high), custom });
}
function mtApplyLim() { if (typeof limApply === 'function') { const g = mtGoals(MT_CFG); limApply(g.high, g.fast); } }
function mtLoadCfg(v) { MT_CFG = mtCleanCfg(v); mtApplyLim(); }
function mtCfgExport() { return (MT_CFG.preset !== 'padrao' || MT_CFG.low != null || MT_CFG.fast != null) ? Object.assign({}, MT_CFG) : undefined; }
async function mtSaveCfg() { try { await Store.put('meta', { id: 'metrics-cfg', value: MT_CFG }); } catch (e) { } }

/* ---------------------------------------------------------------- cálculo (puro, sem DOM) */
function mtReal(records, from, to) {
  return (records || []).filter(r => r && r.source !== 'exemplo' && r.example !== true && typeof r.glucose === 'number' && Number.isFinite(r.glucose) && r.glucose > 0 && typeof r.ts === 'number' && r.ts >= from && r.ts <= to);
}
function mtCalc(recs, g) {
  const n = recs.length, o = { n, days: 0, mean: null, median: null, sd: null, cv: null, min: null, max: null, tir: null, tbr: null, tar: null, tbr2: null, tar2: null, cnt: { vlow: 0, low1: 0, ok: 0, high1: 0, vhigh: 0 }, below: 0, above: 0, small: true };
  if (!n) return o;
  o.days = new Set(recs.map(r => r.date || isoDate(new Date(r.ts)))).size;
  let sum = 0, mn = Infinity, mx = -Infinity;
  for (const r of recs) {
    const v = r.glucose; sum += v; if (v < mn) mn = v; if (v > mx) mx = v;
    if (v < MT_L2) o.cnt.vlow++; else if (v < g.low) o.cnt.low1++; else if (v <= g.high) o.cnt.ok++; else if (v <= MT_H2) o.cnt.high1++; else o.cnt.vhigh++;
  }
  o.mean = sum / n; o.min = mn; o.max = mx;
  const sv = recs.map(r => r.glucose).sort((a, b) => a - b); o.median = (sv[(n - 1) >> 1] + sv[n >> 1]) / 2;
  o.below = o.cnt.vlow + o.cnt.low1; o.above = o.cnt.high1 + o.cnt.vhigh;
  o.tir = o.cnt.ok / n * 100; o.tbr = o.below / n * 100; o.tar = o.above / n * 100;
  o.tbr2 = o.cnt.vlow / n * 100; o.tar2 = o.cnt.vhigh / n * 100;
  if (n > 1) { let ss = 0; for (const r of recs) ss += (r.glucose - o.mean) ** 2; o.sd = Math.sqrt(ss / (n - 1)); if (o.mean > 0) o.cv = o.sd / o.mean * 100; }
  o.small = n < MT_MIN_N || o.days < MT_MIN_DAYS;
  return o;
}
const mtVal = (k, m) => k === 'tir' ? m.tir : k === 'tbr' ? m.tbr : k === 'tar' ? m.tar : k === 'dp' ? m.sd : k === 'media' ? m.mean : k === 'mediana' ? m.median : k === 'reg' ? m.n : k === 'faixa' ? (m.n ? m.max - m.min : null) : m.cv;
/* 0 = na meta · 1 = atenção · 2 = fora da meta · -1 = sem dados. DP é avaliado pela mesma relação com a média do CV. */
function mtLevel(k, m, g) {
  if (!m || !m.n) return -1;
  if (k === 'tir') return m.tir >= g.tir ? 0 : m.tir >= g.tir - 20 ? 1 : 2;
  if (k === 'tbr') return m.tbr < g.tbr ? 0 : m.tbr < 2 * g.tbr ? 1 : 2;
  if (k === 'tar') return m.tar < g.tar ? 0 : m.tar < g.tar + 15 ? 1 : 2;
  if (m.cv == null) return -1;
  return m.cv <= g.cv ? 0 : m.cv < g.cv + 14 ? 1 : 2;
}
const MT_LV = [{ k: 'ok', t: 'Na meta', s: '●' }, { k: 'warn', t: 'Atenção', s: '▲' }, { k: 'bad', t: 'Fora da meta', s: '▲▲' }];
const mtLv = l => l < 0 ? { k: 'none', t: 'Sem dados', s: '–' } : MT_LV[l];

function mtBuild(records, period, now, cfg, opt) {
  const g = mtGoals(cfg), pr = mtRanges(period, now, opt), recs = mtReal(records, pr.cur[0], pr.cur[1]), prevRecs = mtReal(records, pr.prev[0], pr.prev[1]);
  const m = mtCalc(recs, g), pm = mtCalc(prevRecs, g), lv = {};
  MT_KEYS.forEach(k => { lv[k] = mtLevel(k, m, g); });
  const ex = (records || []).filter(r => r && (r.source === 'exemplo' || r.example === true) && r.ts >= pr.cur[0] && r.ts <= pr.cur[1]).length;
  return { period, cur: pr.cur, prev: pr.prev, days: pr.days, prevDays: pr.prevDays, cmpCustom: pr.cmpCustom, cmpIgnored: pr.cmpIgnored, opt: opt || {}, recs, prevRecs, g, m, pm, lv, ex, now, cov: mtCover(recs, pr.cur, now) };
}
/* Valor de cada barra da evolução. Hipoglicemias = episódios (motor da Análise); hiperglicemias = medições acima da faixa. */
function mtSerVal(key, m, bar) {
  if (key === 'hipo') return m.n && typeof hypoEpisodes === 'function' ? hypoEpisodes(bar).length : null;
  if (key === 'hiper') return m.n ? m.above : null;
  return mtVal(key, m);
}
/* Evolução: de 1 a 7 barras do período. Barra sem medição = null (nada é estimado). DP e CV precisam de 2 medições ou mais. */
function mtSeries(records, period, now, g, key, opt) {
  const pr = mtRanges(period, now, opt), len = pr.days, size = mtSize(len), start = pr.cur[0], out = [];
  for (let i = 0; i * size < len; i++) {
    const a = startOfDay(addDays(start, i * size)), last = Math.min(len, (i + 1) * size) - 1, b = endOfDay(addDays(start, last));
    const bar = mtReal(records, a, b), m = mtCalc(bar, g), need = (key === 'dp' || key === 'cv') ? 2 : 1;
    out.push({ from: a, to: b, n: m.n, v: m.n >= need ? mtSerVal(key, m, bar) : null, label: fmtDM(a), days: last - i * size + 1, m });
  }
  return out;
}
/* Partes do dia: as MESMAS seis faixas de 4 h da tela Análise (TIME_BLOCKS). Medição sem horário fica de fora e é contada à parte. */
function mtTod(recs, pred) {
  const rows = TIME_BLOCKS.map(b => ({ k: b.label, lab: b.label, rng: '', ev: 0, tot: 0 })); let notime = 0, evNo = 0;
  recs.forEach(r => {
    const mt = /^(\d{1,2}):(\d\d)$/.exec(r.time || ''), i = !r.noTime && mt ? TIME_BLOCKS.findIndex(b => +mt[1] >= b.a && +mt[1] < b.b) : -1;
    if (i < 0) { notime++; if (pred(r)) evNo++; return; }
    rows[i].tot++; if (pred(r)) rows[i].ev++;
  });
  return { rows, notime, evNo };
}
function mtHist(vals, lo, hi, maxBins) {
  const w = [5, 10, 20, 25, 40, 50].find(x => Math.ceil((hi - lo) / x) <= maxBins) || 50, a = Math.floor(lo / w) * w, nb = Math.max(1, Math.ceil((hi - a + 1e-9) / w)), bins = new Array(nb).fill(0);
  vals.forEach(v => { bins[Math.min(nb - 1, Math.max(0, Math.floor((v - a) / w)))]++; });
  return { a, w, bins, max: Math.max(1, ...bins) };
}

/* ---------------------------------------------------------------- períodos: 7, 14, 30, 90 dias, 6 meses e personalizado */
let MT_CUSTOM = null, MT_CMP = null;     /* { from, to } em AAAA-MM-DD: período personalizado e período de comparação escolhido (só datas, nenhum dado de saúde) */
const mtDay = iso => mkTs(iso, '00:00');
function mtCleanRange(r) {
  if (!r || typeof r !== 'object' || !/^\d{4}-\d{2}-\d{2}$/.test(r.from) || !/^\d{4}-\d{2}-\d{2}$/.test(r.to) || r.from > r.to) return null;
  const a = mtDay(r.from), b = mtDay(r.to);
  if (!Number.isFinite(a) || !Number.isFinite(b) || isoDate(new Date(a)) !== r.from || isoDate(new Date(b)) !== r.to) return null;   /* datas impossíveis (ex.: 31/02) */
  return Math.round((endOfDay(b) + 1 - a) / 864e5) > MT_MAXDAYS ? null : { from: r.from, to: r.to };
}
const mtOverlap = (a, b) => a[0] <= b[1] && b[0] <= a[1];
/* Período analisado + período de comparação. Padrão: o período imediatamente anterior, de mesma duração (igual a periodRanges).
   Se a pessoa escolheu outro, ele só vale quando NÃO se sobrepõe ao analisado; senão volta ao anterior e isso é sinalizado (cmpIgnored). */
function mtRanges(period, now, opt) {
  opt = opt || {};
  const cu = period === 'custom' ? mtCleanRange(opt.custom) : null; let cur, days;
  if (cu) { cur = [mtDay(cu.from), endOfDay(mtDay(cu.to))]; days = Math.max(1, Math.round((cur[1] + 1 - cur[0]) / 864e5)); }
  else { days = MT_PERIODS.includes(period) ? period : 30; cur = periodRanges(days, now).cur; }
  const cm = mtCleanRange(opt.cmp), cr = cm ? [mtDay(cm.from), endOfDay(mtDay(cm.to))] : null, usable = !!cr && !mtOverlap(cr, cur);
  const prev = usable ? cr : [startOfDay(addDays(cur[0], -days)), cur[0] - 1];
  return { cur, prev, days, prevDays: Math.max(1, Math.round((prev[1] + 1 - prev[0]) / 864e5)), cmpCustom: usable, cmpIgnored: !!cr && !usable, custom: !!cu };
}
const mtSize = len => MT_SIZE[len] || Math.max(1, Math.ceil(len / 7));   /* dias por barra: sempre de 1 a 7 barras */

/* ---------------------------------------------------------------- consistência dos registros */
/* Dias do período (até hoje) com pelo menos uma medição. Dia sem medição é só "sem medição": não entra como zero em nenhum cálculo. */
function mtCover(recs, cur, now) {
  const end = Math.min(cur[1], endOfDay(now)), len = Math.max(0, Math.round((end + 1 - cur[0]) / 864e5)), cnt = new Map();
  (recs || []).forEach(r => { const d = r.date || isoDate(new Date(r.ts)); cnt.set(d, (cnt.get(d) || 0) + 1); });
  const marks = []; let gap = 0, maxGap = 0, withRec = 0;
  for (let i = 0; i < len; i++) {
    const iso = isoDate(new Date(addDays(cur[0], i))), c = cnt.get(iso) || 0; marks.push({ iso, c });
    if (c) { withRec++; gap = 0; } else { gap++; if (gap > maxGap) maxGap = gap; }
  }
  const n = (recs || []).length;
  return { len, withRec, without: len - withRec, pct: len ? withRec / len * 100 : null, marks, maxGap, perDay: withRec ? n / withRec : null, perDayMax: cnt.size ? Math.max(...cnt.values()) : 0, n, noTime: (recs || []).filter(r => r.noTime || !r.time).length };
}

/* ---------------------------------------------------------------- distribuição temporal (mesmas faixas e momentos da tela Análise) */
const MT_MINB = typeof MIN_BUCKET === 'number' ? MIN_BUCKET : 3;   /* mínimo de medições por grupo para mostrar uma média (igual ao resto do app) */
const MT_WD = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
/* Os agrupamentos vêm da Análise (anBlockOf, anSlotOf, AN_SLOTS) e as faixas de horário de logic.js (TIME_BLOCKS): só passam a usar a faixa-alvo da Central. */
const mtAN = () => typeof anBlockOf === 'function' && typeof anSlotOf === 'function' && typeof anHypo === 'function' && typeof anCompare === 'function' && typeof AN_SLOTS !== 'undefined';
const mtWd = r => { const d = r.date ? new Date(r.date + 'T12:00:00') : new Date(r.ts); return (d.getDay() + 6) % 7; };   /* 0 = segunda */
function mtBucket(recs, g, defs, keyOf) {
  return defs.map(d => { const m = mtCalc(recs.filter(r => keyOf(r) === d.k), g); return { k: d.k, t: d.t, n: m.n, ok: m.n >= MT_MINB, mean: m.n ? m.mean : null, min: m.min, max: m.max, tir: m.tir, m }; });
}
function mtTemporal(recs, g) {
  if (!mtAN()) return null;
  return {
    blocks: mtBucket(recs, g, TIME_BLOCKS.map((b, i) => ({ k: i, t: b.label })), anBlockOf),
    slots: mtBucket(recs, g, AN_SLOTS.map(s => ({ k: s.k, t: s.t })), anSlotOf),
    week: mtBucket(recs, g, MT_WD.map((t, i) => ({ k: i, t })), mtWd),
    noTime: recs.filter(r => anBlockOf(r) < 0).length, noCtx: recs.filter(r => anSlotOf(r) === 'outros').length, n: recs.length
  };
}

/* ---------------------------------------------------------------- hipoglicemias e hiperglicemias (frequência) */
/* Episódios: o mesmo motor da Análise e dos alertas (anHypo → hypoEpisodes, limite fixo de 70 mg/dL). */
function mtHypoModel(B) {
  const H = anHypo(B.recs), P = anHypo(B.prevRecs), low = B.recs.filter(r => r.glucose < LIM.low);
  return { ep: H.epN, lowN: H.lowN, vlowN: H.vlowN, min: H.min, nightly: H.nightly, days: new Set(low.map(r => r.date)).size, noTimeLow: low.filter(r => r.noTime || !r.time).length, per10: B.days ? H.epN / B.days * 10 : null, prevEp: P.epN, list: H.episodes.slice(0, 5) };
}
/* Hiperglicemias: medições acima da faixa-alvo do perfil (a mesma do TAR). */
function mtHyperModel(B) {
  const hi = B.recs.filter(r => r.glucose > B.g.high);
  return { n: B.m.above, v2: B.m.cnt.vhigh, max: hi.length ? Math.max(...hi.map(r => r.glucose)) : null, days: new Set(hi.map(r => r.date)).size, prev: B.pm.above };
}

/* ---------------------------------------------------------------- comparação entre dois períodos */
/* Só descreve diferenças. Os avisos deixam explícito quando as amostras não são equivalentes (quantidade, duração, horários, jejum). */
function mtCmpModel(B) {
  const A = B.m, P = B.pm, R = (k, t, u, a, b, dec) => ({ k, t, u, a, b, dec, d: a != null && b != null ? a - b : null });
  const rows = [R('media', 'Média', 'mg/dL', A.mean, P.mean, 1), R('mediana', 'Mediana', 'mg/dL', A.median, P.median, 1), R('dp', 'Desvio padrão', 'mg/dL', A.sd, P.sd, 1), R('cv', 'Variabilidade (CV)', '%', A.cv, P.cv, 1),
    R('tir', 'Medições na faixa', '%', A.tir, P.tir, 1), R('tbr', 'Medições abaixo da faixa', '%', A.tbr, P.tbr, 1), R('tar', 'Medições acima da faixa', '%', A.tar, P.tar, 1), R('reg', 'Medições', '', A.n, P.n, 0), R('dias', 'Dias com registro', '', A.days, P.days, 0)];
  const warn = [], lo = Math.min(A.n, P.n);
  if (!A.n || !P.n) warn.push('Um dos períodos não tem medições: não há o que comparar.');
  else {
    if (lo < 10) warn.push(`Poucas medições em um dos períodos (${A.n} e ${P.n}): a comparação pode não representar a sua rotina.`);
    if (Math.max(A.n, P.n) / lo >= 2) warn.push(`As quantidades de medições são bem diferentes (${A.n} e ${P.n}). Compare pelas médias e proporções, não pelas contagens.`);
    if (B.days !== B.prevDays) warn.push(`Os períodos têm durações diferentes (${B.days} e ${B.prevDays} dias): contagens absolutas não são comparáveis.`);
    if (mtAN()) anCompare(B.recs, B.prevRecs).warn.filter(w => /horários|jejum/.test(w)).forEach(w => warn.push(w));
  }
  return { rows, warn, ok: !!A.n && !!P.n };
}

/* ---------------------------------------------------------------- licenciamento (portão único: licAllowed) */
function mtAllowed() { try { return typeof licAllowed === 'function' && licAllowed('metricas') === true; } catch (e) { return false; } }
function mtBundle(period) { if (!mtAllowed()) return null; return mtBuild(S.records, period || S.mt.period, Date.now(), MT_CFG, { custom: MT_CUSTOM, cmp: MT_CMP }); }

/* ---------------------------------------------------------------- integração com o indicador geral (ambient.js) */
/* Premium: o estado do brilho do Início passa a considerar os cinco indicadores, com as metas do perfil escolhido, na mesma
   janela, nos mesmos mínimos de dados e com a mesma histerese do indicador original. Não há índice novo: cada regra olha um
   indicador. "Fora da meta" vem de TIR ou TBR (como antes); "Na meta" exige os cinco dentro da meta; o resto é "Atenção".
   Gratuito (ou sem licença): devolve null e o ambient.js usa a lógica antiga, sem nenhuma alteração. */
function mtAmbientClassify(records, now, prev, g) {
  const m = mtCalc(mtReal(records, now - AMB.days * 864e5, now), g);
  if (m.n < AMB.minN || m.days < AMB.minDays) return { state: 'none', m };
  const h = AMB.hyst, tb = g.tbr * 0.5, pv = vsNorm(prev), kb = pv === 'critical', ko = pv === 'normal';
  const bad = m.tir < g.tir - 20 + (kb ? h : 0) || m.tbr >= 2 * g.tbr - (kb ? tb : 0);
  const sl = ko ? h : 0, sb = ko ? tb : 0;
  const dpOk = m.sd == null || m.sd <= (g.cv + sl) / 100 * m.mean;   /* DP relativo à média: dispersão */
  const cvOk = m.cv == null || m.cv <= g.cv + sl;                     /* CV: variabilidade */
  const ok = m.tir >= g.tir - sl && m.tbr < g.tbr + sb && m.tar < g.tar + sl && dpOk && cvOk;
  return { state: bad ? 'critical' : ok ? 'normal' : 'attention', m };
}
function mtAmbientState(records, now, prev) {
  if (!mtAllowed()) return null;
  return mtAmbientClassify(records, now, prev, mtGoals(MT_CFG)).state;
}

/* ---------------------------------------------------------------- ícones e formatação */
const MT_I = {
  central: '<path d="M4 20v-6M10 20V9M16 20v-9"/><path d="M3 8l5-4 5 3 8-5"/><circle cx="21" cy="2.8" r="1.1" fill="currentColor" stroke="none"/><path d="M2.5 20.5h19"/>',
  tir: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/>',
  tbr: '<path d="M4 6h16"/><path d="M12 10v9M8.3 15.5L12 19.2l3.7-3.7"/>',
  tar: '<path d="M4 18h16"/><path d="M12 14V5M8.3 8.5L12 4.8l3.7 3.7"/>',
  dp: '<path d="M3 12h18" stroke-dasharray="2 2.6"/><circle cx="6" cy="6.500" r="1.400"/><circle cx="10.500" cy="17" r="1.400"/><circle cx="14.500" cy="7.500" r="1.400"/><circle cx="18.500" cy="16" r="1.400"/>',
  cv: '<path d="M2.5 12H6l2.500-7 4 14 3-9 1.700 2H21.500"/>',
  lock: '<rect x="5" y="11" width="14" height="9.500" rx="2.400"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  star: '<path d="M12 2.800l2.700 5.700 6.200.8-4.600 4.300 1.200 6.200L12 16.800l-5.500 3 1.200-6.200L3.100 9.300l6.200-.8z" fill="currentColor"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M5.300 18.700l2.100-2.100M16.600 7.400l2.100-2.100"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.800h.01"/>',
  media: '<path d="M3 12h18" stroke-dasharray="3 2.400"/><path d="M6 7v10M10 9.500v5M14 6v12M18 8.500v7"/>',
  mediana: '<path d="M12 4v16"/><path d="M5 8.500h4M5 15.500h4M15 7.500h4M15 14h4"/>',
  faixa: '<path d="M12 4v16"/><path d="M8.500 7.500L12 4l3.500 3.500M8.500 16.500L12 20l3.500-3.500"/>',
  hipo: '<path d="M12 3.500c3.200 4 5.500 6.600 5.500 9.700a5.500 5.500 0 0 1-11 0C6.500 10.100 8.800 7.500 12 3.500z"/><path d="M9.500 14.500h5"/>',
  hiper: '<path d="M12 3.500c3.200 4 5.500 6.600 5.500 9.700a5.500 5.500 0 0 1-11 0C6.500 10.100 8.800 7.500 12 3.500z"/><path d="M9.500 14.500h5M12 12v5"/>',
  hor: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.500 2"/>',
  ref: '<path d="M7 3v8a2 2 0 0 0 2 2v8M11 3v6M7 6.500h4"/><path d="M17 3c-2 2-2.500 5-2 8h2v10"/>',
  sem: '<rect x="3.500" y="5" width="17" height="15.500" rx="2.500"/><path d="M3.500 10h17M8 3v4M16 3v4"/>',
  evo: '<path d="M3 17l5-5 4 3 8-9"/><path d="M15 6h5v5"/>',
  reg: '<path d="M5 6h14M5 12h14M5 18h9"/><path d="M17 17.500l1.700 1.700 3-3.400"/>',
  chev: '<path d="M6 9l6 6 6-6"/>'
};
const mtSvg = (k, cls = 'mt-svg') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${MT_I[k]}</svg>`;
const MT_IND = {
  tir: { sig: 'TIR', name: 'Tempo na faixa', short: 'Na faixa' },
  tbr: { sig: 'TBR', name: 'Tempo abaixo da faixa', short: 'Abaixo' },
  tar: { sig: 'TAR', name: 'Tempo acima da faixa', short: 'Acima' },
  dp: { sig: 'DP', name: 'Desvio padrão', short: 'Desvio' },
  cv: { sig: 'CV', name: 'Variabilidade glicêmica', short: 'Variabilidade' },
  media: { sig: 'MÉDIA', name: 'Média glicêmica', short: 'Média' },
  mediana: { sig: 'MEDIANA', name: 'Mediana glicêmica', short: 'Mediana' },
  faixa: { sig: 'MÍN–MÁX', name: 'Menor e maior glicemia', short: 'Menor e maior' },
  hipo: { sig: 'HIPO', name: 'Hipoglicemias registradas', short: 'Hipoglicemias' },
  hiper: { sig: 'HIPER', name: 'Hiperglicemias registradas', short: 'Hiperglicemias' },
  hor: { sig: 'HORÁRIOS', name: 'Distribuição por horário', short: 'Horários' },
  ref: { sig: 'REFEIÇÕES', name: 'Distribuição por refeição e contexto', short: 'Refeições' },
  sem: { sig: 'SEMANA', name: 'Distribuição por dia da semana', short: 'Dias da semana' },
  evo: { sig: 'EVOLUÇÃO', name: 'Evolução e comparação entre períodos', short: 'Evolução' },
  reg: { sig: 'REGISTROS', name: 'Consistência dos registros', short: 'Registros' }
};
const mtPct = v => v == null ? '—' : fm(v);                       /* 68,4 */
const mtUnit = k => (k === 'dp' || k === 'media' || k === 'mediana' || k === 'faixa') ? 'mg/dL' : (k === 'hipo' || k === 'hiper' || k === 'reg') ? '' : '%';
const mtRange = g => `${g.low}–${g.high} mg/dL`;
const mtDM = (a, b) => `${fmtDM(a)} – ${fmtDM(b)}`;
const mtPlural = (n, s, p) => `${n} ${n === 1 ? s : p}`;
const mtGoalTxt = (k, g) => k === 'tir' ? `≥ ${g.tir}%` : k === 'tbr' ? `< ${g.tbr}%` : k === 'tar' ? `< ${g.tar}%` : `≤ ${g.cv}%`;

/* ---------------------------------------------------------------- gráficos */
/* Anel (TIR): pathLength=100 deixa o traço igual ao percentual. */
function mtRing(v, lvk, goal, label) {
  const p = v == null ? 0 : Math.max(0, Math.min(100, v)), a = (goal / 100 * 360 - 90) * Math.PI / 180, R = 50, C = 60;
  const x1 = C + (R - 9) * Math.cos(a), y1 = C + (R - 9) * Math.sin(a), x2 = C + (R + 9) * Math.cos(a), y2 = C + (R + 9) * Math.sin(a);
  return `<span class="mt-ring lv-${lvk}" role="img" aria-label="${esc(label)}"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="rt" cx="60" cy="60" r="${R}" pathLength="100"/>${v == null ? '' : `<circle class="rp" cx="60" cy="60" r="${R}" pathLength="100" style="--v:${p.toFixed(2)}" transform="rotate(-90 60 60)"/>`}<line class="rg" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/></svg><span class="mt-ring-c"><b class="mt-num">${v == null ? '—' : mtPct(v)}<small>%</small></b><i>na faixa</i></span></span>`;
}
/* Medidor em zonas (TBR, TAR, DP). zones = [limite do "ok", início do "fora"], max = fim da escala. */
function mtMeter(v, okMax, badMin, max, lvk, label, goalTxt) {
  const pc = x => Math.max(0, Math.min(100, x / max * 100)), f = v == null ? 0 : pc(v);
  return `<span class="mt-meter lv-${lvk}" role="img" aria-label="${esc(label)}"><span class="mt-mt"><i class="z ok" style="width:${pc(okMax).toFixed(2)}%"></i><i class="z warn" style="width:${(pc(badMin) - pc(okMax)).toFixed(2)}%"></i><i class="z bad" style="width:${(100 - pc(badMin)).toFixed(2)}%"></i><i class="fl" style="width:${f.toFixed(2)}%"></i>${v == null ? '' : `<i class="kn" style="left:${f.toFixed(2)}%"></i>`}<i class="gt" style="left:${pc(okMax).toFixed(2)}%"></i></span><span class="mt-ms"><small>0</small><small style="left:${pc(okMax).toFixed(2)}%">${goalTxt}</small></span></span>`;
}
/* Semicírculo (CV): 0 a 72 %, com a meta de 36 % no topo. */
function mtGauge(v, g, lvk, label) {
  const MAX = 72, CX = 100, CY = 100, R = 78, pt = (x, r) => { const t = (180 + Math.max(0, Math.min(MAX, x)) / MAX * 180) * Math.PI / 180; return [CX + r * Math.cos(t), CY + r * Math.sin(t)]; };
  const arc = (a, b, r) => { const [x0, y0] = pt(a, r), [x1, y1] = pt(b, r); return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`; };
  const t = pt(g.cv, R - 12), t2 = pt(g.cv, R + 12);
  return `<span class="mt-gauge lv-${lvk}" role="img" aria-label="${esc(label)}"><svg viewBox="0 0 200 112" aria-hidden="true"><path class="z ok" d="${arc(0, g.cv, R)}"/><path class="z warn" d="${arc(g.cv, g.cv + 14, R)}"/><path class="z bad" d="${arc(g.cv + 14, MAX, R)}"/>${v == null ? '' : `<path class="gp" d="${arc(0, v, R)}"/>`}<line class="rg" x1="${t[0].toFixed(1)}" y1="${t[1].toFixed(1)}" x2="${t2[0].toFixed(1)}" y2="${t2[1].toFixed(1)}"/><text x="${CX - R}" y="108" text-anchor="middle">0</text><text x="${CX + R}" y="108" text-anchor="middle">${MAX}%</text></svg><span class="mt-gauge-c"><b class="mt-num">${v == null ? '—' : mtPct(v)}<small>%</small></b><i>variabilidade</i></span></span>`;
}
/* Dispersão (DP): histograma das medições com a média e a faixa de ±1 DP. big = versão detalhada, com a faixa-alvo. */
function mtDisp(recs, m, g, big) {
  if (m.n < 2 || m.sd == null) return '';
  const lo0 = Math.floor(Math.min(m.min, big ? g.low : m.min) / 10) * 10, hi0 = Math.ceil(Math.max(m.max, big ? g.high : m.max) / 10) * 10, H = mtHist(recs.map(r => r.glucose), lo0, hi0, big ? 24 : 16);
  const W = 340, ph = big ? 120 : 62, top = big ? 12 : 4, bot = big ? 20 : 4, x0 = big ? 8 : 4, x1 = W - x0, a = H.a, b = H.a + H.bins.length * H.w, X = v => x0 + (v - a) / (b - a) * (x1 - x0), bw = (x1 - x0) / H.bins.length;
  let s = `<svg class="mt-disp" viewBox="0 0 ${W} ${top + ph + bot}" role="img" aria-label="${esc(`Distribuição das ${m.n} medições: média ${fm(m.mean)} mg/dL, desvio padrão ${fm(m.sd)} mg/dL.`)}">`;
  const sa = Math.max(a, m.mean - m.sd), sb = Math.min(b, m.mean + m.sd);
  s += `<rect class="sd" x="${X(sa).toFixed(1)}" y="${top}" width="${(X(sb) - X(sa)).toFixed(1)}" height="${ph}" rx="4"/>`;
  H.bins.forEach((c, i) => { if (!c) return; const h = Math.max(2, c / H.max * (ph - 4)); s += `<rect class="bn" x="${(x0 + i * bw + 1).toFixed(1)}" y="${(top + ph - h).toFixed(1)}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${h.toFixed(1)}" rx="2"><title>${H.a + i * H.w}–${H.a + (i + 1) * H.w - 1} mg/dL: ${c}</title></rect>`; });
  if (big) [g.low, g.high].forEach(v => { if (v > a && v < b) s += `<line class="rl" x1="${X(v).toFixed(1)}" x2="${X(v).toFixed(1)}" y1="${top}" y2="${top + ph}"/>`; });
  s += `<line class="mn" x1="${X(m.mean).toFixed(1)}" x2="${X(m.mean).toFixed(1)}" y1="${top - (big ? 4 : 2)}" y2="${top + ph}"/>`;
  if (big) { s += `<text x="${X(m.mean).toFixed(1)}" y="${top + ph + 15}" text-anchor="middle" class="tm">média ${fn(m.mean, 0)}</text>`; [a, b].forEach((v, i) => { s += `<text x="${i ? x1 : x0}" y="${top + ph + 15}" text-anchor="${i ? 'end' : 'start'}">${v}</text>`; }); }
  return s + '</svg>';
}
/* Evolução por período: barras com a meta tracejada. Barra esmaecida = menos de 3 medições. Sem barra = sem dado. */
function mtEvo(series, key, g) {
  const W = 340, H = 176, L = 34, R = 8, T = 20, B = 30, pw = W - L - R, ph = H - T - B, vals = series.map(s => s.v).filter(v => v != null), mx = Math.max(0, ...vals);
  const goal = key === 'tir' ? g.tir : key === 'tbr' ? g.tbr : key === 'tar' ? g.tar : key === 'cv' ? g.cv : null;
  const nice = (x, steps) => steps.find(s => s >= x) || Math.ceil(x / 10) * 10;
  let top = key === 'tir' ? 100 : key === 'tbr' ? nice(Math.max(g.tbr * 2.5, mx * 1.15), [5, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100]) : key === 'tar' ? nice(Math.max(g.tar * 1.6, mx * 1.15), [10, 20, 30, 40, 50, 60, 80, 100]) : key === 'cv' ? nice(Math.max(60, mx * 1.1), [60, 70, 80, 100]) : Math.max(40, Math.ceil(mx * 1.15 / 10) * 10);
  const Y = v => T + ph - Math.min(1, v / top) * ph, slot = pw / series.length, bw = Math.min(30, slot * .56), u = mtUnit(key);
  let s = `<svg class="mt-evo" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`Evolução de ${MT_IND[key].sig} no período: ` + series.map(x => `${x.label} ${x.v == null ? 'sem dados' : fm(x.v) + (u === '%' ? '%' : ' mg/dL')}`).join('; '))}">`;
  [0, .5, 1].forEach(f => { const y = T + ph - f * ph; s += `<line class="gr" x1="${L}" x2="${W - R}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/><text class="ax" x="${L - 5}" y="${(y + 3.5).toFixed(1)}" text-anchor="end">${fn(top * f, 0)}</text>`; });
  if (goal != null) s += `<line class="gl" x1="${L}" x2="${W - R}" y1="${Y(goal).toFixed(1)}" y2="${Y(goal).toFixed(1)}"/><text class="gt" x="${W - R}" y="${(Y(goal) - 4).toFixed(1)}" text-anchor="end">meta ${key === 'tir' ? '≥' : key === 'cv' ? '≤' : '<'} ${goal}%</text>`;
  series.forEach((p, i) => {
    const cx = L + slot * (i + .5);
    if (p.v != null) { const y = Y(p.v), h = Math.max(2, T + ph - y); s += `<rect class="br${p.n < 3 ? ' lo' : ''}" style="animation-delay:${i * 50}ms" x="${(cx - bw / 2).toFixed(1)}" y="${(T + ph - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="4"><title>${p.label}: ${fm(p.v)}${u === '%' ? '%' : ' mg/dL'} · ${mtPlural(p.n, 'medição', 'medições')}</title></rect><text class="vl" x="${cx.toFixed(1)}" y="${(T + ph - h - 4).toFixed(1)}" text-anchor="middle">${fn(p.v, 0)}</text>`; }
    else s += `<text class="nd" x="${cx.toFixed(1)}" y="${(T + ph - 5).toFixed(1)}" text-anchor="middle">–</text>`;
    s += `<text class="ax" x="${cx.toFixed(1)}" y="${H - 9}" text-anchor="middle">${p.label}</text>`;
  });
  return s + '</svg>';
}
/* Distribuição por faixa (barra empilhada + legenda). */
function mtBands(m, g) {
  const rows = [['vlow', `< ${MT_L2}`, 'Muito baixa'], ['low1', `${MT_L2}–${g.low - 1}`, 'Baixa'], ['ok', `${g.low}–${g.high}`, 'Na faixa'], ['high1', `${g.high + 1}–${MT_H2}`, 'Elevada'], ['vhigh', `> ${MT_H2}`, 'Muito elevada']];
  return `<span class="mt-bar" aria-hidden="true">${rows.filter(r => m.cnt[r[0]]).map(r => `<i class="b-${r[0]}" style="flex:${m.cnt[r[0]]}"></i>`).join('')}</span><span class="mt-bl">${rows.map(r => `<span class="mt-bd"><i class="b-${r[0]}"></i><span>${r[2]}<small>${r[1]}</small></span><b class="num">${fm(m.n ? m.cnt[r[0]] / m.n * 100 : 0)}%</b></span>`).join('')}</span>`;
}
const mtLvChip = lv => { const L = mtLv(lv); return `<span class="mt-lv lv-${L.k}"><span aria-hidden="true">${L.s}</span> ${L.t}</span>`; };

/* ---------------------------------------------------------------- bloco da tela inicial */
function mtHomeBlock() {
  const open = mtAllowed();
  const chips = MT_KEYS.map(k => `<span class="mt-chip">${open ? '' : `<span class="mt-chip-lk">${mtSvg('lock')}</span>`}<b>${MT_IND[k].sig}</b><small>${MT_IND[k].short}</small></span>`).join('');
  return `<button type="button" class="mt-blk${open ? '' : ' locked'}" data-act="go" data-r="metricas" aria-label="Central de métricas, análise glicêmica avançada, Premium${open ? '' : ', bloqueado'}. ${open ? 'Explorar minhas métricas.' : 'Toque para conhecer a Central de métricas.'}">
    <span class="mt-blk-hd"><span class="mt-blk-ic">${mtSvg('central')}</span><span class="mt-blk-ti"><b>CENTRAL DE MÉTRICAS</b><small>ANÁLISE GLICÊMICA AVANÇADA</small></span><span class="mt-prem">${mtSvg(open ? 'star' : 'lock')}PREMIUM</span></span>
    <span class="mt-blk-msg">Entenda seu controle glicêmico além da média.</span>
    <span class="mt-blk-sub">Uma visão aprofundada do seu comportamento glicêmico, com indicadores e análises históricas.</span>
    <span class="mt-chips" aria-hidden="true">${chips}</span>
    <span class="mt-cta"><span class="mt-cta-t">Explorar minhas métricas${open ? '' : '<small>Recurso Premium</small>'}</span>${mtSvg('arrow', 'mt-cta-a')}</span>
  </button>`;
}

/* ---------------------------------------------------------------- apresentação (usuários sem a licença vitalícia) */
function mtPresentation() {
  const st = typeof licStatus === 'function' ? licStatus() : '';
  const why = {
    1: ['Indicadores organizados em grupos', 'Controle glicêmico, variabilidade, hipoglicemia e hiperglicemia, distribuição por horário, evolução e consistência dos registros, calculados com o seu próprio histórico.'],
    2: ['Sua glicemia além da média', 'A média esconde altos e baixos. Aqui você vê quantas medições ficaram na faixa, o quanto elas oscilam e quando.'],
    3: ['De 7 dias a 6 meses, ou período personalizado', 'Acompanhe a evolução e compare dois períodos, sempre com a quantidade de medições à vista.'],
    4: ['Detalhe de cada indicador', 'O que significa, como é calculado, limitações dos dados e interpretação em linguagem simples.']
  };
  const exg = { ctl: 'Tempo na faixa, média, mediana, menor e maior valor.', var: 'Desvio padrão e variabilidade glicêmica.', hh: 'Medições abaixo e acima da faixa, com a frequência de hipoglicemias e hiperglicemias.', tmp: 'Como as medições se distribuem por horário, refeição e dia da semana.', evo: 'Evolução das médias e comparação entre dois períodos.', cns: 'Quantos registros e quantos dias sustentam os números.' };
  return `<div class="mt-root mt-pres">
    <section class="mt-ph"><span class="mt-ph-ic">${mtSvg('central')}<span class="mt-ph-lk">${mtSvg('lock')}</span></span>
      <span class="mt-prem big">${mtSvg('lock')}PREMIUM · LICENÇA VITALÍCIA</span>
      <h2 class="mt-ph-t">Entenda seu controle glicêmico além da média.</h2>
      <p class="mt-ph-p">Uma visão aprofundada do seu comportamento glicêmico, com indicadores e análises históricas. A Central de métricas faz parte do Premium: fica liberada durante o teste de 14 dias e com a licença vitalícia.</p></section>
    <h2 class="mt-eh">Os indicadores</h2>
    <div class="mt-list">${MT_GROUPS.map(gr => `<div class="mt-li"><span class="mt-ico lk">${mtSvg(gr.i)}<span class="mt-lk">${mtSvg('lock')}</span></span><span class="mt-li-t"><b>${gr.t}<small>${gr.keys.length} ${gr.keys.length === 1 ? 'indicador' : 'indicadores'}</small></b><span>${exg[gr.k]}</span></span>${typeof ajBtn === 'function' ? ajBtn('g-' + gr.k) : ''}</div>`).join('')}</div>
    <h2 class="mt-eh">O que você ganha</h2>
    <div class="mt-why">${Object.values(why).map(w => `<div><b>${w[0]}</b><span>${w[1]}</span></div>`).join('')}</div>
    <section class="mt-buy"><p class="mt-buy-p"><b>Pagamento único, sem mensalidade.</b> Vale em até 2 aparelhos. Depois da confirmação do pagamento, a Central é liberada sozinha neste aparelho, sem reinstalar e sem novo cadastro.</p>
      <button type="button" class="btn pri full mt-buy-b" data-act="go" data-r="licenca">Conhecer a licença vitalícia</button>
      <p class="mt-buy-f"><b>Continuam gratuitos:</b> registrar glicemia e insulina, consultar o histórico e exportar os seus dados. Nada muda neles.</p></section></div>`;
}

/* ---------------------------------------------------------------- Central */
const MT_PLAB = { 7: '7 dias', 14: '14 dias', 30: '30 dias', 90: '90 dias', 180: '6 meses', custom: 'Personalizado' };
function mtSeg() {
  return `<div class="mt-seg" role="group" aria-label="Período de análise">${MT_PERIODS.concat('custom').map(p => `<button type="button" data-act="mt-period" data-p="${p}" aria-pressed="${S.mt.period === p}">${MT_PLAB[p]}</button>`).join('')}</div>`;
}
function mtCmpLine(B) {
  const pm = B.pm;
  return `<p class="mt-cmpl">${mtSvg('evo')}<span>Comparando com o ${B.cmpCustom ? 'período escolhido' : 'período anterior'}: <b>${mtDM(B.prev[0], B.prev[1])}</b> · ${pm.n ? mtPlural(pm.n, 'medição', 'medições') : 'sem medições'}.${B.cmpIgnored ? ' O período escolhido se sobrepõe ao atual e não foi usado.' : ''} <button type="button" class="mt-lnk" data-act="mt-cmp">Alterar</button></span></p>`;
}
function mtHead(B) {
  const m = B.m;
  return `<section class="mt-hero"><div class="mt-hero-r"><span class="mt-sub">Análise glicêmica avançada</span><span class="mt-prem">${mtSvg('star')}PREMIUM</span></div>${mtSeg()}
    <p class="mt-per"><b>${mtDM(B.cur[0], B.cur[1])}</b> · ${mtPlural(B.days, 'dia', 'dias')}${m.n ? ` · ${mtPlural(m.n, 'medição', 'medições')} em ${mtPlural(m.days, 'dia', 'dias')}` : ''} · faixa ${mtRange(B.g)}</p>${mtCmpLine(B)}
    <p class="mt-basis">${mtSvg('info')}<span>TIR, TBR e TAR são <b>percentuais das suas medições</b>, não de tempo: o app guarda medições pontuais.</span></p></section>`;
}
function mtAmbLine(B) {
  let s = 'none'; try { s = ambCombine(mtAmbientState(S.records, Date.now(), typeof ambPrev !== 'undefined' ? ambPrev : 'none'), S.records, Date.now()); } catch (e) { }
  const t = { normal: ['Na meta', 'ok'], attention: ['Atenção', 'warn'], critical: ['Fora da meta', 'bad'], none: ['Dados insuficientes (mínimo de 20 medições em 5 dias)', 'none'] }[s] || ['—', 'none'];
  return `<p class="mt-amb"><i class="lv-${t[1]}"></i><span>Indicador geral do Início, últimos 14 dias: <b>${t[0]}</b>. Ele passa a considerar estes cinco indicadores.</span></p>`;
}
function mtNote(m) {
  return m.small ? `<p class="mt-warn" role="status">${mtSvg('info')}<span><b>Base pequena:</b> ${mtPlural(m.n, 'medição', 'medições')} em ${mtPlural(m.days, 'dia', 'dias')}. Com poucas medições os percentuais mudam muito de um registro para outro. Use com cautela.</span></p>` : '';
}
function mtTileHead(k, lv, split) {
  return `<span class="mt-t-hd"><span class="mt-ico">${mtSvg(k)}</span><span class="mt-t-nm"><b>${MT_IND[k].name}</b><small>${MT_IND[k].sig}</small></span>${split ? '' : mtLvChip(lv)}</span>`;
}
function mtRow(k, B) {
  const m = B.m, g = B.g, lv = B.lv[k], L = mtLv(lv), v = mtVal(k, m), noDisp = (k === 'dp' || k === 'cv') && m.n && m.cv == null;
  const aria = `${MT_IND[k].name}, ${MT_IND[k].sig}: ${v == null ? 'sem dados' : fm(v) + (k === 'dp' ? ' mg/dL' : ' por cento')}, ${L.t}. Toque para ver os detalhes.`;
  const more = `<span class="mt-more">Ver detalhes ${mtSvg('arrow')}</span>`;
  const open = cls => `<button type="button" class="mt-row mt-${k} lv-${L.k} ${cls || ''}" data-act="mt-open" data-k="${k}" aria-label="${esc(aria)}">`;
  const nd = txt => `<span class="mt-nd">${txt}</span>`;
  if (k === 'tir') {
    return open() + mtTileHead(k, lv) + `<span class="mt-tir-b">${mtRing(v, L.k, g.tir, `${fm(v)} por cento das medições na faixa de ${mtRange(g)}. Meta: ${g.tir} por cento ou mais.`)}<span class="mt-bands">${mtBands(m, g)}</span></span>
      <span class="mt-ex">Parte das suas medições que ficou entre <b>${g.low}</b> e <b>${g.high}</b> mg/dL. Meta de referência: <b>${mtGoalTxt('tir', g)}</b>.</span>${more}</button>`;
  }
  if (k === 'tbr' || k === 'tar') {
    const lo = k === 'tbr', okMax = lo ? g.tbr : g.tar, badMin = lo ? 2 * g.tbr : g.tar + 15, max = lo ? Math.max(g.tbr * 4, Math.ceil((v || 0) * 1.25)) : Math.min(100, Math.max(g.tar * 2, Math.ceil((v || 0) * 1.15 / 5) * 5)), cnt = lo ? m.below : m.above;
    return open('mt-half') + mtTileHead(k, lv, true) + `<span class="mt-big"><b class="mt-num">${mtPct(v)}</b><small>%</small></span>${mtLvChip(lv)}
      ${mtMeter(v, okMax, badMin, max, L.k, `${MT_IND[k].sig}: ${fm(v)} por cento. Meta: ${mtGoalTxt(k, g).replace('<', 'menos de')}.`, mtGoalTxt(k, g))}
      <span class="mt-ex"><b>${cnt}</b> de ${m.n} ${lo ? `abaixo de ${g.low}` : `acima de ${g.high}`} mg/dL</span>${more}</button>`;
  }
  if (k === 'dp') {
    const okMax = g.cv / 100 * (m.mean || 0), badMin = (g.cv + 14) / 100 * (m.mean || 0), max = Math.max((m.mean || 0) * .75, (m.sd || 0) * 1.15);
    return open() + mtTileHead(k, lv) + (noDisp ? nd('Preciso de 2 ou mais medições no período para calcular o desvio padrão.') : `<span class="mt-dp-b"><span class="mt-big"><b class="mt-num">${mtPct(v)}</b><small>mg/dL</small></span><span class="mt-dp-g">${mtDisp(B.recs, m, g, false)}</span></span>
      ${mtMeter(v, okMax, badMin, max, L.k, `Desvio padrão de ${fm(v)} mg/dL; meta de até ${fn(okMax, 0)} mg/dL (${g.cv}% da média).`, `≤ ${fn(okMax, 0)}`)}`) +
      `<span class="mt-ex">O quanto as medições se afastam, em média, da média de <b>${m.mean == null ? '—' : fm(m.mean)}</b> mg/dL.</span>${more}</button>`;
  }
  return open() + mtTileHead(k, lv) + (noDisp ? nd('Preciso de 2 ou mais medições no período para calcular a variabilidade.') : `<span class="mt-cv-b">${mtGauge(v, g, L.k, `Variabilidade de ${fm(v)} por cento. Meta: até ${g.cv} por cento.`)}</span>`) +
    `<span class="mt-ex">Desvio padrão ÷ média × 100. Quanto menor, mais estável. Meta de referência: <b>${mtGoalTxt('cv', g)}</b>.</span>${more}</button>`;
}
function viewMetricas() {
  if (!mtAllowed()) return mtPresentation();
  const B = mtBundle();
  if (!B) return mtPresentation();
  const foot = `<section class="mt-foot"><button type="button" class="mt-cfgb" data-act="mt-cfg">${mtSvg('gear')}<span><b>Metas e referências</b><small>${esc(B.g.custom ? 'Faixa personalizada ' + mtRange(B.g) : MT_PRESETS[B.g.key].name + ' · ' + mtRange(B.g))}</small></span>${mtSvg('arrow', 'mt-cta-a')}</button>
    ${B.m.n ? mtAmbLine(B) : ''}<p class="mt-disc">Indicadores de apoio ao acompanhamento. Não substituem a avaliação da sua equipe de saúde e não devem, sozinhos, mudar o tratamento. Referência: Consenso Internacional de Tempo na faixa (Battelino et al., 2019).</p></section>`;
  if (!B.m.n) return `<div class="mt-root">${mtHead(B)}<section class="mt-empty"><span class="mt-ico big">${mtSvg('central')}</span><b>Sem medições neste período</b><span>Não há medições reais entre ${mtDM(B.cur[0], B.cur[1])}. Nada é estimado. Registre medições ou escolha um período maior.</span>${B.ex ? `<span class="mt-exn">${mtPlural(B.ex, 'registro de exemplo não é', 'registros de exemplo não são')} usado${B.ex === 1 ? '' : 's'} nos cálculos.</span>` : ''}</section>${foot}</div>`;
  return `<div class="mt-root">${mtHead(B)}${mtNote(B.m)}${mtGroups(B)}${foot}</div>`;
}

/* ---------------------------------------------------------------- detalhe de um indicador */
const mtBlk = (t, body, cls = '') => `<section class="mt-sec ${cls}"><h3 class="mt-sh">${t}</h3>${body}</section>`;
function mtMeans(k, g) {
  return {
    tir: `Mostra qual parte das suas medições ficou <b>dentro da faixa-alvo</b> (${mtRange(g)}). Quanto maior, mais medições dentro da faixa. É o indicador mais usado para resumir o controle.`,
    tbr: `Mostra qual parte das suas medições ficou <b>abaixo de ${g.low} mg/dL</b> (hipoglicemia). Quanto menor, melhor. É o indicador mais ligado ao risco imediato.`,
    tar: `Mostra qual parte das suas medições ficou <b>acima de ${g.high} mg/dL</b>. Quanto menor, melhor. Níveis acima da faixa por muito tempo estão ligados a complicações no longo prazo.`,
    dp: `Mostra <b>o quanto as medições se afastam, em média, da média</b>, em mg/dL. Quanto menor, mais agrupadas ficam as medições. Depende do nível médio da glicemia.`,
    cv: `Compara o desvio padrão com a média e dá a <b>variabilidade em %</b>. Como é relativa, permite comparar períodos com médias diferentes. Valores até ${g.cv}% indicam glicemia estável.`
  }[k];
}
function mtFormula(k, B) {
  const m = B.m, g = B.g, n = m.n, c = m.cnt;
  const f = {
    tir: ['TIR = medições entre ' + g.low + ' e ' + g.high + ' mg/dL ÷ total de medições × 100', `${m.cnt.ok} ÷ ${n} × 100 = <b>${fm(m.tir)}%</b>`],
    tbr: ['TBR = medições abaixo de ' + g.low + ' mg/dL ÷ total de medições × 100', `${m.below} ÷ ${n} × 100 = <b>${fm(m.tbr)}%</b>`],
    tar: ['TAR = medições acima de ' + g.high + ' mg/dL ÷ total de medições × 100', `${m.above} ÷ ${n} × 100 = <b>${fm(m.tar)}%</b>`],
    dp: ['DP = √[ Σ (glicemia − média)² ÷ (n − 1) ]', m.sd == null ? 'Precisa de 2 ou mais medições.' : `n = ${n} · média = ${fm(m.mean)} mg/dL → DP = <b>${fm(m.sd)} mg/dL</b>`],
    cv: ['CV = (Desvio padrão ÷ Média glicêmica) × 100', m.cv == null ? 'Precisa de 2 ou mais medições.' : `(${fm(m.sd)} ÷ ${fm(m.mean)}) × 100 = <b>${fm(m.cv)}%</b>`]
  }[k];
  const extra = (k === 'tir' || k === 'tbr' || k === 'tar') ? '<p class="mt-p">Cada medição conta uma vez, em qualquer horário. Como o app guarda medições pontuais e não o sensor contínuo, o resultado é um <b>percentual de medições</b> (não de tempo). Dias com mais medições pesam mais.</p>' : k === 'dp' ? '<p class="mt-p">Usa o desvio padrão amostral (divisão por n − 1), o mesmo do restante do app.</p>' : '<p class="mt-p">Usa o mesmo desvio padrão da seção anterior, sobre as mesmas medições.</p>';
  return `<div class="mt-fm"><code>${f[0]}</code><span class="mt-fm-r">${f[1]}</span></div>${extra}`;
}
/* Comparação descritiva: só diz quanto mudou e quantas medições há em cada período. Não chama a diferença de melhora ou piora. */
function mtCmpCaution(B) {
  const a = B.m.n, b = B.pm.n; if (!a || !b) return '';
  const w = []; if (Math.min(a, b) < 10) w.push('poucas medições em um dos períodos'); if (Math.max(a, b) / Math.min(a, b) >= 2) w.push('quantidades de medições bem diferentes'); if (B.days !== B.prevDays) w.push(`durações diferentes (${B.days} e ${B.prevDays} dias)`);
  return w.length ? `<br><span class="mt-cmp-w">Atenção: ${w.join('; ')}. Diferenças pequenas podem não indicar mudança real.</span>` : '';
}
function mtCompare(k, B) {
  const pr = `${B.cmpCustom ? 'Período de comparação' : 'Período anterior'} (${mtDM(B.prev[0], B.prev[1])})`;
  if (k === 'hor' || k === 'ref' || k === 'sem' || k === 'evo') return '';
  if (!B.pm.n) return `<p class="mt-cmp none">${pr}: sem medições para comparar.</p>`;
  if (k === 'faixa') return `<p class="mt-cmp same"><span class="mt-cmp-a" aria-hidden="true">↔</span><span>${pr}: menor <b>${fn(B.pm.min, 0)}</b> e maior <b>${fn(B.pm.max, 0)} mg/dL</b> · ${mtPlural(B.pm.n, 'medição', 'medições')}.<br>Período atual: menor <b>${fn(B.m.min, 0)}</b> e maior <b>${fn(B.m.max, 0)} mg/dL</b> · ${mtPlural(B.m.n, 'medição', 'medições')}.${mtCmpCaution(B)}</span></p>`;
  if (k === 'hipo' || k === 'hiper') {
    const lo = k === 'hipo', a = lo ? mtHypoModel(B).ep : B.m.above, b = lo ? anHypo(B.prevRecs).epN : B.pm.above, u = lo ? ['episódio', 'episódios'] : ['medição acima', 'medições acima'], d = a - b, per = (x, len) => fn(x / len * 10, 1);
    return `<p class="mt-cmp ${d === 0 ? 'same' : d > 0 ? 'up' : 'down'}"><span class="mt-cmp-a" aria-hidden="true">${d === 0 ? '=' : d > 0 ? '▲' : '▼'}</span><span>${pr}: <b>${mtPlural(b, u[0], u[1])}</b> em ${B.prevDays} dias · ${mtPlural(B.pm.n, 'medição', 'medições')}.<br>Período atual: <b>${mtPlural(a, u[0], u[1])}</b> em ${B.days} dias · ${mtPlural(B.m.n, 'medição', 'medições')}.<br>Diferença: <b>${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d)}</b>.${B.days !== B.prevDays ? ` A cada 10 dias: ${per(a, B.days)} agora e ${per(b, B.prevDays)} na comparação.` : ''}${mtCmpCaution(B)}</span></p>`;
  }
  const a = mtVal(k, B.m), b = mtVal(k, B.pm), need = (k === 'dp' || k === 'cv') ? 2 : 1, mg = k === 'dp' || k === 'media' || k === 'mediana', cnt = k === 'reg', u = mg ? ' mg/dL' : cnt ? ' medições' : '%', lab = mg ? 'mg/dL' : cnt ? 'medições' : 'pontos percentuais', fv = v => cnt ? fn(v, 0) : fm(v);
  if (B.pm.n < need || b == null || a == null) return `<p class="mt-cmp none">${pr}: sem medições suficientes para comparar.</p>`;
  const d = a - b, same = Math.abs(d) < .05;
  return `<p class="mt-cmp ${same ? 'same' : d > 0 ? 'up' : 'down'}"><span class="mt-cmp-a" aria-hidden="true">${same ? '=' : d > 0 ? '▲' : '▼'}</span><span>${pr}: <b>${fv(b)}${u}</b> · ${mtPlural(B.pm.n, 'medição', 'medições')}.<br>Diferença: <b>${fsign(d, cnt ? 0 : 1)} ${lab}</b>${same ? ' (praticamente igual)' : ''}.${mtCmpCaution(B)}</span></p>`;
}
function mtLvlRows(rows) { return `<div class="mt-lr">${rows.map(r => `<div class="mt-lrw"><span>${r[0]}<small>${r[1]}</small></span><span class="mt-lrb"><i class="${r[4] || ''}" style="width:${Math.min(100, r[2] / Math.max(r[3], 1) * 100).toFixed(1)}%"></i>${r[5] == null ? '' : `<u style="left:${Math.min(100, r[5] / Math.max(r[3], 1) * 100).toFixed(1)}%"></u>`}</span><b class="num">${fm(r[2])}%</b></div>`).join('')}</div>`; }
function mtTodHTML(B, lo, lim) {
  const g = B.g, L = lim != null ? lim : (lo ? g.low : g.high), T = mtTod(B.recs, lo ? r => r.glucose < L : r => r.glucose > L), tot = T.rows.reduce((s, r) => s + r.ev, 0), mx = Math.max(1, ...T.rows.map(r => r.ev));
  if (!tot && !T.evNo) return `<p class="mt-p">Nenhuma medição ${lo ? 'abaixo' : 'acima'} de ${L} mg/dL neste período.</p>`;
  return `<div class="mt-tod">${T.rows.map(r => `<div class="mt-tw"><span>${r.lab}</span><span class="mt-tb"><i style="width:${(r.ev / mx * 100).toFixed(1)}%"></i></span><b class="num">${r.ev}<small>de ${r.tot}</small></b></div>`).join('')}</div><p class="mt-p sm">Número de medições ${lo ? 'abaixo' : 'acima'} de ${L} mg/dL em cada faixa de 4 horas (as mesmas da tela Análise), entre as medições daquela faixa.${T.notime ? ` ${mtPlural(T.notime, 'medição sem horário não entra', 'medições sem horário não entram')} neste quadro${T.evNo ? ` (${T.evNo} ${lo ? 'abaixo' : 'acima'})` : ''}.` : ''}</p>`;
}
function mtExtremes(B, lo) {
  const a = B.recs.slice().sort((x, y) => lo ? x.glucose - y.glucose : y.glucose - x.glucose).filter(r => lo ? r.glucose < B.g.low : r.glucose > B.g.high).slice(0, 5);
  if (!a.length) return '';
  return `<h4 class="mt-h4">${lo ? 'Menores' : 'Maiores'} medições do período</h4><div class="mt-ex5">${a.map(r => `<button type="button" class="mt-x" data-act="open" data-id="${esc(r.id)}"><b class="num">${fn(r.glucose, 0)}<small>mg/dL</small></b><span>${fmtDate(r.date).slice(0, 5)}${r.noTime ? '' : ' às ' + esc(r.time)}</span>${mtSvg('arrow', 'mt-cta-a')}</button>`).join('')}</div>`;
}
function mtComplement(k, B) {
  const m = B.m, g = B.g;
  if (k === 'tir') return `<div class="mt-bands wide">${mtBands(m, g)}</div><p class="mt-p sm">As cinco faixas somam 100% das medições. A faixa-alvo é ${mtRange(g)}.</p>`;
  if (k === 'tbr') return mtLvlRows([[`Abaixo de ${g.low}`, 'TBR total', m.tbr, Math.max(g.tbr * 3, m.tbr, 1), 'lv', g.tbr], [`Baixa (${MT_L2}–${g.low - 1})`, 'nível 1', m.n ? m.cnt.low1 / m.n * 100 : 0, Math.max(g.tbr * 3, m.tbr, 1), 'lv', null], [`Muito baixa (< ${MT_L2})`, 'nível 2', m.tbr2, Math.max(g.tbr * 3, m.tbr, 1), 'lv', g.tbr2]]) + `<h4 class="mt-h4">Em que parte do dia</h4>${mtTodHTML(B, true)}${mtExtremes(B, true)}`;
  if (k === 'tar') return mtLvlRows([[`Acima de ${g.high}`, 'TAR total', m.tar, Math.max(g.tar * 1.6, m.tar, 1), 'lv', g.tar], [`Elevada (${g.high + 1}–${MT_H2})`, 'nível 1', m.n ? m.cnt.high1 / m.n * 100 : 0, Math.max(g.tar * 1.6, m.tar, 1), 'lv', null], [`Muito elevada (> ${MT_H2})`, 'nível 2', m.tar2, Math.max(g.tar * 1.6, m.tar, 1), 'lv', g.tar2]]) + `<h4 class="mt-h4">Em que parte do dia</h4>${mtTodHTML(B, false)}${mtExtremes(B, false)}`;
  if (m.sd == null) return '<p class="mt-p">Preciso de 2 ou mais medições para mostrar a dispersão.</p>';
  const lo = m.mean - m.sd, hi = m.mean + m.sd, inside = B.recs.filter(r => r.glucose >= lo && r.glucose <= hi).length;
  const stats = `<div class="mt-kv"><div><small>Média</small><b class="num">${fm(m.mean)}</b></div><div><small>Desvio padrão</small><b class="num">${fm(m.sd)}</b></div><div><small>Menor</small><b class="num">${fn(m.min, 0)}</b></div><div><small>Maior</small><b class="num">${fn(m.max, 0)}</b></div><div><small>Amplitude</small><b class="num">${fn(m.max - m.min, 0)}</b></div><div><small>CV</small><b class="num">${fm(m.cv)}%</b></div></div>`;
  if (k === 'dp') return `${mtDisp(B.recs, m, g, true)}<div class="mt-legd"><span><i class="lg-bn"></i>medições</span><span><i class="lg-mn"></i>média</span><span><i class="lg-sd"></i>média ± 1 DP</span><span><i class="lg-rl"></i>${g.low} e ${g.high}</span></div>${stats}<p class="mt-p">De média − 1 DP a média + 1 DP: <b>${fn(lo, 0)} a ${fn(hi, 0)} mg/dL</b>. Nesta faixa estão <b>${inside}</b> de ${m.n} medições (${fm(inside / m.n * 100)}%).</p>`;
  return `<div class="mt-cvbox">${mtGauge(m.cv, g, mtLv(B.lv.cv).k, `Variabilidade de ${fm(m.cv)} por cento.`)}</div><div class="mt-legd"><span><i class="lg-ok"></i>até ${g.cv}% · estável</span><span><i class="lg-wn"></i>${g.cv}–${g.cv + 14}%</span><span><i class="lg-bd"></i>acima de ${g.cv + 14}%</span></div>${stats}<p class="mt-p">O desvio padrão de <b>${fm(m.sd)} mg/dL</b> equivale a <b>${fm(m.cv)}%</b> da média de ${fm(m.mean)} mg/dL.</p>`;
}
function mtRefs(k, B) {
  const g = B.g, P = MT_PRESETS[g.key], row = (a, b, c) => `<tr><td>${a}</td><td>${b}</td><td>${c}</td></tr>`, cur = mtVal(k, B.m);
  let rows = '', note = '';
  if (k === 'tir') { rows = row('Na meta', `≥ ${g.tir}%`, '●') + row('Atenção', `${g.tir - 20}% a menos de ${g.tir}%`, '▲') + row('Fora da meta', `menos de ${g.tir - 20}%`, '▲▲'); }
  if (k === 'tbr') { rows = row('Na meta', `menos de ${g.tbr}%`, '●') + row('Atenção', `${g.tbr}% a menos de ${2 * g.tbr}%`, '▲') + row('Fora da meta', `${2 * g.tbr}% ou mais`, '▲▲') + (g.tbr2 != null ? row(`Nível 2 (< ${MT_L2})`, `menos de ${g.tbr2}%`, 'referência') : ''); }
  if (k === 'tar') { rows = row('Na meta', `menos de ${g.tar}%`, '●') + row('Atenção', `${g.tar}% a menos de ${g.tar + 15}%`, '▲') + row('Fora da meta', `${g.tar + 15}% ou mais`, '▲▲') + (g.tar2 != null ? row(`Nível 2 (> ${MT_H2})`, `menos de ${g.tar2}%`, 'referência') : ''); if (g.derived.includes('tar')) note = 'Para este perfil o consenso não define uma meta para o total acima da faixa. O valor de 50% é derivado (100% menos a meta de TIR) e é uma escolha deste projeto.'; }
  if (k === 'dp') { const m = B.m.mean; rows = row('Na meta', m ? `até ${fn(g.cv / 100 * m, 0)} mg/dL (${g.cv}% da sua média)` : '—', '●') + row('Atenção', m ? `${fn(g.cv / 100 * m, 0)} a ${fn((g.cv + 14) / 100 * m, 0)} mg/dL` : '—', '▲') + row('Fora da meta', m ? `${fn((g.cv + 14) / 100 * m, 0)} mg/dL ou mais` : '—', '▲▲'); note = 'O consenso internacional não fixa um valor de DP em mg/dL. Aqui o DP é avaliado pela mesma relação com a média do CV: a meta acompanha a sua média.'; }
  if (k === 'cv') { rows = row('Na meta', `até ${g.cv}%`, '●') + row('Atenção', `${g.cv}% a menos de ${g.cv + 14}%`, '▲') + row('Fora da meta', `${g.cv + 14}% ou mais`, '▲▲'); }
  const lim = k === 'dp' ? '' : '<p class="mt-p sm">As metas de “Na meta” seguem o consenso. Os limites de “Atenção” e “Fora da meta” são escolha deste projeto, ainda sem validação clínica.</p>';
  return `<table class="mt-tb2"><thead><tr><th>Classificação</th><th>${MT_IND[k].sig}</th><th></th></tr></thead><tbody>${rows}</tbody></table>${note ? `<p class="mt-p sm">${note}</p>` : ''}${lim}<p class="mt-p sm">Perfil de metas: <b>${esc(g.custom ? P.name + ' (faixa personalizada ' + mtRange(g) + ')' : P.name)}</b> · faixa ${mtRange(g)}. <button type="button" class="mt-lnk" data-act="mt-cfg">Alterar metas</button></p>`;
}
function mtInterp(k, B) {
  const g = B.g, m = B.m, lv = B.lv[k], v = mtVal(k, m);
  if (lv < 0 || v == null) return '<p class="mt-p">Ainda não há medições suficientes para interpretar este indicador.</p>';
  const T = {
    tir: [`${fm(v)}% das medições ficaram na faixa, dentro da meta de ${g.tir}% ou mais.`, `${fm(v)}% das medições ficaram na faixa, um pouco abaixo da meta de ${g.tir}%.`, `Só ${fm(v)}% das medições ficaram na faixa, bem abaixo da meta de ${g.tir}%.`],
    tbr: [`${fm(v)}% das medições ficaram abaixo de ${g.low} mg/dL, dentro do limite de ${g.tbr}%.`, `${fm(v)}% das medições ficaram abaixo de ${g.low} mg/dL, acima do limite de ${g.tbr}%. Vale observar quando elas acontecem.`, `${fm(v)}% das medições ficaram abaixo de ${g.low} mg/dL, bem acima do limite de ${g.tbr}%. Fale com a sua equipe de saúde sobre essas baixas.`],
    tar: [`${fm(v)}% das medições ficaram acima de ${g.high} mg/dL, dentro do limite de ${g.tar}%.`, `${fm(v)}% das medições ficaram acima de ${g.high} mg/dL, acima do limite de ${g.tar}%.`, `${fm(v)}% das medições ficaram acima de ${g.high} mg/dL, bem acima do limite de ${g.tar}%.`],
    dp: [`As medições variam ${fm(v)} mg/dL em torno da média, dentro do esperado para esta média.`, `As medições variam ${fm(v)} mg/dL em torno da média, um pouco mais que o esperado para esta média.`, `As medições variam ${fm(v)} mg/dL em torno da média, bem mais que o esperado para esta média.`],
    cv: [`Variabilidade de ${fm(v)}%, dentro da meta de ${g.cv}%: glicemia estável.`, `Variabilidade de ${fm(v)}%, acima da meta de ${g.cv}%: a glicemia oscila mais do que o ideal.`, `Variabilidade de ${fm(v)}%, bem acima da meta de ${g.cv}%: oscilações grandes.`]
  }[k][lv];
  return `<p class="mt-itp lv-${mtLv(lv).k}">${mtLvChip(lv)}<span>${T}</span></p><p class="mt-p sm">Leitura de apoio, baseada só nas suas medições deste período. Converse com a sua equipe de saúde antes de qualquer mudança no tratamento.</p>`;
}
function viewMetrica() {
  if (!mtAllowed()) return mtPresentation();
  const k = MT_ALL.includes(S.mt.sel) ? S.mt.sel : 'tir', B = mtBundle();
  if (!B) return mtPresentation();
  if (!MT_KEYS.includes(k)) return mtDetailX(k, B);
  const m = B.m, g = B.g, lv = B.lv[k], L = mtLv(lv), v = mtVal(k, m), i = MT_ALL.indexOf(k), pv = MT_ALL[(i + MT_ALL.length - 1) % MT_ALL.length], nx = MT_ALL[(i + 1) % MT_ALL.length];
  const noData = !m.n, noDisp = (k === 'dp' || k === 'cv') && m.n && m.cv == null;
  S.ajMt = { t: MT_IND[k].name, s: [['O que significa', mtMeans(k, g)], ...(noData ? [] : [['Como é calculado', mtFormula(k, B)], ['Limitações dos dados', ['Calculado com medições pontuais: representa só os momentos em que você mediu.']]])] };
  const hero = `<section class="mt-dh lv-${L.k}"><div class="mt-dh-t"><span class="mt-ico lg">${mtSvg(k)}</span><span class="mt-dh-n"><b>${MT_IND[k].name}</b><small>${MT_IND[k].sig} · ${MT_IND[k].short}</small></span>${typeof ajBtn === 'function' ? ajBtn('mt') : ''}${mtLvChip(lv)}</div>
    ${noData ? '<p class="mt-nd">Sem medições neste período. Nada é estimado: registre medições ou escolha um período maior.</p>' : noDisp ? '<p class="mt-nd">Preciso de 2 ou mais medições no período para calcular este indicador.</p>' : `<div class="mt-dh-b">${k === 'tir' ? mtRing(v, L.k, g.tir, `${fm(v)} por cento na faixa.`) : k === 'cv' ? mtGauge(v, g, L.k, `Variabilidade de ${fm(v)} por cento.`) : `<span class="mt-big xl"><b class="mt-num">${mtPct(v)}</b><small>${mtUnit(k)}</small></span>`}</div>
    <p class="mt-dh-s">${k === 'dp' ? `em mg/dL · média ${fm(m.mean)} mg/dL` : k === 'cv' ? 'variabilidade glicêmica · DP ÷ média × 100' : `das medições ${k === 'tir' ? `entre ${g.low} e ${g.high} mg/dL` : k === 'tbr' ? `abaixo de ${g.low} mg/dL` : `acima de ${g.high} mg/dL`}`}</p>`}
    <div class="mt-dh-m"><span><small>Período analisado</small><b>${mtDM(B.cur[0], B.cur[1])}</b><i>${B.days} dias</i></span><span><small>Registros considerados</small><b>${m.n}</b><i>em ${mtPlural(m.days, 'dia', 'dias')}</i></span></div></section>`;
  const sections = noData ? '' : [
    noDisp ? '' : mtBlk('Evolução no período', `${mtEvo(mtSeries(S.records, B.period, B.now, g, k, B.opt), k, g)}<p class="mt-p sm">Cada barra reúne ${mtPlural(mtSize(B.days), 'dia', 'dias')}, começando na data indicada. Barra esmaecida: menos de 3 medições. Sem barra: nenhuma medição (nada é estimado).</p>${mtCompare(k, B)}`),
    noDisp ? '' : mtBlk(k === 'tir' ? 'Distribuição por faixa' : k === 'dp' ? 'Dispersão das medições' : k === 'cv' ? 'Variabilidade e média' : 'Detalhes e horários', mtComplement(k, B)),
    mtBlk('Metas e referências', mtRefs(k, B)),
    noDisp ? '' : mtBlk('Classificação e interpretação', mtInterp(k, B)),
    mtBlk('Dados considerados', `<ul class="mt-ul"><li><b>${mtPlural(m.n, 'medição real', 'medições reais')}</b> em ${mtPlural(m.days, 'dia', 'dias')} do período (${mtDM(B.cur[0], B.cur[1])}).</li><li>Faixa aplicada: ${mtRange(g)}. Todas as medições usam a mesma faixa, em qualquer contexto.</li><li>Resultado em <b>percentual de medições</b>, não de tempo.</li>${B.ex ? `<li>${mtPlural(B.ex, 'registro de exemplo ficou', 'registros de exemplo ficaram')} de fora.</li>` : ''}<li>Nenhuma medição foi estimada nem preenchida.</li></ul>${m.small ? mtNote(m) : ''}`)
  ].join('');
  return `<div class="mt-root mt-det">${hero}${mtSeg()}${noData ? `<section class="mt-empty"><b>Sem medições neste período</b><span>Escolha um período maior para ver este indicador.</span></section>` : sections}
    <nav class="mt-pn" aria-label="Outros indicadores"><button type="button" data-act="mt-open" data-k="${pv}"><small>Anterior</small><b>${MT_IND[pv].sig}</b></button><button type="button" data-act="go" data-r="metricas" class="ctr">Todos</button><button type="button" data-act="mt-open" data-k="${nx}"><small>Próximo</small><b>${MT_IND[nx].sig}</b></button></nav></div>`;
}

/* ---------------------------------------------------------------- gráficos novos */
const mtMore = () => `<span class="mt-more">Ver detalhes ${mtSvg('arrow')}</span>`;
const mtNice = x => { const p = Math.pow(10, Math.floor(Math.log10(Math.max(x, 1)))), f = x / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; };
/* Barras genéricas (médias, medianas, contagens). Barra esmaecida = menos de 3 medições. Sem barra = sem dado. refs = linhas de referência. */
function mtBars(series, o) {
  o = o || {};
  const W = 340, H = o.compact ? 132 : 176, L = 34, R = 8, T = 20, B = 30, pw = W - L - R, ph = H - T - B, refs = o.refs || [], vals = series.map(s => s.v).filter(v => v != null);
  const mx = Math.max(0, ...vals, ...refs.map(r => r.v)), top = mtNice(Math.max(mx * 1.12, 1)), Y = v => T + ph - Math.min(1, v / top) * ph, slot = pw / series.length, bw = Math.min(30, slot * .56), u = o.unit ? ' ' + o.unit : '', dd = top < 10 ? 1 : 0;
  let s = `<svg class="mt-evo" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc((o.name || 'Evolução') + ' no período: ' + series.map(x => `${x.label} ${x.v == null ? 'sem dados' : fn(x.v, dd) + u}`).join('; '))}">`;
  [0, .5, 1].forEach(f => { const y = T + ph - f * ph; s += `<line class="gr" x1="${L}" x2="${W - R}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/><text class="ax" x="${L - 5}" y="${(y + 3.5).toFixed(1)}" text-anchor="end">${fn(top * f, dd)}</text>`; });
  refs.forEach(r => { s += `<line class="gl" x1="${L}" x2="${W - R}" y1="${Y(r.v).toFixed(1)}" y2="${Y(r.v).toFixed(1)}"/><text class="gt" x="${W - R}" y="${(Y(r.v) - 3).toFixed(1)}" text-anchor="end">${esc(r.l)}</text>`; });
  series.forEach((p, i) => {
    const cx = L + slot * (i + .5);
    if (p.v != null) { const y = Y(p.v), h = Math.max(2, T + ph - y); s += `<rect class="br${p.n < 3 ? ' lo' : ''}" style="animation-delay:${i * 50}ms" x="${(cx - bw / 2).toFixed(1)}" y="${(T + ph - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="4"><title>${p.label}: ${fn(p.v, dd)}${u} · ${mtPlural(p.n, 'medição', 'medições')}</title></rect><text class="vl" x="${cx.toFixed(1)}" y="${(T + ph - h - 4).toFixed(1)}" text-anchor="middle">${fn(p.v, dd)}</text>`; }
    else s += `<text class="nd" x="${cx.toFixed(1)}" y="${(T + ph - 5).toFixed(1)}" text-anchor="middle">–</text>`;
    s += `<text class="ax" x="${cx.toFixed(1)}" y="${H - 9}" text-anchor="middle">${p.label}</text>`;
  });
  return s + '</svg>';
}
/* Barras flutuantes: do menor ao maior valor de cada trecho, com a média marcada e a faixa-alvo sombreada. */
function mtRangeBars(series, g) {
  const pts = series.filter(s => s.n); if (!pts.length) return '';
  const W = 340, H = 176, L = 34, R = 8, T = 14, B = 28, pw = W - L - R, ph = H - T - B, a = Math.floor(Math.min(g.low - 10, ...pts.map(s => s.m.min)) / 10) * 10, b = Math.ceil(Math.max(g.high + 10, ...pts.map(s => s.m.max)) / 10) * 10;
  const Y = v => T + ph - (v - a) / (b - a) * ph, slot = pw / series.length, bw = Math.min(16, slot * .4);
  let s = `<svg class="mt-evo mt-rb" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc('Menor e maior medição por trecho: ' + series.map(x => `${x.label} ${x.n ? fn(x.m.min, 0) + ' a ' + fn(x.m.max, 0) + ' mg/dL' : 'sem dados'}`).join('; '))}">`;
  s += `<rect class="tb" x="${L}" y="${Y(g.high).toFixed(1)}" width="${pw}" height="${(Y(g.low) - Y(g.high)).toFixed(1)}"/>`;
  [a, (a + b) / 2, b].forEach(v => { s += `<line class="gr" x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="ax" x="${L - 5}" y="${(Y(v) + 3.5).toFixed(1)}" text-anchor="end">${fn(v, 0)}</text>`; });
  series.forEach((p, i) => {
    const cx = L + slot * (i + .5);
    if (p.n) { const y1 = Y(p.m.max), y2 = Y(p.m.min); s += `<rect class="br${p.n < 3 ? ' lo' : ''}" x="${(cx - bw / 2).toFixed(1)}" y="${y1.toFixed(1)}" width="${bw}" height="${Math.max(3, y2 - y1).toFixed(1)}" rx="4"><title>${p.label}: ${fn(p.m.min, 0)} a ${fn(p.m.max, 0)} mg/dL · ${mtPlural(p.n, 'medição', 'medições')}</title></rect><line class="mn2" x1="${(cx - bw / 2 - 3).toFixed(1)}" x2="${(cx + bw / 2 + 3).toFixed(1)}" y1="${Y(p.m.mean).toFixed(1)}" y2="${Y(p.m.mean).toFixed(1)}"/>`; }
    else s += `<text class="nd" x="${cx.toFixed(1)}" y="${(T + ph - 5).toFixed(1)}" text-anchor="middle">–</text>`;
    s += `<text class="ax" x="${cx.toFixed(1)}" y="${H - 9}" text-anchor="middle">${p.label}</text>`;
  });
  return s + '</svg>';
}
/* Colunas compactas (HTML): média por faixa de horário ou dia da semana, com a faixa-alvo marcada. Grupo com poucas medições fica vazio. */
function mtMiniBars(items, g) {
  const top = Math.max(g.high, ...items.filter(i => i.ok).map(i => i.mean)) * 1.08, p = v => Math.min(100, v / top * 100).toFixed(1);
  return `<span class="mt-mb" aria-hidden="true">${items.map(i => `<span class="mt-mc${i.ok ? '' : ' nd'}"><span class="mt-mv">${i.ok ? fn(i.mean, 0) : '–'}</span><span class="mt-mcol"><i style="height:${i.ok ? Math.max(4, +p(i.mean)) : 0}%"></i><u style="bottom:${p(g.low)}%"></u><u style="bottom:${p(g.high)}%"></u></span><span class="mt-ml">${esc(i.t)}</span><span class="mt-mn">${i.n ? i.n : ''}</span></span>`).join('')}</span>`;
}
/* Haltere: menor–maior de cada momento (linha), média (ponto) e faixa-alvo (sombra). */
function mtDots(rows, g) {
  const ok = rows.filter(r => r.ok); if (!ok.length) return '';
  const a = Math.floor(Math.min(g.low - 10, ...ok.map(r => r.min)) / 10) * 10, b = Math.ceil(Math.max(g.high + 10, ...ok.map(r => r.max)) / 10) * 10, W = 340, L = 100, R = 14, rh = 28, T = 4, Bm = 20, H = T + ok.length * rh + Bm, X = v => L + (v - a) / (b - a) * (W - L - R);
  let s = `<svg class="mt-dots" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc('Média, menor e maior medição por momento: ' + ok.map(r => `${r.t} ${fn(r.mean, 0)}, de ${fn(r.min, 0)} a ${fn(r.max, 0)} mg/dL, ${r.n} medições`).join('; '))}"><rect class="tb" x="${X(g.low).toFixed(1)}" y="${T}" width="${(X(g.high) - X(g.low)).toFixed(1)}" height="${ok.length * rh}"/>`;
  ok.forEach((r, i) => { const y = T + i * rh + rh / 2; s += `<text class="lb" x="${L - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end">${esc(r.t)}</text><line class="rg2" x1="${X(r.min).toFixed(1)}" x2="${X(r.max).toFixed(1)}" y1="${y}" y2="${y}"/><circle class="dt" cx="${X(r.mean).toFixed(1)}" cy="${y}" r="5.500"><title>${esc(r.t)}: média ${fn(r.mean, 0)} mg/dL · ${r.n} medições · ${fn(r.min, 0)} a ${fn(r.max, 0)}</title></circle>`; });
  [a, b].forEach((v, i) => { s += `<text class="ax" x="${i ? W - R : L}" y="${H - 5}" text-anchor="${i ? 'end' : 'start'}">${v}</text>`; });
  return s + '</svg>';
}
/* Faixa horizontal: onde ficam o menor e o maior valor em relação à faixa-alvo. */
function mtSpan(m, g) {
  if (!m.n) return '';
  const a = Math.floor(Math.min(m.min, g.low - 10) / 10) * 10, b = Math.ceil(Math.max(m.max, g.high + 10) / 10) * 10, p = v => (v - a) / (b - a) * 100;
  return `<span class="mt-span" aria-hidden="true"><i class="tb" style="left:${p(g.low).toFixed(2)}%;width:${(p(g.high) - p(g.low)).toFixed(2)}%"></i><i class="rg" style="left:${p(m.min).toFixed(2)}%;width:${Math.max(.8, p(m.max) - p(m.min)).toFixed(2)}%"></i><i class="mn" style="left:${p(m.mean).toFixed(2)}%"></i></span><span class="mt-span-l" aria-hidden="true"><small>${a}</small><small>faixa-alvo ${g.low}–${g.high}</small><small>${b}</small></span>`;
}
/* Dias do período: uma célula por dia (até 62 dias) ou por semana. Tom = quantidade de medições do dia. Vazio = sem medição. */
function mtDayStrip(cv) {
  if (!cv.len) return '';
  const wk = cv.len > 62, cells = [];
  if (!wk) cv.marks.forEach(x => cells.push({ i: x.c ? Math.min(1, .3 + x.c * .2) : 0, t: `${fmtDM(mkTs(x.iso, '00:00'))}: ${x.c ? mtPlural(x.c, 'medição', 'medições') : 'sem medição'}` }));
  else for (let i = 0; i < cv.marks.length; i += 7) { const w = cv.marks.slice(i, i + 7), d = w.filter(x => x.c).length; cells.push({ i: d ? .25 + .75 * d / w.length : 0, t: `${fmtDM(mkTs(w[0].iso, '00:00'))} a ${fmtDM(mkTs(w[w.length - 1].iso, '00:00'))}: ${d} de ${w.length} dias com medição` }); }
  return `<span class="mt-strip${wk ? ' wk' : ''}" role="img" aria-label="${esc(`${cv.withRec} de ${cv.len} dias do período têm medição${wk ? ' (cada célula é uma semana)' : ''}.`)}">${cells.map(c => `<i style="--i:${c.i.toFixed(2)}" title="${esc(c.t)}"></i>`).join('')}</span>`;
}

/* ---------------------------------------------------------------- tela inicial da Central: blocos de cada grupo */
function mtMini(k, B) {
  const m = B.m, v = k === 'media' ? m.mean : m.median, aria = `${MT_IND[k].name}: ${fm(v)} mg/dL, com ${mtPlural(m.n, 'medição', 'medições')}. Toque para ver os detalhes.`;
  return `<button type="button" class="mt-mini mt-nc" data-act="mt-open" data-k="${k}" aria-label="${esc(aria)}"><span class="mt-mini-h"><span class="mt-ico sm">${mtSvg(k)}</span><b>${MT_IND[k].short}</b></span><span class="mt-big"><b class="mt-num">${fm(v)}</b><small>mg/dL</small></span><span class="mt-ex">${k === 'media' ? `Média de <b>${m.n}</b> ${m.n === 1 ? 'medição' : 'medições'}.` : `Valor central de <b>${m.n}</b> ${m.n === 1 ? 'medição' : 'medições'}.`}</span></button>`;
}
function mtFaixa(B) {
  const m = B.m, g = B.g, aria = `${MT_IND.faixa.name}: menor ${fn(m.min, 0)} e maior ${fn(m.max, 0)} mg/dL. Toque para ver os detalhes.`;
  return `<button type="button" class="mt-row mt-nc" data-act="mt-open" data-k="faixa" aria-label="${esc(aria)}">${mtTileHead('faixa', -1, true)}<span class="mt-fx"><span><small>Menor</small><b class="mt-num">${fn(m.min, 0)}</b></span><span><small>Maior</small><b class="mt-num">${fn(m.max, 0)}</b></span><span><small>Amplitude</small><b class="mt-num">${fn(m.max - m.min, 0)}</b></span></span>${mtSpan(m, g)}<span class="mt-ex">Menor e maior glicemia do período em relação à faixa-alvo (${mtRange(g)}). Em mg/dL.</span>${mtMore()}</button>`;
}
function mtFreq(k, B) {
  const lo = k === 'hipo', cv = B.cov; let main, sub;
  if (lo) { const H = mtHypoModel(B); main = `<b class="mt-num">${H.ep}</b><span>${H.ep === 1 ? 'episódio' : 'episódios'} de hipoglicemia</span>`; sub = `${mtPlural(H.lowN, 'medição abaixo', 'medições abaixo')} de ${LIM.low} mg/dL, em ${mtPlural(H.days, 'dia', 'dias')} de ${cv.withRec} com registro`; }
  else { const H = mtHyperModel(B); main = `<b class="mt-num">${H.n}</b><span>${H.n === 1 ? 'medição acima' : 'medições acima'} de ${B.g.high} mg/dL</span>`; sub = `em ${mtPlural(H.days, 'dia', 'dias')} de ${cv.withRec} com registro${H.max != null ? ` · maior: ${fn(H.max, 0)} mg/dL` : ''}`; }
  return `<button type="button" class="mt-line mt-nc" data-act="mt-open" data-k="${k}" aria-label="${esc(MT_IND[k].name + ': ' + main.replace(/<[^>]+>/g, ' ') + '. ' + sub + '. Toque para ver os detalhes.')}"><span class="mt-ico sm">${mtSvg(k)}</span><span class="mt-line-t"><span class="mt-line-m">${main}</span><small>${sub}</small></span>${mtSvg('arrow', 'mt-svg mt-cta-a')}</button>`;
}
function mtTile(k, B, T) {
  const g = B.g, rows = k === 'hor' ? T.blocks : k === 'sem' ? T.week : T.slots, oks = rows.filter(r => r.ok), what = k === 'hor' ? 'faixa de horário' : k === 'sem' ? 'dia da semana' : 'momento do dia';
  const cap = k === 'hor' ? `Média de cada faixa de 4 horas, pelo horário da medição.${T.noTime ? ` ${mtPlural(T.noTime, 'medição sem horário não entra', 'medições sem horário não entram')}.` : ''}` : k === 'sem' ? 'Média de cada dia da semana dentro do período.' : `Média de cada momento informado no registro (jejum, antes ou depois das refeições…).${T.noCtx ? ` ${mtPlural(T.noCtx, 'registro sem esse contexto não entra', 'registros sem esse contexto não entram')}.` : ''}`;
  const chart = !oks.length ? `<span class="mt-nd">Nenhum(a) ${what} tem ${MT_MINB} ou mais medições neste período, então não há média para mostrar.</span>` : k === 'ref' ? mtDots(oks.slice(0, 5), g) + (oks.length > 5 ? `<span class="mt-ex">e mais ${oks.length - 5} no detalhe</span>` : '') : mtMiniBars(rows, g);
  const aria = `${MT_IND[k].name}. ${oks.map(r => `${r.t}: ${fn(r.mean, 0)} mg/dL em ${r.n} medições`).join('; ') || 'Sem medições suficientes.'} Toque para ver os detalhes.`;
  return `<button type="button" class="mt-row mt-nc mt-wide" data-act="mt-open" data-k="${k}" aria-label="${esc(aria)}">${mtTileHead(k, -1, true)}${chart}<span class="mt-ex">${cap} A média só aparece com ${MT_MINB} ou mais medições.</span>${mtMore()}</button>`;
}
function mtEvoTile(B) {
  const m = B.m, pm = B.pm, C = mtCmpModel(B), r = C.rows[0], sr = mtSeries(S.records, B.period, B.now, B.g, 'media', B.opt);
  const dir = r.d == null ? '' : Math.abs(r.d) < .05 ? '=' : r.d > 0 ? '▲' : '▼';
  const line = m.n && pm.n ? `<span class="mt-evo-l"><span><small>Atual</small><b class="num">${fm(m.mean)}</b><i>${mtPlural(m.n, 'medição', 'medições')}</i></span><span class="mt-evo-d"><b aria-hidden="true">${dir}</b><i>${fsign(r.d)} mg/dL</i></span><span><small>${B.cmpCustom ? 'Comparação' : 'Anterior'}</small><b class="num">${fm(pm.mean)}</b><i>${mtPlural(pm.n, 'medição', 'medições')}</i></span></span>` : `<span class="mt-nd">Sem medições no período de comparação (${mtDM(B.prev[0], B.prev[1])}): não há o que comparar.</span>`;
  const w = C.ok && C.warn.length ? `<span class="mt-evo-w">${mtSvg('info')}<span>${esc(C.warn[0])}${C.warn.length > 1 ? ` (mais ${C.warn.length - 1} no detalhe)` : ''}</span></span>` : '';
  const aria = `${MT_IND.evo.name}. Média atual ${fm(m.mean)} mg/dL em ${m.n} medições; ${pm.n ? `período de comparação ${fm(pm.mean)} mg/dL em ${pm.n} medições` : 'sem medições no período de comparação'}. Toque para ver os detalhes.`;
  return `<button type="button" class="mt-row mt-nc mt-wide" data-act="mt-open" data-k="evo" aria-label="${esc(aria)}">${mtTileHead('evo', -1, true)}${mtBars(sr, { unit: 'mg/dL', compact: true, name: 'Evolução da média' })}<span class="mt-ex">Média de cada trecho do período (sem barra = nenhuma medição) e comparação com o outro período, em mg/dL.</span>${line}${w}${mtMore()}</button>`;
}
function mtRegTile(B) {
  const cv = B.cov, aria = `${MT_IND.reg.name}: ${cv.n} medições em ${cv.withRec} de ${cv.len} dias. Toque para ver os detalhes.`;
  return `<button type="button" class="mt-row mt-nc" data-act="mt-open" data-k="reg" aria-label="${esc(aria)}">${mtTileHead('reg', -1, true)}<span class="mt-rg"><span><b class="mt-num">${cv.n}</b><small>medições</small></span><span><b class="mt-num">${cv.withRec}<em>/${cv.len}</em></b><small>dias com registro</small></span><span><b class="mt-num">${fn(cv.pct, 0)}<em>%</em></b><small>dos dias</small></span></span>${mtDayStrip(cv)}<span class="mt-ex">Cada célula é um ${cv.len > 62 ? 'semana' : 'dia'}; mais escura = mais medições. Dia sem medição não entra em nenhum cálculo.</span>${mtMore()}</button>`;
}
const mtComAjuda = html => typeof ajBtn !== 'function' ? html : html.replace(/<button type="button" class="mt-(row|mini|line)\b[^>]*?data-k="(\w+)"[\s\S]*?<\/button>/g, (card, tipo, k) => `<div class="mt-w mt-w-${tipo}">${card}${ajBtn('c-' + k)}</div>`);
function mtGroups(B) {
  const T = mtTemporal(B.recs, B.g);
  return MT_GROUPS.map(gr => {
    let body = '';
    if (gr.k === 'ctl') body = mtRow('tir', B) + `<div class="mt-duo">${mtMini('media', B)}${mtMini('mediana', B)}</div>` + mtFaixa(B);
    else if (gr.k === 'var') body = mtRow('dp', B) + mtRow('cv', B);
    else if (gr.k === 'hh') body = `<div class="mt-split">${mtRow('tbr', B)}${mtRow('tar', B)}</div>` + (mtAN() ? mtFreq('hipo', B) : '') + mtFreq('hiper', B);
    else if (gr.k === 'tmp') body = T ? mtTile('hor', B, T) + mtTile('ref', B, T) + mtTile('sem', B, T) : '';
    else if (gr.k === 'evo') body = mtEvoTile(B);
    else body = mtRegTile(B);
    if (!body) return '';
    const col = !(S.mt.exp && S.mt.exp[gr.k]);   /* os cards iniciam SEMPRE recolhidos */
    return `<section class="mt-panel mt-g" data-g="${gr.k}"><button type="button" class="mt-g-hd" data-act="mt-grp" data-g="${gr.k}" aria-expanded="${!col}"><span class="mt-g-ic">${mtSvg(gr.i)}</span><span class="mt-g-t"><b>${gr.t}</b><small>${gr.s}</small></span><span class="mt-g-n">${gr.keys.length}</span>${mtSvg('chev', 'mt-svg mt-g-ch')}</button>${typeof ajBtn === 'function' ? ajBtn('g-' + gr.k, 'aj-grp') : ''}<div class="mt-g-bd"${col ? ' hidden' : ''}>${mtComAjuda(body)}</div></section>`;
  }).join('');
}

/* ---------------------------------------------------------------- detalhe dos indicadores novos */
const mtKV = a => `<div class="mt-kv">${a.map(x => `<div><small>${x[0]}</small><b class="num">${x[1]}</b></div>`).join('')}</div>`;
const mtXBtn = r => `<button type="button" class="mt-x" data-act="open" data-id="${esc(r.id)}"><b class="num">${fn(r.glucose, 0)}<small>mg/dL</small></b><span>${fmtDate(r.date).slice(0, 5)}${r.noTime ? '' : ' às ' + esc(r.time)}</span>${mtSvg('arrow', 'mt-svg mt-cta-a')}</button>`;
function mtExt3(B) {
  const s = B.recs.slice().sort((a, b) => a.glucose - b.glucose || a.ts - b.ts), k = Math.min(3, Math.ceil(s.length / 2)), lows = s.slice(0, k), highs = s.slice(Math.max(k, s.length - k)).reverse();
  const blk = (t, a) => a.length ? `<h4 class="mt-h4">${t}</h4><div class="mt-ex5">${a.map(mtXBtn).join('')}</div>` : '';
  return blk('Menores medições do período', lows) + blk('Maiores medições do período', highs);
}
function mtEpList(list) {
  if (!list.length) return '';
  return `<h4 class="mt-h4">Episódios mais recentes</h4><div class="mt-ex5">${list.map(e => `<button type="button" class="mt-x" data-act="open" data-id="${esc(e.id)}"><b class="num">${fn(e.min, 0)}<small>mg/dL</small></b><span>${fmtDate(e.date).slice(0, 5)}${e.members[0].noTime ? '' : ' às ' + esc(e.members[0].time)}${e.members.length > 1 ? ` · ${e.members.length} medições seguidas` : ''}</span>${mtSvg('arrow', 'mt-svg mt-cta-a')}</button>`).join('')}</div><p class="mt-p sm">O valor mostrado é a menor medição do episódio.</p>`;
}
function mtBucketTable(rows, prev, hdr) {
  const body = rows.map((r, i) => { const p = prev ? prev[i] : null; return `<tr><td>${esc(r.t)}</td><td class="num">${r.n}</td><td class="num">${r.ok ? fn(r.mean, 0) : '—'}</td><td class="num">${r.n ? fn(r.min, 0) + '–' + fn(r.max, 0) : '—'}</td><td class="num">${p && p.ok ? fn(p.mean, 0) + `<small> (${p.n})</small>` : '—'}</td></tr>`; }).join('');
  return `<div class="mt-scroll"><table class="mt-tb2 mt-tb3"><thead><tr><th>${hdr}</th><th>Medições</th><th>Média</th><th>Mín–máx</th><th>Comparação</th></tr></thead><tbody>${body}</tbody></table></div><p class="mt-p sm">A média só aparece com ${MT_MINB} ou mais medições. Em “Comparação”: média do outro período, com a quantidade de medições entre parênteses. Valores em mg/dL.</p>`;
}
function mtHigh(rows) {
  const q = rows.filter(r => r.ok && r.n >= 5); if (q.length < 2) return '';
  const hi = q.reduce((a, b) => b.mean > a.mean ? b : a), lo = q.reduce((a, b) => b.mean < a.mean ? b : a); if (hi === lo) return '';
  return `<p class="mt-p">Maior média: <b>${esc(hi.t)}</b> (${fn(hi.mean, 0)} mg/dL, ${mtPlural(hi.n, 'medição', 'medições')}). Menor média: <b>${esc(lo.t)}</b> (${fn(lo.mean, 0)} mg/dL, ${mtPlural(lo.n, 'medição', 'medições')}). É a descrição das suas medições, não uma conclusão sobre a causa.</p>`;
}
function mtCmpTable(B) {
  const C = mtCmpModel(B), fv = (r, v) => v == null ? '—' : fn(v, r.dec) + (r.u === '%' ? '%' : '');
  const warn = C.warn.map(w => `<p class="mt-warn" role="status">${mtSvg('info')}<span>${esc(w)}</span></p>`).join('');
  if (!C.ok) return `<p class="mt-cmp none">Período de comparação (${mtDM(B.prev[0], B.prev[1])}): sem medições para comparar.</p>${warn}`;
  const body = C.rows.map(r => `<tr><td>${r.t}</td><td class="num">${fv(r, r.a)}</td><td class="num">${fv(r, r.b)}</td><td class="num">${r.d == null ? '—' : fsign(r.d, r.dec) + (r.u === '%' ? ' p.p.' : '')}</td></tr>`).join('');
  return `<div class="mt-scroll"><table class="mt-tb2 mt-tb3"><thead><tr><th></th><th>Atual</th><th>Comparação</th><th>Diferença</th></tr></thead><tbody>${body}</tbody></table></div><p class="mt-p sm"><b>Atual:</b> ${mtDM(B.cur[0], B.cur[1])} (${mtPlural(B.m.n, 'medição', 'medições')}, ${B.days} dias). <b>Comparação:</b> ${mtDM(B.prev[0], B.prev[1])} (${mtPlural(B.pm.n, 'medição', 'medições')}, ${B.prevDays} dias). Diferença = atual − comparação; “p.p.” = pontos percentuais. São apenas diferenças numéricas: não indicam, por si só, melhora ou piora.</p>${warn}`;
}
function mtX(k, B, T) {
  const m = B.m, g = B.g, n = m.n, cv = B.cov, plu = mtPlural, X = { hero: '', sub: '', means: '', formula: null, evo: null, cmp: true, ctitle: '', comp: '', limits: [] };
  if (k === 'media') {
    const sum = B.recs.reduce((s, r) => s + r.glucose, 0);
    X.hero = `<span class="mt-big xl"><b class="mt-num">${fm(m.mean)}</b><small>mg/dL</small></span>`; X.sub = `média de ${plu(n, 'medição', 'medições')} em ${plu(m.days, 'dia', 'dias')}`;
    X.means = 'A média soma todas as medições do período e divide pela quantidade. Resume o nível geral, mas esconde os altos e baixos: duas pessoas com a mesma média podem oscilar de formas bem diferentes (veja a variabilidade).';
    X.formula = ['Média = soma das glicemias ÷ quantidade de medições', `${fn(sum, 0)} ÷ ${n} = <b>${fm(m.mean)} mg/dL</b>`];
    X.evo = { key: 'media', unit: 'mg/dL', refs: [{ v: g.low, l: String(g.low) }, { v: g.high, l: String(g.high) }] };
    X.ctitle = 'Média e outros resumos'; X.comp = mtKV([['Média', fm(m.mean)], ['Mediana', fm(m.median)], ['Menor', fn(m.min, 0)], ['Maior', fn(m.max, 0)], ['Desvio padrão', m.sd == null ? '—' : fm(m.sd)], ['Medições', n]]) + '<p class="mt-p sm">Quando a média e a mediana ficam bem diferentes, poucas medições extremas estão puxando a média.</p>';
    X.limits = ['Medições pontuais: os horários em que você mediu pesam na média. Quem mede mais em um horário do dia dá mais peso a ele.', 'Uma medição muito alta ou muito baixa move a média. A mediana é menos sensível a isso.', 'A média não mostra quantas vezes a glicemia saiu da faixa: veja o TIR, o TBR e o TAR.'];
  } else if (k === 'mediana') {
    const mid = n % 2 ? `a ${(n + 1) / 2}ª medição` : `a média da ${n / 2}ª e da ${n / 2 + 1}ª medições`;
    X.hero = `<span class="mt-big xl"><b class="mt-num">${fm(m.median)}</b><small>mg/dL</small></span>`; X.sub = `valor central de ${plu(n, 'medição', 'medições')} em ${plu(m.days, 'dia', 'dias')}`;
    X.means = 'A mediana é o valor do meio: metade das medições ficou abaixo dele e metade acima. Mostra o que é “típico” sem ser puxada por poucos valores muito altos ou muito baixos.';
    X.formula = ['Mediana = valor do meio das medições em ordem crescente', `Com ${n} ${n === 1 ? 'medição' : 'medições'}, é ${mid}: <b>${fm(m.median)} mg/dL</b>`];
    X.evo = { key: 'mediana', unit: 'mg/dL', refs: [{ v: g.low, l: String(g.low) }, { v: g.high, l: String(g.high) }] };
    X.ctitle = 'Mediana e média'; X.comp = mtKV([['Mediana', fm(m.median)], ['Média', fm(m.mean)], ['Diferença', fsign(m.mean - m.median)]]) + '<p class="mt-p sm">A diferença é média − mediana. Quanto maior em módulo, mais valores extremos estão afastando a média do valor típico.</p>';
    X.limits = ['Com poucas medições, a mediana pode mudar bastante de uma medição para outra.', 'A mediana não mostra a dispersão: veja o desvio padrão e a variabilidade.'];
  } else if (k === 'faixa') {
    X.hero = `<span class="mt-big xl"><b class="mt-num">${fn(m.min, 0)} – ${fn(m.max, 0)}</b><small>mg/dL</small></span>${mtSpan(m, g)}`; X.sub = `menor e maior medição · amplitude de ${fn(m.max - m.min, 0)} mg/dL`;
    X.means = 'Mostra a menor e a maior glicemia registradas no período e a distância entre as duas (amplitude). É o retrato dos extremos, não do dia a dia.';
    X.formula = ['Amplitude = maior glicemia − menor glicemia', `${fn(m.max, 0)} − ${fn(m.min, 0)} = <b>${fn(m.max - m.min, 0)} mg/dL</b>`];
    X.evo = { key: 'faixa', range: true }; X.ctitle = 'Medições nos extremos'; X.comp = mtExt3(B);
    X.limits = ['Só duas medições definem este resultado: um valor extremo pode ser erro de leitura ou uma situação isolada. Confira no Histórico.', 'Períodos com mais medições tendem a ter amplitude maior, só por haver mais chances de registrar extremos.'];
  } else if (k === 'hipo') {
    const H = mtHypoModel(B), tod = mtTodHTML(B, true, LIM.low);
    X.hero = `<span class="mt-big xl"><b class="mt-num">${H.ep}</b><small>${H.ep === 1 ? 'episódio' : 'episódios'}</small></span>`; X.sub = `${plu(H.lowN, 'medição abaixo', 'medições abaixo')} de ${LIM.low} mg/dL${H.vlowN ? `, ${H.vlowN} abaixo de ${LIM.vlow}` : ''} · em ${plu(H.days, 'dia', 'dias')}`;
    X.means = `Conta quantas vezes a glicemia registrada ficou <b>abaixo de ${LIM.low} mg/dL</b>. Medições baixas seguidas, com até 60 minutos entre uma e outra, contam como um único <b>episódio</b>: é o mesmo critério usado na Análise e nos alertas do app.`;
    X.formula = [`Episódio = medição abaixo de ${LIM.low} mg/dL, ou sequência delas com até 60 min entre uma e outra`, `${plu(H.lowN, 'medição abaixo', 'medições abaixo')} de ${LIM.low} → <b>${plu(H.ep, 'episódio', 'episódios')}</b>${H.per10 != null ? ` · ${fn(H.per10, 1)} a cada 10 dias do período` : ''}`];
    X.evo = { key: 'hipo', unit: '', cnt: 'episódios' };
    X.ctitle = 'Quando acontecem'; X.comp = `${tod}${H.nightly ? `<p class="mt-p sm">${plu(H.nightly, 'medição abaixo', 'medições abaixo')} de ${LIM.low} mg/dL entre 0h e 6h.</p>` : ''}${mtEpList(H.list)}`;
    X.limits = ['Só aparecem as baixas que foram medidas e registradas. Uma baixa sem medição não entra.', 'Para agrupar medições em episódios o app precisa do horário: medições sem horário contam como medição abaixo do limite, mas não formam episódio.' + (H.noTimeLow ? ` Neste período: ${plu(H.noTimeLow, 'medição baixa sem horário', 'medições baixas sem horário')}.` : ''), g.low !== LIM.low ? `O TBR usa o limite do seu perfil (${g.low} mg/dL). A frequência de hipoglicemias usa ${LIM.low} mg/dL, regra fixa do app. Por isso os números podem diferir.` : 'A contagem de episódios usa a mesma regra da Análise e dos alertas.'];
  } else if (k === 'hiper') {
    const H = mtHyperModel(B);
    X.hero = `<span class="mt-big xl"><b class="mt-num">${H.n}</b><small>${H.n === 1 ? 'medição' : 'medições'}</small></span>`; X.sub = `acima de ${g.high} mg/dL, de ${plu(n, 'medição', 'medições')} · em ${plu(H.days, 'dia', 'dias')}${H.max != null ? ` · maior: ${fn(H.max, 0)} mg/dL` : ''}`;
    X.means = `Conta quantas medições ficaram <b>acima de ${g.high} mg/dL</b> (o limite superior da sua faixa-alvo) e em quantos dias isso apareceu. É a mesma contagem que dá o TAR, só que em número de medições.`;
    X.formula = [`Hiperglicemias registradas = medições acima de ${g.high} mg/dL`, `<b>${H.n}</b> de ${n} medições${H.v2 ? ` · ${H.v2} acima de ${MT_H2} mg/dL` : ''}`];
    X.evo = { key: 'hiper', unit: '', cnt: 'medições acima' };
    X.ctitle = 'Quando acontecem'; X.comp = mtTodHTML(B, false) + mtExtremes(B, false);
    X.limits = ['Só aparecem os valores altos que foram medidos e registrados.', `Aqui o limite é único para todas as medições (${g.high} mg/dL). Na tela Análise, medições em jejum usam um limite próprio, por isso os números podem diferir.`, 'A contagem depende de quantas medições foram feitas: mais medições tendem a mostrar mais valores altos.'];
  } else if (k === 'hor' || k === 'ref' || k === 'sem') {
    const rows = k === 'hor' ? T.blocks : k === 'sem' ? T.week : T.slots, P = mtTemporal(B.prevRecs, g), prev = k === 'hor' ? P.blocks : k === 'sem' ? P.week : P.slots;
    X.hero = k === 'ref' ? mtDots(rows, g) || '<p class="mt-nd">Nenhum momento tem medições suficientes.</p>' : mtMiniBars(rows, g);
    if (k === 'hor') { X.sub = `média por faixa de horário · ${plu(n - T.noTime, 'medição', 'medições')} com horário`; X.means = 'Mostra a média das medições em cada faixa de 4 horas do dia, pelo horário em que foram feitas. É independente do contexto que você marcou (jejum, pós-refeição…) e usa a mesma divisão de horários da tela Análise.'; }
    if (k === 'ref') { X.sub = `média, menor e maior por momento · ${plu(n - T.noCtx, 'registro', 'registros')} com contexto`; X.means = 'Mostra a média, a menor e a maior medição em cada momento que você informou ao registrar (jejum, antes e depois das refeições, antes de dormir, madrugada). Usa os mesmos momentos da tela Análise.'; }
    if (k === 'sem') { X.sub = `média por dia da semana · ${plu(n, 'medição', 'medições')}`; X.means = 'Mostra a média das medições em cada dia da semana dentro do período, de segunda a domingo.'; }
    X.formula = ['Média do grupo = soma das glicemias do grupo ÷ quantidade de medições do grupo', `Cada grupo precisa de ${MT_MINB} ou mais medições para mostrar a média.`];
    X.ctitle = 'Detalhe de cada grupo'; X.comp = mtBucketTable(rows, prev, k === 'hor' ? 'Faixa' : k === 'sem' ? 'Dia' : 'Momento') + mtHigh(rows); X.cmp = false;
    X.limits = k === 'hor' ? ['As faixas refletem quando você costuma medir, não o dia inteiro: faixas com poucas medições não dizem como é o resto do horário.', T.noTime ? `${plu(T.noTime, 'medição sem horário não entra', 'medições sem horário não entram')} neste quadro.` : 'Todas as medições deste período têm horário.']
      : k === 'ref' ? ['O momento é o que você informou ao registrar. Registros sem um desses momentos não entram.', T.noCtx ? `${plu(T.noCtx, 'registro fica de fora', 'registros ficam de fora')} por não ter jejum, refeição, deitar ou madrugada.` : 'Todos os registros deste período têm um desses momentos.']
        : [B.days < 28 ? `Neste período, cada dia da semana aparece só ${B.days < 14 ? 'uma ou duas' : 'duas ou três'} vezes. Um período de 30 dias ou mais dá um retrato mais estável.` : 'Cada dia da semana aparece várias vezes no período, mas a quantidade de medições em cada um pode variar bastante.', 'Diferenças entre dias da semana podem refletir quando você mediu, não só o comportamento da glicemia.'];
  } else if (k === 'evo') {
    const sr = mtSeries(S.records, B.period, B.now, g, 'media', B.opt);
    X.hero = mtBars(sr, { unit: 'mg/dL', refs: [{ v: g.low, l: String(g.low) }, { v: g.high, l: String(g.high) }], name: 'Evolução da média' }); X.sub = `média de cada trecho de ${mtPlural(mtSize(B.days), 'dia', 'dias')} do período`;
    X.means = 'Mostra como a média das medições muda ao longo do período e coloca os principais números lado a lado com outro período: por padrão, o período anterior de mesma duração.';
    X.formula = ['Média do trecho = soma das glicemias do trecho ÷ medições do trecho', 'Diferença = valor do período atual − valor do período de comparação'];
    X.ctitle = 'Atual × comparação'; X.comp = mtCmpTable(B) + `<p class="mt-p sm"><button type="button" class="mt-lnk" data-act="mt-cmp">Escolher outro período de comparação</button></p>`; X.cmp = false;
    X.limits = ['Cada barra é a média de poucas medições em alguns trechos: barras esmaecidas têm menos de 3 medições.', 'Comparar períodos com quantidades ou horários de medição diferentes pode mostrar diferenças que não são reais: leia os avisos acima.', 'Nenhuma medição foi estimada para preencher trechos sem dados.'];
  } else if (k === 'reg') {
    X.hero = `<span class="mt-big xl"><b class="mt-num">${n}</b><small>${n === 1 ? 'medição' : 'medições'}</small></span>${mtDayStrip(cv)}`; X.sub = `${cv.withRec} de ${cv.len} dias do período têm medição (${fn(cv.pct, 0)}%)`;
    X.means = 'Mostra quanto dado existe por trás dos números: quantas medições e em quantos dias do período. Não diz se o controle está bom: diz o quanto os outros indicadores se apoiam em registros.';
    X.formula = ['Dias com registro = dias do período com ao menos uma medição ÷ dias do período × 100', `${cv.withRec} ÷ ${cv.len} × 100 = <b>${fm(cv.pct)}%</b>`];
    X.evo = { key: 'reg', unit: '', cnt: 'medições' };
    X.ctitle = 'Rotina de registros'; X.comp = mtKV([['Dias com registro', cv.withRec], ['Dias sem registro', cv.without], ['Média por dia com registro', fm(cv.perDay)], ['Maior sequência sem registro', cv.maxGap + (cv.maxGap === 1 ? ' dia' : ' dias')], ['Máximo em um dia', cv.perDayMax], ['Sem horário informado', cv.noTime]]);
    X.limits = ['Dia sem medição aparece apenas como “sem medição”: não é tratado como zero nem preenchido. Ele só não entra nos cálculos.', 'Só contam dias até hoje. Se você começou a usar o app no meio do período, os dias anteriores aparecem como sem registro.', 'Registros de exemplo não entram nestas contagens.'];
  }
  return X;
}
function mtXEvo(k, e, B) {
  const sr = mtSeries(S.records, B.period, B.now, B.g, e.key, B.opt), size = mtSize(B.days);
  const chart = e.range ? mtRangeBars(sr, B.g) : mtBars(sr, { unit: e.unit, refs: e.refs, name: MT_IND[k].name }), what = e.range ? 'Cada barra vai da menor à maior medição do trecho; o traço marca a média; a faixa sombreada é a faixa-alvo.' : e.cnt ? `Cada barra mostra ${e.cnt} no trecho.` : 'Cada barra é o valor do trecho.';
  return `${chart}<p class="mt-p sm">${what} Cada trecho reúne ${mtPlural(size, 'dia', 'dias')}, começando na data indicada. Barra esmaecida: menos de 3 medições. Sem barra: nenhuma medição (nada é estimado).</p>`;
}
function mtDetailX(k, B) {
  const m = B.m, gr = mtGrpOf(k), temporal = k === 'hor' || k === 'ref' || k === 'sem', i = MT_ALL.indexOf(k), pv = MT_ALL[(i + MT_ALL.length - 1) % MT_ALL.length], nx = MT_ALL[(i + 1) % MT_ALL.length];
  const T = temporal ? mtTemporal(B.recs, B.g) : null, noData = !m.n;
  if ((temporal || k === 'hipo') && !mtAN()) return `<div class="mt-root mt-det"><section class="mt-empty"><b>Indicador indisponível</b><span>Este indicador depende da tela Análise, que não foi carregada.</span></section></div>`;
  const X = noData ? null : mtX(k, B, T);
  S.ajMt = X && { t: MT_IND[k].name, s: [['O que significa', X.means], ...(X.formula ? [['Como é calculado', `<div class="mt-fm"><code>${X.formula[0]}</code><span class="mt-fm-r">${X.formula[1]}</span></div>`]] : []), ['Limitações dos dados', X.limits]] };
  const hero = `<section class="mt-dh mt-xh" data-g="${gr.k}"><div class="mt-dh-t"><span class="mt-ico lg">${mtSvg(k)}</span><span class="mt-dh-n"><b>${MT_IND[k].name}</b><small>${MT_IND[k].sig} · ${gr.t}</small></span>${noData || typeof ajBtn !== 'function' ? '' : ajBtn('mt')}</div>
    ${noData ? '<p class="mt-nd">Sem medições neste período. Nada é estimado: registre medições ou escolha um período maior.</p>' : `<div class="mt-dh-b col">${X.hero}</div><p class="mt-dh-s">${X.sub}</p>`}
    <div class="mt-dh-m"><span><small>Período analisado</small><b>${mtDM(B.cur[0], B.cur[1])}</b><i>${B.days} dias</i></span><span><small>Registros considerados</small><b>${m.n}</b><i>em ${mtPlural(m.days, 'dia', 'dias')}</i></span></div></section>`;
  const cmpBtn = `<p class="mt-p sm"><button type="button" class="mt-lnk" data-act="mt-cmp">Escolher outro período de comparação</button></p>`;
  const sections = noData ? '' : [
    X.evo ? mtBlk('Evolução no período', mtXEvo(k, X.evo, B)) : '',
    X.comp ? mtBlk(X.ctitle, X.comp) : '',
    X.cmp ? mtBlk('Comparação com outro período', mtCompare(k, B) + cmpBtn) : '',
    m.small ? mtNote(m) : '',
    mtBlk('Dados considerados', `<ul class="mt-ul"><li><b>${mtPlural(m.n, 'medição real', 'medições reais')}</b> em ${mtPlural(m.days, 'dia', 'dias')} do período (${mtDM(B.cur[0], B.cur[1])}).</li><li>Faixa-alvo aplicada: ${mtRange(B.g)}.</li>${B.ex ? `<li>${mtPlural(B.ex, 'registro de exemplo ficou', 'registros de exemplo ficaram')} de fora.</li>` : ''}<li>Nenhuma medição foi estimada nem preenchida.</li></ul>`)
  ].join('');
  return `<div class="mt-root mt-det">${hero}${mtSeg()}${noData ? `<section class="mt-empty"><b>Sem medições neste período</b><span>Escolha um período maior para ver este indicador.</span></section>` : sections}
    <nav class="mt-pn" aria-label="Outros indicadores"><button type="button" data-act="mt-open" data-k="${pv}"><small>Anterior</small><b>${MT_IND[pv].sig}</b></button><button type="button" data-act="go" data-r="metricas" class="ctr">Todos</button><button type="button" data-act="mt-open" data-k="${nx}"><small>Próximo</small><b>${MT_IND[nx].sig}</b></button></nav></div>`;
}

/* ---------------------------------------------------------------- período personalizado e período de comparação (folhas) */
function mtSavePrefs() {
  try { localStorage.setItem('tb-mt-period', String(S.mt.period)); } catch (e) { }
  try { MT_CUSTOM ? localStorage.setItem('tb-mt-custom', JSON.stringify(MT_CUSTOM)) : localStorage.removeItem('tb-mt-custom'); } catch (e) { }
  try { MT_CMP ? localStorage.setItem('tb-mt-cmp', JSON.stringify(MT_CMP)) : localStorage.removeItem('tb-mt-cmp'); } catch (e) { }
}
function mtLoadPrefs() {
  let p = null, c = null, b = null;
  try { p = localStorage.getItem('tb-mt-period'); c = JSON.parse(localStorage.getItem('tb-mt-custom') || 'null'); b = JSON.parse(localStorage.getItem('tb-mt-cmp') || 'null'); } catch (e) { }
  MT_CUSTOM = mtCleanRange(c); MT_CMP = mtCleanRange(b);
  if (p === 'custom' && MT_CUSTOM) S.mt.period = 'custom'; else if (MT_PERIODS.includes(+p)) S.mt.period = +p;
}
const mtTodayIso = () => isoDate(new Date());
function mtCustomSheet() {
  const c = MT_CUSTOM || {}, today = mtTodayIso();
  openSheet(`<h2>Período personalizado</h2><p class="hint" style="margin:0 0 12px">Escolha a data inicial e a final (até ${MT_MAXDAYS} dias). Todos os indicadores passam a usar este período.</p>
    <div class="form-grid"><div class="field"><label class="fl" for="mt-cf">De</label><input class="in" type="date" id="mt-cf" max="${today}" value="${esc(c.from || '')}"></div><div class="field"><label class="fl" for="mt-ct">Até</label><input class="in" type="date" id="mt-ct" max="${today}" value="${esc(c.to || '')}"></div></div>
    <p class="err" id="mt-err" role="alert"></p>
    <div class="row" style="margin-top:12px"><button class="btn pri grow" data-act="mt-custom-save">Aplicar</button><button class="btn" data-act="close">Cancelar</button></div>`);
}
function mtCustomSave() {
  const f = document.getElementById('mt-cf').value, t = document.getElementById('mt-ct').value, err = document.getElementById('mt-err');
  if (!f || !t) { err.textContent = 'Preencha as duas datas.'; return; }
  if (f > t) { err.textContent = 'A data inicial deve ser anterior ou igual à final.'; return; }
  if (t > mtTodayIso()) { err.textContent = 'A data final não pode estar no futuro.'; return; }
  const r = mtCleanRange({ from: f, to: t }); if (!r) { err.textContent = `O período pode ter no máximo ${MT_MAXDAYS} dias.`; return; }
  MT_CUSTOM = r; S.mt.period = 'custom';
  if (MT_CMP && mtOverlap([mtDay(MT_CMP.from), endOfDay(mtDay(MT_CMP.to))], [mtDay(r.from), endOfDay(mtDay(r.to))])) MT_CMP = null;   /* a comparação escolhida passaria a se sobrepor */
  mtSavePrefs(); closeSheet(); render();
}
function mtCmpSheet() {
  const c = MT_CMP || {}, today = mtTodayIso(), cur = mtRanges(S.mt.period, Date.now(), { custom: MT_CUSTOM }).cur;
  openSheet(`<h2>Período de comparação</h2><p class="hint" style="margin:0 0 12px">O período atual (${mtDM(cur[0], cur[1])}) é comparado com outro. Por padrão, o período imediatamente anterior, com a mesma duração.</p>
    <div class="mt-opts" role="radiogroup" aria-label="Período de comparação"><label class="mt-opt"><input type="radio" name="mt-cm" value="prev" ${MT_CMP ? '' : 'checked'}><span><b>Período anterior</b><small>Mesma duração, logo antes do período atual.</small></span></label>
    <label class="mt-opt"><input type="radio" name="mt-cm" value="custom" ${MT_CMP ? 'checked' : ''}><span><b>Escolher outro período</b><small>Não pode se sobrepor ao período atual. Se a duração for diferente, a tela avisa.</small></span></label></div>
    <div class="form-grid" style="margin-top:10px"><div class="field"><label class="fl" for="mt-bf">De</label><input class="in" type="date" id="mt-bf" max="${today}" value="${esc(c.from || '')}"></div><div class="field"><label class="fl" for="mt-bt">Até</label><input class="in" type="date" id="mt-bt" max="${today}" value="${esc(c.to || '')}"></div></div>
    <p class="err" id="mt-err" role="alert"></p>
    <div class="row" style="margin-top:12px"><button class="btn pri grow" data-act="mt-cmp-save">Aplicar</button><button class="btn" data-act="close">Cancelar</button></div>`);
}
function mtCmpSave() {
  const pre = document.querySelector('input[name="mt-cm"]:checked'), err = document.getElementById('mt-err');
  if (!pre || pre.value === 'prev') { MT_CMP = null; mtSavePrefs(); closeSheet(); render(); return; }
  const f = document.getElementById('mt-bf').value, t = document.getElementById('mt-bt').value;
  if (!f || !t) { err.textContent = 'Preencha as duas datas.'; return; }
  if (f > t) { err.textContent = 'A data inicial deve ser anterior ou igual à final.'; return; }
  if (t > mtTodayIso()) { err.textContent = 'A data final não pode estar no futuro.'; return; }
  const r = mtCleanRange({ from: f, to: t }); if (!r) { err.textContent = `O período pode ter no máximo ${MT_MAXDAYS} dias.`; return; }
  const cur = mtRanges(S.mt.period, Date.now(), { custom: MT_CUSTOM }).cur;
  if (mtOverlap([mtDay(r.from), endOfDay(mtDay(r.to))], cur)) { err.textContent = `Este período se sobrepõe ao período atual (${mtDM(cur[0], cur[1])}). Escolha datas fora dele.`; return; }
  MT_CMP = r; mtSavePrefs(); closeSheet(); render();
}

/* ---------------------------------------------------------------- metas (folha) */
function mtCfgSheet() {
  const c = MT_CFG, g = mtGoals(c);
  openSheet(`<h2>Metas e referências</h2><p class="hint" style="margin:0 0 12px">Escolha o perfil de metas. Elas definem a faixa-alvo e as metas de cada indicador. Combine com a sua equipe de saúde.</p>
    <div class="mt-opts" role="radiogroup" aria-label="Perfil de metas">${Object.entries(MT_PRESETS).map(([k, p]) => `<label class="mt-opt"><input type="radio" name="mt-pre" value="${k}" ${c.preset === k ? 'checked' : ''}><span><b>${p.name}</b><small>${p.who}. Faixa ${p.low}–${p.high} mg/dL · TIR ${p.tir === 70 ? '> 70' : '> ' + p.tir}% · TBR &lt; ${p.tbr}% · CV ≤ ${p.cv}%.</small></span></label>`).join('')}</div>
    <h3 class="mt-sh" style="margin:14px 0 8px">Faixa personalizada (opcional)</h3>
    <div class="row" style="gap:10px"><label class="grow"><span class="hint">De (mg/dL)</span><input class="in" id="mt-low" inputmode="numeric" placeholder="${MT_PRESETS[c.preset].low}" value="${c.low != null ? c.low : ''}"></label><label class="grow"><span class="hint">Até (mg/dL)</span><input class="in" id="mt-high" inputmode="numeric" placeholder="${MT_PRESETS[c.preset].high}" value="${c.high != null ? c.high : ''}"></label></div>
    <p class="hint" style="margin:6px 0 0">Aceita de 60 a 100 e de 120 a 240, com pelo menos 30 de diferença. Em branco = faixa do perfil (${mtRange(g.custom ? Object.assign({}, g, { low: MT_PRESETS[c.preset].low, high: MT_PRESETS[c.preset].high }) : g)}).</p>
    <label style="display:block;margin-top:12px"><span class="hint">Limite em jejum (mg/dL)</span><input class="in" id="mt-fast" inputmode="numeric" placeholder="130" value="${c.fast != null ? c.fast : ''}"></label>
    <p class="hint" style="margin:6px 0 0">De 90 a 180, sem passar do limite superior. Em branco = 130. O limite superior e o de jejum valem em todo o app; o inferior vale na Central de métricas. O protocolo de hipoglicemia continua em 70.</p>
    <p class="err" id="mt-err" role="alert"></p>
    <div class="row" style="margin-top:12px"><button class="btn pri grow" data-act="mt-cfg-save">Salvar</button><button class="btn" data-act="close">Cancelar</button></div>`);
}
async function mtCfgSave() {
  const pre = document.querySelector('input[name="mt-pre"]:checked'), lo = document.getElementById('mt-low').value.trim(), hi = document.getElementById('mt-high').value.trim(), err = document.getElementById('mt-err'), p = pre ? pre.value : 'padrao';
  let next = { preset: p, low: null, high: null };
  if (lo || hi) {
    const a = Number(lo), b = Number(hi);
    if (!lo || !hi || !Number.isInteger(a) || !Number.isInteger(b)) { err.textContent = 'Preencha os dois valores com números inteiros, ou deixe os dois em branco.'; return; }
    if (a < 60 || a > 100 || b < 120 || b > 240 || b - a < 30) { err.textContent = 'Use de 60 a 100 no limite inferior, de 120 a 240 no superior, com pelo menos 30 de diferença.'; return; }
    next = { preset: p, low: a, high: b };
  }
  const fj = document.getElementById('mt-fast').value.trim();
  if (fj) {
    const v = Number(fj);
    if (!Number.isInteger(v) || v < 90 || v > 180 || v > mtGoals(next).high) { err.textContent = 'O limite em jejum vai de 90 a 180 e não pode passar do limite superior.'; return; }
    next.fast = v;
  }
  MT_CFG = mtCleanCfg(next); mtApplyLim(); await mtSaveCfg(); closeSheet(); render(); toast('Metas salvas.');
}

/* ---------------------------------------------------------------- registro e eventos */
S.mt = { period: 30, sel: 'tir', exp: {} };
function mtReset() { S.mt.exp = {}; }
mtLoadPrefs();
(function () {
  VIEWS.metricas = viewMetricas; VIEWS.metrica = viewMetrica; TITLES.metricas = 'Central de métricas';
  Object.defineProperty(TITLES, 'metrica', { enumerable: true, configurable: true, get() { return MT_IND[S.mt && S.mt.sel] ? MT_IND[S.mt.sel].name + ' (' + MT_IND[S.mt.sel].sig + ')' : 'Indicador'; } });
})();
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act^="mt-"]'); if (!el) return;
  const a = el.dataset.act;
  if (a === 'mt-period') {
    const raw = el.dataset.p, p = raw === 'custom' ? 'custom' : +raw;
    if (p === 'custom') { if (!mtAllowed()) return; if (!MT_CUSTOM || S.mt.period === 'custom') { mtCustomSheet(); return; } }
    else if (!MT_PERIODS.includes(p)) return;
    S.mt.period = p; mtSavePrefs(); render();
  }
  else if (a === 'mt-grp') { const body = el.parentElement && el.parentElement.querySelector('.mt-g-bd'); if (!body) return; const open = body.hidden; body.hidden = !open; el.setAttribute('aria-expanded', String(open)); S.mt.exp = S.mt.exp || {}; S.mt.exp[el.dataset.g] = open; }
  else if (a === 'mt-cmp') { if (mtAllowed()) mtCmpSheet(); }
  else if (a === 'mt-custom-save') mtCustomSave();
  else if (a === 'mt-cmp-save') mtCmpSave();
  else if (a === 'mt-open') { if (!mtAllowed()) { go('metricas'); return; } if (MT_ALL.includes(el.dataset.k)) { S.mt.sel = el.dataset.k; go('metrica'); } }
  else if (a === 'mt-cfg') mtCfgSheet();
  else if (a === 'mt-cfg-save') mtCfgSave();
});
if (typeof module !== 'undefined' && module.exports) module.exports = { MT_KEYS, MT_ALL, MT_GROUPS, MT_PERIODS, mtRanges, mtCleanRange, mtSize, mtCover, mtTemporal, mtHypoModel, mtHyperModel, mtCmpModel, mtCompare, mtBucket, MT_PRESETS, MT_L2, MT_H2, mtCleanCfg, mtGoals, mtReal, mtCalc, mtLevel, mtVal, mtBuild, mtSeries, mtTod, mtHist, mtAmbientClassify };
if (typeof ajCentral === 'function') ajCentral();
