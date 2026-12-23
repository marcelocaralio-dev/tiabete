/* ================= Biblioteca inteligente de alimentos, etapa 2: sincronização online (motor do aplicativo) =================
   A biblioteca local (S.bl.foods + store "foodlib") continua sendo a única fonte de uso: pesquisa, bolus, favoritos e edição funcionam sem internet.
   Este módulo só COPIA mudanças entre o aparelho e a nuvem (Worker/D1 já usados pelo licenciamento), em segundo plano:
   - alimentos da pessoa: fila de envio (flQueue), versão por alimento (rev), cursor incremental (seq) e fusão de três vias sem perda silenciosa;
   - catálogo oficial: atualização incremental por versão; só marca os alimentos já copiados (cu), nunca sobrescreve valores nem personalizações;
   - autenticação: a mesma do licenciamento (aparelho da conta Google, segredo no cofre). Sem conta = biblioteca só neste aparelho, tudo funciona.
   Não mexe em backup, razão, dose nem regra de cálculo. O cálculo do bolus nunca espera por sincronização. */
const FS = { loaded: false, loading: null, sub: '', base: {}, seq: 0, conf: [], last: 0, cat: { ver: 0, cur: null, at: 0 }, st: 'idle', fail: 0, run: null, timer: null, stamp: {}, bad: {}, factory: null, started: false, nextTry: 0, newConf: 0 };
const FS_META = 'foodsync', FS_ARQ = 'food-arq-', FS_ONLINE = 'foodlib-online', FS_POLL = 15 * 60e3, FS_CAT_EVERY = 24 * 3600e3, FS_BACKOFF = [30e3, 120e3, 600e3, 1800e3];

/* ---- estado persistente (banco local, store "meta") ---- */
async function fsLoad() {
  if (FS.loaded) return; if (FS.loading) return FS.loading;
  if (!Store.persistent) return;   /* banco ainda não aberto: idem à sincronização de perfil */
  FS.loading = (async () => {
    try {
      const m = await flMeta(FS_META); if (m && typeof m === 'object') { FS.base = m.base && typeof m.base === 'object' ? m.base : {}; FS.seq = +m.seq || 0; FS.conf = Array.isArray(m.conf) ? m.conf.slice(-30) : []; FS.last = +m.last || 0; FS.sub = typeof m.sub === 'string' ? m.sub : ''; }
      const o = await flMeta(FS_ONLINE); if (o && typeof o === 'object') FS.cat = { ver: +o.ver || 0, cur: o.cur && typeof o.cur === 'object' ? o.cur : null, at: +o.at || 0 };
      const q = flQueueClean(await flMeta(FL_QID)); let mq = q; (FL.queue || []).forEach(x => { mq = flQueueAdd(mq, x.op, x.id, x.ts); }); FL.queue = mq;
    } catch (e) { }
    FS.loaded = true; FS.loading = null;
  })();
  return FS.loading;
}
const fsValue = () => ({ v: 1, base: FS.base, seq: FS.seq, conf: FS.conf, last: FS.last, sub: FS.sub });
async function fsSave() { try { await Store.put('meta', { id: FS_META, value: fsValue() }); } catch (e) { } }
async function fsSaveCat() { try { await Store.put('meta', { id: FS_ONLINE, value: FS.cat }); } catch (e) { } }
const fsQSave = async () => { try { await Store.put('meta', { id: FL_QID, value: FL.queue }); } catch (e) { } };

/* ---- quais alimentos entram: tudo o que é da pessoa e o que de fábrica foi editado ou marcado; o resto é igual em todo aparelho ---- */
function fsFactory() {
  if (FS.factory) return FS.factory; const m = new Map();
  /* cada id guarda todas as versões de fábrica (atual e anteriores): quem nunca editou continua sem nada a sincronizar */
  const add = f => { try { fnApplyFood(f); } catch (e) { } const d = fsPack(f); if (d) (m.get(f.id) || m.set(f.id, new Set()).get(f.id)).add(fsHashC(d)); };
  try { BL_PRE_ROWS.concat(BL_ANTES).forEach(r => add(blPreParse(r).food)); } catch (e) { }
  try { if (!BL_PUBLIC && typeof BL_FOODS !== 'undefined') BL_FOODS.forEach(f => { add({ ...f }); if (f.id === 'pao') add({ ...f, fat: 1.6, fiber: 1.2 }); if (f.id === 'ovo') add({ ...f, name: 'Ovo', kcal: 72, carb: 0.4, prot: 6.3, fat: 4.8 }); }); } catch (e) { }
  return (FS.factory = m);
}
const fsPristine = f => { const h = fsFactory().get(f.id), d = fsPack(f); return !!h && !!d && h.has(fsHashC(d)) && !f.fav; };
const fsViewOnly = f => !!f.pv && !f.lu && !f.fav && !(f.meals && f.meals.length) && !flModified(f);
const fsHeld = f => !!(window.TB_CONTA && TB_CONTA.seguraAlimento && TB_CONTA.seguraAlimento(f));   /* ficou de uma conta excluída: não vai para a nuvem */
function fsSyncable(f) { return !!f && typeof f.id === 'string' && FS_ID_RE.test(f.id) && !fsViewOnly(f) && !fsHeld(f) && (!!FS.base[f.id] || !fsFactory().has(f.id) || !fsPristine(f)); }

