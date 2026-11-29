/* ================= Cálculo de bolus (alimentos, refeições e registro por dia) =================
   Regra configurada pela própria pessoa: 1 Ui cobre X g de carboidrato líquido, sem fator de correção. O resultado é a divisão exata; arredondar só vale com regra individual configurada.
   O app não olha a glicemia para sugerir dose. Confira sempre antes de aplicar e siga o plano do seu médico. */
const BL_PUBLIC = !!window.TB_PUBLIC; /* versão pública (APK): sem alimentos, refeições nem razão pré-definidos */
/* Razão insulina/carboidrato: a geral (S.bl.ratio) vale para todo período, e cada período pode ter a sua (S.bl.ratios[id]). São sempre digitadas pela pessoa. */
/* Nenhuma razão vem pré-preenchida. Só vale número entre 1 e 200 digitado/confirmado pela pessoa; sem isso o app não calcula dose.
   S.bl.ratioSrc: 'user' = digitada ou confirmada pela pessoa; 'legacy' = 15 que pode ter vindo só do padrão antigo (preservado, mas NÃO usado até a pessoa confirmar). */
const blNumV = v => typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v.trim().replace(',', '.')) : NaN);
const blValid = v => typeof v === 'number' && isFinite(v) && v >= 1 && v <= 200;
const blGen = () => blValid(S.bl.ratio) && S.bl.ratioSrc !== 'legacy' ? S.bl.ratio : null;
const blLegacy = () => blValid(S.bl.ratio) && S.bl.ratioSrc === 'legacy';
const blRatioOf = id => { const r = S.bl.ratios && S.bl.ratios[id]; return blValid(r) ? r : blGen(); };
const blRule = id => id ? blRatioOf(id) != null : (blGen() != null || BL_MEALS.some(m => blRatioOf(m.id) != null));
const BL_MEALS = [
  { id: 'cafe', name: 'Café da manhã', short: 'Café', ic: 'cafe' },
  { id: 'almoco', name: 'Almoço', short: 'Almoço', ic: 'almoco' },
  { id: 'lanche', name: 'Lanche da tarde', short: 'Lanche', ic: 'lanche' },
  { id: 'jantar', name: 'Jantar', short: 'Jantar', ic: 'jantar' },
  { id: 'ceia', name: 'Ceia', short: 'Ceia', ic: 'ceia' }
];
const BL_FOODS = [
  { id: 'leite', name: 'Leite em pó integral Itambé', basis: 'g', unit: 'g', kcal: 129 / 26 * 100, carb: 10 / 26 * 100, prot: 6.5 / 26 * 100, fat: 7 / 26 * 100, fiber: 0, est: false },
  { id: 'whey', gpu: 30, name: 'Whey Muscle Up', basis: 'un', unit: 'dose', kcal: 115, carb: 3.6, prot: 24, fat: 1.5, fiber: 0, est: true },
  { id: 'linhaca', gpu: 10, name: 'Farinha de linhaça', basis: 'un', unit: 'colher de sopa', kcal: 50, carb: 4.3, prot: 1.4, fat: 3.2, fiber: 3.4, est: true },
  { id: 'chia', gpu: 12, name: 'Semente de chia', basis: 'un', unit: 'colher de sopa', kcal: 58, carb: 5, prot: 2, fat: 3.7, fiber: 4.1, est: true },
  { id: 'psyllium', name: 'Psyllium', basis: 'g', unit: 'g', kcal: 200, carb: 80, prot: 2, fat: 0.5, fiber: 75, est: true },
  { id: 'pao', gpu: 50, name: 'Pão francês', basis: 'un', unit: 'un', kcal: 150, carb: 29.3, prot: 4, fat: 1.6, fiber: 1.2, est: true },
  { id: 'ovo', gpu: 50, name: 'Ovo', basis: 'un', unit: 'un', kcal: 72, carb: 0.4, prot: 6.3, fat: 4.8, fiber: 0, est: true },
  { id: 'margarina', gpu: 5, name: 'Margarina', basis: 'un', unit: 'colher de chá', kcal: 36, carb: 0, prot: 0, fat: 4, fiber: 0, est: true },
  { id: 'arroz', name: 'Arroz parboilizado cozido', basis: 'g', unit: 'g', kcal: 123, carb: 26, prot: 2.6, fat: 0.3, fiber: 1, est: true },
  { id: 'feijao', name: 'Feijão de corda cozido', basis: 'g', unit: 'g', kcal: 80, carb: 14, prot: 5.5, fat: 0.5, fiber: 4.5, est: true },
  { id: 'macarrao', name: 'Macarrão Bonsabor pronto', basis: 'g', unit: 'g', kcal: 127, carb: 27, prot: 3.6, fat: 0.5, fiber: 1.1, est: false },
  { id: 'frango', name: 'Sobrecoxa de frango frita', basis: 'g', unit: 'g', kcal: 260, carb: 0, prot: 26, fat: 17, fiber: 0, est: true },
  { id: 'arroz-leite', name: 'Arroz de leite (sem açúcar)', basis: 'g', unit: 'g', kcal: 110, carb: 17, prot: 3, fat: 3, fiber: 0.5, est: true }
];
const BL_TPL = {
  cafe: [{ f: 'leite', q: 37 }, { f: 'whey', q: 1 }, { f: 'linhaca', q: 1 }, { f: 'chia', q: 1 }, { f: 'psyllium', q: 4 }, { f: 'pao', q: 2 }, { f: 'ovo', q: 1 }, { f: 'margarina', q: 0.5 }],
  almoco: [{ f: 'arroz', q: 100 }, { f: 'feijao', q: 125 }, { f: 'macarrao', q: 275 }], jantar: [], lanche: [], ceia: []
};
const blClone = o => JSON.parse(JSON.stringify(o));
function blDefault() { return blNorm(blSeed(blDefault0())); }
function blDefault0() { if (BL_PUBLIC) return { v: 1, ratio: null, ratioSrc: null, bolusOn: { cafe: true, almoco: true, lanche: false, jantar: false, ceia: false }, foods: [], tpl: { sem: blEmptyM(), fds: blEmptyM() }, days: {}, meals: [], ratios: {}, rhist: [], rlog: [] };
  return { v: 1, ratio: null, ratioSrc: null, bolusOn: { cafe: true, almoco: true, lanche: false, jantar: false, ceia: false }, foods: blClone(BL_FOODS), tpl: { sem: blClone(BL_TPL), fds: blClone(BL_TPL) }, days: {}, meals: [], ratios: {}, rhist: [], rlog: [] }; }
S.bl = blDefault();
S.blUi = { tab: 'cafe', date: null, pend: null, busy: false, msg: {} };
let blTimer = null;
function blSave() { clearTimeout(blTimer); blTimer = setTimeout(blFlush, 120); }
let blReady = false; /* só grava depois de ler o que já estava salvo: evita sobrescrever os dados com o padrão se o app for ao segundo plano durante a abertura */
function blFlush() { clearTimeout(blTimer); if (!blReady) return; try { Store.put('meta', { id: 'bolus', value: S.bl }); } catch (e) { } }
document.addEventListener('visibilitychange', () => { if (document.hidden) blFlush(); });
window.addEventListener('pagehide', blFlush);
function blHasData() { return Object.keys(S.bl.days || {}).length > 0 || (S.bl.meals || []).length > 0 || (S.bl.rlog || []).length > 0; }
/* ---- Cálculo do GLUXO × insulina efetivamente aplicada (PROMPT 3) ----
   Cálculo (nunca é aplicação): ex = resultado matemático exato, adj/rnd = ajuste só se houver regra da pessoa, ratio = razão usada, net = carboidratos líquidos, calcTs = quando foi calculado.
   Registros antigos só têm "ui": era o valor do cálculo já arredondado, e continua sendo tratado como cálculo anterior, nunca como aplicação.
   Aplicação (só o que a pessoa informa): app = { st: 'sim', u, it, tm } (quantidade, tipo e horário da aplicação) | { st: 'nao' } (informou que não aplicou) | ausente = não informada.
   Ausência de informação não é zero e nada é preenchido a partir do cálculo. */
const blCleanApp = a => { if (!a || typeof a !== 'object') return null; if (a.st === 'nao') return { st: 'nao' }; const u = blNumV(a.u); return a.st === 'sim' && isFinite(u) && u > 0 && u <= 500 ? { st: 'sim', u, it: String(a.it || '').slice(0, 40), tm: /^\d{2}:\d{2}$/.test(a.tm) ? a.tm : '' } : null; };
const blAppU = m => m && m.app && m.app.st === 'sim' ? m.app.u : null; /* Ui aplicadas informadas; null = não informado (nunca 0) */
function blAppTag(m) { const a = m && m.app; return a && a.st === 'sim' ? `<span class="tag">Insulina aplicada ${fn(a.u, 1)} Ui${a.it ? ' · ' + esc(a.it) : ''}${a.tm ? ' · às ' + esc(a.tm) : ''}</span>` : a && a.st === 'nao' ? '<span class="tag">Sem aplicação (informado)</span>' : '<span class="tag">Refeição registrada sem aplicação informada</span>'; }
function blCleanMeals(l) { return (Array.isArray(l) ? l : []).filter(m => m && typeof m.id === 'string' && typeof m.ts === 'number' && /^\d{4}-\d{2}-\d{2}$/.test(m.date) && typeof m.net === 'number' && isFinite(m.net)).map(m => ({ id: m.id, ts: m.ts, date: m.date, time: String(m.time || '').slice(0, 5), meal: BL_MEALS.some(x => x.id === m.meal) ? m.meal : 'lanche', net: m.net, carb: +m.carb || 0, fiber: +m.fiber || 0, prot: +m.prot || 0, fat: +m.fat || 0, kcal: +m.kcal || 0, ui: typeof m.ui === 'number' && isFinite(m.ui) && m.ui >= 0 ? m.ui : null, calcTs: typeof m.calcTs === 'number' && isFinite(m.calcTs) ? m.calcTs : null, app: blCleanApp(m.app), ex: typeof m.ex === 'number' && isFinite(m.ex) && m.ex >= 0 ? m.ex : null, adj: typeof m.adj === 'number' && isFinite(m.adj) && m.adj >= 0 ? m.adj : null, rnd: blCleanRnd(m.rnd), ratio: blValid(+m.ratio) ? +m.ratio : null, ...mcCleanLog(m) })); }
/* Classifica a razão geral guardada. O app antigo (não público) gravava 15 sozinho: um 15 sem prova de que a pessoa o digitou fica 'legacy'.
   Qualquer outro valor nunca veio do padrão, então é da pessoa. Prova de 15 digitado: último registro 'geral' do histórico de alterações = 15. */
function blRatioClass(v) {
  const r = blNumV(v && v.ratio); if (!blValid(r)) return { ratio: null, src: null };
  if (v.ratioSrc === 'user' || v.ratioSrc === 'legacy') return { ratio: r, src: v.ratioSrc };
  if (BL_PUBLIC || r !== 15) return { ratio: r, src: 'user' };
  const g = blCleanRhist(v.rhist).filter(x => x.p === 'geral').pop();
  return { ratio: r, src: g && g.v === 15 ? 'user' : 'legacy' };
}
function blLoad(v) {
  if (!v || typeof v !== 'object' || !Array.isArray(v.foods) || !v.tpl || typeof v.tpl !== 'object') return;
  const d = blDefault(), ok = x => x && typeof x === 'object';
  const rc = blRatioClass(v);
  S.bl = { v: 1, ratio: rc.ratio, ratioSrc: rc.src, bolusOn: { ...d.bolusOn, ...(ok(v.bolusOn) ? v.bolusOn : {}) }, foods: v.foods.filter(f => f && f.id && typeof f.name === 'string'), tpl: { sem: ok(v.tpl.sem) ? blCleanMM(v.tpl.sem) : d.tpl.sem, fds: ok(v.tpl.fds) ? blCleanMM(v.tpl.fds) : d.tpl.fds }, days: blCleanDays(v.days), meals: blCleanMeals(v.meals), ratios: blCleanRatios(v.ratios), rhist: blCleanRhist(v.rhist), rlog: blCleanRlog(v.rlog), seed: v.seed };
  const rn = blCleanRnd(v.rnd); if (rn) S.bl.rnd = rn; /* só existe com regra individual válida: sem ela o objeto continua igual ao padrão (blDirty) */
  blSeed(blNorm(S.bl));
}
/* dias e modelos vindos de backup/armazenamento: descarta só o que não tem forma de dado (dia que não é objeto, data inválida, item sem alimento); itens com quantidade inválida são mantidos e tratados pelo cálculo (inv) */
const blCleanMM = m => { const o = {}; if (m && typeof m === 'object') Object.keys(m).forEach(k => { o[k] = Array.isArray(m[k]) ? m[k].filter(it => it && typeof it === 'object' && typeof it.f === 'string') : m[k]; }); return o; };
const blCleanDays = d => { const o = {}; if (d && typeof d === 'object') Object.keys(d).forEach(k => { if (/^\d{4}-\d{2}-\d{2}$/.test(k) && d[k] && typeof d[k] === 'object' && !Array.isArray(d[k])) o[k] = blCleanMM(d[k]); }); return o; };
const blToday = () => isoDate(new Date());
const blDate = () => S.blUi.date || blToday();
function blAdd(d, n) { const [y, m, dd] = d.split('-').map(Number); return isoDate(new Date(y, m - 1, dd + n)); }
function blWeekend(d) { const [y, m, dd] = d.split('-').map(Number), g = new Date(y, m - 1, dd).getDay(); return g === 0 || g === 6; }
const blTpl = d => blWeekend(d) ? S.bl.tpl.fds : S.bl.tpl.sem;
function blM(w) { const d = blDate(); if (S.bl.days[d]) return S.bl.days[d]; const m = blNorm({ tpl: { sem: blClone(blTpl(d)) } }).tpl.sem; if (w) { S.bl.days[d] = m; const el = $('#bl-dstat'); if (el) { el.textContent = 'Registrado'; el.classList.add('on'); } } return m; }
function blEach(fn) { Object.values(S.bl.days).forEach(fn); fn(S.bl.tpl.sem); fn(S.bl.tpl.fds); }
const blFood = id => S.bl.foods.find(f => f.id === id) || null;
const blUnit = f => f.basis === 'g' ? 'g' : (f.unit || 'un');
const blMeal = id => BL_MEALS.find(m => m.id === id);
const blN = (v, d = 1) => (v == null || isNaN(v)) ? '—' : v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
/* Única conta nutricional do app (bolus, resumo, dia e registro usam esta): quantidade → carboidratos totais, fibras, líquidos, proteínas, gorduras e calorias.
   Entrada inválida nunca vira número "aparentemente válido": quantidade não numérica/negativa, "g" sem "g por unidade" cadastrado, ou carboidrato/fibra ausente ou inválido
   marcam inv = true e os valores afetados ficam NaN (aparecem como "—"); quantidade vazia ou zero também marca inv (a refeição não está completa). Os valores cadastrados nunca são alterados. */
function blCalc(it) {
  const f = blFood(it.f); if (!f) return null;
  const nv = v => { if (v == null || (typeof v === 'string' && v.trim() === '')) return null; const n = blNumV(v); return isFinite(n) && n >= 0 ? n : null; };
  const empty = it.q == null || (typeof it.q === 'string' && it.q.trim() === ''), qn = empty ? 0 : blNumV(it.q), qbad = !empty && !(isFinite(qn) && qn >= 0);
  const unitBad = f.basis !== 'g' && it.u === 'g' && !(f.gpu > 0); /* gramas só convertem com "g por unidade" */
  const k = qbad || unitBad ? NaN : f.basis === 'g' ? qn / 100 : (it.u === 'g' ? qn / f.gpu : qn);
  const cb = nv(f.carb), fb = nv(f.fiber), pb = nv(f.prot), gb = nv(f.fat), kb = nv(f.kcal), v = b => b == null ? NaN : b * k;
  const carb = v(cb), fiber = v(fb), net = isFinite(carb) && isFinite(fiber) ? Math.max(0, carb - fiber) : NaN;
  const why = qbad ? 'qtd' : empty || qn === 0 ? 'vazia' : unitBad ? 'unid' : cb == null || fb == null ? 'dado' : null;
  return { f, q: it.q, carb, fiber, net, prot: v(pb), fat: v(gb), kcal: v(kb), inv: why !== null, why };
}
function blSum(id, mm) {
  const t = { carb: 0, fiber: 0, net: 0, prot: 0, fat: 0, kcal: 0, est: false, rows: [], inv: 0, gone: 0 };
  ((mm || blM())[id] || []).forEach(it => { const c = it && blCalc(it); if (!c) { t.inv++; t.gone++; return; } t.rows.push(c); if (c.inv) t.inv++; ['carb', 'fiber', 'net', 'prot', 'fat', 'kcal'].forEach(k => { if (isFinite(c[k])) t[k] += c[k]; }); if (c.f.est) t.est = true; });
  return t;
}
/* ---- Resultado matemático × arredondamento × apresentação (BL-CORE) ----
   1) exato: net / razão, sem arredondar, é o que se guarda e se reutiliza.
   2) apresentação: BL_PREC casas decimais só ao mostrar; o valor completo nunca é cortado.
   3) arredondamento: só existe se a pessoa tiver configurado uma regra própria (S.bl.rnd = { mode, step }). Nenhuma regra vem pré-definida e o app não sugere qual usar.
   Sem regra, a quantidade aplicável segue o plano individual e a precisão do dispositivo da pessoa. */
