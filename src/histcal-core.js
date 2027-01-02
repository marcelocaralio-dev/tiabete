/* ================= Histórico em calendário · núcleo (sem DOM, testável em Node) =================
   O histórico deixa de ser uma lista única com todos os registros. Ele passa a ser consultado por três dimensões combináveis:
   MÊS → DIA → CATEGORIA (condição E entre elas). Este módulo tem só a parte pura:
   · categorias de acontecimentos (derivadas dos campos que já existem, sem inventar tipos nem duplicar registros);
   · índice temporal em memória (dia → registros, insulinas e refeições), montado de uma vez e reaproveitado até algum dado mudar;
   · consulta por intervalo de datas por busca binária (só os dias pedidos são lidos);
   · utilitários de mês/dia (28, 29, 30 e 31 dias, anos bissextos) e a chave do cache.
   Nada aqui grava, altera ou oculta registros: os filtros afetam só a consulta e a apresentação. */

const HC_CATS = [
  { k: 'glicemia', n: 'Glicemia' },
  { k: 'hipoglicemia', n: 'Hipoglicemia' },
  { k: 'hiperglicemia', n: 'Hiperglicemia' },
  { k: 'insulina', n: 'Insulina' },
  { k: 'bolus', n: 'Bolus' },
  { k: 'alimentacao', n: 'Alimentação' },
  { k: 'medicamento', n: 'Medicamentos' },
  { k: 'atividade', n: 'Atividades' },
  { k: 'tratamento', n: 'Tratamento' },
  { k: 'observacao', n: 'Observações' }
];
const HC_CAT_KEYS = HC_CATS.map(c => c.k);
const HC_MON = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const HC_MON3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const HC_WD3 = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

const hcHas = v => v != null && v !== '' && !(typeof v === 'number' && Number.isNaN(v));
const hcPad = n => String(n).padStart(2, '0');

/* ---- categorias: um acontecimento pode pertencer a mais de uma (ex.: uma medição com insulina e carboidratos) ---- */
/* limites: os mesmos do app (LIM e FAST em logic.js); fora do app (testes) valem os padrões 70 / 180 / 130 em jejum */
const hcLow = () => (typeof LIM !== 'undefined' && LIM.low) || 70;
const hcHigh = r => (r && r.context === 'jejum') ? ((typeof FAST !== 'undefined' && FAST.high) || 130) : ((typeof LIM !== 'undefined' && LIM.high) || 180);
function hcCatsOfRec(r) {
  const c = ['glicemia'];
  if (typeof r.glucose === 'number' && !Number.isNaN(r.glucose)) { if (r.glucose < hcLow()) c.push('hipoglicemia'); else if (r.glucose > hcHigh(r)) c.push('hiperglicemia'); }
  /* insulina tem registro próprio (inslog / Bolus): a medição de glicemia não conta como insulina, para não duplicar a contagem */
  if (hcHas(r.carbs) || hcHas(r.mealDesc)) c.push('alimentacao');
  if (hcHas(r.medication)) c.push('medicamento');
  if (hcHas(r.actMin) || hcHas(r.actDesc)) c.push('atividade');
  return c;
}
/* refeição calculada no Bolus: é alimentação e é bolus; conta como insulina só quando a aplicação foi confirmada */
function hcCatsOfMeal(m) { const c = ['alimentacao', 'bolus']; if (m && m.app && m.app.st === 'sim') c.push('insulina'); return c; }
function hcCatsOfItem(it) {
  if (!it) return [];
  if (it.t === 'r') return hcCatsOfRec(it.r);
  if (it.t === 'e') return ['glicemia', 'hipoglicemia'];
  if (it.t === 'i' || it.t === 's') return ['insulina'];
  if (it.t === 'm') return hcCatsOfMeal(it.m);
  if (it.t === 'k') return ['medicamento'];
  if (it.t === 'h') return ['tratamento'];
  if (it.t === 'v') return ['observacao'];
  return [];
}
/* categorias selecionadas: vazio = todas; senão o acontecimento precisa ter ao menos uma das escolhidas */
function hcCatMatch(it, cats) { if (!cats || !cats.length) return true; const c = hcCatsOfItem(it); return cats.some(k => c.includes(k)); }
function hcCatCounts(items) { const o = {}; HC_CAT_KEYS.forEach(k => { o[k] = 0; }); (items || []).forEach(it => hcCatsOfItem(it).forEach(k => { if (k in o) o[k]++; })); return o; }

/* ---- meses e dias ---- */
const hcYM = date => String(date || '').slice(0, 7);
const hcValidYM = s => /^\d{4}-(0[1-9]|1[0-2])$/.test(s || '');
const hcValidDate = s => { if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false; const [y, m, d] = s.split('-').map(Number); const t = new Date(y, m - 1, d); return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d; };
function hcDaysInMonth(ym) { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); } /* 28, 29 (bissexto), 30 ou 31 */
function hcMonthDays(ym) { const n = hcDaysInMonth(ym), out = []; for (let d = 1; d <= n; d++) out.push(ym + '-' + hcPad(d)); return out; }
function hcWeekday(date) { const [y, m, d] = date.split('-').map(Number); return new Date(y, m - 1, d).getDay(); }
function hcAddMonths(ym, k) { const [y, m] = ym.split('-').map(Number), t = (y * 12 + (m - 1)) + k; return Math.floor(t / 12) + '-' + hcPad((t % 12 + 12) % 12 + 1); }
function hcMonthsBetween(a, b) { const out = []; if (!hcValidYM(a) || !hcValidYM(b) || a > b) return out; for (let m = a; m <= b; m = hcAddMonths(m, 1)) out.push(m); return out; }
const hcMonthName = ym => HC_MON[+ym.slice(5, 7) - 1] + ' de ' + ym.slice(0, 4);

