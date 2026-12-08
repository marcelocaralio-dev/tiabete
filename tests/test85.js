// Início (também: comparação com 5 medições, média com uma casa em toda a tela, plural, aviso sem registros recentes e limite de jejum no gráfico).
// Início: dados de exemplo não liberam a trava de insulina; Resumo e Evolução do dia usam a mesma base; indicadores recalculam ao editar o contexto.
const path = require('path'), assert = require('node:assert/strict'), { execSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), C = require('../src/inicio-core.js'), L = require('../src/logic.js');
const NOW = new Date(2026, 5, 15, 15, 0).getTime(), iso = L.isoDate(new Date(NOW));
const rec = (id, time, glucose, extra) => ({ id, date: iso, time, glucose, ts: L.mkTs(iso, time), ...extra });
const ex = rec('e', '09:50', 160, { source: 'exemplo' });
assert.equal(C.inToday([ex], NOW).n, 1, 'sem registros reais, o Resumo usa os exemplos');
const old = { id: 'r', date: '2026-01-01', time: '08:00', glucose: 100, ts: L.mkTs('2026-01-01', '08:00'), source: 'manual' };
assert.equal(C.inToday([ex, old], NOW).n, 0, 'com qualquer registro real, o exemplo fica de fora');

const st = n => ({ n });
assert.match(C.inDiffText(st(5), st(1), { diff: -108.3 }, 30), /5 medições/, 'não compara com uma só medição');
assert.match(C.inDiffText(st(5), st(5), { diff: 0.1 }, 30), /^Igual/);
assert.equal(C.inDiffText(st(5), st(5), { diff: -2.5 }, 30), '−2,5 mg/dL em relação aos 30 dias anteriores');
assert.doesNotMatch(C.inSituation([old], NOW, 30, null).summary, /números abaixo/, 'sem medições no período não fala em números abaixo');

(async () => {
  let chromium; try { ({ chromium } = require('playwright')); } catch (e) { console.log('parte do navegador ignorada: playwright ausente'); console.log('test85 ok (sem navegador)'); return; }
  execSync('node scripts/build-web.js --test', { cwd: ROOT, stdio: 'ignore' });
  const browser = await chromium.launch();
  try {
    const pg = await browser.newPage();
    await pg.clock.setFixedTime(new Date(NOW));
    await pg.goto('file://' + ROOT + '/www/index.html');
    await pg.waitForFunction(() => typeof S !== 'undefined' && S.irReady === true, null, { timeout: 30000 });
    const gate = () => pg.evaluate(() => trGate({ it: { gate: { on: true, min: 140 } }, kind: 'extra' }));
    const put = (list) => pg.evaluate(async list => { await Store.putMany('records', list); await loadAll(); }, list);
    await pg.evaluate(async () => { await removeExamples(); });
    await put([ex]);
    assert.equal((await gate()).open, false, 'glicemia de exemplo não libera a trava');
    await pg.evaluate(async () => { await removeExamples(); });
    await put([rec('a', '10:00', 150, { source: 'manual', context: 'antes' })]);
    assert.equal((await gate()).open, true, 'glicemia real de hoje libera a trava');
    const tir = () => pg.evaluate(() => inModel().tir);
    assert.equal(await tir(), 100);
    await put([rec('a', '10:00', 150, { source: 'manual', context: 'jejum' })]);
    assert.equal(await tir(), 0, 'mudar só o contexto recalcula os indicadores na hora');
    await put([rec('b', '11:00', 61, { source: 'manual', context: 'antes' }), { id: 'p', date: '2026-05-01', time: '08:00', glucose: 200, ts: L.mkTs('2026-05-01', '08:00'), source: 'manual' }]);
    const txt = await pg.evaluate(() => { inPrefsSave(inShow(inPrefs(), 'hoje')); S.route = 'painel'; S.period = 30; render(); const t = s => document.querySelector(s).textContent; return { hipo: t('.pn-hipo'), cmp: t('.pn-cmp'), med: t('.pn-med'), dia: t('.in-rs-m'), leg: t('.in-leg'), line: !!document.querySelector('.in-fast') }; });
    assert.match(txt.hipo, /Medições < 701medição/);
    assert.match(txt.cmp, /—%.*precisa de 5/);
    assert.match(txt.med, /105,5mg\/dL/);
    assert.match(txt.dia, /105,5mg\/dL/);
    assert.match(await pg.evaluate(() => inIndicator('media', inModel()).v), /^105,5$/);
    assert.ok(txt.line && /limite de 130 em jejum/.test(txt.leg), 'gráfico do dia mostra o limite de jejum');
  } finally { await browser.close(); }
  console.log('test85 ok');
})().catch(e => { console.error(e); process.exit(1); });