const BL_PREC = 2;
const BL_RND_MODES = ['nearest', 'floor', 'ceil'];
const blCleanRnd = r => { if (!r || typeof r !== 'object') return null; const s = blNumV(r.step); return BL_RND_MODES.indexOf(r.mode) >= 0 && isFinite(s) && s > 0 && s <= 10 ? { mode: r.mode, step: s } : null; };
const blRoundRule = () => blCleanRnd(S.bl && S.bl.rnd);
const blExact = (net, ratio) => typeof net === 'number' && isFinite(net) && net >= 0 && blValid(ratio) ? net / ratio : null; /* null = sem razão válida ou carboidrato inválido: nunca 0 Ui */
const blRoundBy = (x, rule) => { if (x == null || !isFinite(x) || !rule) return null; const q = x / rule.step, k = rule.mode === 'floor' ? Math.floor(q + 1e-9) : rule.mode === 'ceil' ? Math.ceil(q - 1e-9) : Math.round(q); return +(k * rule.step).toFixed(6); };
function blDoseCalc(net, id) { /* carboidratos líquidos considerados, razão usada, resultado exato e, se houver regra configurada, o ajustado */
  const r = blRatioOf(id), ex = blExact(net, r), rule = ex == null ? null : blRoundRule();
  return { net: typeof net === 'number' && isFinite(net) ? net : null, ratio: r, exact: ex, rule, adjusted: rule ? blRoundBy(ex, rule) : null };
}
const blDose = (net, id) => blDoseCalc(net, id).exact; /* resultado matemático exato (sem arredondar) */
/* Ponto único de decisão "há dose calculável?" a partir da soma da refeição (blSum). Sem alimentos, com item inválido/incompleto ou sem razão: exact = null e why diz o motivo.
   why: 'vazia' | 'invalida' | 'razao' | 'resultado' | null (calculável). Nunca devolve 0 Ui por falta de dado. */
function blDoseOf(t, id) {
  const empty = !t || !t.rows || !t.rows.length, bad = !empty && t.inv > 0, c = blDoseCalc(empty || bad ? null : t.net, id);
  c.why = empty ? 'vazia' : bad ? 'invalida' : c.ratio == null ? 'razao' : c.exact == null ? 'resultado' : null;
  return c;
}
const BL_WHY = { vazia: 'refeição sem alimentos', invalida: 'há alimentos sem quantidade válida ou com dado nutricional inválido', razao: 'falta a razão', resultado: 'resultado matemático inválido' };
const blFmtX = x => x == null || !isFinite(x) ? '—' : fn(x, BL_PREC);
const blApprox = x => x != null && isFinite(x) && Math.abs(+x.toFixed(BL_PREC) - x) > 1e-9;
const blXtxt = x => (blApprox(x) ? '≈ ' : '') + blFmtX(x);
const blRuleTxt = r => r ? ({ nearest: 'mais próximo', floor: 'para baixo', ceil: 'para cima' })[r.mode] + ', passo de ' + fn(r.step, 3) + ' Ui' : '';
/* registro de "Refeição feita": ex = exato (novo); só ui = valor já arredondado por versão anterior (o exato não foi guardado e não é reconstruído) */
const blLogCalc = m => m && m.ex != null ? { kind: 'exact', v: m.ex, adj: m.adj != null ? m.adj : null, rnd: m.rnd || null } : (m && m.ui != null ? { kind: 'legacy', v: m.ui } : null);
const blLogShort = m => { const c = blLogCalc(m); return c ? (c.kind === 'exact' ? blXtxt(c.v) + ' Ui' : c.v + ' Ui (arredondado)') : ''; };
/* /BL-CORE */
const blOn = id => !!S.bl.bolusOn[id];
const blIc = k => `<svg class="mi" viewBox="0 0 24 24" aria-hidden="true">${k === 'razao' ? '<path d="M5 19L19 5M7.5 8.5a2 2 0 100-4 2 2 0 000 4zM16.5 19.5a2 2 0 100-4 2 2 0 000 4z"/>' : k === 'dia' ? '<path d="M18 5H6l6 7-6 7h12"/>' : k === 'alimentos' ? '<path d="M12 8c-2.5-2-7-1-7 4.5C5 17 8 21 10.5 21c.8 0 1-.5 1.5-.5s.7.5 1.5.5c2.5 0 5.5-4 5.5-8.5C19 7 14.5 6 12 8zM12 8c0-2 1-3.5 3-4.5"/>' : MIC[k]}</svg>`;


/* ---- Refeição feita: card no histórico (sem lista de alimentos) ---- */
const blMeals = () => S.bl.meals || (S.bl.meals = []);
function histMealItems() {
  const f = S.hist; if (f.band || f.ctx || f.mark) return [];
  const q = norm(f.q);
  return blMeals().filter(x => {
    if (f.meal && x.meal !== f.meal) return false;
    if (f.from && x.date < f.from) return false; if (f.to && x.date > f.to) return false;
    if (q) { const hay = norm(['refeicao refeicoes feita carboidratos liquidos bolus calculado', (blMeal(x.meal) || {}).name, fmtDate(x.date), x.date, x.time, blN(x.net, 0) + ' g', blLogCalc(x) ? 'ui unidades calculo ' + blLogShort(x) : '', x.app && x.app.st === 'sim' ? 'insulina aplicada ' + x.app.u + ' ui ' + (x.app.it || '') : x.app ? 'sem aplicacao' : 'sem aplicacao informada'].join(' ')); if (!hay.includes(q)) return false; }
    return true;
  });
}
function mealLogHTML(m, where) {
  const meal = blMeal(m.meal) || { name: 'Refeição', ic: 'refeicao' };
  return `<button class="rec meal" data-key="m${m.id}" data-ts="${m.ts}" data-act="mlog-edit" data-id="${m.id}"><span class="tm num ic"><svg class="mi" viewBox="0 0 24 24" aria-hidden="true">${MIC[meal.ic] || MIC.refeicao}</svg><i class="mi-l">${esc(m.time)}</i></span>
    <span class="info"><span class="badge meal-b">${esc(meal.name)}</span><span class="chips">${m.mn ? `<span class="tag">${esc(m.mn)}</span>` : ''}${blLogCalc(m) ? `<span class="tag">${blLogCalc(m).kind === 'exact' ? 'Bolus calculado ' : 'Bolus calculado (registro anterior) '}${blLogShort(m)}</span>` : ''}${blAppTag(m)}<span class="tag">tot. ${blN(m.carb, 0)} g</span><span class="tag">fibras ${blN(m.fiber, 0)} g</span><span class="tag">${blN(m.kcal, 0)} kcal</span></span></span>
    <span class="gl num">${blN(m.net, 0)}<small>g líq.</small></span></button>`;
}
function blMealsOf(d, id) { return blMeals().filter(x => x.date === d && (!id || x.meal === id)).sort((a, b) => a.ts - b.ts); }
function blDoneHTML(id) {
  const t = blSum(id), list = blMealsOf(blDate(), id), meal = blMeal(id), okr = t.rows.length > 0 && !t.inv, cd = okr && blOn(id) && blRule(id) ? blDoseOf(t, id) : null;
  const hist = blMeals().some(x => x.meal === id);
  return `<button class="btn pri full bl-reg" data-bl="mealdone" data-meal="${id}" ${okr ? '' : 'disabled'}>✓ Refeição feita · adicionar ao histórico</button>
    <p class="hint bl-reg-h">${okr ? `Guarda no histórico o horário e os totais desta refeição (${blN(t.net)} g líquidos${cd && cd.exact != null ? ', bolus calculado ' + blXtxt(cd.exact) + ' Ui, só como referência' : ''}), sem a lista de alimentos. Não registra insulina aplicada.` : t.rows.length ? 'Informe uma quantidade válida para cada alimento (ou remova o item) para poder registrar a refeição.' : 'Adicione alimentos para poder registrar a refeição.'}</p>
    ${list.length ? `<div class="stack bl-reg-l">${list.map(m => mealLogHTML(m)).join('')}</div>` : ''}
    <div class="bl-sec2"><button type="button" class="bl-lk" data-act="meal-fromcalc" data-meal="${id}" ${t.rows.length ? '' : 'disabled'}>Salvar como refeição salva</button>
    ${hist ? `<button type="button" class="bl-lk" data-bl="blh" data-meal="${id}">Histórico e comparação · ${esc(meal.short.toLowerCase())}</button>` : ''}</div>`;
}
/* campos de "Insulina aplicada": opcionais, vazios por padrão, nunca preenchidos com o cálculo */
function blAppFields(p, a, open) {
  const st = a ? a.st : 'ni', on = st === 'sim';
  return `<div class="field full"><label class="fl" for="${p}-ap">Aplicação de insulina</label><select class="in" id="${p}-ap" data-apsel="${p}"><option value="ni"${st === 'ni' ? ' selected' : ''}>Não informar</option><option value="sim"${on ? ' selected' : ''}>Apliquei insulina (informar quantidade)</option><option value="nao"${st === 'nao' ? ' selected' : ''}>Não houve aplicação</option></select></div>
    <div class="field" data-apf="${p}"${on ? '' : ' hidden'}><label class="fl">Insulina aplicada (Ui)</label>${uipHTML({ id: p + '-ui', value: on ? a.u : '', label: 'Insulina aplicada' })}</div>
    <div class="field" data-apf="${p}"${on ? '' : ' hidden'}><label class="fl" for="${p}-it">Tipo de insulina</label><input class="in" id="${p}-it" list="rl-its" maxlength="40" value="${esc(on ? a.it : '')}" placeholder="Ex.: Lispro"><datalist id="rl-its">${BL_INS.map(i => `<option value="${esc(i)}">`).join('')}</datalist></div>
    <div class="field" data-apf="${p}"${on ? '' : ' hidden'}><label class="fl" for="${p}-ta">Horário da aplicação</label><input class="in" type="time" id="${p}-ta" value="${on ? a.tm : ''}"></div>`;
}
/* lê o bloco acima: { app } (null = não informada) ou { err } */
function blAppRead(p) {
  const v = $('#' + p + '-ap').value; if (v === 'nao') return { app: { st: 'nao' } }; if (v !== 'sim') return { app: null };
  const u = blNumV($('#' + p + '-ui').value), tm = $('#' + p + '-ta').value.trim();
  if (!(u > 0 && u <= Math.max(100, S.uip.max))) return { err: 'Informe a insulina aplicada, em Ui (maior que 0), ou escolha outra opção em Aplicação de insulina.' };
  if (tm && !/^\d{2}:\d{2}$/.test(tm)) return { err: 'Horário da aplicação inválido.' };
  return { app: { st: 'sim', u, it: $('#' + p + '-it').value.trim().slice(0, 40), tm } };
}
function mealLogForm(m, id) {
  const now = new Date(), mm = m || {}, d = m ? m.date : blDate(), tm = m ? m.time : (d === isoDate(now) ? HM(now.getTime()) : '12:00'), mid = m ? m.meal : id, meal = blMeal(mid);
  const net = m ? m.net : blSum(mid).net;
  return `<h2>${m ? 'Editar refeição' : 'Refeição feita'}</h2><p class="hint" style="margin:0 0 12px">${esc(meal ? meal.name : '')} · <b class="num">${blN(net)} g</b> de carboidratos líquidos${(() => { if (m) return blLogCalc(m) ? ' · bolus calculado ' + blLogShort(m) + ' (referência, não é insulina aplicada)' : ''; const cd = blOn(mid) && blRule(mid) ? blDoseOf(blSum(mid), mid) : null; return cd && cd.exact != null ? ' · bolus calculado ' + blXtxt(cd.exact) + ' Ui (referência, não é insulina aplicada)' : ''; })()}. Os alimentos não ficam no histórico.</p>
    <form id="mlog-form" data-id="${m ? m.id : ''}" data-meal="${mid}" novalidate><div class="form-grid">
    <div class="field"><label class="fl" for="ml-dt">Data</label><input class="in" type="date" id="ml-dt" value="${d}" max="${isoDate(now)}" ${m ? '' : 'disabled'}></div>
    <div class="field"><label class="fl" for="ml-tm">Horário</label><input class="in" type="time" id="ml-tm" value="${tm}" ${m ? '' : 'autofocus'}></div></div>
    <details class="mc-det" style="margin-top:10px"${m && m.app ? ' open' : ''}><summary>Insulina aplicada (opcional)</summary><p class="hint" style="margin:8px 0">Preencha só se quiser registrar o que você aplicou. O resultado do cálculo nunca vira quantidade aplicada: sem informação, a refeição fica como "sem aplicação informada".</p><div class="form-grid">${blAppFields('ml', m && m.app)}</div></details>
    <p class="err" id="mlog-err" role="alert"></p><div class="stack" style="margin-top:10px"><button class="btn pri full" type="submit">${m ? 'Salvar' : 'Adicionar ao histórico'}</button>${m ? `<button class="btn full" type="button" data-act="mlog-del-ask" data-id="${m.id}">Excluir refeição</button>` : ''}<button class="btn full" type="button" data-act="close">Cancelar</button></div></form>`;
}
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return; const a = el.dataset.act;
  if (a === 'mlog-edit') { const m = blMeals().find(x => x.id === el.dataset.id); if (m) openSheet(mealLogForm(m)); }
  else if (a === 'mlog-del-ask') { el.dataset.act = 'mlog-del-do'; el.textContent = 'Toque de novo para excluir'; el.classList.add('pri'); }
  else if (a === 'mlog-del-do') { S.bl.meals = blMeals().filter(x => x.id !== el.dataset.id); blSave(); closeSheet(); render(); toast('Refeição excluída.'); }
  else if (a === 'meal-fromcalc') { const id = el.dataset.meal, meal = blMeal(id), t = blSum(id); if (!meal || !t.rows.length) return; mcOpenFromCalc(id); }
});
document.addEventListener('change', e => { const t = e.target; if (!t || !t.dataset || !t.dataset.apsel) return; document.querySelectorAll('[data-apf="' + t.dataset.apsel + '"]').forEach(x => { x.hidden = t.value !== 'sim'; }); });
document.addEventListener('submit', e => {
  if (e.target.id !== 'mlog-form') return; e.preventDefault();
  const f = e.target, tm = $('#ml-tm').value, old = f.dataset.id ? blMeals().find(x => x.id === f.dataset.id) : null, dt = $('#ml-dt').value || (old ? '' : blDate());
  if (f.dataset.id && !old) { closeSheet(); return; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dt)) { $('#mlog-err').textContent = 'Informe a data da refeição.'; return; }
  if (!/^\d{2}:\d{2}$/.test(tm)) { $('#mlog-err').textContent = 'Informe o horário da refeição.'; return; }
  const ts = mkTs(dt, tm); if (ts > Date.now() + 60000) { $('#mlog-err').textContent = 'O horário não pode estar no futuro.'; return; }
  const ar = blAppRead('ml'); if (ar.err) { $('#mlog-err').textContent = ar.err; return; }
  if (f.dataset.id) { const m = old; if (m) { m.date = dt; m.time = tm; m.ts = ts; if (ar.app) m.app = ar.app; else delete m.app; } } /* o cálculo guardado (ex, adj, rnd, ratio, calcTs) não é tocado na edição */
  else {
    const id = f.dataset.meal, t = blSum(id); if (!t.rows.length) { closeSheet(); return; }
    if (t.inv) { $('#mlog-err').textContent = 'Há alimentos sem quantidade válida ou com dado nutricional inválido. Corrija ou remova esses itens antes de registrar a refeição.'; return; }
    const cd = blOn(id) && blRule(id) ? blDoseOf(t, id) : null; /* guarda o resultado EXATO (ex); adj/rnd só se houver regra configurada; ui fica vazio (era o valor arredondado das versões anteriores) */
    blMeals().push({ id: uid(), ts, date: dt, time: tm, meal: id, net: t.net, carb: t.carb, fiber: t.fiber, prot: t.prot, fat: t.fat, kcal: t.kcal, ui: null, calcTs: cd && cd.exact != null ? Date.now() : null, ex: cd ? cd.exact : null, adj: cd ? cd.adjusted : null, rnd: cd && cd.exact != null ? cd.rule : null, ratio: blRatioOf(id) || null, ...(ar.app ? { app: ar.app } : {}), ...mcLogExtra(id) }); /* ui fica vazio e app só existe se a pessoa informou: o cálculo não é gravado como aplicação */
  }
  blSave(); closeSheet(); render(); toast(f.dataset.id ? 'Refeição atualizada.' : 'Refeição adicionada ao histórico.');
});

/* detalhes nutricionais (só apresentação: c vem de blCalc, no item, ou de blSum, no total de uma refeição).
   Com f/it = detalhe de um alimento (o líquido já está na linha); sem eles = total compacto, usado na aba Dia. */
function blChips(c, f, it) {
  const v = (l, x, u, d, cls) => `<div${cls ? ` class="${cls}"` : ''}><dt>${l}</dt><dd class="num">${blN(x, d)}<small>${u}</small></dd></div>`;
  const item = !!(f && it), partial = !item && c.inv > 0;
  const g = `<dl class="bl-nv${item ? '' : ' tot'}">${item ? '' : v(partial ? 'Líquidos (parcial)' : 'Carb. líquidos', c.net, 'g', 1, 'net')}${v('Carb. totais', c.carb, 'g')}${v('Fibras', c.fiber, 'g')}${v('Proteínas', c.prot, 'g')}${v('Gorduras', c.fat, 'g')}${v('Calorias', c.kcal, 'kcal', 0)}</dl>`;
  if (!item) return g;
  const st = blItemState(f, c);
  const txt = st.bad ? BL_BAD[c.why].help : st.part ? 'Informação incompleta: há dado nutricional não cadastrado (mostrado como “—”).' : '';
  return g + (txt ? `<p class="bl-org inc">${txt}</p>` : '') + `<p class="bl-org${f.est ? ' est' : ''}">${f.est ? 'Valores estimados, não confirmados. Confira com o rótulo.' : 'Valores nutricionais cadastrados.'}</p>`;
}
function blFacts(t, note, n, o) {
  return blSumCompact(t, n, o)
    + (note && t.est ? `<p class="bs-f">Itens marcados como <b>estimado</b> têm valores estimados. Ajuste pelo rótulo na aba Alimentos para o cálculo ficar exato.</p>` : '');
}
/* resumo nutricional integrado (só apresentação: os números vêm de blSum, os mesmos usados no bolus).
   o.noNet: o painel acima já mostra os carboidratos líquidos em destaque (refeição sem bolus), então não se repete. */
