/* ================= Histórico em calendário · consulta e interface =================
   Substitui a lista única com alça de rolagem por três faixas combináveis (mês → dia → categoria), sempre sobre a mesma referência de tempo.
   · Consulta: o índice por dia (histcal-core.js) entrega só os dias do período; a lista nunca monta nem filtra o histórico inteiro.
   · Cache por período + filtros, descartado quando algum dado muda (Store.put/del, loadAll, blSave).
   · Lista incremental: blocos de HC_CHUNK acontecimentos sob demanda (IntersectionObserver); em visão mensal, ao chegar ao fim, entra o mês anterior.
   · Sincronização: rolar a lista só ATUALIZA o destaque do dia/mês (nunca navega); tocar numa faixa navega. Um token (HC.seq) descarta trabalho adiado obsoleto.
   · Nada é gravado, apagado ou escondido: os filtros mudam só a consulta e a apresentação. */

const HC = { shown: 0, rev: 0, idx: null, sig: '', refs: [], cache: new Map(), eps: null, tot: null, seq: 0, io: null, raf: 0, lock: 0, tm: 0, wired: false };
const HC_CHUNK = 60;
/* acontecimentos de outros módulos, só para leitura (o Histórico não grava nem altera nenhum deles) */
const hcTakes = () => (S.plan && Array.isArray(S.plan.intakes)) ? S.plan.intakes : HC_NONE;
const hcEvs = () => Array.isArray(S.events) ? S.events : HC_NONE;
const hcThSrc = () => (typeof TH !== 'undefined' && Array.isArray(TH.events)) ? TH.events : HC_NONE;
const hcTreat = () => { try { return hxEvents().filter(e => e.ts != null); } catch (e) { return []; } }; /* evento sem data não tem lugar na cronologia: fica só em Meu tratamento */
const HC_NONE = [];
const HC_IC = {
  glicemia: '<path d="M12 3s6 6.5 6 11a6 6 0 01-12 0c0-4.5 6-11 6-11z"/>',
  hipoglicemia: '<path d="M12 4v13M6.5 11.5L12 17l5.5-5.5M6 21h12"/>',
  hiperglicemia: '<path d="M12 20V7M6.5 12.5L12 7l5.5 5.5M6 3h12"/>',
  tratamento: '<path d="M4 12a8 8 0 0113.7-5.7L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 01-13.7 5.7L4 15.5M4 20v-4.5h4.5"/>',
  observacao: '<path d="M5 4h14v12l-4 4H5zM15 20v-4h4M8 9h8M8 13h5"/>',
  insulina: '<path d="M18 2l4 4M17 7l3-3M19 9l-8.7 8.7a2 2 0 01-2.8 0L6.3 16.5a2 2 0 010-2.8L15 5M9 11l4 4M5 19l-3 3M14 4l6 6"/>',
  bolus: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/>',
  alimentacao: '<path d="M5 3v7a2 2 0 002 2v9M9 3v7M7 3v7M17 3c-2 2-3 5-3 8h3v10"/>',
  medicamento: '<path d="M10.5 20.5a4.95 4.95 0 01-7-7l10-10a4.95 4.95 0 017 7z"/><path d="M8.5 8.5l7 7"/>',
  atividade: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>'
};

