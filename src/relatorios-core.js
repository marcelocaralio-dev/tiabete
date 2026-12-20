/* ================= Relatórios personalizados · núcleo (sem DOM, testável em Node) =================
   Não há segunda estrutura analítica: o documento é montado a partir dos MESMOS cálculos do app (injetados em "D"):
   Central de Métricas (mtCalc/mtGoals), Análise (anBlocks/anSlots), Comparação (cpModel), Recorrência (rcModel),
   Refeições (rfModel) e logic.js. O mesmo modelo de documento alimenta a pré-visualização e o PDF, então gráfico e número nunca divergem.
   Regras de integridade:
   · só lê dados: nada é gravado nem alterado; cada período usa apenas os registros das suas próprias datas;
   · seção sem dados não existe; nada é estimado; percentuais são proporções de MEDIÇÕES (não tempo na faixa);
   · textos descrevem os números: sem diagnóstico, sem causa, sem recomendação de dose ou de mudança de tratamento;
   · dados pessoais (nome, observações, registros individuais) só entram quando a pessoa marca. */
const RP_MAXDAYS = 731, RP_MAXSAVED = 20;
const RP_IND = { media: 'Média glicêmica', mediana: 'Mediana', faixa: 'Menor e maior valor', dp: 'Desvio-padrão', cv: 'Coeficiente de variação', tir: 'Medições na faixa', tbr: 'Medições abaixo da faixa', tar: 'Medições acima da faixa', hipo: 'Episódios de hipoglicemia', reg: 'Medições e dias com registro' };
const RP_SECS = [['resumo', 'Resumo automático'], ['indicadores', 'Indicadores principais'], ['graficos', 'Gráficos'], ['horarios', 'Análise por horários'], ['refeicoes', 'Glicemia nas refeições'], ['alimentacao', 'Alimentação'], ['eventos', 'Eventos registrados'], ['comparacao', 'Comparação entre períodos'], ['terapeutico', 'Informações terapêuticas'], ['exames', 'Exames']];
const RP_CHARTS = { serie: 'Medições ao longo do período', diatipico: 'Dia típico (mediana por horário)', faixas: 'Distribuição por faixa', horarios: 'Média por faixa de horário', comparativo: 'Médias diárias: período atual e comparado' };
const RP_ALL_IND = Object.keys(RP_IND), RP_ALL_SEC = RP_SECS.map(s => s[0]), RP_ALL_CH = Object.keys(RP_CHARTS);
const RP_TPL = [
  { k: 'geral', t: 'Relatório glicêmico geral', d: 'Resumo, indicadores, gráficos e ocorrências do período', secs: ['resumo', 'indicadores', 'graficos', 'eventos'], ind: ['media', 'mediana', 'faixa', 'tir', 'tbr', 'tar', 'reg'], charts: ['serie', 'faixas'] },
  { k: 'metricas', t: 'Relatório de métricas', d: 'Indicadores da Central de Métricas com distribuição por faixa', secs: ['indicadores', 'graficos'], ind: RP_ALL_IND, charts: ['faixas', 'diatipico'] },
  { k: 'horarios', t: 'Relatório por horários', d: 'Como as medições se distribuem ao longo do dia', secs: ['horarios', 'graficos'], ind: [], charts: ['horarios', 'diatipico'] },
  { k: 'refeicoes', t: 'Relatório por refeições', d: 'Glicemia antes e depois de cada refeição', secs: ['refeicoes'], ind: [], charts: [] },
  { k: 'eventos', t: 'Relatório de eventos recorrentes', d: 'Hipoglicemias, hiperglicemias, marcações e padrões que se repetem', secs: ['eventos'], ind: [], charts: [] },
  { k: 'comparativo', t: 'Relatório comparativo', d: 'Período atual lado a lado com outro período', secs: ['comparacao', 'graficos'], ind: [], charts: ['comparativo'] },
  { k: 'alimentacao', t: 'Relatório de alimentação', d: 'Carboidratos e alimentos registrados nas refeições', secs: ['alimentacao'], ind: [], charts: [] },
  { k: 'terapeutico', t: 'Relatório terapêutico', d: 'Esquemas, tratamento cadastrado e insulina registrada', secs: ['terapeutico'], ind: [], charts: [] },
  { k: 'exames', t: 'Relatório de exames', d: 'Exames laboratoriais e HbA1c de laboratório', secs: ['exames'], ind: [], charts: [] },
  { k: 'completo', t: 'Relatório completo', d: 'Tudo o que houver registrado, com os registros individuais', secs: RP_ALL_SEC, ind: RP_ALL_IND, charts: RP_ALL_CH, rec: true }
];
const RP_EVO = { novo: 'Novo no período', aumento: 'Em aumento', queda: 'Em diminuição', sumiu: 'Deixou de aparecer', estavel: 'Estável', curto: 'Sem amostra para comparar' };
const RP_FREQ = { freq: 'Frequente', mod: 'Moderada', oca: 'Ocasional' };
const RP_PRESETS = [['d7', '7 dias'], ['d14', '14 dias'], ['d30', '30 dias'], ['d90', '90 dias'], ['d180', '6 meses'], ['wprev', 'Semana anterior'], ['mcur', 'Este mês'], ['mprev', 'Mês anterior']];

/* ---------- datas (sempre AAAA-MM-DD) ---------- */
const rpIso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const rpDt = s => new Date(s + 'T12:00:00');
const rpAdd = (s, n) => { const d = rpDt(s); d.setDate(d.getDate() + n); return rpIso(d); };
function rpDateOk(s) { if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false; const d = rpDt(s); return !isNaN(d) && rpIso(d) === s; }
const rpLen = (a, b) => Math.round((rpDt(b) - rpDt(a)) / 864e5) + 1;
/* Atalhos de período a partir de "hoje". Mês e semana anteriores são sempre inteiros. */
function rpPreset(k, today) {
  const t = rpDt(today), y = t.getFullYear(), m = t.getMonth();
  if (k === 'mcur') return { from: rpIso(new Date(y, m, 1, 12)), to: today };
  if (k === 'mprev') return { from: rpIso(new Date(y, m - 1, 1, 12)), to: rpIso(new Date(y, m, 0, 12)) };
  if (k === 'wprev') { const mon = rpAdd(today, -((t.getDay() + 6) % 7)); return { from: rpAdd(mon, -7), to: rpAdd(mon, -1) }; }
  const n = ({ d7: 7, d14: 14, d30: 30, d90: 90, d180: 180 })[k] || 30; return { from: rpAdd(today, 1 - n), to: today };
}

/* ---------- configuração ---------- */
const rpTpl = k => RP_TPL.find(t => t.k === k) || RP_TPL[0];
function rpDefaults(tpl, today) {
  const T = rpTpl(tpl), p = rpPreset('d30', today);
  return { v: 1, tpl: T.k, from: p.from, to: p.to, ind: T.ind.slice(), secs: T.secs.slice(), charts: T.charts.slice(), detail: 'resumo', rec: !!T.rec, obs: false, name: false, cmp: 'prev', cmpFrom: '', cmpTo: '', exMode: T.k === 'exames' ? 'ambos' : 'laudo', exKeys: [] };
}
const rpKeep = (a, all) => [...new Set(Array.isArray(a) ? a : [])].filter(k => all.includes(k));
/* Valida e normaliza. Devolve { cfg, err }: err é um texto para a pessoa (ou null). */
function rpClean(c, today) {
  c = c && typeof c === 'object' ? c : {};
  const T = rpTpl(c.tpl), def = rpDefaults(T.k, today), o = {
    v: 1, tpl: T.k, from: c.from, to: c.to, ind: Array.isArray(c.ind) ? rpKeep(c.ind, RP_ALL_IND) : T.ind.slice(), secs: Array.isArray(c.secs) ? rpKeep(c.secs, RP_ALL_SEC) : T.secs.slice(), charts: Array.isArray(c.charts) ? rpKeep(c.charts, RP_ALL_CH) : T.charts.slice(),
    detail: c.detail === 'detalhado' ? 'detalhado' : 'resumo', rec: !!c.rec, obs: !!c.obs, name: !!c.name, cmp: c.cmp === 'custom' ? 'custom' : 'prev', cmpFrom: c.cmpFrom || '', cmpTo: c.cmpTo || '',
    exMode: ['laudo', 'hist', 'ambos'].includes(c.exMode) ? c.exMode : 'laudo', exKeys: Array.isArray(c.exKeys) ? [...new Set(c.exKeys.filter(k => typeof k === 'string' && k && k.length <= 120))].slice(0, 60) : []
  };
  if (!rpDateOk(o.from)) o.from = def.from; if (!rpDateOk(o.to)) o.to = def.to;
  let err = null;
  if (o.from > o.to) err = 'A data inicial é posterior à data final.';
  else if (o.to > today) err = 'A data final não pode ser futura.';
  else if (rpLen(o.from, o.to) > RP_MAXDAYS) err = 'O período pode ter no máximo ' + RP_MAXDAYS + ' dias.';
  if (o.cmp === 'custom') {
    if (!rpDateOk(o.cmpFrom) || !rpDateOk(o.cmpTo)) err = err || 'Informe as datas do período comparado.';
    else if (o.cmpFrom > o.cmpTo) err = err || 'No período comparado, a data inicial é posterior à final.';
    else if (o.cmpTo > today) err = err || 'O período comparado não pode ser futuro.';
    else if (rpLen(o.cmpFrom, o.cmpTo) > RP_MAXDAYS) err = err || 'O período comparado pode ter no máximo ' + RP_MAXDAYS + ' dias.';
    else if (!err && o.from <= o.cmpTo && o.cmpFrom <= o.to) err = 'Os períodos se sobrepõem: o mesmo registro não pode estar nos dois.';
  }
  return { cfg: o, err };
}
/* Período anterior de mesma duração (padrão) ou o escolhido. Nunca se sobrepõem ao atual no padrão. */
function rpCmpRange(c) { if (c.cmp === 'custom' && rpDateOk(c.cmpFrom) && rpDateOk(c.cmpTo)) return [c.cmpFrom, c.cmpTo]; const n = rpLen(c.from, c.to); return [rpAdd(c.from, -n), rpAdd(c.from, -1)]; }