/* ---- detecção de mudanças: compara cada alimento com a última versão sincronizada (cobre todas as telas que editam, sem depender de cada uma) ---- */
function fsScan() {
  if (!FS.loaded || !S.bl || !Array.isArray(S.bl.foods)) return 0; let n = 0, now = Date.now(), q = FL.queue;
  S.bl.foods.forEach(f => {
    if (!fsSyncable(f)) return; const d = fsPack(f); if (!d) return; const b = FS.base[f.id], h = fsHash(d), hc = fsHashC(d);
    const changed = !b || b.del || b.h !== h; if (!changed) { FS.stamp[f.id] = hc; return; }
    const cChanged = !b || b.del || fsHashC(b.d || {}) !== hc;
    if (cChanged && (!f.ut || (b && b.d && f.ut <= (b.d.ut || 0)) || (FS.stamp[f.id] !== undefined && FS.stamp[f.id] !== hc))) f.ut = now;
    FS.stamp[f.id] = hc; if (FS.bad[f.id] === h) return;
    if (!q.some(x => x.id === f.id && x.op === 'upsert')) { q = flQueueAdd(q, 'upsert', f.id, now); n++; }
  });
  if (n) { FL.queue = q; fsQSave(); } return n;
}
/* exclusão explícita feita pela pessoa (tela de alimentos): entra na fila; nunca se deduz exclusão pela ausência do alimento (restauração de backup não apaga na nuvem) */
async function fsMarkDel(id) {
  FL.queue = flQueueAdd(FL.queue, 'delete', id, Date.now());
  /* A lápide da fila e a biblioteca já editada são persistidas na MESMA transação.
     Assim, uma interrupção não pode gravar a exclusão local sem gravar também a operação pendente. */
  await Store.atomic(['meta'], o => {
    o.meta.put({ id: FL_QID, value: FL.queue });
    if (S && S.bl) o.meta.put({ id: 'bolus', value: S.bl });
  });
  const saved = await Store.all('meta');
  const q = saved.find(x => x.id === FL_QID), b = saved.find(x => x.id === 'bolus');
  if (!q || JSON.stringify(flQueueClean(q.value)) !== JSON.stringify(flQueueClean(FL.queue)) || (S && S.bl && (!b || JSON.stringify(b.value) !== JSON.stringify(S.bl)))) {
    throw new Error('food-sync-delete-readback');
  }
  fsKick();
  return true;
}
const fsPending = () => (FL.queue || []).length;