/* ---------- dados mudaram? ---------- */
const hcTouch = () => { HC.rev++; };
(function hcHook() {
  try { ['put', 'putMany', 'del', 'delMany'].forEach(k => { const o = Store[k]; if (typeof o !== 'function') return; Store[k] = function (st) { const v = arguments[1], mine = st === 'records' || st === 'inslog' || st === 'events' || st === 'schemes' || (st === 'meta' && [].concat(v).some(x => x && (x.id === 'plan' || x.id === 'ther-hist'))); if (mine) hcTouch(); const p = o.apply(this, arguments); if (mine) try { Promise.resolve(p).then(hcTouch, hcTouch); } catch (e) { } return p; }; }); } catch (e) { }
  try { const b0 = blSave; blSave = function () { hcTouch(); return b0.apply(this, arguments); }; } catch (e) { }
  try { const l0 = loadAll; loadAll = async function () { hcTouch(); try { return await l0.apply(this, arguments); } finally { hcTouch(); } }; } catch (e) { }
})();
const HC_NOSK = [];
const hcSkips = () => Array.isArray(S.ins && S.ins.skipLog) ? S.ins.skipLog : HC_NOSK;
const hcMeals = () => (S.bl && Array.isArray(S.bl.meals)) ? S.bl.meals : [];
function hcIndex() {
  const refs = [S.records, S.inslog || [], hcMeals(), hcSkips(), hcTakes(), hcEvs(), hcThSrc(), S.schemes || HC_NONE], sig = HC.rev + '|' + refs.map(a => a.length).join('|');
  if (HC.idx && HC.sig === sig && refs.every((a, i) => a === HC.refs[i])) return HC.idx;
  HC.refs = refs; HC.sig = sig; HC.cache.clear(); HC.eps = null; HC.tot = null;
  HC.idx = hcBuildIndex({ records: refs[0], inslog: refs[1], meals: refs[2], skips: refs[3].filter(x => !skApplied(x)),
    takes: refs[4].filter(x => x && x.ts > 0).map(x => ({ date: isoDate(new Date(x.ts)), ts: x.ts, x })),
    events: refs[5].map(x => ({ date: x.date, ts: mkTs(x.date, '00:00'), x })),
    treat: hcTreat().map(e => ({ date: isoDate(new Date(e.ts)), ts: e.ts, e })) });
  return HC.idx;
}
function hcEpOf() { /* medição → episódio de hipoglicemia (montado com TODAS as medições, uma vez por alteração dos dados) */
  hcIndex(); if (HC.eps) return HC.eps;
  const m = new Map(); try { hypoEpisodes(S.records).forEach(e => e.members.forEach(x => m.set(x.id, e))); } catch (e) { }
  return (HC.eps = m);
}
function hcTotals() { /* quais categorias existem de fato nos dados (para não mostrar categoria que nunca aconteceu) */
  const idx = hcIndex(); if (HC.tot) return HC.tot;
  const o = {}; HC_CAT_KEYS.forEach(k => { o[k] = 0; });
  S.records.forEach(r => hcCatsOfRec(r).forEach(k => { o[k]++; })); (S.inslog || []).forEach(() => { o.insulina++; }); hcMeals().forEach(m => hcCatsOfMeal(m).forEach(k => { o[k]++; })); o.insulina += hcSkips().length;
  o.medicamento += hcTakes().length; o.observacao += hcEvs().length; o.tratamento += hcTreat().length;
  return (HC.tot = o);
}

