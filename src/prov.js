/* Assinatura deste aparelho: uma chave ECDSA por conta. A privada é NÃO exportável e fica no banco do app; só a pública vai para o servidor.
   Todo envio à nuvem com itens vai assinado. Sem chave registrada, o servidor recusa e nada é gravado. */
(function () {
  if (typeof window === 'undefined') return;
  const PVK = 'prov-key'; let chaves = null, criando = null;
  const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(x => x.toString(16).padStart(2, '0')).join('');
  const conta = s => sha('tb-del-v1|s|' + s);   /* impressão da conta: a mesma que o servidor calcula */
  const b64 = u => btoa(String.fromCharCode(...new Uint8Array(u))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const ler = async () => chaves || (chaves = (((await Store.all('meta')).find(x => x.id === PVK) || {}).keys) || {});
  const gravar = () => Store.put('meta', { id: PVK, keys: chaves });
  const assina = async (priv, msg) => b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, priv, new TextEncoder().encode(msg)));
  const atual = () => (typeof LK !== 'undefined' && LK.payload && LK.payload.sub) || '';
  const geracao = () => (window.TB_CONTA && TB_CONTA.gen ? TB_CONTA.gen() : 0);
  /* chave da conta em uso; registra uma nova (com conexão) se não houver ou se a conta foi recriada */
  async function chave(g) {
    const sub = atual(); if (!sub) return null; if (g === undefined) g = geracao();
    const c = await conta(sub); await ler(); if (chaves[c] && chaves[c].g === g) return { c, ...chaves[c] };
    if (!criando) criando = (async () => {
      const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']), pub = await crypto.subtle.exportKey('jwk', par.publicKey);
      const r = await window.TB_HTTP(LK.api + '/v1/user/key', { method: 'POST', headers: { 'content-type': 'application/json', authorization: await licAuth() }, body: { x: pub.x, y: pub.y, gen: g }, timeout: 15000 });
      if (r.status !== 200 || !r.data || !r.data.kid) return;
      chaves[c] = { k: r.data.kid, g, priv: par.privateKey, n: Date.now() }; await gravar();
    })().finally(() => { criando = null; });
    await criando; return chaves[c] && chaves[c].g === g ? { c, ...chaves[c] } : null;
  }
  async function assinar(path, body) {
    const k = await chave(body.gen || 0); if (!k) return undefined;
    const n = chaves[k.c].n = Math.max(chaves[k.c].n + 1, Date.now()); await gravar();
    return { k: k.k, n, s: await assina(k.priv, pvSync(path, k.c, k.g, k.k, n, body.items)) };
  }
  async function recusada() { const sub = atual(); if (!sub) return; const c = await conta(sub); await ler(); if (chaves[c]) { delete chaves[c]; await gravar(); } }
  async function esquecer(sub) { const c = await conta(sub); await ler(); if (chaves[c]) { delete chaves[c]; await gravar(); } }
  /* manifesto de uma cópia: assinado com a chave já registrada da conta dona dos dados (funciona sem internet); sem chave, não há manifesto */
  async function manifesto(sub, g, itens) {
    const c = await conta(sub); await ler(); const k = chaves[c]; if (!k || k.g !== g) return null;
    const m = { v: 1, c, g, k: k.k, t: Date.now(), items: itens }; m.s = await assina(k.priv, pvMan(m)); return m;
  }
  window.TB_PROV = { conta, chave, assinar, recusada, esquecer, manifesto };
})();
