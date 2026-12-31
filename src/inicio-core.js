/* ================= Início: lógica pura (sem DOM) =================
   Tudo aqui recebe os dados por parâmetro e devolve objetos simples, para poder ser testado em Node (tests/test27.js).
   Regras de honestidade:
   - só medições reais entram nas conclusões (dados de exemplo ficam de fora);
   - nada é estimado entre duas medições: o dia mostra apenas os pontos registrados e os intervalos entre eles;
   - sem dados suficientes, o indicador devolve null (a tela mostra "—" e explica por quê), nunca um número inventado;
   - nenhum texto aqui diagnostica, orienta tratamento ou aponta causa. */
const INC = (typeof module !== 'undefined' && typeof require === 'function') ? require('./logic.js') : {
  stats, bandOf, bandCounts, vsFromBand, vsFromTir, vsFromLows, vsFromHighs, inRange, periodRanges, compareStats, startOfDay, endOfDay, addDays, mkTs, isoDate, fmtDate, hypoEpisodes, patternNotes, LIM, FAST, DAY
};

/* ---------- catálogo de cartões e indicadores ---------- */
/* Indicadores do painel (um card editável cada: id do card = 'ind-' + k). */
/* Só entram indicadores que não repetem o destaque de um card da tela padrão. */
const IN_IND = [
  { k: 'tend', t: 'Tendência recente', d: 'Últimos 7 dias comparados aos 7 anteriores.' },
  { k: 'var', t: 'Variabilidade', d: 'Desvio-padrão e amplitude do período.' },
  { k: 'hoje', t: 'Evolução do dia', d: 'Medições de hoje dentro da faixa.' },
  { k: 'hba', t: 'Hemoglobina glicada', d: 'HbA1c estimada pelo app (não é exame).' },
  { k: 'evo', t: 'Evolução da glicemia', d: 'Média das medições do período.' },
  { k: 'trat', t: 'Meu tratamento', d: 'Próxima aplicação ou dose.' },
  { k: 'evotrat', t: 'Tratamento e evolução', d: 'Última aplicação registrada.' },
  { k: 'cmp', t: 'Variação da média', d: 'Média do período contra o anterior.' },
  { k: 'hipo', t: 'Hipoglicemias', d: 'Quantidade no período e menor glicemia.' },
  { k: 'hiper', t: 'Hiperglicemias', d: 'Quantidade no período e maior glicemia.' },
  { k: 'dist', t: 'Distribuição por faixa', d: 'Parte das medições dentro da faixa.' },
  { k: 'eventos', t: 'Acontecimentos', d: 'O acontecimento mais recente.' }
];
/* Indicadores usados só na migração do formato antigo (v1). Na instalação padrão nenhum indicador aparece: todos começam ocultos, em "Indicadores" do menu Personalizar. */
const IN_IND_DEF = ['tend', 'var'];
const inIndId = k => 'ind-' + k;
/* Todos os cards da tela Início que a pessoa pode reordenar e ocultar, na ordem padrão de cima para baixo.
   Ficam de fora apenas os estruturais (IN_FIXED) e os avisos/lembretes (banners) e a navegação. */
const IN_TOP = [
  { k: 'per', t: 'Período de análise', d: 'Datas do intervalo e seletor de 7, 30 e 90 dias.' },
  ...IN_IND.map(i => ({ k: inIndId(i.k), t: 'Indicador: ' + i.t, d: i.d, ind: i.k })),
  { k: 'atalhos', t: 'Atalhos', d: 'Atalhos sugeridos conforme os seus registros (aparece quando há algum).' },
  { k: 'eventos', t: 'Acontecimentos importantes', d: 'Fatos relevantes dos registros recentes (aparece quando há algum).' }
];
/* 0.49.0: o card "Exames" (exa) foi retirado do catálogo: exames laboratoriais são recurso Premium (LIC_PREMIUM.exames) e não podem estar na
   personalização do plano gratuito. Chaves desconhecidas somem das preferências guardadas em inCleanPrefs (visível ou oculto, tanto faz). */
const IN_CARDS = [
  ...IN_TOP,
  { k: 'hoje', t: 'Evolução do dia', d: 'Medições do dia em gráfico e linha do tempo.' },
  { k: 'hba', t: 'Hemoglobina glicada', d: 'HbA1c estimada a partir dos últimos 90 dias.' },
  { k: 'evo', t: 'Evolução da glicemia', d: 'Gráfico resumido das medições do período.' },
  { k: 'trat', t: 'Meu tratamento', d: 'Resumo de insulina e medicamentos.' },
  { k: 'evotrat', t: 'Tratamento e evolução', d: 'Glicemia, aplicações e alterações do tratamento na mesma linha do tempo.' },
  { k: 'var', t: 'Variabilidade', d: 'Desvio-padrão e amplitude das medições.' },
  { k: 'cmp', t: 'Variação da média', d: 'Período atual comparado ao anterior.' },
  { k: 'hipo', t: 'Hipoglicemias', d: `Medições abaixo de ${INC.LIM.low} mg/dL e menor glicemia do período.` },
  { k: 'hiper', t: 'Hiperglicemias', d: 'Medições acima da faixa-alvo e maior glicemia do período.' },
  { k: 'dist', t: 'Distribuição por faixa', d: 'Proporção das medições em cada faixa.' }
];
/* Cards estruturais: NÃO fazem parte da lista personalizável (não entram em order/hidden, não têm alça nem ocultação).
   Resumo do dia fica sempre no topo; Central de métricas, sempre no final. */