/* ---- aplicar na biblioteca local ---- */
function fsAdopt(id, d) {
  const f = blFood(id), nf = { id, ...d, meals: d.meals || [], pr: d.pr || {} }; if (f && f.lu) nf.lu = f.lu;
  if (f) { Object.keys(f).forEach(k => delete f[k]); Object.assign(f, nf); } else S.bl.foods.push(nf);
  try { const tgt = blFood(id); if (tgt && fnApplyFood(tgt)) { tgt.ut = tgt.ut || Date.now(); } } catch (e) { } /* nome recebido de outro aparelho passa pela mesma rotina */
  FS.stamp[id] = fsHashC(d); if (window.TB_CONTA && TB_CONTA.soltaAlimento) TB_CONTA.soltaAlimento(id);
}
function fsRemoveLocal(id) {
  S.bl.foods = S.bl.foods.filter(f => f.id !== id); const today = blToday();
  const clean = mm => { if (mm && typeof mm === 'object') Object.keys(mm).forEach(k => { if (Array.isArray(mm[k])) mm[k] = mm[k].filter(it => !(it && it.f === id)); }); };
  clean(S.bl.tpl && S.bl.tpl.sem); clean(S.bl.tpl && S.bl.tpl.fds);
  Object.keys(S.bl.days || {}).forEach(dt => { if (dt >= today) clean(S.bl.days[dt]); }); /* dias passados (histórico) ficam como estão */
  delete FS.stamp[id];
}
const fsLog = (id, kind) => { FS.conf.push({ id, kind, at: Date.now() }); FS.conf = FS.conf.slice(-30); FS.newConf++; };
const fsBase = (rev, d) => ({ rev, h: fsHash(d), d });
const fsDropQ = id => { FL.queue = (FL.queue || []).filter(x => x.id !== id); };
function fsMakeCopy(id, m, now) {
  if (!m.copy || !m.copy.d) return; const cid = fsCopyId(id, m.copy.key); if (blFood(cid)) return;
  const d = { ...m.copy.d, meals: [], pr: {} }; S.bl.foods.push({ id: cid, ...d }); FS.stamp[cid] = fsHashC(d);
}
/* resolve um alimento que mudou nos dois lados: rd = versão da nuvem (rev), b = última sincronizada, ld = local */
function fsResolve(id, rd, rev, now, pendingDelete) {
  const b = FS.base[id], lf = blFood(id), ld = lf && fsSyncable(lf) ? fsPack(lf) : null;
  if (!ld) { /* local ausente */
    if (pendingDelete && b && b.d && fsHashC(b.d) === fsHashC(rd) && fsHashP(b.d) === fsHashP(rd)) { FS.base[id] = fsBase(rev, rd); return 'delete'; } /* a nuvem não mudou de fato: vale a exclusão */
    fsAdopt(id, rd); FS.base[id] = fsBase(rev, rd); fsDropQ(id); if (pendingDelete) fsLog(id, 'exclusao-x-edicao'); return 'adopt';
  }
  if (fsHash(ld) === fsHash(rd)) { FS.base[id] = fsBase(rev, rd); fsDropQ(id); return 'same'; }
  const localChanged = b && !b.del ? fsHash(ld) !== b.h : !fsPristine(lf);
  if (!localChanged) { fsAdopt(id, rd); FS.base[id] = fsBase(rev, rd); fsDropQ(id); return 'adopt'; }
  const m = fsMerge(b && !b.del ? b.d : null, { ...ld, ut: ld.ut || 0 }, rd, now); fsAdopt(id, m.d); fsMakeCopy(id, m, now);
  FS.base[id] = fsBase(rev, rd); if (m.conflict) fsLog(id, 'edicao-simultanea'); if (!m.push) fsDropQ(id); return m.conflict ? 'conflict' : 'merge';
}
function fsApplyChange(ch, now) {
  const id = ch.id, b = FS.base[id]; if (!FS_ID_RE.test(String(id)) || !(ch.rev > 0)) return false; if (b && b.rev >= ch.rev) return false;
  const lf = blFood(id), qd = (FL.queue || []).some(x => x.id === id && x.op === 'delete');
  if (ch.del) {
    if (lf && fsHeld(lf)) { FS.base[id] = { rev: ch.rev, del: 1 }; fsDropQ(id); return false; }
    if (!lf) { FS.base[id] = { rev: ch.rev, del: 1 }; fsDropQ(id); return false; }
    const ld = fsSyncable(lf) ? fsPack(lf) : null, changed = ld ? (b && !b.del ? fsHash(ld) !== b.h : !fsPristine(lf)) : false;
    if (!changed) { fsRemoveLocal(id); FS.base[id] = { rev: ch.rev, del: 1 }; fsDropQ(id); return true; }
    FS.base[id] = { rev: ch.rev, del: 1 }; fsLog(id, 'edicao-x-exclusao'); FL.queue = flQueueAdd(FL.queue, 'upsert', id, now); return false; /* editado aqui: fica, e volta para a nuvem */
  }
  const rd = fsClean(ch.d); if (!rd) return false;
  const r = fsResolve(id, rd, ch.rev, now, qd); return r !== 'delete';
}