/* ---------- modelos salvos e recorrência ---------- */
/* Guarda tudo, menos as datas fixas: "per" diz como achar o período de novo (atalho ou datas fixas). */
function rpSaveItem(name, cfg, per, every, id) {
  const { from, to, ...rest } = cfg;
  return { id: id || 'rp' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: String(name || '').trim().slice(0, 40) || 'Meu relatório', cfg: rest, per: per || 'fixo', from: per && per !== 'fixo' ? '' : from, to: per && per !== 'fixo' ? '' : to, every: every === 'month' || every === 'week' ? every : '', last: '' };
}
function rpFromSaved(it, today) {
  const per = it.every === 'month' ? 'mprev' : it.every === 'week' ? 'wprev' : it.per, p = per && per !== 'fixo' ? rpPreset(per, today) : { from: it.from, to: it.to };
  return rpClean({ ...it.cfg, from: p.from, to: p.to }, today);
}
/* Relatório recorrente "pronto": o app não gera nada sozinho; avisa quando o mês/semana anterior fechou e ainda não foi gerado. */
function rpDueKey(it, today) { if (it.every === 'month') return rpPreset('mprev', today).from.slice(0, 7); if (it.every === 'week') return rpPreset('wprev', today).from; return ''; }
const rpDue = (it, today) => !!it.every && rpDueKey(it, today) !== (it.last || '');
function rpCleanSaved(list) {
  return (Array.isArray(list) ? list : []).filter(x => x && typeof x.id === 'string' && x.cfg && typeof x.cfg === 'object').slice(0, RP_MAXSAVED).map(x => ({ id: x.id, name: String(x.name || 'Meu relatório').slice(0, 40), cfg: x.cfg, per: x.per || 'fixo', from: rpDateOk(x.from) ? x.from : '', to: rpDateOk(x.to) ? x.to : '', every: x.every === 'month' || x.every === 'week' ? x.every : '', last: typeof x.last === 'string' ? x.last : '' }));
}

/* ---------- disponibilidade (contagens baratas, só para a tela de configuração) ---------- */
function rpAvail(c, src, D) {
  const a = D.mkTs(c.from, '00:00'), b = D.endOfDay(D.mkTs(c.to, '00:00')), recs = D.inRange(D.anBase(src.records || []), a, b), [cf, ct] = rpCmpRange(c);
  const ex = recs.length > 0 && recs.every(isRpEx), inD = (d, f, t) => d && d >= f && d <= t, ok = x => ex || !isRpEx(x);
  const cmpN = D.anBase(src.records || []).filter(r => r.date >= cf && r.date <= ct).length;
  const meals = recs.filter(r => r.meal && (r.context === 'antes' || r.context === 'depois')).length;
  const food = ((src.bl && src.bl.meals) || []).filter(m => inD(m.date, c.from, c.to)).length + recs.filter(r => r.carbs > 0).length;
  const sch = (src.schemes || []).filter(s => ok(s) && s.start <= c.to && (!s.end || s.end >= c.from)).length, ins = recs.filter(r => r.insMeal > 0 || r.insCorr > 0 || r.insBasal > 0).length + (src.inslog || []).filter(x => x.ts >= a && x.ts <= b).length;
  const plan = src.plan || {}, pl = (plan.insulin || []).length + (plan.meds || []).length;
  const exm = (src.exams || []).filter(e => inD(e.date, c.from, c.to)).length + (src.hba || []).filter(x => ok(x) && x.source !== 'estimativa' && inD(x.date, c.from, c.to)).length;
  const n = recs.length, byKey = { resumo: n, indicadores: n, graficos: n, horarios: n, refeicoes: meals, alimentacao: food, eventos: n, comparacao: n && cmpN ? Math.min(n, cmpN) : 0, terapeutico: sch + pl + ins, exames: exm };
  return { n, ex, cmpN, notes: recs.filter(r => r.notes).length + (src.events || []).filter(e => inD(e.date, c.from, c.to)).length, by: byKey };
}
const isRpEx = o => !!o && (o.source === 'exemplo' || o.example === true);

/* ---------- montagem do documento ---------- */
const rpNum = (x, d = 1) => x == null || !isFinite(x) ? '—' : x.toLocaleString('pt-BR', { maximumFractionDigits: d, minimumFractionDigits: 0 });
const rpPct = (a, b, d = 0) => b > 0 ? rpNum(a / b * 100, d) + '%' : '—';
function rpBands(D) { const L = D.LIM; return [['vlow', 'Muito baixa', '< ' + L.vlow], ['low', 'Baixa', L.vlow + '–' + (L.low - 1)], ['ok', 'Dentro da faixa', L.low + '–' + L.high + ' (jejum ' + L.low + '–' + D.FAST.high + ')'], ['high', 'Elevada', (L.high + 1) + '–' + L.vhigh], ['vhigh', 'Muito elevada', '> ' + L.vhigh]]; }
const rpFlag = f => f === 'normal' ? 'Dentro' : f === 'alto' ? 'Acima' : f === 'baixo' ? 'Abaixo' : 'Sem faixa';

