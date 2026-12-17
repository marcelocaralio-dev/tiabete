/* ================= Conta Google: perfil e preferências sincronizados (motor do app PÚBLICO) =================
   O armazenamento local (banco "meta", localStorage, S.profile) continua sendo a única fonte de uso: tudo funciona sem internet e sem conta.
   Este módulo só COPIA, em segundo plano, o que está na lista fechada de contasync-core.js entre o aparelho e a conta Google (identificador "sub", informado
   pelo servidor depois de o aparelho provar que pertence à conta; o e-mail nunca é usado como prova).
   Regras: (1) valor padrão NUNCA é enviado nem sobrescreve nada: só existe na nuvem o que a pessoa personalizou; (2) o que o aparelho já tem prevalece sobre a
   nuvem na primeira vinculação (a nuvem só preenche o que falta); (3) trocar de conta guarda tudo da conta anterior num arquivo local próprio antes de carregar a nova;
   (4) sair da conta não apaga nada e para de sincronizar; (5) falha de rede/servidor só adia: nada depende de endpoint implantado.
   Não toca em backup do Drive, licença, glicemias, refeições, tratamento, insulina ou bolus. */
const CP_META = 'conta-sync', CP_ARQ = 'conta-arq-', CP_POLL = 15 * 60e3, CP_BACKOFF = [30e3, 120e3, 600e3, 1800e3];
const CP = { loaded: false, loading: null, sub: '', base: {}, pend: {}, del: {}, lost: [], quiet: 0, seq: 0, last: 0, st: 'idle', fail: 0, run: null, timer: null, nextTry: 0, conf: 0, news: 0, started: false };
const cpsNet = () => (typeof navigator === 'undefined' || navigator.onLine !== false);
async function cpsLoad() {
  if (CP.loaded) return; if (CP.loading) return CP.loading;
  if (!Store.persistent) return;   /* banco ainda não aberto: não guardar um estado vazio (seria tratado como "primeira vinculação" e levaria os dados de uma conta à outra) */
  CP.loading = (async () => {
    try { const m = (await Store.all('meta')).find(x => x.id === CP_META), v = m && m.value; if (v && typeof v === 'object') { CP.sub = typeof v.sub === 'string' ? v.sub : ''; CP.base = v.base && typeof v.base === 'object' ? v.base : {}; CP.pend = v.pend && typeof v.pend === 'object' ? v.pend : {}; CP.del = v.del && typeof v.del === 'object' ? v.del : {}; CP.lost = Array.isArray(v.lost) ? v.lost : []; CP.seq = +v.seq || 0; CP.last = +v.last || 0; } } catch (e) { }
    CP.loaded = true; CP.loading = null;
  })();
  return CP.loading;
}
async function cpsSave() { try { await Store.put('meta', { id: CP_META, value: { v: 2, sub: CP.sub, base: CP.base, pend: CP.pend, del: CP.del, lost: CP.lost, seq: CP.seq, last: CP.last } }); } catch (e) { } }
/* ---- campos novos do perfil (só no app público): sexo, altura, peso e histórico de peso ---- */
const cpsPfExtra = p => { const c = cpsCleanPerfil({ sex: p && p.sex, height: p && p.height, weight: p && p.weight, wtHist: p && p.wtHist }) || {}; const o = {}; ['sex', 'height', 'weight', 'wtHist'].forEach(k => { if (c[k] !== undefined) o[k] = c[k]; }); return o; };
const cpsNum = s => { const n = parseFloat(String(s == null ? '' : s).trim().replace(',', '.')); return isFinite(n) ? n : ''; };
function cpsPfFields(p) {
  p = p || {}; const sx = p.sex || '';
  return `<div class="field"><label class="fl" for="pf-sex">Sexo biológico (opcional)</label><select class="in" id="pf-sex"><option value=""${sx ? '' : ' selected'}>Prefiro não informar</option><option value="F"${sx === 'F' ? ' selected' : ''}>Feminino</option><option value="M"${sx === 'M' ? ' selected' : ''}>Masculino</option></select></div>
    <div class="field"><label class="fl" for="pf-height">Altura em cm (opcional)</label><input class="in" id="pf-height" inputmode="decimal" autocomplete="off" maxlength="5" value="${p.height != null ? esc(String(p.height).replace('.', ',')) : ''}"></div>
    <div class="field"><label class="fl" for="pf-weight">Peso atual em kg (opcional)</label><input class="in" id="pf-weight" inputmode="decimal" autocomplete="off" maxlength="5" value="${p.weight != null ? esc(String(p.weight).replace('.', ',')) : ''}"></div>`;
}
/* lê os campos do formulário; o peso entra no histórico (um valor por dia, só quando muda) */
function cpsPfRead() {
  const g = id => { const e = document.getElementById(id); return e ? e.value : ''; };
  const sex = g('pf-sex'), height = cpsNum(g('pf-height')), weight = cpsNum(g('pf-weight')), cur = (S.profile && S.profile.wtHist) || [];
  const o = { sex: sex === 'F' || sex === 'M' ? sex : '', height: height !== '' && cpsNumIn(height, 50, 250) ? height : '', weight: weight !== '' && cpsNumIn(weight, 20, 400) ? weight : '' };
  const h = cur.slice(); if (o.weight !== '') { const d = isoDate(new Date()), last = h[h.length - 1]; if (!last || last.kg !== o.weight) { const i = h.findIndex(e => e.d === d); if (i >= 0) h[i] = { d, kg: o.weight }; else h.push({ d, kg: o.weight }); } }
  o.wtHist = h; return o;
}
/* ---- o que o aparelho tem agora (somente a lista fechada). O perfil é lido CAMPO A CAMPO (p:<campo>): cada campo tem versão e exclusão próprias ---- */
async function cpsLocal() {
  const m = {}, pf = S.profile ? cpsCleanPerfil(S.profile) : null; if (pf) CPS_PF.forEach(f => { if (pf[f] !== undefined) m['p:' + f] = pf[f]; });
  if (m['p:wtHist'] && window.TB_CONTA) { const w = TB_CONTA.pesos(m['p:wtHist']); if (w.length) m['p:wtHist'] = w; else delete m['p:wtHist']; }
  let meta = []; try { meta = await Store.all('meta'); } catch (e) { }
  for (const id of CPS_META) { const r = meta.find(x => x.id === id); if (r && r.value !== undefined) { const c = cpsCleanPref('m:' + id, r.value); if (c !== undefined) m['m:' + id] = c; } }
  for (const k of CPS_LS) { try { const v = localStorage.getItem(k); if (v != null) { const c = cpsCleanPref('l:' + k, v); if (c !== undefined) m['l:' + k] = c; } } catch (e) { } }
  return m;
}
/* aplica no aparelho SEM disparar os ganchos de "o usuário mexeu" (CP.quiet) */
async function cpsApplyOne(id, v) {
  CP.quiet++;
  try {
    if (id.startsWith('p:')) { const f = id.slice(2), cur = S.profile ? { ...S.profile } : {}; if (f === 'wtHist' && window.TB_CONTA) v = cpsUnionWt(v, TB_CONTA.pesosRetidos(cur.wtHist)); S.profile = pfClean({ ...cur, [f]: v }); try { await pfSave(); } catch (e) { } }
    else if (id.startsWith('m:')) await Store.put('meta', { id: id.slice(2), value: v });
    else { try { localStorage.setItem(id.slice(2), v); } catch (e) { } }
  } finally { CP.quiet--; }
}
async function cpsRemoveOne(id) {
  CP.quiet++;
  try {
    if (id.startsWith('p:')) { if (S.profile) { const f = id.slice(2), cur = { ...S.profile }; cur[f] = f === 'wtHist' ? [] : ''; S.profile = pfClean(cur); try { await pfSave(); } catch (e) { } } }
    else if (id.startsWith('m:')) await Store.del('meta', id.slice(2));
    else { try { localStorage.removeItem(id.slice(2)); } catch (e) { } }
  } finally { CP.quiet--; }
}
/* tira do aparelho SÓ o que é da lista fechada (troca de conta, depois de arquivar). Dados clínicos do perfil (tipo de diabetes, equipe) não são tocados. */
async function cpsClearScope() {
  CP.quiet++;
  try {
    for (const id of CPS_META) { try { await Store.del('meta', id); } catch (e) { } }
    for (const k of CPS_LS) { try { localStorage.removeItem(k); } catch (e) { } }
    if (S.profile) { const keep = { ...S.profile }; CPS_PF.forEach(k => { delete keep[k]; }); S.profile = pfClean(keep); try { await pfSave(); } catch (e) { } }
  } finally { CP.quiet--; }
}
const cpsCid = () => (Math.random().toString(36).slice(2, 10) + Date.now().toString(36)).slice(0, 24);
/* ---- detecção de alterações do usuário: cada edição ganha identificador (cid) e horário (ut); exclusão só conta quando foi pedida (CP.del) ----
   "sem informação" (nunca preenchido) ≠ "preenchido" ≠ "apagado": ausência sem pedido de exclusão não apaga nada na nuvem (a nuvem restaura o que sumiu por acidente). */