/* ---- rede ---- */
const fsNet = () => (typeof navigator === 'undefined' || navigator.onLine !== false);
async function fsPost(path, body, auth) {
  const h = { 'content-type': 'application/json' }; if (auth) h.authorization = auth;
  return window.TB_HTTP(LK.api + path, { method: 'POST', headers: h, body, timeout: 25000 });
}
function fsItems() {
  const items = [], sent = {}; let q = FL.queue || [];
  for (const e of q.slice()) {
    if (items.length >= FS_MAX_ITEMS) break; const id = e.id, b = FS.base[id], f = blFood(id);
    if (e.op === 'delete' && !f) { if (!b && !fsFactory().has(id)) { fsDropQ(id); continue; } if (b && b.del) { fsDropQ(id); continue; } items.push({ id, base: b ? b.rev : 0, del: 1 }); sent[id] = { del: 1 }; continue; }
    if (!f || !fsSyncable(f)) { fsDropQ(id); continue; } const d = fsPack(f); if (!d) { fsDropQ(id); continue; }
    if (b && !b.del && b.h === fsHash(d)) { fsDropQ(id); continue; }
    const imp = window.TB_CONTA && TB_CONTA.importado ? TB_CONTA.importado('f:' + id, fsHash(d)) : 0;
    items.push({ id, base: b ? b.rev : 0, d, ...(imp ? { imp } : {}) }); sent[id] = { d, imp };
  }
  return { items, sent };
}
async function fsSyncOnce(auth, now) {
  fsScan(); const { items, sent } = fsItems(); let changedLocal = false;
  const corpo = { since: FS.seq, items, gen: window.TB_CONTA ? TB_CONTA.gen() : 0 };
  if (window.TB_PROV && items.length) corpo.prov = await TB_PROV.assinar('/v1/foods/sync', corpo);
  const r = await fsPost('/v1/foods/sync', corpo, auth);
  if (window.TB_PROV && r.data && /^prov_/.test(r.data.error || '')) await TB_PROV.recusada();
  if (r.status === 409 && r.data && r.data.error === 'stale_generation' && window.TB_CONTA) setTimeout(() => TB_CONTA.geracao(r.data.sub, r.data.gen).then(tratou => { if (tratou) { FS.nextTry = 0; fsLater(1000); } }), 0);
  if (r.status === 401) { const e = new Error('auth'); e.auth = true; throw e; }
  if (r.status !== 200 || !r.data || typeof r.data !== 'object' || !Array.isArray(r.data.changes)) { const e = new Error('http ' + r.status); e.http = r.status; throw e; }
  const j = r.data;
  (j.applied || []).forEach(a => { const s = sent[a.id]; if (!s || !(a.rev > 0)) return; FS.base[a.id] = s.del ? { rev: a.rev, del: 1 } : fsBase(a.rev, s.d); fsDropQ(a.id); });
  (j.rejected || []).forEach(x => { const f = blFood(x.id); if (f) { const d = fsPack(f); if (d) FS.bad[x.id] = fsHash(d); } fsDropQ(x.id); });
  (j.conflicts || []).forEach(c => {
    const s = sent[c.id]; if (!s || !(c.rev > 0)) return;
    if (c.del) { const lf = blFood(c.id); if (s.del || !lf) { FS.base[c.id] = { rev: c.rev, del: 1 }; fsDropQ(c.id); } else { FS.base[c.id] = { rev: c.rev, del: 1 }; fsLog(c.id, 'edicao-x-exclusao'); } return; }
    const rd = fsClean(c.d); if (!rd) { fsDropQ(c.id); return; }
    if (s.imp) { fsAdopt(c.id, rd); FS.base[c.id] = fsBase(c.rev, rd); fsDropQ(c.id); changedLocal = true; return; }   /* cópia mais antiga que a nuvem: vale a nuvem */
    const res = fsResolve(c.id, rd, c.rev, now, !!s.del); if (res !== 'same') changedLocal = true;
  });
  (j.changes || []).forEach(ch => { if (fsApplyChange(ch, now)) changedLocal = true; else if (blFood(ch.id)) { /* conteúdo igual ou mantido */ } });
  FS.seq = Math.max(FS.seq, +j.seq || 0); if (changedLocal || (j.changes || []).length || (j.conflicts || []).length) { try { flReconcileLib(); } catch (e) { } blSave(); fsRefreshUi(); }
  await fsSave(); await fsQSave();
  return { more: !!j.more, again: (j.conflicts || []).length > 0 };
}
function fsRefreshUi() { try { if ($('#bl-flist') && typeof blFoodsRefresh === 'function') blFoodsRefresh(); } catch (e) { } try { flRefreshUi(); } catch (e) { } }