function rpBuild(cfg0, src, D) {
  const today = src.today || D.isoDate(new Date(src.now || Date.now())), cl = rpClean(cfg0, today), c = cl.cfg, T = rpTpl(c.tpl), has = k => c.secs.includes(k), det = c.detail === 'detalhado';
  const a = D.mkTs(c.from, '00:00'), b = D.endOfDay(D.mkTs(c.to, '00:00')), days = rpLen(c.from, c.to), all = D.anBase(src.records || []), recs = D.inRange(all, a, b);
  const ex = recs.length > 0 && recs.every(isRpEx), keepEx = x => ex || !isRpEx(x), g = D.mtGoals(src.mtCfg), m = D.mtCalc(recs, g), n = recs.length;
  const fd = D.fmtDate, per = (x, y) => fd(x) + ' a ' + fd(y), secs = [], limits = [], put = (id, title, blocks) => { blocks = blocks.filter(Boolean); if (blocks.length) secs.push({ id, title, blocks }); };
  const kv = (rows, head) => ({ t: 'kv', rows, head: head || ['Item', 'Informação'] }), tbl = (head, rows, align, cap) => rows.length ? { t: 'table', head, rows, align: align || [], cap: cap || '' } : null, txt = t => ({ t: 'text', text: t }), note = t => ({ t: 'note', text: t }), sub = t => ({ t: 'sub', text: t });
  const lim = D.LIM, outHi = r => r.glucose > D.highOf(r), noTime = recs.filter(r => r.noTime || !r.time).length, nDays = m.days;
  const cap = (arr, k) => det ? arr : arr.slice(0, k);

  /* 1-2. identificação e período */
  const idRows = [['Relatório', T.t], ['Período analisado', per(c.from, c.to) + ' (' + days + ' dia' + (days === 1 ? '' : 's') + ')'], ['Gerado em', fd(today)], ['Dados no período', n ? n + ' medições em ' + nDays + ' dia' + (nDays === 1 ? '' : 's') + ' (' + rpPct(nDays, days) + ' dos dias)' : 'nenhuma medição registrada']];
  if (c.name && src.who) idRows.splice(1, 0, ['Identificação', src.who]);
  if (has('comparacao') || c.charts.includes('comparativo')) { const [cf, ct] = rpCmpRange(c); idRows.splice(2, 0, ['Período comparado', per(cf, ct) + ' (' + rpLen(cf, ct) + ' dias)']); }
  put('ident', 'Identificação e período analisado', [kv(idRows), ex ? note('ATENÇÃO: este relatório usa DADOS DE EXEMPLO do aplicativo, não registros reais.') : null]);

  /* comparação (cpModel) é calculada uma vez e usada na seção, no resumo e no gráfico */
  const [cf, ct] = rpCmpRange(c); let CP = null;
  if ((has('comparacao') || c.charts.includes('comparativo') || has('resumo')) && !cl.err && n) { try { CP = D.cpModel(all, [c.from, c.to], [cf, ct], { hba: (src.hba || []).filter(x => keepEx(x) && x.source !== 'estimativa'), rc: { marks: src.marks || {} } }); } catch (e) { CP = null; } }
  const cpOk = !!(CP && CP.qa.n && CP.qb.n);

  /* blocos por horário (Análise) e episódios */
  const blocks = n ? D.anBlocks(recs, null) : [], eps = n ? D.hypoEpisodes(recs) : [];
  let rcm = null; const rc = () => rcm || (rcm = D.rcModel(recs, { marks: src.marks || {}, crit: { minOcc: 3, minDays: 3 } }));

  /* 3. resumo automático (descreve; não interpreta) */
  if (has('resumo') && n) {
    const P = [], cv = m.cv != null ? ', coeficiente de variação ' + rpNum(m.cv) + '%' : '';
    P.push(`Entre ${fd(c.from)} e ${fd(c.to)} (${days} dias) foram registradas ${n} medições de glicemia, em ${nDays} dia${nDays === 1 ? '' : 's'} (${rpPct(nDays, days)} dos dias do período).`);
    P.push(`A média das medições foi ${rpNum(m.mean)} mg/dL (mediana ${rpNum(m.median)}); o menor valor foi ${rpNum(m.min, 0)} e o maior ${rpNum(m.max, 0)} mg/dL. Desvio-padrão ${m.sd != null ? rpNum(m.sd) + ' mg/dL' : 'indisponível'}${cv}.`);
    P.push(`${rpNum(m.tir)}% das medições ficaram entre ${g.low} e ${g.high} mg/dL, ${rpNum(m.tbr)}% abaixo e ${rpNum(m.tar)}% acima. São proporções de medições pontuais, não tempo na faixa.`);
    const lowN = recs.filter(r => r.glucose < lim.low).length;
    P.push(lowN ? `Há ${lowN} medição${lowN === 1 ? '' : 'ões'} abaixo de ${lim.low} mg/dL, agrupada${lowN === 1 ? '' : 's'} em ${eps.length} episódio${eps.length === 1 ? '' : 's'}.` : `Nenhuma medição abaixo de ${lim.low} mg/dL foi registrada no período.`);
    const worst = blocks.filter(x => x.enough && x.lowN + x.highN > 0).map(x => ({ x, p: (x.lowN + x.highN) / x.n })).sort((p, q) => q.p - p.p || q.x.n - p.x.n).slice(0, 2);
    if (worst.length) P.push('Faixas de horário com maior proporção de medições fora da faixa: ' + worst.map(w => `${w.x.label} (${w.x.lowN + w.x.highN} de ${w.x.n}, ${rpNum(w.p * 100, 0)}%)`).join('; ') + '.');
    const pats = rc().list.slice(0, 2); if (pats.length) P.push('Eventos recorrentes identificados: ' + pats.map(p => `${p.name.toLowerCase()} (${p.count} de ${p.total} ${p.unit}, ${rpNum(p.rate, 0)}%)`).join('; ') + '.');
    if (cpOk) { const row = k => CP.rows.find(r => r.k === k), mr = row('mean'), lo = row('pLow'), hi = row('pHigh'), same = Math.abs(mr.d) < 3; P.push(`Em relação ao período comparado (${per(cf, ct)}), a média foi ${same ? 'semelhante' : mr.d > 0 ? 'maior' : 'menor'} (${rpNum(mr.a)} contra ${rpNum(mr.b)} mg/dL). Proporção de medições abaixo da faixa: ${rpNum(lo.a, 0)}% contra ${rpNum(lo.b, 0)}%; acima: ${rpNum(hi.a, 0)}% contra ${rpNum(hi.b, 0)}%.${CP.comparable ? '' : ' As amostras dos períodos não são equivalentes: leia as diferenças com ressalva.'}`); }
    P.push(n < 10 || nDays < 3 ? 'Há poucos registros neste período: os números abaixo descrevem apenas o que foi anotado e podem não representar a rotina.' : 'Os números descrevem somente o que foi registrado; dias e horários sem medição não entram nas médias.');
    put('resumo', 'Resumo geral', P.map(txt));
  }

  /* 4. indicadores principais (Central de Métricas: mtCalc) */
  if (has('indicadores') && n && c.ind.length) {
    const r = { media: ['Média', rpNum(m.mean) + ' mg/dL'], mediana: ['Mediana', rpNum(m.median) + ' mg/dL'], faixa: ['Menor / maior valor', rpNum(m.min, 0) + ' / ' + rpNum(m.max, 0) + ' mg/dL'], dp: ['Desvio-padrão', m.sd != null ? rpNum(m.sd) + ' mg/dL' : '—'], cv: ['Coeficiente de variação', m.cv != null ? rpNum(m.cv) + '%' : '—'],
      tir: [`Medições entre ${g.low} e ${g.high} mg/dL`, rpNum(m.tir) + '% (' + m.cnt.ok + ' de ' + n + ')'], tbr: [`Medições abaixo de ${g.low} mg/dL`, rpNum(m.tbr) + '% (' + m.below + ' de ' + n + ')'], tar: [`Medições acima de ${g.high} mg/dL`, rpNum(m.tar) + '% (' + m.above + ' de ' + n + ')'],
      hipo: [`Episódios de hipoglicemia (< ${lim.low} mg/dL)`, String(eps.length)], reg: ['Medições / dias com registro', n + ' / ' + nDays] };
    put('indicadores', 'Indicadores principais', [kv(RP_ALL_IND.filter(k => c.ind.includes(k)).map(k => r[k]), ['Indicador', 'Valor']), note(`Percentuais são proporções de medições pontuais, não tempo na faixa. Faixa usada nos indicadores: ${g.low} a ${g.high} mg/dL.${m.small ? ' Base pequena (menos de 10 medições ou de 3 dias): leia com cautela.' : ''}`)]);
  }

  /* 5. gráficos: os dados vão no bloco; preview e PDF desenham a partir dele */
  if (has('graficos') && n) {
    const blk = [], vals = recs.map(r => r.glucose);
    if (c.charts.includes('serie')) blk.push({ t: 'chart', k: 'serie', title: RP_CHARTS.serie, cap: 'Cada ponto é uma medição; a linha liga as médias diárias. Linhas de referência: ' + lim.low + ' e ' + lim.high + ' mg/dL.', pts: recs.map(r => [r.ts, r.glucose]), daily: D.dailyMeans(recs).map(x => [x.ts, x.mean]), a, b, low: lim.low, high: lim.high, ymin: Math.floor((Math.min(50, ...vals) - 10) / 10) * 10, ymax: Math.ceil((Math.max(200, ...vals) + 10) / 10) * 10 });
    if (c.charts.includes('diatipico')) { const td = D.typicalDay(recs); if (td.ok >= 6) blk.push({ t: 'chart', k: 'diatipico', title: RP_CHARTS.diatipico, cap: 'Linha: mediana por horário (janela de 3 h). Faixas: 25–75% e 10–90% das medições. Descreve o período, sem orientar tratamento.', hours: td.hours.map(x => x.p50 != null ? x : { h: x.h }), low: lim.low, high: lim.high, ymax: Math.max(250, Math.ceil(Math.max(...td.hours.filter(x => x.p90 != null).map(x => x.p90)) / 50) * 50) }); else limits.push('Dia típico não exibido: poucas medições com horário.'); }
    if (c.charts.includes('faixas')) { const bc = D.bandCounts(recs); blk.push({ t: 'chart', k: 'faixas', title: RP_CHARTS.faixas, cap: 'Contagem de medições pontuais por faixa (mg/dL); não representa tempo no alvo.', rows: rpBands(D).map(([k, name, label]) => ({ k, name, label, n: bc[k], pct: n ? bc[k] / n * 100 : 0 })), total: n }); }
    if (c.charts.includes('horarios') && blocks.length) blk.push({ t: 'chart', k: 'horarios', title: RP_CHARTS.horarios, cap: 'Média das medições em cada faixa de 4 h (exige ' + D.MIN_BUCKET + ' ou mais medições; medições sem horário ficam de fora).', rows: blocks.map(x => ({ label: x.label, n: x.n, mean: x.enough ? x.mean : null })), low: lim.low, high: lim.high });
    if (c.charts.includes('comparativo') && cpOk) blk.push({ t: 'chart', k: 'comparativo', title: RP_CHARTS.comparativo, cap: 'Média de cada dia, alinhada pelo dia do período. Atual: ' + per(c.from, c.to) + '. Comparado: ' + per(cf, ct) + '.', A: CP.dA, B: CP.dB, la: 'Atual', lb: 'Comparado', len: Math.max(days, rpLen(cf, ct)) });
    put('graficos', 'Gráficos e visualizações', blk);
  }

  /* 6. análise por horários (Análise: anBlocks / anSlots) */
  if (has('horarios') && n) {
    const row = x => [x.label || x.t, String(x.n), x.enough ? rpNum(x.mean) : '—', x.enough ? rpNum(x.min, 0) + ' – ' + rpNum(x.max, 0) : '—', x.enough ? rpPct(x.lowN, x.n) : '—', x.enough ? rpPct(x.highN, x.n) : '—'], head = ['Faixa', 'Medições', 'Média (mg/dL)', 'Menor – maior', `< ${lim.low}`, 'Acima'];
    const slots = D.anSlots(recs, null).filter(x => x.n > 0), best = blocks.filter(x => x.enough && x.lowN + x.highN > 0).sort((p, q) => (q.lowN + q.highN) / q.n - (p.lowN + p.highN) / p.n)[0];
    put('horarios', 'Análise por horários', [sub('Por faixa de horário'), tbl(head, blocks.filter(x => x.n).map(row), ['l', 'r', 'r', 'r', 'r', 'r']), sub('Por contexto da medição'), tbl(head, slots.map(row), ['l', 'r', 'r', 'r', 'r', 'r']),
      best ? txt(`Maior proporção de medições fora da faixa: ${best.label} (${best.lowN + best.highN} de ${best.n}, ${rpPct(best.lowN + best.highN, best.n)}).`) : null, note(`Médias só aparecem com ${D.MIN_BUCKET} ou mais medições. Abaixo: menos de ${lim.low} mg/dL; acima: mais de ${lim.high} mg/dL (jejum: mais de ${D.FAST.high}). ${noTime ? noTime + ' medições sem horário ficam de fora da análise por faixa de horário.' : ''}`)]);
  }

  /* 7-8. refeições e alimentação (Refeições: rfModel) — só refeições feitas dentro do período */
  let RF = null;
  if ((has('refeicoes') || has('alimentacao')) && (n || (src.bl && (src.bl.meals || []).length))) {
    const bl = Object.assign({}, src.bl || {}, { meals: ((src.bl && src.bl.meals) || []).filter(x => x.date >= c.from && x.date <= c.to) });
    try { RF = D.rfModel(recs, bl, {}, { calc: D.blCalc }); } catch (e) { RF = null; }
  }
  if (has('refeicoes') && RF && RF.list.length) {
    const rows = RF.byMeal.filter(x => x.st.n > 0).map(x => [x.t, String(x.st.n), String(x.st.nPair), x.st.hasMean ? rpNum(x.st.preMean, 0) : '—', x.st.hasMean ? rpNum(x.st.pairPostMean, 0) : '—', x.st.hasMean ? rpNum(x.st.deltaMean, 0) : '—']);
    const q = RF.quality;
    put('refeicoes', 'Análise por refeições', [tbl(['Refeição', 'Ocorrências', 'Com antes e depois', 'Antes (mg/dL)', 'Depois (mg/dL)', 'Variação média'], rows, ['l', 'r', 'r', 'r', 'r', 'r']),
      note('Médias só aparecem com amostra mínima de pares antes e depois (mesma refeição e dia). “Antes” e “depois” seguem a classificação feita na medição. Descreve o que foi registrado, sem relacionar a causa.'),
      q.semPos.length || q.semPre.length ? note(`${q.semPre.length} refeição(ões) sem medição antes e ${q.semPos.length} sem medição depois; elas não entram nas médias de variação.`) : null]);
  }
  if (has('alimentacao') && RF && RF.list.length) {
    const withC = RF.byMeal.filter(x => x.st.carbN > 0), ff = RF.foodsFreq;
    put('alimentacao', 'Alimentação', [
      withC.length ? tbl(['Refeição', 'Com carboidratos informados', 'Média (g)', 'Com insulina informada'], withC.map(x => [x.t, String(x.st.carbN), rpNum(x.st.carbMean, 0), String(x.st.insN)]), ['l', 'r', 'r', 'r']) : null,
      ff.list.length ? sub('Alimentos mais registrados') : null, ff.list.length ? tbl(['Alimento', 'Refeições', '% das refeições com alimentos'], cap(ff.list, 10).map(x => [x.name, String(x.n), rpNum(x.pct, 0) + '%']), ['l', 'r', 'r']) : null,
      note('Carboidratos e alimentos são os que a pessoa registrou; refeições sem registro não entram. Não há recomendação alimentar neste documento.')]);
  }

  /* 8. eventos registrados */
  if (has('eventos') && n) {
    const hy = recs.filter(outHi), hyS = hy.slice().sort((p, q) => q.ts - p.ts), epS = eps.slice().sort((p, q) => q.ts - p.ts), ctxL = D.CONTEXTS || {}, blk = [];
    blk.push(kv([[`Medições abaixo de ${lim.low} mg/dL`, recs.filter(r => r.glucose < lim.low).length + ' (' + eps.length + ' episódio' + (eps.length === 1 ? '' : 's') + ')'], ['Medições acima da faixa', String(hy.length) + (hy.length ? ' (maior: ' + rpNum(Math.max(...hy.map(r => r.glucose)), 0) + ' mg/dL)' : '')]]));
    if (epS.length) { blk.push(sub('Episódios de hipoglicemia')); blk.push(tbl(['Data', 'Hora', 'Menor valor (mg/dL)', 'Medições no episódio'], cap(epS, 10).map(e => [fd(e.date), e.members[0].time || '—', rpNum(e.min, 0), String(e.members.length)]), ['l', 'l', 'r', 'r'])); if (!det && epS.length > 10) blk.push(note('Mostrados os 10 episódios mais recentes de ' + epS.length + '. Use “Detalhado” para ver todos.')); }
    if (hyS.length) { blk.push(sub('Medições acima da faixa')); blk.push(tbl(['Data', 'Hora', 'mg/dL', 'Contexto', 'Refeição'], cap(hyS, 10).map(r => [fd(r.date), r.noTime ? '—' : r.time, rpNum(r.glucose, 0), ctxL[r.context] || '—', (D.MEALS || {})[r.meal] || '—']), ['l', 'l', 'r', 'l', 'l'])); if (!det && hyS.length > 10) blk.push(note('Mostradas as 10 mais recentes de ' + hyS.length + '. Use “Detalhado” para ver todas.')); }
    const mk = {}; recs.forEach(r => (r.marks || []).forEach(k => { (mk[k] = mk[k] || { n: 0, d: new Set() }).n++; mk[k].d.add(r.date); }));
    const mkRows = Object.keys(mk).filter(k => (src.marks || {})[k]).map(k => [src.marks[k], String(mk[k].n), String(mk[k].d.size)]).sort((p, q) => +q[1] - +p[1]);
    if (mkRows.length) { blk.push(sub('Marcações feitas nas medições')); blk.push(tbl(['Marcação', 'Medições', 'Dias'], mkRows, ['l', 'r', 'r'])); }
    const pats = rc().list; if (pats.length) { blk.push(sub('Padrões recorrentes')); blk.push(tbl(['Padrão', 'Ocorrências', 'Frequência', 'Dias', 'Evolução'], cap(pats, 15).map(p => [p.name, p.count + ' de ' + p.total, rpNum(p.rate, 0) + '% (' + (RP_FREQ[p.freq] || '') + ')', String(p.days), RP_EVO[p.k] || '—']), ['l', 'r', 'r', 'r', 'l'])); blk.push(note('Um padrão aparece com 3 ou mais ocorrências em 3 ou mais dias. Descreve repetição nos registros; não indica causa.')); }
    else blk.push(note('Nenhum evento atingiu o critério de recorrência (3 ocorrências em 3 dias) neste período.'));
    const evs = c.obs ? (src.events || []).filter(e => e.date >= c.from && e.date <= c.to).sort((p, q) => p.date.localeCompare(q.date)) : [];
    if (evs.length) { blk.push(sub('Eventos e observações datados')); blk.push(tbl(['Data', 'Texto'], cap(evs, 20).map(e => [fd(e.date), e.text || '']), ['l', 'l'])); }
    put('eventos', 'Eventos registrados', blk);
  }

  /* 9. comparação (cpModel) */
  if (has('comparacao') && n) {
    if (!cpOk) put('comparacao', 'Comparação entre períodos', [txt(`O período comparado (${per(cf, ct)}) não tem medições para comparar com ${per(c.from, c.to)}. Escolha outro período para comparar.`)]);
    else {
      const rr = CP.rows.map(r => [r.t + (r.u ? ' (' + r.u + ')' : ''), rpNum(r.a, r.dec), rpNum(r.b, r.dec), r.d == null ? '—' : (r.d > 0 ? '+' : '') + rpNum(r.d, r.dec) + (r.pp ? ' pp' : ''), r.pct == null ? '—' : (r.pct > 0 ? '+' : '') + rpNum(r.pct, 0) + '%', r.cls]);
      const grp = CP.groups.filter(x => x.t === 'Horários')[0], gr = grp ? grp.items.filter(i => i.a.n || i.b.n).map(i => [i.l, i.a.n + ' / ' + i.b.n, i.a.n >= 3 ? rpNum(i.a.mean, 0) : '—', i.b.n >= 3 ? rpNum(i.b.mean, 0) : '—', i.ok ? (i.d > 0 ? '+' : '') + rpNum(i.d, 0) : '—']) : [];
      put('comparacao', 'Comparação entre períodos', [kv([['Período atual', per(c.from, c.to) + ' · ' + CP.qa.n + ' medições em ' + CP.qa.days + ' dias'], ['Período comparado', per(cf, ct) + ' · ' + CP.qb.n + ' medições em ' + CP.qb.days + ' dias']]),
        tbl(['Indicador', 'Atual', 'Comparado', 'Diferença', 'Variação', 'Leitura'], rr, ['l', 'r', 'r', 'r', 'r', 'l']),
        gr.length ? sub('Média por faixa de horário') : null, gr.length ? tbl(['Faixa', 'Medições (atual / comparado)', 'Média atual', 'Média comparada', 'Diferença'], gr, ['l', 'r', 'r', 'r', 'r']) : null,
        det && CP.events.length ? sub('Eventos recorrentes nos dois períodos') : null, det && CP.events.length ? tbl(['Padrão', 'Atual', 'Comparado'], CP.events.map(e => [e.name, e.a, e.b]), ['l', 'l', 'l']) : null,
        CP.limits.length ? note('Ressalvas: ' + CP.limits.join(' ')) : note('Os períodos têm quantidade e distribuição de medições semelhantes.'), note('Cada período usa só os registros das suas datas. Percentuais são proporções de medições. Diferenças não indicam causa.')]);
    }
  }

  /* 10. informações terapêuticas */
  if (has('terapeutico')) {
    const blk = [], sch = (src.schemes || []).filter(s => keepEx(s) && s.start <= c.to && (!s.end || s.end >= c.from)).sort((p, q) => p.start.localeCompare(q.start));
    if (sch.length) {
      const rows = sch.map(s => { const rs = recs.filter(r => D.schemeOf(r, src.schemes) === s.id), st = D.stats(rs); return [s.name, fd(s.start), s.end ? fd(s.end) : 'em uso', String(st.n), st.n ? rpNum(st.mean, 0) : '—', rpPct(st.hypo, st.n), rpPct(st.hyper, st.n)]; });
      blk.push(sub('Esquemas de tratamento cadastrados no período')); blk.push(tbl(['Esquema', 'Início', 'Fim', 'Medições no período', 'Média (mg/dL)', `< ${lim.low}`, 'Acima'], rows, ['l', 'l', 'l', 'r', 'r', 'r', 'r']));
      if (det) blk.push(tbl(['Esquema', 'Basal', 'Rápida', 'Doses por refeição', 'Horários', 'Outros medicamentos'], sch.map(s => [s.name, [s.basalInsulin, s.basalDose].filter(Boolean).join(' · ') || '—', s.rapidInsulin || '—', s.mealDoses || '—', s.times || '—', s.extraMeds || '—']), ['l', 'l', 'l', 'l', 'l', 'l']));
      if (c.obs && sch.some(s => s.notes)) blk.push(tbl(['Esquema', 'Observações'], sch.filter(s => s.notes).map(s => [s.name, s.notes]), ['l', 'l']));
      blk.push(note('A média por esquema considera só as medições do período do relatório. Comparação descritiva: diferenças podem refletir outros fatores.'));
    }
    const ik = [['insMeal', 'Insulina da refeição'], ['insCorr', 'Correção'], ['insBasal', 'Basal']].map(([f, l]) => { const v = recs.map(r => r[f]).filter(x => x > 0); return v.length ? [l, String(v.length), rpNum(v.reduce((p, q) => p + q, 0) / v.length, 1), rpNum(v.reduce((p, q) => p + q, 0), 1)] : null; }).filter(Boolean);
    if (ik.length) { blk.push(sub('Insulina informada nas medições (unidades)')); blk.push(tbl(['Tipo', 'Registros', 'Média por registro', 'Total no período'], ik, ['l', 'r', 'r', 'r'])); }
    const lg = (src.inslog || []).filter(x => x.ts >= a && x.ts <= b), lk = { basal: 'Basal', rapida: 'Rápida', extra: 'Extra' }, lr = Object.keys(lk).map(k => { const l = lg.filter(x => x.kind === k), u = l.map(x => x.units).filter(x => typeof x === 'number'); return l.length ? [lk[k], String(l.length), u.length ? String(u.length) : '—', u.length ? rpNum(u.reduce((p, q) => p + q, 0) / u.length, 1) : '—'] : null; }).filter(Boolean);
    if (lr.length) { blk.push(sub('Aplicações no histórico de insulinas')); blk.push(tbl(['Tipo', 'Aplicações', 'Com dose informada', 'Dose média (U)'], lr, ['l', 'r', 'r', 'r'])); }
    const pl = src.plan || {}, PR = { basal: 'Basal', rapida: 'Rápida ou ultrarrápida', mista: 'Pré-misturada', outra: 'Outra' }, live = x => x && !x.sug, tm = x => { const t = x.times || [], g = x.guess || [], real = t.filter(h => !g.includes(h)); return real.length ? real.join(', ') : t.length ? 'horário a confirmar' : 'quando necessário'; };
    const pr = (pl.insulin || []).filter(live).map(x => [x.name || 'Sem nome', PR[x.role] || 'Outra', tm(x), x.dose || '—', x.paused ? 'Suspenso' : 'Em uso']).concat((pl.meds || []).filter(live).map(x => [x.name || 'Sem nome', 'Medicamento', tm(x), x.dose || '—', x.paused ? 'Suspenso' : 'Em uso']));
    if (pr.length) { blk.push(sub('Tratamento cadastrado atualmente (em ' + fd(today) + ')')); blk.push(tbl(['Item', 'Tipo', 'Horários', 'Dose cadastrada', 'Situação'], pr, ['l', 'l', 'l', 'l', 'l'])); blk.push(note('Retrato do cadastro na data de geração, não o histórico do período. Informado pela própria pessoa; não é prescrição.')); }
    if (blk.length) { blk.push(note('Este documento não recomenda doses nem mudanças de tratamento.')); put('terapeutico', 'Informações terapêuticas', blk); }
  }

  /* 11. exames (somente os datados dentro do período) */
  if (has('exames')) {
    const mode = c.exMode || 'laudo', sel = c.exKeys || [], gk = D.ehGroupKey, inSel = i => !sel.length || (gk && sel.includes(gk(i))), wantL = mode !== 'hist', wantH = mode !== 'laudo' && !!D.ehSeries;
    const blk = [], exs = (wantL ? (src.exams || []).filter(e => e.date && e.date >= c.from && e.date <= c.to).map(e => sel.length ? { ...e, items: (e.items || []).filter(inSel) } : e).filter(e => (e.items || []).length).sort((p, q) => p.date.localeCompare(q.date)) : []), lab = e => (e.title && e.title !== 'Exame' ? e.title : 'Exame') + (e.lab ? ' · ' + e.lab : '');
    exs.forEach(e => {
      const it = (e.items || []), out = it.filter(i => i.flag === 'alto' || i.flag === 'baixo'), okN = it.filter(i => i.flag === 'normal').length, show = (det ? it : out).slice(0, 60);
      blk.push(sub(fd(e.date) + ' · ' + lab(e))); blk.push(txt(`${it.length} item(ns): ${okN} dentro da referência, ${out.length} fora, ${it.length - okN - out.length} sem faixa.`));
      if (show.length) blk.push(tbl(['Exame', 'Resultado', 'Referência do laudo', 'Situação'], show.map(i => [i.name, (i.value != null ? rpNum(i.value, 2) : i.text || '—') + (i.unit && i.value != null ? ' ' + i.unit : ''), i.refText || (i.refLow != null || i.refHigh != null ? (i.refLow != null ? rpNum(i.refLow, 2) : '') + '–' + (i.refHigh != null ? rpNum(i.refHigh, 2) : '') : '—'), rpFlag(i.flag)]), ['l', 'r', 'l', 'l']));
      if (!det && out.length === 0 && it.length) blk.push(note('Nenhum item fora da referência. Use “Detalhado” para listar todos os itens.'));
    });
    if (wantH) {
      const E = D.ehSeries(src.exams || []), stT = { dentro: 'Dentro da referência informada', abaixo: 'Abaixo da referência informada', acima: 'Acima da referência informada', sem: 'Sem referência informada' };
      E.list.filter(s => !sel.length || sel.includes(s.key)).slice(0, 40).forEach(s => {
        const pts = s.points.filter(p => p.date >= c.from && p.date <= c.to); if (!pts.length) return;
        blk.push(sub('Evolução · ' + s.name));
        blk.push(tbl(['Data', 'Resultado', 'Unidade', 'Referência informada', 'Situação', 'Laboratório'].concat(c.obs ? ['Observações'] : []), pts.slice(-(det ? 60 : 30)).map(p => { const r = D.ehRef(p); return [fd(p.date), p.value != null ? rpNum(p.value, 3) : p.text || '—', p.unit || '—', r.text || '—', stT[r.st], p.lab || '—'].concat(c.obs ? [p.note || ''] : []); }), ['l', 'r', 'l', 'l', 'l', 'l', 'l']));
        const byU = {}; pts.forEach(p => { if (p.value != null) (byU[p.uk] = byU[p.uk] || []).push(p); });
        Object.values(byU).forEach(g => { if (g.length > 1) { const d = D.ehDelta(g[0], g[g.length - 1]); if (d.ok) blk.push(txt(`Variação numérica de ${fd(g[0].date)} a ${fd(g[g.length - 1].date)}${g[0].unit ? ' (' + g[0].unit + ')' : ''}: ${d.delta > 0 ? '+' : d.delta < 0 ? '−' : ''}${rpNum(Math.abs(d.delta), 3)}${d.pct != null ? ' (' + (d.pct > 0 ? '+' : d.pct < 0 ? '−' : '') + rpNum(Math.abs(d.pct), 1) + '%)' : ''}.`)); } });
        if (Object.keys(byU).length > 1) blk.push(note('Este exame tem resultados em unidades diferentes. Não foram convertidos nem comparados entre si.'));
      });
      if (blk.length) blk.push(note('Resultados, unidades, datas e referências reproduzidos como cadastrados, sem conversão. Referências variam entre laboratórios e métodos; “Situação” apenas compara com a referência informada em cada resultado e não é diagnóstico.'));
    }
    const showEx = has('exames'), hb = (src.hba || []).filter(x => keepEx(x) && x.source !== 'estimativa' && x.date >= c.from && x.date <= c.to && (x.source !== 'exame' || !(exs.length || wantH)) && (!sel.length || sel.includes('hemoglobina glicada'))).sort((p, q) => p.date.localeCompare(q.date));
    if (hb.length) { blk.push(sub('Hemoglobina glicada (resultados de laboratório)')); blk.push(tbl(c.obs ? ['Data da coleta', 'HbA1c (%)', 'Laboratório', 'Observações'] : ['Data da coleta', 'HbA1c (%)', 'Laboratório'], hb.map(x => [fd(x.date), rpNum(x.value, 1), x.lab || '—'].concat(c.obs ? [x.notes || ''] : [])), ['l', 'r', 'l', 'l'])); blk.push(note('Somente resultados de exame. Estimativas calculadas a partir de glicemias capilares não fazem parte deste relatório.')); }
    const undated = (src.exams || []).filter(e => !e.date).length, outside = (src.hba || []).filter(x => keepEx(x) && x.source !== 'estimativa' && (x.date < c.from || x.date > c.to)).length;
    if (!exs.length && !hb.length && outside) blk.push(txt(`Não há exames datados neste período. Existem ${outside} resultado(s) de HbA1c fora dele: amplie o período para incluí-los.`));
    if (undated) limits.push(undated + ' exame(s) sem data não entram no relatório, porque não dá para saber a que período pertencem.');
    if (showEx && blk.length) put('exames', 'Exames', blk);
  }

  /* registros individuais e observações pessoais (só se marcados) */
  if (c.rec && n) {
    const insT = r => [r.insMeal > 0 ? 'refeição ' + rpNum(r.insMeal, 1) : '', r.insCorr > 0 ? 'correção ' + rpNum(r.insCorr, 1) : '', r.insBasal > 0 ? 'basal ' + rpNum(r.insBasal, 1) : ''].filter(Boolean).join(' · ') || '—', ctxL = D.CONTEXTS || {}, mealL = D.MEALS || {};
    put('registros', 'Registros individuais · ' + n, [tbl(['Data', 'Hora', 'mg/dL', 'Faixa', 'Contexto / refeição', 'Carb. (g)', 'Insulina (U)'], recs.slice().sort((p, q) => p.ts - q.ts).map(r => [fd(r.date), r.noTime ? '—' : r.time, rpNum(r.glucose, 0), D.bandOf(r.glucose, r.context).txt, [ctxL[r.context], mealL[r.meal]].filter(Boolean).join(' · ') || '—', r.carbs > 0 ? rpNum(r.carbs, 0) : '—', insT(r)]), ['l', 'l', 'r', 'l', 'l', 'r', 'l'])]);
  }
  if (c.obs && n) {
    const rows = recs.filter(r => r.notes).sort((p, q) => p.ts - q.ts).map(r => [fd(r.date) + (r.noTime ? '' : ' ' + r.time), 'Medição de ' + rpNum(r.glucose, 0) + ' mg/dL', String(r.notes)]);
    if (rows.length) put('obs', 'Observações pessoais', [tbl(['Quando', 'Registro', 'Observação'], rows.slice(0, 300), ['l', 'l', 'l']), rows.length > 300 ? note('Mostradas as 300 primeiras de ' + rows.length + ' observações.') : null]);
  }

  /* 12. observações e limitações dos dados (sempre) */
  const L = [];
  if (ex) L.push('O relatório usa dados de exemplo do aplicativo. Eles são fictícios.');
  if (!n) L.push('Não há medições de glicemia registradas neste período.');
  else {
    if (n < 10 || nDays < 3) L.push(`Poucos registros (${n} medições em ${nDays} dia${nDays === 1 ? '' : 's'}): os números descrevem apenas o que foi anotado.`);
    if (noTime) L.push(`${noTime} medição(ões) sem horário não entram nas análises por faixa de horário.`);
    if (recs.some(r => !r.context || r.context === 'outro') && (has('horarios') || has('refeicoes'))) L.push(`${recs.filter(r => !r.context || r.context === 'outro').length} medição(ões) sem contexto específico não entram nas análises por contexto e refeição.`);
    L.push('Glicemia capilar são medições pontuais: dias e horários sem medição não são estimados, e percentuais são proporções de medições, não tempo na faixa.');
    if (has('indicadores') && (g.low !== lim.low || g.high !== lim.high)) L.push(`Os indicadores usam a faixa configurada na Central de Métricas (${g.low} a ${g.high} mg/dL); as demais análises usam ${lim.low} e ${lim.high} mg/dL (jejum: ${D.FAST.high}).`);
    if (cpOk && CP.limits.length) L.push('Comparação: ' + CP.limits.join(' '));
  }
  if (RF && RF.quality && has('refeicoes') && RF.quality.fraca.length) L.push(`${RF.quality.fraca.length} refeição(ões) têm registro incompleto (sem horário ou só classificadas) e pesam menos na análise.`);
  L.push(...limits);
  L.push('Este documento descreve os dados registrados no GLUXO. Não faz diagnóstico, não indica causa e não recomenda doses ou mudanças de tratamento: leve-o à sua equipe de saúde.');
  put('limites', 'Observações e limitações dos dados', L.map(t => ({ t: 'bullet', text: t })));

  const content = secs.filter(s => s.id !== 'ident' && s.id !== 'limites');
  return { v: 1, meta: { tpl: c.tpl, title: T.t, from: c.from, to: c.to, days, today, version: src.version || '', detail: c.detail, ex }, cfg: c, err: cl.err, n, sections: secs, empty: !content.length };
}

