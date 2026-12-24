/* Alimentos (build PÚBLICO): diário de composição nutricional. Arquivo só do público; o oficial não o inclui. */
/* ================= GLUXO Registro · área ALIMENTOS (build PÚBLICO) =================
   Diário de composição nutricional com montador interativo: Refeição → Montagem → Revisão → Resultado (salvar).
   Entra só no build público (config/build-publico.json, "neutros"); o oficial nunca inclui este arquivo e a área Bolus não muda.
   Reaproveita, sem duplicar: o motor nutricional (blCalc/blSum de src/bolus.js), a biblioteca de alimentos e a busca (foodlib.js, foodai.js),
   a lista de alimentos em montagem (S.bl.days, a mesma do montador do Bolus) e o registro de refeições feitas (S.bl.meals), que é o MESMO
   registro mostrado no Histórico (mealLogHTML). O visual e os componentes (blf-*) vêm do montador de src/bolusflow.js, cujo código foi
   adaptado aqui sem razão, dose, configuração de insulina, aplicação ou orientação clínica.
   Salvar uma refeição grava só composição nutricional (totais + alimentos e quantidades); os campos de dose do registro ficam nulos. */

const BLF_LBL = { meal: 'Refeição', foods: 'Montagem', review: 'Revisão', result: 'Resultado' };
const BLF_PG = { meal: 1, foods: 2, review: 3, result: 4 };
const BLF_MAXQ = 10000;
const BLF_ISO = /^\d{4}-\d{2}-\d{2}$/;
const BLF_I = {
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  chev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  ck: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  pen: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l4-1 11-11-3-3L5 16z"/></svg>',
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
  info: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.6v.1"/></svg>',
  trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg>',
  drop: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c3 4.2 6 7.2 6 11a6 6 0 01-12 0c0-3.8 3-6.8 6-11z"/></svg>'
};
const blfF = () => S.blUi.flow;
const blfDay = d => d === blToday() ? 'Hoje' : d === blAdd(blToday(), -1) ? 'Ontem' : fmtDate(d);
const blfFmtQ = q => q > 0 ? String(Math.round(q * 100) / 100).replace('.', ',') : '';
function blfSync() { const f = blfF(); if (f && f.date) S.blUi.date = f.date === blToday() ? null : f.date; }
const blfItems = () => { const f = blfF(); return f && f.meal ? (blM()[f.meal] || []) : []; };
const blfItemsW = () => { const f = blfF(); return blL(blM(true), f.meal); };
const blfPickNew = () => ({ q: '', cat: '', id: null, i: -1, g: false, undo: null });
let blfPrev = null; /* refeição que estava em andamento quando se pediu outra (só na memória) */
const blfCancelNew = () => { S.blUi.flow = blfPrev ? { ...blfPrev, home: true } : null; blfPrev = null; }; /* desistiu da nova: a que estava em andamento continua */
function blfStart(meal, date) { /* refeição nova: a lista do dia para este período começa vazia */
  const U = S.blUi; blfPick = blfPickNew(); U.date = date === blToday() ? null : date; blM(true)[meal] = []; if (U.comp) delete U.comp[meal]; U.area = null; U.pend = null;
  U.flow = { step: 'foods', meal, date, idx: 0, ret: null, home: false }; blSave(); blfPersist();
}
function blfAfterLoad(meal) { /* refeição salva carregada: fica na montagem, para ajustar quantidades antes de revisar */
  const U = S.blUi; U.area = null; U.pend = null; blfPick.undo = null; U.flow = { step: 'foods', meal, date: blDate(), idx: 0, ret: null, home: false }; blfPersist();
  if (S.route !== 'bolus') go('bolus'); else render();
}
function blfGuard() {
  const U = S.blUi, f = U.flow; if (!f) return null;
  if (f.step !== 'meal' && !blMeal(f.meal)) { U.flow = null; return null; }
  if (f.step === 'qty') f.step = 'foods';
  if (f.step !== 'meal') {
    blfSync(); const items = blfItems(), n = items.length; if (!n && f.step !== 'foods') f.step = 'foods'; /* refeição alterada depois do cálculo: o passo do resultado mostra o estado desatualizado (blfCalcState) e nunca o número antigo */
  }
  return f;
}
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
function blfHead(step) {
  const f = blfF(), n = BLF_PG[step] || 1;
  return `<header class="blf-hd"><button type="button" class="blf-ic" data-bf="back" aria-label="Voltar">${BLF_I.back}</button><div class="blf-pg" role="progressbar" aria-valuemin="1" aria-valuemax="4" aria-valuenow="${n}" aria-valuetext="Passo ${n} de 4: ${step === 'qty' ? BLF_LBL.foods : BLF_LBL[step]}"><i style="width:${n * 25}%"></i></div><button type="button" class="blf-ic" data-bf="exit" aria-label="Fechar e continuar depois">${BLF_I.x}</button></header>
    <p class="blf-st"><span>Passo ${n} de 4</span>${f && f.meal ? `<b>${esc(blMeal(f.meal).short)} · ${blfDay(f.date)}</b>` : ''}</p>`;
}
const blfCta = (label, o) => { o = o || {}; return `<div class="blf-cta">${o.link || ''}<button type="button" class="btn pri full blf-go" id="blf-go" data-bf="${o.act || 'next'}"${o.dis ? ' disabled' : ''}>${label}</button></div>`; };
const blfLk = (act, txt, extra) => `<button type="button" class="blf-lk" data-bf="${act}"${extra || ''}>${txt}</button>`;
const BLF_CATS = { cereal: 'Cereais', pao: 'Pães e salgados', amil: 'Raízes', leg: 'Leguminosas', verd: 'Legumes', fruta: 'Frutas', prot: 'Proteínas', lat: 'Laticínios', beb: 'Bebidas', gord: 'Gorduras', ole: 'Castanhas', dce: 'Doces e biscoitos', sopa: 'Sopas', outros: 'Outros' };
let blfPick = { q: '', cat: '', id: null, i: -1, g: false, undo: null };
const blfAlpha = (a, b) => a.name.localeCompare(b.name, 'pt-BR');
const blfQtyShort = (f, it) => `${blfFmtQ(it.q)} ${f.basis === 'g' || it.u === 'g' ? 'g' : blUnit(f)}`;
/* carboidratos líquidos da porção de referência (só leitura de blCalc; nada é gravado nem recalculado em outro lugar) */
function blfCarbBadge(x) {
  const c = blCalc({ f: x.id, q: blRefOf(x) }); if (!c || c.inv || !isFinite(c.net)) return '';
  return `<span class="blf-cb" role="text" aria-label="${blN(c.net)} gramas de carboidratos líquidos na porção"><b class="num">${blN(c.net)}</b><small>g carb. líq.</small></span>`;
}
function blfRow(x, it) {
  return `<button type="button" class="blf-fr${it ? ' on' : ''}" data-bf="fopen" data-food="${esc(x.id)}" aria-label="${it ? 'Editar' : 'Adicionar'} ${esc(x.name)}"><span class="blf-rn"><b>${esc(x.name)}${x.fav ? '<i class="blf-fs" aria-hidden="true">★</i>' : ''}</b><small>${flTag(x, S.bl.foods) ? esc(flTag(x, S.bl.foods)) + ' · ' : ''}${esc(blPortion(x, blRefOf(x)))}${x.est ? ' · <em class="blf-est">estimado</em>' : ''}</small></span>${blfCarbBadge(x)}${it ? `<span class="blf-in">${BLF_I.ck}${esc(blfQtyShort(x, it))}</span>` : `<span class="blf-add" aria-hidden="true">${BLF_I.plus}</span>`}</button>`;
}
/* camada de etiquetas (src/foodtags.js) acima da busca por texto, que continua igual */
function blfZone() { const h = blfPick.q && typeof ftPanelHTML === 'function' ? ftPanelHTML(blfPick.q, blfItems().map(i => i.f)) : ''; return h + blfZoneText(); }
function blfZoneText() {
  const f = blfF(), P = blfPick, s = blNm(P.q), inM = {}; blfItems().forEach(i => { inM[i.f] = i; });
  const all = S.bl.foods.filter(x => !inM[x.id]); /* os já adicionados ficam só no card próprio */
  if (!S.bl.foods.length && !s) return '<div class="blf-empty"><b>Você ainda não tem alimentos.</b><p>Crie o primeiro para montar a refeição.</p><button type="button" class="btn" data-bf="newfood" data-name="">Criar alimento</button></div>';
  const rows = l => l.map(x => blfRow(x, inM[x.id])).join('');
  if (s) {
    const lbl = {}; BL_GRP.forEach(g => { lbl[g[0]] = blNm(g[1]) + ' ' + blNm(BLF_CATS[g[0]] || ''); });
    const hit = all.filter(x => blNm(x.name).includes(s) || faiLocalMatch(x, P.q) || (lbl[blGrpOf(x)] || '').includes(s)).sort((a, b) => (blNm(b.name).startsWith(s) - blNm(a.name).startsWith(s)) || (blNm(b.name).includes(s) - blNm(a.name).includes(s)) || ((b.fav ? 1 : 0) - (a.fav ? 1 : 0)) || blfAlpha(a, b));
    const cat = typeof flFind === 'function' ? flFind(P.q, hit.length ? 8 : 15) : []; /* biblioteca nutricional local (TACO/USDA) complementa a busca; nada é copiado até o alimento ser aberto */
    if (cat.length) return `<p class="blf-cap">${hit.length + cat.length} ${hit.length + cat.length === 1 ? 'resultado' : 'resultados'}</p>` + (hit.length ? `<div class="blf-fl2">${rows(hit.slice(0, 40))}</div>` : '') + `<p class="blf-cap blf-cap2">Biblioteca nutricional</p><div class="blf-fl2">${cat.map(flRowHtml).join('')}</div>`;
    if (!hit.length && S.bl.foods.some(x => inM[x.id] && (blNm(x.name).includes(s) || faiLocalMatch(x, P.q)))) return `<div class="blf-empty"><b>Já está em Alimentos adicionados.</b><p>Ajuste a quantidade no card acima.</p><button type="button" class="btn" data-bf="newfood" data-name="${esc(P.q.trim())}">Criar outro alimento</button></div>`;
    if (!hit.length) { const ai = faiNoHit(P.q.trim(), 'flow'); if (ai) return ai; /* busca inteligente (src/foodai.js); sem IA, a tela de sempre */ return `<div class="blf-empty"><b>Nenhum alimento com “${esc(P.q.trim())}”.</b><p>Você pode criá-lo agora.</p><button type="button" class="btn" data-bf="newfood" data-name="${esc(P.q.trim())}">Criar “${esc(P.q.trim().slice(0, 30))}”</button>${faiHint()}</div>`; }
    return `<p class="blf-cap">${hit.length} ${hit.length === 1 ? 'resultado' : 'resultados'}</p><div class="blf-fl2">${rows(hit.slice(0, 40))}</div>` + (hit.length > 40 ? '<p class="blf-more">Mostrando os 40 primeiros. Refine a busca.</p>' : '');
  }
  const st = blFoodStats(), pill = x => `<button type="button" class="blf-pill${inM[x.id] ? ' on' : ''}" data-bf="fopen" data-food="${esc(x.id)}">${x.fav ? '<i aria-hidden="true">★</i>' : ''}${esc(x.name)}</button>`;
  const rec = all.filter(x => st.last[x.id] > 0).sort((a, b) => st.last[b.id] - st.last[a.id]).slice(0, 8), fav = all.filter(x => x.fav).sort(blfAlpha).slice(0, 12);
  const cats = BL_GRP.filter(g => all.some(x => blGrpOf(x) === g[0])), cur = cats.some(g => g[0] === P.cat) ? P.cat : '';
  let list, head;
  if (cur) { list = all.filter(x => blGrpOf(x) === cur).sort((a, b) => ((b.fav ? 1 : 0) - (a.fav ? 1 : 0)) || blfAlpha(a, b)); head = `${esc(BL_GRP.find(g => g[0] === cur)[1])} · ${list.length}`; }
  else { list = blFreqList(f.meal).filter(x => !inM[x.id]).slice(0, 8); if (!list.length) list = all.slice().sort(blfAlpha).slice(0, 8); head = `Alimentos sugeridos · ${esc(blMeal(f.meal).short.toLowerCase())}`; }
  return (rec.length ? `<p class="blf-cap">Recentes</p><div class="blf-sc">${rec.map(pill).join('')}</div>` : '') + (fav.length ? `<p class="blf-cap">Favoritos</p><div class="blf-sc">${fav.map(pill).join('')}</div>` : '')
    + `<p class="blf-cap">Categorias</p><div class="blf-sc blf-cats" role="group" aria-label="Categorias">${[['', 'Sugeridos']].concat(cats.map(g => [g[0], BLF_CATS[g[0]] || g[1]])).map(c => `<button type="button" class="blf-cat${c[0] === cur ? ' on' : ''}" data-bf="fcat" data-cat="${c[0]}" aria-pressed="${c[0] === cur}">${esc(c[1])}</button>`).join('')}</div>`
    + `<p class="blf-cap blf-cap2">${head}</p><div class="blf-fl2">${rows(list)}</div>`;
}
const blfFoodsCtaTxt = n => n ? `Revisar · ${n} ${n === 1 ? 'alimento' : 'alimentos'}` : 'Escolha um alimento';
function blfUnvHTML() {
  if (typeof faiUnverified !== 'function') return '';
  const nm = [...new Set(blfItems().map(it => blFood(it.f)).filter(fd => fd && faiUnverified(fd)).map(fd => fd.name))]; if (!nm.length) return '';
  return `<p class="blf-smw est" role="alert"><b>Dado da IA não conferido:</b> ${nm.map(esc).join(', ')}. Confira com o rótulo ou a tabela antes de salvar a refeição.</p>`;
}
function blfRowSub(it, fd, x) {
  if (!fd) return 'Não existe mais no cadastro';
  if (x) { const w = blCalc(it) && blCalc(it).why; return x.k === 'qty' ? 'Informe a quantidade' : w === 'unid' ? 'Falta o peso da unidade' : 'Cadastro sem carboidratos ou fibras'; }
  const eq = blfQtyLine(it, fd), c = blCalc(it), cb = c && !c.inv && isFinite(c.net) ? `<b class="blf-cn num">${blN(c.net)} g carb. líq.</b>${c.fnd ? ' · fibra não informada' : ''}` : '';
  return cb + (eq ? (cb ? ' · ' : '') + esc(eq) : '') + (fd.est ? (cb || eq ? ' · ' : '') + '<em class="blf-est">estimado</em>' : '');
}
function blfItemRow(it, i, is) {
  const fd = blFood(it.f), x = is.find(y => y.i === i), unit = fd ? (fd.basis === 'g' || it.u === 'g' ? 'g' : blUnit(fd)) : '', nm = fd ? fd.name : 'Alimento removido';
  const name = `<b>${esc(nm)}</b><small id="blf-s-${i}">${blfRowSub(it, fd, x)}</small>`;
  return `<div class="blf-li${x ? ' bad' : ''}" role="listitem"><div class="blf-lr">${fd ? `<button type="button" class="blf-rn blf-name" data-bf="fopen" data-food="${esc(fd.id)}" data-i="${i}" aria-label="Detalhes de ${esc(nm)}">${name}</button>
    <label class="blf-lq"><input class="blf-lqn num" id="blf-q-${i}" type="text" inputmode="decimal" autocomplete="off" value="${blfFmtQ(it.q)}" placeholder="0" data-bf-ri="${i}" aria-label="Quantidade de ${esc(nm)}"${x && x.k === 'qty' ? ' aria-invalid="true"' : ''}><span class="blf-lu">${esc(unit)}</span></label>` : `<div class="blf-rn">${name}</div>`}
    <button type="button" class="blf-rm" data-bf="rm" data-i="${i}" aria-label="Remover ${esc(nm)}">${BLF_I.x}</button></div>
    <p class="blf-lm" id="blf-m-${i}" role="alert"></p></div>`;
}
const blfUndoHTML = () => blfPick.undo ? `<div class="blf-ok blf-undo" role="status"><span>${esc(blfPick.undo.name)} removido</span>${blfLk('uundo', 'Desfazer')}</div>` : '';
function blfListHTML() { /* card próprio: só existe quando há alimentos; o "Desfazer" continua disponível fora dele */
  const items = blfItems(), is = blfIssues(items);
  if (!items.length) return blfUndoHTML();
  return `<section class="blf-card" aria-labelledby="blf-card-t"><h3 class="blf-card-t" id="blf-card-t">Alimentos adicionados<b class="num" aria-label="${items.length} ${items.length === 1 ? 'alimento' : 'alimentos'}">${items.length}</b></h3><div class="blf-ls" role="list">${items.map((it, i) => blfItemRow(it, i, is)).join('')}</div></section>${blfUndoHTML()}`;
}
function blfSumRefresh() {
  const s = $('#blf-sum'); if (s) s.innerHTML = blfSummaryHTML();
  const n = blfItems().length, go = $('#blf-go'); if (go) { go.disabled = !n; go.textContent = blfFoodsCtaTxt(n); }
}
function blfListRefresh() { /* lista, atalhos e resumo (não mexe na busca); só depois de um toque, nunca durante a digitação de uma quantidade */
  const l = $('#blf-list'); if (l) l.innerHTML = blfListHTML();
  const r = $('#blf-reuse'); if (r) r.innerHTML = blfReuseHTML();
  const q = $('#blf-quick'); if (q) q.innerHTML = blfQuickHTML();
  blfSumRefresh();
}
function blfZoneRefresh() {
  const z = $('#blf-zone'); if (!z) return; const sc = z.querySelector('.blf-cats'), x = sc ? sc.scrollLeft : 0, y = window.scrollY;
  z.innerHTML = blfZone(); const n2 = z.querySelector('.blf-cats'); if (n2) n2.scrollLeft = x; window.scrollTo(0, y);
  const n = blfItems().length, go = $('#blf-go'); if (go) { go.disabled = !n; go.textContent = blfFoodsCtaTxt(n); }
}
const blfAfterChange = () => { blfZoneRefresh(); blfListRefresh(); };
function blfRowRead(i, inp) {
  const it = blfItemsW()[i], fd = it && blFood(it.f); if (!it || !inp) return;
  const raw = String(inp.value).trim(), v = raw === '' ? null : blNumV(raw); let err = '';
  if (raw !== '' && !(isFinite(v) && v >= 0)) err = 'Digite só números, por exemplo 100 ou 1,5.';
  else if (v > BLF_MAXQ) err = 'Quantidade muito alta. Confira o valor.';
  else if (raw !== '' && v === 0) err = 'A quantidade precisa ser maior que zero.';
  const ok = !err && v > 0; it.q = ok ? v : null; delete it.r; blSave();
  const li = inp.closest('.blf-li'), m = $('#blf-m-' + i), s = $('#blf-s-' + i), bad = !ok;
  inp.setAttribute('aria-invalid', String(bad)); if (li) li.classList.toggle('bad', bad);
  if (m) m.textContent = err || (raw === '' ? 'Informe a quantidade.' : '');
  if (s && fd) s.innerHTML = ok ? blfRowSub(it, fd, (blfIssues([it])[0] || null) && { k: 'food' }) : 'Informe a quantidade';
  blfSumRefresh();
}
function blfPutQty(meal, fid, q, g, i) { /* grava a quantidade escolhida (substitui a linha aberta, se o alimento já está na refeição) */
  const fd = blFood(fid); if (!fd) return null; fd.lu = Date.now();
  const list = blL(blM(true), meal), ex = list[i] && list[i].f === fid ? list[i] : list.find(x => x.f === fid), gm = fd.basis === 'g'; let it = ex;
  if (!it) { it = { f: fid }; list.push(it); }
  it.q = q; delete it.r; if (!gm && g) it.u = 'g'; else delete it.u;
  blSave(); return it;
}
function blfSheetChips(fd, g) {
  const cp = blfChipsFor({ u: g ? 'g' : undefined }, fd), gOn = fd.basis === 'g' || g, cur = blNumV(($('#blf-sq') || {}).value || '');
  return cp.chips.map(v => `<button type="button" class="blf-chip${cur === v ? ' on' : ''}" data-bf="sqchip" data-v="${v}">${cp.ref && v === cp.ref ? 'Padrão · ' : ''}${blfFmtQ(v)}${gOn ? ' g' : ''}</button>`).join('');
}
function blfFoodSheet(id, i) {
  const fd = blFood(id), f = blfF(); if (!fd || !f) return;
  const items = blfItems(), ix = items[i] && items[i].f === id ? i : items.findIndex(x => x.f === id), ex = items[ix], g = !!(ex && ex.u === 'g' && fd.basis !== 'g'); blfPick.id = id; blfPick.i = ix; blfPick.g = g;
  const gOn = fd.basis === 'g' || g, q0 = ex && ex.q > 0 ? ex.q : blRefOf(fd), unit = gOn ? 'g' : blUnit(fd);
  const seg = fd.basis !== 'g' && fd.gpu > 0 ? `<div class="blf-seg" role="group" aria-label="Unidade de medida"><button type="button" data-bf="sunit" data-u="un" aria-pressed="${!gOn}">${esc(fd.unit || 'un')}</button><button type="button" data-bf="sunit" data-u="g" aria-pressed="${gOn}">gramas</button></div>` : '';
  openSheet(`<div class="blf-sh"><div class="blf-sh-hd"><div class="blf-sh-t"><h2>${esc(fd.name)}</h2>${fd.est ? '<span class="blf-estb">estimado</span>' : ''}</div><button type="button" class="blf-star${fd.fav ? ' on' : ''}" data-bf="sfav" aria-pressed="${!!fd.fav}" aria-label="${fd.fav ? 'Remover dos favoritos' : 'Marcar como favorito'}">${fd.fav ? '★' : '☆'}</button></div>
    ${fd.est ? (faiSheetNote(fd) || '<p class="blf-estn">Valores estimados, de tabelas médias. Não são medidos: se tiver o rótulo, ajuste o alimento em Alimentos.</p>') : ''}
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
function blfChipsFor(it, fd) { /* atalhos de quantidade: porção padrão do alimento (se houver) + valores comuns na unidade em uso */
  const g = fd.basis === 'g' || it.u === 'g', base = g ? [50, 100, 150, 200] : [0.5, 1, 2, 3];
  let ref = fd.ref > 0 ? fd.ref : 0; if (ref && it.u === 'g' && fd.basis !== 'g') ref = fd.gpu > 0 ? Math.round(ref * fd.gpu * 100) / 100 : 0;
  return { ref, chips: (ref && !base.includes(ref) ? [ref] : []).concat(base).slice(0, 5) };
}
function blfQtyLine(it, fd) {
  const c = blCalc(it); if (!c || c.inv || !(it.q > 0)) return '';
  return fd.basis !== 'g' && it.u !== 'g' && fd.gpu > 0 ? `≈ ${blfFmtQ(it.q * fd.gpu)} g` : '';
}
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
function blfPersist() { }
/* ---- modo pesquisa: o campo vai para o topo da área visível (acima do teclado) e só os resultados rolam ----
   O campo não é recriado nem movido no DOM, então o foco e o teclado continuam. Sai ao fechar o teclado, voltar ou abrir um alimento. */
const blfSr = { y: 0, kb: false, max: {} };
const blfVv = () => { const v = window.visualViewport; return v ? { h: v.height, top: v.offsetTop, w: Math.round(v.width) } : { h: window.innerHeight, top: 0, w: window.innerWidth }; };
const blfSrEl = () => document.querySelector('#blf-sp.on');
function blfSearchFit() {
  const v = blfVv(), base = blfSr.max[v.w] = Math.max(blfSr.max[v.w] || 0, v.h), p = blfSrEl(); if (!p) return;
  const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1; /* a escala da interface usa zoom no html */
  p.style.top = v.top / z + 'px'; p.style.height = v.h / z + 'px';
  const open = v.h < base - 150; p.classList.toggle('kb', open);
  if (open) blfSr.kb = true; else if (blfSr.kb && v.h > base - 80) blfSearchEnd(); /* teclado fechado */
}
function blfSearchStart() {
  const p = $('#blf-sp'); if (!p || p.classList.contains('on')) return;
  blfSr.y = window.scrollY; blfSr.kb = false;
  p.classList.add('on'); p.closest('.blf-scr').classList.add('blf-searching'); blfSearchFit();
}
function blfSearchEnd() {
  const p = blfSrEl(); if (!p) return;
  p.classList.remove('on', 'kb'); p.style.top = p.style.height = ''; p.closest('.blf-scr').classList.remove('blf-searching');
  const i = $('#blf-s'); if (i && document.activeElement === i) i.blur();
  window.scrollTo(0, blfSr.y);
}
document.addEventListener('focusin', e => { if (e.target && e.target.id === 'blf-s') blfSearchStart(); });
document.addEventListener('click', e => { if (e.target && e.target.id === 'blf-s') blfSearchStart(); });
/* tocar em etiqueta ou botão dos resultados não tira o foco do campo (senão o teclado fecharia no meio da pesquisa) */
document.addEventListener('mousedown', e => { if (e.target.closest && e.target.closest('#blf-sp.on button')) e.preventDefault(); });
if (window.visualViewport) { visualViewport.addEventListener('resize', blfSearchFit); visualViewport.addEventListener('scroll', blfSearchFit); }
window.addEventListener('resize', blfSearchFit); blfSearchFit();
/* ---- Passo 1: refeição ---- */
function blfStepMeal() {
  const f = blfF(), h = new Date().getHours(), sug = h < 10 ? 'cafe' : h < 15 ? 'almoco' : h < 18 ? 'lanche' : h < 22 ? 'jantar' : 'ceia';
  return `<div class="blf-scr blf-focus">${blfHead('meal')}<h2 class="blf-t">Qual refeição?</h2>
    <div class="blf-list">${BL_MEALS.map(m => `<button type="button" class="blf-mr${m.id === sug ? ' sug' : ''}" data-bf="pick" data-meal="${m.id}"><span class="blf-mi"><svg class="mi" viewBox="0 0 24 24" aria-hidden="true">${(typeof MIC !== 'undefined' && MIC[m.ic]) || ''}</svg></span><span class="blf-mt"><b>${esc(m.name)}</b>${m.id === sug ? '<small>agora</small>' : ''}</span>${BLF_I.chev}</button>`).join('')}</div>
    <p class="blf-day">${blfLk('dsheet', `${blfDay(f.date)} · alterar o dia`)}</p></div>`;
}
/* ---- Passo 2: montagem ---- */
function blfStepFoods() {
  const f = blfF(), n = blfItems().length, ai = typeof aiState === 'function' && aiState() === 'ok';
  return `<div class="blf-scr blf-focus">${blfHead('foods')}<h2 class="blf-t">Sua refeição</h2>
    <div id="blf-list">${blfListHTML()}</div>
    <div class="blf-sp" id="blf-sp">
    <p class="blf-cap blf-cap1">Adicionar alimento</p>
    <div class="blf-sbar"><button type="button" class="blf-ic blf-sx" data-bf="sclose" aria-label="Encerrar pesquisa">${BLF_I.back}</button><label class="blf-sb"><span class="blf-si" aria-hidden="true">${BLF_I.search}</span><input class="blf-search" id="blf-s" type="search" placeholder="Buscar alimento" aria-label="Buscar alimento" autocomplete="off" enterkeyhint="search" value="${esc(blfPick.q)}" data-bf-search="1"></label></div>
    <div class="blf-extra">${faiPhotoBar('flow')}<div id="blf-reuse">${blfReuseHTML()}</div></div>
    <div id="blf-zone">${blfZone()}</div>
    </div>
    <div class="blf-quick" id="blf-quick">${blfQuickHTML()}</div>
    ${ai ? `<details class="blf-ai"${S.blUi.busy || (S.blUi.msg && S.blUi.msg[f.meal]) ? ' open' : ''}><summary>Descrever a refeição com IA</summary>${blAiBlock(f.meal)}</details>` : ''}
    ${blfCta(blfFoodsCtaTxt(n), { dis: !n })}</div>`;
}
/* ---- composição nutricional (só leitura de blSum: kcal, carboidratos totais, fibras, líquidos, proteínas e gorduras; sem peso total) ---- */
function blfSummaryHTML() {
  const f = blfF(), items = blfItems(), n = items.length; if (!n) return '';
  const t = blSum(f.meal);
  return `<section class="blf-nu" aria-label="Composição nutricional da refeição"><p class="blf-smk">Composição nutricional</p>${blSumCompact(t, n)}${t.inv ? `<p class="blf-smw" role="status">Total incompleto: ${t.inv === 1 ? '1 item precisa' : t.inv + ' itens precisam'} de atenção.</p>` : ''}${blfUnvHTML()}</section>`;
}
/* ---- reutilizar: refeição salva = modelo; os alimentos e quantidades são COPIADOS para a nova montagem e o registro original não muda ---- */
const alSaved = () => blMeals().slice().sort((a, b) => b.ts - a.ts);
const alUsable = m => ((m && m.its) || []).filter(i => i && typeof i.f === 'string' && i.q > 0 && blFood(i.f));
function blfRecents() { return []; }
function blfReuseHTML() {
  if (blfItems().length) return '';
  const sv = alSaved().filter(m => alUsable(m).length).slice(0, 4); if (!sv.length) return '';
  const nm = m => `${esc((blMeal(m.meal) || { short: 'Refeição' }).short)} · ${blfDay(m.date)}`;
  return `<p class="blf-cap">Reutilizar uma refeição salva</p><div class="blf-sc">${sv.map(m => `<button type="button" class="blf-pill" data-bf="reuse" data-k="m:${esc(m.id)}"><i aria-hidden="true">↺</i>${nm(m)}</button>`).join('')}${alSaved().length > 4 ? '<button type="button" class="blf-pill blf-all" data-bf="svlist">Ver todas</button>' : ''}</div>`;
}
function blfQuickHTML() { const n = blfItems().length, any = alSaved().some(m => alUsable(m).length); return `${n && any ? blfLk('svlist', 'Usar refeição salva') : ''}${blfLk('newfood', 'Criar alimento', ' data-name=""')}`; }
function blfReuseItems(key) {
  const k = String(key || ''), m = k[0] === 'm' ? blMeals().find(x => x.id === k.slice(2)) : null; if (!m) return null;
  return { name: `${(blMeal(m.meal) || { name: 'Refeição' }).name} · ${blfDay(m.date)}`, src: alUsable(m).map(i => ({ f: i.f, q: i.q, ...(i.u === 'g' ? { u: 'g' } : {}) })), total: (m.its || []).length };
}
function blfReuseApply(key, mode) {
  const f = blfF(), s = blfReuseItems(key); if (!f || !s) { closeSheet(); return; }
  const gone = s.total - s.src.length; if (!s.src.length) { toast('Os alimentos desta refeição não existem mais.'); return; }
  blfSync(); const mm = blM(true); let list = blL(mm, f.meal); if (mode !== 'add') list = mm[f.meal] = [];
  s.src.forEach(i => { const u = i.u === 'g' ? 'g' : 'un', ex = list.find(x => x.f === i.f && (x.u === 'g' ? 'g' : 'un') === u); if (ex) ex.q = Math.round(((ex.q || 0) + i.q) * 100) / 100; else list.push({ f: i.f, q: i.q, ...(u === 'g' ? { u: 'g' } : {}) }); });
  blfPick.undo = null; blSave(); closeSheet(); blfRender(null);
  toast(gone ? `${s.name} copiada. ${gone} ${gone === 1 ? 'alimento não existe mais e ficou de fora' : 'alimentos não existem mais e ficaram de fora'}.` : `${s.name} copiada. Ajuste as quantidades se precisar.`);
}
function blfReuseGo(key) {
  const s = blfReuseItems(key); if (!s) { toast('Refeição não encontrada.'); return; }
  const n = blfItems().length; if (!n) { blfReuseApply(key, 'replace'); return; }
  openSheet(`<h2>${esc(s.name)}</h2><p class="hint" style="margin:0 0 12px">Sua refeição já tem ${n} ${n === 1 ? 'alimento' : 'alimentos'}. Alimentos repetidos têm as quantidades somadas. A refeição salva não muda.</p>
    <div class="stack"><button class="btn pri full" type="button" data-bf="rapply" data-k="${esc(key)}" data-mode="add">Adicionar à refeição</button><button class="btn full" type="button" data-bf="rapply" data-k="${esc(key)}" data-mode="replace">Substituir a refeição</button><button class="btn full" type="button" data-act="close">Cancelar</button></div>`);
}
const alRowHTML = m => {
  const meal = blMeal(m.meal) || { name: 'Refeição' }, n = (m.its || []).length;
  return `<div class="blf-sv"><button type="button" class="blf-svm" data-act="mlog-edit" data-id="${esc(m.id)}"><span class="blf-rn"><b>${esc(meal.name)} · ${blfDay(m.date)}, ${esc(m.time)}</b><small>${n ? n + (n === 1 ? ' alimento · ' : ' alimentos · ') : ''}${blN(m.kcal, 0)} kcal</small></span><span class="blf-svv num">${blN(m.net)}<small>g líq.</small></span></button></div>`;
};
function blfSavedSheet() {
  const sv = alSaved();
  openSheet(`<div class="blf-sh"><h2>Refeições salvas</h2>${sv.length ? `<p class="hint" style="margin:0 0 8px">Toque em uma refeição para reutilizá-la como modelo: os alimentos e quantidades são copiados e a refeição salva não muda.</p><div id="blf-svl">${sv.filter(m => alUsable(m).length).slice(0, 40).map(m => `<div class="blf-sv"><button type="button" class="blf-svm" data-bf="reuse" data-k="m:${esc(m.id)}"><span class="blf-rn"><b>${esc((blMeal(m.meal) || { name: 'Refeição' }).name)} · ${blfDay(m.date)}</b><small>${(m.its || []).length} alimentos · ${blN(m.kcal, 0)} kcal</small></span><span class="blf-svv num">${blN(m.net)}<small>g líq.</small></span></button></div>`).join('')}</div>` : '<p class="hint">Nenhuma refeição salva ainda.</p>'}<button class="btn full" type="button" data-act="close" style="margin-top:12px">Fechar</button></div>`);
}
/* ---- Passo 3: revisão ---- */
function blfStepReview() {
  const f = blfF(), items = blfItems(), is = blfIssues(items), first = is[0], n = items.length;
  const rows = items.map((it, i) => {
    const fd = blFood(it.f), x = is.find(y => y.i === i), nm = fd ? fd.name : 'Alimento removido';
    const sub = fd ? (it.q > 0 ? esc(blPortion(fd, it.q, it.u)) : 'sem quantidade') + (fd.est ? ' · <em class="blf-est">estimado</em>' : '') : 'não existe mais';
    return `<div class="blf-it${x ? ' bad' : ''}" role="listitem"><button type="button" class="blf-itm" data-bf="edit" data-i="${i}" aria-label="Editar ${esc(nm)}"><span class="blf-rn"><b>${esc(nm)}</b><small>${sub}</small></span><i class="blf-pen">${BLF_I.pen}</i></button><button type="button" class="blf-rm" data-bf="rm" data-i="${i}" aria-label="Remover ${esc(nm)}">${BLF_I.x}</button></div>`;
  }).join('');
  const warn = first ? `<div class="blf-warn" role="alert"><span>${esc(first.msg)}${is.length > 1 ? ` <em>+${is.length - 1}</em>` : ''}</span><button type="button" class="blf-lk" data-bf="fix" data-i="${first.i}">${first.k === 'food' ? 'Completar' : first.k === 'gone' ? 'Remover' : 'Informar'}</button></div>` : '';
  return `<div class="blf-scr blf-focus">${blfHead('review')}<h2 class="blf-t">Está tudo certo?</h2>
    <div id="blf-sum">${blfSummaryHTML()}</div>
    <p class="blf-cap">Toque em um item para ajustar</p><div class="blf-rv" role="list">${rows}</div>${blfUndoHTML()}
    ${warn}${blfCta('Ver resultado', { dis: !!is.length || !n })}</div>`;
}
/* ---- Passo 4: resultado: composição consolidada e salvar ---- */
function blfStepResult() {
  const f = blfF(), items = blfItems(), t = blSum(f.meal), mn = blMeal(f.meal), now = new Date(), tm = f.date === isoDate(now) ? HM(now.getTime()) : '12:00', bad = !items.length || !t.rows.length || t.inv > 0;
  return `<div class="blf-scr blf-focus blf-res">${blfHead('result')}<h2 class="blf-t">Composição da refeição</h2>
    <p class="hint" style="margin:0 0 10px">${esc(mn.name)} · ${blfDay(f.date)} · ${items.length} ${items.length === 1 ? 'alimento' : 'alimentos'}</p>
    <section class="blf-nu" aria-label="Composição nutricional da refeição">${blSumCompact(t, null)}</section>
    ${bad ? '<p class="blf-smw" role="alert">Há alimentos sem quantidade válida. Volte à revisão para corrigir antes de salvar.</p>' : ''}
    <div class="field" style="margin-top:14px"><label class="fl" for="al-tm">Horário da refeição</label><input class="in" type="time" id="al-tm" value="${tm}"></div>
    <p class="err" id="al-err" role="alert"></p>
    <p class="hint" style="margin:6px 0 0">A refeição salva fica em Alimentos e também aparece no Histórico, como registro nutricional.</p>
    ${blfCta('Salvar refeição', { act: 'save', dis: bad, link: blfLk('toreview', 'Voltar à revisão') })}</div>`;
}
function alSaveRefeicao() {
  const f = blfF(); if (!f) return; blfSync(); const err = m => { const e = $('#al-err'); if (e) e.textContent = m; };
  const t = blSum(f.meal); if (!t.rows.length || t.inv) return err('Há alimentos sem quantidade válida. Corrija antes de salvar.');
  const tm = ($('#al-tm') || {}).value; if (!/^\d{2}:\d{2}$/.test(tm || '')) return err('Informe o horário da refeição.');
  const ts = mkTs(f.date, tm); if (ts > Date.now() + 60000) return err('O horário não pode estar no futuro.');
  const its = (blM()[f.meal] || []).map(mcLogItem).filter(Boolean);
  const rec = { id: uid(), ts, date: f.date, time: tm, meal: f.meal, net: t.net, carb: t.carb, ...blRecFib(t), prot: t.prot, fat: t.fat, kcal: t.kcal, ui: null, calcTs: null, ex: null, adj: null, rnd: null, ratio: null, ...(its.length ? { its } : {}) };
  blMeals().push(rec); blM(true)[f.meal] = [];
  S.blUi.lastSaved = { id: rec.id, until: Date.now() + 90000 }; S.blUi.flow = null; blfPick = blfPickNew(); blSave(); blfRender(null, true);
  toast('Refeição salva. Ela também está no Histórico.');
}
/* ---- Entrada e áreas ---- */
function blfHome() {
  const U = S.blUi, f = blfGuard(), act = f && f.meal && f.step !== 'meal' ? f : null, n = act ? blfItems().length : 0, sv = alSaved();
  const ls = U.lastSaved && U.lastSaved.until > Date.now() && blMeals().some(m => m.id === U.lastSaved.id) ? U.lastSaved : null;
  const title = act ? 'Refeição em andamento' : 'Diário de refeições', sub = act ? `${esc(blMeal(act.meal).name)} · ${n} ${n === 1 ? 'alimento' : 'alimentos'} · ${BLF_LBL[act.step]}` : 'Monte a refeição, confira a composição nutricional e salve. Cada refeição salva também aparece no Histórico.';
  return `<div class="blf-scr blf-home">
    <div class="blf-hero"><span class="blf-mark">${BLF_I.drop}</span><h2 class="blf-h">${title}</h2><p class="blf-p">${sub}</p></div>
    <div class="blf-acts"><button type="button" class="btn pri full blf-big" data-bf="${act ? 'resume' : 'new'}">${act ? 'Continuar refeição' : 'Nova refeição'}</button>
      ${act ? `<div class="blf-two">${blfLk('new', 'Começar outra')}${blfLk('discard', 'Descartar')}</div>` : ''}</div>
    ${ls ? `<div class="blf-ok" role="status"><span>${BLF_I.ck}Refeição salva · também está no Histórico</span><span class="blf-lks">${blfLk('undo', 'Desfazer')}</span></div>` : ''}
    <p class="blf-cap" style="margin-top:18px">Refeições salvas${sv.length ? ' · ' + sv.length : ''}</p>
    ${sv.length ? `<div>${sv.slice(0, 3).map(alRowHTML).join('')}</div>` : '<p class="hint" style="margin:0">Nenhuma refeição salva ainda. Monte a primeira.</p>'}
    <nav class="blf-foot" aria-label="Outras áreas de Alimentos">${sv.length > 3 ? `<button type="button" data-bf="area" data-area="salvas">Ver todas as refeições salvas${BLF_I.chev}</button>` : ''}<button type="button" data-bf="area" data-area="biblioteca">Biblioteca de alimentos${BLF_I.chev}</button></nav></div>`;
}
function blfSub(area) {
  const body = area === 'salvas' ? `<div>${alSaved().map(alRowHTML).join('') || '<p class="hint">Nenhuma refeição salva ainda.</p>'}</div>` : `<div class="bl-pub">${blFoodsView()}</div>`;
  return `<div class="blf-sub"><header class="blf-hd2"><button type="button" class="blf-ic" data-bf="up" aria-label="Voltar">${BLF_I.back}</button><h2>${area === 'salvas' ? 'Refeições salvas' : 'Biblioteca de alimentos'}</h2></header><div class="blf-body">${body}</div></div>`;
}
function blfInner() {
  const U = S.blUi; if (U.area) return blfSub(U.area);
  const f = blfGuard(); if (!f || f.home) return blfHome();
  return { meal: blfStepMeal, foods: blfStepFoods, review: blfStepReview, result: blfStepResult }[f.step]();
}
VIEWS.bolus = () => `<div id="bl" class="blf">${blfInner()}</div>`;
function blfRender(dir, full) {
  const r = $('#bl'); if (!r || S.route !== 'bolus' || full || S.blUi.area) { render(); window.scrollTo(0, 0); return; }
  r.innerHTML = blfInner(); const s = r.firstElementChild; if (s && dir) s.classList.add(dir === 'b' ? 'blf-bk' : 'blf-fw');
  window.scrollTo(0, 0); const fi = blfPick.focus; blfPick.focus = null;
  if (fi != null) { const a = r.querySelector('#blf-q-' + fi); if (a) setTimeout(() => { try { a.scrollIntoView({ block: 'center' }); a.focus({ preventScroll: true }); a.select && a.select(); } catch (e) { } }, 80); }
}
function blfStep(step, dir) { const f = blfF(); if (!f) return; f.step = step; blfPick.undo = null; blfRender(dir || 'f'); }
/* ---- Histórico e detalhe: o mesmo registro nutricional (sem insulina, cálculo ou aplicação) ---- */
function alLegacyApp(m) { const a = m && m.app; return a && a.st === 'sim' ? blAppTag(m) : a && a.st === 'nao' ? blAppTag(m) : ''; } /* registros antigos com aplicação informada continuam visíveis; nada novo é criado */
function mealLogForm(m) {
  if (!m) return '';
  const meal = blMeal(m.meal) || { name: 'Refeição' }, its = m.its || [], now = new Date(), t = { carb: m.carb, fiber: m.fiber, fpar: m.fpar, net: m.net, prot: m.prot, fat: m.fat, kcal: m.kcal, est: false, rows: [], inv: 0, gone: 0 };
  return `<h2>${esc(meal.name)}</h2><p class="hint" style="margin:0 0 10px">${blfDay(m.date)}, ${fmtDate(m.date)} às ${esc(m.time)} · Registro nutricional. É o mesmo registro de Alimentos e do Histórico.</p>
    ${blSumCompact(t, null)}
    <p class="blf-cap" style="margin-top:14px">Alimentos e quantidades</p>
    ${its.length ? `<ul class="mc-ul">${its.map(i => `<li><span>${esc(flLogName(i) || 'Alimento')}</span><b class="num">${esc((blfFmtQ(i.q) || '0') + ' ' + (i.ul || 'g'))}</b></li>`).join('')}</ul>` : '<p class="hint" style="margin:0">Este registro guarda só os totais.</p>'}
    ${alLegacyApp(m) ? `<p class="hint" style="margin:10px 0 0">${alLegacyApp(m)}</p>` : ''}
    <form id="mlog-form" data-id="${esc(m.id)}" novalidate><details class="mc-det" style="margin-top:12px"><summary>Editar data e horário</summary><div class="form-grid" style="margin-top:8px"><div class="field"><label class="fl" for="ml-dt">Data</label><input class="in" type="date" id="ml-dt" value="${m.date}" max="${isoDate(now)}"></div><div class="field"><label class="fl" for="ml-tm">Horário</label><input class="in" type="time" id="ml-tm" value="${esc(m.time)}"></div></div><button class="btn full" type="submit" style="margin-top:8px">Salvar data e horário</button></details>
    <p class="err" id="mlog-err" role="alert"></p><div class="stack" style="margin-top:10px">${alUsable(m).length ? `<button class="btn pri full" type="button" data-bf="svuse" data-id="${esc(m.id)}">Usar como modelo</button>` : ''}<button class="btn full" type="button" data-act="mlog-del-ask" data-id="${esc(m.id)}">Excluir refeição</button><button class="btn full" type="button" data-act="close">Fechar</button></div></form>`;
}
document.addEventListener('submit', e => {
  if (e.target.id !== 'mlog-form') return; e.preventDefault();
  const m = blMeals().find(x => x.id === e.target.dataset.id); if (!m) { closeSheet(); return; }
  const dt = $('#ml-dt').value, tm = $('#ml-tm').value, err = s => { $('#mlog-err').textContent = s; };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dt)) return err('Informe a data da refeição.');
  if (!/^\d{2}:\d{2}$/.test(tm)) return err('Informe o horário da refeição.');
  const ts = mkTs(dt, tm); if (ts > Date.now() + 60000) return err('O horário não pode estar no futuro.');
  m.date = dt; m.time = tm; m.ts = ts; blSave(); closeSheet(); render(); toast('Registro atualizado.'); /* só data e horário; composição e alimentos não mudam */
});
/* ---- ações do montador ---- */
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-bf]'); if (!b) return; const a = b.dataset.bf, U = S.blUi, f = blfF();
  if (a === 'area') { U.area = b.dataset.area || null; blfRender(null, true); return; }
  if (a === 'up') { U.area = null; blfRender(null, true); return; }
  if (a === 'new') { const prev = f && f.meal && f.step !== 'meal' ? { ...f } : null; U.area = null; U.flow = { step: 'meal', meal: null, date: blToday(), idx: 0, ret: null, home: false }; blfPrev = prev; blfRender('f', true); return; }
  if (a === 'resume') { if (f) { f.home = false; blfRender('f', true); } return; }
  if (a === 'discard') { if (b.dataset.sure) { U.flow = null; blfRender(null, true); } else { b.dataset.sure = '1'; b.textContent = 'Toque para descartar'; b.classList.add('warn'); } return; }
  if (a === 'undo') { const ls = U.lastSaved; if (ls && !(ls.until > Date.now())) { U.lastSaved = null; toast('O prazo para desfazer acabou. Exclua a refeição pelo Histórico ou pela lista.'); blfRender(null, true); return; } if (ls) { S.bl.meals = blMeals().filter(x => x.id !== ls.id); U.lastSaved = null; blSave(); toast('Refeição desfeita.'); blfRender(null, true); } return; }
  if (a === 'svuse') { const m = blMeals().find(x => x.id === b.dataset.id), its = alUsable(m); if (!m || !its.length) { toast('Os alimentos desta refeição não existem mais.'); return; } const gone = (m.its || []).length - its.length, d = blToday(); closeSheet(); blfStart(m.meal, d); blM(true)[m.meal] = its.map(i => ({ f: i.f, q: i.q, ...(i.u === 'g' ? { u: 'g' } : {}) })); blSave(); if (S.route !== 'bolus') go('bolus'); else blfRender('f', true); toast(gone ? `Refeição copiada. ${gone} ${gone === 1 ? 'alimento não existe mais e ficou de fora' : 'alimentos não existem mais e ficaram de fora'}.` : 'Refeição copiada. A refeição salva não mudou: ajuste e salve como nova.'); return; }
  if (!f && a !== 'dsave') { if (a === 'svlist') { blfSavedSheet(); } return; }
  if (a === 'exit') { if (f.meal && f.step !== 'meal') f.home = true; else blfCancelNew(); blfRender(null, true); return; }
  if (a === 'back') {
    if (f.step === 'meal') { blfCancelNew(); blfRender('b', true); return; }
    if (f.step === 'foods') { if (blfItems().length) { f.home = true; blfRender(null, true); } else blfStep('meal', 'b'); return; }
    if (f.step === 'review') { blfStep('foods', 'b'); return; }
    if (f.step === 'result') { blfStep('review', 'b'); return; }
  }
  if (a === 'dsheet') { openSheet(`<h2>Em que dia foi?</h2><div class="field"><label class="fl" for="blf-d">Dia da refeição</label><input class="in" type="date" id="blf-d" value="${f.date}" max="${blToday()}"></div><div class="stack" style="margin-top:12px"><button class="btn pri full" type="button" data-bf="dsave">Usar este dia</button><button class="btn full" type="button" data-act="close">Cancelar</button></div>`); return; }
  if (a === 'dsave') { const v = ($('#blf-d') || {}).value; if (!BLF_ISO.test(v) || v > blToday()) { toast('Escolha um dia válido, até hoje.'); return; } if (f) f.date = v; closeSheet(); blfRender(null, true); return; }
  if (a === 'pick') { blfPrev = null; blfStart(b.dataset.meal, f.date); blfRender('f'); return; }
  if (a === 'sclose') { blfSearchEnd(); return; }
  if (a === 'fopen' || a === 'newfood') blfSearchEnd();
  if (a === 'fopen') { let fid = b.dataset.food; if (fid.indexOf('cat:') === 0) { fid = flPromote(fid.slice(4), true); if (!fid) return; } blfFoodSheet(fid, b.dataset.i != null ? +b.dataset.i : -1); return; }
  if (a === 'fcat') { blfPick.cat = b.dataset.cat || ''; blfZoneRefresh(); return; }
  if (a === 'sunit') { const fd = blFood(blfPick.id), inp = $('#blf-sq'); if (!fd || !inp || !(fd.gpu > 0)) return; const toG = b.dataset.u === 'g'; if (toG === blfPick.g) return; const v = blNumV(String(inp.value).trim()); if (v > 0) inp.value = blfFmtQ(Math.round((toG ? v * fd.gpu : v / fd.gpu) * 100) / 100); blfPick.g = toG; const u = $('#blf-su'); if (u) u.textContent = toG ? 'g' : (fd.unit || 'un'); document.querySelectorAll('.blf-sh [data-bf="sunit"]').forEach(x => x.setAttribute('aria-pressed', (x.dataset.u === 'g') === toG)); blfSheetRead(); return; }
  if (a === 'sqchip') { const inp = $('#blf-sq'); if (inp) { inp.value = blfFmtQ(+b.dataset.v); blfSheetRead(); } return; }
  if (a === 'sfav') { const fd = blFood(blfPick.id); if (fd) { fd.fav = !fd.fav; blSave(); b.classList.toggle('on', !!fd.fav); b.textContent = fd.fav ? '★' : '☆'; b.setAttribute('aria-pressed', !!fd.fav); b.setAttribute('aria-label', fd.fav ? 'Remover dos favoritos' : 'Marcar como favorito'); blfAfterChange(); } return; }
  if (a === 'sadd') { const r = blfSheetRead(), fd = blFood(blfPick.id); if (!r.ok || !fd) return; const had = blfItems().some(i => i.f === fd.id); blfPutQty(f.meal, fd.id, r.v, r.g, blfPick.i); blfPick.undo = null; closeSheet(); if (!had) { blfPick.q = ''; const q = $('#blf-s'); if (q) q.value = ''; } blfAfterChange(); toast(had ? `${fd.name} atualizado.` : `${fd.name} adicionado.`); return; }
  if (a === 'srm') { const list = blfItemsW(), i = list[blfPick.i] && list[blfPick.i].f === blfPick.id ? blfPick.i : list.findIndex(x => x.f === blfPick.id); if (i >= 0) { const fd = blFood(blfPick.id); blfPick.undo = { it: blClone(list[i]), i, name: fd ? fd.name : 'Alimento' }; list.splice(i, 1); blSave(); } closeSheet(); blfAfterChange(); return; }
  if (a === 'newfood') { blfNewSheet(b.dataset.name || ''); return; }
  if (a === 'edit') { blfPick.focus = +b.dataset.i; blfStep('foods', 'b'); return; }
  if (a === 'rm') {
    const i = +b.dataset.i, list = blfItemsW(), it = list[i]; if (!it) return; const fd = blFood(it.f), un = { it: blClone(it), i, name: fd ? fd.name : 'Alimento' };
    list.splice(i, 1); blSave();
    if (f.step === 'foods') { blfPick.undo = un; blfAfterChange(); } else if (!list.length) { blfStep('foods', 'b'); blfPick.undo = un; blfRender(null); } else { blfPick.undo = un; blfRender(null); }
    return;
  }
  if (a === 'uundo') { const u = blfPick.undo; if (u) { const list = blfItemsW(); list.splice(Math.min(u.i, list.length), 0, u.it); blfPick.undo = null; blSave(); if (f.step === 'foods') blfAfterChange(); else blfRender(null); } return; }
  if (a === 'svlist') { blfSavedSheet(); return; }
  if (a === 'reuse') { blfReuseGo(b.dataset.k); return; }
  if (a === 'rapply') { blfReuseApply(b.dataset.k, b.dataset.mode); return; }
  if (a === 'fix') {
    const is = blfIssues(blfItems()), x = is.find(y => y.i === +b.dataset.i); if (!x) return;
    if (x.k === 'gone') { blfItemsW().splice(x.i, 1); blSave(); blfRender(null); } else if (x.k === 'qty') { blfPick.focus = x.i; blfStep('foods', 'b'); }
    else { U.fopen = U.fopen || {}; U.fedit = U.fedit || {}; U.fopen[x.id] = U.fedit[x.id] = true; U.ff = 'todos'; U.fq = ''; const fd = blFood(x.id); (U.go = U.go || {})[fd && fd.fav ? 'fav' : fd ? blGrpOf(fd) : 'outros'] = true; U.area = 'biblioteca'; blfRender(null, true); }
    return;
  }
  if (a === 'next') {
    const items = blfItems();
    if (f.step === 'foods') { if (!items.length) return; blfStep('review', 'f'); return; }
    if (f.step === 'review') { if (!items.length || blfIssues(items).length) return; blfStep('result', 'f'); return; }
    return;
  }
  if (a === 'toreview') { blfStep('review', 'b'); return; }
  if (a === 'save') { alSaveRefeicao(); return; }
});
document.addEventListener('input', e => {
  const t = e.target; if (!t || !t.dataset) return;
  if (t.dataset.bfRi !== undefined) { blfRowRead(+t.dataset.bfRi, t); return; }
  if (t.dataset.bfSq) { blfSheetRead(); return; }
  if (t.dataset.bfSearch) { blfPick.q = t.value; blfZoneRefresh(); const z = $('#blf-zone'); if (z) z.scrollTop = 0; }
});
document.addEventListener('change', e => { const t = e.target; if (t && t.id === 'blf-n-basis') document.querySelectorAll('#blf-nf [data-nfu]').forEach(x => { x.hidden = t.value !== 'un'; }); });
document.addEventListener('keydown', e => { const t = e.target; if (e.key !== 'Enter' || !t || !t.dataset) return; if (t.dataset.bfRi !== undefined) { e.preventDefault(); t.blur(); return; } if (t.dataset.bfSq) { e.preventDefault(); const g = $('#blf-sadd'); if (g && !g.disabled) g.click(); } });