function blSumCompact(t, n, o) {
  const rows = t.rows || [], none = rows.length > 0 && rows.every(r => r.inv);
  let miss = false;
  /* "*" = algum alimento não tem esse dado cadastrado: o total mostrado não o inclui */
  const c = (l, k, u, d) => { const q = rows.filter(r => !isFinite(r[k])).length; if (q) miss = true; return `<div><dt>${l}</dt><dd class="num">${q && q === rows.length ? '—' : blN(t[k], d)}<small>${u}</small>${q ? '<i>*</i>' : ''}</dd></div>`; };
  const flags = (t.inv ? '<span class="bl-flag inc">total parcial</span>' : '') + (t.est ? '<span class="bl-flag est">inclui estimados</span>' : '');
  const parts = `<dl class="bs-p">${c('Carb. totais', 'carb', 'g')}${c('Fibras', 'fiber', 'g')}</dl>`;
  const head = o && o.noNet ? `<div class="bs-top solo">${parts}</div>`
    : `<div class="bs-top"><dl class="bs-net"><dt>Carboidratos líquidos</dt><dd class="num">${none ? '—' : blN(t.net)}<small>g</small></dd></dl>${parts}</div>`;
  const rest = `<dl class="bs-g">${c('Proteínas', 'prot', 'g')}${c('Gorduras', 'fat', 'g')}${c('Calorias', 'kcal', 'kcal', 0)}${n != null ? `<div><dt>Alimentos</dt><dd class="num">${n}<small>${n === 1 ? 'item' : 'itens'}</small></dd></div>` : ''}</dl>`;
  return `<div class="bs">${head}${rest}${flags ? `<p class="bs-flags">${flags}</p>` : ''}${miss ? '<p class="bs-f">* Total parcial: há alimento sem esse dado cadastrado.</p>' : ''}</div>`;
}
/* conteúdo do bloco de resumo da refeição (vazio = o painel acima já explica; o bloco some) */
const blMealFacts = (id, t) => t.rows.length ? blFacts(t, true, null, { noNet: !blOn(id) }) : '';
/* origem da razão em uso: espelha as mesmas condições de blRatioOf, apenas para descrever (não calcula nada) */
function blRatioSrc(id) { return blValid(S.bl.ratios && S.bl.ratios[id]) ? 'periodo' : (blGen() != null ? 'geral' : null); }
/* Painel principal do bolus (só apresentação: net, razão, exato e regra vêm de blSum/blDoseOf, sem novas contas nem arredondamentos).
   Estados: A cálculo · B razão não configurada · C bolus desabilitado · D dados incompletos · E refeição vazia */
function blHero(meal, t) {
  const nm = esc(meal.name), id = meal.id;
  const px = (st, tag, body) => `<section class="bl-px bl-px-${st}" aria-label="Bolus · ${nm}"><header class="bl-px-hd"><span class="bl-px-meal">${nm}</span><span class="bl-px-tag">${tag}</span></header>${body}</section>`;
  const msg = (h, p, btn) => `<div class="bl-px-msg"><b>${h}</b><p>${p}</p>${btn || ''}</div>`;
  const num = (v, u, cls) => `<div class="bl-px-main${cls ? ' ' + cls : ''}"><span class="bl-px-n num">${v}</span>${u ? `<span class="bl-px-u">${u}</span>` : ''}</div>`;
  const empty = !t.rows.length;
  if (!blOn(id)) {
    if (empty) return px('e', 'Sem bolus', msg('Refeição vazia', 'Adicione alimentos para ver os carboidratos líquidos desta refeição.'));
    return px('c', 'Sem bolus', num(blN(t.net), 'g', 'bl-px-carb') + `<p class="bl-px-lbl">Carboidratos líquidos</p><p class="bl-px-note">Bolus não habilitado para esta refeição.${t.inv ? ' Há itens sem quantidade válida; o total pode estar incompleto.' : ''}</p>`);
  }
  if (!blRule(id)) return px('b', 'Razão pendente', msg('Configure a razão insulina/carboidrato', (blLegacy() ? 'A razão 1:' + fn(S.bl.ratio, 1) + ' de uma versão anterior não foi confirmada por você. ' : '') + 'Sem ela o bolus não é calculado. Use a razão do seu plano de tratamento.', `<button type="button" class="bl-px-btn" data-bl="tab" data-tab="razao">Configurar razão</button>`));
  const c = blDoseOf(t, id);
  if (c.why === 'vazia') return px('e', 'Aguardando alimentos', msg('Refeição vazia', 'Adicione alimentos para calcular o bolus. Sem alimentos não há resultado (não é 0 Ui).'));
  if (c.why === 'invalida') return px('d', 'Dados incompletos', msg('Dados insuficientes para um resultado confiável', 'Há alimentos sem quantidade válida ou com dado nutricional/unidade inválido. Informe a quantidade ou remova o item: o bolus só é calculado com todos os itens completos.'));
  if (c.exact == null) return px('d', 'Dados incompletos', msg('Sem resultado', 'Faltam dados nos alimentos para calcular o bolus.'));
  const r = c.ratio, src = blRatioSrc(id), ex = c.exact;
  const note = c.rule ? `Ajustado pela sua regra (${blRuleTxt(c.rule)}): <b class="num">${fn(c.adjusted, 3)} Ui</b>` : 'Sem arredondamento aplicado. A quantidade a aplicar segue o seu plano individual e a precisão do seu dispositivo.';
  return px('a', 'Resultado matemático', num(blFmtX(ex), 'Ui')
    + `<dl class="bl-px-facts"><div><dt>Razão${src ? ' · ' + (src === 'periodo' ? 'do período' : 'geral') : ''}</dt><dd class="num">1 Ui para ${fn(r, 1)} g</dd></div><div><dt>Conta</dt><dd class="num bl-px-eq" aria-label="Expressão do cálculo">${blN(t.net)} g ÷ ${fn(r, 1)} = ${blXtxt(ex)} Ui</dd></div></dl><p class="bl-px-note">${note}</p>`);
}
/* mostrador do dia, no mesmo formato compacto */
const blDayHero = (ui, parts, miss, adj, bad) => { miss = miss || []; bad = bad || []; const stop = miss.length || bad.length; return `<div class="card red hero bl-hero bl-h2"><div class="bl-h2-v"><span class="num">${stop || !parts.length ? '—' : blFmtX(ui)}</span>${stop || !parts.length ? '' : '<small>Ui</small>'}</div><div class="bl-h2-i"><span class="eyebrow">Bolus calculado do dia · soma dos resultados matemáticos (não é insulina aplicada)</span><span class="bl-h2-m">${esc(parts.join(' + ')) || (stop ? '' : 'nenhuma refeição com bolus e alimentos')}${miss.length ? (parts.length ? ' · ' : '') + 'falta configurar a razão: ' + esc(miss.join(', ')) + '.' : ''}${bad.length ? (parts.length || miss.length ? ' · ' : '') + 'alimentos com quantidade/dado inválido: ' + esc(bad.join(', ')) + '.' : ''}${stop ? ' Total do dia não calculado.' : ''}</span>${!stop && adj != null ? `<span class="bl-h2-r">somando os valores ajustados pela sua regra: ${fn(adj, 3)} Ui</span>` : ''}</div></div>`; };

