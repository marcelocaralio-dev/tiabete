// Etapa 2: propriedade dos dados. App público REAL no Chromium × Worker REAL sobre SQLite. Google simulado, sem rede. NÃO comprova o comportamento no Android.
// Rode depois de GLUXO_PUBLICO=1 npm run build:web.  Cenários A–I: cópia antiga/nova, mesma/outra conta, mesclar, desfazer, troca de conta com fila, conta excluída.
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
      await p.evaluate(() => { sessionStorage.setItem('cp-reload', '1'); /* sem o recarregamento automático de conveniência, que derrubaria o servidor simulado */ window.__off = false; window.TB_HTTP = async (u, o) => { if (window.__off && !/v1\/logout/.test(u)) throw new Error('net'); const r = await window.__srv(u, { headers: o.headers, body: o.body }); if (r.lost) throw new Error('net'); return r; }; TB_DRV.idToken = () => window.__tok(); ['tb-gate', 'tb-splash', 'lk'].forEach(i => { const e = document.getElementById(i); if (e) e.remove(); }); });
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

  /* ================= apoio ================= */
  /* só o que é da pessoa: os alimentos de fábrica (e suas cópias de conflito, comportamento anterior) ficam fora da comparação */
  const todasAsLinhas = sub => JSON.stringify([db.raw.prepare('SELECT id,data FROM user_sync WHERE sub=? ORDER BY id').all(sub), db.raw.prepare('SELECT id,data,deleted FROM food_sync WHERE sub=? ORDER BY id').all(sub).filter(x => /^f[AB]\d/.test(x.id)).map(x => { const d = x.data ? JSON.parse(x.data) : null; if (d) { delete d.ut; if (d.meals && !d.meals.length) delete d.meals; if (d.pr && !Object.keys(d.pr).length) delete d.pr; } return { ...x, data: d && JSON.stringify(d) }; })]);   /* carimbo de hora e campos vazios que qualquer segundo aparelho acrescenta não contam */
  const linha = (sub, id) => { const r = db.raw.prepare('SELECT data FROM user_sync WHERE sub=? AND id=?').get(sub, id); return r ? JSON.parse(r.data) : undefined; };
  const alimentos = sub => db.raw.prepare('SELECT id FROM food_sync WHERE sub=? AND deleted=0 ORDER BY id').all(sub).map(x => x.id).filter(i => /^f[AB]\d/.test(i));
  const food = (d, id, name) => d.ev(async ([id, name]) => { S.bl.foods.push({ id, name, basis: 'g', unit: 'g', gpu: 0, kcal: 100, carb: 20, prot: 2, fat: 1, fiber: 1, est: false, usr: true }); await Store.put('meta', { id: 'bolus', value: S.bl }); }, [id, name]);
  const perfil = (d, o) => d.ev(async o => { S.profile = pfClean({ ...(S.profile || {}), ...o }); await pfSave(); }, o);
  const restaura = async (d, t, substituir = true) => { await d.ev(async ([x, r]) => { S.rest = await bkValidate(JSON.parse(x)); await restoreBackup(r); }, [t, substituir]); };
  const roda = async d => { await d.sync(); await d.reload(); await d.sync(); await d.reload(); await d.sync(); };
  const sair = d => d.ev(async () => { await licSignOut(); });
  const entra = async (d, sub) => { SUB = sub; await d.login(); await d.sync(); };
  const nomes = d => d.ev(() => ({ nome: (S.profile || {}).name || '', wt: ((S.profile || {}).wtHist || []).map(e => e.d + ':' + e.kg).sort(), foods: S.bl.foods.map(f => f.id).filter(i => /^f[AB]/.test(i)).sort() }));
  const novo = async (nome, sub) => { SUB = sub; const d = await device(nome); await d.open(); await d.login(); await d.sync(); return d; };
  const DE_A = /Alice|fA\d|2026-10-0[12]|"dark"|antigoA/;
  const porque = sub => { const t = todasAsLinhas(sub), m = t.match(DE_A); return m ? t.slice(Math.max(0, m.index - 150), m.index + 60) : ''; };

  /* ================= preparo: conta A com perfil, peso, preferências e alimentos; cópia; depois a nuvem segue em frente ================= */
  const D1 = await novo('D1', 'sub-A');
  await perfil(D1, { name: 'Alice', height: 165, weight: 70, wtHist: [{ d: '2026-10-01', kg: 71 }, { d: '2026-10-02', kg: 70 }] });
  await D1.ev(async () => { await Store.put('meta', { id: 'theme', value: 'dark' }); localStorage.setItem('tb-gx', '{"antigoA":1}'); await Store.put('records', { id: 'rA', ts: Date.now() - 3600e3, date: '2026-12-01', time: '08:00', glucose: 111 }); });
  await food(D1, 'fA1', 'Bolo de A'); await D1.reload(); await roda(D1);
  ok(linha('sub-A', 'p:name') === 'Alice' && alimentos('sub-A').join() === 'fA1', 'preparo: conta A na nuvem ' + linha('sub-A','p:name') + ' / ' + alimentos('sub-A'));
  const nova = await D1.ev(() => backupTextReady());
  const antiga = await D1.ev(() => { const j = JSON.parse(backupText()); delete j.dono; delete j.integrity; return JSON.stringify(j); });
  const J = JSON.parse(nova);
  ok(/^[0-9a-f]{64}$/.test(J.dono.c) && J.dono.g === 0 && !/sub-A/.test(nova), 'cópia nova leva a origem como impressão, sem o identificador da conta');
  ok(await D1.ev(async t => !!(await bkValidate(JSON.parse(t))).dono, nova), 'cópia nova passa na conferência de integridade e mantém a origem');
  await perfil(D1, { name: 'Alice Atual' }); await D1.sync();
  const nuvemA = todasAsLinhas('sub-A');

  /* ================= A: cópia antiga, mesma conta ================= */
  const Ad = await novo('A', 'sub-A');
  await restaura(Ad, antiga); await roda(Ad);
  ok(todasAsLinhas('sub-A') === nuvemA && (await nomes(Ad)).nome === 'Alice', 'A: cópia antiga na mesma conta volta ao aparelho e não sobrescreve a nuvem sozinha ' + (await nomes(Ad)).nome + ' ' + nuvemA.length + ' ' + todasAsLinhas('sub-A').length + ' ' + alimentos('sub-A') + ' ' + JSON.stringify(linha('sub-A','p:name')));

  /* ================= B e D: outra conta, restaurando antes ou depois do login ================= */
  let n2 = 0;
  for (const [rot, copia] of [['B (cópia antiga)', antiga], ['D (cópia nova de A)', nova]]) for (const ordem of ['antes', 'depois']) {
    const sub = 'sub-B' + (++n2), d = await device(rot + ' ' + ordem); SUB = sub; await d.open();
    if (ordem === 'antes') { await restaura(d, copia); await d.reload(); await d.login(); } else { await d.login(); await d.sync(); await restaura(d, copia); }
    await roda(d);
    const l = await nomes(d);
    ok(l.nome === 'Alice' && l.foods.join() === 'fA1' && await d.ev(async () => (await Store.all('records')).some(r => r.id === 'rA' && r.glucose === 111)), `${rot}, ${ordem} do login: conteúdo e registros ficam no aparelho`);
    ok(!DE_A.test(todasAsLinhas(sub)) && todasAsLinhas('sub-A') === nuvemA, `${rot}, ${ordem} do login: nada de A vai para a outra conta ${porque(sub)}`);
    await sair(d); await entra(d, sub); await roda(d);
    ok(!DE_A.test(todasAsLinhas(sub)), `${rot}, ${ordem} do login: sair e entrar de novo também não envia`);
  }

  /* ================= D: outra conta com dados próprios ================= */
  const Bd = await novo('Bdados', 'sub-B');
  await perfil(Bd, { name: 'Bruno', weight: 90, wtHist: [{ d: '2026-09-09', kg: 90 }] }); await food(Bd, 'fB1', 'Sopa de B'); await roda(Bd);
  await restaura(Bd, nova); await roda(Bd);
  ok(linha('sub-B', 'p:name') === 'Bruno' && JSON.stringify(linha('sub-B', 'p:wtHist')) === '[{"d":"2026-09-09","kg":90}]' && alimentos('sub-B').join() === 'fB1', 'D: restaurar a cópia de A não troca o nome, o histórico de peso nem os alimentos de B na nuvem ' + porque('sub-B') + ' ' + alimentos('sub-B') + ' ' + JSON.stringify([linha('sub-B','p:name'),linha('sub-B','p:wtHist')]));
  await Bd.ev(async () => { await rsUndo(); }).catch(() => { }); await Bd.p.waitForTimeout(2500); await Bd.open(); await roda(Bd);
  ok((await nomes(Bd)).nome === 'Bruno' && linha('sub-B', 'p:name') === 'Bruno' && !DE_A.test(todasAsLinhas('sub-B')), 'F: restaurar e desfazer na conta B volta aos dados de B, sem nada de A');

  /* ================= E: mesclar ================= */
  const Ed = await novo('E', 'sub-E'); await food(Ed, 'fB9', 'Meu'); await roda(Ed);
  await restaura(Ed, nova, false); await roda(Ed);
  ok((await nomes(Ed)).foods.includes('fA1') && alimentos('sub-E').join() === 'fB9' && !DE_A.test(todasAsLinhas('sub-E')), 'E: mesclar traz os alimentos ao aparelho sem enviar os de A ' + alimentos('sub-E') + ' ' + porque('sub-E'));

  /* ================= F: desfazer traz de volta o estado de A com B conectado ================= */
  const Fd = await novo('F', 'sub-F0'); await perfil(Fd, { name: 'Alice F', wtHist: [{ d: '2026-10-01', kg: 71 }] }); await food(Fd, 'fA7', 'Doce de A'); await roda(Fd);
  await restaura(Fd, JSON.stringify({ ...JSON.parse(antiga) })); await Fd.reload();
  await sair(Fd); await entra(Fd, 'sub-F1'); await roda(Fd);
  ok(!/Alice|fA\d|2026-10-01/.test(todasAsLinhas('sub-F1')), 'F: trocar de conta depois de restaurar não envia nada da anterior ' + todasAsLinhas('sub-F1').slice(0, 600) + JSON.stringify(await nomes(Fd)));
  await Fd.ev(async () => { await rsUndo(); }).catch(() => { }); await Fd.p.waitForTimeout(2500); await Fd.open(); await roda(Fd);
  ok(!/Alice|fA\d|2026-10-01/.test(todasAsLinhas('sub-F1')), 'F: desfazer com outra conta conectada não envia o estado anterior a ela ' + todasAsLinhas('sub-F1').slice(0, 900));

  /* ================= C: cópia nova, mesma conta: funcionamento normal ================= */
  const C1 = await novo('C1', 'sub-C'); await perfil(C1, { name: 'Carla' }); await roda(C1);
  await C1.ev(() => { window.__off = true; }); await perfil(C1, { name: 'Carla Sem Internet' }); await food(C1, 'fB7', 'Feito offline');
  const copiaC = await C1.ev(() => backupTextReady());
  const C2 = await novo('C2', 'sub-C'); await restaura(C2, copiaC); await roda(C2);
  ok(linha('sub-C', 'p:name') === 'Carla Sem Internet' && alimentos('sub-C').includes('fB7'), 'C: cópia identificada da própria conta sincroniza normalmente ' + todasAsLinhas('sub-C').slice(0, 300));

  /* ================= G: duas contas no mesmo aparelho, com filas pendentes ================= */
  const G = await novo('G', 'sub-G1');
  await perfil(G, { name: 'Gina' }); await food(G, 'fA2', 'Da Gina'); await roda(G);
  await G.ev(async () => { window.__off = true; await Store.put('meta', { id: 'theme', value: 'dark' }); });
  await perfil(G, { name: 'Gina Pendente' }); await food(G, 'fA3', 'Pendente da Gina'); await G.sync();
  ok(await G.ev(() => !!Object.keys(CP.pend).length && FL.queue.length > 0), 'G: conta 1 com filas pendentes');
  const clG = await clinico(G);
  await sair(G); await G.ev(() => { window.__off = false; });
  await entra(G, 'sub-G2'); await roda(G);
  ok(!/Gina|fA\d|"dark"/.test(todasAsLinhas('sub-G2')), 'G: nada da conta 1 (nem a fila) vai para a conta 2 ' + todasAsLinhas('sub-G2').slice(0, 300));
  await perfil(G, { name: 'Hugo' }); await food(G, 'fB2', 'Do Hugo'); await roda(G);
  ok(linha('sub-G2', 'p:name') === 'Hugo' && alimentos('sub-G2').join() === 'fB2', 'G: a conta 2 sincroniza o que é dela ' + alimentos('sub-G2') + ' ' + linha('sub-G2','p:name'));
  await sair(G); await entra(G, 'sub-G1'); await roda(G);
  ok(linha('sub-G1', 'p:name') === 'Gina Pendente' && linha('sub-G1', 'm:theme') === 'dark' && alimentos('sub-G1').join() === 'fA2,fA3', 'G: ao voltar, a conta 1 envia as suas pendências e nada da conta 2 ' + todasAsLinhas('sub-G1').slice(0, 300));
  ok((await nomes(G)).foods.includes('fB2') && await clinico(G) === clG, 'G/I: nada é apagado do aparelho e os registros clínicos seguem idênticos');
  await perfil(G, { name: 'Gina Final' }); await food(G, 'fA4', 'Novo'); await roda(G);
  ok(linha('sub-G1', 'p:name') === 'Gina Final' && alimentos('sub-G1').includes('fA4') && !alimentos('sub-G2').includes('fA4'), 'G: depois de voltar, a sincronização segue normal');

  /* ================= transferência consciente ================= */
  const T = await novo('T', 'sub-T'); await restaura(T, nova); await roda(T);
  ok(!DE_A.test(todasAsLinhas('sub-T')), 'transferência: antes de confirmar, nada vai');
  await T.ev(() => go('privacidade')); await T.p.click('[data-act="ct-own"]');
  ok(await T.p.isDisabled('#own-go'), 'transferência: botão travado sem a palavra de confirmação');
  await T.p.fill('#own-t', 'ENVIAR'); await T.p.click('#own-go'); await T.p.waitForTimeout(600); await roda(T);
  ok(linha('sub-T', 'p:name') === 'Alice' && alimentos('sub-T').includes('fA1') && todasAsLinhas('sub-A') === nuvemA, 'transferência: confirmada, os dados vão para a conta em uso e a origem não muda ' + linha('sub-T','p:name') + ' / ' + alimentos('sub-T') + ' / ' + (todasAsLinhas('sub-A') === nuvemA));

  /* ================= H: conta excluída ================= */
  SUB = 'sub-A'; const antesDeExcluir = await novo('H-outro', 'sub-H-outro'); await restaura(antesDeExcluir, nova); await roda(antesDeExcluir);
  const H = await novo('H', 'sub-A'); await H.ev(() => go('privacidade')); await H.p.click('[data-act="ct-del-ask"]'); await H.p.fill('#del-t', 'EXCLUIR'); await H.p.click('#del-go');
  await H.p.waitForFunction(() => [...document.querySelectorAll('h2')].some(h => h.textContent === 'Conta excluída'), null, { timeout: 9000 }); await H.p.click('[data-act="ct-ok"]'); await H.reload();
  const clH = await clinico(H);
  await entra(H, 'sub-A'); await restaura(H, nova); await roda(H);
  ok(!DE_A.test(todasAsLinhas('sub-A')), 'H: cópia anterior à exclusão não ressuscita a conta ' + todasAsLinhas('sub-A').slice(0, 300));
  const th = await H.ev(async () => await TB_CONTA.transferir());
  await roda(H); ok(!(th.enviados > 0) && !DE_A.test(todasAsLinhas('sub-A')), 'H: nem a transferência confirmada envia a cópia anterior à exclusão ' + JSON.stringify(th));
  SUB = 'sub-H-outro'; const to = await antesDeExcluir.ev(async () => await TB_CONTA.transferir()); await roda(antesDeExcluir);
  ok(!(to.enviados > 0) && to.ok && !DE_A.test(todasAsLinhas('sub-H-outro')), 'H: o servidor informa a exclusão da origem e a transferência para outra conta é recusada ' + JSON.stringify(to));
  ok(await H.ev(async () => (await Store.all('records')).some(r => r.id === 'rA' && r.glucose === 111)), 'H/I: registro clínico da cópia continua no aparelho');

  /* ================= rota de linhagem ================= */
  SUB = 'sub-T'; const semCred = await app(new Request('https://w.test/v1/user/lineage', { method: 'POST', headers: { 'cf-connecting-ip': '2.2.2.2' }, body: JSON.stringify({ origens: [] }) }), env);
  ok(semCred.status === 401, 'servidor: consulta de origem exige a credencial do aparelho');

  ok(!errs.length, 'sem erros de página ' + errs.join(' | '));
  await b.close(); console.log(fail ? `publico-exclusao-etapa2: ${fail} FALHA(S) em ${n}` : `publico-exclusao-etapa2 ok (${n} verificações)`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
