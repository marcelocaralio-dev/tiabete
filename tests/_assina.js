// Assina pedidos de sincronização feitos direto ao Worker nos testes, como um aparelho autorizado faria.
const pv = require('../src/prov-core.js');
const b64 = u => Buffer.from(u).toString('base64url');
module.exports = (app, env, db) => {
  const chaves = new Map();
  return async (path, body, auth) => {
    if (!/\/v1\/(user|foods)\/sync$/.test(path) || !auth || !body || !body.items || !body.items.length || body.prov) return body;
    const d = db.raw.prepare('SELECT sub FROM devices WHERE id=?').get(String(auth).slice(7).split('.')[0]); if (!d) return body;
    const g = body.gen || 0; let k = chaves.get(auth + g);
    if (!k) {
      const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']), pub = await crypto.subtle.exportKey('jwk', par.publicKey);
      const r = await app(new Request('https://w.test/v1/user/key', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '1.1.1.1', authorization: auth }, body: JSON.stringify({ x: pub.x, y: pub.y, gen: g }) }), env), j = await r.json();
      if (!j.kid) return body;
      chaves.set(auth + g, k = { kid: j.kid, priv: par.privateKey, n: 0 });
    }
    const n = ++k.n, c = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('tb-del-v1|s|' + d.sub)));
    return { ...body, prov: { k: k.kid, n, s: b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k.priv, new TextEncoder().encode(pv.pvSync(path, c, g, k.kid, n, body.items)))) } };
  };
};
function hex(buf) { return Buffer.from(buf).toString('hex'); }