/* ---- Transparência do cálculo: o que entrou na conta e o que falta (só descreve; não altera nenhum valor) ---- */
function blLimits(id) {
  const items = blM()[id] || [], out = [], nm = it => blFood(it.f).name;
  if (blOn(id) && !blRule(id)) out.push(blLegacy() ? 'A razão 1:' + fn(S.bl.ratio, 1) + ' de uma versão anterior não foi confirmada: confirme ou digite a sua na aba Razão. Sem ela o app não calcula o bolus.' : 'Razão insulina/carboidrato não configurada: informe a sua, conforme o plano de tratamento. Sem ela o app não calcula o bolus.');
  const noq = items.filter(it => blFood(it.f) && (blCalc(it).why === 'qtd' || blCalc(it).why === 'vazia')).map(nm); if (noq.length) out.push('Sem quantidade válida: ' + noq.join(', ') + '. Enquanto houver item assim o bolus não é calculado: informe a quantidade ou remova o item.');
  const nou = items.filter(it => blFood(it.f) && blCalc(it).why === 'unid').map(nm); if (nou.length) out.push('Quantidade em gramas, mas o alimento não tem "g por unidade" cadastrado: ' + nou.join(', ') + '. Cadastre em Alimentos ou troque a unidade; sem isso o bolus não é calculado.');
  const nod = items.filter(it => blFood(it.f) && blCalc(it).why === 'dado').map(nm); if (nod.length) out.push('Carboidrato ou fibra inválido/ausente no cadastro: ' + nod.join(', ') + '. O bolus não é calculado até completar em Alimentos.');
  const ref = items.filter(it => it.r && blFood(it.f)).map(nm); if (ref.length) out.push('Porção de referência ainda não confirmada: ' + ref.join(', ') + '.');
  const est = items.filter(it => blFood(it.f) && blFood(it.f).est).map(nm); if (est.length) out.push('Valores estimados (tabelas médias, não medidos): ' + est.join(', ') + '.');
  if (typeof mcTotals === 'function') { const mt = mcTotals(items); if (mt.missBy.length) out.push('Dado nutricional não cadastrado em ' + mt.missBy.join('; ') + '. Ausência não é tratada como valor confirmado.'); if (mt.gone.length) out.push('Alimento removido do cadastro: ' + mt.gone.join(', ') + '.'); }
  return out;
}
function blTransHTML(id, t) {
  const meal = blMeal(id), on = blOn(id), has = blRule(id), r = has ? blRatioOf(id) : null, src = has ? blRatioSrc(id) : null, lim = blLimits(id), pn = meal.name.toLowerCase();
  const row = (a, b, s, c) => `<div class="bl-tr-r${c ? ' ' + c : ''}"><span>${a}${s ? `<small>${s}</small>` : ''}</span><b class="num">${b}</b></div>`;
  const grp = (h, rows) => `<section class="bl-tg"><h4>${h}</h4>${rows}</section>`;
  const regs = (blGen() != null ? ['Geral 1:' + fn(blGen(), 1)] : []).concat(BL_MEALS.filter(m => blValid(S.bl.ratios && S.bl.ratios[m.id])).map(m => m.short + ' 1:' + fn(S.bl.ratios[m.id], 1)));
  const cd = has ? blDoseOf(t, id) : null, ex = cd ? cd.exact : null, rr = blRoundRule();
  const g1 = grp('Carboidratos', row('Carboidratos totais', blN(t.carb) + ' g') + row('Fibras', '− ' + blN(t.fiber) + ' g') + row('Carboidratos líquidos considerados', blN(t.net) + ' g', '', 'k'));
  const g2 = grp('Razão', (has ? row('Razão usada', '1 Ui : ' + fn(r, 1) + ' g', src === 'periodo' ? 'razão cadastrada para ' + pn : 'razão geral (não há razão específica para ' + pn + ')') : row('Razão usada', '—', 'não informada na aba Razão')) + (on ? '' : row('Refeição com bolus', 'não', 'definido na aba Razão')));
  const g3 = on && has ? grp('Resultado', (ex != null ? row('Conta', blN(t.net) + ' ÷ ' + fn(r, 1) + ' = ' + fn(ex, 4), '', 'eq') : '') + row('Resultado matemático', ex != null ? blXtxt(ex) + ' Ui' : '—', ex != null ? 'exibido com ' + BL_PREC + ' casas; o valor completo é mantido no cálculo' : 'não calculado: ' + BL_WHY[cd.why], 'k') + row('Regra de arredondamento', rr ? blRuleTxt(rr) : 'nenhuma configurada', rr ? 'configurada por você' : 'o app não arredonda nem sugere arredondamento') + (cd.rule && cd.adjusted != null ? row('Ajustado pela sua regra', fn(cd.adjusted, 3) + ' Ui') : '')) : '';
  const foot = `<p class="bl-tn">Correção e glicemia atual não são usadas: o app não olha a glicemia para sugerir dose.${on && has ? ' O resultado é só o cálculo do app, não é registrado como aplicação: a insulina aplicada é só a que você informar.' : ''}${regs.length ? ` Razões cadastradas: ${esc(regs.join(' · '))}. Em uso: ${has ? (src === 'periodo' ? esc(meal.short) : 'a geral') : 'nenhuma'}.` : ''}</p>`;
  const body = g1 + g2 + g3
    + (lim.length ? `<div class="bl-lim"><b>Informações ausentes ou limitações</b><ul>${lim.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '<p class="bl-tn">Nenhuma informação ausente foi detectada nos dados cadastrados. Confira se as quantidades correspondem ao que você realmente comeu.</p>')
    + foot;
  return `<details class="bl-tr"${S.blUi.topen ? ' open' : ''}><summary class="bl-trs"><span>Como este cálculo foi feito</span><span class="tag${lim.length ? ' bl-warn' : ''}">${lim.length ? lim.length + (lim.length === 1 ? ' aviso' : ' avisos') : (has ? (src === 'periodo' ? 'razão do período' : 'razão geral') : 'sem razão')}</span></summary><div class="bl-trb">${body}</div></details>`;
}
/* refeição salva em uso nesta refeição (carregada por "Usar refeição salva") e se a lista atual ainda é igual a ela */
function blSrcHTML(id) {
  const s = S.blUi.comp && S.blUi.comp[id]; if (!s || s.date !== blDate()) return '';
  const m = typeof mcSaved === 'function' ? mcSaved().find(x => x.id === s.mid) : null, list = blM()[id] || []; let st = '';
  if (m && mcIsComp(m)) { const same = list.length === m.items.length && m.items.every(i => list.some(x => x.f === i.f && (x.u === 'g' ? 'g' : 'un') === (i.u === 'g' ? 'g' : 'un') && Math.abs((x.q || 0) - i.q) < 0.005)); st = same ? 'Igual à refeição salva. ' : 'Alterada em relação à refeição salva (a refeição salva não muda). '; }
  return `<div class="bl-src"><span><span class="tag on">Refeição salva</span> <b>${esc(s.name)}</b></span><small class="dim">${st}Altere quantidades, inclua ou remova alimentos: os totais e o bolus se recalculam.</small></div>`;
}


/* ---- Histórico detalhado de cálculos e comparação (descritivo: não conclui causa nem recomenda dose) ---- */
const blGlTxt = (g, vazio) => g.length ? g.map(x => `<span class="tag mc-gl"><b class="num">${fn(x.v, 0)}</b> mg/dL · ${x.t} · ${mcOff(x.off)}</span>`).join('') : `<span class="dim">${vazio}</span>`;
function blCalcHistItem(m, open) {
  const meal = blMeal(m.meal), g = mcGlucose(m.ts), ins = mcInsulin(m.ts), pre = g.filter(x => x.off <= 0), pos = g.filter(x => x.off > 0);
  return `<details class="mc-use"${open ? ' open' : ''}><summary><span><b>${fmtDate(m.date)} · ${esc(m.time)}</b><small>${esc(m.mn || (meal ? meal.name : 'Refeição'))}${m.mn && meal ? ' · ' + esc(meal.short) : ''}</small></span><span class="mc-sv num">${blLogCalc(m) ? (blLogCalc(m).kind === 'exact' ? blFmtX(m.ex) : m.ui) : '—'}<small>${blLogCalc(m) && blLogCalc(m).kind === 'legacy' ? 'Ui calc. arred.' : 'Ui calculadas'}</small></span></summary>
    <div class="mc-ub">${m.its ? `<div class="mc-sub"><b>Alimentos</b></div><ul class="mc-ul">${m.its.map(i => `<li><span>${esc(i.n)}</span><b class="num">${esc(mcPortion(i))}</b></li>`).join('')}</ul>` : '<p class="hint" style="margin:0">Os alimentos não foram guardados neste registro, só os totais.</p>'}
    <p class="mc-line"><span>Carb. totais ${mcFmt(m.carb, 0)} g · fibras ${mcFmt(m.fiber, 0)} g · líquidos ${mcFmt(m.net, 1)} g · prot. ${mcFmt(m.prot, 0)} g · gord. ${mcFmt(m.fat, 0)} g · ${mcFmt(m.kcal, 0)} kcal</span></p>
    <div class="mc-sub"><b>Parâmetros considerados</b><span class="tag">${m.ratio ? 'razão 1 Ui : ' + fn(m.ratio, 1) + ' g' : 'razão não registrada'}</span><span class="tag">${(() => { const c = blLogCalc(m); return !c ? 'sem bolus calculado neste registro' : c.kind === 'exact' ? 'Bolus calculado (resultado matemático): ' + blXtxt(c.v) + ' Ui' + (c.adj != null ? ' · ajustado pela regra (' + blRuleTxt(c.rnd) + '): ' + fn(c.adj, 3) + ' Ui' : ' · sem arredondamento aplicado') : 'Bolus calculado em registro anterior: valor já arredondado para ' + c.v + ' Ui (o resultado exato não foi guardado; não é insulina aplicada)'; })()}</span></div>
    <div class="mc-sub"><b>Insulina aplicada (informada nesta refeição)</b>${blAppTag(m)}${m.calcTs ? '<span class="tag">calculado em ' + fmtDate(isoDate(new Date(m.calcTs))) + ' às ' + HM(m.calcTs) + '</span>' : ''}</div>
    <div class="mc-sub"><b>Insulina aplicada registrada perto do horário (registro de insulina)</b>${ins.length ? ins.map(i => `<span class="tag">${esc(i.n)} ${fn(i.u, 1)} Ui · ${i.t}</span>`).join('') : '<span class="dim">nenhuma insulina registrada de 1 h antes a 30 min depois</span>'}</div>
    <div class="mc-sub"><b>Glicemia até o horário</b>${blGlTxt(pre, 'nenhuma medição nas 2 h anteriores')}</div>
    <div class="mc-sub"><b>Glicemia depois</b>${blGlTxt(pos, 'nenhuma medição nas 4 h seguintes')}</div></div></details>`;
}
function blCmpHTML(l, showMeal) {
  const r = l.slice(0, 8); if (r.length < 2) return '';
  const near = (g, lo, hi) => { const c = g.filter(x => x.off >= lo && x.off <= hi); return c.length ? c.reduce((a, b) => Math.abs(b.off) < Math.abs(a.off) ? b : a) : null; };
  const rows = r.map(m => { const g = mcGlucose(m.ts), b = near(g, -120, 15), a = g.filter(x => x.off >= 60), ins = mcInsulin(m.ts), ml = blMeal(m.meal);
    return `<tr><td>${fmtDate(m.date).slice(0, 5)}<small>${esc(m.time)}</small></td>${showMeal ? `<td>${esc(ml ? ml.short : '—')}</td>` : ''}<td class="num">${mcFmt(m.net, 0)}</td><td class="num">${m.ratio ? fn(m.ratio, 1) : '—'}</td><td class="num">${blLogCalc(m) ? (blLogCalc(m).kind === 'exact' ? blFmtX(m.ex) : m.ui + '<small>arred.</small>') : '—'}</td><td class="num">${blAppU(m) != null ? fn(blAppU(m), 1) : m.app && m.app.st === 'nao' ? 'não aplicou' : ins.length ? ins.map(i => fn(i.u, 1)).join(' + ') : '—'}</td><td class="num">${b ? fn(b.v, 0) + '<small>' + mcOff(b.off) + '</small>' : '—'}</td><td class="num">${a.length ? a.slice(0, 2).map(x => fn(x.v, 0) + '<small>' + mcOff(x.off) + '</small>').join('') : '—'}</td></tr>`; }).join('');
  return `<h3 class="mc-h3">Comparar registros</h3><div class="mc-tw"><table class="mc-t"><thead><tr><th>Data</th>${showMeal ? '<th>Refeição</th>' : ''}<th>Líq. (g)</th><th>Razão (g/Ui)</th><th>Ui calc.</th><th title="Informada na refeição ou registrada no histórico de insulina perto do horário">Ui aplic.</th><th>Antes (mg/dL)</th><th>Depois (mg/dL)</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function blCalcHistSheet(f) {
  f = BL_MEALS.some(x => x.id === f) ? f : '';
  const all = blMeals().slice().sort((a, b) => b.ts - a.ts), l = f ? all.filter(x => x.meal === f) : all;
  const chips = `<div class="bl-flt" role="group" aria-label="Filtrar por refeição">${[['', 'Todas']].concat(BL_MEALS.map(m => [m.id, m.short])).map(c => `<button type="button" class="bl-fb${c[0] === f ? ' on' : ''}" data-act="blh-f" data-f="${c[0]}" aria-pressed="${c[0] === f}">${c[1]}</button>`).join('')}</div>`;
  return `<h2>Histórico de cálculos</h2><p class="hint" style="margin:0 0 10px">${l.length ? `${l.length} registro${l.length > 1 ? 's' : ''} de \"Refeição feita\". A razão e o resultado do cálculo são os que foram usados na hora do registro; registros anteriores trazem só o valor já arredondado e aparecem como “arred.”. A insulina aplicada aparece se foi informada na refeição ou registrada no histórico de insulina de 1 h antes a 30 min depois (sem informação, aparece "não informada", nunca zero), e as glicemias de 2 h antes a 4 h depois do horário da refeição.` : 'Ainda não há registros. Use \"Refeição feita\" em uma refeição para ela entrar aqui.'}</p>${chips}
    ${l.length ? `<div class="mc-uses">${l.slice(0, 40).map((m, i) => blCalcHistItem(m, i === 0 && l.length === 1)).join('')}</div>${l.length > 40 ? '<p class="hint">Mostrando os 40 mais recentes.</p>' : ''}${blCmpHTML(l, !f)}` : ''}
    <p class="hint mc-caveat">Isto mostra o que foi registrado ao mesmo tempo. Não prova que um cálculo ou alimento causou a variação da glicemia: horário, atividade, insulina e outros fatores também influenciam. Não use para mudar doses; leve à sua equipe de saúde.</p>
    <button class="btn full" type="button" data-act="close" style="margin-top:10px">Fechar</button>`;
}

/* ---- Claude calcula alimento novo (só dentro do Claude) ---- */
function blAiBlock(meal) {
  const st = aiState(); if (st !== 'ok') return `<div style="margin-top:${meal ? 14 : 0}px">${aiCard('bolus')}</div>`;
  const k = meal || 'lib', m = S.blUi.msg[k] || {};
  return aiCard('bolus') + `<div class="bl-ai${S.blUi.busy ? ' busy' : ''}" aria-busy="${!!S.blUi.busy}" style="margin-top:${meal ? 12 : 0}px"><b>${meal ? 'Descreva a refeição. A IA calcula.' : 'Alimento novo? A IA calcula.'}</b><span class="hint">${meal ? 'Escreva o que vai comer, como “2 ovos mexidos e 1 pão francês”. A IA adiciona os alimentos e estima os carboidratos.' : 'Digite o nome, com o preparo se quiser, e os valores por 100 g são preenchidos.'}</span>
    <div class="row" style="flex-wrap:wrap">${meal ? `<textarea class="in grow" style="flex:1 1 100%;min-height:72px" id="bl-ai-${k}" data-blai="${k}" placeholder="Ex.: 2 ovos mexidos e 1 pão francês" ${S.blUi.busy ? 'disabled' : ''}></textarea>` : `<input class="in grow" style="flex:1 1 100%" id="bl-ai-${k}" data-blai="${k}" placeholder="Ex.: peito de frango grelhado" autocomplete="off" ${S.blUi.busy ? 'disabled' : ''}>`}<button class="btn pri full" data-bl="ai" data-meal="${meal || ''}" ${S.blUi.busy ? 'disabled' : ''}>${S.blUi.busy ? 'Calculando…' : (meal ? 'Identificar e adicionar' : 'Calcular e salvar')}</button></div>
    <p class="hint ${m.err ? 'bl-err' : ''}" style="margin:0" role="status" aria-live="polite">${esc(m.t || '')}</p>${S.blUi.busy && !m.err && typeof gxvSk === 'function' ? gxvSk('lines', { n: 2, ttl: 180000, label: 'A IA está calculando' }) : ''}</div>`;
}
function blAiErr(e) {
  const c = e && e.code; return e && e.aiMsg ? e.aiMsg : c === 'rate_limited' ? 'Muitas consultas seguidas. Tente de novo em instantes.' : (c === 'not_granted' || c === 'capability_disabled' || c === 'sampling_disabled') ? 'Não consegui usar a IA aqui. Cadastre à mão.' : c === 'refused' || c === 'invalid_json' || c === 'empty_completion' ? 'Não consegui identificar os alimentos. Tente descrever de outro jeito.' : 'Falha ao calcular. Tente novamente.';
}
/* refeição descrita em texto livre: vários alimentos de uma vez */
async function blAiMeal(meal) {
  if (S.blUi.busy) return; const k = meal, inp = $('#bl-ai-' + k), text = inp && inp.value.trim();
  if (!text) { S.blUi.msg[k] = { t: 'Descreva o que vai comer, com as quantidades.', err: 1 }; render(); return; }
  const sample = await getSample(); if (!sample) { S.blUi.msg[k] = { t: 'A IA não está disponível aqui. Cadastre os alimentos à mão.', err: 1 }; render(); return; }
  S.blUi.busy = true; S.blUi.msg[k] = { t: 'Identificando os alimentos… pode levar alguns segundos.' }; render();
  const prompt = `Você é uma tabela de composição de alimentos (TACO e USDA). O usuário descreveu uma refeição: "${text.replace(/"/g, "'")}". Separe cada alimento ou bebida citado e informe a composição média de 100 g de cada um. Se o preparo não for citado, assuma o mais comum no Brasil. Use valores realistas e coerentes entre si. Alimentos já cadastrados: ${S.bl.foods.map(f => f.name).join('; ')}. Se um item for o mesmo alimento de um cadastrado, devolva em "nome" exatamente o nome cadastrado. Responda somente com um objeto JSON neste formato: {"itens": [{"nome": "nome curto em português com o preparo", "kcal": 155, "carb": 1.1, "fibras": 0, "prot": 13, "gord": 11, "gramas": 100, "unidades": 2}]}. kcal, carb (carboidratos totais em g), fibras, prot e gord são para 100 g. "gramas" é o peso total citado em gramas; se veio em unidades ou medidas caseiras (copo = 200 ml, colher de sopa, fatia, pão francês = 50 g, ovo = 50 g), estime o peso comestível. "unidades" é o número de unidades citado, ou null. Se não houver quantidade, use null em "gramas" e "unidades". No máximo 15 itens. Se o texto não tiver alimentos, responda {"erro": "motivo curto"}.`;
  try {
    const d = await sample.json(prompt, { modelTier: 'default' });
    const list = d && Array.isArray(d.itens) ? d.itens.slice(0, 15) : null;
    if (!list || !list.length || d.erro) throw { code: 'refused' };
    const nn = v => { v = parseFloat(v); return isNaN(v) || v < 0 ? 0 : v; };
    const mm = blM(true); let tc = 0, nq = 0, n = 0, extra = 0;
    list.forEach((x, i) => {
      if (!x || !x.nome) return;
      let f = { id: 'f' + Date.now().toString(36) + i, name: String(x.nome).slice(0, 60), basis: 'g', unit: 'g', gpu: 0, kcal: nn(x.kcal), carb: nn(x.carb), prot: nn(x.prot), fat: nn(x.gord), fiber: nn(x.fibras), est: true, at: Date.now(), usr: true };
      if (f.fiber > f.carb) f.fiber = f.carb;
      const ex = S.bl.foods.find(y => y.name.toLowerCase() === f.name.toLowerCase()); if (ex) f = ex; else { S.bl.foods.push(f); extra++; }
      const grams = Math.round(nn(x.gramas) * 10) / 10, un = nn(x.unidades), item = f.basis === 'g' ? { f: f.id, q: grams } : f.gpu > 0 ? { f: f.id, q: grams, u: 'g' } : { f: f.id, q: un > 0 ? un : 1 };
      item.n = String(x.nome); mm[meal].push(item); n++; if (!(item.q > 0)) nq++; else tc += blCalc(item).net;
    });
    if (!n) throw { code: 'refused' };
    S.blUi.msg[k] = { t: `${n} alimento${n === 1 ? '' : 's'} adicionado${n === 1 ? '' : 's'} (cerca de ${blN(tc)} g de carb. líquidos).${nq ? ` ${nq} sem quantidade: preencha na lista.` : ''}${extra ? ` ${extra} novo${extra === 1 ? '' : 's'} na sua lista, com valores estimados.` : ''} Confira as quantidades abaixo.` };
    blSave();
  } catch (e) { S.blUi.msg[k] = { err: 1, t: blAiErr(e) }; }
  finally { S.blUi.busy = false; render(); }
}
async function blAi(meal) {
  if (meal) return blAiMeal(meal);
  if (S.blUi.busy) return; const k = meal || 'lib', inp = $('#bl-ai-' + k), text = inp && inp.value.trim();
  if (!text) { S.blUi.msg[k] = { t: meal ? 'Digite o alimento e a quantidade.' : 'Digite o nome do alimento.', err: 1 }; render(); return; }
  const sample = await getSample(); if (!sample) { S.blUi.msg[k] = { t: 'O Claude não está disponível aqui. Cadastre o alimento à mão.', err: 1 }; render(); return; }
  S.blUi.busy = true; S.blUi.msg[k] = { t: 'Calculando… pode levar alguns segundos.' }; render();
  const prompt = `Você é uma tabela de composição de alimentos (TACO e USDA). Pedido do usuário: "${text.replace(/"/g, "'")}". Identifique o alimento e informe a composição média de 100 g dele. Se o preparo não for citado, assuma o mais comum no Brasil (cozido, grelhado ou pronto para comer). Use valores realistas e coerentes entre si. Alimentos já cadastrados: ${S.bl.foods.map(f => f.name).join('; ')}. Se o pedido for o mesmo alimento de um deles, devolva em "nome" exatamente o nome cadastrado. Responda somente com um objeto JSON neste formato: {"nome": "nome curto em português com o preparo", "kcal": 155, "carb": 1.1, "fibras": 0, "prot": 13, "gord": 11, "gramas": 50, "unidades": 1}. kcal, carb (carboidratos totais em g), fibras, prot e gord são para 100 g, sem unidades. "gramas" é o peso total pedido em gramas; se o pedido veio em unidades ou medidas caseiras, estime o peso comestível médio (1 ovo cozido = 50). "unidades" é o número de unidades pedidas, ou null se o pedido não falou em unidades. Se o pedido não tiver quantidade, use null em "gramas" e "unidades". Se o texto não for um alimento, responda {"erro": "motivo curto"}.`;
  try {
    const d = await sample.json(prompt, { modelTier: 'default' });
    if (!d || d.erro) throw { code: 'refused' };
    const nn = v => { v = parseFloat(v); return isNaN(v) || v < 0 ? 0 : v; };
    let f = { id: 'f' + Date.now().toString(36), name: String(d.nome || text).slice(0, 60), basis: 'g', unit: 'g', gpu: 0, kcal: nn(d.kcal), carb: nn(d.carb), prot: nn(d.prot), fat: nn(d.gord), fiber: nn(d.fibras), est: true, at: Date.now(), usr: true };
    if (f.fiber > f.carb) f.fiber = f.carb;
    const ex = S.bl.foods.find(x => x.name.toLowerCase() === f.name.toLowerCase()); if (ex) f = ex; else S.bl.foods.push(f);
    let msg;
    if (meal) {
      const grams = Math.round(nn(d.gramas) * 10) / 10, un = nn(d.unidades), item = f.basis === 'g' ? { f: f.id, q: grams } : f.gpu > 0 ? { f: f.id, q: grams, u: 'g' } : { f: f.id, q: un > 0 ? un : 1 };
      item.n = text; blM(true)[meal].push(item); const c = blCalc(item);
      msg = !(item.q > 0) ? `Adicionei ${f.name}, mas o pedido não tinha quantidade. Digite a quantidade no item.` : `Adicionado: ${f.name}, ${String(item.q).replace('.', ',')} ${f.basis === 'g' || item.u === 'g' ? 'g' : (f.unit || 'un')} (${blN(c.net)} g carb. líq., ${blN(c.prot)} g prot., ${blN(c.fat)} g gord., ${blN(c.kcal, 0)} kcal). Valores estimados: confira com o rótulo, se tiver.`;
    } else msg = `${ex ? 'Já existia' : 'Salvo'}: ${f.name} (100 g: ${blN(f.carb)} g carb., ${blN(f.fiber)} g fibras, ${blN(f.prot)} g prot., ${blN(f.fat)} g gord., ${blN(f.kcal, 0)} kcal).`;
    S.blUi.msg[k] = { t: msg }; blSave();
  } catch (e) {
    const c = e && e.code; S.blUi.msg[k] = { err: 1, t: e && e.aiMsg ? e.aiMsg : c === 'rate_limited' ? 'Muitas consultas seguidas. Tente de novo em instantes.' : (c === 'not_granted' || c === 'capability_disabled' || c === 'sampling_disabled') ? 'Não consegui usar o Claude aqui. Cadastre à mão abaixo.' : c === 'refused' || c === 'invalid_json' || c === 'empty_completion' ? 'Não consegui calcular esse alimento. Tente descrevê-lo de outro jeito.' : 'Falha ao calcular. Tente novamente.' };
  } finally { S.blUi.busy = false; render(); }
}

