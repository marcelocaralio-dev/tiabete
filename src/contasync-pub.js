/* ================= Conta Google: perfil e preferências sincronizados (motor do app PÚBLICO) =================
   O armazenamento local (banco "meta", localStorage, S.profile) continua sendo a única fonte de uso: tudo funciona sem internet e sem conta.
   Este módulo só COPIA, em segundo plano, o que está na lista fechada de contasync-core.js entre o aparelho e a conta Google (identificador "sub", informado
   pelo servidor depois de o aparelho provar que pertence à conta; o e-mail nunca é usado como prova).
   Regras: (1) valor padrão NUNCA é enviado nem sobrescreve nada: só existe na nuvem o que a pessoa personalizou; (2) o que o aparelho já tem prevalece sobre a
   nuvem na primeira vinculação (a nuvem só preenche o que falta); (3) trocar de conta guarda tudo da conta anterior num arquivo local próprio antes de carregar a nova;
   (4) sair da conta não apaga nada e para de sincronizar; (5) falha de rede/servidor só adia: nada depende de endpoint implantado.
   Não toca em backup do Drive, licença, glicemias, refeições, tratamento, insulina ou bolus. */
const CP_META = 'conta-sync', CP_ARQ = 'conta-arq-', CP_POLL = 15 * 60e3, CP_BACKOFF = [30e3, 120e3, 600e3, 1800e3];
const CP = { loaded: false, loading: null, sub: '', base: {}, seq: 0, last: 0, st: 'idle', fail: 0, run: null, timer: null, nextTry: 0, conf: 0, news: 0, started: false };
const cpsNet = () => (typeof navigator === 'undefined' || navigator.onLine !== false);
async function cpsLoad() {
  if (CP.loaded) return; if (CP.loading) return CP.loading;
  CP.loading = (async () => {
    try { const m = (await Store.all('meta')).find(x => x.id === CP_META), v = m && m.value; if (v && typeof v === 'object') { CP.sub = typeof v.sub === 'string' ? v.sub : ''; CP.base = v.base && typeof v.base === 'object' ? v.base : {}; CP.seq = +v.seq || 0; CP.last = +v.last || 0; } } catch (e) { }
    CP.loaded = true; CP.loading = null;
  })();
  return CP.loading;
}
async function cpsSave() { try { await Store.put('meta', { id: CP_META, value: { v: 1, sub: CP.sub, base: CP.base, seq: CP.seq, last: CP.last } }); } catch (e) { } }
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
/* ---- o que o aparelho tem agora (somente a lista fechada) ---- */
async function cpsLocal() {
  const m = {}, pf = S.profile ? cpsCleanPerfil(S.profile) : null; if (pf) m.perfil = pf;
  let meta = []; try { meta = await Store.all('meta'); } catch (e) { }
  for (const id of CPS_META) { const r = meta.find(x => x.id === id); if (r && r.value !== undefined) { const c = cpsCleanPref('m:' + id, r.value); if (c !== undefined) m['m:' + id] = c; } }
  for (const k of CPS_LS) { try { const v = localStorage.getItem(k); if (v != null) { const c = cpsCleanPref('l:' + k, v); if (c !== undefined) m['l:' + k] = c; } } catch (e) { } }
  return m;
}
async function cpsApplyOne(id, v) {
  if (id === 'perfil') { const cur = S.profile ? { ...S.profile } : {}; S.profile = pfClean({ ...cur, ...v }); try { await pfSave(); } catch (e) { } try { if (typeof pfSync === 'function') pfSync(); } catch (e) { } }
  else if (id.startsWith('m:')) await Store.put('meta', { id: id.slice(2), value: v });
  else { try { localStorage.setItem(id.slice(2), v); } catch (e) { } }
}
/* tira do aparelho SÓ o que é da lista fechada (usado na troca de conta, depois de arquivar). Dados clínicos do perfil (tipo de diabetes, equipe) não são tocados. */
async function cpsClearScope() {
  for (const id of CPS_META) { try { await Store.del('meta', id); } catch (e) { } }
  for (const k of CPS_LS) { try { localStorage.removeItem(k); } catch (e) { } }
  if (S.profile) { const keep = { ...S.profile }; ['name', 'birth', 'photo', 'sex', 'height', 'weight', 'wtHist'].forEach(k => { delete keep[k]; }); S.profile = pfClean(keep); try { await pfSave(); } catch (e) { } }
}
/* ---- um ciclo de comunicação ---- */
async function cpsPost(body, auth) {
  const r = await window.TB_HTTP(LK.api + '/v1/user/sync', { method: 'POST', headers: { 'content-type': 'application/json', authorization: auth }, body, timeout: 25000 });
  if (r.status === 401) { const e = new Error('auth'); e.auth = true; throw e; }
  if (r.status !== 200 || !r.data || typeof r.data !== 'object' || !Array.isArray(r.data.changes) || typeof r.data.sub !== 'string' || !r.data.sub) { const e = new Error('http ' + r.status); e.http = r.status; throw e; }
  return r.data;
}
/* recebe uma versão da nuvem: o que o aparelho mudou desde a última sincronização prevalece; senão, a nuvem é adotada. Nunca apaga. */
async function cpsTake(ch, local, st) {
  const id = ch.id, d = cpsClean(id, ch.d); if (!CPS_ID_OK(id) || d === undefined || d === null || !(ch.rev > 0)) return;
  const h = cpsHash(id, d), L = local[id], B = CP.base[id];
  const mine = L !== undefined && (!B || cpsHash(id, L) !== B.h);
  if (L === undefined || !mine) { if (L === undefined || cpsHash(id, L) !== h) { await cpsApplyOne(id, d); local[id] = d; st.applied++; } }
  else if (id === 'perfil') { const mg = cpsMergePerfil(L, d); if (cpsHash(id, mg) !== cpsHash(id, L)) { await cpsApplyOne(id, mg); local[id] = mg; st.applied++; } }
  else if (cpsHash(id, L) !== h) CP.conf++;
  CP.base[id] = { rev: ch.rev, h };
}
async function cpsOnce(auth, st) {
  let r = null;
  for (let i = 0; i < 4; i++) {
    const local = await cpsLocal(), items = [], sent = {};
    for (const id of Object.keys(local)) { const B = CP.base[id]; if (!B || cpsHash(id, local[id]) !== B.h) { items.push({ id, base: B ? B.rev : 0, d: local[id] }); sent[id] = local[id]; } }
    r = await cpsPost({ since: CP.seq, items: items.slice(0, CPS_MAX_ITEMS) }, auth);
    if (CP.sub && r.sub !== CP.sub) return { switched: r }; /* outra conta no mesmo aparelho: nada foi enviado antes desta checagem (ver cpsRun) */
    (r.applied || []).forEach(a => { if (sent[a.id] !== undefined && a.rev > 0) CP.base[a.id] = { rev: a.rev, h: cpsHash(a.id, sent[a.id]) }; });
    for (const ch of (r.conflicts || []).concat(r.changes || [])) await cpsTake(ch, local, st);
    CP.seq = Math.max(CP.seq, +r.seq || 0);
    if (!items.length && !(r.conflicts || []).length) break;
    if (!(r.conflicts || []).length && !(r.rejected || []).length && items.length <= CPS_MAX_ITEMS) break;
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
      await cpsLoad();
      let acct = false; try { acct = await licHasAccount(); } catch (e) { } /* sem conta (inclusive depois de sair): não sincroniza, não apaga nada */
      const auth = acct ? await licAuth() : null; if (!auth) { CP.st = 'conta'; return; }
      if (!cpsNet()) { CP.st = 'off'; return; }
      CP.st = 'sync'; cpsPaint(); const st = { applied: 0 }; let fresh = false;
      /* 1) identifica a conta SEM enviar nada */
      const hello = await cpsPost({ since: 0, items: [] }, auth), sub = hello.sub;
      if (CP.sub && CP.sub !== sub) { /* 2) outra conta neste aparelho: arquiva a anterior, limpa só o escopo e carrega a nova */
        const prev = await cpsLocal(); await Store.put('meta', { id: CP_ARQ + cpsH(CP.sub), value: { at: Date.now(), items: prev, base: CP.base, seq: CP.seq } });
        await cpsClearScope(); let arq = null; try { arq = (await Store.all('meta')).find(x => x.id === CP_ARQ + cpsH(sub)); } catch (e) { }
        CP.sub = sub; CP.base = arq && arq.value && arq.value.base || {}; CP.seq = 0;
        if (arq && arq.value && arq.value.items) for (const id of Object.keys(arq.value.items)) { const c = cpsClean(id, arq.value.items[id]); if (c !== undefined && c !== null) { await cpsApplyOne(id, c); st.applied++; } }
        fresh = true;
      } else if (!CP.sub) { CP.sub = sub; CP.base = {}; CP.seq = 0; fresh = true; } /* 3) primeira vinculação: o que já existe aqui prevalece */
      await cpsSave();
      const o = await cpsOnce(auth, st); if (o.switched) { CP.fail++; return; }
      CP.last = Date.now(); CP.fail = 0; await cpsSave(); CP.st = 'ok';
      if (fresh && st.applied) { cpsReload(); }
      else if (st.applied) { try { toast('Perfil e preferências atualizados pela sua conta. Algumas mudanças aparecem ao reabrir o app.'); } catch (e) { } try { render(); } catch (e) { } }
    } catch (e) {
      CP.fail++; CP.st = e && (e.auth || e.http) ? 'err' : 'off';
      const wait = e && e.http === 429 ? 600e3 : e && e.auth ? 1800e3 : CP_BACKOFF[Math.min(CP.fail - 1, CP_BACKOFF.length - 1)]; CP.nextTry = Date.now() + wait; cpsLater(wait);
    } finally { CP.run = null; cpsPaint(); }
  })();
  return CP.run;
}
function cpsLater(ms) { clearTimeout(CP.timer); CP.timer = setTimeout(() => { if (Date.now() < CP.nextTry) return cpsLater(CP.nextTry - Date.now()); if (typeof requestIdleCallback === 'function') requestIdleCallback(() => cpsRun('agenda'), { timeout: 5000 }); else cpsRun('agenda'); }, ms == null ? 3000 : ms); }
/* desvincular com segurança: só esquece o vínculo neste aparelho. Nada local nem da nuvem é apagado; no próximo login vale a regra da primeira vinculação (o aparelho prevalece). */
async function cpsUnlink() { await cpsLoad(); CP.sub = ''; CP.base = {}; CP.seq = 0; await cpsSave(); }
const cpsKvTxt = () => ({ ok: CP.last ? 'sincronizados às ' + new Date(CP.last).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : 'sincronizados', sync: 'sincronizando…', off: 'aguardando conexão', err: 'sem resposta do servidor (tentaremos de novo)', conta: 'entre com a conta Google para sincronizar', idle: 'só neste aparelho' }[CP.st] || '');
const cpsKv = () => (typeof pfKv === 'function' ? pfKv('Perfil e preferências', esc(cpsKvTxt())) : '');
function cpsPaint() { try { const el = document.getElementById('cp-ind'); if (el) el.textContent = cpsKvTxt(); } catch (e) { } }
function cpsStart() {
  if (CP.started) return; CP.started = true;
  try { const put = Store.put; Store.put = function (s, o) { const r = put.apply(this, arguments); try { if (s === 'meta' && o && (o.id === 'profile' || CPS_META.includes(o.id))) cpsLater(4000); } catch (e) { } return r; }; } catch (e) { }
  try { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k) { const r = set.apply(this, arguments); try { if (this === localStorage && CPS_LS.includes(k)) cpsLater(4000); } catch (e) { } return r; }; } catch (e) { }
  window.addEventListener('online', () => { CP.fail = 0; CP.nextTry = 0; cpsLater(2000); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - CP.last > 5 * 60e3) cpsLater(1500); });
  setInterval(() => { if (!document.hidden && Date.now() - CP.last > CP_POLL) cpsLater(500); }, 5 * 60e3);
  cpsLater(7000);
}
try { if (typeof window !== 'undefined' && typeof Store !== 'undefined' && window.TB_CPS_AUTOSTART !== false) setTimeout(cpsStart, 0); } catch (e) { }
