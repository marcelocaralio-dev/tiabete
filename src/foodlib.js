/* ================= Biblioteca inteligente de alimentos, etapa 1: banco local, importação e busca =================
   O catálogo nutricional (TACO e USDA, gerado por scripts/import-foods.js) é instalado no banco local (store "foodlib") por uma importação
   em segundo plano, em lotes, DEPOIS da abertura do app. Depois disso tudo funciona sem internet.
   Uma só biblioteca de uso: o cálculo, os favoritos, os frequentes, o histórico e o backup continuam usando S.bl.foods. O catálogo é só a fonte de
   consulta: ao abrir um alimento dele, a cópia entra em S.bl.foods (mesma estrutura, por 100 g) e daí em diante é um alimento comum do app.
   Alimentos pessoais nunca são alterados por atualizações do catálogo (só recebem o marcador "cu"). Nada aqui altera razão, dose ou regra de cálculo. */
const FL = { st: 'idle', idx: null, byId: null, man: null, loading: null, importing: null, queue: [], msg: '' };
const FL_URL = 'foodlib/catalog.json', FL_CHUNK = 400, FL_MAN = 'foodlib-manifest', FL_QID = 'foodlib-queue';
const flYield = () => new Promise(r => setTimeout(r, 0));
async function flMeta(id) { try { const m = (await Store.all('meta')).find(x => x.id === id); return m ? m.value : null; } catch (e) { return null; } }

/* ---- importação controlada: idempotente (pode ser interrompida e retomada), sem tocar em S.bl nem em alimentos pessoais ---- */
function flImport(force) {
  if (FL.importing) return FL.importing;
  FL.importing = (async () => {
    try {
      if (!Store.persistent || !Store.metaOk) { FL.st = 'mem'; return { ok: false, code: 'sem-banco' }; }
      let j; try { const r = await fetch(FL_URL); if (!r.ok) { FL.st = 'absent'; return { ok: false, code: 'sem-arquivo' }; } j = await r.json(); } catch (e) { FL.st = 'absent'; return { ok: false, code: 'sem-arquivo' }; }
      const rd = flReadCatalog(j); if (!rd.ok) { FL.st = 'err'; FL.msg = rd.msg; return { ok: false, code: 'invalido', msg: rd.msg }; }
      const man = await flMeta(FL_MAN);
      if (!force && man && man.done && man.ver === rd.ver && man.n === rd.foods.length) { FL.man = man; FL.st = 'ok'; return { ok: true, same: true }; }
      FL.st = 'importing';
      const ex = new Map((await Store.all(FL_STORE)).map(r => [r.id, r])), now = Date.now(), plan = flUpsertPlan(ex, rd.foods, now);
      plan.upd = plan.upd.filter(r => { const e = ex.get(r.id); return !(e && e.ov > rd.ver); }); /* registro já atualizado pela nuvem (ov) nunca volta para uma versão mais antiga do arquivo instalado */
      const w = plan.add.concat(plan.upd);
      for (let i = 0; i < w.length; i += FL_CHUNK) { await Store.putMany(FL_STORE, w.slice(i, i + FL_CHUNK)); await flYield(); }
      const m = { ...rd.manifest, done: true, at: now, add: plan.add.length, upd: plan.upd.length };
      await Store.put('meta', { id: FL_MAN, value: m }); FL.man = m; FL.idx = null; FL.byId = null; FL.st = 'ok';
      return { ok: true, add: plan.add.length, upd: plan.upd.length, same: plan.same.length };
    } catch (e) { FL.st = 'err'; FL.msg = String(e && e.message || e); return { ok: false, code: 'erro', msg: FL.msg }; }
    finally { FL.importing = null; }
  })();
  return FL.importing;
}

/* ---- índice em memória: montado na primeira busca (ou no ocioso), nunca na abertura ---- */
function flEnsure() {
  if (FL.idx) return Promise.resolve(FL.idx);
  if (FL.loading) return FL.loading;
  FL.loading = (async () => {
    let all = []; try { if (Store.persistent) all = await Store.all(FL_STORE); } catch (e) { all = []; }
    FL.byId = new Map(all.map(r => [r.id, r])); FL.idx = flIndex(all); FL.loading = null; return FL.idx;
  })();
  return FL.loading;
}
function flRefreshUi() {
  try { if (document.getElementById('blf-zone') && typeof blfZoneRefresh === 'function') blfZoneRefresh(); } catch (e) { }
  try { if (typeof faiLibSync === 'function') faiLibSync(); } catch (e) { }
}
/* alimentos do catálogo que ainda não estão na biblioteca (ver flMine em foodlib-core: nada duplica e nada distinto some) */
function flFind(q, limit) {
  q = String(q || '').trim(); if (q.length < 2 || FL.st === 'absent' || FL.st === 'mem') return [];
  if (!FL.idx) { flEnsure().then(flRefreshUi); return []; }
  if (!FL.idx.length) return [];
  return flSearch(FL.idx, q, { limit: limit || 12, skip: flMine(S.bl.foods, flKey) });
}
/* linha discreta do card: preparo · até 2 características que o nome ainda não diz · fonte */
const flSrcTxt = r => [typeof FN_PREPS !== 'undefined' && FN_PREPS[r.prep]].concat((r.car || []).filter(c => !flNm(r.name).includes(flNm(c))).slice(0, 2), [r.src && r.src.ref]).filter(Boolean).join(' · ');
const flSubTxt = r => `${(S.bl.foods || []).some(f => f.cid === r.id && flModified(f)) ? 'Original · ' : ''}${r.kcal != null ? Math.round(r.kcal) + ' kcal em ' : ''}100 g · ${flSrcTxt(r)}`;
const flRowHtml = r => `<button type="button" class="blf-fr" data-bf="fopen" data-food="cat:${esc(r.id)}" aria-label="Adicionar ${esc(ftShow(r.name))}"><span class="blf-rn"><b>${esc(ftShow(r.name))}</b><small>${esc(flSubTxt(r))}</small></span><span class="blf-add" aria-hidden="true">${typeof BLF_I !== 'undefined' ? BLF_I.plus : '+'}</span></button>`;
const flLibHtml = list => `<div class="fai" role="status"><p class="fai-st">Na biblioteca nutricional</p><p class="fai-sub">Toque para trazer o alimento para a sua biblioteca.</p><div class="blf-fl2">${list.map(r => `<button type="button" class="blf-fr" data-fl-pick="${esc(r.id)}"><span class="blf-rn"><b>${esc(ftShow(r.name))}</b><small>${esc(flSubTxt(r))}</small></span></button>`).join('')}</div></div>`;