/* ---------- consulta ---------- */
function hcBuild(scope, idx) {
  const recs = [], ins = [], meals = [], sk = [], tk = [], th = [], ev = [];
  hcDatesIn(idx, scope.from, scope.to).forEach(d => { const b = idx.days.get(d); b.r.forEach(x => recs.push(x)); b.i.forEach(x => ins.push(x)); b.m.forEach(x => meals.push(x)); b.s.forEach(x => sk.push(x)); b.k.forEach(x => tk.push(x)); b.h.forEach(x => th.push(x)); b.v.forEach(x => ev.push(x)); });
  const fr = filteredRecs(recs), ok = new Set(fr.map(r => r.id)), epOf = hcEpOf(), touched = new Set();
  fr.forEach(r => { const e = epOf.get(r.id); if (e) touched.add(e); });
  /* episódio que atravessa a meia-noite: um card em cada dia, só com as medições daquele dia (nenhuma medição muda de data) */
  const eps = [...touched].flatMap(e => { const by = new Map(); e.members.forEach(m => { if (!ok.has(m.id)) return; let g = by.get(m.date); if (!g) by.set(m.date, g = []); g.push(m); }); return [...by.values()].filter(g => g.some(m => m.glucose < LIM.low)).map(g => ({ e, match: g })); });
  const inEp = new Set(eps.flatMap(x => x.match.map(m => m.id)));
  const items = fr.filter(r => !inEp.has(r.id)).map(r => ({ t: 'r', ts: r.ts, date: r.date, r }))
    .concat(eps.map(x => ({ t: 'e', ts: x.match[x.match.length - 1].ts, date: x.match[0].date, e: x.e, match: x.match })), histInsItems(ins).map(x => ({ t: 'i', ts: x.ts, date: x.date, x })), histMealItems(meals).map(m => ({ t: 'm', ts: m.ts, date: m.date, m })), histSkipItems(sk).map(k => ({ t: 's', ts: skTs(k), date: k.day, k })), histTakeItems(tk).map(k => ({ t: 'k', ts: k.ts, date: k.date, x: k.x })), histThItems(th).map(h => ({ t: 'h', ts: h.ts, date: h.date, e: h.e })), histEvItems(ev).map(v => ({ t: 'v', ts: v.ts, date: v.date, x: v.x })))
    .sort((a, b) => b.ts - a.ts || (a.t === 'i' ? -1 : 1));
  const byDay = new Map(); items.forEach(i => { let a = byDay.get(i.date); if (!a) byDay.set(i.date, a = []); a.push(i); });
  return { items, byDay };
}
function hcEntry(scope) {
  const idx = hcIndex(), f = S.hist, key = scope.kind + ':' + scope.from + ':' + scope.to + '|' + [f.q, f.band, f.ctx, f.meal, f.mark, f.from, f.to].join('\u0002');
  let e = HC.cache.get(key); if (e) { HC.cache.delete(key); HC.cache.set(key, e); return e; }
  e = hcBuild(scope, idx); HC.cache.set(key, e); if (HC.cache.size > 48) HC.cache.delete(HC.cache.keys().next().value);
  return e;
}
const hcMonthEntry = ym => hcEntry({ kind: 'month', from: ym + '-01', to: ym + '-' + String(hcDaysInMonth(ym)).padStart(2, '0') });
/* a busca de texto percorre todo o histórico; mês, dia e categoria restringem as demais consultas */
function hcMode() { const f = S.hist; return f.q ? 'search' : (f.from || f.to) ? 'range' : f.day ? 'day' : 'month'; }
function hcInit() {
  const f = S.hist, idx = hcIndex(), today = isoDate(new Date());
  HC.today = today;
  if (!Array.isArray(f.cats)) f.cats = []; if (!Array.isArray(f.tail)) f.tail = [];
  if (!hcValidYM(f.ym)) { f.follow = true; f.ym = hcInitialMonth(idx, today); f.anchor = f.ym; f.tail = []; f.day = ''; f.fday = ''; }
  /* quem não escolheu um mês anterior acompanha o mês corrente assim que ele tiver registros (virada do mês com o app aberto) */
  if (f.follow && f.ym !== hcYM(today) && idx.months.has(hcYM(today)) && !f.day && !f.q && !f.from && !f.to) Object.assign(f, { ym: hcYM(today), anchor: hcYM(today), tail: [], fday: '' });
  if (!hcValidYM(f.anchor)) f.anchor = f.ym;
  if (f.day && (!hcValidDate(f.day) || hcYM(f.day) !== f.ym)) f.day = '';
  f.cats = f.cats.filter(k => HC_CAT_KEYS.includes(k));
}
function hcView() {
  hcInit();
  const f = S.hist, idx = hcIndex(), mode = hcMode(), today = isoDate(new Date());
  let list, base, entry;
  if (mode === 'search' || mode === 'range') { entry = hcEntry({ kind: mode, from: mode === 'range' ? (f.from || '') : '', to: mode === 'range' ? (f.to || '') : '' }); list = base = entry.items; }
  else {
    entry = hcMonthEntry(f.ym);
    if (mode === 'day') { list = base = entry.byDay.get(f.day) || []; }
    else { base = entry.items; list = [f.anchor].concat(f.tail).reduce((a, ym) => a.concat(hcMonthEntry(ym).items), []); }
  }
  return { f, idx, mode, today, entry, base, list };
}
const hcCatFilter = (items, cats) => (cats && cats.length) ? items.filter(i => hcCatMatch(i, cats)) : items;
/* lista exibida = consulta do período + categorias (a ordenação escolhida em Organização envolve esta função) */
function histItems() { const V = hcView(); return hcCatFilter(V.list, V.f.cats); }
const hcCanTail = () => { try { return typeof gxo !== 'function' || gxo('org_view', 'hsort') === 'date_desc'; } catch (e) { return true; } };
function hcTailNext() { /* próximo mês anterior com registros, ainda fora da lista */
  const f = S.hist, idx = hcIndex(); if (hcMode() !== 'month' || !hcCanTail()) return '';
  let m = f.tail.length ? f.tail[f.tail.length - 1] : f.anchor; const first = hcYM(idx.first);
  while (m > first) { m = hcAddMonths(m, -1); if (idx.months.has(m)) return m; }
  return '';
}
const hcTitle = V => V.mode === 'day' ? HD_WD[hcWeekday(V.f.day)] + ', ' + fmtDate(V.f.day) : V.mode === 'month' ? hcMonthName(V.f.ym) : V.mode === 'search' ? 'Busca em todo o histórico' : 'Período ' + (V.f.from && V.f.to ? fmtDate(V.f.from) + ' a ' + fmtDate(V.f.to) : V.f.from ? 'a partir de ' + fmtDate(V.f.from) : 'até ' + fmtDate(V.f.to));
const hcN = V => hcCatFilter(V.base, V.f.cats).length;

