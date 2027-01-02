// test64: Central de Métricas expandida. Novos indicadores, períodos (6 meses/personalizado), comparação, poucos dados, atualização.
process.removeAllListeners('warning');
const vm = require('vm'), fs = require('fs'), path = require('path');
const L = require('../src/logic.js'), ROOT = path.join(__dirname, '..');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FALHOU:', m); } };
const HELP = (() => { const c = vm.createContext({}); vm.runInContext(fs.readFileSync(ROOT + '/src/charts.js', 'utf8').split('\n').filter(l => /^const (esc|fm|f0|fn|fsign) = /.test(l)).join('\n') + '\nthis.h = { esc, fm, f0, fn, fsign };', c); return Object.assign({}, c.h, { fmtDM: ms => { const d = new Date(ms); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0'); }, fmtDate: L.fmtDate }); })();
const NOW = Date.now(), DAY = 864e5;
const mkRec = (i, g, daysAgo, time, extra) => { const d = new Date(NOW - daysAgo * DAY); const [h, m] = time.split(':').map(Number); d.setHours(h, m, 0, 0); return Object.assign({ id: 'r' + i, glucose: g, ts: d.getTime(), date: L.isoDate(d), time, source: 'manual', context: 'outro' }, extra || {}); };
let recs = []; let id = 0;
for (let d = 0; d < 60; d++) [['07:00', 100 + (d % 5) * 5, 'jejum'], ['12:30', 150, 'depois'], ['19:00', 200, 'antes'], ['23:00', d % 10 === 0 ? 60 : 120, 'deitar']].forEach(([t, g, c]) => recs.push(mkRec(id++, g, d, t, { context: c, meal: c === 'depois' ? 'almoco' : c === 'antes' ? 'jantar' : undefined })));
const S = { records: recs };
const ctx = vm.createContext({ ...L, ...HELP, module: { exports: {} }, localStorage: undefined, console, S, VIEWS: {}, TITLES: {}, document: { addEventListener() {} }, licAllowed: () => true });
vm.runInContext(fs.readFileSync(ROOT + '/src/analise-core.js', 'utf8'), ctx); const AN = ctx.module.exports;
ctx.module.exports = {}; Object.assign(ctx, AN);
vm.runInContext(fs.readFileSync(ROOT + '/src/ambient.js', 'utf8'), ctx);
vm.runInContext(fs.readFileSync(ROOT + '/src/metricas.js', 'utf8').replace('const MT_KEYS', 'var MT_KEYS'), ctx);
const M = ctx.module.exports, G = M.mtGoals({});
const B = (p, o) => M.mtBuild(S.records, p, NOW, {}, o);

/* períodos */
ok(M.MT_PERIODS.includes(180) && M.mtBuild(recs, 180, NOW, {}).days === 180, '6 meses = 180 dias');
ok(M.mtSeries(recs, 180, NOW, G, 'media').length === 6, 'série de 6 meses: 6 barras');
const cu = { custom: { from: L.isoDate(new Date(NOW - 9 * DAY)), to: L.isoDate(new Date(NOW - 3 * DAY)) } }, bc = B('custom', cu);
ok(bc.days === 7 && bc.m.n === 28 && bc.prevDays === 7 && bc.prev[1] < bc.cur[0], 'personalizado de 7 dias: 28 medições e comparação anterior de mesma duração');
ok(M.mtCleanRange({ from: '2026-02-31', to: '2026-03-02' }) === null && M.mtCleanRange({ from: '2026-03-05', to: '2026-03-01' }) === null && M.mtCleanRange({ from: '2024-01-01', to: '2026-01-01' }) === null, 'datas impossíveis, invertidas ou acima de 366 dias são rejeitadas');
const cmpOk = { custom: cu.custom, cmp: { from: L.isoDate(new Date(NOW - 40 * DAY)), to: L.isoDate(new Date(NOW - 30 * DAY)) } }, bo = B('custom', cmpOk);
ok(bo.cmpCustom && bo.prevDays === 11 && bo.pm.n === 44, 'período de comparação escolhido (11 dias) é usado');
const cmpBad = { custom: cu.custom, cmp: { from: L.isoDate(new Date(NOW - 8 * DAY)), to: L.isoDate(new Date(NOW - 5 * DAY)) } }, bb = B('custom', cmpBad);
ok(!bb.cmpCustom && bb.cmpIgnored && bb.prevDays === 7, 'comparação sobreposta é ignorada e sinalizada');
ok(M.mtCmpModel(bo).warn.some(w => /durações diferentes/.test(w)), 'durações diferentes geram aviso explícito');

/* novos cálculos */
const m30 = B(30).m, vals = B(30).recs.map(r => r.glucose).sort((a, b) => a - b);
ok(Math.abs(m30.median - (vals[(vals.length - 1) >> 1] + vals[vals.length >> 1]) / 2) < 1e-9, 'mediana correta');
ok(M.mtCalc([{ glucose: 100 }, { glucose: 200 }, { glucose: 300 }, { glucose: 400 }], G).median === 250 && M.mtCalc([], G).median === null, 'mediana par e vazia (null, não zero)');
const cov = B(30).cov; ok(cov.len === 30 && cov.withRec === 30 && cov.n === 120 && cov.maxGap === 0, 'cobertura: 30 de 30 dias');
const gap = M.mtBuild(recs.filter(r => r.date < L.isoDate(new Date(NOW - 5 * DAY)) || r.date > L.isoDate(new Date(NOW - 3 * DAY))), 7, NOW, {}).cov;
ok(gap.without === 3 && gap.maxGap === 3 && gap.withRec === 4, 'dias sem registro e maior sequência sem registro');
const T = M.mtTemporal(B(30).recs, G);
ok(T.blocks.length === 6 && T.week.length === 7 && T.blocks.reduce((s, b) => s + b.n, 0) === 120 && T.week.reduce((s, b) => s + b.n, 0) === 120, 'distribuição por horário e dia da semana cobre todas as medições');
ok(T.blocks[1].ok && Math.abs(T.blocks[1].mean - (T.blocks[1].m.mean)) < 1e-9 && T.slots.find(s => s.k === 'jejum').n === 30, 'momento "jejum" usa o agrupamento da Análise');
ok(!M.mtBucket([{ glucose: 100, ts: NOW, time: '08:00' }, { glucose: 120, ts: NOW, time: '08:30' }], G, [{ k: 2, t: 'x' }], AN.anBlockOf)[0].ok, 'grupo com menos de 3 medições não mostra média');
const H = M.mtHypoModel(B(30)); ok(H.ep === 3 && H.lowN === 3 && H.days === 3, 'episódios de hipoglicemia (motor da Análise)');
const HY = M.mtHyperModel(B(30)); ok(HY.n === 30 && HY.max === 200 && HY.days === 30, 'hiperglicemias acima da faixa do perfil');
ok(M.mtSeries(recs, 30, NOW, G, 'hipo').reduce((s, x) => s + x.v, 0) === 3 && M.mtSeries(recs, 30, NOW, G, 'reg').reduce((s, x) => s + x.v, 0) === 120, 'séries de hipoglicemias (episódios) e de registros');
const ex = recs.concat([mkRec(9999, 20, 1, '10:00', { source: 'exemplo' })]); ok(M.mtBuild(ex, 30, NOW, {}).m.n === 120, 'exemplos ficam de fora');

/* atualização após novo registro, edição e exclusão */
const before = B(30).m.mean; S.records = recs.concat([mkRec(9001, 400, 0, '09:00')]);
ok(B(30).m.n === 121 && B(30).m.max === 400 && B(30).m.mean > before, 'novo registro atualiza os indicadores');
S.records = S.records.map(r => r.id === 'r9001' || r.id === 'r9001' ? r : r).map(r => r.id === 'r9001' ? { ...r, glucose: 100 } : r); ok(B(30).m.max === 200, 'edição atualiza');
S.records = recs; ok(B(30).m.n === 120 && Math.abs(B(30).m.mean - before) < 1e-9, 'exclusão volta ao valor anterior');

/* telas */
ctx.licAllowed = () => true; vm.runInContext("S.mt.period = 30", ctx);
const home = vm.runInContext('viewMetricas()', ctx);
ok(['ctl', 'var', 'hh', 'tmp', 'evo', 'cns'].every(g => home.includes(`data-g="${g}"`)) && /mt-panel/.test(home), 'seis grupos na tela inicial');
ok(M.MT_ALL.length === 15 && M.MT_ALL.every(k => home.includes(`data-k="${k}"`)), 'os 15 indicadores têm entrada');
ok(!/melhor|pior/i.test(home.replace(/<[^>]+>/g, ' ')), 'tela inicial não classifica diferenças como melhor ou pior');
for (const p of [7, 14, 30, 90, 180, 'custom']) for (const k of M.MT_ALL) {
  vm.runInContext(`S.mt.period=${JSON.stringify(p)};S.mt.sel='${k}'`, ctx); vm.runInContext(`MT_CUSTOM=${JSON.stringify(cu.custom)}`, ctx);
  let h; try { h = vm.runInContext('VIEWS.metrica()', ctx) + JSON.stringify(vm.runInContext('S.ajMt || null', ctx)); } catch (e) { h = 'ERRO ' + e.message; }
  if (!/Como é calculado/.test(h) || !/Limitações|Metas e referências/.test(h) || /NaN|undefined|ERRO/.test(h)) { ok(false, `detalhe ${k} em ${p}: ${/ERRO.*/.exec(h) || 'conteúdo inválido'}`); }
  else n++;
}
vm.runInContext("S.mt.period=30;S.mt.sel='media'", ctx);
ok(!/melhor|pior/i.test(vm.runInContext('VIEWS.metrica()', ctx).replace(/<[^>]+>/g, ' ')), 'detalhe não usa melhor/pior');

/* poucos dados e vazio */
S.records = recs.filter(r => r.date === L.isoDate(new Date(NOW))).slice(0, 2); vm.runInContext("S.mt.period=7", ctx);
let few = vm.runInContext('viewMetricas()', ctx); ok(/Base pequena/.test(few) && !/NaN|undefined/.test(few), 'poucos dados: aviso de base pequena e sem NaN');
for (const k of M.MT_ALL) { vm.runInContext(`S.mt.sel='${k}'`, ctx); const h = vm.runInContext('VIEWS.metrica()', ctx); ok(!/NaN|undefined/.test(h), `poucos dados em ${k} sem NaN`); }
S.records = []; vm.runInContext("S.mt.sel='evo'", ctx); const e0 = vm.runInContext('viewMetricas()', ctx) + vm.runInContext('VIEWS.metrica()', ctx); ok(/Sem medições neste período/.test(e0) && !/NaN|undefined/.test(e0), 'sem dados: mensagem clara');
console.log(fail ? `test64: ${fail} falha(s) em ${n} verificações` : `test64 ok (${n} verificações)`); process.exit(fail ? 1 : 0);
