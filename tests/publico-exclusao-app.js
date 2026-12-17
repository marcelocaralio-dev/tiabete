// Exclusão de conta no navegador: página pública /excluir-conta (Google simulado) e fluxo dentro do app (build público). Sem rede real. Rode depois de GLUXO_PUBLICO=1 build:web.
const fs = require('fs'), path = require('path');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('playwright-core')); }
const ROOT = path.join(__dirname, '..');
let f = 0; const ok = (c, m) => { console.log((c ? 'OK    ' : 'FALHA ') + m); if (!c) f++; };
(async () => {
  const b = await chromium.launch();
  /* ---------- página pública, em tela de celular ---------- */
  const { deletionPage } = await import('../worker/src/paginas.js');
  const html = await deletionPage({ GOOGLE_WEB_CLIENT_ID: 'web.apps.googleusercontent.com', PRIVACY_CONTACT: 'gluxoapp@gmail.com' }).text();
  const w = await b.newPage({ viewport: { width: 360, height: 740 } }); const sent = []; let reply = { s: 500, j: { error: 'server_error' } };
  await w.route('**/*', route => { const r = route.request(), u = r.url();
    if (u === 'https://w.test/excluir-conta') return route.fulfill({ contentType: 'text/html', body: html });
    if (u === 'https://accounts.google.com/gsi/client') return route.fulfill({ contentType: 'text/javascript', body: "window.google={accounts:{id:{initialize:function(o){window.__cb=o.callback},disableAutoSelect:function(){},renderButton:function(el){var x=document.createElement('button');x.id='g';x.textContent='Entrar';x.onclick=function(){window.__cb({credential:window.__cred})};el.appendChild(x)}}}};" });
    if (u === 'https://w.test/v1/account/delete') { sent.push(JSON.parse(r.postData())); return route.fulfill({ status: reply.s, contentType: 'application/json', body: JSON.stringify(reply.j) }); }
    return route.abort(); });
  const jwt = 'h.' + Buffer.from(JSON.stringify({ email: 'pessoa@x.com' })).toString('base64url') + '.s';
  await w.goto('https://w.test/excluir-conta');
  const msg = re => w.waitForFunction(r => new RegExp(r).test(document.getElementById('msg').textContent), re);
  await w.evaluate(() => { window.__cred = ''; }); await w.click('#g'); await msg('Não foi possível identificar');
  ok(await w.isHidden('#confirm') && sent.length === 0, 'página: falha no login do Google não libera a exclusão');
  await w.evaluate(c => { window.__cred = c; }, jwt); await w.click('#g');
  ok(await w.textContent('#who') === 'pessoa@x.com' && await w.isDisabled('#go'), 'página: mostra a conta que será excluída e exige EXCLUIR');
  await w.click('#other'); ok(await w.isHidden('#confirm') && await w.isVisible('#gbtn'), 'página: dá para trocar de conta');
  await w.click('#g'); await w.fill('#conf', 'excluir'); await w.click('#go'); await msg('NÃO foi confirmada');
  ok(sent.length === 1 && sent[0].id_token === jwt && sent[0].confirm === 'EXCLUIR' && !('email' in sent[0]), 'página: envia só o token e a confirmação; erro não vira sucesso');
  reply = { s: 401, j: { error: 'invalid_id_token' } }; await w.click('#go'); await msg('não aceitou');
  ok(await w.isHidden('#confirm'), 'página: token recusado pede novo login');
  await w.click('#g'); await w.fill('#conf', 'EXCLUIR'); reply = { s: 200, j: { ok: true, deleted: false } }; await w.click('#go'); await msg('Não há conta');
  reply = { s: 200, j: { ok: true, deleted: true } }; await w.click('#go'); await msg('Conta excluída');
  ok(await w.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth) && await w.locator('a[href^="mailto:gluxoapp@gmail.com"]').count() >= 1, 'página: confirma só com resposta do servidor, cabe em 360 px e tem o contato');
  /* ---------- app ---------- */
  const p = await b.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route(/^https?:/, r => r.abort());
  await p.goto('file://' + path.join(ROOT, 'www', 'index.html')); await p.waitForTimeout(2000);
  await p.evaluate(async () => {
    ['tb-gate', 'tb-splash', 'lk'].forEach(i => { const e = document.getElementById(i); if (e) e.remove(); });
    window.__calls = []; window.__mode = 'fail';
    window.TB_HTTP = async (url, o) => { window.__calls.push({ url, body: o.body }); if (/revoke/.test(url)) return { status: 200, data: {} };
      if (window.__mode === 'net') throw new Error('net'); if (window.__mode === 'fail') return { status: 500, data: {} }; if (window.__mode === 'gone') return { status: 410, data: { error: 'account_deleted' } };
      return { status: 200, data: { ok: true, deleted: true } }; };
    window.__login = async () => { await TB_SECURE.set('g-refresh', 'rt'); await TB_SECURE.set('lic-secret', 's'); await TB_SECURE.setCfg('g-profile', { email: 'a@x.com', name: 'A' }); Object.assign(TB_DRV_STATE, { conn: true, profile: { email: 'a@x.com', name: 'A' } }); };
    TB_DRV.idToken = async () => 'tok-app';
    await window.__login(); await Store.put('meta', { id: 'teste-local', value: 1 });
    go('privacidade');
  });
  await p.waitForTimeout(300);
  ok(await p.locator('[data-act="ct-del-ask"]').count() >= 1 && await p.locator('[data-act="ct-priv"]').count() === 1, 'app: Privacidade mostra a política e Excluir conta');
  ok(await p.evaluate(() => /Excluir conta/.test(TB_DRV.accountCard())), 'app: cartão da conta no Perfil tem Excluir conta');
  ok(await p.locator('a[href^="mailto:gluxoapp@gmail.com"]').count() === 1, 'app: tela de Privacidade mostra o contato oficial');
  await p.click('[data-act="ct-del-ask"]'); ok(await p.isDisabled('#del-go') && /vitalícia/.test(await p.locator('h2', { hasText: 'Excluir a conta?' }).locator('..').textContent()), 'app: pede confirmação e informa as consequências');
  await p.fill('#del-t', 'EXCLUIR');
  for (const mode of ['fail', 'net']) {
    await p.evaluate(m => { window.__mode = m; document.getElementById('del-msg').textContent = ''; }, mode); await p.click('#del-go'); await p.waitForFunction(() => /NÃO foi confirmada/.test(document.getElementById('del-msg').textContent));
    ok(await p.evaluate(() => TB_SECURE.has('g-refresh')), 'app: ' + mode + ' não é apresentado como exclusão e nada muda');
  }
  await p.evaluate(() => { window.__mode = 'ok'; }); await p.click('#del-go'); await p.waitForFunction(() => [...document.querySelectorAll('h2')].some(h => h.textContent === 'Conta excluída'), null, { timeout: 7000 });
  const r = await p.evaluate(async () => ({ rt: await TB_SECURE.has('g-refresh'), sec: await TB_SECURE.has('lic-secret'), skip: await TB_SECURE.getCfg('login-skip'), local: (await Store.all('meta')).some(x => x.id === 'teste-local'), del: window.__calls.find(c => /account\/delete/.test(c.url)).body }));
  ok(!r.rt && !r.sec && r.skip === true && r.local, 'app: confirmada a exclusão, sai da conta e mantém os dados locais');
  ok(r.del.id_token === 'tok-app' && !('sub' in r.del), 'app: identidade vai só pelo token do Google');
  const g = await p.evaluate(async () => { await window.__login(); window.__mode = 'gone'; await licRefresh(true); return { rt: await TB_SECURE.has('g-refresh'), msg: LK.msg }; });
  ok(!g.rt && /foi excluída/.test(g.msg), 'app: outro aparelho, ao receber 410, desfaz o vínculo');
  /* login novo depois de sair: não há segredo do aparelho, então vai por /v1/session */
  const sessao = login => p.evaluate(async login => { await window.__login(); await TB_SECURE.del('lic-secret'); window.__calls = []; window.__mode = 'fail';
    if (login) { window.dispatchEvent(new CustomEvent('tb-auth', { detail: { type: 'connected' } })); await new Promise(s => setTimeout(s, 700)); } else { await TB_SECURE.setCfg('g-fresh', false); await licRefresh(true); }
    return window.__calls.filter(c => /v1\/session/.test(c.url)).map(c => c.body.recreate === true); }, login);
  const n = await sessao(true), old = await sessao(false);
  ok(n.length > 0 && n.every(x => x), 'app: login feito pela pessoa envia recreate ao servidor');
  ok(old.length > 0 && old.every(x => !x), 'app: sessão restaurada sozinha não envia recreate');
  ok(!errs.length, 'app: sem erros de página ' + errs.join('|'));
  await b.close(); console.log(f ? f + ' FALHA(S)' : 'publico-exclusao-app ok'); process.exit(f ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