/* ---------- peças da tela ---------- */
const hcSvg = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${HC_IC[k] || ''}</svg>`;
function hcMonthsHTML(V) {
  const sel = V.mode === 'month' || V.mode === 'day' ? V.f.ym : '';
  return hcMonthStrip(V.idx, V.today).map(ym => { const has = V.idx.months.has(ym), n = has ? V.idx.months.get(ym).n : 0;
    return `<button type="button" class="hc-m${ym === sel ? ' sel' : ''}${has ? ' has' : ' off'}" data-hc="m" data-ym="${ym}" aria-pressed="${ym === sel}" aria-label="${hcMonthName(ym)}${has ? ', com registros' : ', sem registros'}"><span>${HC_MON3[+ym.slice(5, 7) - 1]}</span><small>${ym.slice(0, 4)}</small>${has ? '<i class="dot" aria-hidden="true"></i>' : ''}</button>`; }).join('');
}
function hcDaysHTML(V) {
  const f = V.f;
  if (V.mode === 'search') return `<div class="hc-info"><span>Buscando “${esc(f.q)}” em todo o histórico</span><button type="button" class="btn sm" data-hc="sclear">Voltar ao calendário</button></div>`;
  if (V.mode === 'range') return `<div class="hc-info"><span>${esc(hcTitle(V))}</span><button type="button" class="btn sm" data-hc="rclear">Ver por mês</button></div>`;
  const cnt = new Map(); V.entry.items.forEach(i => { if (hcCatMatch(i, f.cats)) cnt.set(i.date, (cnt.get(i.date) || 0) + 1); });
  let h = `<button type="button" class="hc-d hc-all${V.mode === 'month' ? ' sel' : ''}" data-hc="mall" aria-pressed="${V.mode === 'month'}" aria-label="Mês inteiro"><small>mês</small><b>todo</b></button>`;
  hcMonthDays(f.ym).forEach(d => { const n = cnt.get(d) || 0, fut = d > V.today, sel = V.mode === 'day' && f.day === d, foc = V.mode === 'month' && f.fday === d;
    h += `<button type="button" class="hc-d${sel ? ' sel' : ''}${foc ? ' foc' : ''}${n ? ' has' : ' off'}" data-hc="d" data-d="${d}" ${fut ? 'disabled' : ''} aria-pressed="${sel}" aria-label="${HD_WD[hcWeekday(d)]}, ${fmtDate(d)}${n ? ', ' + n + (n === 1 ? ' acontecimento' : ' acontecimentos') : ', sem registros'}"><small>${HC_WD3[hcWeekday(d)]}</small><b>${+d.slice(8)}</b>${n ? '<i class="dot" aria-hidden="true"></i>' : ''}</button>`; });
  return h;
}
function hcCatsHTML(V) {
  const c = hcCatCounts(V.base), tot = hcTotals(), f = V.f, all = !f.cats.length;
  let h = `<button type="button" class="hc-c${all ? ' on' : ''}" data-hc="call" aria-pressed="${all}"><span>Todas</span><em>${V.base.length}</em></button>`;
  HC_CATS.forEach(k => { if (!tot[k.k]) return; const on = f.cats.includes(k.k);
    h += `<button type="button" class="hc-c${on ? ' on' : ''}${c[k.k] ? '' : ' off'}" data-hc="c" data-k="${k.k}" aria-pressed="${on}">${hcSvg(k.k)}<span>${k.n}</span><em>${c[k.k]}</em></button>`; });
  return h;
}
function hcSumHTML(V) {
  const n = hcN(V), cl = V.f.cats.map(k => HC_CATS.find(c => c.k === k).n);
  return `<b>${esc(hcTitle(V))}</b> · <span class="num">${n}</span> <span>${n === 1 ? 'acontecimento' : 'acontecimentos'}</span>${cl.length ? `<span class="hc-flt">${cl.join(' + ')}</span>` : ''}`;
}
function hcNavHTML() {
  const V = hcView();
  return `<div id="hc-nav" class="hc-nav" aria-label="Navegação do histórico por mês, dia e categoria"><div id="hc-months" class="hc-strip hc-ms" role="group" aria-label="Meses">${hcMonthsHTML(V)}</div><div id="hc-days" class="hc-strip hc-ds" role="group" aria-label="Dias do mês">${hcDaysHTML(V)}</div><div id="hc-cats" class="hc-strip hc-cs" role="group" aria-label="Categorias de acontecimentos">${hcCatsHTML(V)}</div></div><div id="hc-sum" class="hc-sum" role="status" aria-live="polite">${hcSumHTML(V)}</div>`;
}

/* ---------- lista (em blocos) ---------- */
const hcContig = items => { for (let i = 1; i < items.length; i++) if (items[i].date > items[i - 1].date) return false; return true; };
function histRowsHTML(items, a, b) {
  const full = groupBy(items, i => i.date), mode = hcMode(); let h = '', prev = a > 0 ? items[a - 1].date : null;
  for (let k = a; k < b; k++) {
    const i = items[k], date = i.date;
    if (date !== prev) {
      if (prev && mode !== 'day' && hcYM(prev) !== hcYM(date)) h += `<div class="hc-mh" data-ym="${hcYM(date)}">${hcMonthName(hcYM(date))}</div>`;
      h += histDayHeadHTML(date, full.get(date)); prev = date;
    }
    h += histItemHTML(i);
  }
  return h;
}
function histTailHTML(items, shown) {
  if (shown < items.length) return `<div id="hc-more" class="hc-more"><button class="btn full" data-act="more">Mostrar mais (${items.length - shown})</button></div>`;
  const nx = hcTailNext(); if (nx) return `<div id="hc-more" class="hc-more" data-tail="1"><button class="btn full" data-act="more">Continuar em ${hcMonthName(nx)}</button></div>`;
  return '';
}
function histMoreHTML(items, a, b) { return histRowsHTML(items, a, b); } /* Organização envolve esta função para marcar favoritos nos blocos novos */
function hcObserve() {
  try { if (HC.io) HC.io.disconnect(); } catch (e) { } HC.io = null;
  const s = $('#hc-more'); if (!s || typeof IntersectionObserver !== 'function') return;
  const tok = HC.seq; HC.io = new IntersectionObserver(es => { if (tok !== HC.seq) return; if (es.some(e => e.isIntersecting)) hcMore(); }, { rootMargin: '900px 0px' });
  HC.io.observe(s);
}
function hcMore() {
  const list = $('#h-list'), s = $('#hc-more'); if (!list || !s || S.route !== 'historico') return;
  const f = S.hist; let items = histItems();
  for (let guard = 0; guard < 600 && HC.shown >= items.length; guard++) { const nx = hcTailNext(); if (!nx) break; f.tail.push(nx); items = histItems(); }
  /* continua do que está NA TELA (HC.shown), não do limite pedido: um mês com menos de 60 acontecimentos fazia o bloco seguinte começar no 61º e pular dias inteiros */
  const a = Math.min(HC.shown, items.length), b = Math.min(items.length, a + HC_CHUNK);
  s.remove(); if (a >= items.length) { hcObserve(); return; }
  if (!hcContig(items)) { f.limit = items.length; list.innerHTML = histListHTML(); hcObserve(); return; }
  f.limit = HC.shown = b; list.insertAdjacentHTML('beforeend', histMoreHTML(items, a, b) + histTailHTML(items, b)); hcObserve(); hcDirty();
}

/* ---------- navegação (só os toques navegam) ---------- */
const hcNavBottom = () => { const n = $('#hc-nav'); return n ? n.getBoundingClientRect().bottom : 0; };
function hcToListTop(force) { /* devolve a página ao começo da lista quando ela mudou por inteiro */
  const l = $('#h-list'), n = $('#hc-nav'); if (!l) return;
  const y = l.getBoundingClientRect().top + window.scrollY - (n ? n.getBoundingClientRect().height : 0) - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top-h')) || 64) - 14;
  if (force || window.scrollY > y) { HC.lock = Date.now() + 300; window.scrollTo({ top: Math.max(0, y), behavior: 'auto' }); setTimeout(hcSync, 330); }
}
function hcCenter(strip, el, smooth) { if (!strip || !el) return; strip.scrollTo({ left: Math.max(0, el.offsetLeft - (strip.clientWidth - el.offsetWidth) / 2), behavior: smooth ? 'smooth' : 'auto' }); }
function hcRefresh(o) {
  o = o || {}; HC.seq++; if (S.route !== 'historico') return;
  const nav = $('#hc-nav'); if (!nav) { render(); return; }
  const V = hcView();
  $('#hc-months').innerHTML = hcMonthsHTML(V); $('#hc-days').innerHTML = hcDaysHTML(V); $('#hc-cats').innerHTML = hcCatsHTML(V); $('#hc-sum').innerHTML = hcSumHTML(V);
  if (!o.keepList) { const l = $('#h-list'); if (l) l.innerHTML = histListHTML(); hcObserve(); hcDirty(); }
  const sm = $('details.more summary'); if (sm) { const n = histActive(); sm.textContent = 'Filtros' + (n ? ` · ${n} ativo${n > 1 ? 's' : ''}` : ''); }
  hcCenter($('#hc-months'), $('#hc-months .sel'), o.smooth !== false); hcCenter($('#hc-days'), $('#hc-days .sel, #hc-days .foc'), o.smooth !== false);
  if (o.top) hcToListTop(o.top === 'force');
}
function hcSelMonth(ym) {
  const f = S.hist; if (!hcValidYM(ym)) return;
  if (f.q) { f.q = ''; const q = $('#h-q'); if (q) q.value = ''; } f.from = ''; f.to = '';
  Object.assign(f, { follow: ym >= hcYM(isoDate(new Date())), ym, anchor: ym, tail: [], day: '', fday: '', limit: HC_CHUNK });
  hcRefresh({ top: 'force' });
}
function hcSelDay(d) {
  const f = S.hist; if (!hcValidDate(d)) return;
  if (f.day === d) { hcSelAll(d); return; }
  Object.assign(f, { follow: false, ym: hcYM(d), anchor: hcYM(d), tail: [], day: d, fday: d, limit: HC_CHUNK });
  hcRefresh({ top: 'force' });
}
function hcSelAll(focus) { /* volta à visão do mês inteiro, sem perder o mês; se houver um dia em foco, a lista vai até ele */
  const f = S.hist, d = focus || f.day; Object.assign(f, { day: '', anchor: f.ym, tail: [], fday: d || '', limit: HC_CHUNK });
  if (d) { const its = histItems(), k = its.findIndex(i => i.date === d); if (k >= 0) f.limit = Math.max(HC_CHUNK, k + 30); }
  hcRefresh({ keepList: false }); if (d) hcGoDay(d);
}
function hcGoDay(d) { const el = $(`#h-list .day-h[data-d="${d}"]`); if (!el) return false; HC.lock = Date.now() + 400; window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - hcNavBottom() - 8), behavior: 'auto' }); setTimeout(hcSync, 430); return true; }
function hcToggleCat(k) {
  const f = S.hist; if (!HC_CAT_KEYS.includes(k)) return; const i = f.cats.indexOf(k); if (i >= 0) f.cats.splice(i, 1); else f.cats.push(k);
  Object.assign(f, { limit: HC_CHUNK, tail: [], anchor: f.ym }); hcRefresh({ top: true });
}
function hcClearCats() { const f = S.hist; f.cats = []; Object.assign(f, { limit: HC_CHUNK, tail: [], anchor: f.ym }); hcRefresh({ top: true }); }
/* virada do dia com o Histórico aberto */
setInterval(() => { if (S.route === 'historico' && HC.today && HC.today !== isoDate(new Date()) && !document.getElementById('sheet-bg')) render(); }, 30000);
document.addEventListener('click', e => {
  const el = e.target.closest && e.target.closest('[data-hc]'); if (!el || S.route !== 'historico') return;
  const a = el.dataset.hc;
  if (a === 'm') hcSelMonth(el.dataset.ym); else if (a === 'd') hcSelDay(el.dataset.d); else if (a === 'mall') hcSelAll(); else if (a === 'c') hcToggleCat(el.dataset.k); else if (a === 'call') hcClearCats();
  else if (a === 'rclear') { const f = S.hist, ym = hcYM(f.to || f.from); f.from = f.to = ''; hcSelMonth(hcValidYM(ym) ? ym : hcInitialMonth(hcIndex(), isoDate(new Date()))); const i1 = $('#h-from'), i2 = $('#h-to'); if (i1) i1.value = ''; if (i2) i2.value = ''; }
  else if (a === 'sclear') { const f = S.hist; f.q = ''; const q = $('#h-q'); if (q) q.value = ''; Object.assign(f, { limit: HC_CHUNK }); hcRefresh({ top: 'force' }); }
});