const IN_FIXED = [{ k: 'resumo', t: 'Resumo do dia', pos: 'top' }, { k: 'metricas', t: 'Central de métricas', pos: 'bottom' }];
/* Tela padrão, IGUAL para todos os planos, nesta ordem (entre o Resumo do dia e a Central de métricas). Os demais ficam no menu Personalizar. */
const IN_VIS_DEF = ['evotrat', 'trat', 'hba', 'per', 'hipo', 'hiper', 'evo', 'cmp'];
const IN_HIDDEN_DEF = IN_CARDS.map(c => c.k).filter(k => !IN_VIS_DEF.includes(k));
/* Premium: visíveis no catálogo para todos, utilizáveis só com Premium. Os cards da tela padrão são gratuitos para todos os planos.
   Relação do conteúdo com os grupos da Central de métricas (MT_GROUPS) — classificar NÃO é bloquear:
   direta: hipo/hiper (hipo e hiperglicemia; menor e maior em controle glicêmico), dist (controle glicêmico), var e ind-var (variabilidade);
   parcial: evo (controle glicêmico: média e faixa), cmp e ind-tend (evolução histórica), hoje (distribuição temporal);
   sem correspondência: per, trat, evotrat, atalhos, eventos; hba é estimativa própria, fora da Central. hoje e eventos seguem Premium como antes. */
const IN_PREMIUM = ['var', 'dist', 'eventos', 'hoje', 'ind-tend', 'ind-var', 'ind-hoje', 'ind-dist', 'ind-eventos'];
const inIsPremium = k => IN_PREMIUM.includes(k);
const inIsInd = k => IN_IND.some(i => inIndId(i.k) === k);
/* Dependem do seletor 7/30/90 dias: o card "Período de análise" fica sempre acima deles. */
const IN_PERDEP = ['evo', 'cmp', 'hipo', 'hiper', 'var', 'dist', 'ind-var', 'ind-evo', 'ind-cmp', 'ind-hipo', 'ind-hiper', 'ind-dist'];
function inPeriodFirst(keys) {
  const i = keys.indexOf('per'); if (i < 0) return keys;
  const before = keys.slice(0, i), early = before.filter(k => IN_PERDEP.includes(k));
  return early.length ? before.filter(k => !early.includes(k)).concat('per', early, keys.slice(i + 1)) : keys;
}
const IN_VER = 2;
/* Tamanhos (0.49.0): 'c' recolhido, 'n' normal (padrão), 'x' expandido. Guardados em `sz` ({ chave: 'c' | 'x' }); 'n' não é gravado.
   Campo opcional dentro do mesmo formato v2: preferências antigas (sem `sz`) continuam valendo e todos os cards ficam em 'n'. */
const IN_SIZES = ['c', 'n', 'x'], IN_SIZE_DEF = 'n';
const IN_DEF = () => ({ v: IN_VER, order: IN_VIS_DEF.concat(IN_HIDDEN_DEF), hidden: IN_HIDDEN_DEF.slice() });

/* Formato antigo (v1, até 0.46): 14 cards em order/hidden e os indicadores escolhidos em `pri` (1 a 4, na ordem escolhida).
   Migração sem perder nada: a escolha de ordem e de ocultos é mantida; os cards que antes eram fixos (período, indicadores, atalhos e
   acontecimentos) entram no topo, na posição em que sempre ficaram; os indicadores que estavam em `pri` continuam visíveis, na mesma ordem. */
