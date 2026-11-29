/* ================= GLUXO Bolus · assistente de montagem de refeição (Etapa 2) =================
   Substitui a antiga tela de abas. É só a camada de apresentação e de navegação: a conta continua sendo a de src/bolus.js
   (blCalc, blSum, blDoseOf, blDoseCalc, blRatioOf, blLimits, blAppRead). Nada aqui calcula dose por conta própria,
   arredonda, sugere insulina ou preenche a insulina aplicada com o resultado.
   Os alimentos da refeição em montagem ficam onde sempre ficaram: S.bl.days[data][refeição]. Assim a refeição não se perde ao navegar,
   e o Dia/Histórico, as refeições salvas e a IA continuam lendo a mesma lista. O que é novo (e só de interface) é o ponteiro do fluxo:
   S.blUi.flow = { step, meal, date, idx, ret, home } e os atalhos "recentes", guardados à parte (meta "bolusflow"), fora do backup.
   Passos: meal → foods → qty → review → result; o registro da aplicação (opcional) abre sobre o resultado. */
const BLF_ORDER = ['meal', 'foods', 'qty', 'review', 'result'];
const BLF_LBL = { meal: 'Refeição', foods: 'Alimentos', qty: 'Quantidades', review: 'Revisão', result: 'Resultado' };
const BLF_AREAS = { razao: 'Ajustes do Bolus', alimentos: 'Alimentos', dia: 'Histórico do Bolus' };
const BLF_MAXQ = 10000;
const BLF_PG = { meal: 1, foods: 2, qty: 2, review: 3, result: 4 }; /* o passo de quantidade é só ajuste: conta como Alimentos */
const BLF_ISO = /^\d{4}-\d{2}-\d{2}$/;
const BLF_I = {
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  chev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  ck: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  pen: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l4-1 11-11-3-3L5 16z"/></svg>',
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
  drop: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c3 4.2 6 7.2 6 11a6 6 0 01-12 0c0-3.8 3-6.8 6-11z"/></svg>'
};
const blfF = () => S.blUi.flow;
const blfDay = d => d === blToday() ? 'Hoje' : d === blAdd(blToday(), -1) ? 'Ontem' : fmtDate(d);
const blfFmtQ = q => q > 0 ? String(Math.round(q * 100) / 100).replace('.', ',') : '';
/* a data do fluxo manda: as funções de bolus.js (blM, blDate) leem S.blUi.date */
function blfSync() { const f = blfF(); if (f && f.date) S.blUi.date = f.date === blToday() ? null : f.date; }
const blfItems = () => { const f = blfF(); return f && f.meal ? (blM()[f.meal] || []) : []; };
const blfItemsW = () => { const f = blfF(); return blL(blM(true), f.meal); };
function blfPersist() { try { Store.put('meta', { id: 'bolusflow', value: { flow: S.blUi.flow, recent: S.blUi.recent || [] } }); } catch (e) { } }
function blfLoad(v) {
  const U = S.blUi; if (!v || typeof v !== 'object') return; const f = v.flow;
  if (f && typeof f === 'object' && BLF_ORDER.includes(f.step) && BLF_ISO.test(f.date) && (f.step === 'meal' || BL_MEALS.some(m => m.id === f.meal))) U.flow = { step: f.step, meal: f.meal || null, date: f.date, idx: Math.max(0, f.idx | 0), ret: f.ret === 'review' ? 'review' : null, home: !!f.home };
  U.recent = (Array.isArray(v.recent) ? v.recent : []).filter(r => r && BL_MEALS.some(m => m.id === r.meal) && BLF_ISO.test(r.date) && Array.isArray(r.items)).slice(0, 6)
    .map(r => ({ meal: r.meal, date: r.date, ts: +r.ts || 0, items: r.items.filter(i => i && typeof i.f === 'string' && typeof i.q === 'number' && i.q > 0).map(i => ({ f: i.f, q: i.q, ...(i.u === 'g' ? { u: 'g' } : {}) })) })).filter(r => r.items.length);
}
/* atalho "Repetir": última refeição montada de cada período (só alimentos e quantidades; nada de cálculo é guardado aqui) */
function blfRemember() {
  const f = blfF(); if (!f || !f.meal) return; const items = blfItems().filter(it => blFood(it.f) && it.q > 0).map(it => ({ f: it.f, q: it.q, ...(it.u === 'g' ? { u: 'g' } : {}) })); if (!items.length) return;
  S.blUi.recent = [{ meal: f.meal, date: f.date, ts: Date.now(), items }].concat((S.blUi.recent || []).filter(r => r.meal !== f.meal)).slice(0, 6);
}
function blfStart(meal, date) { /* refeição nova: a lista do dia para este período começa vazia */
  const U = S.blUi; blfPick = { q: '', cat: '', id: null, g: false }; U.date = date === blToday() ? null : date; blM(true)[meal] = []; if (U.comp) delete U.comp[meal]; U.area = null; U.pend = null;
  U.flow = { step: 'foods', meal, date, idx: 0, ret: null, home: false }; blSave(); blfPersist();
}
function blfOpenMeal(meal, date) { /* "Abrir no Bolus" de outras telas: abre a refeição do dia na revisão (ou nos alimentos, se estiver vazia) */
  const U = S.blUi; date = BLF_ISO.test(date) ? date : blToday(); U.date = date === blToday() ? null : date; U.area = null; U.pend = null;
  const n = (blM()[meal] || []).length; U.flow = { step: n ? 'review' : 'foods', meal, date, idx: 0, ret: null, home: false }; blfPersist(); go('bolus');
}
function blfAfterLoad(meal) { /* refeição salva carregada: segue direto para a revisão */
  const U = S.blUi; U.area = null; U.pend = null; U.flow = { step: 'review', meal, date: blDate(), idx: 0, ret: null, home: false }; blfPersist();
  if (S.route !== 'bolus') go('bolus'); else render();
}
function blfGuard() {
  const U = S.blUi, f = U.flow; if (!f) return null;
  if (f.step !== 'meal' && !blMeal(f.meal)) { U.flow = null; return null; }
  if (f.step !== 'meal') { blfSync(); const n = blfItems().length; if (!n && f.step !== 'foods') f.step = 'foods'; else if (f.step === 'qty') f.idx = Math.max(0, Math.min(f.idx, n - 1)); }
  return f;
}
/* ---- problemas que impedem o cálculo, vindos de blCalc (mesmas causas de BL_WHY), com texto curto ---- */
function blfIssues(items) {
  const out = [];
  items.forEach((it, i) => {
    const f = blFood(it.f); if (!f) { out.push({ i, k: 'gone', msg: 'Um alimento não existe mais no cadastro.' }); return; }
    const c = blCalc(it); if (!c || !c.inv) return;
    out.push(c.why === 'qtd' || c.why === 'vazia' ? { i, k: 'qty', msg: `Falta a quantidade de ${f.name}.` }
      : c.why === 'unid' ? { i, k: 'food', id: f.id, msg: `Informe quanto pesa 1 ${blUnit(f)} de ${f.name}, ou use unidades.` }
        : { i, k: 'food', id: f.id, msg: `Faltam carboidratos ou fibras no cadastro de ${f.name}.` });
  });
  return out;
}
function blfCalcState() {
  const f = blfF(), items = blfItems(); if (!items.length) return { k: 'empty' };
  const t = blSum(f.meal);
  if (!blOn(f.meal)) return { k: 'off', t };
  const cd = blDoseOf(t, f.meal);
  if (cd.why === 'razao') return { k: 'ratio', t, cd };
  if (cd.why === 'vazia') return { k: 'empty' };
  if (cd.why) return { k: 'bad', t, cd };
  return { k: 'ok', t, cd };
}
/* ---- peças visuais ---- */
function blfHead(step) {
  const f = blfF(), n = BLF_PG[step] || 1;
  return `<header class="blf-hd"><button type="button" class="blf-ic" data-bf="back" aria-label="Voltar">${BLF_I.back}</button><div class="blf-pg" role="progressbar" aria-valuemin="1" aria-valuemax="4" aria-valuenow="${n}" aria-valuetext="Passo ${n} de 4: ${step === 'qty' ? BLF_LBL.foods : BLF_LBL[step]}"><i style="width:${n * 25}%"></i></div><button type="button" class="blf-ic" data-bf="exit" aria-label="Fechar e continuar depois">${BLF_I.x}</button></header>
    <p class="blf-st"><span>Passo ${n} de 4</span>${f && f.meal ? `<b>${esc(blMeal(f.meal).short)} · ${blfDay(f.date)}</b>` : ''}</p>`;
}
const blfCta = (label, o) => { o = o || {}; return `<div class="blf-cta">${o.link || ''}<button type="button" class="btn pri full blf-go" id="blf-go" data-bf="${o.act || 'next'}"${o.dis ? ' disabled' : ''}>${label}</button></div>`; };
const blfLk = (act, txt, extra) => `<button type="button" class="blf-lk" data-bf="${act}"${extra || ''}>${txt}</button>`;
/* ---- Entrada ---- */
function blfHome() {
  const U = S.blUi, f = blfGuard(), act = f && f.meal && f.step !== 'meal' ? f : null, first = !blHasData() && !blRule();
  const n = act ? blfItems().length : 0, rec = (U.recent || []).filter(r => r.items.every(i => blFood(i.f))).slice(0, 3);
  const ls = U.lastSaved && U.lastSaved.until > Date.now() && blMeals().some(m => m.id === U.lastSaved.id) ? U.lastSaved : null;
  const title = first ? 'Monte sua refeição' : act ? 'Refeição em andamento' : 'Vamos montar a refeição?';
  const sub = first ? 'Escolha o que vai comer e veja o bolus calculado com a sua razão.' : act ? `${esc(blMeal(act.meal).name)} · ${n} ${n === 1 ? 'alimento' : 'alimentos'} · ${BLF_LBL[act.step]}` : 'Escolha a refeição, os alimentos e as quantidades. O resultado vem no final.';
  const pend = !blRule() ? (blLegacy() ? 'Confirme a sua razão para calcular o bolus.' : (first ? '' : 'Falta a sua razão para calcular o bolus.')) : '';
  return `<div class="blf-scr blf-home">
    <div class="blf-hero"><span class="blf-mark">${BLF_I.drop}</span><h2 class="blf-h">${title}</h2><p class="blf-p">${sub}</p></div>
    <div class="blf-acts"><button type="button" class="btn pri full blf-big" data-bf="${act ? 'resume' : 'new'}">${act ? 'Continuar refeição' : first ? 'Montar minha primeira refeição' : 'Nova refeição'}</button>
      ${act ? `<div class="blf-two">${blfLk('new', 'Começar outra')}${blfLk('discard', 'Descartar')}</div>` : ''}
      ${first ? '<p class="blf-hint">Antes do primeiro cálculo você informa a sua razão insulina/carboidrato, definida com a sua equipe de saúde.</p>' : ''}</div>
    ${pend ? `<div class="blf-pend"><span>${pend}</span>${blfLk('area', 'Configurar', ' data-area="razao"')}</div>` : ''}
    ${!act && rec.length ? `<div class="blf-rec"><span class="blf-cap">Repetir</span><div class="blf-chips">${rec.map((r, i) => `<button type="button" class="blf-chip" data-bf="rep" data-i="${(U.recent || []).indexOf(r)}">${esc(blMeal(r.meal).short)} · ${blfDay(r.date)}</button>`).join('')}</div></div>` : ''}
    ${ls ? `<div class="blf-ok" role="status"><span>${BLF_I.ck}Refeição registrada · ${esc(blMeal(ls.meal).short)}</span>${blfLk('undo', 'Desfazer')}</div>` : ''}
    <nav class="blf-foot" aria-label="Outras áreas do Bolus">${[['dia', 'Histórico'], ['alimentos', 'Alimentos'], ['razao', 'Ajustes']].map(a => `<button type="button" data-bf="area" data-area="${a[0]}">${a[1]}${BLF_I.chev}</button>`).join('')}</nav></div>`;
}
/* ---- Passo 1: refeição ---- */
function blfStepMeal() {
  const f = blfF(), h = new Date().getHours(), sug = h < 10 ? 'cafe' : h < 15 ? 'almoco' : h < 18 ? 'lanche' : h < 22 ? 'jantar' : 'ceia';
  return `<div class="blf-scr blf-focus">${blfHead('meal')}<h2 class="blf-t">Qual refeição?</h2>
    <div class="blf-list">${BL_MEALS.map(m => `<button type="button" class="blf-mr${m.id === sug ? ' sug' : ''}" data-bf="pick" data-meal="${m.id}"><span class="blf-mi"><svg class="mi" viewBox="0 0 24 24" aria-hidden="true">${(typeof MIC !== 'undefined' && MIC[m.ic]) || ''}</svg></span><span class="blf-mt"><b>${esc(m.name)}</b>${!blOn(m.id) ? '<small>sem cálculo de bolus</small>' : m.id === sug ? '<small>agora</small>' : ''}</span>${BLF_I.chev}</button>`).join('')}</div>
    <p class="blf-day">${blfLk('dsheet', `${blfDay(f.date)} · alterar o dia`)}</p></div>`;
}
/* ---- Passo 2: alimentos (buscar, escolher, informar a quantidade e adicionar) ----
   A busca é o caminho principal. Recentes, favoritos e categorias só aceleram o uso recorrente. Ao tocar num alimento abre-se uma folha
   curta com nome, medida, quantidade e "Adicionar"; os dados nutricionais ficam numa área recolhida. Nada aqui altera cadastro nem cálculo. */
