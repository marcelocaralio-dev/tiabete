/* ================= Exclusão da conta (app) =================
   Só confirma a exclusão quando o servidor confirma. Os registros guardados neste aparelho não são apagados: o que sai é a conta, o vínculo e a sincronização. */
(function () {
  if (typeof window === 'undefined' || !window.TB_SECURE) return;
  const SEC = window.TB_SECURE, URLS = { priv: '/privacidade', del: '/excluir-conta' };
  const MAIL = 'gluxoapp@gmail.com', contato = `<a href="mailto:${MAIL}?subject=GLUXO%20-%20privacidade">${MAIL}</a>`;
  const apiOk = () => typeof LK !== 'undefined' && LK.cfg;
  const signed = () => !!(window.TB_DRV && TB_DRV.signedIn && TB_DRV.signedIn());
  async function contaExcluida() {
    let rt = null; try { rt = await SEC.get('g-refresh'); } catch (e) { }
    if (rt) { try { await Promise.race([window.TB_HTTP('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: { token: rt } }), new Promise(ok => setTimeout(ok, 6000))]); } catch (e) { } }
    try { await SEC.del('g-refresh'); } catch (e) { }
    try { await SEC.setCfg('g-profile', null); await SEC.setCfg('g-fresh', false); await SEC.setCfg('login-skip', true); } catch (e) { }
    const G = window.TB_DRV_STATE; if (G) { G.profile = null; G.conn = false; G.access = null; G.exp = 0; G.idToken = null; G.idAt = 0; G.pending = null; }
    try { if (typeof licSignOut === 'function') await licSignOut(); } catch (e) { }
    /* esquece o que já foi sincronizado, para nada ser reenviado */
    try { if (typeof cpsUnlink === 'function') { await cpsUnlink(); CP.del = {}; CP.lost = []; CP.last = 0; await cpsSave(); } } catch (e) { console.error(e); }
    try { if (typeof FS !== 'undefined') { await fsLoad(); FS.base = {}; FS.seq = 0; FS.conf = []; FS.last = 0; FS.st = 'conta'; FL.queue = []; await fsSave(); await fsQSave(); } } catch (e) { console.error(e); }
    try { window.dispatchEvent(new CustomEvent('tb-auth', { detail: { type: 'disconnected' } })); } catch (e) { }
    try { render(); } catch (e) { }
  }
  window.TB_CONTA = {
    async recriar() { try { return !!(await SEC.getCfg('g-fresh')); } catch (e) { return false; } },
    async sessaoOk() { try { await SEC.setCfg('g-fresh', false); } catch (e) { } },
    contaExcluida
  };
  /* só um login feito pela pessoa permite criar a conta de novo depois de uma exclusão */
  window.addEventListener('tb-auth', ev => { if (ev && ev.detail && ev.detail.type === 'connected') SEC.setCfg('g-fresh', true).catch(() => { }); });

  const say = t => { const el = document.getElementById('del-msg'); if (el) el.textContent = t; };
  function ask() {
    openSheet(`<h2>Excluir a conta?</h2><p style="margin:0 0 10px">A exclusão é <b>definitiva</b>. Do servidor saem a conta (e-mail e nome), os aparelhos, a <b>licença, inclusive a vitalícia</b>, e o perfil, as preferências, o histórico de peso e os alimentos sincronizados.</p>
      <p class="hint" style="margin:0 0 10px">Ficam, sem vínculo com a conta: registros de pagamento exigidos por lei e o controle do teste gratuito. Se houver um pagamento em andamento, não o conclua.</p>
      <p class="hint" style="margin:0 0 12px">Os registros <b>neste aparelho</b> e as cópias no seu Drive não são apagados.</p>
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
        await contaExcluida();
        openSheet(`<h2>Conta excluída</h2><p style="margin:0 0 12px">O servidor confirmou a exclusão. Os registros deste aparelho continuam aqui.</p><button class="btn pri full" type="button" data-act="close">Entendi</button>`);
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
