/* ================= Biblioteca inteligente de alimentos: busca por IA (tela) =================
   Quando o alimento pesquisado não existe na biblioteca (no passo de alimentos do Bolus e na aba Alimentos), a IA já configurada no app
   (getSample → window.claude 'sample', ver native/ai-core.js e src/iastatus.js) identifica o alimento e traz a composição de 100 g.
   A pessoa confere o cartão (valores, origem e confiabilidade) e adiciona com um toque ao MESMO cadastro de sempre (S.bl.foods).
   Regras de segurança, duplicação, cache e validação: src/foodai-core.js. Nada aqui altera razão, dose ou regra de cálculo, e a IA fora do ar
   nunca impede a biblioteca ou o cálculo de bolus: só deixa de aparecer o cartão. */
const FAI = { map: {}, inflight: {}, timer: null, timerKey: '', fav: {}, chk: {}, img: undefined, photo: null };
const FAI_WAIT = 900; /* ms sem digitar antes de consultar a IA (evita um pedido por letra) */
const faiQ = () => String((document.getElementById('blf-s') || document.getElementById('bl-fs') || {}).value || '').trim();
const faiOn = () => typeof aiState === 'function' && aiState() === 'ok';
function faiEntry(key) { let e = FAI.map[key], n = 0; while (e && e.alias && n++ < 3) e = FAI.map[e.alias]; return e; }
/* resultado → estado do cartão */
function faiApply(e, res) {
  e.res = res; e.msg = '';
  e.st = res.status === 'ok' ? 'found' : res.status === 'confirmar' ? 'confirm' : 'notfood';
}
function faiFromCache(e, key) {
  const r = faiCacheGet(S.bl.fcache, key, Date.now(), e.q);
  if (r) { faiApply(e, r); return true; } return false;
}
function faiRefresh() {
  if (document.getElementById('blf-zone') && typeof blfZoneRefresh === 'function') blfZoneRefresh();
  else if (document.getElementById('bl-fai')) faiLibSync();
}
function faiSchedule(key, q) {
  if (FAI.timer && FAI.timerKey === key) return;
  clearTimeout(FAI.timer); FAI.timerKey = key;
  FAI.timer = setTimeout(() => { FAI.timer = null; FAI.timerKey = ''; const cur = faiQ(); if (cur && faiKey(cur) === key) faiRun(key, q); }, FAI_WAIT);
}
/* chamada pelas duas buscas quando NÃO há resultado local: devolve o cartão da busca inteligente ('' = usar a tela de sempre) */
function faiNoHit(q, ctx) {
  q = String(q || '').trim(); if (q.length < FAI_MINQ) return '';
  /* sinônimo regional (macaxeira → mandioca): tenta a biblioteca nutricional local antes de qualquer chamada à IA (funciona sem IA e sem internet) */
  const alt = faiAltQuery(q); if (alt && typeof flFind === 'function') { const c = flFind(alt, 8); if (c.length) return flLibHtml(c); }
  if (!faiOn()) return '';
  const key = faiKey(q); if (!key) return '';
  let e = FAI.map[key];
  if (!e) { e = FAI.map[key] = { st: 'wait', q }; faiFromCache(e, key); }
  if (e.st === 'wait') faiSchedule(key, q);
  return faiCardHTML(key, q, ctx);
}
async function faiRun(key, q, force) {
  const e = FAI.map[key] || (FAI.map[key] = { st: 'wait', q });
  if (FAI.inflight[key] || (!force && e.st !== 'wait')) return; /* pedido repetido: só um em andamento por alimento, e só se ainda estiver aguardando */
  if (!force && faiFromCache(e, key)) { faiRefresh(); return; } /* já obtido antes: sem nova consulta à IA */
  if (typeof navigator !== 'undefined' && navigator.onLine === false) { e.st = 'offline'; faiRefresh(); return; }
  FAI.inflight[key] = true;
  try {
    const sample = await getSample('busca_alimento');
    if (!sample) { e.st = 'err'; e.msg = 'A IA não está disponível agora. Cadastre o alimento à mão.'; return; }
    e.st = 'loading'; e.msg = ''; faiRefresh();
    const raw = await sample.json(faiPrompt(q, typeof blFoodHints === 'function' ? blFoodHints(q) : ''), { modelTier: 'default', userText: q });
    const res = faiValidate(raw, q);
    if (!res.ok) { e.st = 'err'; e.msg = res.msg; } /* resposta inválida nunca é guardada nem oferecida */
    else { S.bl.fcache = faiCachePut(S.bl.fcache, key, res, Date.now()); blSave(); faiApply(e, res); }
  } catch (x) {
    const net = x && (x.net || x.code === 'ai_network' || x.code === 'ai_timeout');
    e.st = net ? 'offline' : 'err'; e.msg = net ? '' : (typeof blAiErr === 'function' ? blAiErr(x) : 'Falha ao consultar a IA. Tente de novo.');
  } finally { delete FAI.inflight[key]; faiRefresh(); }
}

