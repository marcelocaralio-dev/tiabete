/* ================= Exclusão da conta (app) =================
   Só confirma a exclusão quando o servidor confirma. Depois dela, neste aparelho:
   - SAEM: credenciais, vínculo, filas e as cópias do que era sincronizado (perfil, preferências, alimentos pessoais sem uso em registros);
   - FICAM, sem alteração: os registros clínicos (glicemias, insulina, exames, refeições, tratamento, relatórios, observações) e os alimentos que eles usam;
   - NADA do que ficou volta sozinho para a nuvem: o marcador persistente "conta-excl" (cofre, sobrevive a reinício e a "sair da conta") segura cada
     valor antigo até a pessoa alterá-lo. A limpeza é retomada na abertura se o app fechar no meio; enquanto isso, nada sincroniza. */
(function () {
  if (typeof window === 'undefined' || !window.TB_SECURE) return;
  const SEC = window.TB_SECURE, URLS = { priv: '/privacidade', del: '/excluir-conta' };
  const MAIL = 'gluxoapp@gmail.com', contato = `<a href="mailto:${MAIL}?subject=GLUXO%20-%20privacidade">${MAIL}</a>`;
  const apiOk = () => typeof LK !== 'undefined' && LK.cfg;
  const signed = () => !!(window.TB_DRV && TB_DRV.signedIn && TB_DRV.signedIn());
  const FRESCO = 10 * 60e3, KEY = 'conta-excl';
  /* { at: quando uma exclusão foi conhecida, gens: {identidade: geração tratada}, job: limpeza pendente, reter: retenção pendente,
       pend: restauração em andamento, desfazer: origem do estado que o "desfazer" traz de volta,
       cps: {id: [{h,o,g,t}]}, fs: {id: [{o,g,t,h}]}, wt: {"data|peso": [{o,g,t}]} }
     Cada retenção diz por que o dado não sai: t = 'x' conta excluída · 'r' veio de cópia sem origem comprovada · 'p' veio de cópia com manifesto, à espera
     da conferência do SERVIDOR · (as três não saem por identidade declarada nem por confirmação) · 's' alimento de outra conta deste aparelho (só volta para ela).
     man: {id: manifesto em conferência} · imp: {chave: {h,t}} liberado pelo servidor, enviado com a data da cópia. */
  let M = null, lendo = null, limpando = null, restaurando = 0, tratando = null;
  const vazio = () => ({ at: 0, gens: {}, job: null, reter: false, pend: null, desfazer: null, cps: {}, fs: {}, wt: {}, man: {}, imp: {} });
  const load = () => M ? Promise.resolve(M) : lendo || (lendo = (async () => { let v = null; try { v = await SEC.getCfg(KEY); } catch (e) { } M = M || { ...vazio(), ...(v && typeof v === 'object' ? v : {}) }; lendo = null; return M; })());
  const save = async () => { try { await SEC.setCfg(KEY, M); } catch (e) { console.error(e); } };
  const idH = sub => typeof cpsH === 'function' ? cpsH(sub) : String(sub);
  const contaAtual = () => (typeof LK !== 'undefined' && LK.payload && LK.payload.sub) || (typeof CP !== 'undefined' && CP.sub) || '';
  /* geração que este aparelho já tratou para a conta em uso: vai em todo pedido de sincronização; o servidor recusa se estiver atrasada */
  const gen = () => (M && M.gens[idH(contaAtual())]) || 0;
  const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(x => x.toString(16).padStart(2, '0')).join('');
  const dig = s => TB_PROV.conta(s);
  let eu = null, euSub = null, trocando = null;
  async function prepEu() { const s = contaAtual(); if (s !== euSub) { eu = s ? await dig(s) : null; euSub = s; } return eu; }
  const vale = (e, c, g) => e.t !== 's' || !(c && e.o === c && e.g === g);   /* a retenção ainda vale para a conta c? */
  const ativo = e => vale(e, euSub === contaAtual() ? eu : null, gen());   /* a conta mudou e a impressão ainda não: segue retido */
  const poe = (mapa, k, e) => { const l = (mapa[k] || []).filter(x => !(x.o === e.o && x.g === e.g && x.t === e.t && x.h === e.h)); l.push(e); mapa[k] = l; };
  const segura = (id, h) => !!(M && (M.cps[id] || []).some(e => e.h === h && ativo(e)));
  const seguraAlimento = f => !!(M && f && (M.fs[f.id] || []).some(ativo));
  function soltaAlimento(id) { if (M && M.fs[id] !== undefined) { delete M.fs[id]; save(); } }   /* veio da nuvem da conta em uso: o conteúdo é dela */
  /* histórico de peso: os lançamentos retidos ficam no aparelho e nunca vão junto com um peso novo */
  const chaveWt = e => e.d + '|' + e.kg;
  const pesoRetido = e => !!(M && (M.wt[chaveWt(e)] || []).some(ativo));
  const pesos = l => Array.isArray(l) ? l.filter(e => !pesoRetido(e)) : l;
  const pesosRetidos = l => (Array.isArray(l) ? l : []).filter(pesoRetido);
  const bloqueado = async () => { await load(); await prepEu(); return !!(limpando || restaurando || tratando || trocando || M.job || M.reter || M.pend); };
  /* "da pessoa", ignorando as retenções */
  const daPessoa = f => !!f && typeof f.id === 'string' && FS_ID_RE.test(f.id) && !fsViewOnly(f) && (!!FS.base[f.id] || !fsFactory().has(f.id) || !fsPristine(f));
  const hf = f => { const d = fsPack(f); return d ? fsHash(d) : ''; };

  /* os dados do aparelho já foram lidos do banco? (limpar antes disso gravaria o estado vazio por cima) */
  async function pronto() { for (let i = 0; i < 300; i++) { if (!Store.persistent || (S.adReady && (typeof blReady === 'undefined' || blReady))) return true; await new Promise(ok => setTimeout(ok, 100)); } return false; }
  async function parar() {
    try { if (typeof CP !== 'undefined') { clearTimeout(CP.timer); if (CP.run) await CP.run; } } catch (e) { }
    try { if (typeof FS !== 'undefined') { clearTimeout(FS.timer); if (FS.run) await FS.run; } } catch (e) { }
  }
  async function esqueceCredenciais() {
    let rt = null; try { rt = await SEC.get('g-refresh'); } catch (e) { }
    if (rt) { try { await Promise.race([window.TB_HTTP('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: { token: rt } }), new Promise(ok => setTimeout(ok, 6000))]); } catch (e) { } }
    try { await SEC.del('g-refresh'); } catch (e) { }
    try { await SEC.setCfg('g-profile', null); await SEC.setCfg('g-fresh', false); await SEC.setCfg('login-skip', true); } catch (e) { }
    const G = window.TB_DRV_STATE; if (G) { G.profile = null; G.conn = false; G.access = null; G.exp = 0; G.idToken = null; G.idAt = 0; G.pending = null; }
    try { if (typeof licSignOut === 'function') await licSignOut(); } catch (e) { }
  }
  /* alimentos usados por registros e listas: apagá-los mudaria o que a pessoa já registrou */
  function emUso() {
    const u = new Set(), lista = l => (Array.isArray(l) ? l : []).forEach(i => { if (i && i.f) u.add(i.f); }), porRefeicao = m => { if (m && typeof m === 'object') Object.values(m).forEach(lista); };
    Object.values(S.bl.days || {}).forEach(porRefeicao); porRefeicao(S.bl.tpl && S.bl.tpl.sem); porRefeicao(S.bl.tpl && S.bl.tpl.fds);
    (S.bl.meals || []).forEach(m => lista(m && m.its));
    return u;
  }
  /* marca o que há no aparelho e não é da nuvem, para não ser enviado. tudo = a conta foi excluída: nem o que já estava sincronizado volta.
     O que já tem retenção de cópia restaurada continua com ela (uma cópia nova da própria conta nova não vira "dado excluído"). */
  async function segurarPerfil(tudo) {
    const local = await cpsLocal(), X = { o: '', g: 0, t: 'x' };
    Object.keys(local).forEach(id => { if (id === 'p:wtHist') return; const h = cpsHash(id, local[id]), B = CP.base[id]; if (tudo || ((!B || B.h !== h) && !(M.cps[id] || []).some(e => e.h === h))) poe(M.cps, id, { h, ...X }); });
    const hist = (S.profile && S.profile.wtHist) || [], B = CP.base['p:wtHist'];
    if (tudo || !B || B.h !== cpsHash('p:wtHist', local['p:wtHist'] || [])) hist.forEach(e => { const k = chaveWt(e); if (tudo || !M.wt[k]) poe(M.wt, k, { ...X }); });
  }
  async function expurgarPerfil(job) {
    if (typeof cpsUnlink !== 'function') return;
    await cpsLoad();
    await segurarPerfil(true); await save();
    if (job.sub) {   /* este aparelho sincronizava: a cópia local do perfil e das preferências sai junto */
      await Store.del('meta', CP_ARQ + cpsH(job.sub));
      await Store.del('meta', FS_ARQ + cpsH(job.sub));
      await cpsClearScope();
      try { localStorage.removeItem('tb-theme'); localStorage.removeItem('tb-acc'); } catch (e) { }
      try { if (typeof psFlush === 'function') await psFlush(); } catch (e) { }   /* a cópia de ajustes não pode trazer de volta o que saiu */
    }
    await cpsUnlink(); CP.del = {}; CP.lost = []; CP.last = 0; await cpsSave();
  }
  async function expurgarAlimentos(job) {
    if (typeof FS === 'undefined') return;
    await fsLoad();
    if (S.bl && Array.isArray(S.bl.foods)) {
      const usados = emUso(), fila = new Set((FL.queue || []).map(x => x.id)), fabrica = fsFactory();
      const sinc = f => !!job.fs && (!!(FS.base[f.id] && !FS.base[f.id].del) || fila.has(f.id));
      const meus = new Set(S.bl.foods.filter(sinc).map(f => f.id));
      S.bl.foods = S.bl.foods.filter(f => !(meus.has(f.id) && !usados.has(f.id) && !fabrica.has(f.id)));
      S.bl.foods.forEach(f => { if (meus.has(f.id)) { f.fav = false; if (!fabrica.has(f.id)) { f.meals = []; f.pr = {}; } } });   /* marcações pessoais saem; o cadastro usado pelos registros fica */
      FS.base = {};
      S.bl.foods.forEach(f => { if (daPessoa(f) || meus.has(f.id)) poe(M.fs, f.id, { o: '', g: 0, t: 'x' }); });
      await save(); await Store.put('meta', { id: 'bolus', value: S.bl });
    }
    FS.base = {}; FS.stamp = {}; FS.bad = {}; FS.seq = 0; FS.conf = []; FS.last = 0; FS.sub = ''; FS.st = 'conta'; FL.queue = []; await fsSave(); await fsQSave();
  }
  /* idempotente: pode ser repetida depois de o app ter sido fechado no meio. manter = a pessoa já está numa conta nova (não encerra a sessão) */
  async function limpar(novaGen, manter) {
    await load(); M.at = M.at || Date.now();
    if (!M.job) {   /* anota ANTES de mexer em qualquer coisa o que este aparelho sincronizava */
      let sub = '', fs = false;
      try { if (typeof cpsLoad === 'function') { await cpsLoad(); sub = CP.sub; } } catch (e) { }
      try { if (typeof FS !== 'undefined') { await fsLoad(); fs = !!(Object.keys(FS.base).length || FS.last); } } catch (e) { }
      M.at = Date.now(); M.job = { sub, fs, manter: !!manter, gen: novaGen || 0, quem: sub || contaAtual() };
    }
    await save();
    if (!M.job.manter) await esqueceCredenciais();
    if (await pronto()) {
      await parar();
      try {
        await expurgarPerfil(M.job); await expurgarAlimentos(M.job);
        if (M.job.quem) await TB_PROV.esquecer(M.job.quem);   /* a chave de assinatura da conta excluída também sai */
        if (M.job.gen && M.job.quem) M.gens[idH(M.job.quem)] = M.job.gen;
        M.job = null; await save();
      } catch (e) { console.error(e); }   /* falhou: fica pendente, nada sincroniza e tenta na próxima abertura */
    }
    if (!manter) { try { window.dispatchEvent(new CustomEvent('tb-auth', { detail: { type: 'disconnected' } })); } catch (e) { } }
    try { render(); } catch (e) { }
    return !M.job;
  }
  const contaExcluida = (novaGen, manter) => limpando || (limpando = limpar(novaGen, manter).finally(() => { limpando = null; }));
  /* instalação nova (ou outro histórico) entrando numa identidade que teve conta excluída: o que já está aqui e não é da nuvem não sobe sozinho */
  async function reter() {
    if (!(await pronto())) return false;
    if (typeof cpsLocal === 'function') { await cpsLoad(); await segurarPerfil(); }
    if (typeof FS !== 'undefined' && S.bl && Array.isArray(S.bl.foods)) { await fsLoad(); S.bl.foods.forEach(f => { const h = hf(f), b = FS.base[f.id]; if (h && !(b && !b.del && b.h === h) && daPessoa(f) && !M.fs[f.id]) poe(M.fs, f.id, { o: '', g: 0, t: 'x' }); }); }
    M.reter = false; await save(); return true;
  }

  /* ---------- comprovação de origem ---------- */
  const limpo = v => {   /* mesma impressão antes e depois de o app normalizar o registro: campos vazios não contam */
    if (Array.isArray(v)) return v.length ? v.map(limpo) : undefined;
    if (v && typeof v === 'object') { const o = {}; Object.keys(v).forEach(k => { const x = limpo(v[k]); if (x !== undefined) o[k] = x; }); return Object.keys(o).length ? o : undefined; }
    return v === null ? undefined : v;
  };
  const marca = (chave, v) => sha(pvCanon([chave, limpo(v) === undefined ? null : limpo(v)]));
  const semUt = f => { const d = fsPack(f); if (d) delete d.ut; return d; };
  async function retrato() {
    const local = await cpsLocal(), r = { cps: {}, fs: {}, wt: {}, val: {} };
    Object.keys(local).forEach(id => { if (id !== 'p:wtHist') { r.cps[id] = cpsHash(id, local[id]); r.val[id] = local[id]; } });
    ((S.profile && S.profile.wtHist) || []).forEach(e => { r.wt[chaveWt(e)] = e; r.val['w:' + chaveWt(e)] = e; });
    ((S.bl && S.bl.foods) || []).forEach(f => { r.fs[f.id] = hf(f); r.val['f:' + f.id] = semUt(f); });
    return r;
  }
  const pede = async (path, body) => window.TB_HTTP(LK.api + path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: await licAuth() }, body, timeout: 15000 });
  /* manifesto da cópia: a impressão de cada item DESTA conta, assinada pela chave deste aparelho. Funciona sem internet. O que está retido não entra. */
  async function manifesto() {
    await load(); await cpsLoad(); await fsLoad();
    const sub = CP.sub || FS.sub || contaAtual(); if (!sub) return null;
    const c = await dig(sub), g = M.gens[idH(sub)] || 0;
    const r = await retrato(), items = {}, livre = (l, h) => !(l || []).some(e => (h === undefined || e.h === h) && vale(e, c, g));
    for (const id of Object.keys(r.cps)) if (livre(M.cps[id], r.cps[id])) items[id] = await marca(id, r.val[id]);
    for (const x of Object.keys(r.wt)) if (livre(M.wt[x])) items['w:' + x] = await marca('w:' + x, r.wt[x]);
    for (const id of Object.keys(r.fs)) if (livre(M.fs[id])) items['f:' + id] = await marca('f:' + id, r.val['f:' + id]);
    return TB_PROV.manifesto(sub, g, items);
  }
  const limpaMan = m => m && typeof m === 'object' && m.v === 1 && /^[0-9a-f]{64}$/.test(m.c) && Number.isSafeInteger(m.g) && typeof m.k === 'string' && Number.isSafeInteger(m.t) && typeof m.s === 'string'
    && m.items && typeof m.items === 'object' && !Array.isArray(m.items) && Object.keys(m.items).length <= 5000 ? { v: 1, c: m.c, g: m.g, k: m.k, t: m.t, items: m.items, s: m.s } : null;
  const onde = chave => chave.startsWith('f:') ? [M.fs, chave.slice(2)] : chave.startsWith('w:') ? [M.wt, chave.slice(2)] : [M.cps, chave];
  /* o SERVIDOR confere o manifesto antes de qualquer item dele poder ser enviado; sem resposta, continua retido */
  async function conferir() {
    await load(); await prepEu(); if (!eu) return;
    for (const mid of Object.keys(M.man)) {
      const m = M.man[mid]; if (m.c !== eu) continue;   /* de outra conta: nem é enviado; fica retido */
      let ok = false;
      if (m.g === gen()) {
        const r = await pede('/v1/user/verify', { m }); if (r.status !== 200 || !r.data) continue; ok = r.data.ok === true;
      }
      const r = await retrato();
      for (const k of Object.keys(m.items)) {
        const [mapa, id] = onde(k), l = mapa[id]; if (!l || !l.some(e => e.t === 'p' && e.m === mid)) continue;
        if (!ok) { mapa[id] = l.map(e => e.t === 'p' && e.m === mid ? { ...e, t: 'r' } : e); continue; }
        mapa[id] = l.filter(e => e.t !== 'r' && !(e.t === 'p' && e.m === mid)); if (!mapa[id].length) delete mapa[id];
        const h = k.startsWith('f:') ? r.fs[id] : k.startsWith('w:') ? '' : r.cps[id]; M.imp[k] = { h, t: m.t };
      }
      delete M.man[mid]; await save();
    }
  }
  /* item liberado de uma cópia e ainda igual ao dela: vai com a data da cópia (o servidor não o deixa passar por cima de algo mais novo) */
  const importado = (k, h) => (M && M.imp[k] && M.imp[k].h === h ? M.imp[k].t : 0);
  /* depois de restaurar: tudo o que a cópia trouxe de diferente fica retido até o servidor comprovar a origem (nada é apagado do aparelho) */
  async function restaurado(man, antes) {
    await pronto(); await cpsLoad(); await fsLoad(); await prepEu();
    const depois = await retrato(), mid = man ? man.s.slice(0, 24) : ''; let semProva = 0;
    const trata = async (k, extra) => {
      const [mapa, id] = onde(k), prova = !!man && man.items[k] === await marca(k, depois.val[k]);
      poe(mapa, id, prova ? { ...extra, t: 'p', m: mid, o: man.c, g: man.g } : { ...extra, t: 'r', o: '?', g: 0 });
      delete M.imp[k]; if (prova) M.man[mid] = man; else semProva++;
    };
    for (const id of Object.keys(depois.cps)) if (depois.cps[id] !== antes.cps[id]) await trata(id, { h: depois.cps[id] });
    for (const id of Object.keys(depois.fs)) if (depois.fs[id] !== antes.fs[id]) await trata('f:' + id, {});
    const novos = Object.keys(depois.wt).filter(k => !antes.wt[k]); for (const k of novos) await trata('w:' + k, {});
    /* o histórico de peso da conta deste aparelho não pode encolher na nuvem por causa de uma cópia */
    if (CP.sub && S.profile && novos.length) {
      const meus = Object.values(antes.wt).filter(e => !pesoRetido(e));
      if (meus.length) { S.profile = pfClean({ ...S.profile, wtHist: cpsUnionWt(S.profile.wtHist, meus) }); try { await pfSave(); } catch (e) { } }
    }
    CP.pend = {}; await cpsSave(); await save();
    if (semProva) { try { toast('Parte dos dados restaurados não tem origem comprovada: fica só neste aparelho e não é enviada à conta.'); } catch (e) { } }
  }
  async function concluir() { if (!M.pend) return; await restaurado(M.pend.man || null, M.pend.antes); M.pend = null; await save(); }
  async function comOrigem(man, fazer) {
    restaurando++;
    try {
      await parar(); await pronto(); await cpsLoad(); await prepEu();
      const a = await retrato(); delete a.val; M.pend = { man, antes: a }; await save();   /* gravado ANTES: se o app fechar no meio, a retenção é feita na abertura */
      try { return await fazer(); }
      finally { if (!Store.frozen) await concluir(); }
    } finally { restaurando--; }
  }
  if (typeof restoreBackup === 'function') {
    const orig = restoreBackup;
    restoreBackup = async function (replace) {
      await load(); if (!S.rest) return orig.apply(this, arguments);
      const eu2 = this, args = arguments, man = S.rest.prov || null;
      if (replace) { M.desfazer = await manifesto(); await save(); }
      return comOrigem(man, () => orig.apply(eu2, args));
    };
  }
  if (typeof rsUndo === 'function') {
    const orig = rsUndo;
    rsUndo = async function () { await load(); const eu2 = this; return comOrigem(M.desfazer || null, () => orig.apply(eu2)); };
  }
  const temSemProva = () => !!M && [M.cps, M.fs, M.wt].some(m => Object.values(m).some(l => l.some(e => e.t === 'r')));
  if (typeof bkValidate === 'function') { const orig = bkValidate; bkValidate = function (j) { const r = orig.apply(this, arguments); r.prov = limpaMan(j && j.prov); return r; }; }
  if (typeof backupTextReady === 'function') {
    const orig = backupTextReady;
    backupTextReady = async function () {
      const t = await orig.apply(this, arguments); if (!t) return t;
      const j = JSON.parse(t), m = await manifesto(); if (m) j.prov = m;
      if (j.integrity) { delete j.integrity; const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(j))); j.integrity = { algorithm: 'SHA-256', checksum: [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join('') }; }
      return JSON.stringify(j);
    };
  }

  /* ---------- duas contas no mesmo aparelho: cada uma com a sua base, fila e alimentos ---------- */
  async function trocarAlimentos(sub) {
    await load(); await pronto(); await fsLoad(); await prepEu();
    if (!sub || FS.sub === sub) return;
    if (!FS.sub) { await cpsLoad(); if (CP.sub && CP.sub !== sub) FS.sub = CP.sub; else { FS.sub = sub; await fsSave(); return; } }   /* instalação antiga: o que há é da conta que sincronizava */
    if (!S.bl || !Array.isArray(S.bl.foods)) return;
    const de = FS.sub, o = await dig(de), g = M.gens[idH(de)] || 0, para = await dig(sub);
    fsScan();
    const itens = {}; S.bl.foods.forEach(f => { if (!seguraAlimento(f) && ((FS.base[f.id] && !FS.base[f.id].del) || (FL.queue || []).some(x => x.id === f.id))) itens[f.id] = JSON.parse(JSON.stringify(f)); });
    await Store.put('meta', { id: FS_ARQ + cpsH(de), value: { base: FS.base, queue: FL.queue, itens } });
    S.bl.foods.forEach(f => { if (daPessoa(f) && !M.fs[f.id]) poe(M.fs, f.id, { o, g, t: 's', h: hf(f) }); });   /* o que é da conta anterior não vai para a nova */
    let arq = null; try { arq = (await Store.all('meta')).find(x => x.id === FS_ARQ + cpsH(sub)); } catch (e) { } const a = (arq && arq.value) || {};
    const soX = id => { const l = (M.fs[id] || []).filter(e => e.t === 'x'); if (l.length) M.fs[id] = l; else delete M.fs[id]; };
    Object.keys(a.itens || {}).forEach(id => { const i = S.bl.foods.findIndex(f => f.id === id), novo = a.itens[id]; if (i >= 0) S.bl.foods[i] = novo; else S.bl.foods.push(novo); soX(id); });
    (a.queue || []).forEach(x => { if (x.op === 'delete') S.bl.foods = S.bl.foods.filter(f => f.id !== x.id); });
    S.bl.foods.forEach(f => {
      const l = M.fs[f.id]; if (!l) return; const meu = l.find(e => e.t === 's' && e.o === para); if (!meu) return;
      M.fs[f.id] = l.filter(e => e !== meu); if (meu.h !== hf(f)) poe(M.fs, f.id, { o: '?', g: 0, t: 'r' }); if (!M.fs[f.id].length) delete M.fs[f.id];   /* mudou enquanto a outra conta usava */
    });
    FS.base = a.base || {}; FL.queue = a.queue || []; FS.seq = 0; FS.stamp = {}; FS.bad = {}; FS.conf = []; FS.sub = sub;
    await save(); await Store.put('meta', { id: 'bolus', value: S.bl }); await fsSave(); await fsQSave();
  }
  const trocarConta = () => trocando || (trocando = (async () => { if (typeof FS !== 'undefined') await trocarAlimentos(contaAtual()); })().catch(e => { console.error(e); throw e; }).finally(() => { trocando = null; }));

  /* o servidor informou que esta identidade teve uma conta excluída (login, ou sincronização recusada). Trata ANTES de qualquer envio. */
  async function tratarGeracao(sub, g) {
    await load(); if (!sub || !(g > (M.gens[idH(sub)] || 0))) return false;   /* nada novo: quem chamou espera o intervalo normal, sem repetir em seguida */
    await pronto(); await parar();
    let era = false; try { await cpsLoad(); era = CP.sub === sub; } catch (e) { }
    try { await Store.del('meta', CP_ARQ + cpsH(sub)); await Store.del('meta', FS_ARQ + cpsH(sub)); } catch (e) { }   /* arquivo local da conta excluída nunca é recarregado */
    M.at = Date.now();
    if (era) { await contaExcluida(g, true); return true; }   /* aparelho que sincronizava a conta excluída (estava sem internet ou fechado) */
    M.reter = true; await save();   /* instalação nova ou outro histórico: nada do que já está aqui sobe sozinho */
    /* só o que era desta identidade (ou de ninguém): o estado de outra conta deste aparelho não é mexido */
    try { await fsLoad(); if (!FS.sub || FS.sub === sub) { FS.base = {}; FS.seq = 0; FL.queue = []; await fsSave(); await fsQSave(); } if (!CP.sub || CP.sub === sub) { CP.pend = {}; CP.del = {}; } } catch (e) { }
    if (await reter()) { M.gens[idH(sub)] = g; await save(); }
    return true;
  }
  const geracao = (sub, g) => tratando || (tratando = tratarGeracao(sub, g).catch(e => console.error(e)).finally(() => { tratando = null; }));
  if (typeof restoreBackup === 'function') {
    const orig = restoreBackup;
    restoreBackup = async function (replace) {
      await load(); if (!M.at) return orig.apply(this, arguments);   /* qualquer cópia, sem confiar na data do aparelho que a gerou */
      restaurando++; M.reter = true; await save(); await parar();
      try { return await orig.apply(this, arguments); }
      finally { try { if (!Store.frozen) await reter(); } finally { restaurando--; } }
    };
  }
  if (typeof rsUndo === 'function') {
    const orig = rsUndo;
    rsUndo = async function () {
      await load(); if (!M.at) return orig.apply(this, arguments);
      M.reter = true; await save(); await parar();
      try { return await orig.apply(this, arguments); } finally { if (!Store.frozen) await reter(); }
    };
  }
  /* abertura: retoma o que ficou pela metade */
  setTimeout(() => load().then(async () => { if (M.job) await contaExcluida(0, M.job.manter); if (M.reter) await reter(); if (M.pend) { restaurando++; try { await concluir(); } finally { restaurando--; } } }).catch(e => console.error(e)), 0);
  const ficou = 'Glicemias, aplicações de insulina, exames, refeições, tratamento e relatórios continuam neste aparelho.';
  function aviso(titulo) {
    openSheet(`<h2>${titulo}</h2><p style="margin:0 0 10px">O servidor confirmou a exclusão da conta e dos dados sincronizados. ${M && M.job ? 'A limpeza das cópias neste aparelho termina na próxima abertura.' : 'As cópias deles neste aparelho (perfil, preferências e alimentos pessoais que nenhum registro usa) também saíram.'}</p>
      <p class="hint" style="margin:0 0 10px">${ficou} Os alimentos usados neles também ficam, sem voltar para a nuvem.</p>
      <p class="hint" style="margin:0 0 12px">Cópias no seu Google Drive, arquivos exportados e dados enviados a provedores de IA não foram apagados.</p><button class="btn pri full" type="button" data-act="ct-ok">Entendi</button>`);
  }
  window.TB_CONTA = {
    async recriar() { try { const t = await SEC.getCfg('g-fresh'); return typeof t === 'number' && Date.now() - t < FRESCO; } catch (e) { return false; } },
    async sessaoOk() { try { await SEC.setCfg('g-fresh', false); } catch (e) { } },
    contaExcluida, aviso, bloqueado, gen, geracao, segura, seguraAlimento, soltaAlimento, pesos, pesosRetidos, trocarConta, conferir, importado, manifesto
  };
  /* só um login feito pela pessoa, há pouco, permite criar a conta de novo depois de uma exclusão */
  window.addEventListener('tb-auth', ev => { if (ev && ev.detail && ev.detail.type === 'connected') SEC.setCfg('g-fresh', Date.now()).catch(() => { }); });

  const say = t => { const el = document.getElementById('del-msg'); if (el) el.textContent = t; };
  function ask() {
    openSheet(`<h2>Excluir a conta?</h2><p style="margin:0 0 10px">A exclusão é <b>definitiva</b>. Do servidor saem a conta (e-mail e nome), os aparelhos, a <b>licença, inclusive a vitalícia</b>, e o perfil, as preferências, o histórico de peso e os alimentos sincronizados.</p>
      <p style="margin:0 0 10px">Neste aparelho também saem as cópias do que era sincronizado: perfil (nome, foto, nascimento, sexo, altura, peso e histórico de peso), preferências de aparência e organização e alimentos pessoais que nenhum registro usa.</p>
      <p class="hint" style="margin:0 0 10px"><b>Ficam neste aparelho:</b> glicemias, insulina, exames, refeições, tratamento, relatórios e os alimentos usados neles.</p>
      <p class="hint" style="margin:0 0 10px">Você pode entrar de novo com o mesmo Google: começa uma conta nova, sem os dados excluídos. Nada é recuperado nem reenviado, e o teste gratuito já usado não recomeça. Os alimentos que ficarem aqui não voltam a sincronizar.</p>
      <p class="hint" style="margin:0 0 10px">No servidor ficam, sem vínculo com a conta: pagamentos exigidos por lei, o controle do teste gratuito e um marcador da exclusão. Se houver um pagamento em andamento, não o conclua.</p>
      <p class="hint" style="margin:0 0 12px">Cópias no seu Google Drive, arquivos exportados e o que você enviou a um provedor de IA não são apagados: apague-os (ou peça a exclusão) onde estão.</p>
      <label class="fl" for="del-t">Digite EXCLUIR para confirmar</label><input class="in" id="del-t" autocomplete="off" autocapitalize="characters" placeholder="EXCLUIR">
      <p class="hint" style="margin:0 0 12px">Dúvidas e solicitações: ${contato}</p>
      <p class="hint" id="del-msg" role="status" style="margin:10px 0 0"></p>
      <div class="row" style="margin-top:12px"><button class="btn grow" type="button" data-act="close" autofocus>Cancelar</button><button class="btn gx-out-confirm grow" type="button" id="del-go" data-act="ct-del" disabled>Excluir conta</button></div>`);
  }
  let busy = false;
  async function run() {
    const t = document.getElementById('del-t'); if (busy || !t || t.value.trim().toUpperCase() !== 'EXCLUIR') return;
    const btn = document.getElementById('del-go'); busy = true; if (btn) btn.disabled = true; say('Excluindo…');
    const fail = why => say('A exclusão NÃO foi confirmada. ' + why + ' Se persistir, escreva para ' + MAIL + '.');
    try {
      if (window.TB_DRV_STATE) TB_DRV_STATE.idToken = null;   /* o servidor exige confirmação recente do Google */
      const idt = window.TB_DRV && TB_DRV.idToken ? await TB_DRV.idToken() : null;
      if (!idt) { fail('Não foi possível confirmar a sua conta Google. Entre de novo ou use a página na internet.'); return; }
      const r = await window.TB_HTTP(LK.api + '/v1/account/delete', { method: 'POST', headers: { 'content-type': 'application/json' }, body: { id_token: idt, confirm: 'EXCLUIR' }, timeout: 20000 });
      if (r.status === 200 && r.data && r.data.deleted === true) {
        await contaExcluida(r.data.gen);
        aviso('Conta excluída');
      } else if (r.status === 200) say('Não há conta no servidor para este Google. Nada foi excluído.');
      else fail('Erro ' + r.status + '. Tente de novo.');
    } catch (e) { fail('Sem resposta do servidor. Verifique a internet e tente de novo.'); }
    finally { busy = false; if (btn && btn.isConnected) btn.disabled = false; }
  }
  function open(k) {
    if (!apiOk() || !URLS[k]) return; const url = LK.api + URLS[k], B = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.Browser;
    if (B) B.open({ url }).catch(() => { }); else window.open(url, '_blank', 'noopener');
  }
  document.addEventListener('input', e => { if (e.target.id === 'del-t') { const b = document.getElementById('del-go'); if (b) b.disabled = e.target.value.trim().toUpperCase() !== 'EXCLUIR'; } });
  /* reabre o app para nenhuma tela continuar com o perfil ou as preferências antigas na memória */
  document.addEventListener('click', e => { if (e.target.closest('[data-act="ct-ok"]')) { closeSheet(); try { location.reload(); } catch (x) { } } });
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act="ct-del-ask"],[data-act="ct-del"],[data-act="ct-priv"],[data-act="ct-web-del"]'); if (!el) return;
    const a = el.dataset.act; if (a === 'ct-del-ask') ask(); else if (a === 'ct-del') run(); else open(a === 'ct-priv' ? 'priv' : 'del');
  });
  window.exclContaCard = () => `<h2 class="sec">Conta e política</h2><div class="card"><p class="hint" style="margin:0 0 10px">Privacidade, proteção de dados e solicitações sobre a conta: ${contato}</p>${!apiOk() ? '' : `<div class="stack"><button class="btn full" type="button" data-act="ct-priv">Política de privacidade</button>${signed() ? '<button class="btn full" type="button" data-act="ct-del-ask">Excluir conta</button>' : '<button class="btn full" type="button" data-act="ct-web-del">Excluir conta pela internet</button>'}${temSemProva() ? '<p class="hint" style="margin:0">Há dados restaurados sem origem comprovada. Eles ficam só neste aparelho e não são enviados a nenhuma conta.</p>' : ''}</div>`}</div>`;
  if (window.TB_DRV && TB_DRV.accountCard) {
    const card = TB_DRV.accountCard;
    TB_DRV.accountCard = () => card() + (apiOk() && signed() ? '<div class="stack" style="margin-top:10px"><button class="btn full" type="button" data-act="ct-del-ask">Excluir conta</button></div>' : '');
  }
})();
