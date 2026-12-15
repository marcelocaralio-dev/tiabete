// Perfil e preferências por conta Google (build público): núcleo, Worker (SQLite real) e dois aparelhos simulados. Rápido, sem rede real.
process.removeAllListeners('warning');
const fs = require('fs'), vm = require('vm'), path = require('path');
const { DatabaseSync } = require('node:sqlite');
const core = require('../src/licensecore.js'), cc = require('../src/contasync-core.js');
const ROOT = path.join(__dirname, '..'), rd = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FALHOU:', m); } };
const b64u = u => core.licB64u(new Uint8Array(u));
function d1() { const db = new DatabaseSync(':memory:'); for (const f of fs.readdirSync(path.join(ROOT, 'worker/migrations')).sort()) db.exec(rd('worker/migrations/' + f));
  return { raw: db, prepare(sql) { const st = db.prepare(sql); return { bind(...a) { return { first: async () => st.get(...a) || null, all: async () => ({ results: st.all(...a) }), run: async () => { st.run(...a); return {}; } }; } }; } }; }
(async () => {
  /* ---------- núcleo ---------- */
  ok(cc.CPS_ID_OK('perfil') && cc.CPS_ID_OK('m:theme') && cc.CPS_ID_OK('l:tb-gx'), 'ids da lista são aceitos');
  ['m:bolus', 'm:alerts', 'm:profile', 'm:plan', 'm:insulin', 'm:ins-rem', 'm:custom-alerts', 'm:a1c-target', 'l:tb-lock', 'l:tb-test', 'm:g-profile', 'foods', 'x'].forEach(i => ok(!cc.CPS_ID_OK(i), 'fora da lista: ' + i));
  const P = cc.cpsCleanPerfil({ name: ' Ana ', birth: '1990-02-03', sex: 'F', height: 165, weight: 70.04, dcat: 'dm1', type: 'T1', team: 'Dr X', dnote: 'x', glucose: 100, wtHist: [{ d: '2026-01-01', kg: 71 }, { d: 'xx', kg: 70 }, { d: '2026-02-01', kg: 5 }] });
  ok(P.name === 'Ana' && P.height === 165 && P.weight === 70 && P.wtHist.length === 1 && !('dcat' in P) && !('type' in P) && !('team' in P) && !('dnote' in P) && !('glucose' in P), 'perfil: só campos do escopo; clínicos descartados; inválidos descartados');
  ok(cc.cpsCleanPerfil({ height: 10, weight: 900, sex: 'x', birth: '31/12' }) === null, 'valores fora da faixa não viram dado');
  ok(cc.cpsHash('m:ui-cfg', { a: 1, b: [1, { c: 2, d: 3 }] }) === cc.cpsHash('m:ui-cfg', { b: [1, { d: 3, c: 2 }], a: 1 }), 'impressão digital não depende da ordem das chaves');
  const mg = cc.cpsMergePerfil({ name: 'Local', weight: 70, wtHist: [{ d: '2026-02-01', kg: 70 }] }, { name: 'Nuvem', height: 170, weight: 80, wtHist: [{ d: '2026-01-01', kg: 75 }, { d: '2026-02-01', kg: 99 }] });
  ok(mg.name === 'Local' && mg.weight === 70 && mg.height === 170 && mg.wtHist.length === 2 && mg.wtHist[1].kg === 70, 'fusão: aparelho prevalece, nuvem preenche o que falta, histórico por união');
  ok(cc.cpsCleanPref('m:ui-cfg', { x: 'a'.repeat(20000) }) === undefined && cc.cpsCleanPref('l:tb-gx', 5) === undefined, 'preferência grande ou do tipo errado é recusada');

  /* ---------- Worker ---------- */
  const lic = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const privJwk = await crypto.subtle.exportKey('jwk', lic.privateKey);
  const g = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const gJwk = Object.assign(await crypto.subtle.exportKey('jwk', g.publicKey), { kid: 'k1', alg: 'RS256', use: 'sig' });
  const CID = 'cliente-teste.apps.googleusercontent.com', T = { now: Date.UTC(2026, 11, 1, 12) };
  const idTok = async sub => { const h = b64u(new TextEncoder().encode(JSON.stringify({ alg: 'RS256', kid: 'k1' }))), p = b64u(new TextEncoder().encode(JSON.stringify({ iss: 'https://accounts.google.com', aud: CID, sub, email: sub + '@x.com', name: sub, exp: Math.floor(T.now / 1000) + 3000, iat: Math.floor(T.now / 1000) - 10 }))); return `${h}.${p}.${b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', g.privateKey, new TextEncoder().encode(h + '.' + p)))}`; };
  const fetchStub = async url => url.includes('oauth2/v3/certs') ? new Response(JSON.stringify({ keys: [gJwk] })) : new Response('{}', { status: 500 });
  const { createApp } = await import('../worker/src/index.js');
  const db = d1(), env = { DB: db, GOOGLE_CLIENT_ID: CID, PUBLIC_URL: 'https://w.test', MP_ACCESS_TOKEN: 't', MP_WEBHOOK_SECRET: 's', LICENSE_PRIVATE_JWK: JSON.stringify(privJwk) };
  const app = createApp({ fetch: fetchStub, now: () => T.now }), NET = { down: false, dropAfter: 0 };
  const assina = require('./_assina.js')(app, env, db);
  const call = async (p, body, auth) => { body = await assina(p, body, auth); if (NET.down) throw Object.assign(new Error('net'), { net: true }); const r = await app(new Request('https://w.test' + p, { method: 'POST', headers: Object.assign({ 'content-type': 'application/json', 'cf-connecting-ip': '1.1.1.1' }, auth ? { authorization: auth } : {}), body: JSON.stringify(body || {}) }), env); const out = { status: r.status, data: await r.json() }; if (NET.dropAfter > 0 && p === '/v1/user/sync' && body && body.items && body.items.length) { NET.dropAfter--; throw Object.assign(new Error('net'), { net: true }); } return out; };
  const login = async (sub, dev) => { const r = await call('/v1/session', { id_token: await idTok(sub), device_id: dev, device_name: 'Cel' }); return `Device ${dev}.${r.data.device_secret}`; };
  const rows = () => db.raw.prepare('SELECT sub,id,rev,data FROM user_sync ORDER BY sub,id').all();
  const authA1 = await login('sub-A', 'devA1-aaaaaaaaaaaa'), authA2 = await login('sub-A', 'devA2-aaaaaaaaaaaa'), authB = await login('sub-B', 'devB1-bbbbbbbbbbbb');
  ok((await call('/v1/user/sync', { since: 0, items: [] })).status === 401 && (await call('/v1/user/sync', { since: 0, items: [] }, 'Device x.y')).status === 401, 'sem aparelho vinculado: 401');
  let r = await call('/v1/user/sync', { since: 0, items: [{ id: 'm:theme', base: 0, d: 'dark' }, { id: 'm:bolus', base: 0, d: { ratio: 1 } }, { id: 'm:alerts', base: 0, d: {} }, { id: 'perfil', base: 0, d: { name: 'Ana', dcat: 'dm1', team: 'Dr' } }] }, authA1);
  ok(r.status === 200 && r.data.sub === 'sub-A' && r.data.applied.length === 2 && r.data.rejected.length === 2, 'servidor aceita só ids da lista; bolus e alertas recusados');
  const pr = JSON.parse(rows().find(x => x.id === 'perfil').data); ok(pr.name === 'Ana' && !('dcat' in pr) && !('team' in pr), 'servidor guarda só campos do escopo do perfil (formato anterior ainda aceito)');
  r = await call('/v1/user/sync', { since: 0, items: [{ id: 'm:theme', base: 0, d: 'light', ut: T.now - 60000 }] }, authA2);
  ok(r.data.conflicts.length === 1 && r.data.conflicts[0].d === 'dark' && JSON.parse(rows().find(x => x.id === 'm:theme').data) === 'dark', 'gravação com base desatualizada não sobrescreve: devolve a versão atual');
  r = await call('/v1/user/sync', { since: 0, items: [] }, authB); ok(r.data.sub === 'sub-B' && r.data.changes.length === 0, 'outra conta não enxerga dados da conta A');
  ok((await call('/v1/user/sync', { since: 0, items: Array.from({ length: 51 }, (_, i) => ({ id: 'm:theme', base: 0, d: 'x' })) }, authA1)).status === 400, 'lote grande demais é recusado');

  /* ---------- aparelhos simulados com o motor de verdade ---------- */
  function device(auth, off) {
    const RD = Date, clock = { off: off || 0 }; class FD extends RD { constructor(...a) { if (a.length) super(...a); else super(T.now + clock.off); } static now() { return T.now + clock.off; } }
    const mem = { meta: [] }, ls = {}, ss = {}, st = { account: true, reloads: 0, toasts: [] };
    const Store = { persistent: true, metaOk: true, async all(s) { return mem[s].map(o => JSON.parse(JSON.stringify(o))); }, async put(s, o) { const i = mem[s].findIndex(x => x.id === o.id); const c = JSON.parse(JSON.stringify(o)); if (i >= 0) mem[s][i] = c; else mem[s].push(c); }, async del(s, id) { mem[s] = mem[s].filter(x => x.id !== id); } };
    const S = { profile: null };
    const sb = { S, Store, console, setTimeout: () => 0, clearTimeout() { }, setInterval() { return 0; }, Date: FD, JSON, Math, Map, Set, Promise, Object, Array, String, Number, isFinite, parseFloat, Error, requestIdleCallback: undefined,
      sessionStorage: { getItem: k => ss[k] || null, setItem: (k, v) => { ss[k] = v; } },
      navigator: { onLine: true }, document: { addEventListener() { }, getElementById() { return null; }, hidden: false, visibilityState: 'visible' },
      window: { TB_CPS_AUTOSTART: false, addEventListener() { } }, location: { reload() { st.reloads++; } }, Storage: function () { },
      LK: { cfg: true, loaded: true, api: 'https://w.test' }, licHasAccount: async () => st.account, licAuth: async () => auth, esc: s => String(s), toast: m => st.toasts.push(m), render() { }, isoDate: () => '2026-12-01',
      pfSave: async () => { }, pfKv: (a, b) => a + b };
    sb.window.TB_HTTP = async (url, o) => { if (NET.down) throw Object.assign(new Error('net'), { net: true }); return call(url.replace('https://w.test', ''), o.body, o.headers.authorization); };
    sb.Storage.prototype.getItem = k => k in ls ? ls[k] : null; sb.Storage.prototype.setItem = (k, v) => { ls[k] = String(v); }; sb.Storage.prototype.removeItem = k => { delete ls[k]; }; sb.localStorage = new sb.Storage(); sb.globalThis = sb; vm.createContext(sb);
    vm.runInContext(rd('src/contasync-core.js').replace(/if \(typeof module[\s\S]*$/, '') + '\n' + rd('src/contasync-pub.js') + '\nglobalThis.pfClean = p => ({ id: p.id || \'p1\', createdAt: p.createdAt || 1, name: String(p.name || \'\'), birth: p.birth || \'\', dcat: p.dcat || \'\', type: p.type || \'\', team: p.team || \'\', photo: p.photo || \'\', ...cpsPfExtra(p) });\nglobalThis.__x = { CP, cpsRun, cpsLocal, cpsUnlink, cpsPfRead, cpsPfExtra, cpsStart, cpsDetect };', sb);
    sb.__x.cpsStart(); sb.__x.cpsDetect();
    return Object.assign(sb.__x, { S, ls, mem, st, sb, clock, save: () => sb.pfSave(), del: id => sb.Store.del('meta', id), meta: id => (mem.meta.find(m => m.id === id) || {}).value, setMeta: async (id, v) => { await Store.put('meta', { id, value: v }); await sb.__x.cpsDetect(); } });
  }
  const A1 = device(authA1), A2 = device(authA2), B1 = device(authB);
  /* aparelho A1: personaliza (e tem dados clínicos que NÃO podem sair) */
  A1.S.profile = { id: 'p1', createdAt: 1, name: 'Ana', birth: '1990-02-03', dcat: 'dm1', type: 'Tipo 1', team: 'Dr. Silva', photo: '', sex: 'F', height: 165, weight: 70, wtHist: [{ d: '2026-11-01', kg: 71 }] };
  await A1.setMeta('theme', 'dark'); await A1.setMeta('ui-cfg', { cards: ['a', 'b'] }); A1.ls['tb-gx'] = '{"x":1}';
  await A1.setMeta('bolus', { ratio: 12 }); await A1.setMeta('alerts', { low: 70 }); await A1.setMeta('insulin', { u: 1 }); A1.ls['tb-lock'] = 'pin'; await A1.setMeta('records-x', [1]);
  await db.raw.exec("DELETE FROM user_sync"); await A1.cpsRun();
  let all = rows().filter(x => x.sub === 'sub-A'), ids = all.map(x => x.id).sort().join();
  ok(ids === 'l:tb-gx,m:theme,m:ui-cfg,p:birth,p:height,p:name,p:sex,p:weight,p:wtHist', 'A1 envia só perfil e preferências da lista (' + ids + ')');
  ok(!all.some(x => /dcat|Silva|Tipo 1|bolus|ratio|low|pin|insulin/.test(x.data)), 'nada clínico, PIN ou segredo chega ao servidor');
  ok(A1.CP.sub === 'sub-A' && A1.st.reloads === 0, 'A1 vinculado ao sub; sem recarga (nada recuperado)');
  /* aparelho novo da mesma conta: recupera tudo, sem backup manual */
  await A2.cpsRun();
  ok(A2.S.profile && A2.S.profile.name === 'Ana' && A2.S.profile.birth === '1990-02-03' && A2.S.profile.height === 165 && A2.S.profile.weight === 70 && A2.S.profile.wtHist.length === 1, 'A2 recupera o perfil');
  ok(A2.meta('theme') === 'dark' && A2.meta('ui-cfg').cards.length === 2 && A2.ls['tb-gx'] === '{"x":1}', 'A2 recupera as preferências (meta e localStorage)');
  ok(A2.st.reloads === 1 && !A2.S.profile.dcat && !A2.S.profile.team && A2.meta('bolus') === undefined && A2.meta('alerts') === undefined, 'A2 recarrega uma vez; nenhum dado clínico veio junto');
  const before = JSON.stringify(rows()); await A2.cpsRun(); ok(JSON.stringify(rows()) === before && A2.st.reloads === 1, 'sincronizar de novo sem mudanças não grava nem recarrega');
  /* alteração em um aparelho chega ao outro */
  await A1.setMeta('theme', 'light'); await A1.cpsRun(); await A2.cpsRun();
  ok(A2.meta('theme') === 'light', 'alteração chega ao outro aparelho (bidirecional)');
  /* padrão nunca sobrescreve: aparelho zerado, vinculado, não envia nada e não apaga a nuvem */
  const Z = device(authA2); await Z.cpsRun(); const z0 = rows().length; Z.st.reloads = 0; await Z.cpsRun();
  ok(rows().length === z0 && JSON.parse(rows().find(x => x.id === 'm:theme' && x.sub === 'sub-A').data) === 'light', 'aparelho sem personalização não envia padrão nem apaga a nuvem');
  /* primeira vinculação com dados locais E na nuvem: o local prevalece, a nuvem completa */
  const L = device(authA2); L.S.profile = { id: 'p9', createdAt: 5, name: 'Ana Local', birth: '', dcat: 'dm2', type: 'Tipo 2', team: '', photo: '' }; await L.setMeta('theme', 'auto');
  await L.cpsRun();
  ok(L.meta('theme') === 'auto' && L.S.profile.name === 'Ana Local' && L.S.profile.birth === '1990-02-03' && L.S.profile.height === 165 && L.S.profile.dcat === 'dm2', 'primeira vinculação: local prevalece, nuvem preenche o que falta, perfil clínico local intacto');
  await A1.cpsRun(); ok(A1.meta('theme') === 'auto', 'aparelho já vinculado, sem mudança local, adota a alteração vinda de outro aparelho');
  /* offline: nada se perde e depois sincroniza */
  NET.down = true; await A1.setMeta('theme', 'dark'); await A1.cpsRun(); ok(A1.CP.st === 'off' && A1.meta('theme') === 'dark', 'offline: dados locais intactos, estado aguardando conexão');
  NET.down = false; A1.CP.nextTry = 0; await A1.cpsRun(); ok(JSON.parse(rows().find(x => x.id === 'm:theme' && x.sub === 'sub-A').data) === 'dark', 'ao voltar a conexão, a alteração feita offline é enviada');
  /* sair da conta: não sincroniza e não apaga */
  A1.st.account = false; const cnt = rows().length; await A1.setMeta('theme', 'light'); await A1.cpsRun();
  ok(A1.CP.st === 'conta' && A1.meta('theme') === 'light' && /^Ana/.test(A1.S.profile.name) && JSON.parse(rows().find(x => x.id === 'm:theme' && x.sub === 'sub-A').data) === 'dark' && rows().length === cnt, 'logout: dados locais preservados, nada enviado, identidade anterior não usada');
  /* troca de conta no mesmo aparelho: arquiva a anterior, não mistura */
  const SW = device(authA1); SW.S.profile = { id: 'p1', createdAt: 1, name: 'Ana', birth: '1990-02-03', dcat: 'dm1', team: 'Dr. Silva', photo: '' }; await SW.setMeta('theme', 'dark'); await SW.cpsRun();
  await call('/v1/user/sync', { since: 0, items: [{ id: 'perfil', base: 0, d: { name: 'Bruno', weight: 90 } }, { id: 'm:theme', base: 0, d: 'light' }] }, authB);
  SW.sb.licAuth = async () => authB; await SW.cpsRun();
  ok(SW.S.profile.name === 'Bruno' && SW.S.profile.weight === 90 && SW.meta('theme') === 'light' && SW.CP.sub === 'sub-B', 'troca de conta: carrega o perfil e as preferências da nova conta');
  ok(!/Ana/.test(JSON.stringify(rows().filter(x => x.sub === 'sub-B'))) && SW.mem.meta.some(m => m.id.startsWith('conta-arq-')), 'dados da conta anterior não vão para a nova e ficam arquivados no aparelho');
  ok(SW.S.profile.dcat === 'dm1', 'dado clínico do perfil local não é apagado pela troca (fora do escopo do sincronizador)');
  SW.sb.licAuth = async () => authA1; await SW.cpsRun();
  ok(SW.S.profile.name === 'Ana' && SW.meta('theme') === 'dark' && SW.CP.sub === 'sub-A', 'voltar para a conta anterior restaura o que ela tinha');
  /* desvinculação segura */
  const pend = rows().length; await SW.cpsUnlink(); ok(SW.CP.sub === '' && SW.S.profile.name === 'Ana' && rows().length === pend, 'desvincular só esquece o vínculo; nada local nem remoto é apagado');
  /* campos do formulário */
  A1.sb.document.getElementById = id => ({ 'pf-sex': { value: 'M' }, 'pf-height': { value: '171,5' }, 'pf-weight': { value: '72,3' } }[id]);
  const rf = A1.cpsPfRead(); ok(rf.sex === 'M' && rf.height === 171.5 && rf.weight === 72.3 && rf.wtHist[rf.wtHist.length - 1].kg === 72.3 && rf.wtHist[rf.wtHist.length - 1].d === '2026-12-01', 'formulário: altura/peso com vírgula e histórico de peso por dia');
  A1.sb.document.getElementById = id => ({ 'pf-sex': { value: '' }, 'pf-height': { value: '9' }, 'pf-weight': { value: 'abc' } }[id]);
  const rg = A1.cpsPfRead(); ok(rg.height === '' && rg.weight === '' && rg.sex === '', 'valores inválidos não são salvos');

  /* ======================= Exclusões (marcadores) ======================= */
  const authC1 = await login('sub-C', 'devC1-cccccccccccc'), authC2 = await login('sub-C', 'devC2-cccccccccccc'), authD = await login('sub-D', 'devD1-dddddddddddd');
  const row1 = (sub, id) => db.raw.prepare('SELECT * FROM user_sync WHERE sub=? AND id=?').get(sub, id), hist = (sub, id) => db.raw.prepare('SELECT * FROM user_sync_hist WHERE sub=? AND id=? ORDER BY n').all(sub, id);
  const C1 = device(authC1), C2 = device(authC2), D1 = device(authD);
  C1.S.profile = { id: 'p1', createdAt: 1, name: 'Carla', birth: '1991-05-05', dcat: 'dm2', type: 'T2', team: 'Dr. Y', photo: '', sex: 'F', height: 160, weight: 60 };
  await C1.setMeta('theme', 'dark'); C1.sb.localStorage.setItem('tb-gx', '{"g":1}'); await C1.cpsRun();
  D1.S.profile = { id: 'pd', createdAt: 1, name: 'Dora', birth: '', dcat: '', type: '', team: '', photo: '' }; await D1.setMeta('theme', 'dark'); await D1.cpsRun();
  await C2.cpsRun();
  ok(C2.meta('theme') === 'dark' && C2.S.profile.height === 160 && C2.ls['tb-gx'] === '{"g":1}', 'C2 recuperou a conta C');
  /* 1) apagar preferência em um aparelho → some no outro */
  T.now += 10000; await C1.del('theme'); await C1.cpsRun();
  const tr = row1('sub-C', 'm:theme'); ok(tr.deleted === 1 && tr.rev === 2 && tr.data === 'null' && /^[\w-]+$/.test(tr.cid) && tr.ut > 0 && tr.by_dev === 'devC1-cccccccccccc', 'marcador de exclusão guardado com revisão, aparelho de origem, horário e identificador');
  await C2.cpsRun(); ok(C2.meta('theme') === undefined && C2.CP.base['m:theme'].h === 'x', 'exclusão chega ao segundo aparelho');
  ok(C1.meta('theme') === undefined && C2.meta('ui-cfg') === undefined && C2.ls['tb-gx'] === '{"g":1}' && C2.S.profile.name === 'Carla', 'apagar uma coisa não apaga as outras');
  /* localStorage: remover também propaga */
  T.now += 10000; C1.sb.localStorage.removeItem('tb-gx'); await C1.cpsDetect(); await C1.cpsRun(); await C2.cpsRun(); ok(C2.ls['tb-gx'] === undefined && row1('sub-C', 'l:tb-gx').deleted === 1, 'remoção no localStorage propaga');
  /* 2) limpar campo do perfil: não reaparece, e só ele some */
  T.now += 10000; C1.S.profile = { ...C1.S.profile, height: '' }; await C1.save(); await C1.cpsRun();
  ok(row1('sub-C', 'p:height').deleted === 1 && row1('sub-C', 'p:weight').deleted === 0, 'limpar a altura gera exclusão só da altura');
  await C2.cpsRun(); ok(C2.S.profile.height === undefined && C2.S.profile.weight === 60 && C2.S.profile.name === 'Carla', 'campo limpo some no outro aparelho; os demais ficam');
  await C1.cpsRun(); await C2.cpsRun(); await C1.cpsRun(); ok(!C1.S.profile.height && C2.S.profile.height === undefined && row1('sub-C', 'p:height').rev === 2, 'a nuvem não restaura o valor antigo e a repetição não gera nova revisão');
  /* sem informação ≠ apagado: sumir sem pedido de exclusão é restaurado, não propaga exclusão */
  const rv = row1('sub-C', 'p:name').rev; C2.S.profile = { ...C2.S.profile, name: '' }; C2.sb.localStorage.setItem('tb-modo', '{"m":1}'); await C2.cpsRun(); T.now += 1000;
  ok(row1('sub-C', 'p:name').deleted === 0 && row1('sub-C', 'p:name').rev === rv, 'campo que sumiu sem pedido do usuário não vira exclusão na nuvem');
  /* 3) aparelho offline durante a exclusão */
  T.now += 10000; await C1.setMeta('ui-cfg', { a: 1 }); await C1.cpsRun(); await C2.cpsRun(); ok(C2.meta('ui-cfg').a === 1, 'preparo: ui-cfg sincronizado nos dois');
  NET.down = true; T.now += 10000; await C1.del('ui-cfg'); await C1.cpsRun(); ok(C1.CP.st === 'off' && C1.CP.pend['m:ui-cfg'].del === 1, 'exclusão feita offline fica pendente');
  NET.down = false; C1.CP.nextTry = 0; await C1.cpsRun(); T.now += 1000;
  C2.sb.localStorage.setItem('tb-modo', '{"m":2}'); await C2.cpsRun(); ok(C2.meta('ui-cfg') === undefined && C2.ls['tb-modo'] === '{"m":2}', 'aparelho que ficou fora recebe a exclusão ao voltar e não a desfaz; a edição dele é enviada');
  /* 4) reinstalação: estado novo, mesma conta */
  const R = device(authC1); await R.cpsRun();
  ok(R.meta('theme') === undefined && R.meta('ui-cfg') === undefined && R.S.profile && R.S.profile.height === undefined && R.S.profile.weight === 60 && R.ls['tb-modo'] === '{"m":2}', 'reinstalação recupera o estado correto (exclusões incluídas)');
  const R2 = device(authC2); await R2.setMeta('theme', 'light'); R2.S.profile = { id: 'px', createdAt: 1, name: '', birth: '', dcat: '', type: '', team: '', photo: '', height: 160 }; await R2.cpsRun();
  ok(R2.meta('theme') === undefined && R2.S.profile.height === undefined, 'dado antigo sem versão (primeira vinculação) não ressuscita o que foi apagado na conta');
  /* 5) outra conta não é afetada */
  ok(row1('sub-D', 'm:theme').deleted === 0 && JSON.parse(row1('sub-D', 'm:theme').data) === 'dark' && D1.meta('theme') === 'dark', 'exclusões da conta C não afetam a conta D');
  /* logout/novo login mantém a exclusão */
  C1.st.account = false; await C1.cpsRun(); C1.st.account = true; C1.CP.nextTry = 0; await C1.cpsRun(); ok(C1.meta('theme') === undefined && row1('sub-C', 'm:theme').deleted === 1, 'exclusão preservada após logout e novo login');

  /* ======================= Versões e conflitos ======================= */
  const E1 = device(await login('sub-E', 'devE1-eeeeeeeeeeee')), E2 = device(await login('sub-E', 'devE2-eeeeeeeeeeee'));
  await E1.setMeta('theme', 'dark'); await E1.cpsRun(); await E2.cpsRun();
  /* alterações sucessivas */
  for (const v of ['light', 'auto', 'dark']) { T.now += 5000; await E1.setMeta('theme', v); await E1.cpsRun(); }
  ok(row1('sub-E', 'm:theme').rev === 4 && hist('sub-E', 'm:theme').length === 3 && hist('sub-E', 'm:theme').every(h => h.why === 'superseded'), 'alterações sucessivas: uma revisão por alteração e versões anteriores no histórico');
  T.now += 5000; await E2.cpsRun(); ok(E2.meta('theme') === 'dark', 'o outro aparelho recebe a última');
  /* aparelho com versão antiga tentando sincronizar (nada mudou nele): não sobrescreve */
  const bef2 = JSON.stringify(rows().filter(x => x.sub === 'sub-E')); await E2.cpsRun(); ok(JSON.stringify(rows().filter(x => x.sub === 'sub-E')) === bef2, 'sincronização repetida sem mudanças não altera nada');
  /* alterações simultâneas: a mais recente (horário da edição, limitado ao servidor) vence; a outra fica guardada */
  T.now += 60000; const t1 = T.now; await E1.setMeta('theme', 'light'); T.now += 30000; await E2.setMeta('theme', 'auto');   /* E2 editou depois */
  T.now += 5000; await E1.cpsRun(); await E2.cpsRun(); await E1.cpsRun();
  let th = row1('sub-E', 'm:theme'); ok(JSON.parse(th.data) === 'auto' && E1.meta('theme') === 'auto' && E2.meta('theme') === 'auto', 'simultâneas: vence a edição mais recente, mesmo sincronizada depois');
  ok(hist('sub-E', 'm:theme').some(h => JSON.parse(h.data) === 'light'), 'a edição que perdeu ficou no histórico do servidor');
  /* a mais recente chega primeiro; a antiga, atrasada, não sobrescreve */
  T.now += 60000; await E1.setMeta('theme', 'dark'); T.now += 30000; await E2.setMeta('theme', 'light'); T.now += 5000;   /* E2 mais recente */
  await E2.cpsRun(); await E1.cpsRun();   /* E1 (edição mais antiga) chega atrasada */
  th = row1('sub-E', 'm:theme'); ok(JSON.parse(th.data) === 'light' && E1.meta('theme') === 'light', 'edição antiga atrasada não sobrescreve a mais recente');
  ok(E1.CP.lost.length === 1 && E1.CP.lost[0].id === 'm:theme' && E1.CP.lost[0].v === 'dark' && hist('sub-E', 'm:theme').some(h => h.why === 'stale' && JSON.parse(h.data) === 'dark'), 'a edição derrotada fica registrada no aparelho e no histórico do servidor');
  /* repetição não cria ciclos */
  const snap = JSON.stringify(rows().filter(x => x.sub === 'sub-E').map(x => [x.id, x.rev])); for (let i = 0; i < 3; i++) { await E1.cpsRun(); await E2.cpsRun(); }
  ok(JSON.stringify(rows().filter(x => x.sub === 'sub-E').map(x => [x.id, x.rev])) === snap, 'sincronizações repetidas não geram novas revisões nem ciclos de conflito');
  /* relógios diferentes: adiantado não passa do relógio do servidor; atrasado perde mas nada se perde */
  const F1 = device(await login('sub-F', 'devF1-ffffffffffff'), 0), F2 = device(await login('sub-F', 'devF2-ffffffffffff'), 3600e3);   /* F2 com relógio 1 h adiantado */
  await F1.setMeta('theme', 'dark'); await F1.cpsRun(); await F2.cpsRun(); T.now += 10000;
  await F2.setMeta('theme', 'light'); T.now += 120000; await F1.setMeta('theme', 'auto'); T.now += 1000; await F2.cpsRun(); await F1.cpsRun(); await F2.cpsRun();
  const fr = row1('sub-F', 'm:theme'); ok(fr.ut <= T.now, 'horário da edição informado pelo aparelho nunca passa do relógio do servidor (ut=' + (T.now - fr.ut) + ' ms antes)');
  ok(F1.meta('theme') === F2.meta('theme') && JSON.parse(fr.data) === F1.meta('theme'), 'relógios diferentes: os dois aparelhos convergem para o mesmo valor');
  ok([...hist('sub-F', 'm:theme').map(h => JSON.parse(h.data)), JSON.parse(fr.data)].includes('light') && [...hist('sub-F', 'm:theme').map(h => JSON.parse(h.data)), JSON.parse(fr.data)].includes('auto'), 'nenhum dos dois valores se perde (um vence, o outro fica no histórico)');
  const F3 = device(await login('sub-G', 'devG1-gggggggggggg'), -3600e3); await F3.setMeta('theme', 'dark'); await F3.cpsRun(); ok(row1('sub-G', 'm:theme').ut <= T.now, 'relógio atrasado também é aceito (a edição é gravada)');
  /* exclusão concorrente com edição */
  const H1 = device(await login('sub-H', 'devH1-hhhhhhhhhhhh')), H2 = device(await login('sub-H', 'devH2-hhhhhhhhhhhh'));
  await H1.setMeta('theme', 'dark'); await H1.cpsRun(); await H2.cpsRun();
  T.now += 60000; await H1.del('theme'); T.now += 30000; await H2.setMeta('theme', 'light'); T.now += 5000;   /* edição mais recente que a exclusão */
  await H1.cpsRun(); await H2.cpsRun(); await H1.cpsRun();
  ok(row1('sub-H', 'm:theme').deleted === 0 && H1.meta('theme') === 'light' && H2.meta('theme') === 'light', 'exclusão x edição: a mais recente vence (edição) e os dois convergem');
  T.now += 60000; await H2.setMeta('theme', 'auto'); T.now += 30000; await H1.del('theme'); T.now += 5000;   /* exclusão mais recente */
  await H2.cpsRun(); await H1.cpsRun(); await H2.cpsRun();
  ok(row1('sub-H', 'm:theme').deleted === 1 && H2.meta('theme') === undefined && hist('sub-H', 'm:theme').some(h => h.deleted === 0 && JSON.parse(h.data) === 'auto'), 'exclusão mais recente vence e a edição fica no histórico');
  /* falha de rede durante a sincronização: resposta perdida, reenvio idempotente */
  const I1 = device(await login('sub-I', 'devI1-iiiiiiiiiiii')); await I1.setMeta('theme', 'dark'); await I1.cpsRun(); T.now += 5000;
  await I1.setMeta('theme', 'light'); NET.dropAfter = 1; await I1.cpsRun(); ok(I1.CP.st === 'off' && JSON.parse(row1('sub-I', 'm:theme').data) === 'light' && row1('sub-I', 'm:theme').rev === 2 && I1.CP.pend['m:theme'], 'resposta perdida: o servidor gravou e o aparelho ainda tem a alteração pendente');
  I1.CP.nextTry = 0; await I1.cpsRun(); ok(row1('sub-I', 'm:theme').rev === 2 && hist('sub-I', 'm:theme').length === 1 && !I1.CP.pend['m:theme'] && I1.CP.base['m:theme'].rev === 2, 'reenvio é reconhecido (mesmo identificador): sem revisão duplicada');
  /* compatibilidade: aparelho com versão anterior (id perfil, sem ut/cid) continua funcionando */
  const rOld = await call('/v1/user/sync', { since: 0, items: [{ id: 'perfil', base: 0, d: { name: 'Antigo', height: 170 } }, { id: 'm:theme', base: 0, d: 'dark' }] }, await login('sub-J', 'devJ1-jjjjjjjjjjjj'));
  ok(rOld.data.applied.length === 2, 'versão anterior do sincronizador (sem ut/cid) continua sendo aceita');
  const JN = device(await login('sub-J', 'devJ2-jjjjjjjjjjjj')); await JN.cpsRun(); ok(JN.S.profile.name === 'Antigo' && JN.S.profile.height === 170 && JN.meta('theme') === 'dark', 'versão atual lê o perfil gravado no formato anterior');
  /* nada clínico em nenhuma linha nem no histórico */
  const every = JSON.stringify(db.raw.prepare('SELECT * FROM user_sync').all()) + JSON.stringify(db.raw.prepare('SELECT * FROM user_sync_hist').all());
  ok(!/Dr\. Y|"dm2"|"T2"|bolus|ratio|insulin/.test(every), 'nenhum dado clínico em linhas nem no histórico');
  /* bundle público: nada de bolus no sincronizador */
  const bundle = rd('src/contasync-pub.js') + rd('src/contasync-core.js'); ok(!/bolus|insulin|alerts|S\.records|S\.bl\b/i.test(bundle.replace(/\/\*[\s\S]*?\*\//g, '').replace(/'[^']*bolus[^']*'/gi, '')), 'código do sincronizador não lê registros nem parâmetros clínicos');
  console.log(fail ? `${fail} falha(s) em ${n}` : `OK: ${n} verificações`); process.exit(fail ? 1 : 0);
})();
