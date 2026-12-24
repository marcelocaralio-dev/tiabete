/* ================= GLUXO Bolus · assistente de montagem de refeição (Etapa 2) =================
   Substitui a antiga tela de abas. É só a camada de apresentação e de navegação: a conta continua sendo a de src/bolus.js
   (blCalc, blSum, blDoseOf, blDoseCalc, blRatioOf, blLimits, blAppRead). Nada aqui calcula dose por conta própria,
   arredonda, sugere insulina ou preenche a insulina aplicada com o resultado.
   Os alimentos da refeição em montagem ficam onde sempre ficaram: S.bl.days[data][refeição]. Assim a refeição não se perde ao navegar,
   e o resumo por dia, as refeições salvas e a IA continuam lendo a mesma lista. O que é novo (e só de interface) é o ponteiro do fluxo:
   S.blUi.flow = { step, meal, date, idx, ret, home } e os atalhos "recentes", guardados à parte (meta "bolusflow"), fora do backup.
   Passos (Etapa 3): meal → foods (montagem: lista compacta + resumo de carboidratos + busca) → review → result; o registro da aplicação (opcional) abre sobre o resultado.
   O passo antigo "qty" não existe mais: a quantidade se altera na própria lista (um flow salvo com step "qty" é lido como "foods").
   Refeição salva = modelo. Usar uma refeição salva (ou uma recente) copia alimentos e quantidades para a refeição em montagem; o modelo nunca é alterado por essa cópia.
   Os totais mostrados vêm sempre de blSum/blCalc (valores não arredondados); blN só formata na hora de exibir. */
