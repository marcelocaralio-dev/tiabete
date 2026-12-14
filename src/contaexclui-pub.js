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
  /* { at: quando uma exclusão foi conhecida, gens: {identidade: geração tratada}, job: limpeza pendente, reter: restauração a segurar,
       cps: {id: impressão}, fs: {id: 1}, wt: {"data|peso": 1} } */
  let M = null, lendo = null, limpando = null, restaurando = 0, tratando = null;
  const vazio = () => ({ at: 0, gens: {}, job: null, reter: false, cps: {}, fs: {}, wt: {} });
  const load = () => M ? Promise.resolve(M) : lendo || (lendo = (async () => { let v = null; try { v = await SEC.getCfg(KEY); } catch (e) { } M = M || { ...vazio(), ...(v && typeof v === 'object' ? v : {}) }; lendo = null; return M; })());
  const save = async () => { try { await SEC.setCfg(KEY, M); } catch (e) { console.error(e); } };
  const idH = sub => typeof cpsH === 'function' ? cpsH(sub) : String(sub);
  const contaAtual = () => (typeof LK !== 'undefined' && LK.payload && LK.payload.sub) || (typeof CP !== 'undefined' && CP.sub) || '';
  /* geração que este aparelho já tratou para a conta em uso: vai em todo pedido de sincronização; o servidor recusa se estiver atrasada */
  const gen = () => (M && M.gens[idH(contaAtual())]) || 0;
  /* valor antigo de perfil/preferência: não é enviado. Alterado pela pessoa = dado novo, deixa de ser segurado. */
  function segura(id, h) { if (!M || M.cps[id] === undefined) return false; if (M.cps[id] === h) return true; solta(id); return false; }
  function solta(id) { if (M && M.cps[id] !== undefined) { delete M.cps[id]; save(); } }
  /* alimento antigo: fica só no aparelho (nenhuma marcação automática o libera). Para sincronizar, a pessoa cria uma cópia dele. */
  const seguraAlimento = f => !!(M && f && M.fs[f.id] !== undefined);
  function soltaAlimento(id) { if (M && M.fs[id] !== undefined) { delete M.fs[id]; save(); } }
  /* histórico de peso: os lançamentos antigos ficam no aparelho e nunca vão junto com um peso novo */
  const chaveWt = e => e.d + '|' + e.kg;
  const pesos = l => Array.isArray(l) ? l.filter(e => !(M && M.wt[chaveWt(e)])) : l;
  const pesosRetidos = l => (Array.isArray(l) ? l : []).filter(e => M && M.wt[chaveWt(e)]);
  const bloqueado = async () => { await load(); return !!(limpando || restaurando || tratando || M.job || M.reter); };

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
  /* marca o que há no aparelho e não é da nuvem, para não ser enviado. tudo = a conta foi excluída: nem o que já estava sincronizado volta */
  async function segurarPerfil(tudo) {
    const local = await cpsLocal();
    Object.keys(local).forEach(id => { const h = cpsHash(id, local[id]), B = CP.base[id]; if (id !== 'p:wtHist' && (tudo || !B || B.h !== h)) M.cps[id] = h; });
    const hist = (S.profile && S.profile.wtHist) || [], B = CP.base['p:wtHist'];
    if (tudo || !B || B.h !== cpsHash('p:wtHist', local['p:wtHist'] || [])) hist.forEach(e => { M.wt[chaveWt(e)] = 1; });
  }
  async function expurgarPerfil(job) {
    if (typeof cpsUnlink !== 'function') return;
    await cpsLoad();
    await segurarPerfil(true); await save();
    if (job.sub) {   /* este aparelho sincronizava: a cópia local do perfil e das preferências sai junto */
      await Store.del('meta', CP_ARQ + cpsH(job.sub));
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
      S.bl.foods.forEach(f => { if (fsSyncable(f) || meus.has(f.id)) M.fs[f.id] = 1; });
      await save(); await Store.put('meta', { id: 'bolus', value: S.bl });
    }
    FS.base = {}; FS.stamp = {}; FS.bad = {}; FS.seq = 0; FS.conf = []; FS.last = 0; FS.st = 'conta'; FL.queue = []; await fsSave(); await fsQSave();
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
        if (M.job.gen && M.job.quem) M.gens[idH(M.job.quem)] = M.job.gen;
        M.job = null; await save();
      } catch (e) { console.error(e); }   /* falhou: fica pendente, nada sincroniza e tenta na próxima abertura */
    }
    if (!manter) { try { window.dispatchEvent(new CustomEvent('tb-auth', { detail: { type: 'disconnected' } })); } catch (e) { } }
    try { render(); } catch (e) { }
    return !M.job;
  }
  const contaExcluida = (novaGen, manter) => limpando || (limpando = limpar(novaGen, manter).finally(() => { limpando = null; }));
  /* restauração (ou instalação nova) depois de uma exclusão: os valores que vieram não vão sozinhos para a conta nova */
  async function reter() {
    if (!(await pronto())) return false;
    if (typeof cpsLocal === 'function') { await cpsLoad(); await segurarPerfil(); }
    if (typeof FS !== 'undefined' && S.bl && Array.isArray(S.bl.foods)) { await fsLoad(); S.bl.foods.forEach(f => { const d = fsPack(f), b = FS.base[f.id]; if (d && !(b && !b.del && b.h === fsHash(d)) && (M.fs[f.id] !== undefined || fsSyncable(f))) M.fs[f.id] = 1; else delete M.fs[f.id]; }); }
    M.reter = false; await save(); return true;
  }
  /* o servidor informou que esta identidade teve uma conta excluída (login, ou sincronização recusada). Trata ANTES de qualquer envio. */
  async function tratarGeracao(sub, g) {
    await load(); if (!sub || !(g > (M.gens[idH(sub)] || 0))) return false;   /* nada novo: quem chamou espera o intervalo normal, sem repetir em seguida */
    await pronto(); await parar();
    let era = false; try { await cpsLoad(); era = CP.sub === sub; } catch (e) { }
    try { await Store.del('meta', CP_ARQ + cpsH(sub)); } catch (e) { }   /* arquivo local da conta excluída nunca é recarregado */
    M.at = Date.now();
    if (era) { await contaExcluida(g, true); return true; }   /* aparelho que sincronizava a conta excluída (estava sem internet ou fechado) */
    M.reter = true; await save();   /* instalação nova ou outro histórico: nada do que já está aqui sobe sozinho */
    try { FS.base = {}; FS.seq = 0; FL.queue = []; await fsSave(); await fsQSave(); CP.pend = {}; CP.del = {}; } catch (e) { }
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
  setTimeout(() => load().then(async () => { if (M.job) await contaExcluida(0, M.job.manter); if (M.reter) await reter(); }).catch(e => console.error(e)), 0);
  const ficou = 'Glicemias, aplicações de insulina, exames, refeições, tratamento e relatórios continuam neste aparelho.';
  function aviso(titulo) {
    openSheet(`<h2>${titulo}</h2><p style="margin:0 0 10px">O servidor confirmou a exclusão da conta e dos dados sincronizados. ${M && M.job ? 'A limpeza das cópias neste aparelho termina na próxima abertura.' : 'As cópias deles neste aparelho (perfil, preferências e alimentos pessoais que nenhum registro usa) também saíram.'}</p>
      <p class="hint" style="margin:0 0 10px">${ficou} Os alimentos usados neles também ficam, sem voltar para a nuvem.</p>
      <p class="hint" style="margin:0 0 12px">Cópias no seu Google Drive, arquivos exportados e dados enviados a provedores de IA não foram apagados.</p><button class="btn pri full" type="button" data-act="ct-ok">Entendi</button>`);
  }
  window.TB_CONTA = {
    async recriar() { try { const t = await SEC.getCfg('g-fresh'); return typeof t === 'number' && Date.now() - t < FRESCO; } catch (e) { return false; } },
    async sessaoOk() { try { await SEC.setCfg('g-fresh', false); } catch (e) { } },
    contaExcluida, aviso, bloqueado, gen, geracao, segura, solta, seguraAlimento, soltaAlimento, pesos, pesosRetidos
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
  window.exclContaCard = () => `<h2 class="sec">Conta e política</h2><div class="card"><p class="hint" style="margin:0 0 10px">Privacidade, proteção de dados e solicitações sobre a conta: ${contato}</p>${!apiOk() ? '' : `<div class="stack"><button class="btn full" type="button" data-act="ct-priv">Política de privacidade</button>${signed() ? '<button class="btn full" type="button" data-act="ct-del-ask">Excluir conta</button>' : '<button class="btn full" type="button" data-act="ct-web-del">Excluir conta pela internet</button>'}</div>`}</div>`;
  if (window.TB_DRV && TB_DRV.accountCard) {
    const card = TB_DRV.accountCard;
    TB_DRV.accountCard = () => card() + (apiOk() && signed() ? '<div class="stack" style="margin-top:10px"><button class="btn full" type="button" data-act="ct-del-ask">Excluir conta</button></div>' : '');
  }
})();