const IN_V1 = IN_CARDS.filter(c => !IN_TOP.some(t => t.k === c.k)).map(c => c.k);
function inMigrateV1(v) {
  const ik = IN_IND.map(i => i.k), seen = new Set();
  let pri = [...new Set((Array.isArray(v.pri) ? v.pri : []).filter(k => ik.includes(k)))].slice(0, 4);
  if (!(Array.isArray(v.pri) && v.pri.length)) pri = IN_IND_DEF.slice();   /* escolha só de indicadores retirados: nenhum outro é ligado no lugar */
  const indOrder = pri.concat(ik.filter(k => !pri.includes(k))).map(inIndId);
  const top = ['per'].concat(indOrder, ['atalhos', 'eventos']);
  const old = [];
  (Array.isArray(v.order) ? v.order : []).forEach(k => { if (IN_V1.includes(k) && !seen.has(k)) { seen.add(k); old.push(k); } });
  IN_V1.forEach(k => { if (!seen.has(k) && k !== 'evotrat') old.push(k); });   /* o card novo é posicionado por inCleanPrefs */
  const hid = (Array.isArray(v.hidden) ? v.hidden : []).filter(k => IN_V1.includes(k));
  return { v: IN_VER, order: top.concat(old), hidden: [...new Set(hid.concat(ik.filter(k => !pri.includes(k)).map(inIndId)))] };
}
/* Limpa qualquer valor vindo do armazenamento: chaves desconhecidas somem, as que faltam voltam ao fim (cartões novos aparecem sozinhos). */
function inCleanPrefs(v) {
  if (!v || typeof v !== 'object') return IN_DEF();
  if (v.v !== IN_VER) v = inMigrateV1(v);
  const keys = IN_CARDS.map(c => c.k), seen = new Set(), order = [];
  (Array.isArray(v.order) ? v.order : []).forEach(k => { if (keys.includes(k) && !seen.has(k)) { seen.add(k); order.push(k); } });
  keys.forEach(k => { if (!seen.has(k)) { const i = k === 'evotrat' ? order.indexOf('trat') : -1; if (i >= 0) order.splice(i + 1, 0, k); else order.push(k); } }); /* card novo entra logo abaixo de Meu tratamento */
  let hidden = [...new Set((Array.isArray(v.hidden) ? v.hidden : []).filter(k => keys.includes(k)))];
  /* indicadores que ainda não existiam nas preferências guardadas começam ocultos: a tela de quem já usa não muda */
  IN_IND.forEach(i => { const k = inIndId(i.k); if (!IN_IND_DEF.includes(i.k) && !seen.has(k) && !hidden.includes(k)) hidden.push(k); });
  if (IN_PERDEP.some(k => !hidden.includes(k))) hidden = hidden.filter(k => k !== 'per');   /* com card do período na tela, o seletor não some */
  const out = { v: IN_VER, order: inPeriodFirst(order), hidden }, sz = {};
  if (v.sz && typeof v.sz === 'object') keys.forEach(k => { if (v.sz[k] === 'c' || v.sz[k] === 'x') sz[k] = v.sz[k]; });
  if (Object.keys(sz).length) out.sz = sz;
  return out;
}
const inSize = (p, k) => { const q = inCleanPrefs(p); return (q.sz && q.sz[k]) || IN_SIZE_DEF; };
/* Define o tamanho de UM card; os demais (e ordem/ocultos) não mudam. */
function inSetSize(p, k, s) {
  const q = inCleanPrefs(p); if (!IN_CARDS.some(c => c.k === k) || !IN_SIZES.includes(s)) return q;
  const sz = Object.assign({}, q.sz); if (s === IN_SIZE_DEF) delete sz[k]; else sz[k] = s;
  if (Object.keys(sz).length) q.sz = sz; else delete q.sz;
  return q;
}
function inParsePrefs(raw) { try { return inCleanPrefs(raw ? JSON.parse(raw) : null); } catch (e) { return IN_DEF(); } }
const inIsDefault = p => JSON.stringify(inCleanPrefs(p)) === JSON.stringify(IN_DEF());
/* Move um cartão uma posição (dir = -1 sobe, +1 desce). */
function inMove(p, k, dir) {
  const q = inCleanPrefs(p), i = q.order.indexOf(k), j = i + dir;
  if (i < 0 || j < 0 || j >= q.order.length) return q;
  [q.order[i], q.order[j]] = [q.order[j], q.order[i]]; return q;
}
function inToggleHidden(p, k) {
  const q = inCleanPrefs(p); if (!IN_CARDS.some(c => c.k === k)) return q;
  q.hidden = q.hidden.includes(k) ? q.hidden.filter(x => x !== k) : [...q.hidden, k]; return inCleanPrefs(q);
}
/* Cartões ocultos, na ordem do catálogo (área "Cards disponíveis"). */
const inHiddenCards = p => { const q = inCleanPrefs(p); return IN_CARDS.filter(c => q.hidden.includes(c.k)); };
/* Move um cartão VISÍVEL uma posição entre os visíveis (pula os ocultos). */
function inMoveVisible(p, k, dir) {
  const q = inCleanPrefs(p), vis = q.order.filter(x => !q.hidden.includes(x)), i = vis.indexOf(k), j = i + dir;
  if (i < 0 || j < 0 || j >= vis.length) return q;
  const n = vis.slice(); [n[i], n[j]] = [n[j], n[i]]; return inReorder(q, n);
}
/* Aplica uma nova ordem dos cartões visíveis (vinda do arraste). Os ocultos ficam onde estavam; chaves estranhas/duplicadas são ignoradas. */
function inReorder(p, visKeys) {
  const q = inCleanPrefs(p), vis = q.order.filter(x => !q.hidden.includes(x)), want = [], seen = new Set();
  (visKeys || []).forEach(k => { if (vis.includes(k) && !seen.has(k)) { seen.add(k); want.push(k); } });
  vis.forEach(k => { if (!seen.has(k)) want.push(k); });
  let i = 0; q.order = q.order.map(k => q.hidden.includes(k) ? k : want[i++]); return inCleanPrefs(q);
}
/* Oculta (reversível; nada é apagado). */
function inHide(p, k) { const q = inCleanPrefs(p); if (!IN_CARDS.some(c => c.k === k) || q.hidden.includes(k)) return q; q.hidden = [...q.hidden, k]; return inCleanPrefs(q); }
const inCanHide = (p, k) => k !== 'per' || !IN_PERDEP.some(x => !inCleanPrefs(p).hidden.includes(x));
/* Readiciona um cartão oculto: vai para o fim da lista personalizável (sempre acima da Central de métricas). */
function inShow(p, k) { const q = inCleanPrefs(p); if (!q.hidden.includes(k)) return q; q.hidden = q.hidden.filter(x => x !== k); q.order = q.order.filter(x => x !== k).concat(k); return inCleanPrefs(q); }
let inVisible = p => { const q = inCleanPrefs(p); return q.order.filter(k => !q.hidden.includes(k)); };