/* ---------- nome de arquivo ---------- */
const rpFile = M => `gluxo-${M.meta.tpl}-${M.meta.from}_${M.meta.to}.pdf`;

/* ---------- gráficos em SVG (pré-visualização); mesmos dados do PDF ---------- */
function rpChartSvg(bk) {
  const W = 320, H = 170, L = 34, R = 8, T = 8, B = 20, cw = W - L - R, ch = H - T - B, N = x => x.toLocaleString('pt-BR', { maximumFractionDigits: 0 }), e = '<svg class="rp-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + String(bk.title).replace(/"/g, '') + '">';
  const axis = (lo, hi, ticks) => ticks.map(v => { const y = T + ch - (v - lo) / (hi - lo) * ch; return `<line class="rp-gr" x1="${L}" x2="${W - R}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/><text class="rp-tx" x="${L - 4}" y="${(y + 3).toFixed(1)}" text-anchor="end">${N(v)}</text>`; }).join('');
  const nice = (lo, hi) => { const st = (hi - lo) > 220 ? 100 : 50, o = []; for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) o.push(v); return o; };
  if (bk.k === 'serie') {
    const X = t => L + (t - bk.a) / (bk.b - bk.a || 1) * cw, Y = v => T + ch - (v - bk.ymin) / (bk.ymax - bk.ymin) * ch;
    return e + `<rect class="rp-band" x="${L}" y="${Y(bk.high).toFixed(1)}" width="${cw}" height="${(Y(bk.low) - Y(bk.high)).toFixed(1)}"/>` + axis(bk.ymin, bk.ymax, nice(bk.ymin, bk.ymax)) + (bk.daily.length > 1 ? `<polyline class="rp-ln" points="${bk.daily.map(p => X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join(' ')}"/>` : '') + bk.pts.map(p => `<circle class="rp-pt${p[1] < bk.low ? ' lo' : p[1] > bk.high ? ' hi' : ''}" cx="${X(p[0]).toFixed(1)}" cy="${Y(p[1]).toFixed(1)}" r="1.8"/>`).join('') + [0, 1, 2, 3, 4].map(i => { const t = bk.a + (bk.b - bk.a) * i / 4, d = new Date(t); return `<text class="rp-tx" x="${(L + cw * i / 4).toFixed(1)}" y="${H - 5}" text-anchor="${i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}">${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}</text>`; }).join('') + '</svg>';
  }
  if (bk.k === 'diatipico') {
    const lo = 40, hi = bk.ymax, X = h => L + (h + .5) / 24 * cw, Y = v => T + ch - (Math.min(v, hi) - lo) / (hi - lo) * ch, bw = cw / 24, hs = bk.hours.filter(x => x.p50 != null);
    return e + `<rect class="rp-band" x="${L}" y="${Y(bk.high).toFixed(1)}" width="${cw}" height="${(Y(bk.low) - Y(bk.high)).toFixed(1)}"/>` + axis(lo, hi, nice(lo, hi)) + hs.map(x => `<rect class="rp-b90" x="${(X(x.h) - bw / 2).toFixed(1)}" y="${Y(x.p90).toFixed(1)}" width="${bw.toFixed(1)}" height="${(Y(x.p10) - Y(x.p90)).toFixed(1)}"/><rect class="rp-b75" x="${(X(x.h) - bw / 2).toFixed(1)}" y="${Y(x.p75).toFixed(1)}" width="${bw.toFixed(1)}" height="${(Y(x.p25) - Y(x.p75)).toFixed(1)}"/>`).join('') + `<polyline class="rp-ln" points="${hs.map(x => X(x.h).toFixed(1) + ',' + Y(x.p50).toFixed(1)).join(' ')}"/>` + [0, 6, 12, 18, 24].map(h => `<text class="rp-tx" x="${(L + h / 24 * cw).toFixed(1)}" y="${H - 5}" text-anchor="middle">${String(h % 24).padStart(2, '0')}h</text>`).join('') + '</svg>';
  }
  if (bk.k === 'faixas') {
    const mx = Math.max(1, ...bk.rows.map(r => r.n)), rh = 28;
    return `<svg class="rp-svg" viewBox="0 0 ${W} ${bk.rows.length * rh + 6}" role="img" aria-label="${bk.title}">` + bk.rows.map((r, i) => `<text class="rp-tx" x="0" y="${i * rh + 12}">${r.name}</text><text class="rp-tx dim" x="0" y="${i * rh + 23}">${r.label} mg/dL</text><rect class="rp-bar ${r.k}" x="118" y="${i * rh + 4}" width="${Math.max(r.n ? 2 : 0, r.n / mx * 140).toFixed(1)}" height="16" rx="3"/><text class="rp-tx" x="${(122 + Math.max(r.n ? 2 : 0, r.n / mx * 140)).toFixed(1)}" y="${i * rh + 16}">${r.n} (${N(r.pct)}%)</text>`).join('') + '</svg>';
  }
  if (bk.k === 'horarios') {
    const vs = bk.rows.filter(r => r.mean != null).map(r => r.mean), hi = Math.max(200, ...vs) + 10, lo = 0, bw = cw / bk.rows.length, Y = v => T + ch - (v - lo) / (hi - lo) * ch;
    return e + axis(lo, hi, nice(lo, hi)) + `<line class="rp-ref" x1="${L}" x2="${W - R}" y1="${Y(bk.high).toFixed(1)}" y2="${Y(bk.high).toFixed(1)}"/><line class="rp-ref" x1="${L}" x2="${W - R}" y1="${Y(bk.low).toFixed(1)}" y2="${Y(bk.low).toFixed(1)}"/>` + bk.rows.map((r, i) => { const x = L + i * bw + bw * .18; return (r.mean != null ? `<rect class="rp-bar ok" x="${x.toFixed(1)}" y="${Y(r.mean).toFixed(1)}" width="${(bw * .64).toFixed(1)}" height="${(T + ch - Y(r.mean)).toFixed(1)}" rx="2"/><text class="rp-tx" x="${(x + bw * .32).toFixed(1)}" y="${(Y(r.mean) - 3).toFixed(1)}" text-anchor="middle">${N(r.mean)}</text>` : `<text class="rp-tx dim" x="${(x + bw * .32).toFixed(1)}" y="${T + ch - 4}" text-anchor="middle">—</text>`) + `<text class="rp-tx" x="${(x + bw * .32).toFixed(1)}" y="${H - 5}" text-anchor="middle">${r.label.replace('h', '')}</text>`; }).join('') + '</svg>';
  }
  if (bk.k === 'comparativo') {
    const pts = bk.A.concat(bk.B), lo = Math.min(...pts.map(p => p[1])), hi = Math.max(...pts.map(p => p[1])), mx = Math.max(1, bk.len - 1), X = i => L + i / mx * cw, Y = v => T + ch - (v - lo) / ((hi - lo) || 1) * ch, ln = (s, c) => s.length ? `<polyline class="rp-cmp ${c}" points="${s.map(p => X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join(' ')}"/>` + s.map(p => `<circle class="rp-cmp ${c}" cx="${X(p[0]).toFixed(1)}" cy="${Y(p[1]).toFixed(1)}" r="1.6"/>`).join('') : '';
    return e + `<text class="rp-tx" x="${L - 4}" y="${T + 8}" text-anchor="end">${N(hi)}</text><text class="rp-tx" x="${L - 4}" y="${T + ch}" text-anchor="end">${N(lo)}</text>` + ln(bk.B, 'b') + ln(bk.A, 'a') + `<text class="rp-tx" x="${L}" y="${H - 5}">dia 1</text><text class="rp-tx" x="${W - R}" y="${H - 5}" text-anchor="end">dia ${bk.len}</text></svg>`;
  }
  return '';
}