async function cpsDetect() {
  if (!CP.loaded) await cpsLoad(); if (!CP.loaded) return; const local = await cpsLocal(), now = Date.now(); let ch = false;
  if (CP.sub) {
    for (const id of Object.keys(local)) {
      const B = CP.base[id], h = cpsHash(id, local[id]);
      if (B && B.h === h) { if (CP.pend[id]) { delete CP.pend[id]; ch = true; } if (CP.del[id]) { delete CP.del[id]; ch = true; } continue; }
      if (window.TB_CONTA && TB_CONTA.segura(id, h)) { if (CP.pend[id]) { delete CP.pend[id]; ch = true; } continue; }   /* valor retido: conta excluída ou origem de outra conta */
      if (CP.del[id]) { delete CP.del[id]; ch = true; }
      const p = CP.pend[id]; if (!p || p.h !== h || p.del) { CP.pend[id] = { ut: now, cid: cpsCid(), h }; ch = true; }
    }
    for (const id of Object.keys(CP.del)) {
      if (local[id] !== undefined) continue; const B = CP.base[id];
      if (B && B.h === CPS_DEL) { delete CP.del[id]; delete CP.pend[id]; ch = true; continue; }
      const p = CP.pend[id]; if (!p || !p.del) { CP.pend[id] = { del: 1, ut: now, cid: cpsCid(), h: CPS_DEL }; ch = true; }
    }
    for (const id of Object.keys(CP.pend)) if (local[id] === undefined && !CP.pend[id].del) { delete CP.pend[id]; ch = true; }
  }
  CP.snap = Object.keys(local);
  if (ch) await cpsSave();
}
/* pedido explícito de exclusão (ganchos abaixo e formulário do perfil) */
function cpsMarkDel(id) { if (CP.quiet || !CPS_ID_OK(id)) return; CP.del[id] = 1; cpsLater(3000); }
/* ---- um ciclo de comunicação ---- */
async function cpsPost(body, auth) {
  if (window.TB_CONTA) body = { ...body, gen: TB_CONTA.gen() };
  if (window.TB_PROV && body.items.length) body = { ...body, prov: await TB_PROV.assinar('/v1/user/sync', body) };   /* todo envio vai assinado pelo aparelho */
  const r = await window.TB_HTTP(LK.api + '/v1/user/sync', { method: 'POST', headers: { 'content-type': 'application/json', authorization: auth }, body, timeout: 25000 });
  if (r.status === 401) { const e = new Error('auth'); e.auth = true; throw e; }
  if (window.TB_PROV && r.data && /^prov_/.test(r.data.error || '')) await TB_PROV.recusada();   /* chave desconhecida ou contador antigo: registra outra na próxima tentativa */
  /* a identidade teve uma conta excluída e este aparelho ainda não tratou: trata (fora deste envio) e só depois sincroniza */
  if (r.status === 409 && r.data && r.data.error === 'stale_generation' && window.TB_CONTA) setTimeout(() => TB_CONTA.geracao(r.data.sub, r.data.gen).then(tratou => { if (tratou) { CP.nextTry = 0; cpsLater(1000); } }), 0);
  if (r.status !== 200 || !r.data || typeof r.data !== 'object' || !Array.isArray(r.data.changes) || typeof r.data.sub !== 'string' || !r.data.sub) { const e = new Error('http ' + r.status); e.http = r.status; throw e; }
  return r.data;
}
function cpsLog(id, v, rev) { try { if (id === 'p:photo') v = '[foto]'; CP.lost.push({ id, v, rev: rev || 0, at: Date.now() }); if (CP.lost.length > 20) CP.lost = CP.lost.slice(-20); } catch (e) { } }
/* versão vinda da nuvem. Item com alteração local pendente NÃO é tocado aqui: quem decide o conflito é o servidor, no envio (revisão atribuída por ele).
   Primeira vinculação (sem base): valor do aparelho prevalece sobre valor vivo da nuvem, mas exclusão da nuvem prevalece sobre dado antigo sem base. */
