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
  const app = createApp({ fetch: fetchStub, now: () => T.now }), NET = { down: false };
  const call = async (p, body, auth) => { if (NET.down) throw Object.assign(new Error('net'), { net: true }); const r = await app(new Request('https://w.test' + p, { method: 'POST', headers: Object.assign({ 'content-type': 'application/json', 'cf-connecting-ip': '1.1.1.1' }, auth ? { authorization: auth } : {}), body: JSON.stringify(body || {}) }), env); return { status: r.status, data: await r.json() }; };
  const login = async (sub, dev) => { const r = await call('/v1/session', { id_token: await idTok(sub), device_id: dev, device_name: 'Cel' }); return `Device ${dev}.${r.data.device_secret}`; };
  const rows = () => db.raw.prepare('SELECT sub,id,rev,data FROM user_sync ORDER BY sub,id').all();
  const authA1 = await login('sub-A', 'devA1-aaaaaaaaaaaa'), authA2 = await login('sub-A', 'devA2-aaaaaaaaaaaa'), authB = await login('sub-B', 'devB1-bbbbbbbbbbbb');
  ok((await call('/v1/user/sync', { since: 0, items: [] })).status === 401 && (await call('/v1/user/sync', { since: 0, items: [] }, 'Device x.y')).status === 401, 'sem aparelho vinculado: 401');
  let r = await call('/v1/user/sync', { since: 0, items: [{ id: 'm:theme', base: 0, d: 'dark' }, { id: 'm:bolus', base: 0, d: { ratio: 1 } }, { id: 'm:alerts', base: 0, d: {} }, { id: 'perfil', base: 0, d: { name: 'Ana', dcat: 'dm1', team: 'Dr' } }] }, authA1);
  ok(r.status === 200 && r.data.sub === 'sub-A' && r.data.applied.length === 2 && r.data.rejected.length === 2, 'servidor aceita só ids da lista; bolus e alertas recusados');
  const pr = JSON.parse(rows().find(x => x.id === 'perfil').data); ok(pr.name === 'Ana' && !('dcat' in pr) && !('team' in pr), 'servidor guarda só campos do escopo do perfil');
  r = await call('/v1/user/sync', { since: 0, items: [{ id: 'm:theme', base: 0, d: 'light' }] }, authA2);
  ok(r.data.conflicts.length === 1 && r.data.conflicts[0].d === 'dark' && JSON.parse(rows().find(x => x.id === 'm:theme').data) === 'dark', 'gravação com base desatualizada não sobrescreve: devolve a versão atual');
  r = await call('/v1/user/sync', { since: 0, items: [] }, authB); ok(r.data.sub === 'sub-B' && r.data.changes.length === 0, 'outra conta não enxerga dados da conta A');
  ok((await call('/v1/user/sync', { since: 0, items: Array.from({ length: 51 }, (_, i) => ({ id: 'm:theme', base: 0, d: 'x' })) }, authA1)).status === 400, 'lote grande demais é recusado');

  /* ---------- aparelhos simulados com o motor de verdade ---------- */
  function device(auth, subName) {
    const mem = { meta: [] }, ls = {}, ss = {}, st = { account: true, reloads: 0, toasts: [] };
    const Store = { persistent: true, metaOk: true, async all(s) { return mem[s].map(o => JSON.parse(JSON.stringify(o))); }, async put(s, o) { const i = mem[s].findIndex(x => x.id === o.id); const c = JSON.parse(JSON.stringify(o)); if (i >= 0) mem[s][i] = c; else mem[s].push(c); }, async del(s, id) { mem[s] = mem[s].filter(x => x.id !== id); } };
    const S = { profile: null };
    const sb = { S, Store, console, setTimeout: () => 0, clearTimeout() { }, setInterval() { return 0; }, Date, JSON, Math, Map, Set, Promise, Object, Array, String, Number, isFinite, parseFloat, Error, requestIdleCallback: undefined,
      localStorage: { getItem: k => k in ls ? ls[k] : null, setItem: (k, v) => { ls[k] = String(v); }, removeItem: k => { delete ls[k]; } }, sessionStorage: { getItem: k => ss[k] || null, setItem: (k, v) => { ss[k] = v; } },
      navigator: { onLine: true }, document: { addEventListener() { }, getElementById() { return null; }, hidden: false, visibilityState: 'visible' },
      window: { TB_CPS_AUTOSTART: false, addEventListener() { } }, location: { reload() { st.reloads++; } }, Storage: function () { },
      LK: { cfg: true, loaded: true, api: 'https://w.test' }, licHasAccount: async () => st.account, licAuth: async () => auth, esc: s => String(s), toast: m => st.toasts.push(m), render() { }, isoDate: () => '2026-12-01',
      pfSave: async () => { }, pfKv: (a, b) => a + b };
    sb.window.TB_HTTP = async (url, o) => { if (NET.down) throw Object.assign(new Error('net'), { net: true }); return call(url.replace('https://w.test', ''), o.body, o.headers.authorization); };
    sb.Storage.prototype = {}; sb.globalThis = sb; vm.createContext(sb);
    vm.runInContext(rd('src/contasync-core.js').replace(/if \(typeof module[\s\S]*$/, '') + '\n' + rd('src/contasync-pub.js') + '\nglobalThis.pfClean = p => ({ id: p.id || \'p1\', createdAt: p.createdAt || 1, name: String(p.name || \'\'), birth: p.birth || \'\', dcat: p.dcat || \'\', type: p.type || \'\', team: p.team || \'\', photo: p.photo || \'\', ...cpsPfExtra(p) });\nglobalThis.__x = { CP, cpsRun, cpsLocal, cpsUnlink, cpsPfRead, cpsPfExtra };', sb);
    return Object.assign(sb.__x, { S, ls, mem, st, sb, meta: id => (mem.meta.find(m => m.id === id) || {}).value, setMeta: (id, v) => Store.put('meta', { id, value: v }) });
  }
  const A1 = device(authA1), A2 = device(authA2), B1 = device(authB);
  /* aparelho A1: personaliza (e tem dados clínicos que NÃO podem sair) */
  A1.S.profile = { id: 'p1', createdAt: 1, name: 'Ana', birth: '1990-02-03', dcat: 'dm1', type: 'Tipo 1', team: 'Dr. Silva', photo: '', sex: 'F', height: 165, weight: 70, wtHist: [{ d: '2026-11-01', kg: 71 }] };
  await A1.setMeta('theme', 'dark'); await A1.setMeta('ui-cfg', { cards: ['a', 'b'] }); A1.ls['tb-gx'] = '{"x":1}';
  await A1.setMeta('bolus', { ratio: 12 }); await A1.setMeta('alerts', { low: 70 }); await A1.setMeta('insulin', { u: 1 }); A1.ls['tb-lock'] = 'pin'; await A1.setMeta('records-x', [1]);
  await db.raw.exec("DELETE FROM user_sync"); await A1.cpsRun();
  let all = rows().filter(x => x.sub === 'sub-A'), ids = all.map(x => x.id).sort().join();
  ok(ids === 'l:tb-gx,m:theme,m:ui-cfg,perfil', 'A1 envia só perfil e preferências da lista (' + ids + ')');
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
  /* bundle público: nada de bolus no sincronizador */
  const bundle = rd('src/contasync-pub.js') + rd('src/contasync-core.js'); ok(!/bolus|insulin|alerts|S\.records|S\.bl\b/i.test(bundle.replace(/\/\*[\s\S]*?\*\//g, '').replace(/'[^']*bolus[^']*'/gi, '')), 'código do sincronizador não lê registros nem parâmetros clínicos');
  console.log(fail ? `${fail} falha(s) em ${n}` : `OK: ${n} verificações`); process.exit(fail ? 1 : 0);
})();