/* ---- telas ---- */
function blUnitCtl(id, i, it, f) {
  if (f.basis === 'g' || !(f.gpu > 0)) return `<span class="dim">${esc(blUnit(f))}</span>`;
  return `<select class="in bl-unit" data-blunit="1" data-meal="${id}" data-idx="${i}" aria-label="Unidade de medida"><option value="un"${it.u === 'g' ? '' : ' selected'}>${esc(f.unit || 'un')}</option><option value="g"${it.u === 'g' ? ' selected' : ''}>g</option></select>`;
}
/* microinterações (só apresentação): destaque do alimento recém-adicionado e pulso discreto quando um total muda */
const blReduce = () => { try { return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } };
const blSeenN = {};
function blFlashNew(id) {
  const n = (blM()[id] || []).length, k = blDate() + '|' + id, prev = blSeenN[k]; blSeenN[k] = n;
  if (prev == null || n <= prev || blReduce()) return;
  const rows = document.querySelectorAll('#bl-items .bl-it2'); for (let i = prev; i < rows.length; i++) rows[i].classList.add('bl-new');
}
const BL_PULSE = ['#bl-hero .bl-px-n', '#bl-facts .bs-net dd'];
const blTxtOf = () => BL_PULSE.map(q => { const el = $(q); return el ? el.textContent : null; });
function blPulse(prev) {
  if (blReduce()) return;
  BL_PULSE.forEach((q, i) => { const el = $(q); if (el && prev[i] != null && prev[i] !== el.textContent) { el.classList.remove('bl-upd'); void el.offsetWidth; el.classList.add('bl-upd'); } });
}
document.addEventListener('animationend', e => { const c = e.target && e.target.classList; if (c && (c.contains('bl-new') || c.contains('bl-upd'))) { c.remove('bl-new'); c.remove('bl-upd'); } });
function blMealView(id) {
  try { setTimeout(() => blFlashNew(id), 0); } catch (e) { }
  const meal = blMeal(id), t = blSum(id), pend = S.blUi.pend, U = S.blUi, items = blM()[id] || [], aopen = U.aopen && id in U.aopen ? U.aopen[id] : !items.length, nsv = mcSaved().filter(mcIsComp).length;
  return `<div class="bl-top"><div id="bl-hero">${blHero(meal, t)}</div><div class="bl-sumc" id="bl-facts">${blMealFacts(id, t)}</div></div>
    <h2 class="sec bl-sec">Alimentos da refeição</h2><div class="card bl-ref"><div id="bl-src">${blSrcHTML(id)}</div><div id="bl-items">${blItemsHTML(id)}</div>
      <div class="bl-bar"><button type="button" class="btn sm bl-addbtn" data-bl="addx" data-meal="${id}" aria-expanded="${aopen}" aria-controls="bl-addbody">${aopen ? 'Fechar adição' : '+ Adicionar alimento'}</button><button type="button" class="btn sm bl-pick" data-mc="pick" data-meal="${id}"${nsv ? '' : ' disabled'}>Usar refeição salva${nsv ? ' (' + nsv + ')' : ''}</button></div>${nsv ? '' : '<p class="hint bl-nsv">Nenhuma refeição composta salva. Monte uma na aba Alimentos.</p>'}
      <div class="bl-addbody" id="bl-addbody"${aopen ? '' : ' hidden'}><div class="bl-fm" id="bl-fm">${blFreqHTML(id)}</div>${blSearchHTML(id)}
      <div class="bl-add"><button class="btn full" data-bl="reset" data-meal="${id}">${pend === id ? 'Confirmar: voltar ao padrão' : 'Voltar ao padrão'}</button></div>${blAiBlock(id)}</div></div>
    <div id="bl-trans">${blTransHTML(id, t)}</div>
    <h2 class="sec bl-sec bl-sec-reg">Registro da refeição</h2><div class="card bl-done" id="bl-done">${blDoneHTML(id)}</div>`;
}
/* atualiza só as partes da refeição, sem recarregar a tela (a rolagem fica onde está) */
function blMealRefresh(id) {
  const it = $('#bl-items'), fm = $('#bl-fm'); if (it) it.innerHTML = blItemsHTML(id); if (fm) fm.innerHTML = blFreqHTML(id); blRefresh(id); blFlashNew(id);
}
function blRefresh(id) {
  const meal = blMeal(id), t = blSum(id), pv = blTxtOf();
  $('#bl-hero').innerHTML = blHero(meal, t); const dn = $('#bl-done'); if (dn) dn.innerHTML = blDoneHTML(id);
  $('#bl-facts').innerHTML = blMealFacts(id, t);
  const tr = $('#bl-trans'); if (tr) tr.innerHTML = blTransHTML(id, t); const sr = $('#bl-src'); if (sr) sr.innerHTML = blSrcHTML(id);
  (blM()[id] || []).forEach((it, i) => { const el = $('#bl-ch-' + id + '-' + i), c = blCalc(it); if (el && c) el.innerHTML = blChips(c, c.f, it); const rn = $('#bl-rn-' + id + '-' + i); if (rn) rn.hidden = !it.r; if (c) blItemSync(id, i, it, c); });
  blPulse(pv);
}
function blDayView() {
  const tot = { carb: 0, fiber: 0, net: 0, prot: 0, fat: 0, kcal: 0, est: false, rows: [], inv: 0 }; let ui = 0, adj = 0, nadj = 0, cnt = 0; const parts = [], miss = [], bad = [];
  const rows = BL_MEALS.map(m => {
    const t = blSum(m.id); ['carb', 'fiber', 'net', 'prot', 'fat', 'kcal'].forEach(k => tot[k] += t[k]); if (t.est && t.rows.length) tot.est = true; cnt += t.rows.length; tot.rows.push(...t.rows); tot.inv += t.inv;
    const on = blOn(m.id), cd = on ? blDoseOf(t, m.id) : null, b = cd ? cd.exact : null, why = cd ? cd.why : null, nr = on && why === 'razao', nb = on && why === 'invalida'; if (b !== null) { ui += b; parts.push(`${m.short} ${blFmtX(b)}`); if (cd.adjusted != null) { adj += cd.adjusted; nadj++; } } if (nr) miss.push(m.short); if (nb) bad.push(m.short);
    return `<div class="bl-mrow"><div class="row sp"><b>${m.name}</b><span class="tag ${b === null ? '' : 'bl-dose'}">${nr ? 'falta a razão' : nb ? 'dados inválidos' : b === null ? (on && why === 'vazia' ? 'sem alimentos' : 'sem bolus') : blXtxt(b) + ' Ui calc.'}</span></div>${t.rows.length ? `${blChips(t)}` : '<p class="hint" style="margin:0">Sem alimentos.</p>'}</div>`;
  }).join('');
  const d = blDate(), com = !!S.bl.days[d], wk = blWeekend(d), tn = wk ? 'fim de semana' : 'dias de semana', pend = S.blUi.pend;
  const days = Object.keys(S.bl.days).filter(k => S.bl.days[k] && BL_MEALS.some(m => (S.bl.days[k][m.id] || []).length)).sort().reverse().slice(0, 60);
  return `${blDayHero(ui, parts, miss, nadj && nadj === parts.length ? adj : null, bad)}
    <h2 class="sec">Total do dia</h2><div class="card bl-sumc">${blFacts(tot, true, cnt)}</div>
    <h2 class="sec">Por refeição</h2><div class="card bl-mrows">${rows}</div>
    <h2 class="sec">Refeições feitas</h2><div class="card">${blMealsOf(blDate()).length ? `<div class="stack" style="gap:8px">${blMealsOf(blDate()).map(m => mealLogHTML(m)).join('')}</div>` : '<p class="hint" style="margin:0">Nenhuma refeição registrada neste dia. Na aba de cada refeição, use "Refeição feita".</p>'}</div>
    <button class="btn full" data-bl="blh" data-meal="" style="margin-top:10px"${blMeals().length ? '' : ' disabled'}>Histórico detalhado de cálculos (${blMeals().length})</button>
    <h2 class="sec">Registro do dia</h2><div class="card"><p class="hint" style="margin:0 0 12px">${com ? 'Este dia está salvo no histórico.' : `Este dia mostra o padrão de ${tn} e ainda não está no histórico. Qualquer alteração que você fizer o registra.`}</p><div class="stack" style="gap:8px">${com ? `<button class="btn full" data-bl="daydel">${pend === 'day-del' ? 'Confirmar: apagar registro' : 'Apagar registro do dia'}</button>` : `<button class="btn pri full" data-bl="daycommit">Registrar este dia</button>`}<button class="btn full" data-bl="daytpl">${pend === 'day-tpl' ? 'Confirmar: trocar o padrão' : 'Usar como padrão de ' + tn}</button></div></div>
    <h2 class="sec">Histórico</h2><div class="card">${days.length ? days.map(k => { let u = 0, net = 0, nr = false; const ps = []; BL_MEALS.forEach(m => { const t = blSum(m.id, S.bl.days[k]); net += t.net; if (blOn(m.id) && t.rows.length) { const c = blDoseOf(t, m.id); if (c.exact === null) { nr = true; ps.push(`${m.short} ${c.why === 'razao' ? 'sem razão' : 'dados inválidos'}`); } else { u += c.exact; ps.push(`${m.short} ${blFmtX(c.exact)}`); } } }); const dt = k.split('-').map(Number), w = WD[new Date(dt[0], dt[1] - 1, dt[2]).getDay()];
      return `<button class="bl-h ${k === d ? 'cur' : ''}" data-bl="goto" data-date="${k}"><span><b>${w} · ${fmtDate(k)}</b><small class="dim">${esc(ps.join(' · '))} · ${blN(net)} g líq.</small></span><span class="tag bl-dose">${nr || !ps.length ? '—' : blXtxt(u) + ' Ui calc.'}</span></button>`; }).join('') : '<p class="hint" style="margin:0">Nenhum dia registrado ainda. Registre o dia de hoje acima.</p>'}</div>`;
}
function blNum(id, field, label, v) { return `<label class="bl-fl">${label}<input class="in num" type="number" inputmode="decimal" step="any" min="0" data-food="${id}" data-field="${field}" value="${Math.round(v * 100) / 100}"></label>`; }
const blFoodShow = f => { const q = blNm(S.blUi.fq || ''), fl = S.blUi.ff || 'todos'; return (!q || blNm(f.name).includes(q)) && (fl === 'todos' || (fl === 'fav' ? !!f.fav : fl === 'rec' || fl === 'top' ? !!(blSec && blSec.has(f.id)) : fl === 'meus' ? blIsMine(f) : fl === 'sem' ? !(f.meals || []).length : (f.meals || []).includes(fl))); };
/* "Recentes" e "Mais usados": até 20 alimentos, calculados a cada montagem da lista a partir dos registros (nada novo é gravado só para isso) */
let blSec = null, blSt = null;
const blTopIds = fl => S.bl.foods.filter(f => (fl === 'rec' ? blSt.last[f.id] : blSt.cnt[f.id]) > 0).sort((a, b) => fl === 'rec' ? blSt.last[b.id] - blSt.last[a.id] : ((blSt.cnt[b.id] || 0) - (blSt.cnt[a.id] || 0)) || ((blSt.last[b.id] || 0) - (blSt.last[a.id] || 0))).slice(0, 20).map(f => f.id);
function blSecPrep() { blSt = blFoodStats(); const fl = S.blUi.ff || 'todos'; blSec = fl === 'rec' || fl === 'top' ? new Set(blTopIds(fl)) : null; }
const blIcPen = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l4-1 11-11-3-3L5 16z"/></svg>', blIcDup = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 012-2h9"/></svg>';
function blFoodFilter() {
  const U = S.blUi, fl = U.ff || 'todos', ch = [['todos', 'Todos'], ['fav', '★ Favoritos'], ['rec', 'Recentes'], ['top', 'Mais usados'], ['meus', 'Cadastrados']].concat(BL_MEALS.map(m => [m.id, m.short]), [['sem', 'Sem refeição']]), so = U.fsort || 'nome';
  return `<div class="bl-tools"><input class="in" type="search" id="bl-fs" placeholder="Buscar alimento" aria-label="Buscar alimento" value="${esc(U.fq || '')}" autocomplete="off" enterkeyhint="search"><select class="in" id="bl-fsort" aria-label="Ordenar alimentos">${[['nome', 'A–Z'], ['freq', 'Mais usados'], ['data', 'Cadastro recente']].map(o => `<option value="${o[0]}"${o[0] === so ? ' selected' : ''}>${o[1]}</option>`).join('')}</select><button type="button" class="btn sm" data-bl="fnew">+ Novo</button></div><div class="bl-flt bl-flt-x" role="group" aria-label="Filtrar alimentos">${ch.map(c => `<button type="button" class="bl-fb${c[0] === fl ? ' on' : ''}" data-bl="flt" data-flt="${c[0]}" aria-pressed="${c[0] === fl}">${c[1]}</button>`).join('')}</div>`;
}
/* resumo + acesso rápido (recentes e favoritos) no topo de "Minha alimentação" */
function blQuick() {
  const F = S.bl.foods, st = blSt || blFoodStats(), nf = F.filter(f => f.fav).length, nm = F.filter(blIsMine).length, ns = (S.saved || []).length;
  const sum = `<p class="bl-hubsum"><b>${F.length}</b> alimentos · <b>${nf}</b> favoritos · <b>${nm}</b> cadastrados por você · <b>${ns}</b> refeições salvas</p>`;
  if (blFltOn()) return sum;
  const rec = F.filter(f => st.last[f.id] > 0).sort((a, b) => st.last[b.id] - st.last[a.id]).slice(0, 6), seen = new Set(rec.map(f => f.id));
  const fav = F.filter(f => f.fav && !seen.has(f.id)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).slice(0, 8), all = rec.concat(fav);
  return sum + (all.length ? `<div class="bl-qh">Acesso rápido</div><div class="bl-qs">${all.map(f => `<button type="button" class="bl-qc${f.fav ? ' fav' : ''}" data-bl="fjump" data-food="${esc(f.id)}">${f.fav ? '<i aria-hidden="true">★</i>' : ''}<span>${esc(f.name)}</span></button>`).join('')}</div>` : '');
}
function blFoodSub(f) { const c = blCalc({ f: f.id, q: f.basis === 'g' ? 100 : 1 }); return `${f.est ? '≈ ' : ''}líq. ${blN(c ? c.net : 0)} g · ${blN(c ? c.kcal : 0, 0)} kcal · ${f.basis === 'g' ? '100 g' : esc(f.unit || 'unidade')}`; }
function blFoodCard(f) {
  const U = S.blUi, open = !!(U.fopen && U.fopen[f.id]), ed = !!(U.fedit && U.fedit[f.id]), st = blSt || { cnt: {}, last: {} }, n = st.cnt[f.id] || 0, lu = st.last[f.id] || 0;
  const c = blCalc({ f: f.id, q: f.basis === 'g' ? 100 : 1 }), pend = U.pend === 'fd-' + f.id;
  const sub = blFoodSub(f);
  const use = n > 0 ? `Usado em ${n} dia${n === 1 ? '' : 's'} registrado${n === 1 ? '' : 's'} · último uso em ${fmtDate(isoDate(new Date(lu)))}` : (lu ? `Último uso em ${fmtDate(isoDate(new Date(lu)))}` : 'Ainda não usado nos registros do dia');
  const at = blFoodAt(f);
  return `<div class="bl-food bl-fc2${open ? ' open' : ''}" data-fid="${esc(f.id)}"${blFoodShow(f) ? '' : ' hidden'}>
    <div class="bl-fhd"><button type="button" class="bl-fsum" data-bl="fx" data-food="${f.id}" aria-expanded="${open}"><span class="bl-fl1"><b class="bl-fn">${esc(f.name)}</b>${blIsMine(f) ? ' <span class="tag bl-mine">Meu</span>' : ''}${f.est ? ' <span class="tag">est.</span>' : ''}</span><span class="bl-fv">${sub}</span></button><button type="button" class="bl-ib" data-bl="fedit" data-food="${f.id}" aria-label="Editar ${esc(f.name)}" title="Editar">${blIcPen}</button><button type="button" class="bl-ib" data-bl="dup" data-food="${f.id}" aria-label="Duplicar ${esc(f.name)}" title="Duplicar">${blIcDup}</button><button class="bl-star${f.fav ? ' on' : ''}" data-bl="fav" data-food="${f.id}" aria-pressed="${!!f.fav}" aria-label="${f.fav ? 'Remover dos favoritos' : 'Marcar como favorito'}">${f.fav ? '★' : '☆'}</button></div>
    <div class="bl-fbody"${open ? '' : ' hidden'}>
    <p class="bl-fu">${esc(use)}${at ? ' · cadastrado em ' + fmtDate(isoDate(new Date(at))) : ''}</p>
    <div id="bl-fn-${f.id}">${blFoodNutri(f)}</div>
    <div class="bl-fmeals"><span class="fl">Frequente em</span><div class="bl-flt">${BL_MEALS.map(m => { const on = (f.meals || []).includes(m.id); return `<button type="button" class="bl-fb${on ? ' on' : ''}" data-bl="fmeal" data-food="${f.id}" data-meal="${m.id}" aria-pressed="${on}" aria-label="Frequente em ${m.name}" title="${m.name}">${m.short}</button>`; }).join('')}</div></div>
    <div class="bl-fact"><button type="button" class="btn sm" data-bl="fedit" data-food="${f.id}" aria-expanded="${ed}">${ed ? 'Fechar edição' : 'Editar nome, porção e valores'}</button><button type="button" class="btn sm" data-bl="dup" data-food="${f.id}">Duplicar</button></div>
    <div class="bl-edit bl-edit2"${ed ? '' : ' hidden'}>
    <div class="row" style="flex-wrap:nowrap;margin-top:10px"><input class="in" data-food="${f.id}" data-field="name" value="${esc(f.name)}" aria-label="Nome"><button class="btn danger sm" data-bl="delfood" data-food="${f.id}">${pend ? 'Confirmar exclusão' : 'Excluir'}</button></div>${pend ? '<p class="hint" style="margin:8px 0 0">Excluir remove o alimento da biblioteca e dos modelos e dias registrados do cálculo. Toque em qualquer outro botão para cancelar.</p>' : ''}
    <div class="row" style="margin-top:10px"><label class="bl-fl">Base<select class="in" data-food="${f.id}" data-field="basis"><option value="g"${f.basis === 'g' ? ' selected' : ''}>100 g</option><option value="un"${f.basis === 'un' ? ' selected' : ''}>Unidade</option></select></label>${f.basis === 'un' ? `<label class="bl-fl">Unidade<input class="in" data-food="${f.id}" data-field="unit" value="${esc(f.unit || '')}"></label><label class="bl-fl">g por unidade<input class="in num" type="number" inputmode="decimal" step="any" min="0" data-food="${f.id}" data-field="gpu" value="${f.gpu || 0}"></label>` : ''}<label class="bl-fl">Porção de referência (${f.basis === 'g' ? 'g' : esc(f.unit || 'un')})<input class="in num" type="number" inputmode="decimal" step="any" min="0" data-food="${f.id}" data-field="ref" value="${f.ref > 0 ? f.ref : ''}" placeholder="${f.basis === 'g' ? '100' : '1'}"></label></div>
    <label class="bl-chk" style="margin-top:10px"><input type="checkbox" data-food="${f.id}" data-field="est" ${f.est ? 'checked' : ''}><span>Valores estimados</span></label><p class="hint" style="margin:8px 0">Valores ${f.basis === 'g' ? 'por 100 g' : 'por ' + esc(f.unit || 'unidade')}. A porção de referência é só o ponto de partida ao tocar no alimento: ajuste sempre para o que você comeu.</p>
    <div class="bl-grid">${blNum(f.id, 'carb', 'Carboidratos totais (g)', f.carb)}${blNum(f.id, 'fiber', 'Fibras (g)', f.fiber)}${blNum(f.id, 'prot', 'Proteínas (g)', f.prot)}${blNum(f.id, 'fat', 'Gorduras (g)', f.fat)}${blNum(f.id, 'kcal', 'Calorias (kcal)', f.kcal)}</div></div></div></div>`;
}
/* ---- Alimentos: categorias recolhíveis (só apresentação; os dados do alimento não mudam) ---- */
const BL_GRP = [['cereal', 'Cereais e massas'], ['pao', 'Pães'], ['amil', 'Tapioca, raízes e tubérculos'], ['leg', 'Feijões e leguminosas'], ['verd', 'Verduras e legumes'], ['fruta', 'Frutas'], ['prot', 'Carnes, ovos e frios'], ['lat', 'Laticínios'], ['beb', 'Bebidas'], ['gord', 'Gorduras'], ['ole', 'Castanhas e oleaginosas'], ['dce', 'Doces e biscoitos'], ['sopa', 'Sopas'], ['outros', 'Outros alimentos']];
const blGrpOf = f => BL_GRP.some(g => g[0] === f.grp) ? f.grp : 'outros';
const blFltOn = () => !!blNm(S.blUi.fq || '') || (S.blUi.ff || 'todos') !== 'todos';
const blGoOpen = k => { const go = S.blUi.go || {}; return k in go ? !!go[k] : k === 'fav'; };
function blFoodGroups(list) {
  const out = [], favs = list.filter(f => f.fav);
  if (favs.length) out.push({ key: 'fav', label: '★ Favoritos', items: favs });
  BL_GRP.forEach(([k, l]) => { const it = list.filter(f => !f.fav && blGrpOf(f) === k); if (it.length) out.push({ key: k, label: l, items: it }); });
  return out;
}
function blFoodsList() {
  blSecPrep(); const fl = S.blUi.ff || 'todos', on = blFltOn();
  const groups = fl === 'rec' || fl === 'top' ? (blSec.size ? [{ key: 'sec-' + fl, label: fl === 'rec' ? 'Recentes' : 'Mais usados', items: blTopIds(fl).map(blFood).filter(Boolean) }] : []) : blFoodGroups(blFoodSort(S.bl.foods, S.blUi.fsort || 'nome', blSt));
  return groups.map(g => {
    const vis = g.items.filter(blFoodShow).length, open = on ? vis > 0 : blGoOpen(g.key);
    return `<details class="bl-grp" data-gk="${g.key}"${open ? ' open' : ''}${vis ? '' : ' hidden'}><summary class="bl-gs"><span class="bl-gn">${g.label}</span><span class="bl-gc">${vis === g.items.length ? g.items.length : vis + ' de ' + g.items.length}</span></summary><div class="bl-gb">${g.items.map(blFoodCard).join('')}</div></details>`;
  }).join('');
}
function blFoodsRefresh() { const l = $('#bl-flist'); if (l) { l.innerHTML = blFoodsList(); blApplyFlt(); } }
function blFoodsView() {
  const saved = mcAreaHTML();
  const rz = `<div class="card soft bl-rzl"><p class="hint" style="margin:0">A sua razão insulina/carboidratos fica na aba <b>Razão</b>.</p><button class="btn" data-bl="tab" data-tab="razao">Abrir Minha razão</button></div>`;
  blSecPrep();
  return rz + `<h2 class="sec">Minha alimentação</h2><p class="hint" style="margin:0 2px 8px">Biblioteca única do app: bolus, refeições e registros usam estes mesmos alimentos. Itens estimados vêm de tabelas médias: troque pelos números do rótulo.</p><div id="bl-quick">${blQuick()}</div>${blFoodFilter()}<div class="bl-gctl"><button type="button" class="btn sm" data-bl="gall" data-v="1">Expandir grupos</button><button type="button" class="btn sm" data-bl="gall" data-v="0">Recolher grupos</button></div><div class="stack bl-flist" id="bl-flist">${blFoodsList()}</div><p class="hint" id="bl-fnone" style="margin:10px 2px 0" hidden>Nenhum alimento encontrado.</p>
    <div class="stack bl-flist" style="margin-top:12px">${saved}
    <details class="bl-grp" id="bl-newgrp" data-gk="__new"${blGoOpen('__new') ? ' open' : ''}><summary class="bl-gs"><span class="bl-gn">Novo alimento</span></summary><div class="bl-sbody">${blAiBlock(null)}<form id="bl-new" class="stack" style="gap:10px;margin-top:14px"><p class="hint" style="margin:0">${aiState() === 'ok' ? 'Ou preencha à mão:' : 'Cadastre o alimento à mão:'}</p><input class="in" id="bl-nf-name" placeholder="Nome do alimento" required><div class="row bl-nf-r"><select class="in" id="bl-nf-basis" style="flex:1 1 120px"><option value="g">Por 100 g</option><option value="un">Por unidade</option></select><input class="in" id="bl-nf-unit" placeholder="Unidade (ex.: fatia)" style="flex:1 1 120px"><input class="in num" type="number" inputmode="decimal" step="any" min="0" id="bl-nf-gpu" placeholder="g por unidade" style="flex:1 1 120px"></div>
    <div class="bl-grid">${['carb:Carboidratos totais (g)', 'fiber:Fibras (g)', 'prot:Proteínas (g)', 'fat:Gorduras (g)', 'kcal:Calorias (kcal)'].map(x => { const [k, l] = x.split(':'); return `<label class="bl-fl">${l}<input class="in num" type="number" inputmode="decimal" step="any" min="0" id="bl-nf-${k}" value="0"></label>`; }).join('')}</div><button class="btn pri full" type="submit">Salvar alimento</button></form></div></details></div>`;
}
function blApplyFlt() {
  blSecPrep(); let n = 0; const on = blFltOn();
  document.querySelectorAll('#bl-flist .bl-food').forEach(el => { const f = blFood(el.dataset.fid), v = !!f && blFoodShow(f); el.hidden = !v; if (v) n++; });
  document.querySelectorAll('#bl-flist .bl-grp').forEach(g => {
    const tot = g.querySelectorAll('.bl-food').length, vis = g.querySelectorAll('.bl-food:not([hidden])').length, c = g.querySelector('.bl-gc');
    g.hidden = vis === 0; if (c) c.textContent = vis === tot ? String(tot) : vis + ' de ' + tot; g.open = on ? vis > 0 : blGoOpen(g.dataset.gk);
  });
  const e = $('#bl-fnone'); if (e) e.hidden = n > 0;
  const q = $('#bl-quick'); if (q) q.innerHTML = blQuick();
}
function viewBolus() {
  const tab = S.blUi.tab, d = blDate(), com = !!S.bl.days[d], isT = d === blToday();
  const tabs = [{ id: 'razao', l: 'Razão', ic: 'razao' }].concat(BL_MEALS.map(m => ({ id: m.id, l: m.short, ic: m.ic })), [{ id: 'dia', l: 'Dia', ic: 'dia' }, { id: 'alimentos', l: 'Alimentos', ic: 'alimentos' }]);
  const dt = d.split('-').map(Number), wd = new Date(dt[0], dt[1] - 1, dt[2]).getDay();
  const bar = tab === 'alimentos' || tab === 'razao' ? '' : `<div class="bl-date"><button class="btn" data-bl="prev" aria-label="Dia anterior">‹</button><input class="in" type="date" id="bl-day" value="${d}" aria-label="Escolher o dia"><button class="btn" data-bl="next" aria-label="Próximo dia">›</button></div>
    <div class="row" style="margin:10px 2px 0;gap:6px"><span class="tag">${WD[wd]} · ${fmtDate(d)}</span><span id="bl-dstat" class="tag ${com ? 'on' : ''}">${com ? 'Registrado' : 'Não registrado'}</span><span class="tag">${blWeekend(d) ? 'Fim de semana' : 'Dia de semana'}</span>${isT ? '' : '<button class="btn sm" data-bl="today">Ir para hoje</button>'}</div>`;
  return banners() + `<div id="bl"><div class="bl-tabs" role="tablist">${tabs.map(t => `<button class="seg-b ${t.id === tab ? 'on' : ''}${t.id === 'razao' ? ' bl-t-rz' : t.id === 'alimentos' ? ' bl-t-al' : ''}" role="tab" aria-selected="${t.id === tab}" data-bl="tab" data-tab="${t.id}">${blIc(t.ic)}<span>${t.l}</span></button>`).join('')}</div>${bar}
    <div class="stack" style="margin-top:14px;gap:0">${tab === 'razao' ? blRazaoView() : (tab === 'alimentos' ? '' : blRatioStrip()) + (tab === 'dia' ? blDayView() : tab === 'alimentos' ? blFoodsView() : blMealView(tab))}</div>
    <p class="hint" style="margin:18px 2px 0">Carboidrato líquido = carboidratos totais − fibras. A dose é calculada só com a sua razão insulina/carboidrato (aba Razão, definida com a sua equipe de saúde). O app faz apenas esse cálculo matemático: o resultado é a divisão exata, sem arredondamento, e não confirma nenhuma aplicação (a insulina aplicada só é registrada se você informar). O app não usa a glicemia para sugerir correção de dose e não substitui a orientação da sua equipe de saúde: a quantidade a aplicar segue o plano individual e a precisão do seu dispositivo. Confira sempre o resultado antes de aplicar. Em emergência, ligue 192 (SAMU).</p></div>`;
}