/* ---- cópia para a biblioteca do usuário: id local derivado do id da fonte, então copiar de novo nunca duplica ---- */
function flPromote(cid, byView) {
  const r = FL.byId && FL.byId.get(cid), ex = (S.bl.foods || []).find(x => x.cid === cid && (!r || flStands(x, r))); if (ex) return ex.id;
  if (!r || !flUsable(r)) return null;
  const f = flToFood(r, Date.now());
  /* id ocupado pela versão que a pessoa editou: o original ganha outro id, com o mesmo cid */
  for (let n = 1, base = f.id; blFood(f.id); n++) { const o = blFood(f.id); if (o.cid !== cid || flStands(o, r)) return o.id; f.id = base + '-o' + (n > 1 ? n : ''); }
  f.meals = []; f.pr = {}; if (byView) f.pv = 1; /* pv: copiado só por abrir; sai sozinho se nunca for usado (flPrune) */
  S.bl.foods.push(f); blSave(); return f.id;
}
/* alimento copiado só por visualização, nunca adicionado, favoritado, editado nem usado em refeição/modelo: sai da biblioteca (continua no catálogo) */
function flPrune() {
  const used = new Set(), add = l => (Array.isArray(l) ? l : []).forEach(it => { if (it && it.f) used.add(it.f); }), eachM = m => { if (m && typeof m === 'object') Object.keys(m).forEach(k => add(m[k])); };
  Object.values(S.bl.days || {}).forEach(eachM); eachM(S.bl.tpl && S.bl.tpl.sem); eachM(S.bl.tpl && S.bl.tpl.fds);
  (S.bl.meals || []).forEach(m => { if (m && Array.isArray(m.its)) m.its.forEach(i => { if (i && i.f) used.add(i.f); }); });
  const n0 = S.bl.foods.length; S.bl.foods = S.bl.foods.filter(f => !(f.cid && f.pv && !f.lu && !f.fav && !used.has(f.id) && !flModified(f) && !(f.meals && f.meals.length)));
  if (S.bl.foods.length !== n0) blSave(); return n0 - S.bl.foods.length;
}
document.addEventListener('click', ev => { const b = ev.target.closest && ev.target.closest('[data-fl-pick]'); if (!b) return; const id = flPromote(b.dataset.flPick, true); if (id && typeof faiUse === 'function') faiUse(id, 'lib'); });

/* ---- atualização do catálogo × alimentos já copiados: só marca, nunca sobrescreve ---- */
function flReconcileLib() { const look = cid => FL.byId && FL.byId.get(cid); const m = flRename(S.bl.foods, look); const n = m + flReconcile(S.bl.foods, cid => FL.byId && FL.byId.get(cid)); if (n) blSave(); return n; }

/* ---- sincronização: ver src/foodsync.js (etapa 2). Backup (cópia do que a pessoa tem) e sincronização da biblioteca são coisas distintas: o Google Drive existente continua sendo só backup. ---- */
async function flQueuePush(op, id) { FL.queue = flQueueAdd(FL.queue, op, id, Date.now()); try { await Store.put('meta', { id: FL_QID, value: FL.queue }); } catch (e) { } }
function flSyncInfo() { return { nuvem: typeof fsInfo === 'function' ? fsInfo() : null, versaoLocal: FL.man ? FL.man.ver : 0, registros: FL.man ? FL.man.n : 0, pendentes: FL.queue.length }; }

/* ---- créditos das bases (Sobre o aplicativo): só aparecem com o catálogo instalado ---- */
function flCreditsHtml(kv) {
  const f = FL.man && FL.man.fontes; if (!f) return '';
  const cr = [...new Set(Object.keys(f).map(k => f[k].cred).filter(Boolean))];
  return cr.length ? kv('Bases nutricionais', cr.map(esc).join('<br>')) : '';
}

/* ---- rotina da abertura: agenda tudo para DEPOIS de a tela estar pronta ---- */
function flSchedule() {
  const run = async () => {
    try {
      S.flQ = await flMeta(FL_QID); { let mq = flQueueClean(S.flQ); (FL.queue || []).forEach(x => { mq = flQueueAdd(mq, x.op, x.id, x.ts); }); FL.queue = mq; }
      FL.man = await flMeta(FL_MAN);
      const r = await flImport(); if (r.code === 'sem-arquivo' && !FL.man) return;
      await flEnsure();
      if (flNormLib(S.bl.foods)) blSave(); /* padroniza os nomes já cadastrados (idempotente, só o texto do nome) */
      if (S.bl.foods.some(f => f.cid)) flReconcileLib();
      flPrune();
    } catch (e) { }
    try { if (typeof fsStart === 'function') fsStart(); } catch (e) { } /* sincronização online: só depois da importação e do índice, em segundo plano */
  };
  setTimeout(() => { if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 8000 }); else run(); }, 6000);
}
if (typeof module !== 'undefined') module.exports = { FL };