/* ---- índice temporal em memória ----
   src = { records, inslog, meals }. Um dia aponta para as listas de cada tipo; as datas ficam ordenadas para a busca binária.
   Montar é uma passada só; depois disso nenhuma consulta percorre todos os registros. */
function hcBuildIndex(src) {
  const days = new Map(), put = (date, kind, x) => {
    if (!hcValidDate(date)) return;
    let d = days.get(date); if (!d) { d = { r: [], i: [], m: [], s: [], k: [], h: [], v: [] }; days.set(date, d); }
    d[kind].push(x);
  };
  (src.records || []).forEach(r => put(r.date, 'r', r));
  (src.inslog || []).forEach(x => put(x.date, 'i', x));
  (src.meals || []).forEach(m => put(m.date, 'm', m));
  (src.skips || []).forEach(k => put(k.day, 's', k));
  /* tomadas de medicamento, mudanças de tratamento e observações: só leitura, cada uma com a sua data */
  (src.takes || []).forEach(x => put(x.date, 'k', x));
  (src.treat || []).forEach(x => put(x.date, 'h', x));
  (src.events || []).forEach(x => put(x.date, 'v', x));
  const dates = [...days.keys()].sort(), months = new Map();
  dates.forEach(d => { const ym = hcYM(d); let m = months.get(ym); if (!m) { m = { n: 0, dates: [] }; months.set(ym, m); } const b = days.get(d); m.n += b.r.length + b.i.length + b.m.length + b.s.length + b.k.length + b.h.length + b.v.length; m.dates.push(d); });
  return { days, dates, months, first: dates[0] || '', last: dates[dates.length - 1] || '', total: (src.records || []).length + (src.inslog || []).length + (src.meals || []).length + (src.skips || []).length + (src.takes || []).length + (src.treat || []).length + (src.events || []).length };
}
/* primeira posição com data >= alvo (busca binária) */
function hcLower(dates, target) { let lo = 0, hi = dates.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (dates[mid] < target) lo = mid + 1; else hi = mid; } return lo; }
/* dias com dados entre duas datas (inclusive), em ordem crescente; vazio em 'from'/'to' = sem limite naquele lado */
function hcDatesIn(idx, from, to) {
  const a = from ? hcLower(idx.dates, from) : 0, b = to ? hcLower(idx.dates, to + '\u0001') : idx.dates.length; /* '\u0001' vem logo depois de qualquer 'to' idêntico */
  return idx.dates.slice(a, Math.max(a, b));
}
/* chave do mês/dia/intervalo usada para consultar e guardar em cache */
function hcScope(f) {
  if (f.from || f.to) return { kind: 'range', from: f.from || '', to: f.to || '' };
  if (f.ym && f.day && hcYM(f.day) === f.ym) return { kind: 'day', ym: f.ym, from: f.day, to: f.day, day: f.day };
  if (f.ym) { const n = hcDaysInMonth(f.ym); return { kind: 'month', ym: f.ym, from: f.ym + '-01', to: f.ym + '-' + hcPad(n) }; }
  return { kind: 'all', from: '', to: '' };
}
/* mês inicial: o atual, se tiver registros; senão o mais recente que tiver; sem registros, o atual */
function hcInitialMonth(idx, todayIso) {
  const cur = hcYM(todayIso); if (!idx || !idx.months.size || idx.months.has(cur)) return cur;
  const all = [...idx.months.keys()].sort(); let best = all[all.length - 1];
  for (const m of all) if (m <= cur) best = m;
  return best;
}
/* faixa de meses: do primeiro mês com registro até o mês atual (ou o último registro, se for depois) */
function hcMonthStrip(idx, todayIso) {
  const cur = hcYM(todayIso); if (!idx || !idx.first) return [cur];
  const a = hcYM(idx.first), b = hcYM(idx.last) > cur ? hcYM(idx.last) : cur;
  return hcMonthsBetween(a, b);
}
/* dia que aparece no alto da lista: o último cabeçalho cujo topo já passou da linha de leitura (tops em ordem de tela) */
function hcDayAtLine(heads, line) { let cur = heads.length ? heads[0].d : ''; for (const h of heads) { if (h.top <= line) cur = h.d; else break; } return cur; }

if (typeof module !== 'undefined' && module.exports) module.exports = { HC_CATS, HC_CAT_KEYS, HC_MON, HC_MON3, HC_WD3, hcCatsOfRec, hcCatsOfMeal, hcCatsOfItem, hcCatMatch, hcCatCounts, hcYM, hcValidYM, hcValidDate, hcDaysInMonth, hcMonthDays, hcWeekday, hcAddMonths, hcMonthsBetween, hcMonthName, hcBuildIndex, hcLower, hcDatesIn, hcScope, hcInitialMonth, hcMonthStrip, hcDayAtLine };