/* ---- tela ---- */
const FAI_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>';
const faiManual = (q, ctx) => `<button type="button" class="blf-lk fai-lk" data-fai="manual" data-ctx="${ctx}" data-name="${esc(q.slice(0, 60))}">Cadastrar à mão</button>`;
function faiRows(res) {
  const v = res.vals, net = Math.max(0, v.carb - v.fiber), t = (l, x, u, c) => `<div${c ? ` class="${c}"` : ''}><dt>${l}</dt><dd class="num">${x}<small>${u}</small></dd></div>`, cnt = 5 + (v.sat != null ? 1 : 0) + (v.sug != null ? 1 : 0) + (v.na != null ? 1 : 0);
  return `<div class="fai-net"><span class="fai-nl"><b>Carboidratos líquidos</b><small>carboidratos totais − fibras (base do bolus)</small></span><span class="fai-nv num">${blN(net)}<small>g</small></span></div>
    <dl class="fai-g">${t('Carboidratos totais', blN(v.carb), 'g')}${t('Fibras', blN(v.fiber), 'g')}${t('Proteínas', blN(v.prot), 'g')}${t('Gorduras', blN(v.fat), 'g')}${v.sat != null ? t('Gordura saturada', blN(v.sat), 'g') : ''}${v.sug != null ? t('Açúcares', blN(v.sug), 'g') : ''}${v.na != null ? t('Sódio', blN(v.na, 0), 'mg') : ''}${t('Calorias', blN(v.kcal, 0), 'kcal', cnt % 2 ? 'wide' : '')}</dl>`;
}
function faiCardHTML(key, q, ctx) {
  const e = faiEntry(key); if (!e) return '';
  const qh = esc(q.slice(0, 60)), man = faiManual(q, ctx), retry = `<button type="button" class="btn sm" data-fai="retry" data-key="${esc(key)}" data-ctx="${ctx}">Tentar de novo</button>`;
  if (e.st === 'wait' || e.st === 'loading') return `<div class="fai fai-load" role="status" aria-live="polite" aria-busy="true"><p class="fai-st"><span class="fai-pulse" aria-hidden="true"></span>Procurando informações nutricionais…</p><p class="fai-sub">“${qh}” não está na sua biblioteca. A IA está identificando o alimento.</p><div class="fai-sk" aria-hidden="true"><i></i><i></i><i></i></div>${man}</div>`;
  if (e.st === 'cancel') return `<div class="fai fai-bad" role="status"><p class="fai-st">Cadastro cancelado</p><p class="fai-sub">Nada foi salvo na sua biblioteca.</p><div class="fai-acts">${e.res ? `<button type="button" class="btn sm" data-fai="redo" data-key="${esc(key)}" data-ctx="${ctx}">Rever os dados</button>` : ''}${man}</div></div>`;
  if (e.st === 'offline') return `<div class="fai fai-bad" role="status"><p class="fai-st">Sem conexão com a internet</p><p class="fai-sub">Não deu para buscar “${qh}” agora. A biblioteca e o cálculo de bolus continuam funcionando normalmente.</p><div class="fai-acts">${retry}${man}</div></div>`;
  if (e.st === 'err') return `<div class="fai fai-bad" role="status"><p class="fai-st">Não consegui buscar este alimento</p><p class="fai-sub">${esc(e.msg || 'Tente de novo.')} A biblioteca e o cálculo de bolus continuam funcionando.</p><div class="fai-acts">${retry}${man}</div></div>`;
  if (e.st === 'notfood') return `<div class="fai fai-bad" role="status"><p class="fai-st">Não reconheci “${qh}” como alimento</p><p class="fai-sub">Confira a escrita ou cadastre à mão.</p><div class="fai-acts">${man}</div></div>`;
  if (e.st === 'confirm') return `<div class="fai" role="status" aria-live="polite"><p class="fai-st fai-q">${FAI_ICON}Qual é o preparo?</p><p class="fai-sub">“${qh}” muda bastante de valor conforme o preparo. Escolha um:</p><div class="fai-opts">${(e.res.opcoes || []).map(o => `<button type="button" class="blf-chip" data-fai="opt" data-key="${esc(key)}" data-ctx="${ctx}" data-opt="${esc(o)}">${esc(o)}</button>`).join('')}</div><div class="fai-acts">${man}</div></div>`;
  /* encontrado */
  const res = e.res, root = e.root || e.q, d = faiDupe(S.bl.foods, Object.assign({}, res, { q: root })), org = faiOrigin({ k: res.tipo === 'tabela' ? 'tabela' : res.tipo === 'fabricante' ? 'fabricante' : 'ia', ref: res.ref });
  const k = ctx === 'flow' ? 'flow' : 'lib', fid = d.food ? esc(d.food.id) : '';
  if (d.kind === 'exact') {
    const fo = d.food, c = typeof blCalc === 'function' ? blCalc({ f: fo.id, q: fo.basis === 'g' ? 100 : 1 }) : null;
    return `<div class="fai fai-dup" role="status" aria-live="polite"><p class="fai-st">Já está na sua biblioteca</p><h3 class="fai-nm">${esc(fo.name)}</h3><p class="fai-sub">“${qh}” é o mesmo alimento. Os dados cadastrados não foram alterados${c ? ` (líquidos ${blN(c.net)} g por ${fo.basis === 'g' ? '100 g' : esc(fo.unit || 'unidade')})` : ''}.</p><div class="fai-acts"><button type="button" class="btn pri full" data-fai="use" data-id="${fid}" data-ctx="${k}">${k === 'flow' ? 'Usar na refeição' : 'Ver o alimento'}</button></div></div>`;
  }
  const lv = res.lv, relTxt = FAI_CONF[res.conf] || '—', est = res.tipo === 'estimativa';
  const sim = d.kind === 'similar' ? `<div class="fai-simb" role="note"><b>Parecido já cadastrado: ${esc(d.food.name)}</b><span>Para não duplicar, use o que você já tem. Os dados dele não são alterados.</span><button type="button" class="btn sm" data-fai="use" data-id="${fid}" data-ctx="${k}">${k === 'flow' ? 'Usar “' + esc(d.food.name.slice(0, 26)) + '”' : 'Ver o alimento'}</button></div>` : '';
  const chk = `<label class="fai-fav"><input type="checkbox" data-fai-chk="${esc(key)}"${FAI.chk[key] ? ' checked' : ''}><span>Conferi estes valores com o rótulo ou a tabela</span></label><p class="fai-note">Sem esta marcação o alimento é salvo como <b>não conferido</b> e o bolus avisa sempre que ele entrar na refeição.</p>`;
  const fav = `<label class="fai-fav"><input type="checkbox" data-fai-fav="${esc(key)}"${FAI.fav[key] ? ' checked' : ''}><span>★ Marcar como favorito</span></label>`;
  return `<div class="fai fai-found" role="status" aria-live="polite">
    <p class="fai-st fai-ok">${FAI_ICON}Alimento encontrado pela IA!</p>
    <div class="fai-hd"><h3 class="fai-nm">${esc(res.nome)}</h3>${res.preparo ? `<span class="fai-chip">Preparo: ${esc(res.preparo)}</span>` : ''}${res.brand ? `<span class="fai-chip">Marca: ${esc(res.brand)}</span>` : ''}</div>
    <p class="fai-per">Valores por 100 g</p>${faiRows(res)}
    <div class="fai-meta"><div class="fai-org"><span class="fai-lbl">Origem dos dados</span><b>${esc(org)}</b>${faiItemHtml(res)}</div>
      <div class="fai-rel" data-lv="${lv}" role="img" aria-label="Confiabilidade ${relTxt}"><span class="fai-lbl">Confiabilidade</span><span class="fai-bars" aria-hidden="true"><i></i><i></i><i></i></span><b>${relTxt}</b></div></div>
    <p class="fai-note${est ? ' est' : ''}">${est ? '<b>Estimativa da IA, não é um dado oficial.</b> ' : ''}Valores informados pela IA, sem consulta ao vivo à tabela. ${est ? 'Se tiver o rótulo, use os números dele.' : 'Confira com o rótulo quando puder.'} O alimento entra na biblioteca como estimado (≈).</p>
    ${res.warn.length ? `<ul class="fai-warn">${res.warn.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}${res.obs ? `<p class="fai-obs">${esc(res.obs)}</p>` : ''}
    ${sim}${chk}${fav}
    <div class="fai-acts"><button type="button" class="btn pri full" data-fai="add" data-key="${esc(key)}" data-ctx="${k}">Adicionar à biblioteca</button>${k === 'flow' ? `<button type="button" class="btn full" data-fai="addUse" data-key="${esc(key)}" data-ctx="flow">Adicionar e usar na refeição</button>` : ''}<button type="button" class="btn full" data-fai="cancel" data-key="${esc(key)}" data-ctx="${k}">Cancelar</button></div></div>`;
}
/* aba Alimentos: o cartão aparece sob a lista quando nada na biblioteca corresponde ao que foi digitado */
function faiLibHTML() {
  const q = String((S.blUi && S.blUi.fq) || '').trim(); if (q.length < FAI_MINQ) return '';
  if (S.bl.foods.some(f => faiLocalMatch(f, q) || blNm(f.name).includes(blNm(q)))) return ''; /* existe (talvez escondido por um filtro): a IA não é acionada */
  if (typeof flFind === 'function') { const c = flFind(q, 8); if (c.length) return flLibHtml(c); } /* achou na biblioteca nutricional local: a IA não é acionada */
  return faiNoHit(q, 'lib');
}
function faiLibSync() {
  const box = document.getElementById('bl-fai'); if (!box) return;
  const h = faiLibHTML(); box.innerHTML = h;
  if (h) { const n = document.getElementById('bl-fnone'); if (n) n.hidden = true; }
}
/* todo resultado desta tela vem de fora do catálogo do GLUXO (o que existe no catálogo é mostrado antes e a IA nem é chamada).
   Guarda o que a fonte chama o item, para rastrear; o nome técnico em inglês só aparece se a pessoa pedir. Código interno não aparece. */
function faiItemHtml(res) {
  const fora = '<small>Resultado externo: não é um alimento do catálogo do GLUXO.</small>', it = String(res.item || '').trim(); if (!it) return fora;
  return fora + (res.tipo === 'tabela' && /usda/i.test(res.ref || '') ? `<details><summary>Ver o nome na fonte (em inglês)</summary><small lang="en">${esc(it)}</small></details>` : `<small>Item na fonte: ${esc(it)}</small>`);
}
/* origem e confiabilidade nos detalhes do alimento (aba Alimentos e folha de quantidade) */
function faiOriginHTML(f) {
  if (!f || !f.src) return '';
  const s = f.src, sat = f.sat != null && isFinite(f.sat) ? ` · gordura saturada ${blN(f.sat)} g/100 g` : '';
  return `<p class="bl-fu fai-orgl">Origem dos dados: ${esc(faiOrigin(s))} · confiabilidade ${esc((FAI_CONF[s.conf] || '—').toLowerCase())}${s.ts ? ' · ' + fmtDate(isoDate(new Date(s.ts))) : ''}${sat}${s.brand ? ' · marca ' + esc(s.brand) : ''}${s.sug != null && isFinite(s.sug) ? ' · açúcares ' + blN(s.sug) + ' g/100 g' : ''}${s.na != null && isFinite(s.na) ? ' · sódio ' + blN(s.na, 0) + ' mg/100 g' : ''}</p>${faiVerifyHTML(f)}`;
}
function faiSheetNote(f) {
  if (!f || !f.src || !f.est) return '';
  return `<p class="blf-estn">${esc(faiOrigin(f.src))} · confiabilidade ${esc((FAI_CONF[f.src.conf] || '—').toLowerCase())}. Valores informados pela IA, não medidos: se tiver o rótulo, ajuste o alimento em Alimentos.</p>${faiVerifyHTML(f)}`;
}
const faiHint = () => { const st = typeof aiState === 'function' ? aiState() : 'none'; return st === 'notcfg' && typeof VIEWS !== 'undefined' && VIEWS.ia ? '<button type="button" class="blf-lk" data-act="go" data-r="ia">Buscar valores com IA: configurar agora</button>' : ''; };

/* ---- ações ---- */
function faiUse(id, ctx) {
  const fo = blFood(id); if (!fo) return;
  if (ctx === 'flow') { blfPick.q = ''; const i = document.getElementById('blf-s'); if (i) i.value = ''; blfZoneRefresh(); blfFoodSheet(id); return; }
  const U = S.blUi; U.fopen = U.fopen || {}; U.fopen[id] = true; (U.go = U.go || {})[fo.fav ? 'fav' : blGrpOf(fo)] = true;
  blFoodsRefresh();
  setTimeout(() => { const el = document.querySelector('#bl-flist [data-fid="' + id + '"]'); if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 60);
}
function faiAdd(key, ctx, use) {
  const e = faiEntry(key); if (!e || e.st !== 'found' || !e.res) return;
  const res = e.res, root = e.root || e.q, d = faiDupe(S.bl.foods, Object.assign({}, res, { q: root }));
  if (d.kind === 'exact') { toast(`“${d.food.name}” já está na sua biblioteca.`); faiUse(d.food.id, ctx); return; } /* nunca duplica nem altera o cadastrado */
  let id = 'f' + Date.now().toString(36); while (blFood(id)) id += 'x';
  const fo = faiBuildFood(res, root, id, Date.now(), !!FAI.chk[key]);
  if (FAI.fav[key]) fo.fav = true;
  S.bl.foods.push(fo); blSave(); delete FAI.fav[key]; delete FAI.chk[key];
  if (ctx === 'flow' && use) { blfPick.q = ''; const i = document.getElementById('blf-s'); if (i) i.value = ''; blfZoneRefresh(); blfFoodSheet(fo.id); toast(`${fo.name} adicionado à biblioteca.`); return; }
  toast(`${fo.name} adicionado à biblioteca.`);
  if (ctx === 'flow') { blfZoneRefresh(); return; }
  const U = S.blUi; U.fopen = U.fopen || {}; U.fopen[fo.id] = true; (U.go = U.go || {})[fo.fav ? 'fav' : blGrpOf(fo)] = true;
  blFoodsRefresh();
  setTimeout(() => { const el = document.querySelector('#bl-flist [data-fid="' + fo.id + '"]'); if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 60);
}
document.addEventListener('click', ev => {
  const b = ev.target.closest && ev.target.closest('[data-fai]'); if (!b) return;
  const a = b.dataset.fai, key = b.dataset.key, ctx = b.dataset.ctx === 'flow' ? 'flow' : 'lib';
  if (a === 'retry') { const e = FAI.map[key]; if (e) { e.st = 'wait'; faiRun(key, e.q, true); } return; }
  if (a === 'opt') {
    const e = FAI.map[key]; if (!e) return;
    const q2 = `${e.q} ${b.dataset.opt}`.replace(/\\s+/g, ' ').trim().slice(0, 80), k2 = faiKey(q2);
    const t = FAI.map[k2] || (FAI.map[k2] = { st: 'wait', q: q2 });
    t.root = e.root || e.q;
    e.alias = k2;
    /* Uma opção pode já existir no mapa por uma busca anterior. Nunca deixe o toque sem retorno:
       reutiliza resultados válidos, mantém a consulta em andamento ou reinicia estados de falha/cancelamento. */
    if (FAI.inflight[k2]) { t.st = 'loading'; faiRefresh(); return; }
    if (t.st === 'found' || t.st === 'confirm' || t.st === 'notfood') { faiRefresh(); return; }
    if (t.st !== 'wait') { t.st = 'wait'; t.msg = ''; delete t.res; }
    faiRefresh();
    faiRun(k2, q2);
    return;
  }
  if (a === 'add' || a === 'addUse') { faiAdd(key, ctx, a === 'addUse'); return; }
  if (a === 'cancel') { const e = FAI.map[key]; if (e) { e.st = 'cancel'; delete FAI.fav[key]; delete FAI.chk[key]; faiRefresh(); } return; } /* nada é salvo */
  if (a === 'redo') { const e = FAI.map[key]; if (e && e.res) { e.st = 'found'; faiRefresh(); } return; }
  if (a === 'verify') { faiVerify(b); return; }
  if (a === 'photo') { faiPhotoPick(ctx); return; }
  if (a === 'pclose') { FAI.photo = null; faiPhotoPaint(); return; }
  if (a === 'psearch') { faiPhotoSearch(b.dataset.opt); return; }
  if (a === 'use') { faiUse(b.dataset.id, ctx); return; }
  if (a === 'manual') {
    const name = b.dataset.name || '';
    if (ctx === 'flow') { blfNewSheet(name); return; }
    (S.blUi.go = S.blUi.go || {}).__new = true; const g = document.getElementById('bl-newgrp'), i = document.getElementById('bl-nf-name');
    if (g) { g.open = true; g.scrollIntoView({ block: 'start', behavior: 'smooth' }); } if (i) { i.value = name; setTimeout(() => i.focus({ preventScroll: true }), 250); }
  }
});
document.addEventListener('change', ev => { const t = ev.target; if (!t || !t.dataset) return; if (t.dataset.faiFav) FAI.fav[t.dataset.faiFav] = !!t.checked; if (t.dataset.faiChk) FAI.chk[t.dataset.faiChk] = !!t.checked; });
/* Enter na busca: não espera a pausa da digitação */
document.addEventListener('keydown', ev => {
  const t = ev.target; if (ev.key !== 'Enter' || !t || (t.id !== 'blf-s' && t.id !== 'bl-fs')) return;
  const q = String(t.value || '').trim(), key = faiKey(q), e = key && FAI.map[key]; if (e && e.st === 'wait' && FAI.timerKey === key) { clearTimeout(FAI.timer); FAI.timer = null; FAI.timerKey = ''; faiRun(key, e.q); }
});

/* ---- conferência: a pessoa confirma que os valores batem com o rótulo ou a tabela (tira o aviso do bolus; os valores não mudam) ---- */
function faiVerifyHTML(f) {
  if (!faiUnverified(f)) return '';
  return `<div class="fai-vfy" role="note"><p>Valores da IA <b>ainda não conferidos</b>. O bolus avisa sempre que este alimento entrar na refeição.</p><button type="button" class="btn sm" data-fai="verify" data-id="${esc(f.id)}">Conferi com o rótulo ou a tabela</button></div>`;
}
function faiVerify(b) {
  const f = blFood(b.dataset.id); if (!f || !f.src) return; f.src.ok = 1; blSave(); /* "src" é sincronizado: a conferência vale em todos os aparelhos */
  const box = b.closest('.fai-vfy'); if (box) box.innerHTML = '<p>Conferido por você. O aviso do bolus para este alimento foi retirado.</p>';
  try { if (document.getElementById('bl-flist') && typeof blFoodsRefresh === 'function') blFoodsRefresh(); } catch (e) { }
  toast('Alimento marcado como conferido.');
}

/* ---- identificação por foto (só se a IA configurada lê imagens): diz o que parece ser, nunca valores nutricionais ---- */
const FAI_CAM = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
const FAI_GL = { cereal: 'Cereais', pao: 'Pães', amil: 'Raízes e amiláceos', leg: 'Leguminosas', verd: 'Verduras e legumes', fruta: 'Frutas', prot: 'Proteínas', lat: 'Laticínios', beb: 'Bebidas', gord: 'Gorduras', ole: 'Oleaginosas', dce: 'Doces', sopa: 'Sopas', outros: 'Outros' };
const faiPhotoOn = () => faiOn() && FAI.img !== false;
function faiPhotoBar(ctx) {
  if (faiOn() && FAI.img === undefined) setTimeout(faiProbe, 0);
  return `<div class="fai-pbar" data-ctx="${ctx}"${faiPhotoOn() ? '' : ' hidden'}><button type="button" class="blf-lk fai-lk fai-pbtn" data-fai="photo" data-ctx="${ctx}">${FAI_CAM}Identificar por foto</button><div class="fai-pres" data-ctx="${ctx}">${faiPhotoCard(ctx)}</div></div>`;
}
/* o modelo configurado lê imagens? Sem a informação do provedor, tenta mesmo assim (a recusa vira mensagem clara) */
async function faiProbe() {
  if (FAI.img !== undefined) return; FAI.img = true;
  try { const sm = await getSample('foto_alimento'), lim = sm && sm.limits ? await sm.limits() : null; if (lim && typeof lim === 'object' && !lim.images) FAI.img = false; } catch (e) { }
  document.querySelectorAll('.fai-pbar').forEach(el => { el.hidden = !faiPhotoOn(); });
}
function faiPhotoPaint() { document.querySelectorAll('.fai-pres').forEach(el => { el.innerHTML = faiPhotoCard(el.dataset.ctx); }); }
function faiPhotoPick(ctx) {
  if (!faiPhotoOn()) return;
  const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*';
  i.onchange = () => { const fl = i.files && i.files[0]; if (fl) faiPhotoRun(fl, ctx); };
  i.click();
}
async function faiPhotoRun(file, ctx) {
  const P = FAI.photo = { st: 'loading', ctx, id: Date.now() }, mine = () => FAI.photo === P;
  faiPhotoPaint();
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { P.st = 'offline'; return; }
    if (!/^image\//.test(file.type || '')) { P.st = 'err'; P.msg = 'Escolha um arquivo de imagem (JPEG, PNG ou WebP).'; return; }
    const sample = await getSample('foto_alimento'); if (!sample) { P.st = 'err'; P.msg = 'A IA não está disponível agora. Escreva o nome do alimento.'; return; }
    let lim = null; try { lim = sample.limits ? (await sample.limits()).images || null : null; } catch (e) { }
    if (lim && lim.maxInputBytes && file.size > lim.maxInputBytes) { P.st = 'err'; P.msg = 'A foto é grande demais para o modelo configurado. Tire outra foto, com menos resolução.'; return; }
    const raw = await sample.json(faiPhotoPrompt(), { modelTier: 'default', cache: false, images: [file] });
    const res = faiValidateId(raw); if (!mine()) return;
    if (!res.ok) { P.st = 'err'; P.msg = res.msg; } else if (res.status === 'nao_alimento') P.st = 'notfood';
    else { P.st = 'found'; P.res = res; P.match = faiMatchLocal(S.bl.foods, res); }
  } catch (x) {
    const net = x && (x.net || x.code === 'ai_network' || x.code === 'ai_timeout');
    if (mine()) { P.st = net ? 'offline' : 'err'; P.msg = net ? '' : (typeof blAiErr === 'function' ? blAiErr(x) : 'Falha ao consultar a IA. Tente de novo.'); }
  } finally { if (mine()) faiPhotoPaint(); }
}
function faiPhotoCard(ctx) {
  const P = FAI.photo; if (!P || P.ctx !== ctx) return '';
  const close = `<button type="button" class="blf-lk fai-lk" data-fai="pclose">Fechar</button>`;
  if (P.st === 'loading') return `<div class="fai fai-load" role="status" aria-live="polite" aria-busy="true"><p class="fai-st"><span class="fai-pulse" aria-hidden="true"></span>Identificando o alimento da foto…</p><p class="fai-sub">A foto é enviada ao provedor de IA que você configurou e não fica guardada no GLUXO.</p><div class="fai-sk" aria-hidden="true"><i></i><i></i><i></i></div></div>`;
  if (P.st === 'offline') return `<div class="fai fai-bad" role="status"><p class="fai-st">Sem conexão com a internet</p><p class="fai-sub">Não deu para identificar a foto agora. A biblioteca e o cálculo de bolus continuam funcionando normalmente.</p><div class="fai-acts">${close}</div></div>`;
  if (P.st === 'err') return `<div class="fai fai-bad" role="status"><p class="fai-st">Não consegui identificar a foto</p><p class="fai-sub">${esc(P.msg || 'Tente de novo.')} A biblioteca e o cálculo de bolus continuam funcionando.</p><div class="fai-acts">${close}</div></div>`;
  if (P.st === 'notfood') return `<div class="fai fai-bad" role="status"><p class="fai-st">Não vi um alimento na foto</p><p class="fai-sub">Tente outra foto, mais de perto, ou escreva o nome na busca.</p><div class="fai-acts">${close}</div></div>`;
  if (P.st !== 'found' || !P.res) return '';
  const r = P.res, k = ctx === 'flow' ? 'flow' : 'lib', relTxt = FAI_CONF[r.conf] || '—';
  const mt = (P.match || []).map(m => `<div class="fai-simb" role="note"><b>${m.kind === 'igual' ? 'Já está na sua biblioteca' : 'Parecido na sua biblioteca'}: ${esc(m.food.name)}</b><button type="button" class="btn sm" data-fai="use" data-id="${esc(m.food.id)}" data-ctx="${k}">${k === 'flow' ? 'Usar “' + esc(m.food.name.slice(0, 26)) + '”' : 'Ver o alimento'}</button></div>`).join('');
  const cands = r.cands.length ? `<p class="fai-sub">Também pode ser:</p><div class="fai-opts">${r.cands.map(c => `<button type="button" class="blf-chip" data-fai="psearch" data-opt="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : '';
  return `<div class="fai fai-found fai-id" role="status" aria-live="polite">
    <p class="fai-st fai-ok">${FAI_ICON}Identificação pela foto</p>
    <div class="fai-hd"><h3 class="fai-nm">${esc(r.nome)}</h3>${r.preparo ? `<span class="fai-chip">Preparo: ${esc(r.preparo)}</span>` : ''}${r.brand ? `<span class="fai-chip">Marca: ${esc(r.brand)}</span>` : ''}<span class="fai-chip">${esc(FAI_GL[r.grupo] || 'Outros')}</span></div>
    <div class="fai-rel" data-lv="${r.lv}" role="img" aria-label="Confiança ${relTxt}"><span class="fai-lbl">Confiança da identificação</span><span class="fai-bars" aria-hidden="true"><i></i><i></i><i></i></span><b>${relTxt}</b></div>
    <p class="fai-note${r.uncertain ? ' est' : ''}">${r.uncertain ? '<b>Identificação incerta.</b> A IA não tem certeza do que é. Confira antes de seguir.' : 'A IA identificou com confiança alta, mas é um palpite visual: confira.'} Não são valores nutricionais.</p>
    ${r.vari.length ? `<p class="fai-obs">Variações que mudam os valores: ${esc(r.vari.join(', '))}.</p>` : ''}${r.obs ? `<p class="fai-obs">${esc(r.obs)}</p>` : ''}
    ${mt}${cands}
    <div class="fai-acts"><button type="button" class="btn pri full" data-fai="psearch" data-opt="">Buscar valores de “${esc(r.nome.slice(0, 28))}”</button>${close}</div></div>`;
}
/* continua pelo caminho normal da busca: biblioteca local → biblioteca nutricional → IA (só se nada existir) */
function faiPhotoSearch(opt) {
  const P = FAI.photo; if (!P || !P.res) return; const q = faiIdQuery(P.res, opt || '');
  if (P.ctx === 'flow') { if (typeof blfPick === 'object') blfPick.q = q; const i = document.getElementById('blf-s'); if (i) i.value = q; if (typeof blfZoneRefresh === 'function') blfZoneRefresh(); }
  else { if (S.blUi) S.blUi.fq = q; const i = document.getElementById('bl-fs'); if (i) i.value = q; if (typeof blApplyFlt === 'function') blApplyFlt(); }
  FAI.photo = null; faiPhotoPaint();
}
