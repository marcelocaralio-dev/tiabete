// Exclusão de conta de ponta a ponta: app público REAL (www/index.html) no Chromium × Worker REAL sobre SQLite (todas as migrações). Google simulado, sem rede.
// Rode depois de GLUXO_PUBLICO=1 npm run build:web.  Testes: A exclusão, B novo login, C reinício/concorrência, D catálogo, E página externa (mesma rota).
process.removeAllListeners('warning');
const fs = require('fs'), path = require('path');
const { DatabaseSync } = require('node:sqlite');
const core = require('../src/licensecore.js');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('playwright-core')); }
const ROOT = path.join(__dirname, '..'), rd = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let fail = 0, n = 0; const ok = (c, m) => { n++; console.log((c ? 'OK    ' : 'FALHA ') + m); if (!c) fail++; };
const b64u = u => core.licB64u(new Uint8Array(u)), enc = t => new TextEncoder().encode(t);
function d1() {
  const db = new DatabaseSync(':memory:'); for (const f of fs.readdirSync(path.join(ROOT, 'worker/migrations')).sort()) db.exec(rd('worker/migrations/' + f));
  return { raw: db, prepare(sql) { return { bind(...a) { const x = m => db.prepare(sql)[m](...a); return { x, first: async () => x('get') || null, all: async () => ({ results: x('all') }), run: async () => { x('run'); return {}; } }; } }; },
    async batch(l) { db.exec('BEGIN'); try { l.forEach(s => s.x('run')); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } } };
}
(async () => {
  const lic = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const g = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const gJwk = Object.assign(await crypto.subtle.exportKey('jwk', g.publicKey), { kid: 'k1', alg: 'RS256', use: 'sig' });
  const CID = 'app.apps.googleusercontent.com'; let SUB = 'sub-teste';
  const idTok = async () => { const t = Math.floor(Date.now() / 1000), h = b64u(enc(JSON.stringify({ alg: 'RS256', kid: 'k1' }))), p = b64u(enc(JSON.stringify({ iss: 'https://accounts.google.com', aud: CID, sub: SUB, email: 'teste@x.com', name: 'Teste', iat: t, exp: t + 3000 }))); return `${h}.${p}.${b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', g.privateKey, enc(h + '.' + p)))}`; };
  const db = d1(), env = { DB: db, GOOGLE_CLIENT_ID: CID, PUBLIC_URL: 'https://w.test', MP_ACCESS_TOKEN: 't', MP_WEBHOOK_SECRET: 's', DEVICE_HMAC_KEY: 'k'.repeat(32), LICENSE_PRIVATE_JWK: JSON.stringify(await crypto.subtle.exportKey('jwk', lic.privateKey)) };
  const { createApp } = await import('../worker/src/index.js');
  const app = createApp({ fetch: async u => u.includes('oauth2/v3/certs') ? new Response(JSON.stringify({ keys: [gJwk] })) : new Response('{}', { status: 500 }), now: () => Date.now() });
  const q = (sql, ...a) => db.raw.prepare(sql).all(...a), count = t => q(`SELECT COUNT(*) AS n FROM ${t} WHERE sub=?`, SUB)[0].n;
  const TAB = ['accounts', 'devices', 'licenses', 'user_sync', 'user_sync_hist', 'food_sync'], cloud = () => Object.fromEntries(TAB.map(t => [t, count(t)]));
  db.raw.prepare('INSERT INTO food_catalog(id,cver,h,data) VALUES(?,?,?,?)').run('of1', 1, 'h', '{}');
  const html = rd('www/index.html').replace(/window\.TB_LICENSE_PUBKEY = .*?;\n/, `window.TB_LICENSE_PUBKEY = ${JSON.stringify(JSON.stringify(await crypto.subtle.exportKey('jwk', lic.publicKey)))};\n`);

  const b = await chromium.launch(), errs = [], drop = { del: 0 };
  async function device(name) {
    const ctx = await b.newContext({ serviceWorkers: 'block' }), p = await ctx.newPage(); p.on('pageerror', e => errs.push(name + ': ' + e.message));
    await p.route(/^https?:/, r => r.request().url().split('#')[0] === 'https://app.test/' ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }) : r.request().url() === 'https://app.test/foodlib/catalog.json' ? r.fulfill({ contentType: 'application/json', body: rd('www/foodlib/catalog.json') }) : r.abort());
    await p.exposeFunction('__tok', idTok);
    await p.exposeFunction('__srv', async (url, o) => {
      if (/oauth2\.googleapis/.test(url)) return { status: 200, data: {} };
      const route = new URL(url).pathname, r = await app(new Request('https://w.test' + route, { method: 'POST', headers: Object.assign({ 'cf-connecting-ip': '1.1.1.1' }, o.headers), body: JSON.stringify(o.body || {}) }), env);
      const out = { status: r.status, data: await r.json() };
      if (route === '/v1/account/delete' && drop.del) { drop.del--; return { lost: true }; }
      return out;
    });
    const d = { p, ev: (f, a) => p.evaluate(f, a) };
    d.open = async () => {
      await p.goto('https://app.test/'); await p.waitForFunction(() => window.TB_DRV && S.adReady, null, { timeout: 20000 });
      await p.evaluate(() => { sessionStorage.setItem('cp-reload', '1'); /* sem o recarregamento automático de conveniência, que derrubaria o servidor simulado */ window.__off = false; window.TB_HTTP = async (u, o) => { if (window.__off) throw new Error('net'); const r = await window.__srv(u, { headers: o.headers, body: o.body }); if (r.lost) throw new Error('net'); return r; }; TB_DRV.idToken = () => window.__tok(); ['tb-gate', 'tb-splash', 'lk'].forEach(i => { const e = document.getElementById(i); if (e) e.remove(); }); });
    };
    d.login = async () => {
      await d.ev(async () => { await TB_SECURE.set('g-refresh', 'rt'); await TB_SECURE.setCfg('login-skip', false); await TB_SECURE.setCfg('g-profile', { email: 'teste@x.com', name: 'Teste' }); Object.assign(TB_DRV_STATE, { conn: true, profile: { email: 'teste@x.com', name: 'Teste' } }); window.dispatchEvent(new CustomEvent('tb-auth', { detail: { type: 'connected' } })); });
      await p.waitForFunction(() => TB_SECURE.has('lic-secret'), null, { timeout: 15000 });
    };
    d.sync = () => d.ev(async () => { for (let i = 0; i < 3; i++) { CP.nextTry = 0; await cpsRun(); await fsRun(); await new Promise(s => setTimeout(s, 200)); } });
    d.ate = async (f) => { for (let i = 0; i < 150; i++) { if (await p.evaluate(f)) return; await p.waitForTimeout(100); } throw new Error('tempo esgotado em ' + name); };
    d.limpo = () => d.ate(async () => { const m = await TB_SECURE.getCfg('conta-excl'); return !!m && !m.job; });
    d.reload = async () => { await p.waitForTimeout(700); await d.open(); };
    return d;
  }
  /* tudo o que é registro clínico, lido do BANCO do aparelho */
  const clinico = d => d.ev(async () => {
    const o = {}; for (const s of ['records', 'hba1c', 'schemes', 'exams', 'events', 'inslog']) o[s] = (await Store.all(s)).sort((a, b) => a.id < b.id ? -1 : 1);
    const m = await Store.all('meta'), v = id => (m.find(x => x.id === id) || {}).value;
    for (const id of ['plan', 'saved-meals', 'a1c-target', 'alerts']) o[id] = v(id) === undefined ? null : v(id);
    const bl = v('bolus') || {}; for (const k of ['meals', 'days', 'tpl', 'rlog', 'ratios', 'rhist', 'ratio']) o['bl.' + k] = bl[k] === undefined ? null : bl[k];
    const pf = v('profile') || {}; o.diabetes = [pf.type || '', pf.dcat || '', pf.team || ''];
    return JSON.stringify(o);
  });
  const local = d => d.ev(async () => { const m = await Store.all('meta'), v = id => (m.find(x => x.id === id) || {}).value, pf = v('profile') || {};
    return { pf: ['name', 'birth', 'sex', 'height', 'weight', 'photo'].filter(k => pf[k]).concat((pf.wtHist || []).length ? ['wtHist'] : []), theme: v('theme') || null, gx: localStorage.getItem('tb-gx'), modo: localStorage.getItem('tb-inicio'), foods: (v('bolus').foods || []).map(f => f.id).filter(i => /^f(usado|solto|novo)/.test(i)).sort(), fav: (v('bolus').foods || []).filter(f => f.fav).length }; });

  /* ================= preparo ================= */
  const A = await device('A'), B = await device('B');
  await A.open(); await A.login(); await A.sync();
  await A.ev(async () => {
    S.profile = pfClean({ name: 'Pessoa Antiga', birth: '1980-01-02', sex: 'F', height: 165, weight: 70, type: 'Tipo MODY', team: 'Dra. X', wtHist: [{ d: '2026-11-01', kg: 71 }] }); await pfSave();
    await Store.put('meta', { id: 'theme', value: 'dark' }); localStorage.setItem('tb-gx', '{"antigo":1}'); localStorage.setItem('tb-inicio', 'antigo');
    const food = (id, name) => ({ id, name, basis: 'g', unit: 'g', gpu: 0, kcal: 100, carb: 20, prot: 2, fat: 1, fiber: 1, est: false, usr: true, fav: true, meals: ['almoco'], pr: { almoco: 2 }, at: 1 });
    S.bl.foods.push(food('fusado', 'Bolo da casa'), food('fsolto', 'Vitamina caseira'));
    S.bl.meals = [{ id: 'm1', ts: Date.now() - 864e5, date: '2026-12-01', time: '12:00', meal: 'almoco', net: 19, carb: 20, fiber: 1, prot: 2, fat: 1, kcal: 100, ui: null, calcTs: null, app: { st: 'nao' }, its: [{ f: 'fusado', n: 'Bolo da casa', q: 100 }] }];
    S.bl.days['2026-12-01'] = { cafe: [], almoco: [{ f: 'fusado', q: 100 }], lanche: [], jantar: [], ceia: [] };
    await Store.put('meta', { id: 'bolus', value: S.bl });
    await Store.put('records', { id: 'r1', ts: Date.now() - 3600e3, date: '2026-12-01', time: '08:00', glucose: 110, note: 'jejum' });
    await Store.put('hba1c', { id: 'h1', date: '2026-10-01', value: 6.4 });
    await Store.put('events', { id: 'e1', date: '2026-11-20', text: 'observação' });
    await Store.put('inslog', { id: 'i1', ts: Date.now() - 7200e3, date: '2026-12-01', kind: 'fast', units: 4 });
    await Store.put('exams', { id: 'x1', date: '2026-10-01', items: [], title: 'Exame' });
  });
  await A.reload(); await A.ev(async () => { await Store.put('meta', { id: 'bolus', value: S.bl }); }); await A.sync();
  const copiaAntiga = await A.ev(() => backupText());
  await B.open(); await B.login(); await B.sync(); await B.reload(); await B.sync();
  console.log('biblioteca enviada:', q('SELECT id FROM food_sync WHERE sub=?', SUB).map(x => x.id).join());
  const antes = cloud(); ok(antes.accounts === 1 && antes.devices === 2 && antes.user_sync >= 8 && antes.food_sync >= 2, 'A: conta, perfil, preferências e biblioteca na nuvem ' + JSON.stringify(antes));
  ok((await local(B)).pf.length === 6 && (await local(B)).foods.length === 2, 'A: segundo aparelho recebeu a conta');
  const cl0 = await clinico(A), clB0 = await clinico(B);
  const dif = (x, y) => { x = JSON.parse(x); y = JSON.parse(y); Object.keys(x).forEach(k => { if (JSON.stringify(x[k]) !== JSON.stringify(y[k])) console.log('DBG dif', k, JSON.stringify(x[k]).slice(0, 300), '=>', JSON.stringify(y[k]).slice(0, 300)); }); };

  /* ================= A: exclusão pela tela ================= */
  await A.ev(() => go('privacidade')); await A.p.click('[data-act="ct-del-ask"]'); await A.p.fill('#del-t', 'EXCLUIR');
  await A.ev(() => { window.__off = true; }); await A.p.click('#del-go'); await A.p.waitForFunction(() => /NÃO foi confirmada/.test(document.getElementById('del-msg').textContent));
  ok(cloud().accounts === 1 && (await local(A)).pf.length === 6, 'sem internet: não confirma e nada é apagado');
  await A.ev(() => { window.__off = false; }); await A.p.click('#del-go'); await A.p.waitForFunction(() => [...document.querySelectorAll('h2')].some(h => h.textContent === 'Conta excluída'), null, { timeout: 15000 });
  const c1 = cloud(); ok(Object.values(c1).every(v => v === 0), 'A: servidor sem nenhum dado da conta ' + JSON.stringify(c1));
  await A.p.click('[data-act="ct-ok"]'); await A.reload();
  const l1 = await local(A), cl1 = await clinico(A);
  dif(cl0, cl1); ok(cl1 === cl0, 'A: registros clínicos locais idênticos (byte a byte)');
  ok(!l1.pf.length && l1.theme === null && l1.gx === null && l1.modo === null, 'A: perfil e preferências saíram do aparelho e não voltam ao reabrir ' + JSON.stringify(l1));
  ok(l1.foods.join() === 'fusado' && l1.fav === 0, 'A: alimento sem uso saiu; o usado em refeição ficou, sem marcações pessoais ' + JSON.stringify(l1.foods));

  /* ================= C: reinício e aparelho antigo ================= */
  ok(await A.ev(async () => !(await TB_SECURE.has('g-refresh')) && !(await TB_SECURE.has('lic-secret')) && (await TB_SECURE.getCfg('conta-excl')).at > 0 && !CP.sub && !Object.keys(FS.base).length), 'C: o estado de exclusão persiste depois de reabrir');
  await B.ev(async () => { await Store.put('meta', { id: 'theme', value: 'light' }); });
  await B.sync(); ok(Object.values(cloud()).every(v => v === 0), 'C: aparelho antigo tentando sincronizar é recusado');
  const st = await B.ev(async () => { const a = await licAuth(); return (await TB_HTTP(LK.api + '/v1/user/sync', { headers: { authorization: a }, body: { since: 0, items: [] } })).status; });
  ok(st === 401, 'C: o servidor responde 401 à sincronização antiga');

  /* ================= B: novo login com o mesmo Google ================= */
  await A.login(); await A.sync(); await A.reload(); await A.sync();
  let c2 = cloud(); ok(c2.accounts === 1 && c2.devices === 1 && c2.licenses === 0, 'B: conta nova criada, sem a licença anterior');
  ok(c2.user_sync === 0 && c2.user_sync_hist === 0 && c2.food_sync === 0, 'B: nenhum dado antigo foi enviado à conta nova ' + JSON.stringify(c2));
  const l2 = await local(A); ok(!l2.pf.length && l2.theme === null && l2.gx === null, 'B: perfil vazio e preferências padrão');
  ok(await clinico(A) === cl0, 'B: registros clínicos intactos');
  /* B antigo, depois de a conta nova existir */
  await B.sync(); ok(cloud().user_sync === 0 && cloud().food_sync === 0, 'C: aparelho antigo não restaura nada na conta nova');
  await B.ev(async () => { LK.tried = 0; await licRefresh(true); });
  await B.limpo();
  dif(clB0, await clinico(B)); const lb = await local(B); ok(!lb.pf.length && lb.theme === null && !lb.foods.length && await clinico(B) === clB0, 'C: aparelho antigo recebe 410, limpa as cópias e mantém os registros ' + JSON.stringify(lb));
  await B.reload(); await B.login(); await B.sync(); await B.reload(); await B.sync();
  ok(cloud().user_sync === 0 && cloud().food_sync === 0, 'C: novo login no aparelho antigo também não envia dados antigos ' + JSON.stringify(cloud()));

  /* dado novo, criado pela pessoa, sincroniza normalmente */
  await A.ev(async () => { await Store.put('meta', { id: 'theme', value: 'auto' }); S.bl.foods.push({ id: 'fnovo', name: 'Alimento novo', basis: 'g', unit: 'g', gpu: 0, kcal: 1, carb: 1, prot: 0, fat: 0, fiber: 0, est: false, usr: true }); await Store.put('meta', { id: 'bolus', value: S.bl }); });
  await A.sync();
  ok(q("SELECT id FROM user_sync WHERE sub=?", SUB).map(x => x.id).join() === 'm:theme' && q('SELECT id FROM food_sync WHERE sub=?', SUB).map(x => x.id).join() === 'fnovo', 'B: só o que a pessoa cria depois vai para a conta nova');

  /* restaurar uma cópia anterior à exclusão */
  await A.ev(async t => { S.rest = await bkValidate(JSON.parse(t)); await restoreBackup(true); }, copiaAntiga); await A.reload(); await A.sync();
  const l3 = await local(A), sync3 = q('SELECT id,data FROM user_sync WHERE sub=?', SUB), foods3 = q('SELECT id,deleted FROM food_sync WHERE sub=? AND deleted=0', SUB).map(x => x.id);
  ok(l3.pf.includes('name') && l3.foods.includes('fsolto'), 'restauração: a cópia antiga volta ao aparelho ' + JSON.stringify(l3));
  ok(!/Antiga|antigo|1980|"dark"/.test(JSON.stringify(sync3)) && !foods3.includes('fsolto') && !foods3.includes('fusado'), 'restauração: nada da cópia antiga vai sozinho para a conta nova ' + JSON.stringify([sync3.map(x => x.id), foods3]));

  /* ================= D: catálogo oficial ================= */
  ok(q('SELECT COUNT(*) AS n FROM food_catalog')[0].n === 1, 'D: catálogo oficial no servidor intacto');
  const cat = await A.ev(async () => { await flImport(); await flEnsure(); return (await Store.all('foodlib')).length; });
  ok(cat > 100, 'D: catálogo oficial continua no aparelho (' + cat + ' itens)');

  /* ================= C: resposta perdida e app fechado no meio da limpeza ================= */
  await A.ev(async () => { S.profile = pfClean({ ...(S.profile || {}), name: 'Segunda Conta' }); await pfSave(); }); await A.sync();
  ok(q("SELECT COUNT(*) AS n FROM user_sync WHERE sub=? AND id='p:name'", SUB)[0].n === 1, 'preparo: nome novo na nuvem');
  drop.del = 1; await A.ev(() => go('privacidade')); await A.p.click('[data-act="ct-del-ask"]'); await A.p.fill('#del-t', 'EXCLUIR'); await A.p.click('#del-go');
  await A.p.waitForFunction(() => /NÃO foi confirmada/.test(document.getElementById('del-msg').textContent));
  ok(cloud().accounts === 0 && (await local(A)).pf.includes('name'), 'resposta perdida: servidor excluiu, app não anuncia sucesso');
  await A.ev(() => { closeSheet(); window.cpsClearScope = () => new Promise(() => { }); LK.tried = 0; licRefresh(true); });
  await A.ate(async () => !!((await TB_SECURE.getCfg('conta-excl')) || {}).job);
  await A.p.waitForTimeout(500); ok((await local(A)).pf.includes('name'), 'limpeza interrompida no meio (app será fechado)');
  await A.reload(); await A.limpo();
  ok(!(await local(A)).pf.length, 'ao reabrir, a limpeza é retomada e concluída');
  await A.login(); await A.sync(); ok(cloud().accounts === 1 && cloud().user_sync === 0 && cloud().food_sync === 0, 'novo login depois da interrupção: conta vazia ' + JSON.stringify(cloud()));

  /* ================= C: cópia antiga em INSTALAÇÃO NOVA (sem nada no aparelho que lembre a exclusão) ================= */
  const vazio = () => { const c = cloud(); return c.user_sync === 0 && c.food_sync === 0 && c.user_sync_hist === 0; };
  const restaura = (d, t) => d.ev(async x => { S.rest = await bkValidate(JSON.parse(x)); await restoreBackup(true); }, t);
  for (const ordem of ['antes do login', 'depois do login']) {
    const N = await device('N ' + ordem); await N.open();
    if (ordem === 'antes do login') { await restaura(N, copiaAntiga); await N.reload(); await N.login(); }
    else { await N.login(); await N.sync(); await restaura(N, copiaAntiga); }
    await N.sync(); await N.reload(); await N.sync(); await N.reload(); await N.sync();
    const ln = await local(N), registros = await N.ev(async () => (await Store.all('records')).map(x => x.id + ':' + x.glucose).join());
    ok(ln.pf.includes('name') && ln.foods.join() === 'fsolto,fusado' && registros === 'r1:110', `C (restaura ${ordem}): a cópia volta ao aparelho, com os registros clínicos`);
    ok(vazio(), `C (restaura ${ordem}): nada da cópia é enviado à conta nova ` + JSON.stringify([q('SELECT id FROM user_sync WHERE sub=?', SUB).map(x => x.id), q('SELECT id FROM food_sync WHERE sub=?', SUB).map(x => x.id)]));
    if (ordem === 'antes do login') {
      /* ação da própria pessoa: peso novo vai sozinho, sem o histórico antigo; marcar o alimento antigo não o envia */
      await N.ev(async () => { const h = (S.profile.wtHist || []).concat({ d: '2026-12-13', kg: 68 }); S.profile = pfClean({ ...S.profile, weight: 68, wtHist: h }); await pfSave(); S.bl.foods.find(f => f.id === 'fusado').fav = true; await Store.put('meta', { id: 'bolus', value: S.bl }); });
      await N.sync();
      const linhas = Object.fromEntries(q('SELECT id,data FROM user_sync WHERE sub=?', SUB).map(x => [x.id, JSON.parse(x.data)]));
      ok(Object.keys(linhas).sort().join() === 'p:weight,p:wtHist' && JSON.stringify(linhas['p:wtHist']) === '[{"d":"2026-12-13","kg":68}]' && count('food_sync') === 0, 'C: peso novo não leva o histórico antigo; alimento antigo não sobe ao ser marcado ' + JSON.stringify(linhas));
      ok((await N.ev(() => S.profile.wtHist.length)) >= 2, 'C: o histórico de peso continua inteiro no aparelho');
      db.raw.prepare('DELETE FROM user_sync WHERE sub=?').run(SUB); db.raw.prepare('DELETE FROM user_sync_hist WHERE sub=?').run(SUB);
    }
  }

  /* ================= D: aparelho offline com alterações pendentes durante a exclusão ================= */
  SUB = 'sub-offline';
  const O = await device('O'), P = await device('P');
  await O.open(); await O.login(); await O.sync();
  await O.ev(async () => { S.profile = pfClean({ name: 'Antigo Offline', height: 170 }); await pfSave(); S.bl.foods.push({ id: 'fsolto', name: 'Suco antigo', basis: 'g', unit: 'g', gpu: 0, kcal: 1, carb: 1, prot: 0, fat: 0, fiber: 0, est: false, usr: true, fav: true }); await Store.put('meta', { id: 'bolus', value: S.bl }); await Store.put('records', { id: 'ro', ts: Date.now(), date: '2026-12-02', time: '09:00', glucose: 99 }); });
  await O.sync(); await O.reload(); await O.sync();
  await P.open(); await P.login(); await P.sync(); await P.reload(); await P.sync();
  ok(cloud().user_sync >= 2 && count('food_sync') > 0, 'D: preparo com dois aparelhos sincronizados');
  await O.ev(async () => { window.__off = true; await Store.put('meta', { id: 'theme', value: 'dark' }); S.profile = pfClean({ ...S.profile, name: 'Pendente Offline' }); await pfSave(); S.bl.foods.push({ id: 'fsolto2', name: 'Pendente', basis: 'g', unit: 'g', gpu: 0, kcal: 1, carb: 1, prot: 0, fat: 0, fiber: 0, est: false, usr: true }); await Store.put('meta', { id: 'bolus', value: S.bl }); });
  await O.sync();
  const clO = await clinico(O);
  ok(await O.ev(() => !!Object.keys(CP.pend).length), 'D: aparelho offline tem filas pendentes');
  await P.ev(() => go('privacidade')); await P.p.click('[data-act="ct-del-ask"]'); await P.p.fill('#del-t', 'EXCLUIR'); await P.p.click('#del-go'); await P.p.waitForFunction(() => [...document.querySelectorAll('h2')].some(h => h.textContent === 'Conta excluída'), null, { timeout: 15000 });
  await P.p.click('[data-act="ct-ok"]'); await P.reload(); await P.login(); await P.sync();
  ok(cloud().accounts === 1 && vazio(), 'D: conta nova criada no outro aparelho, vazia');
  /* pior caso: volta a ter internet e a pessoa entra de novo com o Google direto, sem passar pela recusa 410 */
  const antigoSegredo = await O.ev(() => TB_SECURE.get('lic-secret'));
  await O.ev(async () => { window.__off = false; await licSession(); });   /* o mesmo caminho do botão de entrar com o Google */
  ok(await O.ev(async s => (await TB_SECURE.get('lic-secret')) !== s, antigoSegredo), 'D: o aparelho offline ganhou uma credencial válida na conta nova (pior caso)');
  await O.sync(); await O.reload(); await O.sync(); await O.reload(); await O.sync();
  ok(vazio(), 'D: filas e dados antigos do aparelho offline não chegam à conta nova ' + JSON.stringify(cloud()));
  const lo = await local(O); ok(!lo.pf.length && lo.theme !== 'dark' && !lo.foods.includes('fsolto') && await clinico(O) === clO, 'D: o aparelho offline apaga as cópias da conta antiga e mantém os registros ' + JSON.stringify(lo));

  /* ================= F: biblioteca ================= */
  ok(q('SELECT COUNT(*) AS n FROM food_catalog')[0].n === 1 && q('SELECT COUNT(*) AS n FROM food_sync WHERE sub=?', SUB)[0].n === 0, 'F: catálogo oficial intacto e nenhum alimento antigo ou de fábrica na conta nova');

  ok(!errs.length, 'sem erros de página ' + errs.join(' | '));
  await b.close(); console.log(fail ? `publico-exclusao-e2e: ${fail} FALHA(S) em ${n}` : `publico-exclusao-e2e ok (${n} verificações)`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