/* ---------- utilitários ---------- */
const inReal = recs => (recs || []).filter(r => r && r.source !== 'exemplo' && r.example !== true && typeof r.glucose === 'number' && isFinite(r.glucose) && r.glucose > 0 && typeof r.ts === 'number');
const inPct = (a, b) => (b > 0 ? a / b * 100 : null);
const inGap = min => { const m = Math.round(min); if (m < 60) return m + ' min'; const h = Math.floor(m / 60), r = m % 60; return h + ' h' + (r ? ' ' + r + ' min' : ''); };
const inHM = ts => { const d = new Date(ts); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };

/* ---------- situação geral ---------- */
/* Tendência recente: média dos últimos 7 dias contra os 7 anteriores. Precisa de 5 medições em cada janela; muda de classe só a partir de ±10 mg/dL. */
function inTrend(records, now) {
  const rs = (inReal(records).length ? inReal(records) : (records || []).filter(r => r && typeof r.glucose === 'number' && typeof r.ts === 'number')), a = INC.stats(INC.inRange(rs, INC.startOfDay(INC.addDays(now, -6)), INC.endOfDay(now)));
  const b = INC.stats(INC.inRange(rs, INC.startOfDay(INC.addDays(now, -13)), INC.startOfDay(INC.addDays(now, -6)) - 1));
  if (a.n < 5 || b.n < 5) return null;
  const diff = a.mean - b.mean;
  return { diff, dir: Math.abs(diff) < 10 ? 'flat' : diff > 0 ? 'up' : 'down', cur: a.mean, prev: b.mean, nCur: a.n, nPrev: b.n };
}
/* Modelo da situação geral. `period` em dias. Tudo vem das medições reais do período e do anterior. */
function inSituation(records, now, period, hbaEst) {
  /* Base única: medições reais; só quando não existe nenhuma (pessoa nova vendo os dados de exemplo) a base são os de exemplo.
     Assim a última glicemia, as médias e o resumo sempre falam dos mesmos registros. */
  const valid = (records || []).filter(r => r && typeof r.glucose === 'number' && isFinite(r.glucose) && typeof r.ts === 'number'), realOnly = inReal(records);
  const all = (realOnly.length ? realOnly : valid).slice().sort((a, b) => a.ts - b.ts), last = all[all.length - 1] || null;
  const rs = all, { cur, prev } = INC.periodRanges(period, now);
  const rc = INC.inRange(rs, cur[0], cur[1]), rp = INC.inRange(rs, prev[0], prev[1]), sc = INC.stats(rc), sp = INC.stats(rp), cmp = INC.compareStats(sc, sp);
  const bc = INC.bandCounts(rc), n = rc.length, tr = inTrend(records, now);
  const ageMs = last ? now - last.ts : null, stale = ageMs != null && ageMs > 48 * 3600e3;
  const lastBand = last ? INC.bandOf(last.glucose, last.context) : null;
  const var_ = sc.n >= 5 && sc.sd != null ? { amp: sc.max - sc.min, sd: sc.sd, cv: sc.mean > 0 ? sc.sd / sc.mean * 100 : null, prevSd: sp.n >= 5 ? sp.sd : null } : null;
  const few = sc.n > 0 && sc.n < 10;
  const m = { last, lastBand, ageMs, stale, period, cur, prev, rc, rp, sc, sp, cmp, bc, n, trend: tr, vari: var_, few, hba: hbaEst || null,
    tir: n ? inPct(bc.ok, n) : null, hypoN: sc.hypo, hyperN: sc.hyper };
  m.summary = inSummary(m);
  return m;
}
/* Médias de glicemia aparecem sempre com uma casa decimal, como nos cartões (fm). */
const inMean = x => x.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/* Regra única para comparar períodos (texto, indicador, cartões e detalhes): pelo menos 5 medições em cada um. */
const inCmpOk = (a, b) => a.n >= 5 && b.n >= 5;
/* Frase da diferença de médias: menos de 1 mg/dL conta como igual, como no texto do período. */
function inDiffText(sc, sp, cmp, period) {
  if (!sc.n) return 'Sem medições neste período';
  if (!inCmpOk(sc, sp)) return 'Para comparar são precisas 5 medições em cada período';
  if (Math.abs(cmp.diff) < 1) return `Igual à média dos ${period} dias anteriores`;
  return `${cmp.diff > 0 ? '+' : '−'}${Math.abs(cmp.diff).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mg/dL em relação aos ${period} dias anteriores`;
}
/* Texto-resumo: só fatos que os registros sustentam. */
function inSummary(m, opt) {
  if (!m.last) return 'Registre uma medição para o resumo aparecer aqui.';
  const parts = [], f1 = x => (Math.round(x * 10) / 10).toLocaleString('pt-BR'), f0 = x => Math.round(x).toLocaleString('pt-BR');
  const when = m.ageMs < 90 * 60e3 ? 'agora há pouco' : m.ageMs < 24 * 3600e3 ? `há ${Math.round(m.ageMs / 3600e3)} h` : `há ${Math.round(m.ageMs / 86400e3)} dia${Math.round(m.ageMs / 86400e3) === 1 ? '' : 's'}`;
  /* opt.noLast: o Resumo do dia (só do dia atual) já mostra a última medição; o texto do período não a repete */
  if (!(opt && opt.noLast)) parts.push(`Última medição ${when}: ${f0(m.last.glucose)} mg/dL (${m.lastBand.txt.toLowerCase()}).`);
  if (m.stale) parts.push(m.sc.n ? 'Sem medições recentes; os números abaixo refletem o que foi registrado antes.' : 'Sem medições recentes.');
  if (m.sc.n) {
    let s = `Média de ${m.period} dias: ${inMean(m.sc.mean)} mg/dL em ${m.sc.n} medi${m.sc.n === 1 ? 'ção' : 'ções'}`;
    if (m.cmp.diff != null && m.sp.n >= 5 && m.sc.n >= 5) s += Math.abs(m.cmp.diff) < 1 ? ', igual ao período anterior' : `, ${m.cmp.diff > 0 ? 'acima' : 'abaixo'} em ${f1(Math.abs(m.cmp.diff))} mg/dL do período anterior`;
    parts.push(s + '.');
    if (m.few) parts.push('Poucas medições no período: interprete com cautela.');
  } else parts.push(`Sem medições nos últimos ${m.period} dias.`);
  if (m.sc.hypo) parts.push(`${m.sc.hypo} medi${m.sc.hypo === 1 ? 'ção' : 'ções'} abaixo de ${INC.LIM.low}.`);
  return parts.join(' ');
}
/* Valor de cada indicador prioritário. tone: normal | attention | critical | null (padrão único de três estados, logic.js). Nunca devolve número sem base: sem dados → v '—'. */
function inIndicator(k, m, extra) {
  const f0 = x => Math.round(x).toLocaleString('pt-BR'), f1 = x => (Math.round(x * 10) / 10).toLocaleString('pt-BR'), sg = (x, d) => { const r = Math.round(x * 10 ** d) / 10 ** d; return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }); };
  const x = extra || {}, PMK = Object.fromEntries(IN_IND.map(i => [i.k, i.k]));
  const card = (v, u, sub, tone) => ({ k, t: IN_IND.find(i => i.k === k).t, v: String(v), u, sub, tone: tone || null, pm: PMK[k] });
  const nome = (IN_IND.find(i => i.k === k) || {}).t;
  const none = (t, sub) => ({ k, t, v: '—', u: '', sub: sub || 'sem dados suficientes', tone: null, pm: PMK[k] });
  switch (k) {
    case 'tend': return m.trend ? { k, t: 'Tendência recente', v: m.trend.dir === 'up' ? '▲' : m.trend.dir === 'down' ? '▼' : '→', u: m.trend.dir === 'flat' ? 'estável' : sg(m.trend.diff, 1) + ' mg/dL', sub: '7 dias vs 7 anteriores', tone: null, pm: 'tend', dir: m.trend.dir } : none('Tendência recente', 'precisa de 5 medições em cada semana');
    case 'var': return m.vari ? { k, t: 'Variabilidade', v: f0(m.vari.sd), u: 'mg/dL de DP', sub: `amplitude ${f0(m.vari.amp)} mg/dL`, tone: null, pm: 'var' } : none('Variabilidade', 'precisa de 5 medições');
    case 'hoje': return x.day && x.day.n ? card(`${x.day.inRange}/${x.day.n}`, 'na faixa', 'hoje') : none(nome, 'nenhuma medição hoje');
    case 'hba': return m.hba && m.hba.ok ? card('≈ ' + inMean(m.hba.value), '%', 'estimada, não é exame', m.hba.tone) : none(nome, 'faltam medições para estimar');
    case 'evo': return m.sc.n ? card(inMean(m.sc.mean), 'mg/dL', `média de ${m.period} dias`) : none(nome, 'sem medições no período');
    case 'trat': return x.trat && x.trat.v ? card(x.trat.v, '', x.trat.sub) : none(nome, (x.trat && x.trat.sub) || 'sem próxima dose');
    case 'evotrat': return x.dose ? card(x.dose.v, '', x.dose.sub) : none(nome, 'sem aplicações registradas');
    case 'cmp': return inCmpOk(m.sc, m.sp) ? card(sg(m.cmp.pct, 0), '%', `contra ${m.period} dias anteriores`) : none(nome, 'precisa de 5 medições em cada período');
    case 'hipo': case 'hiper': { if (!m.sc.n) return none(nome, 'sem medições no período'); const lo = k === 'hipo', q = lo ? m.sc.hypo : m.sc.hyper;
      return card(q, q === 1 ? 'medição' : 'medições', `${lo ? 'menor' : 'maior'}: ${f0(lo ? m.sc.min : m.sc.max)} mg/dL`, x.tone); }
    case 'dist': return m.n ? card(Math.round(m.bc.ok / m.n * 100) + '%', 'dentro da faixa', `${m.period} dias`) : none(nome, 'sem medições no período');
    case 'eventos': return m.events && m.events[0] ? Object.assign(card(m.events[0].title, '', 'mais recente', m.events[0].tone), { txt: true }) : none(nome, 'nada a destacar');
  }
  return none(k);
}