async function cpsTake(ch, local, st) {
  const id = ch.id; if (!(ch.rev > 0)) return;
  if (id === 'perfil') { /* formato anterior: só preenche campos que o aparelho não tem, não foram apagados e não têm versão própria */
    const c = cpsCleanPerfil(ch.d) || {}; for (const f of CPS_PF) { const k = 'p:' + f; if (c[f] !== undefined && local[k] === undefined && !CP.base[k] && !CP.pend[k]) { await cpsApplyOne(k, c[f]); local[k] = c[f]; st.applied++; } } return;
  }
  if (!CPS_ID_OK(id) || CP.pend[id]) return;
  let L = local[id]; const B = CP.base[id];
  if (L !== undefined && window.TB_CONTA && TB_CONTA.segura(id, cpsHash(id, L))) L = undefined;   /* o dado da conta em uso substitui o que estava retido aqui */
  if (ch.del) {
    if (L !== undefined) { await cpsRemoveOne(id); delete local[id]; st.applied++; }
    CP.base[id] = { rev: ch.rev, h: CPS_DEL }; delete CP.del[id]; return;
  }
  const d = cpsClean(id, ch.d); if (d === undefined || d === null) return; const h = cpsHash(id, d);
  if (L === undefined) { await cpsApplyOne(id, d); local[id] = d; st.applied++; } /* sumiu sem pedido de exclusão: a nuvem restaura */
  else if (!B) { /* primeira vinculação com valor local: ele prevalece e será enviado sobre esta revisão */ }
  else if (cpsHash(id, L) !== h) { await cpsApplyOne(id, d); local[id] = d; st.applied++; }
  CP.base[id] = { rev: ch.rev, h };
}
async function cpsOnce(auth, st) {
  let r = null;
  for (let i = 0; i < 4; i++) {
    await cpsDetect(); const local = await cpsLocal(), items = [], sent = {};
    const send = (id, o) => { if (items.length < CPS_MAX_ITEMS) { const v = !o.del && window.TB_CONTA && TB_CONTA.importado(id, cpsHash(id, local[id])); if (v) o = { ...o, ut: v, imp: v }; items.push({ id, base: CP.base[id] ? CP.base[id].rev : 0, ...o }); sent[id] = o.del ? undefined : local[id]; } };
    for (const id of Object.keys(CP.pend)) { const p = CP.pend[id]; if (p.del) send(id, { del: 1, ut: p.ut, cid: p.cid }); else if (local[id] !== undefined && !(window.TB_CONTA && TB_CONTA.segura(id, cpsHash(id, local[id])))) send(id, { d: local[id], ut: p.ut, cid: p.cid }); }
    for (const id of Object.keys(local)) { const B = CP.base[id]; const h = cpsHash(id, local[id]); if (!CP.pend[id] && (!B || h !== B.h) && !(window.TB_CONTA && TB_CONTA.segura(id, h))) send(id, { d: local[id] }); } /* aparelho que já tinha valor antes de vincular */
    r = await cpsPost({ since: CP.seq, items }, auth);
    if (CP.sub && r.sub !== CP.sub) return { switched: r };
    const sentH = {}; items.forEach(it => { sentH[it.id] = it.del ? CPS_DEL : cpsHash(it.id, sent[it.id]); });
    (r.applied || []).forEach(a => { if (sentH[a.id] !== undefined && a.rev > 0) { CP.base[a.id] = { rev: a.rev, h: sentH[a.id] }; delete CP.pend[a.id]; delete CP.del[a.id]; } });
    for (const ch of (r.conflicts || [])) {   /* o servidor manteve a versão dele (edição mais recente): adota, e a edição derrotada fica registrada */
      const id = ch.id; if (!(id in sentH)) { await cpsTake(ch, local, st); continue; }
      const mine = sent[id]; delete CP.pend[id]; delete CP.del[id];
      if (id === 'p:wtHist' && !ch.del && mine !== undefined) { const mg = cpsUnionWt(mine, cpsClean(id, ch.d)); await cpsApplyOne(id, mg); local[id] = mg; CP.base[id] = { rev: ch.rev, h: cpsHash(id, cpsClean(id, ch.d)) }; st.applied++; continue; } /* histórico de peso: união, nada se perde */
      cpsLog(id, mine === undefined ? null : mine, ch.rev); CP.conf++; st.conflicts++;
      if (ch.del) { if (local[id] !== undefined) { await cpsRemoveOne(id); delete local[id]; st.applied++; } CP.base[id] = { rev: ch.rev, h: CPS_DEL }; }
      else { const d = cpsClean(id, ch.d); if (d !== undefined && d !== null) { await cpsApplyOne(id, d); local[id] = d; st.applied++; CP.base[id] = { rev: ch.rev, h: cpsHash(id, d) }; } }
    }
    for (const ch of (r.changes || [])) { if (!(r.conflicts || []).some(c => c.id === ch.id)) await cpsTake(ch, local, st); }
    CP.seq = Math.max(CP.seq, +r.seq || 0);
    if (!items.length) break;
    if (!(r.conflicts || []).length) break;
  }
  return { r };
}
function cpsReload() { try { if (sessionStorage.getItem('cp-reload')) return; sessionStorage.setItem('cp-reload', '1'); } catch (e) { return; } try { location.reload(); } catch (e) { } }
async function cpsRun(why) {
  if (CP.run) return CP.run;
  CP.run = (async () => {
    try {
      if (!(typeof LK !== 'undefined' && LK.cfg) || !Store.persistent || !Store.metaOk) { CP.st = 'idle'; return; }
      if (!LK.loaded) { cpsLater(5000); return; }
      if (window.TB_CONTA && await TB_CONTA.bloqueado()) { CP.st = 'conta'; return; }
      await cpsLoad(); if (!CP.loaded) { if (!Store.initError) cpsLater(5000); return; }   /* banco ainda abrindo: tenta de novo em seguida */
      let acct = false; try { acct = await licHasAccount(); } catch (e) { } /* sem conta (inclusive depois de sair): não sincroniza, não apaga nada */
      const auth = acct ? await licAuth() : null; if (!auth) { CP.st = 'conta'; return; }
      if (!cpsNet()) { CP.st = 'off'; return; }
      CP.st = 'sync'; cpsPaint(); const st = { applied: 0, conflicts: 0 }; let fresh = false;
      if (window.TB_CONTA) await TB_CONTA.conferir();   /* itens de cópias: o servidor confere a origem antes */
      /* 1) identifica a conta SEM enviar nada */
      let hello = await cpsPost({ since: CP.sub ? CP.seq : 0, items: [] }, auth); const sub = hello.sub;
      if (CP.sub && CP.sub !== sub && typeof FS !== 'undefined') { await fsLoad(); if (!FS.sub && Object.keys(FS.base).length) { FS.sub = CP.sub; await fsSave(); } }
      if (CP.sub && CP.sub !== sub) { /* 2) outra conta neste aparelho: arquiva a anterior (inclusive pendências), limpa só o escopo e carrega a nova */
        const prev = await cpsLocal(); await Store.put('meta', { id: CP_ARQ + cpsH(CP.sub), value: { at: Date.now(), items: prev, base: CP.base, pend: CP.pend, del: CP.del, seq: CP.seq } });
        await cpsClearScope(); let arq = null; try { arq = (await Store.all('meta')).find(x => x.id === CP_ARQ + cpsH(sub)); } catch (e) { }
        CP.sub = sub; CP.base = arq && arq.value && arq.value.base || {}; CP.pend = arq && arq.value && arq.value.pend || {}; CP.del = arq && arq.value && arq.value.del || {}; CP.seq = 0;
        if (arq && arq.value && arq.value.items) for (const id of Object.keys(arq.value.items)) { const c = cpsClean(id, arq.value.items[id]); if (c !== undefined && c !== null) { await cpsApplyOne(id, c); st.applied++; } }
        fresh = true;
      } else if (!CP.sub) { CP.sub = sub; CP.base = {}; CP.pend = {}; CP.seq = 0; fresh = true; } /* 3) primeira vinculação: valor do aparelho prevalece; exclusões da nuvem também valem */
      await cpsSave();
      if (fresh) { hello = await cpsPost({ since: 0, items: [] }, auth); const loc = await cpsLocal(); for (const ch of hello.changes) await cpsTake(ch, loc, st); await cpsSave(); }
      const o = await cpsOnce(auth, st); if (o.switched) { CP.fail++; return; }
      CP.last = Date.now(); CP.fail = 0; await cpsSave(); CP.st = 'ok';
      if (fresh && st.applied) { cpsReload(); }
      else if (st.applied || st.conflicts) { try { toast(st.conflicts ? 'Edições simultâneas em outro aparelho: valeu a mais recente e a outra ficou guardada.' : 'Perfil e preferências atualizados pela sua conta. Algumas mudanças aparecem ao reabrir o app.'); } catch (e) { } try { render(); } catch (e) { } }
    } catch (e) {
      CP.fail++; CP.st = e && (e.auth || e.http) ? 'err' : 'off';
      const wait = e && e.http === 429 ? 600e3 : e && e.auth ? 1800e3 : CP_BACKOFF[Math.min(CP.fail - 1, CP_BACKOFF.length - 1)]; CP.nextTry = Date.now() + wait; cpsLater(wait);
    } finally { CP.run = null; cpsPaint(); }
  })();
  return CP.run;
}
function cpsLater(ms) { clearTimeout(CP.timer); CP.timer = setTimeout(() => { if (Date.now() < CP.nextTry) return cpsLater(CP.nextTry - Date.now()); if (typeof requestIdleCallback === 'function') requestIdleCallback(() => cpsRun('agenda'), { timeout: 5000 }); else cpsRun('agenda'); }, ms == null ? 3000 : ms); }
/* desvincular com segurança: só esquece o vínculo neste aparelho. Nada local nem da nuvem é apagado; no próximo login vale a regra da primeira vinculação. */
async function cpsUnlink() { await cpsLoad(); CP.sub = ''; CP.base = {}; CP.pend = {}; CP.seq = 0; await cpsSave(); }
const cpsKvTxt = () => ({ ok: CP.last ? 'sincronizados às ' + new Date(CP.last).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : 'sincronizados', sync: 'sincronizando…', off: 'aguardando conexão', err: 'sem resposta do servidor (tentaremos de novo)', conta: 'entre com a conta Google para sincronizar', idle: 'só neste aparelho' }[CP.st] || '');
const cpsKv = () => (typeof pfKv === 'function' ? pfKv('Perfil e preferências', esc(cpsKvTxt())) : '');
function cpsPaint() { try { const el = document.getElementById('cp-ind'); if (el) el.textContent = cpsKvTxt(); } catch (e) { } }
function cpsStart() {
  if (CP.started) return; CP.started = true;
  try { const put = Store.put; Store.put = function (s, o) { const r = put.apply(this, arguments); try { if (!CP.quiet && s === 'meta' && o && (o.id === 'profile' || CPS_META.includes(o.id))) { cpsDetect(); cpsLater(4000); } } catch (e) { } return r; }; } catch (e) { }
  try { const del = Store.del; Store.del = function (s, id) { let m = false; try { if (s === 'meta' && CPS_META.includes(id) && !CP.quiet) { cpsMarkDel('m:' + id); m = true; } } catch (e) { } const r = del.apply(this, arguments); return m ? Promise.resolve(r).then(v => cpsDetect().then(() => v, () => v)) : r; }; } catch (e) { }
  try { const set = Storage.prototype.setItem, rem = Storage.prototype.removeItem; Storage.prototype.setItem = function (k) { const r = set.apply(this, arguments); try { if (!CP.quiet && this === localStorage && CPS_LS.includes(k)) { cpsDetect(); cpsLater(4000); } } catch (e) { } return r; }; Storage.prototype.removeItem = function (k) { let m = false; try { if (this === localStorage && CPS_LS.includes(k) && !CP.quiet) { cpsMarkDel('l:' + k); m = true; } } catch (e) { } const r = rem.apply(this, arguments); if (m) cpsDetect().catch(() => { }); return r; }; } catch (e) { }
  /* perfil: campo que existia e sumiu ao salvar = exclusão pedida pelo usuário */
  try { const pf = pfSave; pfSave = async function () { try { if (!CP.quiet) { const had = CP.snap || []; const now = S.profile ? cpsCleanPerfil(S.profile) || {} : {}; had.forEach(id => { if (id.startsWith('p:') && now[id.slice(2)] === undefined) cpsMarkDel(id); }); } } catch (e) { } const r = await pf.apply(this, arguments); try { if (!CP.quiet) { await cpsDetect(); cpsLater(4000); } } catch (e) { } return r; }; } catch (e) { }
  window.addEventListener('online', () => { CP.fail = 0; CP.nextTry = 0; cpsLater(2000); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - CP.last > 5 * 60e3) cpsLater(1500); });
  setInterval(() => { if (!document.hidden && Date.now() - CP.last > CP_POLL) cpsLater(500); }, 5 * 60e3);
  cpsLoad().then(() => cpsDetect()); cpsLater(7000);
}
try { if (typeof window !== 'undefined' && typeof Store !== 'undefined' && window.TB_CPS_AUTOSTART !== false) setTimeout(cpsStart, 0); } catch (e) { }