/* ================= Minha razão insulina/carboidratos =================
   A razão é sempre digitada pela pessoa, com a sua equipe de saúde. O app nunca a calcula, sugere ou altera.
   Os registros abaixo só descrevem o que aconteceu (dose, carboidratos, glicemias) para levar à consulta. */
const BL_INS = ['Lispro (Humalog)', 'Asparte (NovoRapid)', 'Glulisina (Apidra)', 'Fiasp', 'Lyumjev', 'Regular'];
const blP = id => (BL_MEALS.find(m => m.id === id) || { name: 'Período', short: 'Período' });
function blCleanRatios(o) { const r = {}; if (o && typeof o === 'object') BL_MEALS.forEach(m => { const v = blNumV(o[m.id]); if (blValid(v)) r[m.id] = v; }); return r; }
function blCleanRhist(l) { return (Array.isArray(l) ? l : []).filter(x => x && typeof x.ts === 'number' && typeof x.p === 'string' && (x.v === null || (x.v >= 1 && x.v <= 200))).map(x => ({ ts: x.ts, p: x.p.slice(0, 12), v: x.v })).slice(-60); }
/* cálculo de referência guardado junto do registro de dose (nunca é a quantidade aplicada) */
function blCleanCalc(c) { if (!c || typeof c !== 'object') return null; const ex = typeof c.ex === 'number' && isFinite(c.ex) && c.ex >= 0 ? c.ex : null; if (ex == null) return null; const nf = v => typeof v === 'number' && isFinite(v) ? v : null; return { ex, adj: nf(c.adj), rnd: blCleanRnd(c.rnd), ratio: blValid(c.ratio) ? c.ratio : null, net: nf(c.net), ts: nf(c.ts) }; }
function blCleanRlog(l) {
  const tm = v => /^\d{2}:\d{2}$/.test(v) ? v : '', nu = v => { v = parseFloat(v); return isFinite(v) && v >= 0 ? v : null; };
  return (Array.isArray(l) ? l : []).filter(r => r && typeof r.id === 'string' && typeof r.ts === 'number' && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && BL_MEALS.some(m => m.id === r.period) && r.carb > 0)
    .map(r => { const u = nu(r.ui), ap = r.applied === 'nao' ? 'nao' : r.applied === 'ni' ? 'ni' : u > 0 ? 'sim' : 'ni'; /* registro antigo (sem "applied") com Ui digitadas pela pessoa continua como aplicado; sem Ui = não informado, nunca zero */
      return { id: r.id, ts: r.ts, date: r.date, period: r.period, applied: ap, ui: ap === 'sim' ? u : null, itype: ap === 'sim' ? String(r.itype || '').slice(0, 40) : '', carb: +r.carb, mealTime: tm(r.mealTime), appTime: ap === 'sim' ? tm(r.appTime) : '', gb: nu(r.gb), ga: nu(r.ga), gaMin: nu(r.gaMin), reg: r.reg >= 1 ? +r.reg : null, calc: blCleanCalc(r.calc), notes: String(r.notes || '').slice(0, 400) }; }).slice(-1000);
}
const blRlog = () => S.bl.rlog || (S.bl.rlog = []);
function blRh(p, v) { S.bl.rhist = (S.bl.rhist || []).concat([{ ts: Date.now(), p, v }]).slice(-60); }
const blRs = r => r && r.applied !== 'nao' && r.ui > 0 ? r.carb / r.ui : null; /* só com insulina aplicada informada */
const blAvg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const blRatioTxt = r => r ? `1 Ui : ${fn(r, 1)} g` : '—';

/* faixa fixa no alto de cada aba: a razão é o parâmetro de referência */
function blRatioStrip() {
  const tab = S.blUi.tab, p = BL_MEALS.find(m => m.id === tab), r = p ? blRatioOf(p.id) : blGen(), own = p && blValid(S.bl.ratios && S.bl.ratios[p.id]);
  return `<button class="ic-strip" data-bl="tab" data-tab="razao" aria-label="Abrir Minha razão insulina/carboidratos"><span class="ic-l"><b>Minha razão</b><small>${p ? (own ? 'só para ' + esc(p.short.toLowerCase()) : 'geral · vale para ' + esc(p.short.toLowerCase())) : 'insulina/carboidratos'}</small></span><span class="ic-v num">${r ? blRatioTxt(r) : 'Definir'}</span><span class="ic-go" aria-hidden="true">›</span></button>`;
}

function rlogHTML(r) {
  const p = blP(r.period), obs = blRs(r), d = r.date.split('-');
  return `<button class="rec rl" data-key="r${r.id}" data-ts="${r.ts}" data-bl="rlogedit" data-id="${r.id}"><span class="tm num"><b>${esc(r.mealTime || '--:--')}</b><br>${d[2]}/${d[1]}</span>
    <span class="info"><span class="badge meal-b">${esc(p.name)}</span><span class="chips">${r.ui > 0 ? `<span class="tag">Insulina aplicada ${fn(r.ui, 1)} Ui${r.itype ? ' · ' + esc(r.itype) : ''}${r.appTime ? ' · às ' + esc(r.appTime) : ''}</span>` : r.applied === 'nao' ? '<span class="tag">Sem aplicação (informado)</span>' : '<span class="tag">Aplicação não informada</span>'}${r.calc ? `<span class="tag">Bolus calculado ${blXtxt(r.calc.ex)} Ui (referência)</span>` : ''}<span class="tag">${fn(r.carb, 1)} g líq.</span>${r.gb != null || r.ga != null ? `<span class="tag">glic. ${r.gb != null ? r.gb : '—'} → ${r.ga != null ? r.ga : '—'}</span>` : ''}</span></span>
    <span class="gl num">${obs != null ? fn(obs, 1) : '—'}<small>${obs != null ? 'g por Ui' : 'sem Ui informadas'}</small></span></button>`;
}
let blRlRef = null; /* cálculo de referência do formulário aberto (só referência; nunca preenche a aplicação) */
function rlogForm(r) {
  const now = new Date(), x = r || {}, tab = S.blUi.tab, h = now.getHours();
  const per = x.period || (BL_MEALS.some(m => m.id === tab) ? tab : (h < 10 ? 'cafe' : h < 15 ? 'almoco' : 'jantar'));
  const last = blRlog().slice().sort((a, b) => b.ts - a.ts)[0], pre = !r && BL_MEALS.some(m => m.id === tab) && !blSum(tab).inv ? Math.round(blSum(tab).net * 10) / 10 : 0;
  const carb = r ? r.carb : (pre > 0 ? pre : ''), v = k => x[k] != null ? x[k] : '';
  const cd = !r && pre > 0 && blOn(tab) && blRule(tab) ? blDoseOf(blSum(tab), tab) : null;
  blRlRef = r ? r.calc || null : cd && cd.exact != null ? { ex: cd.exact, adj: cd.adjusted, rnd: cd.rule, ratio: cd.ratio, net: cd.net, ts: Date.now() } : null;
  const ap = r ? { st: r.applied === 'sim' ? 'sim' : r.applied === 'nao' ? 'nao' : 'ni', u: r.ui, it: r.itype, tm: r.appTime } : { st: 'sim', u: '', it: last ? last.itype : '', tm: '' };
  const num = (id, lab, val, st, mx, ph) => `<div class="field"><label class="fl" for="${id}">${lab}</label><input class="in num" type="number" inputmode="decimal" step="${st}" min="0" max="${mx}" id="${id}" value="${val}" placeholder="${ph || ''}"></div>`;
  return `<h2>${r ? 'Editar registro' : 'Registrar dose e refeição'}</h2><p class="hint" style="margin:0 0 12px">Anote o que aconteceu. Informe a insulina que você realmente aplicou: o app não preenche essa quantidade com o cálculo, não calcula nem muda a sua razão. Esses dados servem para você levar à consulta.</p>${blRlRef ? `<p class="hint" style="margin:0 0 12px"><b>Bolus calculado pelo GLUXO (referência):</b> <span class="num">${blXtxt(blRlRef.ex)} Ui</span>${blRlRef.ratio ? ' · razão 1 Ui : ' + fn(blRlRef.ratio, 1) + ' g' : ''}${blRlRef.net != null ? ' · ' + blN(blRlRef.net) + ' g líq.' : ''}. Não é insulina aplicada${r ? '' : ' e não foi preenchido acima; se você mudar os carboidratos, essa referência não é guardada'}.</p>` : ''}
    <form id="rlog-form" data-id="${r ? r.id : ''}" novalidate><div class="form-grid">
    <div class="field"><label class="fl" for="rl-p">Período do dia</label><select class="in" id="rl-p">${BL_MEALS.map(m => `<option value="${m.id}"${m.id === per ? ' selected' : ''}>${m.name}</option>`).join('')}</select></div>
    <div class="field"><label class="fl" for="rl-dt">Data</label><input class="in" type="date" id="rl-dt" value="${r ? r.date : isoDate(now)}" max="${isoDate(now)}"></div>
    ${blAppFields('rl', ap)}
    ${num('rl-c', 'Carboidratos líquidos (g)', carb, 'any', 500, 'Ex.: 60')}
    <div class="field"><label class="fl" for="rl-tm">Horário da refeição (independente do horário da aplicação)</label><input class="in" type="time" id="rl-tm" value="${r ? r.mealTime : (HM(now.getTime()))}"></div>
    ${num('rl-gb', 'Glicemia antes (mg/dL)', v('gb'), '1', 600, '')}
    ${num('rl-ga', 'Glicemia depois (mg/dL)', v('ga'), '1', 600, '')}
    ${num('rl-gm', 'Depois: minutos após a refeição', v('gaMin'), '1', 600, 'Ex.: 120')}
    <div class="field full"><label class="fl" for="rl-n">Observações</label><textarea class="in" id="rl-n" maxlength="400" style="min-height:64px" placeholder="Ex.: caminhada depois, refeição com muita gordura, local da aplicação…">${esc(r ? r.notes : '')}</textarea></div></div>
    ${pre > 0 && !r ? '<p class="hint" style="margin:8px 0 0">Carboidratos preenchidos com o total líquido da refeição aberta. Ajuste se comeu diferente.</p>' : ''}
    <p class="err" id="rlog-err" role="alert"></p><div class="stack" style="margin-top:10px"><button class="btn pri full" type="submit">${r ? 'Salvar' : 'Adicionar registro'}</button>${r ? `<button class="btn full" type="button" data-act="rlog-del-ask" data-id="${r.id}">Excluir registro</button>` : ''}<button class="btn full" type="button" data-act="close">Cancelar</button></div></form>`;
}
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return; const a = el.dataset.act;
  if (a === 'blh-f') { openSheet(blCalcHistSheet(el.dataset.f)); return; }
  if (a === 'rlog-del-ask') { el.dataset.act = 'rlog-del-do'; el.textContent = 'Toque de novo para excluir'; el.classList.add('pri'); }
  else if (a === 'rlog-del-do') { S.bl.rlog = blRlog().filter(x => x.id !== el.dataset.id); blSave(); closeSheet(); render(); toast('Registro excluído.'); }
});
document.addEventListener('submit', e => {
  if (e.target.id !== 'rlog-form') return; e.preventDefault();
  const f = e.target, err = m => { $('#rlog-err').textContent = m; }, g = id => $('#' + id).value.trim(), n = id => { const v = blNumV(g(id)); return isFinite(v) ? v : null; };
  const ar = blAppRead('rl'); if (ar.err) return err(ar.err);
  const carb = n('rl-c'), gb = n('rl-gb'), ga = n('rl-ga'), gm = n('rl-gm'), dt = g('rl-dt'), tm = g('rl-tm');
  if (!(carb > 0 && carb <= 500)) return err('Informe os carboidratos líquidos da refeição, em gramas.');
  if (!dt || !/^\d{2}:\d{2}$/.test(tm)) return err('Informe a data e o horário da refeição.');
  for (const [v, l] of [[gb, 'antes'], [ga, 'depois']]) if (v != null && (v < 20 || v > 600)) return err(`Glicemia ${l}: informe um valor entre 20 e 600 mg/dL.`);
  if (gm != null && (gm < 5 || gm > 600)) return err('Minutos após a refeição: informe entre 5 e 600.');
  const ts = mkTs(dt, tm); if (ts > Date.now() + 60000) return err('O horário da refeição não pode estar no futuro.');
  const A = ar.app, ui = A && A.st === 'sim' ? A.u : null;
  const period = g('rl-p'), rec = { id: f.dataset.id || uid(), ts, date: dt, period, applied: A ? A.st : 'ni', ui, itype: ui != null ? A.it : '', carb, mealTime: tm, appTime: ui != null ? A.tm : '', gb, ga, gaMin: gm, reg: blRatioOf(period), calc: null, notes: g('rl-n').slice(0, 400) };
  const l = blRlog(), i = l.findIndex(x => x.id === rec.id);
  if (i >= 0) { rec.reg = l[i].reg; rec.calc = l[i].calc || null; l[i] = rec; } /* na edição, a razão e o cálculo de referência guardados não mudam */
  else { rec.calc = blRlRef && blRlRef.net != null && Math.abs(blRlRef.net - carb) <= 0.051 ? blRlRef : null; l.push(rec); }
  S.bl.rlog = l.sort((a, b) => a.ts - b.ts);
  blSave(); closeSheet(); render(); toast(ui != null ? `Registrado. Razão deste registro: 1 Ui : ${fn(carb / ui, 1)} g. Sua razão cadastrada não muda.` : A ? 'Registrado: sem aplicação de insulina.' : 'Registrado sem quantidade aplicada informada.');
});