/* ---------- evolução do dia ---------- */
/* Linha do tempo do dia. Só pontos registrados; `joinPrev` indica se há ponto anterior com horário para ligar no gráfico (a linha acompanha toda a sequência do dia); `longGap` marca intervalos acima de 6 h, a linha continua sólida e a lista mostra o tempo sem medir. */
function inDay(recs, iso, events, lowOf, highOf) {
  const day = (recs || []).filter(r => r && typeof r.glucose === 'number' && r.date === iso).slice().sort((a, b) => a.ts - b.ts);
  const lo = lowOf || INC.LIM.low, hiOf = highOf || (r => (r.context === 'jejum' ? INC.FAST.high : INC.LIM.high));
  let pt = null; /* última medição com horário: o intervalo só existe entre medições com horário */
  const items = day.map((r, i) => {
    const p = i ? day[i - 1] : null, gap = pt && !r.noTime ? Math.round((r.ts - pt.ts) / 60000) : null; if (!r.noTime) pt = r;
    const out = r.glucose < lo ? 'low' : r.glucose > hiOf(r) ? 'high' : null;
    return { r, gapMin: gap, joinPrev: gap != null, longGap: gap != null && gap > 360, out, band: INC.bandOf(r.glucose, r.context).k, delta: p ? r.glucose - p.glucose : null };
  });
  const timed = items.filter(i => !i.r.noTime), gaps = items.map(i => i.gapMin).filter(g => g != null);
  const outN = items.filter(i => i.out).length;
  return {
    iso, n: items.length, items, timed, untimed: items.length - timed.length,
    out: outN, inRange: items.length - outN, maxGapMin: gaps.length ? Math.max(...gaps) : null,
    min: items.length ? Math.min(...items.map(i => i.r.glucose)) : null, max: items.length ? Math.max(...items.map(i => i.r.glucose)) : null,
    events: (events || []).filter(e => e && e.date === iso)
  };
}