/* ---- catálogo oficial: incremental por versão (só registros novos ou alterados desde a última consulta) ---- */
async function fsCatalog(now) {
  if (FL.st !== 'ok' && FL.st !== 'importing') return; if (FS.cat.cur == null && now - FS.cat.at < FS_CAT_EVERY && FS.cat.at) return;
  let cur = FS.cat.cur || { since: Math.max(FS.cat.ver, FL.man && FL.man.ver || 0), after: '' }, pages = 0, touched = 0;
  while (pages++ < 8) {
    const r = await fsPost('/v1/foods/catalog', { since: cur.since, after: cur.after }, null);
    if (r.status !== 200 || !r.data || !Array.isArray(r.data.items)) { const e = new Error('http ' + r.status); e.http = r.status; throw e; }
    const recs = []; r.data.items.forEach(it => { const x = flUnpack(it && it.d); if (x && x.id === it.id && x.h === flHash([x.name, flNutSig(x)].join('#'))) { x.ov = +it.cv || 0; recs.push(flNormRec(x)); } });
    if (recs.length) {
      const ex = new Map((await Store.all(FL_STORE)).map(x => [x.id, x])), plan = flUpsertPlan(ex, recs, now), w = plan.add.concat(plan.upd);
      plan.upd.forEach(x => { x.ov = (recs.find(y => y.id === x.id) || {}).ov; }); plan.add.forEach(x => { x.ov = (recs.find(y => y.id === x.id) || {}).ov; });
      for (let i = 0; i < w.length; i += FL_CHUNK) { await Store.putMany(FL_STORE, w.slice(i, i + FL_CHUNK)); await flYield(); } touched += w.length;
    }
    if (r.data.next && r.data.next.since != null) { cur = { since: r.data.next.since, after: r.data.next.after }; FS.cat.cur = cur; await fsSaveCat(); continue; }
    FS.cat = { ver: Math.max(FS.cat.ver, +r.data.ver || 0), cur: null, at: now }; await fsSaveCat(); break;
  }
  if (touched) { FL.idx = null; FL.byId = null; try { await flEnsure(); flReconcileLib(); flRefreshUi(); } catch (e) { } }
}

