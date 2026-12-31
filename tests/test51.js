// test51: Início personalizável (modo de edição no próprio painel): lógica pura + arrastar (mouse e toque), ocultar, cards disponíveis, restaurar, persistência e cards estruturais fixos.
const C = require('../src/inicio-core.js'), fs = require('fs'), path = require('path'), os = require('os'), ROOT = path.join(__dirname, '..');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FALHOU:', m); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), ALL = C.IN_CARDS.map(c => c.k);
/* ---- lógica pura ---- */
const N = ALL.length;
ok(N === 25 && new Set(ALL).size === N && C.IN_IND.every(i => ALL.includes('ind-' + i.k)) && C.IN_CARDS.every(c => c.t && c.d), 'catálogo: ids únicos, com nome e descrição');
ok(!ALL.includes('resumo') && !ALL.includes('metricas') && same(C.IN_FIXED.map(x => x.k + ':' + x.pos), ['resumo:top', 'metricas:bottom']), 'estruturais fora do catálogo');
const dirty = C.inCleanPrefs({ v: 2, order: ['resumo', 'metricas', 'dist', 'dist', 'x'], hidden: ['resumo', 'metricas', 'hba', 'hba'] });
ok(!dirty.order.includes('resumo') && !dirty.order.includes('metricas') && dirty.order.length === N && new Set(dirty.order).size === N && same(dirty.hidden.filter(k => !k.startsWith('ind-')), ['hba']), 'estruturais nunca entram; sem duplicações');
let p = C.inCleanPrefs({ v: 2, order: ALL, hidden: [] }); p = C.inHide(p, 'hipo'); p = C.inHide(p, 'hiper'); p = C.inHide(p, 'resumo');
ok(same(p.hidden, ['hipo', 'hiper']) && C.inVisible(p).length === N - 2, 'ocultar vários; estrutural é ignorado');
const mv = C.inMoveVisible(p, 'dist', -1); ok(mv.order.indexOf('dist') < mv.order.indexOf('cmp') && same(mv.hidden, p.hidden), 'mover pula os ocultos');
const sh = C.inShow(p, 'hipo'); ok(sh.order[N - 1] === 'hipo' && !sh.hidden.includes('hipo'), 'readicionar vai para o fim');
ok(C.inIsDefault(C.IN_DEF()) && !C.inIsDefault(p), 'padrão reconhecido');
/* ---- navegador ---- */
(async () => {
  let chromium, devices; try { ({ chromium, devices } = require('playwright')); } catch (e) { console.log('parte do navegador ignorada: playwright ausente'); return end(); }
  const { execSync } = require('child_process'), sleep = ms => new Promise(r => setTimeout(r, ms));
  execSync('node scripts/build-web.js --test', { cwd: ROOT, stdio: 'ignore' });
  const HTML = 'file://' + ROOT + '/www/index.html';
  const SEED = `(async () => { await Store.put('meta', { id: 'seeded', at: 1 }); await removeExamples(); const today = new Date(); today.setHours(0, 0, 0, 0); const recs = [];
    for (let i = 89; i >= 1; i--) { const d = new Date(today); d.setDate(d.getDate() - i); const date = isoDate(d); const g = i <= 7 ? 100 : i <= 30 ? 160 : 220; [['07:00', g], ['12:30', g + 10]].forEach(([t, v], j) => recs.push({ id: 'o' + i + '_' + j, date, time: t, ts: mkTs(date, t), glucose: v, context: 'antes', source: 'manual' })); }
    const date = isoDate(today), mk = (idn, t, g, o = {}) => ({ id: idn, date, time: t, ts: mkTs(date, t), glucose: g, source: 'manual', ...o });
    recs.push(mk('t1', '07:00', 95, { context: 'jejum' }), mk('t2', '09:30', 160, { context: 'depois', meal: 'cafe' }), mk('t3', '12:30', 210, { context: 'antes', meal: 'almoco' }), mk('t4', '15:00', 62, { context: 'antes' }), mk('t5', '16:45', 134, { context: 'antes', meal: 'lanche' }));
    await Store.putMany('records', recs); await loadAll(); localStorage.setItem('tb-inicio', JSON.stringify({ v: 2, order: IN_CARDS.map(c => c.k), hidden: [] })); S.route = 'painel'; S.period = 7; render(); })()`;
  const run = async (name, fn, opt = {}) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'in51-')), ctx = await chromium.launchPersistentContext(dir, Object.assign({}, devices['Pixel 7'], opt)), pg = ctx.pages()[0] || await ctx.newPage(), errs = [];
    pg.on('pageerror', e => errs.push(e.message)); await pg.goto(HTML); await sleep(1000); try { await pg.getByText('Continuar sem conta').click({ timeout: 1500 }); } catch (e) { }
    await pg.evaluate(() => { for (const i of ['tb-gate', 'tb-splash']) { const e = document.getElementById(i); if (e) e.remove(); } });
    await pg.evaluate(() => { mdSave(mdSelect(mdStored(), 'experience', true).stored); }); await pg.evaluate(SEED); await sleep(500); await fn(pg, ctx); ok(!errs.length, name + ': sem erros de JavaScript' + (errs.length ? ' (' + errs[0] + ')' : '')); await ctx.close();
  };
  await run('edição', async (pg, ctx) => {
    const q = s => pg.evaluate(s => document.querySelectorAll(s).length, s);
    const keys = () => pg.evaluate(() => inVisible(inPrefs()).join(','));
    const stored = () => pg.evaluate(() => localStorage.getItem('tb-inicio'));
    const grip = async k => { await pg.evaluate(k => document.querySelector(`.in-grip[data-grip="${k}"]`).scrollIntoView({ block: 'center' }), k); await sleep(250); return pg.evaluate(k => { const r = document.querySelector(`.in-grip[data-grip="${k}"]`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, k); };
    const estrutura = () => pg.evaluate(() => { const h = document.querySelector('.in-hero'), g = document.querySelector('.pn-grid'), m = document.querySelector('.mt-blk'); return !!(h && g && m && (h.compareDocumentPosition(g) & 4) && (g.compareDocumentPosition(m) & 4) && !g.contains(h) && !g.contains(m)); });
    await pg.click('[data-act="in-cust"]'); await sleep(300);
    ok(await q('.in-grip') === N && await q('.in-hide') === N - 1, 'edição: alça em todos; ocultar em todos menos o período');
    ok(await q('.in-hero .in-grip, .in-hero .in-hide, .mt-blk .in-grip, .mt-blk .in-hide') === 0 && await estrutura(), 'Resumo e Central fixos, sem alça nem ocultar');
    const k0 = (await keys()).split(',');
    let g = await grip('hba'); await pg.mouse.move(g.x, g.y); await pg.mouse.down(); for (let i = 1; i <= 24; i++) { await pg.mouse.move(g.x, g.y + i * 12); await sleep(16); } await pg.mouse.up(); await sleep(300);
    const k1 = (await keys()).split(','); ok(k1.indexOf('hba') > k0.indexOf('hba') && k1.length === N && new Set(k1).size === N, 'mouse: arrastar para baixo');
    const cdp = await ctx.newCDPSession(pg), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    g = await grip('dist'); await touch('touchStart', g.x, g.y); await sleep(40); for (let i = 1; i <= 24; i++) { await touch('touchMove', g.x, g.y - i * 14); await sleep(16); } await touch('touchEnd'); await sleep(300);
    const k2 = (await keys()).split(','); ok(k2.indexOf('dist') < k1.indexOf('dist') && k2.length === N, 'toque: arrastar reordena');
    /* tentar arrastar um card para acima do Resumo do dia */
    await pg.evaluate(() => scrollTo(0, 0)); g = await grip('hba'); await pg.mouse.move(g.x, g.y); await pg.mouse.down(); for (let i = 1; i <= 30; i++) { await pg.mouse.move(g.x, g.y + (5 - g.y) * i / 30); await sleep(16); } await sleep(600); await pg.mouse.up(); await sleep(300);
    ok(await estrutura() && (await keys()).split(',').length === N, 'nenhum card passa acima do Resumo do dia');
    await pg.evaluate(() => scrollTo(0, 0));
    for (const k of ['hipo', 'hiper']) { await pg.click(`.in-hide[data-k="${k}"]`); await sleep(250); }
    ok(await q('.pn-ed') === N - 2, 'ocultar sai da tela na hora');
    await pg.click('[data-act="in-avt"]'); await sleep(350); await pg.click('[data-act="in-add"][data-k="hiper"]'); await sleep(300);
    const k3 = (await keys()).split(','); ok(k3[k3.length - 1] === 'hiper' && k3.length === N - 1, 'adicionar volta ao fim');
    await pg.click('[data-act="in-done"]'); await sleep(300); ok(await q('.in-grip') === 0, 'Concluir encerra a edição');
    const saved = await keys(), raw = await stored(); await pg.reload(); await sleep(1000); try { await pg.getByText('Continuar sem conta').click({ timeout: 1000 }); } catch (e) { } await pg.evaluate(() => { for (const i of ['tb-gate', 'tb-splash']) { const e = document.getElementById(i); if (e) e.remove(); } });
    ok(await keys() === saved && await stored() === raw, 'persistência após recarregar');
    await pg.click('[data-act="in-cust"]'); await sleep(250); await pg.click('[data-act="in-reset"]'); await sleep(200); await pg.click('[data-act="close"]'); await sleep(150);
    ok(await stored() === raw, 'restaurar padrão: cancelar não altera');
    await pg.click('[data-act="in-reset"]'); await pg.click('[data-act="in-reset-ok"]'); await sleep(300); await pg.click('[data-act="in-done"]'); await sleep(250);
    ok(await keys() === C.IN_VIS_DEF.join() && await stored() == null && await estrutura(), 'restaurar padrão');
    await pg.click('.mt-blk'); await sleep(300); ok(await pg.evaluate(() => S.route) === 'metricas', 'Central de Métricas navega');
  });
  for (const [w, hh] of [[320, 640], [768, 1024]]) await run('viewport ' + w, async pg => {
    await pg.click('[data-act="in-cust"]'); await sleep(300);
    ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'tela ' + w + 'px: sem rolagem horizontal');
  }, { viewport: { width: w, height: hh }, isMobile: w < 600, hasTouch: true });
  end();
})();
function end() { console.log(fail ? `test51 FALHOU (${fail} de ${n})` : `test51 ok (${n} verificações)`); process.exit(fail ? 1 : 0); }