/* acompanhamento por período */
function blRStats() {
  const out = [];
  BL_MEALS.forEach(m => {
    const l = blRlog().filter(r => r.period === m.id).sort((a, b) => a.ts - b.ts); if (!l.length) return;
    const last = l.slice(-10), la = l.filter(r => r.ui > 0), lastA = la.slice(-10), rt = a => { const u = a.reduce((s, r) => s + r.ui, 0); return u ? a.reduce((s, r) => s + r.carb, 0) / u : null; }; /* razão observada: só registros com insulina aplicada informada */
    const both = last.filter(r => r.gb != null && r.ga != null);
    let trend = null;
    if (la.length >= 6) { const a = rt(la.slice(-3)), b = rt(la.slice(-6, -3)); if (a && b) { const pc = Math.round((a - b) / b * 100); trend = Math.abs(pc) >= 20 ? `Nos 3 últimos registros a razão observada ${pc > 0 ? 'subiu' : 'caiu'} ${Math.abs(pc)}% em relação aos 3 anteriores. Mostre isso ao seu endocrinologista.` : 'Nos últimos registros a razão observada está estável.'; } }
    out.push({ m, n: l.length, used: lastA.length, obs: rt(lastA), reg: blRatioOf(m.id), gb: blAvg(last.filter(r => r.gb != null).map(r => r.gb)), ga: blAvg(last.filter(r => r.ga != null).map(r => r.ga)), dg: blAvg(both.map(r => r.ga - r.gb)), nb: both.length, trend });
  });
  return out;
}
function blTrackHTML() {
  const st = blRStats();
  if (!st.length) return '<div class="card">' + emptyBlock('Nada para acompanhar ainda', 'Registre doses e refeições acima. Com alguns registros por período, o app mostra a razão observada ao lado da sua razão cadastrada.') + '</div>';
  const row = (a, b) => `<div class="row sp"><span>${a}</span><b class="num">${b}</b></div>`;
  return '<div class="stack">' + st.map(x => `<div class="card"><div class="row sp" style="margin-bottom:8px"><b>${esc(x.m.name)}</b><span class="tag">${x.n} registro${x.n === 1 ? '' : 's'}</span></div><div class="bl-facts">
    ${row('Razão cadastrada', blRatioTxt(x.reg))}${row(x.used ? 'Razão observada (últimos ' + x.used + ' com insulina aplicada)' : 'Razão observada (nenhum registro com insulina aplicada informada)', blRatioTxt(x.obs))}${x.gb != null ? row('Glicemia antes (média)', Math.round(x.gb) + ' mg/dL') : ''}${x.ga != null ? row('Glicemia depois (média)', Math.round(x.ga) + ' mg/dL') : ''}${x.dg != null ? row('Variação média (' + x.nb + ' com as duas)', (x.dg > 0 ? '+' : '') + Math.round(x.dg) + ' mg/dL') : ''}</div>
    ${x.trend ? `<p class="hint" style="margin:10px 0 0">${x.trend}</p>` : ''}</div>`).join('') + '</div>'
    + '<p class="hint" style="margin:12px 2px 0">Razão observada = carboidratos ÷ insulina aplicada que você informou nos registros (registros sem aplicação informada ficam de fora; ausência não conta como zero). É um retrato do que você anotou, não uma recomendação: ela não muda a sua razão cadastrada. Se parte da insulina serviu para corrigir glicemia alta, a razão observada não reflete só a refeição.</p>';
}
function blHistHTML() {
  const h = (S.bl.rhist || []).slice().reverse().slice(0, 8);
  if (!h.length) return '<p class="hint" style="margin:12px 2px 0">Quando você alterar a razão cadastrada, a mudança aparece aqui com a data.</p>';
  return `<div class="card" style="margin-top:12px"><b>Alterações da razão cadastrada</b><div class="bl-facts" style="margin-top:8px">${h.map(x => `<div class="row sp"><span>${fmtDate(isoDate(new Date(x.ts)))} · ${x.p === 'geral' ? 'Geral' : esc(blP(x.p).short)}</span><b class="num">${x.v ? '1 : ' + fn(x.v, 1) + ' g' : 'removida'}</b></div>`).join('')}</div></div>`;
}

const BL_TUT = [
  ['O que é a razão insulina/carboidratos', '<p>É o número que diz <b>quantos gramas de carboidrato 1 unidade (Ui) de insulina rápida cobre</b>. Ela existe para ligar o que você come à dose de insulina da refeição.</p><p>É um número <b>pessoal</b>: muda de pessoa para pessoa e pode ser diferente no café da manhã, no almoço e no jantar. Também pode mudar com o tempo, com o peso, com a atividade física e com o tratamento.</p>'],
  ['Como ela é representada', '<p>Costuma ser escrita assim: <b>1:15</b> ou “1 Ui para 15 g”. Isso quer dizer que 1 Ui cobre 15 g de carboidrato. Quanto menor o segundo número, mais insulina para a mesma quantidade de carboidrato.</p><p>Só para entender a conta (não é recomendação): numa razão de 1:15, uma refeição com 60 g de carboidratos líquidos dá 60 ÷ 15 = 4. É essa divisão que o app faz com a razão que <b>você</b> informou.</p><p>Carboidrato líquido = carboidratos totais − fibras.</p>'],
  ['Onde encontrar essa informação', '<p>Ela vem da <b>sua equipe de saúde</b>: endocrinologista, educador em diabetes ou nutricionista. Procure:</p><ul><li>na receita ou no plano de insulina que você recebeu;</li><li>nas anotações ou no relatório da última consulta;</li><li>nas configurações da bomba de insulina ou do aplicativo dela, em “relação insulina/carboidrato” (I:C);</li><li>no portal do seu plano de saúde ou do hospital, se houver.</li></ul><p>Se você não achar ou tiver dúvida, <b>pergunte à equipe</b>. Não use o número de outra pessoa e não tente descobrir por conta própria.</p>'],
  ['Como conversar com o endocrinologista', '<p>Leve seus registros daqui (doses, carboidratos, glicemias antes e depois) e pergunte:</p><ul><li>Qual é a minha razão em cada período do dia? Vale para os lanches?</li><li>Quanto tempo antes da refeição devo aplicar?</li><li>Em que momento devo medir a glicemia depois de comer?</li><li>Como corrijo uma glicemia alta? (isso é outro cálculo, com outro fator)</li><li>Quando devo revisar a razão e que sinais pedem contato antes da consulta?</li></ul><p>Peça que a razão e as orientações venham <b>por escrito</b>.</p>'],
  ['Como registrar no aplicativo', '<ol><li>Na aba <b>Razão</b>, digite a razão que a sua equipe definiu. Se ela muda por período, preencha o café, o almoço e o jantar.</li><li>Depois da refeição, toque em <b>Registrar dose e refeição</b>.</li><li>Informe o período, a insulina rápida usada (e o tipo), os carboidratos líquidos e os horários da refeição e da aplicação.</li><li>Anote a glicemia de antes e, no tempo combinado com a sua equipe, a de depois.</li><li>Use as observações para o que pode ter influenciado (atividade, refeição gordurosa, estresse, local da aplicação).</li></ol>'],
  ['Como interpretar os registros', '<p>Olhe o <b>conjunto</b>, não um dia só. Em <b>Acompanhamento</b>, compare a razão cadastrada com a observada e veja a variação média da glicemia depois das refeições.</p><p>Um dia ruim costuma ter explicação: gordura e proteína em excesso, atividade, doença, estresse, horário da aplicação, insulina vencida ou mal armazenada, local da injeção.</p><p>Se glicemias altas ou baixas se repetirem nos mesmos períodos, ou se a razão observada mudar bastante e de forma constante, <b>leve os registros ao seu endocrinologista</b>. Só ele decide se a razão deve mudar. O app não ajusta nada sozinho.</p><p>Hipoglicemia: siga o plano da sua equipe. Em emergência, ligue 192 (SAMU).</p>']
];
function blRazaoView() {
  const g = blGen(), lg = blLegacy(), per = BL_MEALS.filter(m => blValid(S.bl.ratios && S.bl.ratios[m.id]));
  const hero = `<div class="card red hero ic-hero"><div class="eyebrow">Minha razão insulina/carboidratos</div>
    <div class="ic-big">${g ? `<span class="num">1</span><small>Ui</small><span class="ic-c">:</span><span class="num">${fn(g, 1)}</span><small>g</small>` : '<span class="num">—</span>'}</div>
    <div class="hr-d" style="text-align:center">${g ? '1 unidade de insulina rápida para cada ' + fn(g, 1) + ' g de carboidratos líquidos' : 'Nenhuma razão configurada. Informe abaixo a razão definida pelo seu plano de tratamento: sem ela o app não calcula o bolus.'}</div>
    ${per.length ? `<div class="ic-per">${per.map(m => `<span><small>${esc(m.short)}</small><b class="num">1 : ${fn(S.bl.ratios[m.id], 1)}</b></span>`).join('')}</div>` : ''}</div>`;
  const legacy = lg ? `<div class="card" role="alert"><b>Razão de uma versão anterior, não confirmada</b><p class="hint" style="margin:6px 0 10px">Foi encontrada a razão geral 1:${fn(S.bl.ratio, 1)}, que as versões antigas do app preenchiam sozinhas. Ela está guardada, mas <b>não está sendo usada</b> e nenhuma dose é calculada com ela. Se esse é o valor do seu plano de tratamento, confirme. Senão, digite a sua razão abaixo ou descarte este valor.</p><div class="stack" style="gap:8px"><button class="btn pri full" data-bl="ratio-ok">Confirmar 1:${fn(S.bl.ratio, 1)} como minha razão</button><button class="btn full" data-bl="ratio-drop">Descartar este valor</button></div></div>` : '';
  const form = legacy + `<div class="card"><p class="hint" style="margin:0 0 12px"><b>Quem define a razão é a sua equipe de saúde.</b> O app nunca a calcula, sugere ou altera sozinho: ele só faz a conta com o número que você digitar. O GLUXO não substitui a consulta.</p>
    <div class="field"><label class="fl" for="bl-ratio">Razão geral: 1 Ui cobre quantos gramas de carboidrato líquido?</label><input class="in num" id="bl-ratio" type="number" inputmode="decimal" step="any" min="1" max="200" value="${g || ''}" placeholder="Obrigatória: conforme o seu plano de tratamento"></div>
    <div class="fl" style="margin:14px 0 4px">Razão por período (opcional)</div><p class="hint" style="margin:0 0 8px">Preencha só se a sua equipe indicou razões diferentes. Em branco, vale a razão geral.</p>
    <div class="bl-grid">${BL_MEALS.map(m => `<label class="bl-fl">${m.name}<input class="in num" type="number" inputmode="decimal" step="any" min="1" max="200" data-blrp="${m.id}" value="${S.bl.ratios && S.bl.ratios[m.id] || ''}" placeholder="${g ? 'geral ' + fn(g, 1) : 'g por Ui'}"></label>`).join('')}</div>
    <div class="fl" style="margin:14px 0 8px">Refeições com bolus</div><div class="row">${BL_MEALS.map(m => `<label class="bl-chk"><input type="checkbox" data-blon="${m.id}" ${blOn(m.id) ? 'checked' : ''}><span>${m.short}</span></label>`).join('')}</div></div>${blHistHTML()}`;
  const log = blRlog().slice().sort((a, b) => b.ts - a.ts), reg = `<div class="card"><p class="hint" style="margin:0 0 12px">Anote cada refeição e a insulina que você de fato aplicou (ou que não aplicou): quantidade, carboidratos, horários e glicemias de antes e depois. Esses dados ajudam você e a sua equipe a acompanhar a razão.</p><button class="btn pri full" data-bl="rlogadd">+ Registrar dose e refeição</button></div>
    ${log.length ? `<div class="stack" style="gap:8px;margin-top:12px">${log.slice(0, 20).map(rlogHTML).join('')}</div>${log.length > 20 ? `<p class="hint" style="margin:8px 2px 0">Mostrando os 20 mais recentes de ${log.length}.</p>` : ''}` : ''}`;
  const tut = `<div class="card soft" style="margin-bottom:10px"><p class="hint" style="margin:0"><b>Segurança.</b> Este conteúdo é educativo. A definição e os ajustes da razão são feitos com o profissional que cuida do seu tratamento. O app não substitui a consulta.</p></div>
    ${BL_TUT.map(([t, b], i) => `<details class="ic-tut"><summary>${i + 1}. ${t}</summary><div class="ic-tb">${b}</div></details>`).join('')}`;
  return `<h2 class="sec">Minha razão insulina/carboidratos</h2>${hero}<div style="height:12px"></div>${form}
    <h2 class="sec">Registros de dose (insulina aplicada)</h2>${reg}
    <h2 class="sec">Acompanhamento</h2>${blTrackHTML()}
    <h2 class="sec">Tutorial: entenda a sua razão</h2>${tut}`;
}


/* ---- Backup: o que conta como dado do bolus e como unir um backup sem perder nem duplicar ---- */
/* No app completo os alimentos e modelos de fábrica são dados do usuário; precisam ir no backup mesmo sem edição (a versão do APK começa vazia). */
const blExport = () => !BL_PUBLIC || blDirty();
const blDirty = () => { try { return JSON.stringify(S.bl) !== JSON.stringify(blDefault()); } catch (e) { return true; } };
/* Une o bolus de um backup ao que já existe. Nas definições (valores dos alimentos, modelos de refeição, razão I:C e chaves) o backup
   prevalece, porque quem restaura quer os dados do backup de volta; o que só existe aqui (alimentos, dias, refeições e registros) é mantido.
   Alimentos iguais (mesmo nome) são reaproveitados e as referências (modelos e dias) são religadas ao alimento local. */