/* ---------- PDF (jsPDF + autoTable injetados em "doc") ---------- */
function rpRenderPdf(doc, M, ctx) {
  ctx = ctx || {}; const safe = ctx.safe || (t => String(t == null ? '' : t)), W = 595, H = 842, MG = 40, CW = W - 2 * MG, TOP = 54, BOT = 56;
  const RED = [255, 46, 62], DARK = [91, 13, 22], INK = [30, 24, 27], MUT = [112, 102, 107], GRID = [225, 218, 221], BAND = [232, 245, 237], OKC = [95, 88, 92];
  let y = 0; const tx = (t, x, yy, o) => doc.text(safe(t), x, yy, o), sp = (t, w) => doc.splitTextToSize(safe(t), w);
  const need = h => { if (y + h > H - BOT) { doc.addPage(); y = TOP; } };
  /* capa: faixa escura com a marca e a identificação do documento */
  doc.setFillColor(8, 7, 10); doc.rect(0, 0, W, 92, 'F'); doc.setFillColor(...RED); doc.rect(0, 92, W, 3, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(24); doc.setTextColor(255, 255, 255); tx('GLU', MG, 52); const gw = doc.getTextWidth('GLU'); doc.setTextColor(...RED); tx('XO', MG + gw, 52);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(185, 175, 180); tx('RELATÓRIO PERSONALIZADO' + (M.meta.version ? ' · versão ' + M.meta.version : ''), MG, 72);
  tx(`Gerado em ${ctx.fmtDate ? ctx.fmtDate(M.meta.today) : M.meta.today}`, W - MG, 72, { align: 'right' });
  y = 122; doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.setTextColor(...INK); sp(M.meta.title, CW).forEach(l => { tx(l, MG, y); y += 22; });
  const f = ctx.fmtDate || (s => s); doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...MUT); tx(`Período: ${f(M.meta.from)} a ${f(M.meta.to)}  ·  ${M.meta.days} dia${M.meta.days === 1 ? '' : 's'}`, MG, y); y += 24;
  const h2 = t => { need(70); doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(...RED); tx(t.toUpperCase(), MG, y); doc.setDrawColor(...DARK); doc.setLineWidth(.8); doc.line(MG, y + 5, W - MG, y + 5); y += 20; };
  const table = (head, body, align, opt) => {
    const cs = {}; (align || []).forEach((a, i) => { if (a === 'r') cs[i] = { halign: 'right' }; });
    doc.autoTable({ startY: y, head: [head.map(safe)], body: body.map(r => r.map(safe)), theme: 'grid', margin: { left: MG, right: MG, top: TOP, bottom: BOT }, rowPageBreak: 'avoid', columnStyles: cs, ...(opt || {}),
      styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 4, textColor: INK, lineColor: GRID, lineWidth: .4, overflow: 'linebreak' }, headStyles: { fillColor: DARK, textColor: [255, 255, 255], fontStyle: 'bold' }, alternateRowStyles: { fillColor: [247, 243, 244] } });
    y = doc.lastAutoTable.finalY + 14;
  };
  const axisY = (cx, cy, cw, ch, lo, hi, ticks) => { doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...MUT); doc.setDrawColor(...GRID); doc.setLineWidth(.4); ticks.forEach(v => { const yy = cy + ch - (v - lo) / (hi - lo) * ch; doc.line(cx, yy, cx + cw, yy); tx(String(v), cx - 4, yy + 2.5, { align: 'right' }); }); };
  const nice = (lo, hi) => { const st = (hi - lo) > 220 ? 100 : 50, o = []; for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) o.push(v); return o; };
  const chart = bk => {
    const CH = 150, total = CH + 62; need(total); doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(...INK); tx(bk.title, MG, y); y += 10;
    const cx = MG + 34, cw = CW - 40, cy = y + 4, ch = CH - 14;
    if (bk.k === 'serie') {
      const X = t => cx + (t - bk.a) / (bk.b - bk.a || 1) * cw, Y = v => cy + ch - (v - bk.ymin) / (bk.ymax - bk.ymin) * ch;
      doc.setFillColor(...BAND); doc.rect(cx, Y(bk.high), cw, Y(bk.low) - Y(bk.high), 'F'); axisY(cx, cy, cw, ch, bk.ymin, bk.ymax, nice(bk.ymin, bk.ymax));
      doc.setDrawColor(...RED); doc.setLineWidth(1); for (let i = 1; i < bk.daily.length; i++) doc.line(X(bk.daily[i - 1][0]), Y(bk.daily[i - 1][1]), X(bk.daily[i][0]), Y(bk.daily[i][1]));
      bk.pts.forEach(p => { doc.setFillColor(...(p[1] < bk.low ? [190, 40, 60] : p[1] > bk.high ? RED : OKC)); doc.circle(X(p[0]), Y(p[1]), 1.7, 'F'); });
      doc.setFontSize(7); doc.setTextColor(...MUT); for (let i = 0; i <= 4; i++) { const t = bk.a + (bk.b - bk.a) * i / 4, d = new Date(t); tx(String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0'), cx + cw * i / 4, cy + ch + 11, { align: i === 0 ? 'left' : i === 4 ? 'right' : 'center' }); }
    } else if (bk.k === 'diatipico') {
      const lo = 40, hi = bk.ymax, X = h => cx + (h + .5) / 24 * cw, Y = v => cy + ch - (Math.min(v, hi) - lo) / (hi - lo) * ch, bw = cw / 24, hs = bk.hours.filter(x => x.p50 != null);
      doc.setFillColor(...BAND); doc.rect(cx, Y(bk.high), cw, Y(bk.low) - Y(bk.high), 'F'); axisY(cx, cy, cw, ch, lo, hi, nice(lo, hi));
      hs.forEach(x => { doc.setFillColor(222, 218, 220); doc.rect(X(x.h) - bw / 2, Y(x.p90), bw, Y(x.p10) - Y(x.p90), 'F'); doc.setFillColor(190, 183, 187); doc.rect(X(x.h) - bw / 2, Y(x.p75), bw, Y(x.p25) - Y(x.p75), 'F'); });
      doc.setDrawColor(...RED); doc.setLineWidth(1.6); hs.forEach((x, i) => { const n = hs[i + 1]; if (n && n.h - x.h === 1) doc.line(X(x.h), Y(x.p50), X(n.h), Y(n.p50)); });
      doc.setFontSize(7); doc.setTextColor(...MUT); [0, 6, 12, 18, 24].forEach(h => tx(String(h % 24).padStart(2, '0') + 'h', cx + h / 24 * cw, cy + ch + 11, { align: 'center' }));
    } else if (bk.k === 'faixas') {
      const mx = Math.max(1, ...bk.rows.map(r => r.n)), bwMax = CW - 250; let yy = cy;
      bk.rows.forEach(r => { doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...INK); tx(r.name, MG, yy + 8); doc.setTextColor(...MUT); doc.setFontSize(7.5); tx(r.label + ' mg/dL', MG + 78, yy + 8); const w = Math.max(r.n ? 2 : 0, r.n / mx * bwMax); doc.setFillColor(...(r.k === 'ok' ? [150, 142, 147] : r.k === 'low' || r.k === 'vlow' ? [214, 90, 105] : RED)); if (w > 0) doc.rect(MG + 200, yy, w, 11, 'F'); doc.setTextColor(...INK); doc.setFontSize(8.5); tx(`${r.n} (${Math.round(r.pct)}%)`, MG + 206 + w, yy + 9); yy += 24; });
    } else if (bk.k === 'horarios') {
      const vs = bk.rows.filter(r => r.mean != null).map(r => r.mean), hi = Math.max(200, ...vs) + 10, lo = 0, bw = cw / bk.rows.length, Y = v => cy + ch - (v - lo) / (hi - lo) * ch;
      axisY(cx, cy, cw, ch, lo, hi, nice(lo, hi)); doc.setLineDash([3, 2], 0); doc.setDrawColor(...RED); doc.line(cx, Y(bk.high), cx + cw, Y(bk.high)); doc.line(cx, Y(bk.low), cx + cw, Y(bk.low)); doc.setLineDash([], 0);
      bk.rows.forEach((r, i) => { const x = cx + i * bw + bw * .18, w = bw * .64; if (r.mean != null) { doc.setFillColor(150, 142, 147); doc.rect(x, Y(r.mean), w, cy + ch - Y(r.mean), 'F'); doc.setFontSize(7.5); doc.setTextColor(...INK); tx(String(Math.round(r.mean)), x + w / 2, Y(r.mean) - 3, { align: 'center' }); } else { doc.setFontSize(7.5); doc.setTextColor(...MUT); tx('—', x + w / 2, cy + ch - 4, { align: 'center' }); } doc.setFontSize(7); doc.setTextColor(...MUT); tx(r.label, x + w / 2, cy + ch + 11, { align: 'center' }); });
    } else if (bk.k === 'comparativo') {
      const pts = bk.A.concat(bk.B), lo = Math.min(...pts.map(p => p[1])), hi = Math.max(...pts.map(p => p[1])), mx = Math.max(1, bk.len - 1), X = i => cx + i / mx * cw, Y = v => cy + ch - (v - lo) / ((hi - lo) || 1) * ch;
      axisY(cx, cy, cw, ch, lo, hi, [Math.round(lo), Math.round(hi)]);
      [[bk.B, [234, 120, 20]], [bk.A, [37, 99, 235]]].forEach(([s, col]) => { doc.setDrawColor(...col); doc.setFillColor(...col); doc.setLineWidth(1); s.forEach((p, i) => { if (i && p[0] - s[i - 1][0] === 1) doc.line(X(s[i - 1][0]), Y(s[i - 1][1]), X(p[0]), Y(p[1])); doc.circle(X(p[0]), Y(p[1]), 1.4, 'F'); }); });
      doc.setFontSize(7); doc.setTextColor(...MUT); tx('dia 1', cx, cy + ch + 11); tx('dia ' + bk.len, cx + cw, cy + ch + 11, { align: 'right' });
      doc.setFillColor(37, 99, 235); doc.rect(cx + cw - 120, cy - 8, 8, 5, 'F'); tx('Atual', cx + cw - 109, cy - 3.5); doc.setFillColor(234, 120, 20); doc.rect(cx + cw - 70, cy - 8, 8, 5, 'F'); tx('Comparado', cx + cw - 59, cy - 3.5);
    }
    y = cy + ch + 24; doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...MUT); const cl = sp(bk.cap, CW); cl.forEach(l => { tx(l, MG, y); y += 10.5; }); y += 8;
  };
  M.sections.forEach(s => {
    h2(s.title);
    s.blocks.forEach(b => {
      if (b.t === 'kv') table(b.head || ['Item', 'Informação'], b.rows, ['l', 'l'], { columnStyles: { 0: { cellWidth: 150, fontStyle: 'bold' } } });
      else if (b.t === 'table') table(b.head, b.rows, b.align);
      else if (b.t === 'sub') { need(60); doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(...INK); tx(b.text, MG, y); y += 14; }
      else if (b.t === 'text' || b.t === 'bullet') { doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(...INK); const l = sp((b.t === 'bullet' ? '- ' : '') + b.text, CW - (b.t === 'bullet' ? 10 : 0)); need(Math.min(l.length, 3) * 13 + 4); l.forEach(t => { need(13); tx(t, MG + (b.t === 'bullet' ? 10 : 0), y); y += 13; }); y += 4; }
      else if (b.t === 'note') { doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...MUT); const l = sp(b.text, CW); need(Math.min(l.length, 3) * 11 + 4); l.forEach(t => { need(11); tx(t, MG, y); y += 11; }); y += 6; }
      else if (b.t === 'chart') chart(b);
    });
    y += 4;
  });
  /* cabeçalho corrido, rodapé e paginação em todas as páginas */
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...MUT);
    if (i > 1) { tx(`GLUXO · ${M.meta.title} · ${f(M.meta.from)} a ${f(M.meta.to)}`, MG, 30); doc.setDrawColor(...GRID); doc.setLineWidth(.4); doc.line(MG, 36, W - MG, 36); }
    doc.setDrawColor(...DARK); doc.setLineWidth(.6); doc.line(MG, H - 38, W - MG, H - 38);
    tx('GLUXO' + (M.meta.version ? ' ' + M.meta.version : '') + ' · Dados armazenados localmente · Descreve os registros; não substitui avaliação médica', MG, H - 26); tx(`Página ${i} de ${pages}`, W - MG, H - 26, { align: 'right' });
  }
  return pages;
}

if (typeof module !== 'undefined' && module.exports) module.exports = { RP_MAXDAYS, RP_MAXSAVED, RP_IND, RP_SECS, RP_CHARTS, RP_TPL, RP_PRESETS, RP_ALL_IND, RP_ALL_SEC, RP_ALL_CH, rpDateOk, rpLen, rpAdd, rpPreset, rpTpl, rpDefaults, rpClean, rpCmpRange, rpSaveItem, rpFromSaved, rpDueKey, rpDue, rpCleanSaved, rpAvail, rpBuild, rpFile, rpChartSvg, rpRenderPdf };
