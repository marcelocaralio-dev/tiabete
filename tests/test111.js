// test111: auditoria do card Resumo glicêmico (cenários em navegador).
const path = require('path'), os = require('os'), fs = require('fs'), ROOT = path.join(__dirname, '..');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FALHOU:', m); } };
const end = () => { console.log(fail ? `test111: ${fail} falha(s) em ${n}` : `test111 ok (${n} verificações)`); process.exit(fail ? 1 : 0); };
(async () => {
  let chromium, devices; try { ({ chromium, devices } = require('playwright')); } catch (e) { console.log('test111 ignorado: playwright ausente'); return; }
  require('child_process').execSync('node scripts/build-web.js --test', { cwd: ROOT, stdio: 'ignore' });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'in111-')), devices['Pixel 7']), pg = ctx.pages()[0] || await ctx.newPage(), errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  const open = async () => { await sleep(1000); try { await pg.getByText('Continuar sem conta').click({ timeout: 1500 }); } catch (e) { } await pg.evaluate(() => { for (const i of ['tb-gate', 'tb-splash']) { const e = document.getElementById(i); if (e) e.remove(); } }); };
  await pg.goto('file://' + ROOT + '/www/index.html'); await open();
  /* grava os registros de hoje ([hora, valor, contexto]) e um de ontem, e devolve o que o card mostra */
  const card = list => pg.evaluate(async list => {
    await removeExamples(); await Store.delMany('records', S.records.map(r => r.id));
    const d = isoDate(new Date()), y = isoDate(new Date(Date.now() - 864e5));
    const mk = (id, date, time, glucose, context) => ({ id, date, time, ts: mkTs(date, time), glucose, context, source: 'manual' });
    await Store.putMany('records', [mk('y', y, '23:59', 300, 'antes'), ...list.map((x, i) => mk('t' + i, d, x[0], x[1], x[2] || 'antes'))]);
    await loadAll(); S.route = 'painel'; S.rsOpen = false; render();
  }, list).then(read);
  const read = () => pg.evaluate(() => {
    const h = document.querySelector('.in-hero'), t = s => ((h.querySelector(s) || {}).textContent || '').replace(/\s+/g, ' ').trim();
    const on = h.querySelector('.in-rb-z.on'), m = h.querySelector('.in-rs-m');
    return { cls: h.className, badge: t('.in-last .badge'), when: t('.in-when'), mean: t('.in-rs-m .in-rs-c:first-child b'), n: t('.in-rs-m .in-rs-c + .in-rs-c b'), mtone: m.className, zone: on ? on.style.getPropertyValue('--zc') : '', ticks: [...h.querySelectorAll('.in-rb-t span')].map(e => e.textContent).join(), inTile: ((h.querySelector('.in-rs-st .in-rs-c:nth-child(3)') || {}).className || ''), over: h.scrollWidth > h.clientWidth + 1 };
  });
  let c = await card([]); ok(c.n === '0' && c.mean === '—' && /b-none/.test(c.cls), 'sem registros hoje: nada inventado; ontem 23:59 não entra');
  c = await card([['00:01', 150, 'jejum']]); ok(/Elevada/.test(c.badge) && c.zone === 'var(--red-t)' && c.ticks === '70,130,250,400' && /st-warn/.test(c.mtone), 'jejum 150: selo, barra e média concordam ' + JSON.stringify(c));
  c = await card([['00:01', 150, 'antes']]); ok(/Dentro/.test(c.badge) && c.zone === 'var(--good-fill)' && c.ticks === '70,180,250,400' && /st-ok/.test(c.mtone), 'fora do jejum: faixa 70–180 preservada');
  c = await card([['00:01', 800]]); ok(/Muito elevada/.test(c.badge) && !/HI/.test(c.badge) && /b-vhigh/.test(c.cls), 'HI aparece uma vez; o selo classifica');
  ok(/st-bad/.test(c.inTile) === false && !/\bok\b/.test(c.inTile), 'Na faixa = 0 sem destaque verde');
  ok(await pg.evaluate(() => { const h = document.querySelector('.in-hero'); return getComputedStyle(h, '::before').backgroundColor === getComputedStyle(h.querySelector('.in-rs-m .in-rs-c'), '::before').backgroundColor; }), 'muito elevada: faixa lateral na cor crítica');
  c = await card([['23:59', 100]]); const late = new Date().getHours() === 23 && new Date().getMinutes() > 53; ok(late || /horário futuro/.test(c.when), 'horário futuro não vira "agora"');
  c = await card([['00:01', 100], ['00:02', 200]]); ok(c.mean === '150,0' && c.n === '2', 'poucos registros: média e contagem');
  /* alteração e exclusão pelo fluxo real do armazenamento */
  await pg.evaluate(async () => { await Store.put('records', { ...S.records.find(r => r.id === 't1'), glucose: 300 }); await loadAll(); render(); });
  c = await read(); ok(c.mean === '200,0', 'alteração atualiza a média');
  await pg.evaluate(async () => { await Store.del('records', 't1'); await loadAll(); render(); });
  c = await read(); ok(c.mean === '100,0' && c.n === '1', 'exclusão atualiza média e contagem');
  /* mudança de dia: card com data antiga é redesenhado ao voltar ao app */
  await pg.evaluate(() => { document.querySelector('.in-hero').dataset.day = '2000-01-01'; document.dispatchEvent(new Event('visibilitychange')); });
  ok(await pg.evaluate(() => document.querySelector('.in-hero').dataset.day === inRsIso()), 'virada do dia: atualiza ao voltar do segundo plano');
  /* fechar e reabrir */
  await pg.reload(); await open(); await pg.evaluate(() => { S.route = 'painel'; render(); }); c = await read(); ok(c.mean === '100,0' && c.n === '1', 'reabrir preserva os dados');
  /* muitos registros */
  const list = Array.from({ length: 600 }, (_, i) => [String(Math.floor(i / 60)).padStart(2, '0') + ':' + String(i % 60).padStart(2, '0'), 100 + (i % 2) * 100]);
  c = await card(list); ok(c.n === '600' && c.mean === '150,0', 'muitos registros: cálculo íntegro');
  const ms = await pg.evaluate(() => { const t = performance.now(); inHero(); return performance.now() - t; }); ok(ms < 300, 'montagem do card com 600 registros: ' + ms.toFixed(0) + ' ms'); console.log('600 registros:', ms.toFixed(0), 'ms');
  /* telas */
  for (const [w, theme] of [[320, 'dark'], [360, 'light'], [412, 'dark'], [800, 'light']]) {
    await pg.setViewportSize({ width: w, height: 800 }); await pg.evaluate(t => document.documentElement.dataset.theme = t, theme);
    c = await card([['00:01', 1000, 'depois'], ['00:02', 999.5]]); ok(!c.over && await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${w}px ${theme}: sem estouro lateral`);
  }
  ok(!errs.length, 'sem erros de JavaScript ' + (errs[0] || '')); await ctx.close(); end();
})().catch(e => { console.log(e); process.exit(1); });