function blMerge(b) {
  if (!b || typeof b !== 'object' || !Array.isArray(b.foods)) return { foods: 0, days: 0 };
  const nm = x => String(x || '').trim().toLowerCase(), map = {}, st = { foods: 0, days: 0, upd: 0, tpl: 0, meals: 0 };
  const D = blDefault(), same = (p, q) => { try { return JSON.stringify(p) === JSON.stringify(q); } catch (e) { return false; } }; /* valor local igual ao padrão do app = ainda não personalizado */
  b.foods.filter(f => f && f.id && typeof f.name === 'string').forEach(f => {
    const same = S.bl.foods.find(x => x.id === f.id && nm(x.name) === nm(f.name)), byName = S.bl.foods.find(x => nm(x.name) === nm(f.name));
    const tgt = same || byName;
    if (tgt) { map[f.id] = tgt.id; const nv = { ...f, id: tgt.id }; if (JSON.stringify(nv) !== JSON.stringify(tgt)) { Object.keys(tgt).forEach(k => delete tgt[k]); Object.assign(tgt, nv); st.upd++; } }
    else { const id = S.bl.foods.some(x => x.id === f.id) ? 'f' + uid() : f.id; S.bl.foods.push({ ...f, id }); map[f.id] = id; st.foods++; }
  });
  const rl = m => { const o = {}; BL_MEALS.forEach(x => { if (Array.isArray(m && m[x.id])) o[x.id] = m[x.id].filter(it => it && map[it.f]).map(it => ({ ...it, f: map[it.f] })); }); return o; };
  const empty = m => !m || BL_MEALS.every(x => !(m[x.id] || []).length);
  if (b.tpl && typeof b.tpl === 'object') ['sem', 'fds'].forEach(k => { if (b.tpl[k] && typeof b.tpl[k] === 'object') { const r = rl(b.tpl[k]), cur = { ...blEmptyM(), ...S.bl.tpl[k] }; BL_MEALS.forEach(x => { if (Array.isArray(b.tpl[k][x.id]) && (r[x.id] || []).length && JSON.stringify(cur[x.id]) !== JSON.stringify(r[x.id])) { cur[x.id] = r[x.id]; st.tpl++; } }); S.bl.tpl[k] = cur; } });
  if (b.days && typeof b.days === 'object') Object.keys(b.days).forEach(d => { if (/^\d{4}-\d{2}-\d{2}$/.test(d) && !S.bl.days[d] && b.days[d] && typeof b.days[d] === 'object') { S.bl.days[d] = { ...blEmptyM(), ...rl(b.days[d]) }; st.days++; } });
  /* razão geral do backup: a confirmada pela pessoa prevalece; um 15 sem prova (padrão antigo) nunca sobrescreve uma razão confirmada daqui */
  const bc = blRatioClass(b);
  if (bc.src === 'user') { S.bl.ratio = bc.ratio; S.bl.ratioSrc = 'user'; }
  else if (bc.src === 'legacy' && blGen() == null) { S.bl.ratio = bc.ratio; S.bl.ratioSrc = 'legacy'; }
  if (S.bl.rnd == null && blCleanRnd(b.rnd)) S.bl.rnd = blCleanRnd(b.rnd); /* regra individual de arredondamento: só restaura se aqui não houver nenhuma */
  if (b.bolusOn && typeof b.bolusOn === 'object') S.bl.bolusOn = { ...S.bl.bolusOn, ...b.bolusOn };
  const rr = blCleanRatios(b.ratios); S.bl.ratios = S.bl.ratios || {}; Object.keys(rr).forEach(k => { S.bl.ratios[k] = rr[k]; });
  const hk = new Set((S.bl.rhist || []).map(x => x.ts + '|' + x.p)); S.bl.rhist = (S.bl.rhist || []).concat(blCleanRhist(b.rhist).filter(x => !hk.has(x.ts + '|' + x.p))).sort((x, y) => x.ts - y.ts).slice(-60);
  const cbm = blCleanMeals(b.meals), hm = new Set(blMeals().map(m => m.id)), nmeals = cbm.filter(m => !hm.has(m.id)); st.meals = nmeals.length;
  blMeals().forEach(m => { const o = cbm.find(x => x.id === m.id); if (o) { if (!m.app && o.app) m.app = o.app; if (m.calcTs == null && o.calcTs != null) m.calcTs = o.calcTs; } }); /* mesmo registro nos dois lados: completa só o que faltava aqui (aplicação informada e hora do cálculo); nada local é sobrescrito */
  S.bl.meals = blMeals().concat(nmeals);
  const cbr = blCleanRlog(b.rlog), hr = new Set(blRlog().map(r => r.id));
  blRlog().forEach(r => { const o = cbr.find(x => x.id === r.id); if (o && !r.calc && o.calc) r.calc = o.calc; });
  S.bl.rlog = blRlog().concat(cbr.filter(r => !hr.has(r.id))).sort((x, y) => x.ts - y.ts);
  return st;
}

VIEWS.bolus = viewBolus; TITLES.bolus = 'Cálculo de bolus';

/* ---- eventos ---- */
document.addEventListener('click', e => {
  const b = e.target.closest('#bl [data-bl]'); if (!b) return; e.stopPropagation();
  const a = b.dataset.bl, m = b.dataset.meal, U = S.blUi;
  if (U.pend && String(U.pend).startsWith('fd-') && a !== 'delfood') { const pid = U.pend.slice(3); U.pend = null; const d = document.querySelector('#bl-flist [data-bl="delfood"][data-food="' + pid + '"]'); if (d) { d.textContent = 'Excluir'; const h = d.closest('.row'); if (h && h.nextElementSibling && h.nextElementSibling.classList.contains('hint')) h.nextElementSibling.remove(); } }
  if (a === 'ai') { blAi(m || null); return; }
  if (a === 'blh') { openSheet(blCalcHistSheet(m || '')); return; }
  if (a === 'ix') { U.iopen = U.iopen || {}; const k = m + '|' + b.dataset.key, o = !U.iopen[k]; U.iopen[k] = o; const el = b.closest('.bl-it2'); if (el) { el.classList.toggle('open', o); const bd = el.querySelector('.bl-ib2'); if (bd) bd.hidden = !o; b.setAttribute('aria-expanded', o); } return; }
  if (a === 'iall') { const v = b.dataset.v === '1'; U.iopen = U.iopen || {}; (blM()[m] || []).forEach(it => { U.iopen[m + '|' + it.f] = v; }); blMealRefresh(m); return; }
  if (a === 'addx') { U.aopen = U.aopen || {}; const o = !(m in U.aopen ? U.aopen[m] : !(blM()[m] || []).length); U.aopen[m] = o; const bd = $('#bl-addbody'); if (bd) bd.hidden = !o; b.setAttribute('aria-expanded', o); b.textContent = o ? 'Fechar adição' : '+ Adicionar alimento'; return; }
  if (a === 'rlogadd') { openSheet(rlogForm()); return; }
  if (a === 'rlogedit') { const r = blRlog().find(x => x.id === b.dataset.id); if (r) openSheet(rlogForm(r)); return; }
  if (a === 'mealdone') { const sm = blSum(m); if (!sm.rows.length) return; if (sm.inv) { toast('Corrija ou remova os itens sem quantidade válida antes de registrar.'); return; } openSheet(mealLogForm(null, m)); return; }
  if (a === 'ratio-ok') { if (blLegacy()) { blRh('geral', S.bl.ratio); S.bl.ratioSrc = 'user'; blSave(); render(); toast('Razão confirmada.'); } return; }
  if (a === 'ratio-drop') { if (blLegacy()) { S.bl.ratio = null; S.bl.ratioSrc = null; blSave(); render(); toast('Valor descartado. Informe a sua razão.'); } return; }
  if (a === 'tab') { U.tab = b.dataset.tab; U.pend = null; render(); return; }
  if (a === 'fx') { U.fopen = U.fopen || {}; const id = b.dataset.food, o = !U.fopen[id]; U.fopen[id] = o; const el = document.querySelector('#bl-flist [data-fid="' + id + '"]'); if (el) { el.classList.toggle('open', o); const bd = el.querySelector('.bl-fbody'); if (bd) bd.hidden = !o; b.setAttribute('aria-expanded', o); } return; }
  if (a === 'fedit') { U.fopen = U.fopen || {}; U.fedit = U.fedit || {}; const id = b.dataset.food; U.fedit[id] = !U.fedit[id]; if (U.fedit[id]) U.fopen[id] = true; blFoodsRefresh(); return; }
  if (a === 'dup') { const c = blDupFood(b.dataset.food); if (!c) return; blSave(); U.fopen = U.fopen || {}; U.fedit = U.fedit || {}; U.fopen[c.id] = U.fedit[c.id] = true; U.ff = 'todos'; U.fq = ''; (U.go = U.go || {})[blGrpOf(c)] = true; render(); toast('Alimento duplicado. Ajuste o nome ou os valores.'); setTimeout(() => { const el = document.querySelector('#bl-flist [data-fid="' + c.id + '"]'); if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 60); return; }
  if (a === 'fjump') { const f = blFood(b.dataset.food); if (!f) return; U.fopen = U.fopen || {}; U.fopen[f.id] = true; U.ff = 'todos'; U.fq = ''; (U.go = U.go || {})[f.fav ? 'fav' : blGrpOf(f)] = true; render(); setTimeout(() => { const el = document.querySelector('#bl-flist [data-fid="' + f.id + '"]'); if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 60); return; }
  if (a === 'fnew') { (U.go = U.go || {}).__new = true; const g = $('#bl-newgrp'); if (g) { g.open = true; g.scrollIntoView({ block: 'start', behavior: 'smooth' }); const i = $('#bl-nf-name'); if (i) setTimeout(() => i.focus({ preventScroll: true }), 250); } return; }
  if (a === 'prev') U.date = blAdd(blDate(), -1); else if (a === 'next') U.date = blAdd(blDate(), 1); else if (a === 'today') U.date = null;
  else if (a === 'goto') { U.date = b.dataset.date; U.tab = 'dia'; window.scrollTo(0, 0); }
  else if (a === 'daycommit') { blM(true); blSave(); }
  else if (a === 'daydel') { if (U.pend === 'day-del') { delete S.bl.days[blDate()]; U.pend = null; blSave(); } else { U.pend = 'day-del'; render(); return; } }
  else if (a === 'daytpl') { if (U.pend === 'day-tpl') { S.bl.tpl[blWeekend(blDate()) ? 'fds' : 'sem'] = blClone(blM()); U.pend = null; blSave(); } else { U.pend = 'day-tpl'; render(); return; } }
  else if (a === 'addf') { const added = blAddFood(m, b.dataset.food); if (!added) return; U.aopen = U.aopen || {}; if (!(m in U.aopen)) U.aopen[m] = true; if (!(added.q > 0) || added.r) { U.iopen = U.iopen || {}; U.iopen[m + '|' + b.dataset.food] = true; } blMealRefresh(m); const sr = $('#bl-sr-' + m), si = $('#bl-s-' + m); if (sr && sr.contains(b)) { sr.innerHTML = ''; if (si) si.value = ''; } const nb = $('#bl-fm [data-food="' + b.dataset.food + '"]'); if (nb) { nb.classList.add('added'); setTimeout(() => nb.classList.remove('added'), 700); } return; }
  else if (a === 'fmall') { U.fall = U.fall || {}; U.fall[m] = !U.fall[m]; const fm = $('#bl-fm'); if (fm) fm.innerHTML = blFreqHTML(m); return; }
  else if (a === 'fav') { const f = blFood(b.dataset.food); if (f) { f.fav = !f.fav; blSave(); if ($('#bl-flist')) blFoodsRefresh(); else { b.classList.toggle('on', f.fav); b.textContent = f.fav ? '★' : '☆'; b.setAttribute('aria-pressed', f.fav); b.setAttribute('aria-label', f.fav ? 'Remover dos favoritos' : 'Marcar como favorito'); } } return; }
  else if (a === 'gall') { const v = b.dataset.v === '1', go = U.go = U.go || {}; document.querySelectorAll('#bl-flist .bl-grp').forEach(g => { go[g.dataset.gk] = v; }); if (blFltOn()) { U.ff = 'todos'; U.fq = ''; const q = $('#bl-fs'); if (q) q.value = ''; document.querySelectorAll('.bl-flt [data-bl="flt"]').forEach(x => { const on = x.dataset.flt === 'todos'; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); } blFoodsRefresh(); return; }
  else if (a === 'fmeal') { const f = blFood(b.dataset.food); if (f) { f.meals = f.meals || []; const i = f.meals.indexOf(m); if (i >= 0) f.meals.splice(i, 1); else { f.meals.push(m); f.pr = f.pr || {}; if (!f.pr[m]) f.pr[m] = 2; } blSave(); const on = f.meals.includes(m); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } return; }
  else if (a === 'flt') { U.ff = b.dataset.flt; document.querySelectorAll('.bl-flt [data-bl="flt"]').forEach(x => { const on = x.dataset.flt === U.ff; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); blFoodsRefresh(); return; }
  else if (a === 'remove') { const row = b.closest && b.closest('.bl-it2'), idx = +b.dataset.idx, go = () => { blL(blM(true), m).splice(idx, 1); blSave(); if ($('#bl-items')) blMealRefresh(m); }; if ($('#bl-items .bl-out')) return; if (row && !blReduce()) { row.classList.add('bl-out'); setTimeout(go, 140); } else go(); return; }
  else if (a === 'reset') { if (U.pend === m) { blM(true)[m] = blClone(blTpl(blDate())[m] || []); U.pend = null; blSave(); } else { U.pend = m; render(); return; } }
  else if (a === 'delfood') { const id = b.dataset.food; if (U.pend !== 'fd-' + id) { U.pend = 'fd-' + id; U.fopen = U.fopen || {}; U.fedit = U.fedit || {}; U.fopen[id] = U.fedit[id] = true; blFoodsRefresh(); return; } U.pend = null; if (U.fopen) delete U.fopen[id]; if (U.fedit) delete U.fedit[id]; S.bl.foods = S.bl.foods.filter(f => f.id !== id); blEach(mm => Object.keys(mm).forEach(k => { mm[k] = (mm[k] || []).filter(it => it.f !== id); })); blSave(); }
  U.pend = a.startsWith('day') ? null : U.pend; render();
}, true);
document.addEventListener('click', e => { const tr = e.target.closest && e.target.closest('#bl summary.bl-trs'); if (tr) { const g = tr.parentElement; setTimeout(() => { S.blUi.topen = g.open; }, 0); } });
document.addEventListener('click', e => { const sm = e.target.closest && e.target.closest('#bl summary.bl-gs'); if (!sm || blFltOn()) return; const g = sm.parentElement; setTimeout(() => { (S.blUi.go = S.blUi.go || {})[g.dataset.gk] = g.open; }, 0); });
document.addEventListener('input', e => {
  const t = e.target; if (!t.closest || !t.closest('#bl')) return;
  if (t.dataset.meal !== undefined && t.dataset.idx !== undefined && t.type === 'number') { const q = parseFloat(String(t.value).replace(',', '.')); const it = blL(blM(true), t.dataset.meal)[+t.dataset.idx]; if (!it) return; it.q = isNaN(q) || q < 0 ? 0 : q; delete it.r; blSave(); blRefresh(t.dataset.meal); }
  if (t.id === 'bl-fs') { S.blUi.fq = t.value; blApplyFlt(); return; }
  if (t.dataset.blsearch) { const r = $('#bl-sr-' + t.dataset.blsearch); if (r) r.innerHTML = blSearchRes(t.dataset.blsearch, t.value); }
});
document.addEventListener('change', e => {
  const t = e.target; if (!t.closest || !t.closest('#bl')) return;
  if (t.id === 'bl-fsort') { S.blUi.fsort = t.value; blFoodsRefresh(); return; }
  if (t.id === 'bl-day') { if (/^\d{4}-\d{2}-\d{2}$/.test(t.value)) { S.blUi.date = t.value; S.blUi.pend = null; render(); } return; }
  if (t.id === 'bl-ratio') { const txt = String(t.value).trim(), n = blNumV(txt);
    if (!txt) { if (S.bl.ratio != null) { if (blGen() != null) blRh('geral', null); S.bl.ratio = null; S.bl.ratioSrc = null; blSave(); } } /* campo vazio remove a razão geral */
    else if (blValid(n)) { if (n !== blGen()) blRh('geral', n); S.bl.ratio = n; S.bl.ratioSrc = 'user'; blSave(); } else toast('Informe um valor entre 1 e 200 g por Ui.'); render(); return; }
  if (t.dataset.blrp) { const id = t.dataset.blrp, txt = String(t.value).trim(), n = blNumV(txt), cur = S.bl.ratios && S.bl.ratios[id] || null; S.bl.ratios = S.bl.ratios || {};
    if (!txt) { if (cur) { delete S.bl.ratios[id]; blRh(id, null); blSave(); } } else if (blValid(n)) { if (n !== cur) { S.bl.ratios[id] = n; blRh(id, n); blSave(); } } else toast('Informe um valor entre 1 e 200 g por Ui.'); render(); return; }
  if (t.dataset.blon) { S.bl.bolusOn[t.dataset.blon] = t.checked; blSave(); return; }
  if (t.dataset.blunit) { const it = blL(blM(true), t.dataset.meal)[+t.dataset.idx], fd = it && blFood(it.f); if (fd && fd.gpu > 0) { delete it.r; const toG = t.value === 'g', fromG = it.u === 'g'; if (toG && !fromG) it.q = Math.round(it.q * fd.gpu * 100) / 100; else if (!toG && fromG) it.q = Math.round(it.q / fd.gpu * 100) / 100; it.u = toG ? 'g' : 'un'; blSave(); render(); } return; }
  if (t.dataset.food === undefined || !t.dataset.field) return;
  const f = blFood(t.dataset.food); if (!f) return; const k = t.dataset.field;
  if (k === 'name') f.name = t.value.trim() || f.name; else if (k === 'unit') f.unit = t.value.trim() || 'un'; else if (k === 'basis') f.basis = t.value; else if (k === 'est') f.est = t.checked;
  else { const n = parseFloat(String(t.value).replace(',', '.')); f[k] = isNaN(n) || n < 0 ? 0 : n; }
  blSave(); if (k === 'basis' || k === 'name') { render(); return; } const nb = $('#bl-fn-' + f.id); if (nb) nb.innerHTML = blFoodNutri(f); const sb = document.querySelector('#bl-flist [data-fid="' + f.id + '"] .bl-fv'); if (sb) sb.innerHTML = blFoodSub(f);
});
document.addEventListener('keydown', e => { const k = e.target && e.target.dataset && e.target.dataset.blai; if (e.key === 'Enter' && !e.shiftKey && k) { e.preventDefault(); blAi(k === 'lib' ? null : k); } });
document.addEventListener('submit', e => {
  if (e.target.id !== 'bl-new') return; e.preventDefault();
  const g = i => { const n = parseFloat(String($('#bl-nf-' + i).value).replace(',', '.')); return isNaN(n) || n < 0 ? 0 : n; };
  const name = $('#bl-nf-name').value.trim(); if (!name) return; const basis = $('#bl-nf-basis').value;
  S.bl.foods.push({ id: 'f' + Date.now().toString(36), name, basis, unit: basis === 'g' ? 'g' : ($('#bl-nf-unit').value.trim() || 'un'), gpu: basis === 'g' ? 0 : g('gpu'), kcal: g('kcal'), carb: g('carb'), prot: g('prot'), fat: g('fat'), fiber: g('fiber'), est: false, at: Date.now(), usr: true });
  blSave(); render();
});