/* ---------- acontecimentos importantes ---------- */
const IN_EV_MAX = 4;
/* input: { records, hba, exams, now, period, markLabels }. Cada evento: { id, kind, tone, title, text, ts, act } — act = { type, id?, r? } para abrir os registros relacionados. */
function inEvents(inp) {
  const now = inp.now, rs = inReal(inp.records).slice().sort((a, b) => a.ts - b.ts), ev = [], f0 = x => Math.round(x).toLocaleString('pt-BR'), f1 = x => (Math.round(x * 10) / 10).toLocaleString('pt-BR');
  const dm = ts => { const d = new Date(ts); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0'); };
  const ago = ts => { const d = now - ts, n = Math.round((INC.startOfDay(now) - INC.startOfDay(ts)) / 86400e3); return d < 3600e3 ? `há ${Math.max(1, Math.round(d / 60000))} min` : d < 86400e3 ? `há ${Math.round(d / 3600e3)} h` : n <= 1 ? 'ontem' : `há ${n} dias`; };
  /* 1) hipoglicemia nos últimos 7 dias (episódios: sequência de medições abaixo do limite) */
  const eps = INC.hypoEpisodes(INC.inRange(rs, now - 7 * 86400e3, now)).sort((a, b) => b.ts - a.ts);
  const allEps = INC.hypoEpisodes(rs);
  eps.slice(0, 2).forEach(e => {
    const isMin = allEps.length >= 3 && allEps.every(x => x === allEps.find(y => y.id === e.id) || x.min > e.min);
    ev.push({ id: 'hipo-' + e.id, kind: 'hipo', tone: 'critical', ts: e.ts, title: 'Hipoglicemia registrada', text: `${f0(e.min)} mg/dL em ${dm(e.start)} às ${inHM(e.start)} (${ago(e.start)})${e.members.filter(x => x.glucose < INC.LIM.low).length > 1 ? `, ${e.members.filter(x => x.glucose < INC.LIM.low).length} medições seguidas abaixo de ${INC.LIM.low}` : ''}${isMin ? '. É o menor valor já registrado' : ''}.`, act: { type: 'open', id: e.members[0].id } });
  });
  if (eps.length > 2) ev.push({ id: 'hipo-mais', kind: 'hipo', tone: 'critical', ts: eps[2].ts, title: `${eps.length} episódios em 7 dias`, text: `Além dos acima, há mais ${eps.length - 2} episódio${eps.length - 2 === 1 ? '' : 's'} abaixo de ${INC.LIM.low} na última semana.`, act: { type: 'pm', id: 'hipo' } });
  /* 2) mudança na média e 3) na variabilidade: período atual x anterior, com mínimo de dados */
  const { cur, prev } = INC.periodRanges(inp.period || 30, now), sc = INC.stats(INC.inRange(rs, cur[0], cur[1])), sp = INC.stats(INC.inRange(rs, prev[0], prev[1])), cmp = INC.compareStats(sc, sp);
  if (sc.n >= 10 && sp.n >= 10 && cmp.diff != null && Math.abs(cmp.diff) >= 10 && Math.abs(cmp.pct) >= 8) {
    const down = cmp.diff < 0;
    ev.push({ id: 'media-' + (inp.period || 30), kind: 'media', tone: down && sc.mean >= INC.LIM.low ? 'normal' : 'attention', ts: now, title: down ? 'Média em queda' : 'Média em alta', text: `A média de ${inp.period || 30} dias foi ${inMean(sc.mean)} mg/dL, ${down ? 'abaixo' : 'acima'} em ${f1(Math.abs(cmp.diff))} mg/dL (${Math.abs(Math.round(cmp.pct))}%) do período anterior (${inMean(sp.mean)} mg/dL).`, act: { type: 'pm', id: 'cmp' } });
  }
  if (sc.n >= 10 && sp.n >= 10 && sc.sd != null && sp.sd != null && Math.abs(sc.sd - sp.sd) >= 10 && Math.abs(sc.sd - sp.sd) / sp.sd >= 0.2) {
    const up = sc.sd > sp.sd;
    ev.push({ id: 'var-' + (inp.period || 30), kind: 'var', tone: up ? 'attention' : 'normal', ts: now - 1, title: up ? 'Oscilação maior' : 'Oscilação menor', text: `O desvio-padrão foi ${f0(sc.sd)} mg/dL, contra ${f0(sp.sd)} mg/dL no período anterior. ${up ? 'As medições estão mais espalhadas.' : 'As medições estão mais próximas da média.'}`, act: { type: 'pm', id: 'var' } });
  }
  /* 4) exames novos (14 dias) e 5) HbA1c novas (30 dias). Exame de exemplo nunca gera acontecimento. */
  const nowD = INC.isoDate(new Date(now)), dAgo = iso => Math.round((INC.startOfDay(now) - INC.startOfDay(INC.mkTs(iso, '12:00'))) / 86400e3);
  /* 0.49.0: exames laboratoriais (Premium) não geram acontecimento nem atalho no Início. A HbA1c de laboratório continua gratuita e segue aparecendo. */
  const hbaAll = (inp.hba || []).filter(x => x && x.source !== 'exemplo' && x.example !== true && typeof x.value === 'number');
  const labs = hbaAll.filter(x => x.date).sort((a, b) => a.date.localeCompare(b.date));
  labs.forEach((x, i) => {
    if (dAgo(x.date) > 30 || dAgo(x.date) < -1) return;
    const p = labs[i - 1];
    ev.push({ id: 'hba-' + x.id, kind: 'hba', tone: 'info', ts: INC.mkTs(x.date, '12:00'), title: 'Novo resultado de HbA1c', text: `${f1(x.value)}% em ${INC.fmtDate(x.date)}${p ? `. O anterior foi ${f1(p.value)}% em ${INC.fmtDate(p.date)}` : ''}.`, act: { type: 'go', id: 'hba1c' } });
  });
  /* 6) recordes históricos (precisam de histórico: 30 medições em 14 dias ou mais) */
  if (rs.length >= 30 && rs[rs.length - 1].ts - rs[0].ts >= 14 * 86400e3) {
    const sorted = rs.slice().sort((a, b) => a.ts - b.ts), top = sorted.reduce((a, b) => (b.glucose > a.glucose ? b : a));
    const before = sorted.filter(r => r.ts < top.ts), topIsNew = before.length >= 20 && before.every(r => r.glucose < top.glucose);
    if (topIsNew && top.glucose > INC.LIM.high && now - top.ts <= 7 * 86400e3) ev.push({ id: 'rec-max-' + top.id, kind: 'recorde', tone: 'attention', ts: top.ts, title: 'Maior glicemia já registrada', text: `${f0(top.glucose)} mg/dL em ${dm(top.ts)} (${ago(top.ts)}).`, act: { type: 'open', id: top.id } });
    /* sequência de dias com todas as medições na faixa (pelo menos 2 por dia), a maior já registrada e com 5 dias ou mais */
    const byDay = new Map(); rs.forEach(r => { const k = r.date || INC.isoDate(new Date(r.ts)); (byDay.get(k) || byDay.set(k, []).get(k)).push(r); });
    const days = [...byDay.keys()].sort(), okDay = d => { const a = byDay.get(d); return a.length >= 2 && a.every(r => INC.bandOf(r.glucose, r.context).k === 'ok'); };
    let run = 0, best = 0, endsRecent = false;
    days.forEach((d, i) => { const consecutive = i && Math.round((INC.mkTs(d, '12:00') - INC.mkTs(days[i - 1], '12:00')) / 86400e3) === 1; if (okDay(d)) { run = consecutive && okDay(days[i - 1]) ? run + 1 : 1; } else run = 0; if (run > best) best = run; if (i === days.length - 1) endsRecent = run > 0 && dAgo(d) <= 1; });
    if (endsRecent && run >= 5 && run >= best) ev.push({ id: 'rec-seq-' + run, kind: 'recorde', tone: 'normal', ts: now - 2, title: 'Maior sequência na faixa', text: `${run} dias seguidos com todas as medições dentro da faixa (${run === best ? 'a maior já registrada' : ''}).`.replace(' ()', ''), act: { type: 'go', id: 'historico' } });
  }
  /* 7) (0.49.0) padrões e observações automáticas são Premium (LIC_PREMIUM.padroes): não entram nos acontecimentos do Início. */
  const rank = { hipo: 0, hba: 1, recorde: 2, media: 3, var: 4 };
  ev.sort((a, b) => (rank[a.kind] - rank[b.kind]) || (b.ts - a.ts));
  return ev;
}

/* ---------- atalhos contextuais ---------- */
/* input: { records, exams, now, remWin, planN, irN, calendar }. Devolve no máximo 3 atalhos, do mais para o menos relevante.
   Nenhum atalho registra ou confirma nada sozinho: todos só abrem uma tela ou levam ao aviso correspondente. */
function inShortcuts(inp) {
  const now = inp.now, out = [], rs = inReal(inp.records).slice().sort((a, b) => a.ts - b.ts), last = rs[rs.length - 1];
  if (inp.irN > 0 || inp.planN > 0) out.push({ k: 'rem', icon: 'bell', label: (inp.irN + inp.planN) > 1 ? `${inp.irN + inp.planN} lembretes pendentes` : 'Lembrete pendente', sub: 'Ir ao aviso para confirmar', act: 'in-rem' });
  else if (inp.remWin) out.push({ k: 'rem', icon: 'bell', label: 'Medição pendente', sub: `Sem glicemia ${inp.remWin.t} hoje`, act: 'new', ctx: inp.remWin.ctx, meal: inp.remWin.meal });
  if (last && !last.noTime && now - last.ts >= 0 && now - last.ts <= 90 * 60e3) out.push({ k: 'hist', icon: 'list', label: 'Ver no histórico', sub: `Medição das ${last.time}`, act: 'in-hist', id: last.id, d: last.date, t: last.time });
  /* refeição registrada nas últimas 3 h (medição de antes/durante a refeição) que ainda não teve uma medição "depois" */
  const meal = [...rs].reverse().find(r => r.meal && r.context !== 'depois' && now - r.ts >= 0 && now - r.ts <= 3 * 3600e3) || null;
  if (meal && !rs.some(r => r.ts > meal.ts && r.context === 'depois')) out.push({ k: 'meal', icon: 'plate', label: 'Acompanhar depois da refeição', sub: `Refeição registrada às ${meal.time || inHM(meal.ts)}`, act: 'new', ctx: 'depois', meal: meal.meal });
  return out.slice(0, 3);
}

/* ---------- Resumo do dia: só o dia atual ----------
   Usa as medições reais da data local de `now` (só quando não existe nenhuma medição real, em data alguma, usa os exemplos, como em inSituation). Independe do período (7/30/90 dias) e do dia escolhido na Evolução do dia.
   items: da medição mais recente para a mais antiga. Nada é estimado: sem medições, mean/min/max/last são null. */
function inToday(records, now) {
  const iso = INC.isoDate(new Date(now));
  const real = inReal(records), base = real.length ? real : (records || []).filter(r => r && typeof r.glucose === 'number' && isFinite(r.glucose) && typeof r.ts === 'number');
  const items = base.filter(r => r.date === iso).slice().sort((a, b) => (b.ts - a.ts) || String(b.id).localeCompare(String(a.id)));
  const n = items.length, vals = items.map(r => r.glucose);
  const inN = items.filter(r => INC.bandOf(r.glucose, r.context).k === 'ok').length;
  return {
    iso, n, items, last: n ? items[0] : null,
    mean: n ? vals.reduce((a, b) => a + b, 0) / n : null,
    min: n ? Math.min(...vals) : null, max: n ? Math.max(...vals) : null,
    inN, outN: n - inN
  };
}

/* ---------- variabilidade: posição na escala (para a barra de amplitude) ---------- */
function inScale(vals, lo, hi) {
  const mn = Math.min(40, ...vals), mx = Math.max(hi + 40, ...vals), span = mx - mn;
  return { min: mn, max: mx, pos: v => Math.max(0, Math.min(100, (v - mn) / span * 100)) };
}

if (typeof module !== 'undefined') module.exports = { IN_VIS_DEF, IN_PREMIUM, IN_PERDEP, inIsPremium, inIsInd, inPeriodFirst, inCanHide, inCmpOk, inDiffText, IN_SIZES, IN_SIZE_DEF, inSize, inSetSize, IN_FIXED, inHiddenCards, inMoveVisible, inReorder, inHide, inShow, IN_CARDS, IN_TOP, IN_IND, IN_IND_DEF, IN_HIDDEN_DEF, IN_VER, inIndId, IN_DEF, inCleanPrefs, inParsePrefs, inIsDefault, inMove, inToggleHidden, inVisible, inReal, inTrend, inSituation, inSummary, inToday, inIndicator, inDay, inEvents, inShortcuts, inScale, inGap, IN_EV_MAX };
