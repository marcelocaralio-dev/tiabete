// test62: três estados visuais (normal · attention · critical): núcleo central, cards e indicador geral. Só lógica pura, sem DOM.
const L = require('../src/logic.js'), vm = require('vm'), fs = require('fs');
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FALHOU:', m); } };
/* identificadores e compatibilidade */
ok(L.vsNorm('normal') === 'normal' && L.vsNorm('attention') === 'attention' && L.vsNorm('critical') === 'critical', 'ids novos');
ok(L.vsNorm(true) === 'normal' && L.vsNorm(false) === 'critical' && L.vsNorm('ok') === 'normal' && L.vsNorm('warn') === 'attention' && L.vsNorm('bad') === 'critical', 'valores antigos convertidos');
ok(L.vsNorm(null) === null && L.vsNorm('info') === null && L.vsNorm('none') === null && L.vsNorm(undefined) === null && L.vsNorm('toString') === null, 'sem classificação');
ok(L.vsClass('normal') === 'st-ok' && L.vsClass('attention') === 'st-warn' && L.vsClass('critical') === 'st-bad' && L.vsClass(null) === '', 'ganchos de CSS');
ok(L.vsText('normal') === 'Normal' && L.vsText('attention') === 'Atenção' && L.vsText('critical') === 'Crítico', 'textos');
ok(L.vsWorst(['normal', 'attention']) === 'attention' && L.vsWorst(['normal', 'critical', 'attention']) === 'critical' && L.vsWorst([null]) === null, 'o mais grave vence');
/* faixas existentes (bandOf/a1cEval) */
ok(['ok', 'low', 'high', 'vlow', 'vhigh'].map(L.vsFromBand).join() === 'normal,attention,attention,critical,critical', 'faixa → estado');
ok(L.vsFromBand(L.bandOf(100).k) === 'normal' && L.vsFromBand(L.bandOf(200).k) === 'attention' && L.vsFromBand(L.bandOf(300).k) === 'critical' && L.vsFromBand(L.bandOf(60).k) === 'attention' && L.vsFromBand(L.bandOf(50).k) === 'critical', 'bandOf: 100 / 200 / 300 / 60 / 50');
ok(L.vsFromTir(70) === 'normal' && L.vsFromTir(69.9) === 'attention' && L.vsFromTir(50) === 'attention' && L.vsFromTir(49.9) === 'critical' && L.vsFromTir(null) === null, 'cortes do card "Na faixa" (70/50) preservados');
ok(L.vsFromLows(0, 10, false) === 'normal' && L.vsFromLows(1, 20, false) === 'attention' && L.vsFromLows(1, 20, true) === 'critical' && L.vsFromLows(2, 20, false) === 'critical' && L.vsFromLows(0, 0) === null, 'abaixo de 70');
ok(L.vsFromHighs(0, 10, false) === 'normal' && L.vsFromHighs(3, 10, false) === 'attention' && L.vsFromHighs(1, 10, true) === 'critical', 'acima da faixa');
/* indicador geral: prioridade, nunca média */
const G = L.vsGeneral;
ok(G(null, [{ state: 'critical', sustained: true }]) === null, 'sem dados suficientes: continua sem estado');
ok(G('normal', [{ state: 'normal' }, { state: 'normal' }, { state: 'normal' }]) === 'normal', 'tudo normal → normal');
ok(G('normal', [{ state: 'normal' }, { state: 'attention' }, { state: 'normal' }]) === 'attention', 'um attention impede o normal');
ok(G('normal', [{ state: 'normal' }, { state: 'normal' }, { state: 'normal' }, { state: 'critical', sustained: true }]) === 'critical', 'crítico sustentado não é mascarado por vários normais');
ok(G('normal', [{ state: 'normal' }, { state: 'normal' }, { state: 'critical', sustained: false }]) === 'attention', 'extremo isolado: no mínimo attention, nunca verde');
ok(G('critical', [{ state: 'normal' }, { state: 'normal' }]) === 'critical' && G('attention', [{ state: 'normal' }]) === 'attention', 'indicadores nunca atenuam a base');
/* indicadores a partir de registros */
const mk = (g, i) => ({ glucose: g, ts: i, date: '2026-11-01' });
const good = Array.from({ length: 30 }, (_, i) => mk(100, i));
let I = L.vsIndicators(good); ok(Object.values(I).every(x => x.state === 'normal'), 'registros todos na faixa: todos normal');
I = L.vsIndicators(good.concat([mk(50, 99)])); ok(I.min.state === 'critical' && I.hipo.state === 'critical' && !I.min.sustained && I.faixa.state === 'normal', 'uma medição muito baixa: min/hipo críticos');
I = L.vsIndicators(good.concat([mk(200, 99)])); ok(I.max.state === 'attention' && I.hiper.state === 'attention', 'medição elevada: attention');
ok(Object.keys(L.vsIndicators([])).length === 0, 'sem registros: sem estados');
/* indicador geral de ponta a ponta (ambient.js) */
const ctx = vm.createContext({ ...L, module: { exports: {} }, localStorage: undefined, console });
vm.runInContext(fs.readFileSync(__dirname + '/../src/ambient.js', 'utf8'), ctx);
const { ambCombine } = ctx.module.exports, NOW = Date.UTC(2026, 10, 14, 15), DAY = 864e5;
const mkr = (n, g) => Array.from({ length: n }, (_, i) => { const ts = NOW - (i % 10) * DAY - i * 6e4; return { id: i, glucose: g(i), ts, date: new Date(ts).toISOString().slice(0, 10) }; });
const base40 = mkr(40, () => 110);
ok(ambCombine('normal', base40, NOW) === 'normal', 'geral: tudo na faixa → normal');
ok(ambCombine('normal', mkr(40, i => i === 3 ? 50 : 110), NOW) === 'attention', 'geral: uma medição muito baixa não passa em verde');
ok(ambCombine('none', base40, NOW) === 'none', 'geral: sem base continua none');
ok(ambCombine('critical', base40, NOW) === 'critical', 'geral: base crítica preservada');
console.log(fail ? fail + ' falha(s)' : 'test62 ok'); process.exit(fail ? 1 : 0);