const BLF_ORDER = ['meal', 'foods', 'qty', 'review', 'result'];
const BLF_LBL = { meal: 'Refeição', foods: 'Montagem', qty: 'Montagem', review: 'Revisão', result: 'Resultado' };
const BLF_AREAS = { dia: 'Histórico', alimentos: 'Alimentos', razao: 'Minha configuração', analise: 'Análise' };
const BLF_MAXQ = 10000;
const BLF_PG = { meal: 1, foods: 2, qty: 2, review: 3, result: 4 };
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
/* a data do fluxo manda: as funções de bolus.js (blM, blDate) leem S.blUi.date */
function blfSync() { const f = blfF(); if (f && f.date) S.blUi.date = f.date === blToday() ? null : f.date; }
const blfItems = () => { const f = blfF(); return f && f.meal ? (blM()[f.meal] || []) : []; };
const blfItemsW = () => { const f = blfF(); return blL(blM(true), f.meal); };
function blfPersist() { try { Store.put('meta', { id: 'bolusflow', value: { flow: S.blUi.flow, recent: S.blUi.recent || [] } }); } catch (e) { } }
function blfLoad(v) {
  const U = S.blUi; if (!v || typeof v !== 'object') return; const f = v.flow;
  if (f && typeof f === 'object' && BLF_ORDER.includes(f.step) && BLF_ISO.test(f.date) && (f.step === 'meal' || BL_MEALS.some(m => m.id === f.meal))) U.flow = { step: f.step === 'qty' ? 'foods' : f.step, meal: f.meal || null, date: f.date, idx: 0, ret: null, home: !!f.home, ...(typeof f.sig === 'string' ? { sig: f.sig } : {}) };
  U.recent = (Array.isArray(v.recent) ? v.recent : []).filter(r => r && BL_MEALS.some(m => m.id === r.meal) && BLF_ISO.test(r.date) && Array.isArray(r.items)).slice(0, 6)
    .map(r => ({ meal: r.meal, date: r.date, ts: +r.ts || 0, items: r.items.filter(i => i && typeof i.f === 'string' && typeof i.q === 'number' && i.q > 0).map(i => ({ f: i.f, q: i.q, ...(i.u === 'g' ? { u: 'g' } : {}) })) })).filter(r => r.items.length);
}
/* atalho "Repetir": última refeição montada de cada período (só alimentos e quantidades; nada de cálculo é guardado aqui) */
function blfRemember() {
  const f = blfF(); if (!f || !f.meal) return; const items = blfItems().filter(it => blFood(it.f) && it.q > 0).map(it => ({ f: it.f, q: it.q, ...(it.u === 'g' ? { u: 'g' } : {}) })); if (!items.length) return;
  S.blUi.recent = [{ meal: f.meal, date: f.date, ts: Date.now(), items }].concat((S.blUi.recent || []).filter(r => r.meal !== f.meal)).slice(0, 6);
}
let blfPrev = null; /* refeição que estava em andamento quando se pediu outra (só na memória) */
const blfCancelNew = () => { S.blUi.flow = blfPrev ? { ...blfPrev, home: true } : null; blfPrev = null; }; /* desistiu da nova: a que estava em andamento continua */
const blfPickNew = () => ({ q: '', cat: '', id: null, i: -1, g: false, undo: null });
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
/* razão guardada com valor que não é um número válido (1 a 200): é diferente de razão ainda não informada. Só descreve; não altera a razão */
function blfRatioCfg(id) {
  const has = v => v != null && v !== '', rp = S.bl.ratios && S.bl.ratios[id], rg = S.bl.ratio;
  const bp = has(rp) && !blValid(rp), bg = has(rg) && !blValid(rg);
  return { bad: bp || bg, bp, bg };
}
/* estado do resultado: ok | stale | off | ratio | badcfg | data | bad | empty. O número só existe em 'ok' e vem de blDoseOf (o mesmo cálculo da Etapa 1) */
function blfCalcState() {
  const f = blfF(), items = blfItems(); if (!items.length) return { k: 'empty' };
  const t = blSum(f.meal);
  if (blfStale(f, items)) return { k: 'stale', t };
  if (!blOn(f.meal)) return { k: 'off', t };
  const cd = blDoseOf(t, f.meal);
  if (cd.why === 'razao') { const cfg = blfRatioCfg(f.meal); return { k: cfg.bad ? 'badcfg' : 'ratio', t, cd, cfg }; }
  if (cd.why === 'vazia') return { k: 'empty' };
  if (cd.why === 'invalida') return { k: 'data', t, cd };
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
    ${pend ? `<div class="blf-pend"><span>${pend}</span>${blfLk('area', 'Abrir Minha configuração', ' data-area="razao"')}</div>` : ''}
    ${!act && rec.length ? `<div class="blf-rec"><span class="blf-cap">Repetir</span><div class="blf-chips">${rec.map((r, i) => `<button type="button" class="blf-chip" data-bf="rep" data-i="${(U.recent || []).indexOf(r)}">${esc(blMeal(r.meal).short)} · ${blfDay(r.date)}</button>`).join('')}</div></div>` : ''}
    ${ls ? (() => { const lm = blMeals().find(x => x.id === ls.id), has = !!blAppU(lm); return `<div class="blf-ok" role="status"><span>${BLF_I.ck}${has ? 'Cálculo e aplicação registrados' : 'Cálculo salvo · aplicação não registrada'} · ${esc(blMeal(ls.meal).short)}</span><span class="blf-lks">${has ? '' : `<button type="button" class="blf-lk" data-bf="regrec" data-id="${ls.id}">Registrar aplicação</button>`}${blfLk('undo', 'Desfazer')}</span></div>`; })() : ''}
    <nav class="blf-foot" aria-label="Outras áreas do Bolus">${Object.entries(BLF_AREAS).filter(a => a[0] !== 'analise' || blHasData()).map(a => `<button type="button" data-bf="area" data-area="${a[0]}">${a[1]}${BLF_I.chev}</button>`).join('')}</nav></div>`;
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
/* tudo abaixo da caixa de busca; refeito a cada letra digitada ou toque, sem recriar o campo (o foco não se perde) */
/* camada de etiquetas (src/foodtags.js) acima da busca por texto, que continua igual */
function blfZone() { const h = blfPick.q && typeof ftPanelHTML === 'function' ? ftPanelHTML(blfPick.q) : ''; return h + blfZoneText(); }
function blfZoneText() {
  const f = blfF(), P = blfPick, s = blNm(P.q), all = S.bl.foods, inM = {}; blfItems().forEach(i => { inM[i.f] = i; });
  if (!all.length && !s) return '<div class="blf-empty"><b>Você ainda não tem alimentos.</b><p>Crie o primeiro para montar a refeição.</p><button type="button" class="btn" data-bf="newfood" data-name="">Criar alimento</button></div>';
  const rows = l => l.map(x => blfRow(x, inM[x.id])).join('');
  if (s) {
    const lbl = {}; BL_GRP.forEach(g => { lbl[g[0]] = blNm(g[1]) + ' ' + blNm(BLF_CATS[g[0]] || ''); });
    const hit = all.filter(x => blNm(x.name).includes(s) || faiLocalMatch(x, P.q) || (lbl[blGrpOf(x)] || '').includes(s)).sort((a, b) => (blNm(b.name).startsWith(s) - blNm(a.name).startsWith(s)) || (blNm(b.name).includes(s) - blNm(a.name).includes(s)) || ((b.fav ? 1 : 0) - (a.fav ? 1 : 0)) || blfAlpha(a, b));
    const cat = typeof flFind === 'function' ? flFind(P.q, hit.length ? 8 : 15) : []; /* biblioteca nutricional local (TACO/USDA) complementa a busca; nada é copiado até o alimento ser aberto */
    if (cat.length) return `<p class="blf-cap">${hit.length + cat.length} ${hit.length + cat.length === 1 ? 'resultado' : 'resultados'}</p>` + (hit.length ? `<div class="blf-fl2">${rows(hit.slice(0, 40))}</div>` : '') + `<p class="blf-cap blf-cap2">Biblioteca nutricional</p><div class="blf-fl2">${cat.map(flRowHtml).join('')}</div>`;
    if (!hit.length) { const ai = faiNoHit(P.q.trim(), 'flow'); if (ai) return ai; /* busca inteligente (src/foodai.js); sem IA, a tela de sempre */ return `<div class="blf-empty"><b>Nenhum alimento com “${esc(P.q.trim())}”.</b><p>Você pode criá-lo agora.</p><button type="button" class="btn" data-bf="newfood" data-name="${esc(P.q.trim())}">Criar “${esc(P.q.trim().slice(0, 30))}”</button>${faiHint()}</div>`; }
    return `<p class="blf-cap">${hit.length} ${hit.length === 1 ? 'resultado' : 'resultados'}</p><div class="blf-fl2">${rows(hit.slice(0, 40))}</div>` + (hit.length > 40 ? '<p class="blf-more">Mostrando os 40 primeiros. Refine a busca.</p>' : '');
  }
  const st = blFoodStats(), pill = x => `<button type="button" class="blf-pill${inM[x.id] ? ' on' : ''}" data-bf="fopen" data-food="${esc(x.id)}">${x.fav ? '<i aria-hidden="true">★</i>' : ''}${esc(x.name)}</button>`;
  const rec = all.filter(x => st.last[x.id] > 0).sort((a, b) => st.last[b.id] - st.last[a.id]).slice(0, 8), fav = all.filter(x => x.fav).sort(blfAlpha).slice(0, 12);
  const cats = BL_GRP.filter(g => all.some(x => blGrpOf(x) === g[0])), cur = cats.some(g => g[0] === P.cat) ? P.cat : '';
  let list, head;
  if (cur) { list = all.filter(x => blGrpOf(x) === cur).sort((a, b) => ((b.fav ? 1 : 0) - (a.fav ? 1 : 0)) || blfAlpha(a, b)); head = `${esc(BL_GRP.find(g => g[0] === cur)[1])} · ${list.length}`; }
  else { list = blFreqList(f.meal).slice(0, 8); if (!list.length) list = all.slice().sort(blfAlpha).slice(0, 8); head = `Alimentos sugeridos · ${esc(blMeal(f.meal).short.toLowerCase())}`; }
  return (rec.length ? `<p class="blf-cap">Recentes</p><div class="blf-sc">${rec.map(pill).join('')}</div>` : '') + (fav.length ? `<p class="blf-cap">Favoritos</p><div class="blf-sc">${fav.map(pill).join('')}</div>` : '')
    + `<p class="blf-cap">Categorias</p><div class="blf-sc blf-cats" role="group" aria-label="Categorias">${[['', 'Sugeridos']].concat(cats.map(g => [g[0], BLF_CATS[g[0]] || g[1]])).map(c => `<button type="button" class="blf-cat${c[0] === cur ? ' on' : ''}" data-bf="fcat" data-cat="${c[0]}" aria-pressed="${c[0] === cur}">${esc(c[1])}</button>`).join('')}</div>`
    + `<p class="blf-cap blf-cap2">${head}</p><div class="blf-fl2">${rows(list)}</div>`;
}
const blfFoodsCtaTxt = n => n ? `Revisar · ${n} ${n === 1 ? 'alimento' : 'alimentos'}` : 'Escolha um alimento';
/* assinatura da refeição no momento do cálculo: alimentos, quantidades, unidade e os dados do cadastro que entram na conta (só detecta alteração; não calcula) */
const blfSig = items => JSON.stringify(items.map(i => { const fd = blFood(i.f); return [i.f, i.q, i.u || '', fd ? [fd.basis || '', fd.gpu || 0, fd.carb, fd.fiber] : null]; }));
/* resultado desatualizado: a refeição mudou depois do cálculo (no passo do resultado, sem assinatura também conta como desatualizado) */
const blfStale = (f, items) => f.step === 'result' ? f.sig !== blfSig(items) : (typeof f.sig === 'string' && f.sig !== blfSig(items));
/* ---- montagem: resumo de carboidratos, lista compacta e reaproveitamento ----
   Os números vêm de blSum/blCalc (sem arredondar); blN só formata ao exibir. Total incompleto (item sem quantidade ou sem dados) ou com
   valores estimados nunca aparece como exato: ganha o selo "parcial" ou o "≈" e um aviso curto.
   A montagem mostra só o que o cálculo usa; distribuição nutricional e fórmulas ficam no Histórico e na Análise. */
/* totais nutricionais da refeição (só na revisão): os mesmos números de blSum usados no cálculo; dado ausente aparece com "*" e total parcial com aviso */
function blfNutriHTML(t) {
  return `<section class="blf-nu" aria-label="Informações nutricionais da refeição"><p class="blf-smk">Informações nutricionais</p>${blSumCompact(t, null, { noNet: true })}</section>`;
}
/* alimentos cadastrados pela IA e ainda não conferidos: aviso sempre visível no resumo e na revisão (nunca em silêncio) */
function blfUnvHTML() {
  if (typeof faiUnverified !== 'function') return '';
  const nm = [...new Set(blfItems().map(it => blFood(it.f)).filter(fd => fd && faiUnverified(fd)).map(fd => fd.name))]; if (!nm.length) return '';
  return `<p class="blf-smw est" role="alert"><b>Dado da IA não conferido:</b> ${nm.map(esc).join(', ')}. Confira com o rótulo ou a tabela antes de aplicar a insulina.</p>`;
}
function blfSummaryHTML() {
  const f = blfF(), items = blfItems(), n = items.length; if (!n) return '';
  const t = blSum(f.meal), rows = t.rows, none = !rows.length || rows.every(r => r.inv), part = t.inv > 0;
  return `<section class="blf-sm${part ? ' part' : ''}" aria-label="Resumo da refeição"><p class="blf-smk">Carboidratos líquidos${part ? '<span class="blf-bdg">parcial</span>' : ''}</p>
    <div class="blf-smv"><span class="num">${none ? '—' : (t.est ? '≈ ' : '') + blN(t.net)}</span><small>g</small></div>
    <p class="blf-smn">${n} ${n === 1 ? 'alimento' : 'alimentos'}</p>
    ${part ? `<p class="blf-smw" role="status">Total incompleto: ${t.inv === 1 ? '1 item precisa' : t.inv + ' itens precisam'} de atenção antes do cálculo.</p>` : ''}
    ${t.est ? '<p class="blf-smw est">Inclui valores estimados: o total é aproximado.</p>' : ''}${blfUnvHTML()}</section>${f.step === 'review' ? blfNutriHTML(t) : ''}`;
}
function blfRowSub(it, fd, x) {
  if (!fd) return 'Não existe mais no cadastro';
  if (x) { const w = blCalc(it) && blCalc(it).why; return x.k === 'qty' ? 'Informe a quantidade' : w === 'unid' ? 'Falta o peso da unidade' : 'Cadastro sem carboidratos ou fibras'; }
  const eq = blfQtyLine(it, fd), c = blCalc(it), cb = c && !c.inv && isFinite(c.net) ? `<b class="blf-cn num">${blN(c.net)} g carb. líq.</b>${c.fnd ? ' · fibra não informada' : ''}` : '';
  return cb + (eq ? (cb ? ' · ' : '') + esc(eq) : '') + (fd.est ? (cb || eq ? ' · ' : '') + '<em class="blf-est">estimado</em>' : '');
}
function blfItemRow(it, i, is) {
  const fd = blFood(it.f), x = is.find(y => y.i === i), unit = fd ? (fd.basis === 'g' || it.u === 'g' ? 'g' : blUnit(fd)) : '', nm = fd ? fd.name : 'Alimento removido';
  const versao = fd && typeof flTag === 'function' ? flTag(fd, S.bl.foods) : '';
  const nomeVersao = versao ? `, ${versao}` : '';
  const name = `<b>${esc(nm)}</b><small id="blf-s-${i}">${versao ? `<span class="tag">${esc(versao)}</span> · ` : ''}${blfRowSub(it, fd, x)}</small>`;
  return `<div class="blf-li${x ? ' bad' : ''}" role="listitem"><div class="blf-lr">${fd ? `<button type="button" class="blf-rn blf-name" data-bf="fopen" data-food="${esc(fd.id)}" data-i="${i}" aria-label="Detalhes de ${esc(nm)}${esc(nomeVersao)}">${name}</button>
    <label class="blf-lq"><input class="blf-lqn num" id="blf-q-${i}" type="text" inputmode="decimal" autocomplete="off" value="${blfFmtQ(it.q)}" placeholder="0" data-bf-ri="${i}" aria-label="Quantidade de ${esc(nm)}"${x && x.k === 'qty' ? ' aria-invalid="true"' : ''}><span class="blf-lu">${esc(unit)}</span></label>` : `<div class="blf-rn">${name}</div>`}
    <button type="button" class="blf-rm" data-bf="rm" data-i="${i}" aria-label="Remover ${esc(nm)}">${BLF_I.x}</button></div>
    <p class="blf-lm" id="blf-m-${i}" role="alert"></p></div>`;
}
const blfUndoHTML = () => blfPick.undo ? `<div class="blf-ok blf-undo" role="status"><span>${esc(blfPick.undo.name)} removido</span>${blfLk('uundo', 'Desfazer')}</div>` : '';
function blfListHTML() {
  const items = blfItems(), is = blfIssues(items);
  if (!items.length) return `<div class="blf-emp"><b>Nenhum alimento ainda</b><p>Busque abaixo, escolha pelas categorias ou reutilize uma refeição.</p></div>${blfUndoHTML()}`;
  return `<p class="blf-cap">Alimentos adicionados · ${items.length}</p><div class="blf-ls" role="list">${items.map((it, i) => blfItemRow(it, i, is)).join('')}</div>${blfUndoHTML()}`;
}
/* refeições reutilizáveis: recentes (último "Repetir" de cada período) e salvas (favoritas e mais usadas primeiro), numa só fileira compacta */
function blfRecents(meal) { return (S.blUi.recent || []).map((r, i) => ({ r, i })).filter(x => x.r.items.length && x.r.items.every(it => blFood(it.f))).sort((a, b) => ((b.r.meal === meal) - (a.r.meal === meal)) || (b.r.ts - a.r.ts)); }
const blfSavedList = () => typeof mcSaved === 'function' ? mcSortList(mcSaved().filter(mcIsComp)) : [];
function blfReuseHTML() {
  if (blfItems().length) return '';
  const f = blfF(), sv = blfSavedList(), rec = blfRecents(f.meal).slice(0, 3); if (!sv.length && !rec.length) return '';
  return `<p class="blf-cap">Reutilizar</p><div class="blf-sc">${rec.map(x => `<button type="button" class="blf-pill" data-bf="reuse" data-k="r:${x.i}"><i aria-hidden="true">↺</i>${esc(blMeal(x.r.meal).short)} · ${blfDay(x.r.date)}</button>`).join('')}${sv.slice(0, 4).map(m => `<button type="button" class="blf-pill" data-bf="reuse" data-k="s:${esc(m.id)}">${m.fav ? '<i aria-hidden="true">★</i>' : ''}${esc(m.name)}</button>`).join('')}<button type="button" class="blf-pill blf-all" data-bf="svlist">Ver todas</button></div>`;
}
function blfQuickHTML() {
  const f = blfF(), n = blfItems().length, tpl = (blTpl(f.date)[f.meal] || []).filter(it => blFood(it.f)).length, any = blfSavedList().length || blfRecents(f.meal).length;
  return `${!n && tpl ? blfLk('tpl', `Usar o modelo habitual (${tpl})`) : ''}${n && any ? blfLk('svlist', 'Usar refeição salva') : ''}${blfLk('newfood', 'Criar alimento', ' data-name=""')}`;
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
/* a quantidade é lida do campo da lista e gravada no item na hora; valor inválido vira "sem quantidade" (nunca fica um número parcial) */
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
function blfStepFoods() {
  const f = blfF(), n = blfItems().length, ai = typeof aiState === 'function' && aiState() === 'ok';
  return `<div class="blf-scr blf-focus">${blfHead('foods')}<h2 class="blf-t">Sua refeição</h2>
    <p class="blf-cap blf-cap1">Adicionar alimento</p>
    <label class="blf-sb"><span class="blf-si" aria-hidden="true">${BLF_I.search}</span><input class="blf-search" id="blf-s" type="search" placeholder="Buscar alimento" aria-label="Buscar alimento" autocomplete="off" enterkeyhint="search" value="${esc(blfPick.q)}" data-bf-search="1"></label>
    ${faiPhotoBar('flow')}
    <div id="blf-list">${blfListHTML()}</div>
    <div id="blf-reuse">${blfReuseHTML()}</div>
    <div id="blf-zone">${blfZone()}</div>
    <div class="blf-quick" id="blf-quick">${blfQuickHTML()}</div>
    ${ai ? `<details class="blf-ai"${S.blUi.busy || (S.blUi.msg && S.blUi.msg[f.meal]) ? ' open' : ''}><summary>Descrever a refeição com IA</summary>${blAiBlock(f.meal)}</details>` : ''}
    ${blfCta(blfFoodsCtaTxt(n), { dis: !n })}</div>`;
}
/* ---- refeições salvas e recentes: sempre cópia de trabalho; o modelo salvo não é alterado ---- */
function blfReuseItems(key) {
  const k = String(key || ''), id = k.slice(2);
  if (k[0] === 's') { const m = mcSaved().find(x => x.id === id); return m && mcIsComp(m) ? { name: m.name, mid: m.id, src: m.items } : null; }
  if (k[0] === 'r') { const r = (S.blUi.recent || [])[+id]; return r ? { name: `${blMeal(r.meal).short} · ${blfDay(r.date)}`, src: r.items } : null; }
  return null;
}
function blfReuseApply(key, mode) {
  const f = blfF(), s = blfReuseItems(key); if (!f || !s) { closeSheet(); return; }
  const live = s.src.filter(i => i && blFood(i.f) && i.q > 0), gone = s.src.length - live.length;
  if (!live.length) { toast('Os alimentos desta refeição não existem mais.'); return; }
  blfSync(); const mm = blM(true); let list = blL(mm, f.meal); if (mode !== 'add') list = mm[f.meal] = [];
  live.forEach(i => { const u = i.u === 'g' ? 'g' : 'un', ex = list.find(x => x.f === i.f && (x.u === 'g' ? 'g' : 'un') === u); if (ex) ex.q = Math.round(((ex.q || 0) + i.q) * 100) / 100; else list.push({ f: i.f, q: i.q, ...(u === 'g' ? { u: 'g' } : {}) }); });
  const U = S.blUi; U.comp = U.comp || {};
  if (s.mid && mode !== 'add') { U.comp[f.meal] = { mid: s.mid, name: s.name, date: blDate() }; const m = mcSaved().find(x => x.id === s.mid); if (m) { m.lu = Date.now(); savedSave(); } } else delete U.comp[f.meal];
  blfPick.undo = null; blSave(); closeSheet(); blfRender(null);
  toast(gone ? `${s.name} carregada. ${gone} ${gone === 1 ? 'alimento não existe mais e ficou de fora' : 'alimentos não existem mais e ficaram de fora'}.` : `${s.name} carregada. Ajuste as quantidades se precisar.`);
}
function blfReuseGo(key) {
  const f = blfF(), s = blfReuseItems(key); if (!s) { toast('Refeição não encontrada.'); return; }
  const n = blfItems().length; if (!n) { blfReuseApply(key, 'replace'); return; }
  openSheet(`<h2>${esc(s.name)}</h2><p class="hint" style="margin:0 0 12px">Sua refeição já tem ${n} ${n === 1 ? 'alimento' : 'alimentos'}. Alimentos repetidos têm as quantidades somadas. A refeição de origem não muda.</p>
    <div class="stack"><button class="btn pri full" type="button" data-bf="rapply" data-k="${esc(key)}" data-mode="add">Adicionar à refeição</button><button class="btn full" type="button" data-bf="rapply" data-k="${esc(key)}" data-mode="replace">Substituir a refeição</button><button class="btn full" type="button" data-act="close">Cancelar</button></div>`);
}
function blfSavedSheet() {
  const f = blfF(), sv = blfSavedList(), rec = blfRecents(f ? f.meal : '').slice(0, 5), del = blfPick.sdel;
  const row = m => { const t = mcTotals(m.items), nm = esc(m.name);
    if (del === m.id) return `<div class="blf-sv del" data-n="${esc(blNm(m.name))}"><p>Excluir “${nm}”? O histórico já registrado é mantido.</p><div class="blf-two"><button type="button" class="btn sm" data-bf="sdelno">Cancelar</button><button type="button" class="btn sm danger" data-bf="sdelok" data-id="${esc(m.id)}">Excluir</button></div></div>`;
    return `<div class="blf-sv" data-n="${esc(blNm(m.name + ' ' + mcNames(m.items).join(' ')))}"><button type="button" class="blf-svm" data-bf="reuse" data-k="s:${esc(m.id)}"><span class="blf-rn"><b>${m.fav ? '★ ' : ''}${nm}</b><small>${t.n} ${t.n === 1 ? 'alimento' : 'alimentos'}</small></span><span class="blf-svv num">${mcVal(t, 'net', 1)}<small>g líq.</small></span></button><button type="button" class="blf-ib" data-bf="sedit" data-id="${esc(m.id)}" aria-label="Editar ${nm}">${BLF_I.pen}</button><button type="button" class="blf-ib" data-bf="sdel" data-id="${esc(m.id)}" aria-label="Excluir ${nm}">${BLF_I.trash}</button></div>`; };
  openSheet(`<div class="blf-sh"><h2>Refeições para reutilizar</h2>
    ${rec.length ? `<p class="blf-cap">Recentes</p>${rec.map(x => { const t = mcTotals(x.r.items); return `<div class="blf-sv"><button type="button" class="blf-svm" data-bf="reuse" data-k="r:${x.i}"><span class="blf-rn"><b>↺ ${esc(blMeal(x.r.meal).name)} · ${blfDay(x.r.date)}</b><small>${esc(mcNames(x.r.items).slice(0, 3).join(', '))}${x.r.items.length > 3 ? '…' : ''}</small></span><span class="blf-svv num">${mcVal(t, 'net', 1)}<small>g líq.</small></span></button></div>`; }).join('')}` : ''}
    <p class="blf-cap">Salvas${sv.length ? ' · ' + sv.length : ''}</p>${sv.length > 6 ? '<input class="in" type="search" id="blf-svq" placeholder="Buscar pelo nome" aria-label="Buscar refeição salva" autocomplete="off" enterkeyhint="search" style="margin-bottom:6px">' : ''}
    <div id="blf-svl">${sv.length ? sv.map(row).join('') : '<p class="hint" style="margin:0">Nenhuma refeição salva ainda. Monte a refeição e use “Salvar como refeição”.</p>'}</div><p class="hint" id="blf-svn" hidden style="margin:8px 0 0">Nenhuma refeição encontrada.</p>
    <p class="hint" style="margin:12px 0 0">Tocar numa refeição copia os alimentos para a sua refeição. Para renomear, mudar alimentos ou quantidades da refeição salva, use o lápis.</p>
    <button class="btn full" type="button" data-act="close" style="margin-top:12px">Fechar</button></div>`);
}
/* ---- folha de quantidade: nome, medida, quantidade, adicionar; nutrientes só se o usuário abrir ---- */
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
/* ---- Passo 4: revisão ---- */
function blfStepReview() {
  const f = blfF(), items = blfItems(), is = blfIssues(items), first = is[0], t = blSum(f.meal), n = items.length;
  const rows = items.map((it, i) => {
    const fd = blFood(it.f), x = is.find(y => y.i === i), nm = fd ? fd.name : 'Alimento removido';
    const sub = fd ? (it.q > 0 ? esc(blPortion(fd, it.q, it.u)) : 'sem quantidade') + (fd.est ? ' · <em class="blf-est">estimado</em>' : '') : 'não existe mais';
    return `<div class="blf-it${x ? ' bad' : ''}" role="listitem"><button type="button" class="blf-itm" data-bf="edit" data-i="${i}" aria-label="Editar ${esc(nm)}"><span class="blf-rn"><b>${esc(nm)}</b><small>${sub}</small></span><i class="blf-pen">${BLF_I.pen}</i></button><button type="button" class="blf-rm" data-bf="rm" data-i="${i}" aria-label="Remover ${esc(nm)}">${BLF_I.x}</button></div>`;
  }).join('');
  const warn = first ? `<div class="blf-warn" role="alert"><span>${esc(first.msg)}${is.length > 1 ? ` <em>+${is.length - 1}</em>` : ''}</span><button type="button" class="blf-lk" data-bf="fix" data-i="${first.i}">${first.k === 'food' ? 'Completar' : first.k === 'gone' ? 'Remover' : 'Informar'}</button></div>` : '';
  const chg = blfStale(f, items) ? '<div class="blf-pend" role="status"><span>A refeição mudou depois do cálculo anterior. O resultado anterior precisa ser atualizado: confira e calcule de novo.</span></div>' : '';
  return `<div class="blf-scr blf-focus">${blfHead('review')}<h2 class="blf-t">Está tudo certo?</h2>${chg}
    <div id="blf-sum">${blfSummaryHTML()}</div>
    <p class="blf-cap">Toque em um item para ajustar</p><div class="blf-rv" role="list">${rows}</div>${blfUndoHTML()}
    <div class="blf-quick">${blfLk('saveml', 'Salvar como refeição')}</div>${warn}
    ${blfCta('Calcular bolus', { dis: !!is.length || !n })}</div>`;
}
/* ---- Passo 5: resultado (Etapa 4) ----
   Ordem da tela: identificação da refeição → resultado em destaque → significado curto → detalhes recolhidos → ações.
   O número vem só de blDoseOf/blSum (Etapa 1), nunca é recalculado nem arredondado aqui; blXtxt só formata ao exibir.
   Sem razão, com dado inválido ou com a refeição alterada depois do cálculo, nenhum número é mostrado. */
const blfRaw = v => { let x = String(v); if (/e/i.test(x)) x = v.toFixed(20).replace(/0+$/, '').replace(/\.$/, ''); return x.replace('.', ','); }; /* valor completo, sem formatação */
function blfResHead(f) {
  const mn = blMeal(f.meal), n = blfItems().length;
  return `<header class="blr-top"><button type="button" class="blr-back" data-bf="back" aria-label="Voltar à refeição">${BLF_I.back}<span>Voltar à refeição</span></button></header>
    <div class="blr-id"><h2 class="blr-meal">${esc(mn.name)}</h2><p class="blr-when">${blfDay(f.date)} · ${n} ${n === 1 ? 'alimento' : 'alimentos'}</p></div>`;
}
const blfResBtn = (label, act, extra) => `<button type="button" class="btn pri full blf-go" id="blf-go" data-bf="${act}"${extra || ''}>${label}</button>`;
const blfResActs = (cta, links) => `<div class="blf-cta blr-cta">${cta}<div class="blr-links">${links}</div></div>`;
function blfResMsg(f, o) { /* estados sem número: etiqueta, título, explicação curta, ação principal */
  return `<div class="blf-scr blf-focus blf-res blr">${blfResHead(f)}<section class="blr-msg${o.tone ? ' ' + o.tone : ''}" role="${o.tone === 'warn' ? 'alert' : 'status'}"><p class="blr-tag">${o.tag}</p><h3 class="blr-mt">${o.title}</h3><p class="blr-mp">${o.text}</p>${o.body || ''}</section>${blfResActs(o.cta, o.links)}</div>`;
}
function blfDetailsHTML(f, items, st) { /* seção recolhida: tudo o que explica o número, sem repetir o que já está em destaque */
  const t = st.t, cd = st.cd, r = cd.ratio, ex = cd.exact, mn = blMeal(f.meal), pn = mn.name.toLowerCase(), src = blRatioSrc(f.meal), rr = blRoundRule(), lim = blLimits(f.meal, items), cfg = blfRatioCfg(f.meal);
  const row = (k, v, sub) => `<div class="blr-r"><dt>${k}</dt><dd><span class="num">${v}</span>${sub ? `<small>${sub}</small>` : ''}</dd></div>`;
  const rows = row('Carboidratos considerados', `${fn(t.net, 4)} g`, `carboidratos totais (${fn(t.carb, 4)} g) menos fibras (${blFib(t) == null ? 'não informadas' : fn(t.fiber, 4) + ' g'})${t.est ? ' · inclui valores estimados' : ''}`)
    + row('Razão utilizada', `1 Ui para ${fn(r, 4)} g`, src === 'periodo' ? `razão cadastrada para ${esc(pn)}` : `razão geral (não há razão própria para ${esc(pn)})`)
    + row('Operação matemática', `${fn(t.net, 4)} ÷ ${fn(r, 4)}`, 'carboidratos considerados ÷ gramas que 1 Ui cobre')
    + row('Resultado matemático', `${blfRaw(ex)} Ui`, 'resultado exato da divisão; é o valor guardado no cálculo')
    + row('Precisão e arredondamento', `${BL_PREC} casas decimais na tela`, rr ? `a tela só formata o valor. Você configurou a regra “${esc(blRuleTxt(rr))}”${cd.adjusted != null ? `, que dá ${fn(cd.adjusted, 3)} Ui; o resultado matemático original é mantido` : ''}` : 'a tela só formata o valor. Nenhuma regra de arredondamento está configurada, então o app não arredonda');
  const extra = lim.concat(cfg.bp ? ['A razão cadastrada para ' + pn + ' tem valor inválido: foi usada a razão geral.'] : []);
  return `<details class="blr-dt" id="blr-dt"><summary><span>Como foi calculado?</span>${BLF_I.chev}</summary><div class="blr-db"><dl class="blr-dl">${rows}</dl>
    ${extra.length ? `<div class="blr-lim"><b>Informações ausentes ou limitações</b><ul>${extra.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '<p class="blr-nt">Nenhuma informação ausente foi detectada nos dados cadastrados. Confira se as quantidades correspondem ao que você realmente comeu.</p>'}
    <p class="blr-nt">A glicemia atual não entra no cálculo.</p>
    <div class="blr-dlk"><button type="button" class="blf-lk" data-bf="area" data-area="razao">Minha configuração</button></div></div></details>`;
}
function blfStepResult() {
  const f = blfF(), st = blfCalcState(), mn = blMeal(f.meal), items = blfItems();
  const edit = blfLk('addmore', 'Editar a refeição'), end = blfLk('finish', 'Sair sem salvar');
  if (st.k === 'ok') {
    const cd = st.cd, lim = blLimits(f.meal, items), notes = [];
    if (lim.length) notes.push(lim.length === 1 ? '1 aviso sobre os dados' : lim.length + ' avisos sobre os dados');
    if (cd.rule && cd.adjusted != null) notes.push('a sua regra de arredondamento');
    return `<div class="blf-scr blf-focus blf-res blr">${blfResHead(f)}
      <section class="blr-hero" aria-label="Resultado do cálculo"><p class="blr-lbl">Resultado calculado</p><p class="blr-kind">Cálculo do app · não é uma aplicação</p><div class="blr-val" id="blr-val"><span class="num">${blXtxt(cd.exact)}</span><small>Ui</small></div></section>
      ${blfUnvHTML()}
      <p class="blr-mean">Carboidratos desta refeição divididos pela sua razão. Não é prescrição médica e não substitui o plano combinado com a sua equipe de saúde.</p>
      ${notes.length ? `<p class="blr-see">Veja nos detalhes: ${notes.join(' e ')}.</p>` : ''}
      ${blfDetailsHTML(f, items, st)}
      <section class="blr-ap" aria-label="Aplicação de insulina"><p class="blr-aps"><i aria-hidden="true"></i>Aplicação não registrada</p><p class="blr-apt">Se você aplicou insulina, registre a quantidade. É opcional.</p><button type="button" class="btn full" data-bf="regap">Registrar aplicação realizada</button></section>
      ${blfResActs(blfResBtn('Salvar cálculo no histórico', 'reg'), edit + end)}</div>`;
  }
  if (st.k === 'stale') return blfResMsg(f, { tone: 'warn', tag: 'Atualização necessária', title: 'O resultado anterior está desatualizado', text: 'A refeição foi alterada depois do cálculo. O resultado anterior não vale mais para os alimentos de agora, por isso ele não aparece. Revise a refeição para atualizar o cálculo.', cta: blfResBtn('Revisar e atualizar', 'toreview'), links: edit + end });
  if (st.k === 'off') return blfResMsg(f, { tag: 'Sem cálculo', title: 'Esta refeição está sem bolus', text: `${esc(mn.name)} está marcada sem bolus, então não há resultado para mostrar. Você ainda pode salvar a refeição no histórico.`, body: `<div class="blr-fix">${blfLk('bolon', 'Ativar o cálculo nesta refeição')}</div>`, cta: blfResBtn('Salvar refeição no histórico', 'reg'), links: edit + end });
  if (st.k === 'ratio') { /* a montagem só consulta a configuração: a razão não é digitada nem confirmada aqui, e o app nunca sugere um valor */
    const lg = blLegacy();
    return blfResMsg(f, { tag: lg ? 'Razão a confirmar' : 'Razão não configurada', title: lg ? 'A sua razão precisa ser confirmada' : 'Falta configurar a razão',
      text: lg ? 'Uma versão anterior guardou uma razão que ainda não foi confirmada por você e, por isso, não é usada. A confirmação é feita em Minha configuração.' : `Para calcular o bolus de ${esc(mn.name.toLowerCase())}, o app precisa da razão insulina/carboidrato definida pela sua equipe de saúde. Ela é configurada em Minha configuração, fora da montagem da refeição.`,
      body: '<p class="blf-hint">A refeição montada continua guardada. Depois de configurar, volte para ver o resultado.</p>',
      cta: blfResBtn('Abrir Minha configuração', 'area', ' data-area="razao"'), links: edit + end });
  }
  if (st.k === 'badcfg') {
    const c = st.cfg, who = c.bp && c.bg ? 'Os valores guardados para a razão não são válidos' : c.bp ? `O valor guardado para a razão do ${esc(mn.short.toLowerCase())} não é válido` : 'O valor guardado para a razão geral não é válido';
    return blfResMsg(f, { tone: 'warn', tag: 'Configuração inválida', title: 'A razão guardada não pode ser usada', text: `${who}, por isso o app não faz o cálculo. O valor aceito vai de 1 a 200 gramas por Ui e é definido pela sua equipe de saúde.`, cta: blfResBtn('Abrir Minha configuração', 'area', ' data-area="razao"'), links: edit + end });
  }
  if (st.k === 'data' || st.k === 'empty') {
    const is = st.k === 'data' ? blfIssues(items) : [];
    const body = is.length ? `<ul class="blr-ul">${is.slice(0, 3).map(x => `<li>${esc(x.msg)}</li>`).join('')}</ul>${is.length > 3 ? `<p class="blr-more">e mais ${is.length - 3} ${is.length - 3 === 1 ? 'item' : 'itens'}</p>` : ''}` : '';
    return blfResMsg(f, { tag: 'Dados insuficientes', title: 'A refeição ainda não tem dados suficientes', text: st.k === 'empty' ? 'A refeição está sem alimentos. Adicione o que vai comer para fazer o cálculo.' : 'Para fazer o cálculo, cada alimento precisa de quantidade e de carboidratos e fibras no cadastro.', body, cta: blfResBtn('Editar a refeição', 'addmore'), links: end });
  }
  const why = st.cd && st.cd.why ? BL_WHY[st.cd.why] : BL_WHY.invalida;
  return blfResMsg(f, { tag: 'Cálculo indisponível', title: 'Não foi possível calcular agora', text: `Motivo: ${esc(why)}.`, cta: blfResBtn('Voltar à refeição', 'toreview'), links: end });
}
/* ---- áreas secundárias: tudo o que é análise ou configuração, fora do caminho principal ---- */
function blfDayBar() {
  const d = blDate(), com = !!S.bl.days[d], isT = d === blToday(), dt = d.split('-').map(Number), wd = new Date(dt[0], dt[1] - 1, dt[2]).getDay();
  return `<div class="bl-date"><button class="btn" data-bl="prev" aria-label="Dia anterior">‹</button><input class="in" type="date" id="bl-day" value="${d}" aria-label="Escolher o dia"><button class="btn" data-bl="next" aria-label="Próximo dia">›</button></div>
    <div class="row" style="margin:10px 2px 0;gap:6px"><span class="tag">${WD[wd]} · ${fmtDate(d)}</span><span id="bl-dstat" class="tag ${com ? 'on' : ''}">${com ? 'Listas guardadas' : 'Listas não guardadas'}</span><span class="tag">${blWeekend(d) ? 'Fim de semana' : 'Dia de semana'}</span>${isT ? '' : '<button class="btn sm" data-bl="today">Ir para hoje</button>'}</div><div style="height:14px"></div>`;
}
const BLF_SAFE = 'Carboidrato líquido = carboidratos totais − fibras. A dose é calculada só com a sua razão insulina/carboidrato (configurada em Minha configuração, definida com a sua equipe de saúde). O app faz apenas esse cálculo matemático: o resultado é a divisão exata, sem arredondamento, e não confirma nenhuma aplicação (a insulina aplicada só é registrada se você informar). O app não usa a glicemia para sugerir correção de dose e não substitui a orientação da sua equipe de saúde: a quantidade a aplicar segue o plano individual e a precisão do seu dispositivo. Confira sempre o resultado antes de aplicar. Em emergência, ligue 192 (SAMU).';
const BLF_SAFE_CFG = 'Quem define estes valores é a sua equipe de saúde. O GLUXO nunca sugere, calcula ou altera uma razão sozinho e não substitui a consulta. Em emergência, ligue 192 (SAMU).';
/* cada área tem uma finalidade; o voltar sobe um nível (página interna → área → Bolus). Não há abas nem atalhos cruzados. */
function blfSub(area) {
  const U = S.blUi, page = area === 'razao' && U.cfgPage === 'learn' ? 'Entender os parâmetros' : area === 'analise' ? BLA_PAGES[U.an] : null;
  const body = area === 'razao' ? blcView() : area === 'alimentos' ? blFoodsView() : area === 'analise' ? blaView() : blhView();
  return `<div class="blf-sub"><header class="blf-hd2"><button type="button" class="blf-ic" data-bf="up" aria-label="Voltar">${BLF_I.back}</button><h2>${page || BLF_AREAS[area]}</h2></header>
    <div class="blf-body">${body}</div>${area === 'razao' ? `<p class="hint" style="margin:18px 2px 0">${BLF_SAFE_CFG}</p>` : ''}</div>`;
}
/* ---- composição ---- */
function blfInner() {
  const U = S.blUi; if (U.area) return blfSub(U.area);
  const f = blfGuard(); if (!f || f.home) return blfHome();
  return { meal: blfStepMeal, foods: blfStepFoods, review: blfStepReview, result: blfStepResult }[f.step]();
}
function viewBolus() { return `<div id="bl" class="blf">${blfInner()}</div>`; }
function blfRender(dir, full) {
  const r = $('#bl'); if (!r || S.route !== 'bolus' || full || S.blUi.area) { render(); window.scrollTo(0, 0); return; }
  r.innerHTML = blfInner(); const s = r.firstElementChild; if (s && dir) s.classList.add(dir === 'b' ? 'blf-bk' : 'blf-fw');
  window.scrollTo(0, 0); const fi = blfPick.focus; blfPick.focus = null; /* "Editar" na revisão: leva ao campo da quantidade daquele item */
  if (fi != null) { const a = r.querySelector('#blf-q-' + fi); if (a) setTimeout(() => { try { a.scrollIntoView({ block: 'center' }); a.focus({ preventScroll: true }); a.select && a.select(); } catch (e) { } }, 80); }
}
function blfStep(step, dir) { const f = blfF(); if (!f) return; f.step = step; blfPick.undo = null; blfPersist(); blfRender(dir || 'f'); }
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
const BLF_APNOTE = 'O GLUXO é uma ferramenta de apoio ao registro e ao cálculo e não substitui o seu plano individual de tratamento.';
/* Folha de registro. modo 'calc': salva só o cálculo (aplicação não registrada). modo 'app': o usuário confirma que aplicou e informa a quantidade aplicada (campo vazio, nunca preenchido com o cálculo).
   rec: id de um registro já salvo, que recebe a aplicação sem criar outro registro e sem tocar no cálculo guardado. */
function blfRegSheet(mode, rec) {
  const f = blfF(), m = rec ? blMeals().find(x => x.id === rec) : null, app = mode === 'app';
  if (rec && !m) { toast('Registro não encontrado.'); return; }
  let calcTxt = '', mealTxt = '';
  if (m) { calcTxt = blLogCalc(m) ? blLogShort(m) : ''; mealTxt = `${esc((blMeal(m.meal) || {}).name || 'Refeição')} · ${fmtDate(m.date)} · ${esc(m.time)}`; }
  else { if (!f) return; blfSync(); const t = blSum(f.meal); if (!t.rows.length || t.inv) { toast('Corrija os alimentos antes de registrar.'); return; } const cd = blOn(f.meal) && blRule(f.meal) ? blDoseOf(t, f.meal) : null; calcTxt = cd && cd.exact != null ? blXtxt(cd.exact) + ' Ui' : ''; mealTxt = `${esc(blMeal(f.meal).name)} · ${blfDay(f.date)}`; }
  const now = new Date(), tm = f && f.date === isoDate(now) ? HM(now.getTime()) : '';
  const ap = app ? blAppFields('fl', { st: 'sim', u: '', it: '', tm: '' }).replace(/^<div class="field full">[\s\S]*?<\/select><\/div>/, '') : '';
  openSheet(`<h2>${app ? 'Registrar aplicação realizada' : 'Salvar cálculo no histórico'}</h2><p class="hint" style="margin:0 0 12px">${mealTxt}</p>
    ${calcTxt ? `<div class="blr-sh"><span>Resultado calculado</span><b class="num">${esc(calcTxt)}</b><small>Não é uma aplicação e não é alterado pelo registro.</small></div>` : ''}
    <form id="blf-reg" data-mode="${app ? 'app' : 'calc'}" data-rec="${m ? m.id : ''}" novalidate><select id="fl-ap" data-apsel="fl" hidden><option value="ni"${app ? '' : ' selected'}>ni</option><option value="sim"${app ? ' selected' : ''}>sim</option></select>
    ${app ? `<label class="blr-cf"><input type="checkbox" id="blf-conf"><span>Confirmo que realizei esta aplicação de insulina.</span></label>
    <div class="form-grid" style="margin-top:12px">${ap}</div>
    <p class="hint" style="margin:8px 0 0">Informe a quantidade que você realmente aplicou. Ela pode ser diferente do resultado calculado: os dois valores ficam guardados, cada um no seu lugar.</p>` : `<p class="hint" style="margin:0 0 4px">Só o cálculo é salvo. A aplicação fica como “não registrada”; você pode registrá-la depois, se aplicou.</p>`}
    ${m ? '' : `<div class="field" style="margin-top:12px"><label class="fl" for="blf-tm">Horário da refeição</label><input class="in" type="time" id="blf-tm" value="${tm}"></div>`}
    <p class="hint" style="margin:10px 0 0">${BLF_APNOTE}</p>
    <p class="err" id="blf-reg-err" role="alert"></p><div class="stack" style="margin-top:10px"><button class="btn pri full" type="submit">${app ? (m ? 'Salvar aplicação' : 'Salvar cálculo e aplicação') : 'Salvar cálculo'}</button><button class="btn full" type="button" data-act="close">Agora não</button></div></form>`);
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-bf]'); if (!b) return; const a = b.dataset.bf, U = S.blUi, f = blfF();
  if (a === 'area') { const ar = b.dataset.area || null; if (ar) { closeSheet(); } U.area = ar; U.pend = null; U.cfgPage = null; U.an = null; U.hn = 0; if (S.route !== 'bolus') go('bolus'); else blfRender(null, true); return; }
  if (a === 'up') { if (U.area === 'razao' && U.cfgPage) U.cfgPage = null; else if (U.area === 'analise' && U.an) U.an = null; else U.area = null; U.pend = null; blfRender(null, true); return; }
  if (a === 'new') { const prev = f && f.meal && f.step !== 'meal' ? { ...f } : null; U.area = null; U.flow = { step: 'meal', meal: null, date: blToday(), idx: 0, ret: null, home: false }; blfPrev = prev; blfPersist(); blfRender('f', true); return; }
  if (a === 'resume') { if (f) { f.home = false; blfPersist(); blfRender('f', true); } return; }
  if (a === 'discard') { if (b.dataset.sure) { U.flow = null; blfPersist(); blfRender(null, true); } else { b.dataset.sure = '1'; b.textContent = 'Toque para descartar'; b.classList.add('warn'); } return; }
  if (a === 'rep') { const r = (U.recent || [])[+b.dataset.i]; if (!r) return; const its = r.items.filter(i => blFood(i.f)); if (!its.length) { toast('Os alimentos desta refeição não existem mais.'); return; } const d = blToday(); U.date = null; blM(true)[r.meal] = blClone(its); if (U.comp) delete U.comp[r.meal]; blfPick = blfPickNew(); U.flow = { step: 'foods', meal: r.meal, date: d, idx: 0, ret: null, home: false }; blSave(); blfPersist(); blfRender('f', true); return; }
  if (a === 'undo') { const ls = U.lastSaved; if (ls && !(ls.until > Date.now())) { U.lastSaved = null; toast('O prazo para desfazer acabou. Exclua o registro pelo Histórico.'); blfRender(null, true); return; } if (ls) { S.bl.meals = blMeals().filter(x => x.id !== ls.id); U.lastSaved = null; blSave(); toast('Registro desfeito.'); blfRender(null, true); } return; }
  if (a === 'regrec') { blfRegSheet('app', b.dataset.id); return; }
  if (!f && a !== 'dsave') return;
  if (a === 'exit') { if (f.meal && f.step !== 'meal') f.home = true; else blfCancelNew(); blfPersist(); blfRender(null, true); return; }
  if (a === 'back') {
    if (f.step === 'meal') { blfCancelNew(); blfPersist(); blfRender('b', true); return; }
    if (f.step === 'foods') { if (blfItems().length) { f.home = true; blfPersist(); blfRender(null, true); } else blfStep('meal', 'b'); return; } /* com alimentos na lista, voltar não leva à escolha da refeição (que recomeça a lista): a refeição fica "em andamento" */
    if (f.step === 'review') { blfStep('foods', 'b'); return; }
    if (f.step === 'result') { blfStep('review', 'b'); return; }
  }
  if (a === 'dsheet') { openSheet(`<h2>Em que dia foi?</h2><div class="field"><label class="fl" for="blf-d">Dia da refeição</label><input class="in" type="date" id="blf-d" value="${f.date}" max="${blToday()}"></div><div class="stack" style="margin-top:12px"><button class="btn pri full" type="button" data-bf="dsave">Usar este dia</button><button class="btn full" type="button" data-act="close">Cancelar</button></div>`); return; }
  if (a === 'dsave') { const v = ($('#blf-d') || {}).value; if (!BLF_ISO.test(v) || v > blToday()) { toast('Escolha um dia válido, até hoje.'); return; } if (f) f.date = v; closeSheet(); blfPersist(); blfRender(null, true); return; }
  if (a === 'pick') {
    const p = blfPrev; if (p && p.meal === b.dataset.meal && p.date === f.date && ((S.bl.days[p.date] || {})[p.meal] || []).length) { openSheet(`<h2>${esc(blMeal(p.meal).name)} em andamento</h2><p class="hint" style="margin:0 0 12px">Você já tem alimentos nesta refeição.</p><div class="stack"><button type="button" class="btn pri full" data-bf="pkeep">Continuar com eles</button><button type="button" class="btn full" data-bf="pfresh">Começar do zero</button><button type="button" class="btn full" data-act="close">Cancelar</button></div>`); return; }
    blfPrev = null; blfStart(b.dataset.meal, f.date); blfRender('f'); return;
  }
  if (a === 'pkeep' || a === 'pfresh') { const p = blfPrev; blfPrev = null; closeSheet(); if (!p) return; if (a === 'pfresh') blfStart(p.meal, p.date); else { U.flow = { ...p, home: false }; blfSync(); blfPersist(); } blfRender('f', true); return; }
  if (a === 'fopen') { let fid = b.dataset.food; if (fid.indexOf('cat:') === 0) { fid = flPromote(fid.slice(4), true); if (!fid) return; } blfFoodSheet(fid, b.dataset.i != null ? +b.dataset.i : -1); return; }
  if (a === 'fcat') { blfPick.cat = b.dataset.cat || ''; blfZoneRefresh(); return; }
  if (a === 'sunit') { const fd = blFood(blfPick.id), inp = $('#blf-sq'); if (!fd || !inp || !(fd.gpu > 0)) return; const toG = b.dataset.u === 'g'; if (toG === blfPick.g) return; const v = blNumV(String(inp.value).trim()); if (v > 0) inp.value = blfFmtQ(Math.round((toG ? v * fd.gpu : v / fd.gpu) * 100) / 100); blfPick.g = toG; const u = $('#blf-su'); if (u) u.textContent = toG ? 'g' : (fd.unit || 'un'); document.querySelectorAll('.blf-sh [data-bf="sunit"]').forEach(x => x.setAttribute('aria-pressed', (x.dataset.u === 'g') === toG)); blfSheetRead(); return; }
  if (a === 'sqchip') { const inp = $('#blf-sq'); if (inp) { inp.value = blfFmtQ(+b.dataset.v); blfSheetRead(); } return; }
  if (a === 'sfav') { const fd = blFood(blfPick.id); if (fd) { fd.fav = !fd.fav; blSave(); b.classList.toggle('on', !!fd.fav); b.textContent = fd.fav ? '★' : '☆'; b.setAttribute('aria-pressed', !!fd.fav); b.setAttribute('aria-label', fd.fav ? 'Remover dos favoritos' : 'Marcar como favorito'); blfAfterChange(); } return; }
  if (a === 'sadd') { const r = blfSheetRead(), fd = blFood(blfPick.id); if (!r.ok || !fd) return; const had = blfItems().some(i => i.f === fd.id); blfPutQty(f.meal, fd.id, r.v, r.g, blfPick.i); blfPick.undo = null; closeSheet(); if (!had) { blfPick.q = ''; const q = $('#blf-s'); if (q) q.value = ''; } /* pronto para buscar o próximo alimento */ blfAfterChange(); toast(had ? `${fd.name} atualizado.` : `${fd.name} adicionado.`); return; }
  if (a === 'srm') { const list = blfItemsW(), i = list[blfPick.i] && list[blfPick.i].f === blfPick.id ? blfPick.i : list.findIndex(x => x.f === blfPick.id); if (i >= 0) { const fd = blFood(blfPick.id); blfPick.undo = { it: blClone(list[i]), i, name: fd ? fd.name : 'Alimento' }; list.splice(i, 1); blSave(); } closeSheet(); blfAfterChange(); return; }
  if (a === 'newfood') { blfNewSheet(b.dataset.name || ''); return; }
  if (a === 'tpl') { const t = (blTpl(f.date)[f.meal] || []).filter(it => blFood(it.f)).map(it => ({ f: it.f, q: it.q, ...(it.u === 'g' ? { u: 'g' } : {}) })); if (!t.length) return; blM(true)[f.meal] = t; blSave(); blfPick.undo = null; blfRender(null); return; }
  if (a === 'edit') { blfPick.focus = +b.dataset.i; blfStep('foods', 'b'); return; }
  if (a === 'rm') {
    const i = +b.dataset.i, list = blfItemsW(), it = list[i]; if (!it) return; const fd = blFood(it.f), un = { it: blClone(it), i, name: fd ? fd.name : 'Alimento' };
    list.splice(i, 1); blSave();
    if (f.step === 'foods') { blfPick.undo = un; blfAfterChange(); } else if (!list.length) { blfStep('foods', 'b'); blfPick.undo = un; blfRender(null); } else { blfPick.undo = un; blfRender(null); }
    return;
  }
  if (a === 'uundo') { const u = blfPick.undo; if (u) { const list = blfItemsW(); list.splice(Math.min(u.i, list.length), 0, u.it); blfPick.undo = null; blSave(); if (f.step === 'foods') blfAfterChange(); else blfRender(null); } return; }
  if (a === 'addmore') { blfStep('foods', 'b'); return; }
  if (a === 'svlist') { blfPick.sdel = null; blfSavedSheet(); return; }
  if (a === 'reuse') { blfReuseGo(b.dataset.k); return; }
  if (a === 'rapply') { blfReuseApply(b.dataset.k, b.dataset.mode); return; }
  if (a === 'sedit') { closeSheet(); mcOpen(b.dataset.id); return; }
  if (a === 'sdel') { blfPick.sdel = b.dataset.id; blfSavedSheet(); return; }
  if (a === 'sdelno') { blfPick.sdel = null; blfSavedSheet(); return; }
  if (a === 'sdelok') { const id = b.dataset.id; blfPick.sdel = null; S.saved = mcSaved().filter(x => x.id !== id); if (S.blUi.comp) Object.keys(S.blUi.comp).forEach(k => { if (S.blUi.comp[k] && S.blUi.comp[k].mid === id) delete S.blUi.comp[k]; }); savedSave(); toast('Refeição excluída. O histórico já registrado foi mantido.'); blfSavedSheet(); return; }
  if (a === 'saveml') { mcOpenFromCalc(f.meal); return; }
  if (a === 'fix') {
    const is = blfIssues(blfItems()), x = is.find(y => y.i === +b.dataset.i); if (!x) return;
    if (x.k === 'gone') { blfItemsW().splice(x.i, 1); blSave(); blfRender(null); } else if (x.k === 'qty') { blfPick.focus = x.i; blfStep('foods', 'b'); }
    else { U.fopen = U.fopen || {}; U.fedit = U.fedit || {}; U.fopen[x.id] = U.fedit[x.id] = true; U.ff = 'todos'; U.fq = ''; const fd = blFood(x.id); (U.go = U.go || {})[fd && fd.fav ? 'fav' : fd ? blGrpOf(fd) : 'outros'] = true; U.area = 'alimentos'; blfRender(null, true); }
    return;
  }
  if (a === 'next') {
    const items = blfItems();
    if (f.step === 'foods') { if (!items.length) return; blfStep('review', 'f'); return; }
    if (f.step === 'review') { if (!items.length || blfIssues(items).length) return; blfRemember(); f.sig = blfSig(items); blfStep('result', 'f'); return; }
    return;
  }
  if (a === 'toreview') { blfStep('review', 'b'); return; }
  if (a === 'bolon') { S.bl.bolusOn[f.meal] = true; blSave(); blfRender(null); return; }
  if (a === 'finish') { blfRemember(); U.flow = null; blfPersist(); blfRender(null, true); return; }
  if (a === 'reg') { blfRegSheet('calc'); return; }
  if (a === 'regap') { blfRegSheet('app'); return; }
  if (a === 'apc') { const v = b.dataset.v, sel = $('#fl-ap'); if (!sel) return; sel.value = v; document.querySelectorAll('.blf-ch [data-bf="apc"]').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === v)); document.querySelectorAll('[data-apf="fl"]').forEach(x => { x.hidden = v !== 'sim'; }); return; }
});
document.addEventListener('input', e => {
  const t = e.target; if (!t || !t.dataset) return;
  if (t.dataset.bfRi !== undefined) { blfRowRead(+t.dataset.bfRi, t); return; }
  if (t.id === 'blf-svq') { const q = blNm(t.value); let n = 0; document.querySelectorAll('#blf-svl .blf-sv').forEach(c => { const v = !q || (c.dataset.n || '').includes(q); c.hidden = !v; if (v) n++; }); const e2 = $('#blf-svn'); if (e2) e2.hidden = n > 0; return; }
  if (t.dataset.bfSq) { blfSheetRead(); return; }
  if (t.dataset.bfSearch) { blfPick.q = t.value; blfZoneRefresh(); }
});
document.addEventListener('change', e => { const t = e.target; if (t && t.id === 'blf-n-basis') document.querySelectorAll('#blf-nf [data-nfu]').forEach(x => { x.hidden = t.value !== 'un'; }); });
document.addEventListener('keydown', e => { const t = e.target; if (e.key !== 'Enter' || !t || !t.dataset) return; if (t.dataset.bfRi !== undefined) { e.preventDefault(); t.blur(); return; } if (t.dataset.bfSq) { e.preventDefault(); const g = $('#blf-sadd'); if (g && !g.disabled) g.click(); } });
document.addEventListener('toggle', e => { const d = e.target; if (!d) return; if (d.id === 'blr-dt' && d.open) setTimeout(() => { try { d.scrollIntoView({ block: 'nearest' }); } catch (x) { } }, 60); }, true);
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
  const fm = e.target, app = fm.dataset.mode === 'app', rid = fm.dataset.rec, err = m => { $('#blf-reg-err').textContent = m; };
  let ar = { app: null };
  if (app) { if (!$('#blf-conf').checked) return err('Marque a confirmação de que você realizou a aplicação, ou toque em “Agora não”.'); ar = blAppRead('fl'); if (ar.err) return err(ar.err); }
  if (rid) { /* aplicação em registro já salvo: atualiza o mesmo registro; o cálculo guardado (ex, adj, rnd, ratio, calcTs) não é tocado */
    const m = blMeals().find(x => x.id === rid); if (!m) { closeSheet(); return; } if (!ar.app) return err('Informe a aplicação realizada.');
    m.app = ar.app; blSave(); closeSheet(); render(); toast('Aplicação registrada.'); return;
  }
  const f = blfF(); if (!f) { closeSheet(); return; } blfSync();
  const tm = $('#blf-tm').value, dt = f.date;
  if (!/^\d{2}:\d{2}$/.test(tm)) return err('Informe o horário da refeição.');
  const ts = mkTs(dt, tm); if (ts > Date.now() + 60000) return err('O horário não pode estar no futuro.');
  const t = blSum(f.meal); if (!t.rows.length || t.inv) return err('Há alimentos sem quantidade válida. Corrija antes de registrar.');
  const rec = blMealAdd(f.meal, dt, tm, ts, ar.app, t); blfRemember();
  S.blUi.lastSaved = { id: rec.id, meal: f.meal, until: Date.now() + 90000 }; S.blUi.flow = null; blSave(); blfPersist(); closeSheet(); blfRender(null, true);
  toast(ar.app ? 'Cálculo e aplicação registrados.' : 'Cálculo salvo. Aplicação não registrada.');
});