/* ---------- sincronização rolagem → faixas (só destaca; nunca navega) ---------- */
let hcHeads = null;
const hcDirty = () => { hcHeads = null; };
function hcSync() {
  if (S.route !== 'historico' || Date.now() < HC.lock || hcMode() !== 'month') return;
  const heads = hcHeads || (hcHeads = $$('#h-list .day-h')); if (!heads.length) return;
  const line = hcNavBottom() + 6; let lo = 0, hi = heads.length - 1, ans = 0;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (heads[mid].getBoundingClientRect().top <= line) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
  const d = heads[ans].dataset.d, f = S.hist; if (!d || d === f.fday) return;
  f.fday = d; const ym = hcYM(d);
  if (ym !== f.ym) { f.ym = ym; const V = hcView(); $('#hc-months').innerHTML = hcMonthsHTML(V); $('#hc-days').innerHTML = hcDaysHTML(V); $('#hc-cats').innerHTML = hcCatsHTML(V); $('#hc-sum').innerHTML = hcSumHTML(V); hcCenter($('#hc-months'), $('#hc-months .sel'), true); }
  else { $$('#hc-days .foc').forEach(n => n.classList.remove('foc')); const c = $(`#hc-days [data-d="${d}"]`); if (c) c.classList.add('foc'); }
  hcCenter($('#hc-days'), $('#hc-days .foc'), true);
}
window.addEventListener('scroll', () => { if (S.route !== 'historico' || HC.raf) return; HC.raf = requestAnimationFrame(() => { HC.raf = 0; hcSync(); }); }, { passive: true });