const BLF_CATS = { cereal: 'Cereais', pao: 'Pães', amil: 'Raízes', leg: 'Leguminosas', verd: 'Legumes', fruta: 'Frutas', prot: 'Proteínas', lat: 'Laticínios', beb: 'Bebidas', gord: 'Gorduras', ole: 'Castanhas', dce: 'Doces', sopa: 'Sopas', outros: 'Outros' };
let blfPick = { q: '', cat: '', id: null, g: false };
const blfAlpha = (a, b) => a.name.localeCompare(b.name, 'pt-BR');
const blfQtyShort = (f, it) => `${blfFmtQ(it.q)} ${f.basis === 'g' || it.u === 'g' ? 'g' : blUnit(f)}`;
function blfRow(x, it) {
  return `<button type="button" class="blf-fr${it ? ' on' : ''}" data-bf="fopen" data-food="${esc(x.id)}" aria-label="${it ? 'Editar' : 'Adicionar'} ${esc(x.name)}"><span class="blf-rn"><b>${esc(x.name)}${x.fav ? '<i class="blf-fs" aria-hidden="true">★</i>' : ''}</b><small>${esc(blPortion(x, blRefOf(x)))}${x.est ? ' · <em class="blf-est">estimado</em>' : ''}</small></span>${it ? `<span class="blf-in">${BLF_I.ck}${esc(blfQtyShort(x, it))}</span>` : `<span class="blf-add" aria-hidden="true">${BLF_I.plus}</span>`}</button>`;
}
/* tudo abaixo da caixa de busca; refeito a cada letra digitada ou toque, sem recriar o campo (o foco não se perde) */
function blfZone() {
  const f = blfF(), P = blfPick, s = blNm(P.q), all = S.bl.foods, inM = {}; blfItems().forEach(i => { inM[i.f] = i; });
  if (!all.length) return '<div class="blf-empty"><b>Você ainda não tem alimentos.</b><p>Crie o primeiro para montar a refeição.</p><button type="button" class="btn" data-bf="newfood" data-name="">Criar alimento</button></div>';
  const rows = l => l.map(x => blfRow(x, inM[x.id])).join('');
  if (s) {
    const lbl = {}; BL_GRP.forEach(g => { lbl[g[0]] = blNm(g[1]) + ' ' + blNm(BLF_CATS[g[0]] || ''); });
    const hit = all.filter(x => blNm(x.name).includes(s) || (lbl[blGrpOf(x)] || '').includes(s)).sort((a, b) => (blNm(b.name).startsWith(s) - blNm(a.name).startsWith(s)) || (blNm(b.name).includes(s) - blNm(a.name).includes(s)) || ((b.fav ? 1 : 0) - (a.fav ? 1 : 0)) || blfAlpha(a, b));
    if (!hit.length) return `<div class="blf-empty"><b>Nenhum alimento com “${esc(P.q.trim())}”.</b><p>Você pode criá-lo agora.</p><button type="button" class="btn" data-bf="newfood" data-name="${esc(P.q.trim())}">Criar “${esc(P.q.trim().slice(0, 30))}”</button></div>`;
    return `<p class="blf-cap">${hit.length} ${hit.length === 1 ? 'resultado' : 'resultados'}</p><div class="blf-fl2">${rows(hit.slice(0, 40))}</div>` + (hit.length > 40 ? '<p class="blf-more">Mostrando os 40 primeiros. Refine a busca.</p>' : '');
  }
  const st = blFoodStats(), pill = x => `<button type="button" class="blf-pill${inM[x.id] ? ' on' : ''}" data-bf="fopen" data-food="${esc(x.id)}">${x.fav ? '<i aria-hidden="true">★</i>' : ''}${esc(x.name)}</button>`;
  const rec = all.filter(x => st.last[x.id] > 0).sort((a, b) => st.last[b.id] - st.last[a.id]).slice(0, 8), fav = all.filter(x => x.fav).sort(blfAlpha).slice(0, 12);
  const cats = BL_GRP.filter(g => all.some(x => blGrpOf(x) === g[0])), cur = cats.some(g => g[0] === P.cat) ? P.cat : '';
  let list, head;
  if (cur) { list = all.filter(x => blGrpOf(x) === cur).sort((a, b) => ((b.fav ? 1 : 0) - (a.fav ? 1 : 0)) || blfAlpha(a, b)); head = `${esc(BL_GRP.find(g => g[0] === cur)[1])} · ${list.length}`; }
  else { list = blFreqList(f.meal).slice(0, 8); if (!list.length) list = all.slice().sort(blfAlpha).slice(0, 8); head = `Sugeridos para ${esc(blMeal(f.meal).short.toLowerCase())}`; }
  return (rec.length ? `<p class="blf-cap">Recentes</p><div class="blf-sc">${rec.map(pill).join('')}</div>` : '') + (fav.length ? `<p class="blf-cap">Favoritos</p><div class="blf-sc">${fav.map(pill).join('')}</div>` : '')
    + `<p class="blf-cap">Categorias</p><div class="blf-sc blf-cats" role="group" aria-label="Categorias">${[['', 'Sugeridos']].concat(cats.map(g => [g[0], BLF_CATS[g[0]] || g[1]])).map(c => `<button type="button" class="blf-cat${c[0] === cur ? ' on' : ''}" data-bf="fcat" data-cat="${c[0]}" aria-pressed="${c[0] === cur}">${esc(c[1])}</button>`).join('')}</div>`
    + `<p class="blf-cap blf-cap2">${head}</p><div class="blf-fl2">${rows(list)}</div>`;
}
const blfFoodsCtaTxt = n => n ? `Revisar · ${n} ${n === 1 ? 'alimento' : 'alimentos'}` : 'Escolha um alimento';
function blfZoneRefresh() {
  const z = $('#blf-zone'); if (!z) return; const sc = z.querySelector('.blf-cats'), x = sc ? sc.scrollLeft : 0, y = window.scrollY;
  z.innerHTML = blfZone(); const n2 = z.querySelector('.blf-cats'); if (n2) n2.scrollLeft = x; window.scrollTo(0, y);
  const n = blfItems().length, go = $('#blf-go'); if (go) { go.disabled = !n; go.textContent = blfFoodsCtaTxt(n); }
}
function blfStepFoods() {
  const f = blfF(), n = blfItems().length, saved = typeof mcSaved === 'function' ? mcSaved().filter(mcIsComp).length : 0, tpl = (blTpl(f.date)[f.meal] || []).filter(it => blFood(it.f)).length;
  const ai = typeof aiState === 'function' && aiState() === 'ok';
  return `<div class="blf-scr blf-focus">${blfHead('foods')}<h2 class="blf-t">O que você vai comer?</h2>
    <label class="blf-sb"><span class="blf-si" aria-hidden="true">${BLF_I.search}</span><input class="blf-search" id="blf-s" type="search" placeholder="Buscar alimento" aria-label="Buscar alimento" autocomplete="off" enterkeyhint="search" value="${esc(blfPick.q)}" data-bf-search="1"></label>
    <div id="blf-zone">${blfZone()}</div>
    <div class="blf-quick">${!n && tpl ? blfLk('tpl', `Usar o modelo habitual (${tpl})`) : ''}${saved ? `<button type="button" class="blf-lk" data-mc="pick" data-meal="${f.meal}">Usar refeição salva</button>` : ''}${blfLk('newfood', 'Criar alimento', ' data-name=""')}</div>
    ${ai ? `<details class="blf-ai"${S.blUi.busy || (S.blUi.msg && S.blUi.msg[f.meal]) ? ' open' : ''}><summary>Descrever a refeição com IA</summary>${blAiBlock(f.meal)}</details>` : ''}
    ${blfCta(blfFoodsCtaTxt(n), { dis: !n })}</div>`;
}
/* ---- folha de quantidade: nome, medida, quantidade, adicionar; nutrientes só se o usuário abrir ---- */
function blfPutQty(meal, fid, q, g) { /* grava a quantidade escolhida (substitui se o alimento já está na refeição) */
  const fd = blFood(fid); if (!fd) return null; fd.lu = Date.now();
  const list = blL(blM(true), meal), ex = list.find(x => x.f === fid), gm = fd.basis === 'g'; let it = ex;
  if (!it) { it = { f: fid }; list.push(it); }
  it.q = q; delete it.r; if (!gm && g) it.u = 'g'; else delete it.u;
  blSave(); return it;
}
function blfSheetChips(fd, g) {
  const cp = blfChipsFor({ u: g ? 'g' : undefined }, fd), gOn = fd.basis === 'g' || g, cur = blNumV(($('#blf-sq') || {}).value || '');
  return cp.chips.map(v => `<button type="button" class="blf-chip${cur === v ? ' on' : ''}" data-bf="sqchip" data-v="${v}">${cp.ref && v === cp.ref ? 'Padrão · ' : ''}${blfFmtQ(v)}${gOn ? ' g' : ''}</button>`).join('');
}
function blfFoodSheet(id) {
  const fd = blFood(id), f = blfF(); if (!fd || !f) return;
  const ex = blfItems().find(i => i.f === id), g = !!(ex && ex.u === 'g' && fd.basis !== 'g'); blfPick.id = id; blfPick.g = g;
  const gOn = fd.basis === 'g' || g, q0 = ex && ex.q > 0 ? ex.q : blRefOf(fd), unit = gOn ? 'g' : blUnit(fd);
  const seg = fd.basis !== 'g' && fd.gpu > 0 ? `<div class="blf-seg" role="group" aria-label="Unidade de medida"><button type="button" data-bf="sunit" data-u="un" aria-pressed="${!gOn}">${esc(fd.unit || 'un')}</button><button type="button" data-bf="sunit" data-u="g" aria-pressed="${gOn}">gramas</button></div>` : '';
  openSheet(`<div class="blf-sh"><div class="blf-sh-hd"><div class="blf-sh-t"><h2>${esc(fd.name)}</h2>${fd.est ? '<span class="blf-estb">estimado</span>' : ''}</div><button type="button" class="blf-star${fd.fav ? ' on' : ''}" data-bf="sfav" aria-pressed="${!!fd.fav}" aria-label="${fd.fav ? 'Remover dos favoritos' : 'Marcar como favorito'}">${fd.fav ? '★' : '☆'}</button></div>
    ${fd.est ? '<p class="blf-estn">Valores estimados, de tabelas médias. Não são medidos: se tiver o rótulo, ajuste o alimento em Alimentos.</p>' : ''}
    <div class="blf-qin"><input id="blf-sq" class="blf-qn num" type="text" inputmode="decimal" autocomplete="off" value="${blfFmtQ(q0)}" placeholder="0" data-bf-sq="1" aria-label="Quantidade de ${esc(fd.name)}" autofocus><span class="blf-qu" id="blf-su">${esc(unit)}</span></div>
    ${seg}<p class="blf-qline" id="blf-sline" aria-live="polite"></p>
    <div class="blf-chips blf-sch" id="blf-schips"></div>
    <p class="blf-qmsg" id="blf-smsg" role="alert"></p>
    <details class="blf-det"><summary><span>Informações nutricionais</span><b class="num" id="blf-ssum"></b></summary><div id="blf-snut"></div></details>
    <div class="blf-sact"><button type="button" class="btn pri full blf-go" id="blf-sadd" data-bf="sadd">${ex ? 'Atualizar quantidade' : 'Adicionar à refeição'}</button>${ex ? '<button type="button" class="blf-lk" data-bf="srm">Remover da refeição</button>' : ''}</div></div>`);
  blfSheetRead();
}
function blfSheetRead() { /* lê o campo, valida e atualiza chips, linha de equivalência e nutrientes (sem recriar o campo) */
  const fd = blFood(blfPick.id), inp = $('#blf-sq'); if (!fd || !inp) return { ok: false };
  const raw = String(inp.value).trim(), v = raw === '' ? null : blNumV(raw), g = fd.basis !== 'g' && blfPick.g; let err = '';
  if (raw !== '' && !(isFinite(v) && v >= 0)) err = 'Digite só números, por exemplo 100 ou 1,5.'; else if (v > BLF_MAXQ) err = 'Quantidade muito alta. Confira o valor.'; else if (raw !== '' && v === 0) err = 'A quantidade precisa ser maior que zero.';
  const ok = !err && v > 0, it = { f: fd.id, q: ok ? v : null, ...(g ? { u: 'g' } : {}) }, c = ok ? blCalc(it) : null, good = !!c && !c.inv;
  const set = (id, t) => { const e = $(id); if (e) e.textContent = t; };
  set('#blf-smsg', err); set('#blf-sline', ok ? blfQtyLine(it, fd) : '');
  const add = $('#blf-sadd'); if (add) add.disabled = !ok;
  const ch = $('#blf-schips'); if (ch) ch.innerHTML = blfSheetChips(fd, g);
  set('#blf-ssum', good ? `${blN(c.net)} g carb. líq.` : '');
  const nu = $('#blf-snut'); if (nu) nu.innerHTML = good ? blNutri(c, blPortion(fd, v, g ? 'g' : undefined)) : '<p class="hint">Informe a quantidade para ver os valores.</p>';
  return { ok, v, g };
}
/* ---- Passo 3: quantidades (um alimento por vez) ---- */
function blfChipsFor(it, fd) { /* atalhos de quantidade: porção padrão do alimento (se houver) + valores comuns na unidade em uso */
  const g = fd.basis === 'g' || it.u === 'g', base = g ? [50, 100, 150, 200] : [0.5, 1, 2, 3];
  let ref = fd.ref > 0 ? fd.ref : 0; if (ref && it.u === 'g' && fd.basis !== 'g') ref = fd.gpu > 0 ? Math.round(ref * fd.gpu * 100) / 100 : 0;
  return { ref, chips: (ref && !base.includes(ref) ? [ref] : []).concat(base).slice(0, 5) };
}
function blfQtyLine(it, fd) {
  const c = blCalc(it); if (!c || c.inv || !(it.q > 0)) return '';
  return fd.basis !== 'g' && it.u !== 'g' && fd.gpu > 0 ? `≈ ${blfFmtQ(it.q * fd.gpu)} g` : '';
}
function blfStepQty() {
  const f = blfF(), items = blfItems(), i = f.idx, it = items[i], fd = blFood(it.f), n = items.length;
  if (!fd) return `<div class="blf-scr blf-focus">${blfHead('qty')}<h2 class="blf-t">Alimento removido</h2><p class="blf-p">Este alimento não existe mais no cadastro.</p>${blfCta('Remover da refeição', { act: 'qrm' })}</div>`;
  const gOn = fd.basis === 'g' || it.u === 'g', unit = gOn ? 'g' : (fd.unit || 'un'), cp = blfChipsFor(it, fd), chips = cp.chips, cur = it.q > 0 ? it.q : 0;
  const tog = fd.basis !== 'g' && fd.gpu > 0 ? `<div class="blf-seg" role="group" aria-label="Unidade de medida"><button type="button" data-bf="unit" data-u="un" aria-pressed="${!gOn}">${esc(fd.unit || 'un')}</button><button type="button" data-bf="unit" data-u="g" aria-pressed="${gOn}">gramas</button></div>` : '';
  return `<div class="blf-scr blf-focus">${blfHead('qty')}<p class="blf-eyebrow">Alimento ${i + 1} de ${n}</p><h2 class="blf-t">${esc(fd.name)}</h2>
    <div class="blf-qin"><input id="blf-q" class="blf-qn num" type="text" inputmode="decimal" autocomplete="off" value="${blfFmtQ(cur)}" placeholder="0" data-bf-q="1" aria-label="Quantidade de ${esc(fd.name)}" autofocus><span class="blf-qu">${esc(unit)}</span></div>
    ${tog}<p class="blf-qline" id="blf-qline" aria-live="polite">${esc(blfQtyLine(it, fd))}</p>
    <div class="blf-chips" id="blf-qchips">${chips.map(v => `<button type="button" class="blf-chip${cur === v ? ' on' : ''}" data-bf="qchip" data-v="${v}">${cp.ref && v === cp.ref ? 'Padrão · ' : ''}${blfFmtQ(v)}${gOn ? ' g' : ''}</button>`).join('')}</div>
    <p class="blf-qmsg" id="blf-qmsg" role="alert">${it.r ? 'Porção padrão. Confirme a quantidade que você realmente vai comer.' : ''}</p>
    <div class="blf-dots" aria-hidden="true">${items.map((_, k) => `<i${k === i ? ' class="on"' : ''}></i>`).join('')}</div>
    ${blfCta(f.ret === 'review' || i === n - 1 ? 'Revisar' : 'Próximo', { dis: !(cur > 0) })}</div>`;
}
/* lê o campo da quantidade e grava no item (sem recriar a tela, para não perder o foco) */
function blfQtyRead() {
  const f = blfF(), it = blfItems()[f.idx], inp = $('#blf-q'); if (!it || !inp) return;
  const raw = String(inp.value).trim(), v = raw === '' ? null : blNumV(raw), fd = blFood(it.f), msg = $('#blf-qmsg'), go = $('#blf-go');
  let err = '';
  if (raw !== '' && !(isFinite(v) && v >= 0)) err = 'Digite só números, por exemplo 100 ou 1,5.';
  else if (v > BLF_MAXQ) err = 'Quantidade muito alta. Confira o valor.';
  const ok = !err && v > 0; const itw = blfItemsW()[f.idx];
  itw.q = ok ? v : null; delete itw.r; blSave();
  if (msg) msg.textContent = err || (raw !== '' && v === 0 ? 'A quantidade precisa ser maior que zero.' : '');
  if (go) go.disabled = !ok;
  const ln = $('#blf-qline'); if (ln && fd) ln.textContent = ok ? blfQtyLine(itw, fd) : '';
  document.querySelectorAll('#blf-qchips .blf-chip').forEach(c => c.classList.toggle('on', ok && +c.dataset.v === v));
}
/* ---- Passo 4: revisão ---- */
function blfStepReview() {
  const f = blfF(), items = blfItems(), is = blfIssues(items), first = is[0];
  const rows = items.map((it, i) => { const fd = blFood(it.f), bad = is.some(x => x.i === i); return `<div class="blf-it${bad ? ' bad' : ''}"><button type="button" class="blf-itm" data-bf="edit" data-i="${i}" aria-label="Editar ${esc(fd ? fd.name : 'alimento')}"><span class="blf-rn"><b>${esc(fd ? fd.name : 'Alimento removido')}</b><small>${fd ? (it.q > 0 ? esc(blPortion(fd, it.q, it.u)) : 'sem quantidade') : 'não existe mais'}</small></span><i class="blf-pen">${BLF_I.pen}</i></button><button type="button" class="blf-rm" data-bf="rm" data-i="${i}" aria-label="Remover ${esc(fd ? fd.name : 'alimento')}">${BLF_I.x}</button></div>`; }).join('');
  const warn = first ? `<div class="blf-warn" role="alert"><span>${esc(first.msg)}${is.length > 1 ? ` <em>+${is.length - 1}</em>` : ''}</span><button type="button" class="blf-lk" data-bf="fix" data-i="${first.i}">${first.k === 'food' ? 'Completar' : first.k === 'gone' ? 'Remover' : 'Informar'}</button></div>` : '';
  return `<div class="blf-scr blf-focus">${blfHead('review')}<h2 class="blf-t">Está tudo certo?</h2>
    <div class="blf-rv">${rows}</div>
    <div class="blf-quick">${blfLk('addmore', '+ Adicionar alimento')}${blfLk('saveml', 'Salvar como refeição salva')}</div>${warn}
    ${blfCta('Calcular bolus', { dis: !!is.length })}</div>`;
}
/* ---- Passo 5: resultado e estados especiais ---- */
function blfStepResult() {
  const f = blfF(), st = blfCalcState(), mn = blMeal(f.meal), items = blfItems(), lim = blLimits(f.meal, items);
  const det = blfLk('det', 'Ver como foi calculado'), end = blfLk('finish', 'Concluir sem registrar');
  const reg = blfCta('Registrar refeição', { act: 'reg', link: `<div class="blf-two">${det}${end}</div>` });
  if (st.k === 'ok') {
    const cd = st.cd, src = blRatioSrc(f.meal), ctx = src === 'periodo' ? `Calculado com a sua razão do ${esc(mn.short.toLowerCase())}` : 'Calculado com a sua razão geral';
    const note = lim.length ? `<p class="blf-flag">${lim.length === 1 ? '1 aviso' : lim.length + ' avisos'} sobre os dados desta refeição. Veja em “Como foi calculado”.</p>` : '';
    return `<div class="blf-scr blf-focus blf-res">${blfHead('result')}<p class="blf-eyebrow">Bolus calculado · ${esc(mn.short)}</p>
      <div class="blf-big" id="blf-big"><span class="num">${blXtxt(cd.exact)}</span><small>Ui</small></div><p class="blf-ctx">${ctx}</p>
      ${cd.rule && cd.adjusted != null ? `<p class="blf-adj">Pela sua regra de arredondamento: <b class="num">${fn(cd.adjusted, 3)} Ui</b></p>` : ''}
      ${note}<p class="blf-note">Valor calculado pelo app. Confira antes de aplicar e siga o plano do seu médico.</p>${reg}</div>`;
  }
  if (st.k === 'off') return `<div class="blf-scr blf-focus blf-res">${blfHead('result')}<h2 class="blf-t">Sem cálculo de bolus</h2><p class="blf-p">${esc(mn.name)} está marcado sem bolus. Você ainda pode registrar a refeição.</p>
    <div class="blf-quick">${blfLk('bolon', 'Ativar cálculo nesta refeição')}</div>${reg}</div>`;
  if (st.k === 'ratio') {
    const lg = blLegacy();
    return `<div class="blf-scr blf-focus blf-res">${blfHead('result')}<h2 class="blf-t">${lg ? 'Confirme a sua razão' : 'Falta a sua razão'}</h2>
      <p class="blf-p">${lg ? `Uma versão anterior guardou 1 Ui : ${fn(S.bl.ratio, 1)} g. Confirme só se essa for a razão definida pela sua equipe de saúde.` : 'Para calcular, informe quantos gramas de carboidrato 1 Ui cobre. Esse número é definido pela sua equipe de saúde.'}</p>
      ${lg ? `<div class="blf-quick">${blfLk('rok', `Confirmar 1 Ui : ${fn(S.bl.ratio, 1)} g`)}</div>` : ''}
      <label class="blf-fl" for="blf-ratio">1 Ui cobre quantos gramas?</label><div class="blf-qin sm"><input id="blf-ratio" class="blf-qn num" type="text" inputmode="decimal" autocomplete="off" placeholder="Ex.: 15" aria-label="Razão: gramas de carboidrato por Ui"><span class="blf-qu">g</span></div>
      <p class="blf-qmsg" id="blf-rmsg" role="alert"></p><p class="blf-hint">Vale entre 1 e 200. Razões diferentes por período ficam em Ajustes.</p>${blfCta('Salvar e calcular', { act: 'rsave' })}</div>`;
  }
  const why = st.cd && st.cd.why ? BL_WHY[st.cd.why] : BL_WHY.invalida;
  return `<div class="blf-scr blf-focus blf-res">${blfHead('result')}<h2 class="blf-t">Cálculo indisponível</h2><p class="blf-p">Não foi possível calcular agora: ${esc(why)}.</p>${blfCta('Voltar à revisão', { act: 'toreview' })}</div>`;
}
/* ---- áreas secundárias: tudo o que é análise ou configuração, fora do caminho principal ---- */
function blfDayBar() {
  const d = blDate(), com = !!S.bl.days[d], isT = d === blToday(), dt = d.split('-').map(Number), wd = new Date(dt[0], dt[1] - 1, dt[2]).getDay();
  return `<div class="bl-date"><button class="btn" data-bl="prev" aria-label="Dia anterior">‹</button><input class="in" type="date" id="bl-day" value="${d}" aria-label="Escolher o dia"><button class="btn" data-bl="next" aria-label="Próximo dia">›</button></div>
    <div class="row" style="margin:10px 2px 0;gap:6px"><span class="tag">${WD[wd]} · ${fmtDate(d)}</span><span id="bl-dstat" class="tag ${com ? 'on' : ''}">${com ? 'Registrado' : 'Não registrado'}</span><span class="tag">${blWeekend(d) ? 'Fim de semana' : 'Dia de semana'}</span>${isT ? '' : '<button class="btn sm" data-bl="today">Ir para hoje</button>'}</div><div style="height:14px"></div>`;
}
const BLF_SAFE = 'Carboidrato líquido = carboidratos totais − fibras. A dose é calculada só com a sua razão insulina/carboidrato (em Ajustes, definida com a sua equipe de saúde). O app faz apenas esse cálculo matemático: o resultado é a divisão exata, sem arredondamento, e não confirma nenhuma aplicação (a insulina aplicada só é registrada se você informar). O app não usa a glicemia para sugerir correção de dose e não substitui a orientação da sua equipe de saúde: a quantidade a aplicar segue o plano individual e a precisão do seu dispositivo. Confira sempre o resultado antes de aplicar. Em emergência, ligue 192 (SAMU).';
function blfSub(area) {
  const body = area === 'razao' ? blRazaoView() : area === 'alimentos' ? blFoodsView() : blfDayBar() + blDayView();
  return `<div class="blf-sub"><header class="blf-hd2"><button type="button" class="blf-ic" data-bf="area" data-area="" aria-label="Voltar ao Bolus">${BLF_I.back}</button><h2>${BLF_AREAS[area]}</h2></header>
    <nav class="blf-sn" aria-label="Áreas">${[['dia', 'Histórico'], ['alimentos', 'Alimentos'], ['razao', 'Ajustes']].map(a => `<button type="button" data-bf="area" data-area="${a[0]}" aria-current="${a[0] === area}">${a[1]}</button>`).join('')}</nav>
    <div class="stack" style="gap:0;margin-top:14px">${body}</div><p class="hint" style="margin:18px 2px 0">${BLF_SAFE}</p></div>`;
}
/* ---- composição ---- */
function blfInner() {
  const U = S.blUi; if (U.area) return blfSub(U.area);
  const f = blfGuard(); if (!f || f.home) return blfHome();
  return { meal: blfStepMeal, foods: blfStepFoods, qty: blfStepQty, review: blfStepReview, result: blfStepResult }[f.step]();
}
function viewBolus() { return `<div id="bl" class="blf">${blfInner()}</div>`; }
function blfRender(dir, full) {
  const r = $('#bl'); if (!r || S.route !== 'bolus' || full || S.blUi.area) { render(); window.scrollTo(0, 0); return; }
  r.innerHTML = blfInner(); const s = r.firstElementChild; if (s && dir) s.classList.add(dir === 'b' ? 'blf-bk' : 'blf-fw');
  window.scrollTo(0, 0); const a = r.querySelector('#blf-q:not([type="search"])'); if (a) setTimeout(() => { try { a.focus({ preventScroll: true }); a.select && a.select(); } catch (e) { } }, 80);
}
function blfStep(step, dir, o) { const f = blfF(); if (!f) return; f.step = step; if (o && o.idx != null) f.idx = o.idx; if (o && 'ret' in o) f.ret = o.ret; blfPersist(); blfRender(dir || 'f'); }
/* ---- ações ---- */
function blfNewSheet(name) {
  openSheet(`<h2>Criar alimento</h2><p class="hint" style="margin:0 0 12px">Use os valores do rótulo. Fibras: digite 0 se não houver.</p>
    <form id="blf-nf" novalidate><div class="form-grid"><div class="field full"><label class="fl" for="blf-n-name">Nome</label><input class="in" id="blf-n-name" maxlength="60" value="${esc(name || '')}" autocomplete="off" ${name ? '' : 'autofocus'}></div>
    <div class="field full"><label class="fl" for="blf-n-basis">Os valores são por</label><select class="in" id="blf-n-basis"><option value="g">100 g</option><option value="un">1 unidade</option></select></div>
    <div class="field" data-nfu hidden><label class="fl" for="blf-n-unit">Nome da unidade</label><input class="in" id="blf-n-unit" maxlength="20" placeholder="Ex.: fatia" autocomplete="off"></div>
    <div class="field" data-nfu hidden><label class="fl" for="blf-n-gpu">Gramas por unidade (opcional)</label><input class="in num" id="blf-n-gpu" inputmode="decimal" placeholder="Ex.: 25"></div>
    <div class="field"><label class="fl" for="blf-n-carb">Carboidratos (g)</label><input class="in num" id="blf-n-carb" inputmode="decimal" placeholder="Ex.: 12"></div>
    <div class="field"><label class="fl" for="blf-n-fiber">Fibras (g)</label><input class="in num" id="blf-n-fiber" inputmode="decimal" placeholder="Ex.: 0"></div></div>
    <details class="mc-det" style="margin-top:10px"><summary>Mais dados (opcional)</summary><div class="form-grid" style="margin-top:8px"><div class="field"><label class="fl" for="blf-n-prot">Proteínas (g)</label><input class="in num" id="blf-n-prot" inputmode="decimal"></div><div class="field"><label class="fl" for="blf-n-fat">Gorduras (g)</label><input class="in num" id="blf-n-fat" inputmode="decimal"></div><div class="field"><label class="fl" for="blf-n-kcal">Calorias (kcal)</label><input class="in num" id="blf-n-kcal" inputmode="decimal"></div></div></details>
    <p class="err" id="blf-nf-err" role="alert"></p><div class="stack" style="margin-top:10px"><button class="btn pri full" type="submit">Criar e informar a quantidade</button><button class="btn full" type="button" data-act="close">Cancelar</button></div></form>`);
}
function blfRegSheet() {
  const f = blfF(); blfSync(); const now = new Date(), t = blSum(f.meal); if (!t.rows.length || t.inv) { toast('Corrija os alimentos antes de registrar.'); return; }
  const tm = f.date === isoDate(now) ? HM(now.getTime()) : '12:00', ap = blAppFields('fl', null).replace(/^<div class="field full">[\s\S]*?<\/select><\/div>/, '');
  openSheet(`<h2>Você aplicou insulina?</h2><p class="hint" style="margin:0 0 12px">${esc(blMeal(f.meal).name)} · ${blfDay(f.date)}. Se preferir, registre só a refeição.</p>
    <form id="blf-reg" novalidate><select id="fl-ap" data-apsel="fl" hidden><option value="ni" selected>ni</option><option value="sim">sim</option><option value="nao">nao</option></select>
    <div class="blf-ch" role="group" aria-label="Aplicação de insulina"><button type="button" data-bf="apc" data-v="sim" aria-pressed="false">Sim, apliquei</button><button type="button" data-bf="apc" data-v="nao" aria-pressed="false">Não apliquei</button><button type="button" data-bf="apc" data-v="ni" aria-pressed="true">Não informar</button></div>
    <div class="form-grid" style="margin-top:12px">${ap}</div>
    <div class="field" style="margin-top:12px"><label class="fl" for="blf-tm">Horário da refeição</label><input class="in" type="time" id="blf-tm" value="${tm}"></div>
    <p class="hint" style="margin:8px 0 0">O resultado do cálculo nunca vira insulina aplicada: só o que você informar aqui é registrado.</p>
    <p class="err" id="blf-reg-err" role="alert"></p><div class="stack" style="margin-top:10px"><button class="btn pri full" type="submit">Salvar</button><button class="btn full" type="button" data-act="close">Agora não</button></div></form>`);
}
function blfDetails() {
  const f = blfF(); blfSync(); const items = blfItems(), t = blSum(f.meal), has = blMeals().some(x => x.meal === f.meal);
  openSheet(`<h2>Como foi calculado</h2>${blTransHTML(f.meal, t, items, true)}<h3 class="blf-h3">Nutrientes da refeição</h3>${blFacts(t, true, items.length)}
    <div class="stack" style="margin-top:12px">${has ? `<button class="btn full" type="button" data-bf="hist" data-meal="${f.meal}">Histórico e comparação</button>` : ''}<button class="btn full" type="button" data-bf="area" data-area="razao">Ajustes da razão</button></div><p class="hint" style="margin:12px 0 0">${BLF_SAFE}</p>`);
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-bf]'); if (!b) return; const a = b.dataset.bf, U = S.blUi, f = blfF();
  if (a === 'area') { const ar = b.dataset.area || null; if (ar) { closeSheet(); } U.area = ar; U.pend = null; if (S.route !== 'bolus') go('bolus'); else blfRender(null, true); return; }
  if (a === 'new') { U.area = null; U.flow = { step: 'meal', meal: null, date: blToday(), idx: 0, ret: null, home: false }; blfPersist(); blfRender('f', true); return; }
  if (a === 'resume') { if (f) { f.home = false; blfPersist(); blfRender('f', true); } return; }
  if (a === 'discard') { if (b.dataset.sure) { U.flow = null; blfPersist(); blfRender(null, true); } else { b.dataset.sure = '1'; b.textContent = 'Toque para descartar'; b.classList.add('warn'); } return; }
  if (a === 'rep') { const r = (U.recent || [])[+b.dataset.i]; if (!r) return; const its = r.items.filter(i => blFood(i.f)); if (!its.length) { toast('Os alimentos desta refeição não existem mais.'); return; } const d = blToday(); U.date = null; blM(true)[r.meal] = blClone(its); if (U.comp) delete U.comp[r.meal]; U.flow = { step: 'review', meal: r.meal, date: d, idx: 0, ret: null, home: false }; blSave(); blfPersist(); blfRender('f', true); return; }
  if (a === 'undo') { const ls = U.lastSaved; if (ls) { S.bl.meals = blMeals().filter(x => x.id !== ls.id); U.lastSaved = null; blSave(); toast('Registro desfeito.'); blfRender(null, true); } return; }
  if (a === 'hist') { openSheet(blCalcHistSheet(b.dataset.meal || '')); return; }
  if (!f && a !== 'dsave') return;
  if (a === 'exit') { if (f.meal && f.step !== 'meal') { f.home = true; blfPersist(); blfRender(null, true); } else { U.flow = null; blfPersist(); blfRender(null, true); } return; }
  if (a === 'back') {
    if (f.step === 'meal') { U.flow = null; blfPersist(); blfRender('b', true); return; }
    if (f.step === 'foods') { if (f.ret === 'review') blfStep('review', 'b', { ret: null }); else blfStep('meal', 'b'); return; }
    if (f.step === 'qty') { if (f.idx > 0) blfStep('qty', 'b', { idx: f.idx - 1 }); else blfStep(f.ret === 'review' ? 'review' : 'foods', 'b', { ret: null }); return; }
    if (f.step === 'review') { blfStep('foods', 'b', { ret: null }); return; }
    if (f.step === 'result') { blfStep('review', 'b'); return; }
  }
  if (a === 'dsheet') { openSheet(`<h2>Em que dia foi?</h2><div class="field"><label class="fl" for="blf-d">Dia da refeição</label><input class="in" type="date" id="blf-d" value="${f.date}" max="${blToday()}"></div><div class="stack" style="margin-top:12px"><button class="btn pri full" type="button" data-bf="dsave">Usar este dia</button><button class="btn full" type="button" data-act="close">Cancelar</button></div>`); return; }
  if (a === 'dsave') { const v = ($('#blf-d') || {}).value; if (!BLF_ISO.test(v) || v > blToday()) { toast('Escolha um dia válido, até hoje.'); return; } if (f) f.date = v; closeSheet(); blfPersist(); blfRender(null, true); return; }
  if (a === 'pick') { blfStart(b.dataset.meal, f.date); blfRender('f'); return; }
  if (a === 'fopen') { blfFoodSheet(b.dataset.food); return; }
  if (a === 'fcat') { blfPick.cat = b.dataset.cat || ''; blfZoneRefresh(); return; }
  if (a === 'sunit') { const fd = blFood(blfPick.id), inp = $('#blf-sq'); if (!fd || !inp || !(fd.gpu > 0)) return; const toG = b.dataset.u === 'g'; if (toG === blfPick.g) return; const v = blNumV(String(inp.value).trim()); if (v > 0) inp.value = blfFmtQ(Math.round((toG ? v * fd.gpu : v / fd.gpu) * 100) / 100); blfPick.g = toG; const u = $('#blf-su'); if (u) u.textContent = toG ? 'g' : (fd.unit || 'un'); document.querySelectorAll('.blf-sh [data-bf="sunit"]').forEach(x => x.setAttribute('aria-pressed', (x.dataset.u === 'g') === toG)); blfSheetRead(); return; }
  if (a === 'sqchip') { const inp = $('#blf-sq'); if (inp) { inp.value = blfFmtQ(+b.dataset.v); blfSheetRead(); } return; }
  if (a === 'sfav') { const fd = blFood(blfPick.id); if (fd) { fd.fav = !fd.fav; blSave(); b.classList.toggle('on', !!fd.fav); b.textContent = fd.fav ? '★' : '☆'; b.setAttribute('aria-pressed', !!fd.fav); b.setAttribute('aria-label', fd.fav ? 'Remover dos favoritos' : 'Marcar como favorito'); blfZoneRefresh(); } return; }
  if (a === 'sadd') { const r = blfSheetRead(), fd = blFood(blfPick.id); if (!r.ok || !fd) return; const had = blfItems().some(i => i.f === fd.id); blfPutQty(f.meal, fd.id, r.v, r.g); closeSheet(); blfZoneRefresh(); toast(had ? `${fd.name} atualizado.` : `${fd.name} adicionado.`); return; }
  if (a === 'srm') { const list = blfItemsW(), i = list.findIndex(x => x.f === blfPick.id); if (i >= 0) { list.splice(i, 1); blSave(); } closeSheet(); blfZoneRefresh(); return; }
  if (a === 'newfood') { blfNewSheet(b.dataset.name || ''); return; }
  if (a === 'tpl') { const t = (blTpl(f.date)[f.meal] || []).filter(it => blFood(it.f)).map(it => ({ f: it.f, q: it.q, ...(it.u === 'g' ? { u: 'g' } : {}) })); if (!t.length) return; blM(true)[f.meal] = t; blSave(); blfStep('review', 'f'); return; }
  if (a === 'unit') { const it = blfItemsW()[f.idx], fd = it && blFood(it.f); if (fd && fd.gpu > 0) { const toG = b.dataset.u === 'g', fromG = it.u === 'g'; if (toG !== fromG) { if (it.q > 0) it.q = Math.round((toG ? it.q * fd.gpu : it.q / fd.gpu) * 100) / 100; it.u = toG ? 'g' : 'un'; delete it.r; blSave(); blfRender(null); } } return; }
  if (a === 'qchip') { const inp = $('#blf-q'); if (inp) { inp.value = blfFmtQ(+b.dataset.v); blfQtyRead(); } return; }
  if (a === 'qrm') { blfItemsW().splice(f.idx, 1); blSave(); blfStep(blfItems().length ? 'qty' : 'foods', 'f', { idx: 0 }); return; }
  if (a === 'edit') { blfStep('qty', 'f', { idx: +b.dataset.i, ret: 'review' }); return; }
  if (a === 'rm') { blfItemsW().splice(+b.dataset.i, 1); blSave(); if (!blfItems().length) blfStep('foods', 'b', { ret: null }); else blfRender(null); return; }
  if (a === 'addmore') { blfStep('foods', 'f', { ret: 'review' }); return; }
  if (a === 'saveml') { mcOpenFromCalc(f.meal); return; }
  if (a === 'fix') {
    const is = blfIssues(blfItems()), x = is.find(y => y.i === +b.dataset.i); if (!x) return;
    if (x.k === 'gone') { blfItemsW().splice(x.i, 1); blSave(); blfRender(null); } else if (x.k === 'qty') blfStep('qty', 'f', { idx: x.i, ret: 'review' });
    else { U.fopen = U.fopen || {}; U.fedit = U.fedit || {}; U.fopen[x.id] = U.fedit[x.id] = true; U.ff = 'todos'; U.fq = ''; const fd = blFood(x.id); (U.go = U.go || {})[fd && fd.fav ? 'fav' : fd ? blGrpOf(fd) : 'outros'] = true; U.area = 'alimentos'; blfRender(null, true); }
    return;
  }
  if (a === 'next') {
    const items = blfItems();
    if (f.step === 'foods') { if (!items.length) return; const pend = items.findIndex(it => { const c = blCalc(it); return it.r || !c || c.inv; }); if (pend < 0) blfStep('review', 'f', { ret: null }); else blfStep('qty', 'f', { idx: pend, ret: f.ret }); return; }
    if (f.step === 'qty') {
      blfQtyRead(); const it = items[f.idx]; if (!it || !(it.q > 0)) return;
      if (f.ret === 'review') { const pend = items.findIndex((x, k) => { const c = blCalc(x); return k !== f.idx && (x.r || !c || c.inv); }); if (pend >= 0 && pend > f.idx) blfStep('qty', 'f', { idx: pend }); else blfStep('review', 'f', { ret: null }); return; }
      if (f.idx < items.length - 1) blfStep('qty', 'f', { idx: f.idx + 1 }); else blfStep('review', 'f'); return;
    }
    if (f.step === 'review') { if (blfIssues(items).length) return; blfRemember(); blfStep('result', 'f'); return; }
    return;
  }
  if (a === 'toreview') { blfStep('review', 'b'); return; }
  if (a === 'det') { blfDetails(); return; }
  if (a === 'bolon') { S.bl.bolusOn[f.meal] = true; blSave(); blfRender(null); return; }
  if (a === 'rok') { if (blLegacy()) { blRh('geral', S.bl.ratio); S.bl.ratioSrc = 'user'; blSave(); toast('Razão confirmada.'); blfRender(null); } return; }
  if (a === 'rsave') {
    const inp = $('#blf-ratio'), msg = $('#blf-rmsg'), n = inp ? blNumV(String(inp.value).trim()) : NaN;
    if (!blValid(n)) { if (msg) msg.textContent = 'Informe um valor entre 1 e 200 gramas por Ui.'; return; }
    if (n !== blGen()) blRh('geral', n); S.bl.ratio = n; S.bl.ratioSrc = 'user'; blSave(); blfRender(null); return;
  }
  if (a === 'finish') { blfRemember(); U.flow = null; blfPersist(); blfRender(null, true); return; }
  if (a === 'reg') { blfRegSheet(); return; }
  if (a === 'apc') { const v = b.dataset.v, sel = $('#fl-ap'); if (!sel) return; sel.value = v; document.querySelectorAll('.blf-ch [data-bf="apc"]').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === v)); document.querySelectorAll('[data-apf="fl"]').forEach(x => { x.hidden = v !== 'sim'; }); return; }
});
document.addEventListener('input', e => {
  const t = e.target; if (!t || !t.dataset) return;
  if (t.dataset.bfQ) { blfQtyRead(); return; }
  if (t.dataset.bfSq) { blfSheetRead(); return; }
  if (t.dataset.bfSearch) { blfPick.q = t.value; blfZoneRefresh(); }
});
document.addEventListener('change', e => { const t = e.target; if (t && t.id === 'blf-n-basis') document.querySelectorAll('#blf-nf [data-nfu]').forEach(x => { x.hidden = t.value !== 'un'; }); });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target && e.target.dataset && (e.target.dataset.bfQ || e.target.dataset.bfSq)) { e.preventDefault(); const g = $(e.target.dataset.bfSq ? '#blf-sadd' : '#blf-go'); if (g && !g.disabled) g.click(); } });
document.addEventListener('submit', e => {
  const id = e.target.id; if (id !== 'blf-nf' && id !== 'blf-reg') return; e.preventDefault();
  if (id === 'blf-nf') {
    const err = m => { $('#blf-nf-err').textContent = m; }, v = k => { const raw = String($('#blf-n-' + k).value).trim(); return raw === '' ? null : blNumV(raw); };
    const name = $('#blf-n-name').value.trim(), basis = $('#blf-n-basis').value, carb = v('carb'), fiber = v('fiber'), gpu = v('gpu');
    if (!name) return err('Dê um nome ao alimento.');
    if (S.bl.foods.some(x => blNm(x.name) === blNm(name))) return err('Já existe um alimento com este nome.');
    if (!(carb != null && isFinite(carb) && carb >= 0)) return err('Informe os carboidratos (use 0 se não houver).');
    if (!(fiber != null && isFinite(fiber) && fiber >= 0)) return err('Informe as fibras (use 0 se não houver).');
    if (fiber > carb) return err('As fibras não podem ser maiores que os carboidratos.');
    for (const k of ['prot', 'fat', 'kcal']) { const x = v(k); if (x != null && !(isFinite(x) && x >= 0)) return err('Confira os valores opcionais: use números a partir de 0.'); }
    if (basis === 'un' && gpu != null && !(isFinite(gpu) && gpu > 0)) return err('Gramas por unidade: use um número maior que zero ou deixe em branco.');
    const o = k => { const x = v(k); return x != null && isFinite(x) && x >= 0 ? x : 0; };
    const fd = { id: 'f' + Date.now().toString(36), name: name.slice(0, 60), basis, unit: basis === 'g' ? 'g' : ($('#blf-n-unit').value.trim() || 'un'), gpu: basis === 'g' ? 0 : (gpu > 0 ? gpu : 0), kcal: o('kcal'), carb, prot: o('prot'), fat: o('fat'), fiber, est: false, at: Date.now(), usr: true };
    S.bl.foods.push(fd); blSave(); blfPick.q = ''; closeSheet(); blfRender(null); blfFoodSheet(fd.id); return;
  }
  const f = blfF(); if (!f) { closeSheet(); return; } blfSync();
  const err = m => { $('#blf-reg-err').textContent = m; }, tm = $('#blf-tm').value, dt = f.date;
  if (!/^\d{2}:\d{2}$/.test(tm)) return err('Informe o horário da refeição.');
  const ts = mkTs(dt, tm); if (ts > Date.now() + 60000) return err('O horário não pode estar no futuro.');
  const ar = blAppRead('fl'); if (ar.err) return err(ar.err);
  const t = blSum(f.meal); if (!t.rows.length || t.inv) return err('Há alimentos sem quantidade válida. Corrija antes de registrar.');
  const rec = blMealAdd(f.meal, dt, tm, ts, ar.app, t); blfRemember();
  S.blUi.lastSaved = { id: rec.id, meal: f.meal, until: Date.now() + 90000 }; S.blUi.flow = null; blSave(); blfPersist(); closeSheet(); blfRender(null, true);
  toast(ar.app && ar.app.st === 'sim' ? 'Refeição registrada com a insulina aplicada.' : 'Refeição registrada.');
});
