// Exclusão de conta e privacidade: Worker real sobre SQLite, sem rede. Rápido.
process.removeAllListeners('warning');
const fs = require('fs'), path = require('path'), nc = require('crypto');
const { DatabaseSync } = require('node:sqlite');
const core = require('../src/licensecore.js');
const ROOT = path.join(__dirname, '..'), rd = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let fail = 0, n = 0; const ok = (c, m) => { n++; console.log((c ? 'OK    ' : 'FALHA ') + m); if (!c) fail++; };
const b64u = u => core.licB64u(new Uint8Array(u)), enc = t => new TextEncoder().encode(t);
function d1() {
  const db = new DatabaseSync(':memory:'); for (const f of fs.readdirSync(path.join(ROOT, 'worker/migrations')).sort()) db.exec(rd('worker/migrations/' + f));
  const api = { raw: db, failOn: null, prepare(sql) { return { bind(...a) { const exec = m => { if (api.failOn && api.failOn.test(sql)) throw new Error('falha simulada'); return db.prepare(sql)[m](...a); };
    return { exec, first: async () => exec('get') || null, all: async () => ({ results: exec('all') }), run: async () => { exec('run'); return {}; } }; } }; },
    async batch(list) { db.exec('BEGIN'); try { list.forEach(s => s.exec('run')); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } } };
  return api;
}
(async () => {
  const lic = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const g = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const gJwk = Object.assign(await crypto.subtle.exportKey('jwk', g.publicKey), { kid: 'k1', alg: 'RS256', use: 'sig' });
  const CID = 'app.apps.googleusercontent.com', WEB = 'web.apps.googleusercontent.com', T = { now: Date.UTC(2026, 11, 13, 12) };
  const tok = async (sub, o = {}) => { const h = b64u(enc(JSON.stringify({ alg: 'RS256', kid: 'k1' }))), p = b64u(enc(JSON.stringify({ iss: 'https://accounts.google.com', aud: o.aud || CID, sub, email: sub + '@x.com', name: 'Nome ' + sub, iat: Math.floor(T.now / 1000) - (o.age || 5), exp: Math.floor(T.now / 1000) + 3000 }))); return `${h}.${p}.${b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', g.privateKey, enc(h + '.' + p)))}`; };
  let mpOrder = null;
  const fetchStub = async url => url.includes('oauth2/v3/certs') ? new Response(JSON.stringify({ keys: [gJwk] })) : url.includes('/v1/orders/') && mpOrder ? new Response(JSON.stringify(mpOrder)) : new Response('{}', { status: 500 });
  const { createApp } = await import('../worker/src/index.js');
  const toml = rd('worker/wrangler.toml'), OFICIAL = (/^PRIVACY_CONTACT = "([^"]*)"/m.exec(toml) || [])[1];
  const db = d1(), env = { DB: db, PRIVACY_CONTACT: OFICIAL, GOOGLE_CLIENT_ID: CID, PUBLIC_URL: 'https://w.test', MP_ACCESS_TOKEN: 't', MP_WEBHOOK_SECRET: 's', DEVICE_HMAC_KEY: 'k'.repeat(32), LICENSE_PRIVATE_JWK: JSON.stringify(await crypto.subtle.exportKey('jwk', lic.privateKey)) };
  const app = createApp({ fetch: fetchStub, now: () => T.now });
  const assina = require('./_assina.js')(app, env, db);
  const call = async (p, body, auth, extra) => { body = await assina(p, body, auth); const r = await app(new Request('https://w.test' + p, { method: 'POST', headers: Object.assign({ 'content-type': 'application/json', 'cf-connecting-ip': '1.1.1.1' }, auth ? { authorization: auth } : {}, extra || {}), body: JSON.stringify(body || {}) }), env); return { s: r.status, j: await r.json() }; };
  const get = async (p, e) => { const r = await app(new Request('https://w.test' + p), Object.assign({}, env, e || {})); return { s: r.status, t: await r.text() }; };
  const q = (sql, ...a) => db.raw.prepare(sql).all(...a), count = (t, w, ...a) => q(`SELECT COUNT(*) AS n FROM ${t} WHERE ${w}`, ...a)[0].n;
  const login = async (sub, dev, extra) => { const r = await call('/v1/session', Object.assign({ id_token: await tok(sub), device_id: dev, device_name: 'Cel', install_id: dev, install_secret: 'segredo-' + dev, device_hint: nc.createHash('md5').update(dev).digest('hex').slice(0, 16) }, extra || {})); return { r, auth: r.j.device_secret ? `Device ${dev}.${r.j.device_secret}` : null }; };
  const food = { name: 'Arroz', basis: 'g', unit: 'g', carb: 28 };
  const A1 = 'devA1-aaaaaaaaaaaa', A2 = 'devA2-aaaaaaaaaaaa', B1 = 'devB1-bbbbbbbbbbbb';
  const a1 = await login('sub-A', A1), a2 = await login('sub-A', A2), b1 = await login('sub-B', B1);
  ok(a1.r.s === 200 && a2.r.s === 200 && b1.r.s === 200, '1. autenticação: login das duas contas funciona');
  for (const a of [a1, b1]) {
    const u = await call('/v1/user/sync', { since: 0, items: [{ id: 'p:name', base: 0, d: 'Fulano' }, { id: 'p:weight', base: 0, d: 70 }] }, a.auth);
    await call('/v1/user/sync', { since: 0, items: [{ id: 'p:weight', base: 1, d: 71 }] }, a.auth);
    const f = await call('/v1/foods/sync', { since: 0, items: [{ id: 'f1', base: 0, d: food }] }, a.auth);
    ok(u.j.applied.length === 2 && f.j.applied.length === 1, '2. sincronização autorizada funciona (' + (a === a1 ? 'A' : 'B') + ')');
  }
  const ins = (id, status, extra) => db.raw.prepare('INSERT INTO orders(id,sub,price_cents,currency,status,created_at,updated_at,mp_order_id,mp_payment_id) VALUES(?,?,2990,\'BRL\',?,?,?,?,?)').run(id, 'sub-A', status, ...(extra || [T.now, T.now, null, null]));
  ins('ord_pago', 'paid', [T.now, T.now, 'MP1', 'pay1']); ins('ord_falho', 'failed'); ins('ord_velho', 'pending', [T.now - 30 * 864e5, T.now, null, null]); ins('ord_aberto', 'pending', [T.now, T.now, 'MP2', null]);
  db.raw.prepare("INSERT INTO licenses(sub,status,price_cents,currency,order_id,updated_at) VALUES('sub-A','active',2990,'BRL','ord_pago',?)").run(T.now);
  const trialBefore = q("SELECT trial_started_at AS t FROM accounts WHERE sub='sub-A'")[0].t;
  const del = async (body, extra) => call('/v1/account/delete', body, undefined, extra);
  /* 3. autorização */
  ok((await call('/v1/account/delete', { confirm: 'EXCLUIR' }, a1.auth)).s === 401, '3. segredo do aparelho sozinho não exclui');
  const forged = (await tok('sub-B')).split('.'), mine = (await tok('sub-A')).split('.');
  ok((await del({ id_token: [mine[0], forged[1], mine[2]].join('.'), confirm: 'EXCLUIR' })).s === 401, '3. token adulterado para outra conta é recusado');
  ok((await del({ id_token: await tok('sub-A', { aud: 'outro' }), confirm: 'EXCLUIR' })).s === 401, '3. token de outro aplicativo é recusado');
  ok((await del({ id_token: await tok('sub-A', { age: 3600 }), confirm: 'EXCLUIR' })).j.error === 'stale_id_token', '3. confirmação antiga do Google é recusada');
  ok((await del({ id_token: await tok('sub-A') })).s === 400, '3. sem confirmação explícita não exclui');
  db.failOn = /DELETE FROM licenses/;
  ok((await del({ id_token: await tok('sub-A'), confirm: 'EXCLUIR' })).s === 500 && count('accounts', "sub='sub-A'") === 1 && count('food_sync', "sub='sub-A'") === 1 && count('deleted_accounts', '1') === 0, 'falha no meio: nada é excluído (transação) e não há confirmação');
  db.failOn = null;
  /* 4 e 5. exclusão, ignorando qualquer "sub" enviado pelo cliente */
  const d = await del({ id_token: await tok('sub-A'), confirm: 'EXCLUIR', sub: 'sub-B' });
  ok(d.s === 200 && d.j.deleted === true, '4. a solicitação chega ao servidor e é confirmada');
  ok(['accounts', 'licenses', 'devices', 'events', 'food_sync', 'user_sync', 'user_sync_hist', 'orders'].every(t => count(t, "sub='sub-A'") === 0), '5. nenhuma linha da conta A nas tabelas');
  const dump = JSON.stringify(q("SELECT name FROM sqlite_master WHERE type='table' AND name<>'sqlite_sequence'").map(x => q('SELECT * FROM ' + x.name)));
  ok(!/sub-A|devA/.test(q('SELECT * FROM accounts').concat(q('SELECT * FROM events'), q('SELECT * FROM rate_limits'), q('SELECT * FROM orders')).map(x => JSON.stringify(x)).join()) && !/sub-A@x\.com|Nome sub-A/.test(dump), '5. e-mail, nome e identificador não sobram');
  ok(count('accounts', "sub='sub-B'") === 1 && count('food_sync', "sub='sub-B'") === 1 && count('user_sync', "sub='sub-B'") === 2 && count('devices', "sub='sub-B'") === 1, '3. a outra conta permanece intacta');
  /* 6. retenção */
  const kept = q('SELECT * FROM orders ORDER BY id');
  ok(kept.map(x => x.id).join() === 'ord_aberto,ord_pago' && kept.every(x => x.sub.startsWith('del_') && x.price_cents === 2990) && kept[1].mp_payment_id === 'pay1', '6. pedidos pago e em aberto preservados sem a conta; falho e antigo removidos');
  const inst = q('SELECT * FROM installs WHERE id IN (?,?)', A1, A2);
  ok(inst.length === 2 && inst.every(x => x.linked_sub === null && x.trial_started_at <= trialBefore) && count('trial_devices', 'first_install_id IN (?,?)', A1, A2) === 0 && count('trial_devices', '1') === 3, '6. controle do teste mantido sem vínculo com a conta');
  /* 7. aparelhos antigos */
  ok((await call('/v1/user/sync', { since: 0, items: [{ id: 'p:name', base: 0, d: 'volta' }] }, a2.auth)).s === 401 && (await call('/v1/foods/sync', { since: 0, items: [{ id: 'f9', base: 0, d: food }] }, a2.auth)).s === 401, '7. aparelho antigo não sincroniza mais');
  const rf = await call('/v1/refresh', {}, a2.auth); ok(rf.s === 410 && rf.j.error === 'account_deleted', '7. aparelho antigo é avisado de que a conta foi excluída');
  ok((await login('sub-A', A2)).r.s === 410 && count('accounts', "sub='sub-A'") === 0, '7. renovação automática não recria a conta');
  ok((await call('/v1/session', { id_token: await tok('sub-A', { age: 600 }), device_id: A2, recreate: true })).s === 410, '7. token emitido antes da exclusão não recria');
  const again = await del({ id_token: await tok('sub-A'), confirm: 'EXCLUIR' });
  ok(again.s === 200 && again.j.deleted === true && again.j.already === true, 'repetir a exclusão é seguro (idempotente)');
  ok((await del({ id_token: await tok('sub-Z'), confirm: 'EXCLUIR' })).j.deleted === false && count('deleted_accounts', '1') === 3, 'conta inexistente: nada é marcado nem anunciado como excluído');
  /* pagamento confirmado depois da exclusão */
  mpOrder = { id: 'MP2', external_reference: 'ord_aberto', status: 'processed', status_detail: 'accredited', total_amount: '29.90', currency: 'BRL', transactions: { payments: [{ id: 'pay2', status: 'processed', paid_amount: '29.90' }] } };
  const ts = String(T.now), sig = nc.createHmac('sha256', 's').update(`id:MP2;request-id:r1;ts:${ts};`).digest('hex');
  const wh = await call('/v1/mp/webhook?data.id=MP2', { type: 'order', data: { id: 'MP2' } }, undefined, { 'x-signature': `ts=${ts},v1=${sig}`, 'x-request-id': 'r1' });
  ok(wh.s === 200 && wh.j.result === 'account_deleted' && count('licenses', "sub<>'sub-B'") === 0 && q("SELECT status FROM orders WHERE id='ord_aberto'")[0].status === 'paid', 'pagamento tardio: registro financeiro atualizado, nenhuma licença criada');
  /* novo cadastro deliberado */
  T.now += 60000;
  const re = await login('sub-A', A1, { recreate: true });
  ok(re.r.s === 200 && re.r.j.status === 'trial_active' && q("SELECT trial_started_at AS t FROM accounts WHERE sub='sub-A'")[0].t <= trialBefore, 'login novo cria conta limpa sem reiniciar o teste');
  const semGen = await call('/v1/foods/sync', { since: 0, items: [{ id: 'f1', base: 0, d: food }] }, re.auth), semGen2 = await call('/v1/user/sync', { since: 0, items: [{ id: 'p:weight', base: 0, d: 71 }] }, re.auth), gen = re.r.j.gen;
  ok(gen > 0 && semGen.s === 409 && semGen2.s === 409 && semGen.j.gen === gen && semGen2.j.sub === 'sub-A' && count('food_sync', "sub='sub-A'") === 0 && count('user_sync', "sub='sub-A'") === 0, '7. conta recriada: quem não tratou a exclusão não grava nada');
  const stale = await call('/v1/foods/sync', { since: 0, gen, items: [{ id: 'f1', base: 1, d: food }] }, re.auth), stale2 = await call('/v1/user/sync', { since: 0, gen, items: [{ id: 'p:weight', base: 2, d: 71 }] }, re.auth);
  ok(stale.s === 200 && stale.j.rejected.length === 1 && stale2.j.rejected.length === 1 && count('food_sync', "sub='sub-A'") === 0 && count('user_sync', "sub='sub-A'") === 0, '7. envio baseado em dados antigos não os recria');
  /* página web usa o cliente OAuth da Web */
  T.now += 11 * 60e3;   /* passa o limite de tentativas por IP */
  ok((await del({ id_token: await tok('sub-B', { aud: WEB }), confirm: 'EXCLUIR' })).s === 401, 'sem GOOGLE_WEB_CLIENT_ID o token da web é recusado');
  env.GOOGLE_WEB_CLIENT_ID = WEB;
  ok((await call('/v1/session', { id_token: await tok('sub-B', { aud: 'outro.apps.googleusercontent.com' }), device_id: B1 })).s === 401, 'token de outro cliente não abre sessão');
  ok((await call('/v1/session', { id_token: await tok('sub-B', { aud: WEB }), device_id: B1 })).s === 200, 'token do cliente Web (login nativo do Android) abre sessão');
  ok((await del({ id_token: await tok('sub-B', { aud: WEB }), confirm: 'EXCLUIR' })).j.deleted === true, 'token da web exclui a própria conta');
  /* 8. páginas */
  const p0 = await get('/excluir-conta', { GOOGLE_WEB_CLIENT_ID: '' }), p1 = await get('/excluir-conta'), pv = await get('/privacidade');
  ok(p0.s === 200 && /solicitar por e-mail/.test(p0.t) && !/gsi\/client/.test(p0.t.split('<body>')[1]), '8. sem o cliente OAuth a página oferece o pedido por e-mail, sem botão do Google');
  const p2 = await get('/excluir-conta', { GOOGLE_WEB_CLIENT_ID: '', PRIVACY_CONTACT: '' });
  ok(/indisponível no momento/.test(p2.t), '8. sem OAuth e sem contato a página diz que a solicitação está indisponível');
  ok(p1.s === 200 && /data-cid="web\./.test(p1.t) && /\/v1\/account\/delete/.test(p1.t) && /mailto:gluxoapp@gmail\.com/.test(p1.t) && /id="who"/.test(p1.t) && /width=device-width/.test(p1.t) && /GLUXO/.test(p1.t), '8. página configurada: botão, envio ao servidor, contato e layout móvel');
  ok(pv.s === 200 && /Política de privacidade do GLUXO/.test(pv.t) && /mailto:gluxoapp@gmail\.com/.test(pv.t) && !/ainda não publicado/.test(pv.t + p0.t + p1.t), 'política pública acessível, com o contato oficial');
  ok(OFICIAL === 'gluxoapp@gmail.com' && /gluxoapp@gmail\.com/.test(p0.t), 'contato oficial configurado e presente mesmo sem o cliente OAuth');
  const fontes = ['PRIVACY.md', 'README.md', 'src/app.js', 'native/login.js', 'src/contaexclui-pub.js', 'worker/wrangler.toml'].map(rd);
  ok(fontes.every(t => t.includes(OFICIAL)) && !fontes.join().match(/[\w.+-]+@(gmail|hotmail|outlook)\.com/g).some(m => m !== OFICIAL), 'um só endereço de contato em todos os locais');
  ok(/sem os dados excluídos/.test(p1.t) && /continuam no aparelho/.test(p1.t) && /Google Drive/.test(p1.t) && /Entrar de novo/.test(pv.t) && /não é reenviado sozinho/.test(pv.t), 'página externa e política descrevem o aparelho, o novo login e o Drive');
  /* pedido por e-mail: o SQL gerado faz o mesmo que a rota */
  const c1 = 'devC1-aaaaaaaaaaaa', c = await login('sub-C', c1); await call('/v1/foods/sync', { since: 0, items: [{ id: 'f1', base: 0, d: food }] }, c.auth);
  db.raw.exec(await require('../scripts/excluir-conta-manual.js').gerarSql('sub-C', [c1], T.now));
  ok(['accounts', 'devices', 'food_sync', 'events'].every(t => count(t, "sub='sub-C'") === 0) && (await call('/v1/refresh', {}, c.auth)).s === 410, 'exclusão manual (pedido por e-mail) aplica as mesmas regras e marcadores');
  /* E. teste gratuito: excluir e recriar nunca reinicia, em nenhum aparelho (o outro aparelho tem identificadores diferentes) */
  const inicio = sub => q('SELECT trial_started_at AS t FROM accounts WHERE sub=?', sub)[0].t;
  const E1 = 'devE1-aaaaaaaaaaaa', e1 = await login('sub-E', E1), t0 = inicio('sub-E');
  T.now += 3 * 864e5; ok((await del({ id_token: await tok('sub-E'), confirm: 'EXCLUIR' })).j.deleted === true, 'E: conta excluída no 3º dia do teste');
  const marca = q('SELECT * FROM deleted_accounts WHERE h=?', nc.createHash('sha256').update('tb-del-v1|s|sub-E').digest('hex'));
  ok(marca.length === 1 && marca[0].trial_started_at === t0 && Object.keys(marca[0]).join() === 'h,deleted_at,reborn_at,trial_started_at' && /^[0-9a-f]{64}$/.test(marca[0].h) && !/sub-E/.test(JSON.stringify(marca)), 'E: o registro retido tem só hash e datas');
  T.now += 60000; const E2 = 'devE2-bbbbbbbbbbbb', e2 = await login('sub-E', E2, { recreate: true });
  ok(e2.r.s === 200 && inicio('sub-E') === t0 && e2.r.j.trial_ends_at === t0 + 14 * 864e5 && e2.r.j.licensed_price_cents === null, 'E: conta recriada em outro aparelho mantém o fim do teste original e não herda licença');
  T.now += 20 * 864e5; await del({ id_token: await tok('sub-E'), confirm: 'EXCLUIR' }); T.now += 60000;
  const e3 = await login('sub-E', 'devE3-cccccccccccc', { recreate: true });
  ok(e3.r.s === 200 && e3.r.j.status === 'trial_expired' && inicio('sub-E') === t0, 'E: segunda exclusão e recriação: teste continua encerrado');
  const eA = await login('sub-E', 'devE4-dddddddddddd'); ok(eA.r.s === 200 && inicio('sub-E') === t0 && eA.r.j.gen === e3.r.j.gen && eA.r.j.gen > 0, 'E: outros aparelhos entram na mesma conta, com a mesma geração');
  const novo = await login('sub-F', 'devF1-ffffffffffff'); ok(novo.r.j.status === 'trial_active' && novo.r.j.gen === 0, 'E: conta que nunca foi excluída segue normal');
  await login('sub-G', 'devG1-gggggggggggg'); const tg = inicio('sub-G'); db.raw.exec(await require('../scripts/excluir-conta-manual.js').gerarSql('sub-G', ['devG1-gggggggggggg'], T.now));
  T.now += 60000; await login('sub-G', 'devG2-hhhhhhhhhhhh', { recreate: true }); ok(inicio('sub-G') === tg, 'E: a exclusão manual (e-mail) também preserva o teste usado');
  /* 9. textos */
  ok(rd('worker/src/privacidade-texto.js') === require('../scripts/gerar-paginas.js').conteudo(), '9. página de privacidade em dia com PRIVACY.md');
  const textos = ['PRIVACY.md', 'README.md', 'src/app.js', 'src/extras.js', 'native/login.js', 'native/ai-ui.js', 'config/build-publico.json', 'scripts/build-pwa.js'].map(rd).join('\n');
  ok(!/Não há conta|Não há contas|GLUXO não tem servidor|não coleta, não envia|Não há servidor|Não existe conta|não vê seus dados/i.test(textos), '9. nenhuma afirmação de "sem conta/sem servidor" nos textos');
  console.log(fail ? `publico-exclusao: ${fail} FALHA(S) em ${n}` : `publico-exclusao ok (${n} verificações)`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
