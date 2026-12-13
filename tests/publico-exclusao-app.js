// Exclusão de conta no navegador: página pública /excluir-conta (Google simulado) e fluxo dentro do app (build público). Sem rede real. Rode depois de GLUXO_PUBLICO=1 build:web.
const fs = require('fs'), path = require('path');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('playwright-core')); }
const ROOT = path.join(__dirname, '..');
let f = 0; const ok = (c, m) => { console.log((c ? 'OK    ' : 'FALHA ') + m); if (!c) f++; };
(async () => {
  const b = await chromium.launch();
  /* ---------- página pública, em tela de celular ---------- */
  const { deletionPage } = await import('../worker/src/paginas.js');
  const html = await deletionPage({ GOOGLE_WEB_CLIENT_ID: 'web.apps.googleusercontent.com' }).text();
  const w = await b.newPage({ viewport: { width: 360, height: 740 } }); const sent = []; let reply = { s: 500, j: { error: 'server_error' } };
  await w.route('**/*', route => { const r = route.request(), u = r.url();
    if (u === 'https://w.test/excluir-conta') return route.fulfill({ contentType: 'text/html', body: html });
    if (u === 'https://accounts.google.com/gsi/client') return route.fulfill({ contentType: 'text/javascript', body: "window.google={accounts:{id:{initialize:function(o){window.__cb=o.callback},renderButton:function(el){var x=document.createElement('button');x.id='g';x.textContent='Entrar';x.onclick=function(){window.__cb({credential:'tok-web'})};el.appendChild(x)}}}};" });
    if (u === 'https://w.test/v1/account/delete') { sent.push(JSON.parse(r.postData())); return route.fulfill({ status: reply.s, contentType: 'application/json', body: JSON.stringify(reply.j) }); }
    return route.abort(); });
  await w.goto('https://w.test/excluir-conta'); await w.click('#g');
  ok(await w.isDisabled('#go'), 'página: botão só libera depois de digitar EXCLUIR');
  await w.fill('#conf', 'excluir'); await w.click('#go'); await w.waitForFunction(() => /NÃO foi confirmada/.test(document.getElementById('msg').textContent));
  ok(sent.length === 1 && sent[0].id_token === 'tok-web' && sent[0].confirm === 'EXCLUIR', 'página: envia ao servidor o token do Google e a confirmação');
  ok(true, 'página: erro do servidor não é apresentado como exclusão');
  reply = { s: 200, j: { ok: true, deleted: true } }; await w.click('#go'); await w.waitForFunction(() => /Conta excluída/.test(document.getElementById('msg').textContent));
  ok(await w.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'página: confirma só com resposta do servidor e cabe em 360 px');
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
  const n = await p.evaluate(async () => { await window.__login(); window.dispatchEvent(new CustomEvent('tb-auth', { detail: { type: 'connected' } })); window.__calls = []; window.__mode = 'fail'; await new Promise(s => setTimeout(s, 700)); return window.__calls.filter(c => /v1\/session/.test(c.url)).map(c => c.body.recreate); });
  ok(n.includes(true) || (await p.evaluate(() => TB_CONTA.recriar())), 'app: login feito pela pessoa permite criar a conta de novo');
  ok(!errs.length, 'app: sem erros de página ' + errs.join('|'));
  await b.close(); console.log(f ? f + ' FALHA(S)' : 'publico-exclusao-app ok'); process.exit(f ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