/* ---- execução: uma por vez, em segundo plano, com espera crescente em caso de falha ---- */
async function fsAccount() { try { return typeof LK !== 'undefined' && LK.cfg ? await licAuth() : null; } catch (e) { return null; } }
function fsRun(why) {
  if (FS.run) return FS.run;
  FS.run = (async () => {
    try {
      if (!LK.cfg || !Store.persistent || !Store.metaOk) { FS.st = 'idle'; return; }
      if (!LK.loaded) { fsLater(5000); return; }
      if (window.TB_CONTA && await TB_CONTA.bloqueado()) { FS.st = 'conta'; return; }
      await fsLoad(); if (!FS.loaded) return; fsScan();
      const auth = await fsAccount(); if (!auth) { FS.st = 'conta'; return; }
      if (window.TB_CONTA && TB_CONTA.trocarConta) await TB_CONTA.trocarConta();   /* outra conta neste aparelho: cada uma com os seus alimentos e a sua fila */
      if (!fsNet()) { FS.st = 'off'; return; }
      FS.st = 'sync'; fsPaint(); const now = Date.now();
      if (window.TB_CONTA && TB_CONTA.conferir) await TB_CONTA.conferir();
      for (let i = 0; i < 6; i++) { const r = await fsSyncOnce(auth, Date.now()); if (!r.more && !r.again && !fsScan() && !(FL.queue || []).length) break; if (!r.more && !r.again && i >= 3) break; }
      FS.last = Date.now(); FS.fail = 0; await fsSave();
      try { await fsCatalog(now); } catch (e) { /* o catálogo oficial é opcional: falha aqui não afeta a biblioteca da pessoa */ }
      FS.st = fsPending() ? 'pend' : 'ok';
      if (FS.newConf) { const n = FS.newConf; FS.newConf = 0; try { toast('Edições simultâneas em ' + n + (n > 1 ? ' alimentos' : ' alimento') + ': as duas versões foram mantidas.'); } catch (e) { } }
      if (fsPending()) fsLater(8000);
    } catch (e) {
      FS.fail++; FS.st = e && (e.auth || e.http) ? 'err' : 'off'; /* erro de rede = sem conexão; resposta do servidor com erro = falha */
      const wait = e && e.http === 429 ? 600e3 : e && e.auth ? 1800e3 : FS_BACKOFF[Math.min(FS.fail - 1, FS_BACKOFF.length - 1)]; FS.nextTry = Date.now() + Math.min(wait, 30e3); fsLater(wait);
    } finally { FS.run = null; fsPaint(); }
  })();
  return FS.run;
}
function fsLater(ms) { clearTimeout(FS.timer); FS.timer = setTimeout(() => { if (typeof requestIdleCallback === 'function') requestIdleCallback(() => fsRun('agenda'), { timeout: 5000 }); else fsRun('agenda'); }, ms); }
/* depois de salvar a biblioteca: agrupa as mudanças e envia em alguns segundos (sem uma requisição por toque) */
function fsKick() { try { if (!(typeof LK !== 'undefined' && LK.cfg)) return; if (FS.loaded) { fsScan(); } if (!FS.run && Date.now() >= FS.nextTry) fsLater(FS.loaded && FS.st === 'conta' ? 60e3 : 6000); if (FS.loaded) fsPaint(); } catch (e) { } }
function fsStart() {
  if (FS.started || !(typeof LK !== 'undefined' && LK.cfg)) return; FS.started = true;
  window.addEventListener('online', () => { FS.fail = 0; FS.nextTry = 0; fsLater(2000); });
  window.addEventListener('offline', () => { FS.st = 'off'; fsPaint(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - FS.last > 5 * 60e3) fsLater(1500); });
  try { const A = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.App; if (A && A.addListener) A.addListener('resume', () => { if (Date.now() - FS.last > 5 * 60e3) fsLater(1500); }); } catch (e) { }
  setInterval(() => { if (!document.hidden && Date.now() - FS.last > FS_POLL) fsLater(500); }, 5 * 60e3);
  fsLoad().then(() => { if (FS.loaded) fsScan(); fsLater(2500); });
}
/* restauração de backup: a nuvem nunca é apagada por ela. Alimentos que a cópia não tem voltam da nuvem (recarga completa); os que a cópia trouxe diferentes entram como edição comum e, se a nuvem também mudou, as duas versões ficam. */
async function fsAfterRestore(replace) {
  try {
    await fsLoad();
    if (replace) { Object.keys(FS.base).forEach(id => { if (!FS.base[id].del && !blFood(id)) delete FS.base[id]; }); FS.seq = 0; }
    fsScan();
    const value = fsValue();
    await Store.put('meta', { id: FS_META, value });
    const metas = await Store.all('meta'); const saved = metas.find(x => x.id === FS_META);
    if (!saved || JSON.stringify(saved.value) !== JSON.stringify(value)) throw new Error('food-sync-readback');
    fsKick();
  } catch (e) {
    console.error('backup-restore-category', 'biblioteca de alimentos', e && (e.name || 'Error'));
    throw e;
  }
}

/* ---- indicador discreto (tela de alimentos) ---- */
function fsInd() {
  if (!(typeof LK !== 'undefined' && LK.cfg)) return null; const n = fsPending(), s = FS.st;
  if (s === 'conta') return ['conta', 'Biblioteca só neste aparelho · entre com o Google para sincronizar'];
  if (s === 'sync') return ['sync', 'Sincronizando…'];
  if (s === 'off') return ['off', 'Sem conexão' + (n ? ' · ' + n + (n > 1 ? ' alterações salvas' : ' alteração salva') + ' para enviar' : ' · tudo funciona normalmente')];
  if (s === 'err') return ['err', 'Falha ao sincronizar · nova tentativa automática'];
  if (n) return ['pend', n + (n > 1 ? ' alterações pendentes' : ' alteração pendente')];
  if (s === 'ok') return ['ok', 'Biblioteca sincronizada'];
  return null;
}
function fsIndHtml() { const i = fsInd(); return i ? `<span class="fs-ind" data-s="${i[0]}" role="status"><i aria-hidden="true"></i>${esc(i[1])}</span>` : ''; }
function fsPaint() { try { const el = document.getElementById('fs-ind'); if (el) el.innerHTML = fsIndHtml(); } catch (e) { } }
function fsInfo() { return { estado: FS.st, pendentes: fsPending(), seq: FS.seq, ultima: FS.last, conflitos: FS.conf.length, catalogo: FS.cat.ver }; }
if (typeof module !== 'undefined') module.exports = { FS };