/* ---------- montagem depois de cada desenho da tela ---------- */
function hcMount(route) {
  if (route !== 'historico') { try { if (HC.io) HC.io.disconnect(); } catch (e) { } HC.io = null; return; }
  HC.seq++; hcDirty(); hcObserve();
  hcCenter($('#hc-months'), $('#hc-months .sel'), false); hcCenter($('#hc-days'), $('#hc-days .sel, #hc-days .foc'), false);
}
/* abre o histórico no dia (e horário) pedido: usado pelo Início */
function histScrollTo(date, time, quiet) {
  const idx = hcIndex(), f = S.hist; if (!hcValidDate(date) || !idx.dates.length) return;
  const off = d => Math.abs(mkTs(d, '12:00') - mkTs(date, '12:00')), near = idx.dates.reduce((a, b) => off(b) < off(a) || (off(b) === off(a) && b < a) ? b : a);
  Object.assign(f, { q: '', from: '', to: '', day: '', cats: [], ym: hcYM(near), anchor: hcYM(near), tail: [], fday: near, limit: HC_CHUNK });
  let items = histItems(), target = items.find(i => i.date === near);
  if (target && time && near === date) { const want = mkTs(date, time); target = items.filter(i => i.date === near).sort((a, b) => Math.abs(a.ts - want) - Math.abs(b.ts - want))[0]; }
  const k = target ? items.indexOf(target) : 0; f.limit = Math.max(HC_CHUNK, k + 30);
  hcRefresh({ keepList: false, smooth: false });
  const el = target && time && near === date ? $(`#h-list [data-key="${itKey(target)}"]`) : $(`#h-list .day-h[data-d="${near}"]`); if (!el) return;
  HC.lock = Date.now() + 400; window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - hcNavBottom() - 8), behavior: 'auto' }); setTimeout(hcSync, 430);
  $$('#h-list .flash').forEach(n => n.classList.remove('flash')); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 2200);
  if (!quiet && near !== date) toast('Sem registros em ' + fmtDate(date) + '. Mostrando o dia mais próximo: ' + fmtDate(near) + '.');
}
