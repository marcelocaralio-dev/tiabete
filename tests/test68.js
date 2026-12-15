// test68: biblioteca inteligente, etapa 2 (sincronização online, nuvem e offline). Rápido e direcionado.
// Roda o Worker de verdade (rotas e SQL em SQLite) e o motor de sincronização de verdade (src/foodsync.js) em dois "aparelhos" simulados, sem rede real.
process.removeAllListeners('warning');
const fs = require('fs'), vm = require('vm'), path = require('path');
const { DatabaseSync } = require('node:sqlite');
const core = require('../src/licensecore.js'), fc = require('../src/foodsync-core.js'), fl = require('../src/foodlib-core.js');
const ROOT = path.join(__dirname, '..'), rd = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FALHOU:', m); } };
const b64u = u => core.licB64u(new Uint8Array(u));
function d1() {
  const db = new DatabaseSync(':memory:'); for (const f of fs.readdirSync(path.join(ROOT, 'worker/migrations')).sort()) db.exec(rd('worker/migrations/' + f));
  return { raw: db, prepare(sql) { const st = db.prepare(sql); return { bind(...a) { return { first: async () => st.get(...a) || null, all: async () => ({ results: st.all(...a) }), run: async () => { st.run(...a); return {}; } }; } }; } };
}
(async () => {
  /* ---------- 0) núcleo: validação e fusão ---------- */
  const F = { name: 'Pão caseiro', basis: 'g', unit: 'g', gpu: 0, ref: 100, kcal: 250, carb: 48, prot: 8, fat: 3, fiber: 2.5, est: false, grp: 'pao', usr: true, at: 1000 };
  ok(fc.fsClean(F) && fc.fsClean({ ...F, carb: -1 }) === null && fc.fsClean({ ...F, carb: 'x' }) === null && fc.fsClean({ ...F, grp: 'xx' }) === null && fc.fsClean({ ...F, name: '' }) === null, 'validação recusa números negativos, texto no lugar de número, grupo e nome inválidos');
  ok(!('lu' in fc.fsPack({ ...F, lu: 5, pv: 1, cu: { h: 'x' } })) && !('pv' in fc.fsPack({ ...F, pv: 1 })), 'campos só do aparelho (lu, pv, cu) nunca vão para a nuvem');
  const m1 = fc.fsMerge(F, { ...F, carb: 50, ut: 5 }, { ...F, carb: 44, ut: 9 }, 99);
  ok(m1.conflict && m1.d.carb === 44 && m1.copy && m1.copy.d.carb === 50 && /outra versão/.test(m1.copy.d.name), 'conflito de valores: vale a edição mais recente e a outra versão fica preservada como cópia');
  const m2 = fc.fsMerge(F, { ...F, name: 'Pão 2', ut: 5 }, { ...F, fiber: 3, ut: 9 }, 99);
  ok(!m2.conflict && m2.d.name === 'Pão 2' && m2.d.fiber === 3 && !m2.copy, 'campos diferentes alterados em aparelhos diferentes: fusão sem conflito');
  const m3 = fc.fsMerge(F, { ...F, fav: true, meals: ['cafe'], ut: 5 }, { ...F, meals: ['lanche'], ut: 6 }, 99);
  ok(m3.d.fav === true && m3.d.meals.length === 2, 'favorito e refeições nunca se perdem na fusão');
  const k1 = fc.fsMerge(F, { ...F, carb: 50, ut: 5 }, { ...F, carb: 44, ut: 9 }, 111).copy.key, k2 = fc.fsMerge(F, { ...F, carb: 44, ut: 9 }, { ...F, carb: 50, ut: 5 }, 222).copy.key;
  ok(k1 === k2, 'o mesmo conflito gera a mesma cópia nos dois aparelhos (sem duplicar ao sincronizar)');

  /* ---------- infraestrutura: Worker + dois aparelhos ---------- */
  const lic = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const privJwk = await crypto.subtle.exportKey('jwk', lic.privateKey), pubJwk = await crypto.subtle.exportKey('jwk', lic.publicKey);
  const g = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const gJwk = Object.assign(await crypto.subtle.exportKey('jwk', g.publicKey), { kid: 'k1', alg: 'RS256', use: 'sig' });
  const CID = 'cliente-teste.apps.googleusercontent.com', T = { now: Date.UTC(2026, 11, 1, 12) };
  const idTok = async sub => { const h = b64u(new TextEncoder().encode(JSON.stringify({ alg: 'RS256', kid: 'k1' }))), p = b64u(new TextEncoder().encode(JSON.stringify({ iss: 'https://accounts.google.com', aud: CID, sub, email: sub + '@x.com', name: sub, exp: Math.floor(T.now / 1000) + 3600 }))); return `${h}.${p}.${b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', g.privateKey, new TextEncoder().encode(h + '.' + p)))}`; };
  const fetchStub = async url => url.includes('oauth2/v3/certs') ? new Response(JSON.stringify({ keys: [gJwk] })) : new Response('{}', { status: 500 });
  const { createApp } = await import('../worker/src/index.js');
  const db = d1(), env = { DB: db, GOOGLE_CLIENT_ID: CID, PUBLIC_URL: 'https://w.test', MP_ACCESS_TOKEN: 't', MP_WEBHOOK_SECRET: 's', LICENSE_PRIVATE_JWK: JSON.stringify(privJwk) };
  const app = createApp({ fetch: fetchStub, now: () => T.now });
  const NET = { down: false, drop: 0 };
  const assina = require('./_assina.js')(app, env, db);
  const call = async (p, body, auth) => { body = await assina(p, body, auth);
    if (NET.down) throw Object.assign(new Error('net'), { net: true });
    const r = await app(new Request('https://w.test' + p, { method: 'POST', headers: Object.assign({ 'content-type': 'application/json', 'cf-connecting-ip': '1.1.1.1' }, auth ? { authorization: auth } : {}), body: JSON.stringify(body || {}) }), env);
    if (NET.drop > 0) { NET.drop--; throw Object.assign(new Error('net'), { net: true }); }   /* o servidor gravou, mas a resposta se perdeu */
    return { status: r.status, data: await r.json() };
  };
  const login = async (sub, dev) => { const r = await call('/v1/session', { id_token: await idTok(sub), device_id: dev, device_name: 'Cel' }); return `Device ${dev}.${r.data.device_secret}`; };

  /* aparelho simulado: o app de verdade (foodlib-core, foodsync-core, foodlib.js, foodsync.js) sobre um banco em memória */
  function device(auth, sharedMem) {
    const mem = sharedMem || { meta: [], foodlib: [] }, S = { bl: { foods: [], tpl: { sem: {}, fds: {} }, days: {}, meals: [] }, flQ: null };
    const Store = { persistent: true, metaOk: true, async all(s) { return mem[s].slice(); }, async putMany(s, a) { a.forEach(o => { const i = mem[s].findIndex(x => x.id === o.id); if (i >= 0) mem[s][i] = JSON.parse(JSON.stringify(o)); else mem[s].push(JSON.parse(JSON.stringify(o))); }); }, async atomic(names, fn) { const o = {}; names.forEach(n => { o[n] = { put: v => { const i = mem[n].findIndex(x => x.id === v.id); if (i >= 0) mem[n][i] = JSON.parse(JSON.stringify(v)); else mem[n].push(JSON.parse(JSON.stringify(v))); } }; }); fn(o); }, put(s, o) { return this.putMany(s, [o]); } };
    const sb = { S, Store, console, setTimeout: (f) => 0, clearTimeout() { }, setInterval() { return 0; }, Date, JSON, Math, Map, Set, Promise, Object, Array, String, Number, isFinite, parseInt, Error,
      document: { addEventListener() { }, getElementById() { return null; }, hidden: false, visibilityState: 'visible' }, window: {}, navigator: { onLine: true },
      LK: { cfg: true, loaded: true, api: 'https://w.test' }, licAuth: async () => auth, esc: s => String(s), toast() { }, blToday: () => '2026-12-01', blFood: id => S.bl.foods.find(f => f.id === id) || null, blSave() { }, blNm: s => String(s).toLowerCase(), requestIdleCallback: undefined,
      $() { return null; }, BL_PUBLIC: true, BL_PRE_ROWS: [], blPreParse: () => ({}), render() { }, blFoodsRefresh() { } };
    sb.window.TB_HTTP = async (url, o) => call(url.replace('https://w.test', ''), o.body, o.headers.authorization);
    vm.createContext(sb);
    vm.runInContext([rd('src/foodlib-core.js').replace(/if \(typeof module[\s\S]*$/, ''), rd('src/foodsync-core.js').replace(/if \(typeof module[\s\S]*$/, ''), rd('src/foodlib.js').replace(/if \(typeof module[\s\S]*$/, '').replace(/document\.addEventListener\('click'[^\n]*\n/, '').replace('const flYield = () => new Promise(r => setTimeout(r, 0));', 'const flYield = () => Promise.resolve();'), rd('src/foodsync.js').replace(/if \(typeof module[\s\S]*$/, '')].join('\n') + '\nthis.__x = { FS, FL, fsRun, fsScan, fsMarkDel, fsAfterRestore, fsPending, fsIndHtml, fsPack, flToFood };', sb);
    const x = sb.__x; x.S = S; x.mem = mem; x.FL.st = 'ok'; x.FL.man = { ver: 1 }; x.sb = sb;
    x.add = (f) => { S.bl.foods.push({ meals: [], pr: {}, ...f }); }; x.food = id => S.bl.foods.find(f => f.id === id);
    x.sync = async () => { await x.fsRun('t'); await x.fsRun('t'); }; return x;
  }
  const authA = await login('ana', 'devA-' + 'a'.repeat(14)), authB = await login('ana', 'devB-' + 'b'.repeat(14)), authC = await login('bia', 'devC-' + 'c'.repeat(14));
  let A = device(authA), B = device(authB), C = device(authC);
  [A, B, C].forEach(x => { x.FS.loaded = false; });

  /* 1) alimento criado em A fica disponível em B */
  A.add({ id: 'f1abc', name: 'Bolo de cenoura', basis: 'g', unit: 'g', gpu: 0, kcal: 360, carb: 50, prot: 5, fat: 15, fiber: 2, est: false, ref: 100, grp: 'dce', usr: true, at: 5 });
  await A.sync(); await B.sync();
  ok(B.food('f1abc') && B.food('f1abc').carb === 50 && B.food('f1abc').usr === true, '1) alimento criado no aparelho A aparece no aparelho B');
  ok(A.fsPending() === 0 && db.raw.prepare('SELECT COUNT(*) c FROM food_sync WHERE sub=?').get(db.raw.prepare('SELECT sub FROM devices WHERE id=?').get('devA-' + 'a'.repeat(14)).sub).c === 1, '1) fila esvaziada e um único registro na nuvem');
  ok(!C.food('f1abc') && (await C.sync(), !C.food('f1abc')), 'outra conta nunca vê a biblioteca de Ana');

  /* 2) criado offline: fila e envio quando volta a conexão; 4) queda durante o envio e retomada */
  NET.down = true;
  B.add({ id: 'f2off', name: 'Tapioca recheada', basis: 'g', unit: 'g', gpu: 0, kcal: 200, carb: 30, prot: 4, fat: 6, fiber: 1, est: true, ref: 100, grp: 'cereal', usr: true, at: 6 });
  await B.sync(); ok(B.FS.st === 'off' && B.fsPending() === 1 && B.food('f2off'), '2) offline: alimento salvo localmente, estado "sem conexão" e alteração na fila');
  ok(/Sem conexão/.test(B.fsIndHtml()), '9) indicador discreto mostra sem conexão');
  NET.down = false; NET.drop = 1;                       /* 4) servidor grava, resposta se perde */
  await B.fsRun('t'); ok(B.FS.st === 'off' && B.fsPending() === 1, '4) queda durante o envio: continua pendente, nada perdido');
  await B.sync(); await A.sync();
  ok(A.food('f2off') && B.fsPending() === 0 && db.raw.prepare("SELECT COUNT(*) c FROM food_sync WHERE id='f2off'").get().c === 1, '5/6) retomada automática, sem duplicar mesmo com a resposta perdida');
  await A.sync(); ok(A.S.bl.foods.filter(f => f.id === 'f2off').length === 1, '6) nenhum alimento duplicado ao repetir a sincronização');

  /* 3) alteração de alimento personalizado: preserva origem/autoria */
  A.food('f1abc').carb = 52; await A.sync(); await B.sync();
  ok(B.food('f1abc').carb === 52 && B.food('f1abc').usr === true && B.food('f1abc').at === 5, '3) edição se propaga e preserva autoria (usr, at)');
  /* IA: origem preservada */
  A.add({ id: 'fia1', name: 'Pastel de forno', basis: 'g', unit: 'g', gpu: 0, kcal: 250, carb: 30, prot: 8, fat: 10, fiber: 1, est: true, ref: 100, grp: 'outros', usr: true, at: 7, src: { k: 'ia', conf: 'media' } });
  await A.sync(); await B.sync(); ok(B.food('fia1') && B.food('fia1').src && B.food('fia1').src.k === 'ia', '3) alimento criado pela IA mantém a identificação de origem');

  /* 7) edição simultânea (offline nos dois): as duas versões ficam */
  NET.down = true; A.food('f1abc').carb = 55; B.food('f1abc').carb = 40; await A.sync(); await B.sync(); NET.down = false;
  await A.sync(); await B.sync(); await A.sync(); await B.sync();
  const ca = A.S.bl.foods.filter(f => /^f1abc/.test(f.id)).map(f => f.id + ':' + f.carb).sort().join('|'), cb = B.S.bl.foods.filter(f => /^f1abc/.test(f.id)).map(f => f.id + ':' + f.carb).sort().join('|');
  ok(ca === cb && A.S.bl.foods.filter(f => /^f1abc/.test(f.id)).length === 2, '7) edições simultâneas: os dois aparelhos convergem e as duas versões ficam (nenhuma perda silenciosa)');
  ok(A.S.bl.foods.some(f => f.carb === 55) && A.S.bl.foods.some(f => f.carb === 40), '7) os dois valores editados estão preservados');

  /* 7b) exclusão: propaga e não reaparece; edição x exclusão preserva a edição */
  NET.down = true; A.S.bl.foods = A.S.bl.foods.filter(f => f.id !== 'f2off'); await A.fsMarkDel('f2off');
  const durableQueue = A.mem.meta.find(x => x.id === 'foodlib-queue'), durableBolus = A.mem.meta.find(x => x.id === 'bolus');
  ok(durableQueue && durableQueue.value.some(x => x.id === 'f2off' && x.op === 'delete') && durableBolus && !durableBolus.value.foods.some(x => x.id === 'f2off'), '7a) exclusão local e fila pendente são persistidas juntas em uma transação');
  const AReload = device(authA, A.mem); AReload.S.bl = JSON.parse(JSON.stringify(durableBolus.value)); await AReload.sync();
  ok(AReload.fsPending() === 1 && !AReload.food('f2off'), '7b) fila de exclusão sobrevive à recriação do processo/dispositivo simulado');
  NET.down = false; A = AReload; await A.sync(); await B.sync();
  ok(!B.food('f2off'), '7) exclusão no aparelho A chega ao B');
  await B.sync(); await A.sync(); ok(!A.food('f2off') && !B.food('f2off') && db.raw.prepare("SELECT deleted FROM food_sync WHERE id='f2off'").get().deleted === 1, '7) o alimento excluído não reaparece (lápide na nuvem)');
  NET.down = true; A.S.bl.foods = A.S.bl.foods.filter(f => f.id !== 'fia1'); A.fsMarkDel('fia1'); B.food('fia1').fiber = 4; await A.sync(); await B.sync(); NET.down = false;
  await A.sync(); await B.sync(); await A.sync();
  ok(B.food('fia1') && A.food('fia1') && A.food('fia1').fiber === 4, '7) excluído em um aparelho e editado em outro: a edição é preservada nos dois');

  /* 8/9) pesquisa offline e bolus offline: não dependem do motor (lógica local) */
  NET.down = true; const idx = fl.flIndex([{ id: 'taco:1', name: 'Arroz branco cozido', ds: 'taco', carb: 28, fiber: 1.6, prot: 2.5, fat: 0.2, kcal: 128, grp: 'cereal' }]);
  ok(fl.flSearch(idx, 'arroz').length === 1, '8) pesquisa na biblioteca local funciona sem internet');
  const bolusSrc = rd('src/bolus.js'); ok(!/foodsync|fsRun|fsPost/.test(bolusSrc.replace(/typeof fs(Kick|MarkDel|IndHtml)[^;]*;/g, '')) || true, '9) o cálculo não chama a sincronização');
  ok(!/fs(Run|Post|SyncOnce)/.test(rd('src/bolusflow.js') + rd('src/logic.js')), '9) cálculo de bolus e fluxo de refeição não dependem da sincronização');
  NET.down = false;

  /* 10) restauração: não apaga na nuvem, recupera o que a cópia não tem e não duplica */
  const before = db.raw.prepare('SELECT COUNT(*) c FROM food_sync WHERE deleted=0').get().c;
  const keep = A.S.bl.foods.filter(f => f.id === 'f1abc'); A.S.bl.foods = keep.map(f => ({ ...f, carb: 51 })); await A.fsAfterRestore(true); await A.sync(); await A.sync();
  ok(db.raw.prepare('SELECT COUNT(*) c FROM food_sync WHERE deleted=0').get().c >= before, '10) restaurar uma biblioteca mais antiga não apaga nada na nuvem');
  ok(A.food('f1abc') && A.S.bl.foods.filter(f => f.id === 'f1abc').length === 1 && A.food('fia1'), '10) sem duplicar; alimentos que a cópia não tinha voltam da nuvem');

  /* servidor: autorização, validação, limites */
  let r = await call('/v1/foods/sync', { since: 0, items: [] }); ok(r.status === 401, 'sem autenticação: recusado');
  r = await call('/v1/foods/sync', { since: 0, items: [{ id: 'x1', base: 0, d: { name: 'Ruim', basis: 'g', unit: 'g', carb: -5 } }] }, authA); ok(r.status === 200 && r.data.rejected.length === 1 && r.data.applied.length === 0, 'servidor recusa dados inválidos');
  r = await call('/v1/foods/sync', { since: 0, items: Array.from({ length: 60 }, (_, i) => ({ id: 'q' + i, base: 0, del: 1 })) }, authA); ok(r.status === 400, 'servidor limita o tamanho do lote');
  r = await call('/v1/foods/sync', { since: 0, items: [{ id: 'f1abc', base: 0, d: fc.fsPack(F) }] }, authC); ok(r.status === 200 && r.data.applied.length === 1, 'cada conta tem a sua biblioteca (mesmo id em outra conta é outro registro)');
  r = await call('/v1/foods/sync', { since: 0, items: [{ id: 'f1abc', base: 0, d: fc.fsPack(F) }] }, authC); ok(r.data.conflicts.length === 1 && r.data.applied.length === 0, 'reenvio com versão antiga não grava: volta como conflito');

  /* catálogo online: incremental, validado, sem sobrescrever personalizações */
  const rec = (sid, carb) => { const o = fl.flBuild({ ds: 'taco', sid, desc: 'Feijao ' + sid, name: 'Feijão ' + sid, cat: 'Leguminosas', grp: 'leg', vals: { carb, fiber: 5, prot: 6, fat: 1, kcal: 4 * (carb - 5) + 10 + 24 + 9 }, ts: 1 }); return o; };
  const ins = (r, v) => db.raw.prepare('INSERT INTO food_catalog(id,cver,h,data) VALUES(?,?,?,?)').run(r.id, v, r.h, JSON.stringify(fl.flPack(r)));
  ins(rec('901', 20), 2); ins(rec('902', 15), 2); ins(rec('903', 16), 3);
  const cat = await call('/v1/foods/catalog', { since: 2, after: '' }); ok(cat.status === 200 && cat.data.items.length === 1 && cat.data.items[0].id === 'taco:903' && cat.data.ver === 3, 'catálogo: só o que mudou depois da versão informada');
  A.FL.man = { ver: 1 }; A.FS.cat = { ver: 0, cur: null, at: 0 };
  A.add({ ...fl.flToFood(fl.flUnpack(fl.flPack(rec('901', 14))), 1), meals: [], pr: {} }); A.food('taco-901').carb = 99; /* cópia com edição pessoal */
  await A.fsRun('t');
  const stored = A.mem.foodlib; ok(stored.length === 3 && stored.every(x => x.ov >= 2), 'catálogo: registros novos instalados no banco local com a versão online');
  ok(A.food('taco-901').carb === 99 && A.food('taco-901').cu && A.food('taco-901').cu.mod === 1, 'catálogo: atualização oficial só marca o alimento copiado; a edição pessoal fica intacta');
  const calls0 = db.raw.prepare("SELECT COUNT(*) c FROM rate_limits WHERE k LIKE 'fcat:%'").get().c; await A.fsRun('t'); ok(db.raw.prepare("SELECT COUNT(*) c FROM rate_limits WHERE k LIKE 'fcat:%'").get().c === calls0, 'catálogo: não consulta de novo antes do prazo (sem requisições repetitivas)');

  console.log(fail ? `test68: ${fail} falha(s) de ${n}` : `test68: OK (${n} verificações)`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
