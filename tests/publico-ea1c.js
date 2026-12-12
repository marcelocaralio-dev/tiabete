/* Verificações direcionadas dos critérios da eA1c e dos níveis de hipoglicemia do app público (funções puras de src/publico-neutro.js). */
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const ctx = { esc: s => s, LIM: { vlow: 54, low: 70 }, console }; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../src/publico-neutro.js', 'utf8').replace(/^const /gm, 'var ').replace(/^function (\w+)/gm, 'var $1 = function $1'), ctx);
const day = i => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
const mk = (dias, horas, porDia = 2) => { const r = []; for (let i = 0; i < dias.length; i++) for (let k = 0; k < porDia; k++) r.push({ date: day(dias[i]), time: String(horas[(i + k) % horas.length]).padStart(2, '0') + ':30', glucose: 120 }); return r; };
const seq = (n, passo = 1) => Array.from({ length: n }, (_, i) => i * passo);
const casos = [
  ['30 medições em 20 dias, só dois períodos do dia', mk(seq(20, 3), [8, 14]), false, /3 períodos/],
  ['30 medições em 20 dias, menos de quatro semanas', mk(seq(20, 1), [2, 8, 14, 20]), false, /4 semanas/],
  ['critérios completos', mk(seq(20, 2), [2, 8, 14, 20]), true, null],
  ['dados insuficientes', mk(seq(5, 1), [8]), false, /30 medições/]
];
let ok = 0;
for (const [nome, r, esperado, falta] of casos) {
  const a = ctx.pubEstAvalia(r); assert.strictEqual(a.ok, esperado, nome + ': ok=' + a.ok + ' ' + a.falta.join('|'));
  assert.strictEqual(ctx.pubEstDistrib(r), esperado, nome + ': pubEstDistrib');
  if (falta) assert.ok(a.falta.some(f => falta.test(f)), nome + ': requisito que falta não apontado: ' + a.falta.join('|'));
  console.log('OK:', nome, esperado ? '(mostra eA1c)' : '(sem eA1c; falta: ' + a.falta.join('; ') + ')'); ok++;
}
/* níveis de hipoglicemia */
const rec = (g, marks, ts) => ({ glucose: g, marks: marks || [], ts: ts || 0 });
const nv = ctx.pubHipoNiveisContagem([rec(60), rec(54), rec(53), rec(100, ['hipo3'], 1), rec(45, ['hipo3'], 2)]);
assert.deepStrictEqual([nv.n1, nv.n2], [2, 2]); console.log('OK: níveis 1 e 2'); ok++;
const g = ctx.pubHipoNiveisContagem([rec(100, ['hipo3'], 1000), rec(45, ['hipo3'], 1000 + 3600e3), rec(110, ['hipo3'], 1000 + 20 * 3600e3), rec(50, ['hipo3'], 1000 + 24 * 3600e3 + 1)]);
assert.strictEqual(g.n3, 2, 'nível 3: registros do mesmo evento (até 12 h) contam uma vez; independe do valor'); console.log('OK: nível 3 por evento, independente do valor'); ok++;

/* ---- validação dos registros (duplicados, horários, datas e valores inválidos) ---- */
const base = mk(seq(20, 2), [2, 8, 14, 20]);   /* 40 medições válidas em 20 dias, 4 períodos, 39 dias de cobertura */
const com = extra => base.concat(extra);
assert.strictEqual(ctx.pubEstAvalia(base).ok, true, 'base válida');
const dup = base.slice(0, 15).map(x => Object.assign({}, x));   /* cópias exatas (mesma data, hora e valor) */
assert.strictEqual(ctx.pubEstAvalia(com(dup)).n, base.length, 'duplicados (data+hora+valor) não são contados'); console.log('OK: registros duplicados excluídos'); ok++;
const comId = base.slice(0, 5).map((x, i) => Object.assign({}, x, { id: 'a' + i })), comId2 = comId.map(x => Object.assign({}, x, { time: '23:59', glucose: 99 }));
assert.strictEqual(ctx.pubEstAvalia(comId.concat(comId2)).n, 5, 'mesmo id não é contado duas vezes'); console.log('OK: mesmo id excluído'); ok++;
const raros = mk(seq(20, 2), [8]).map((x, i) => Object.assign({}, x, { time: ['25:00', '', 'ab', '12:99', null][i % 5], glucose: 100 + i }));
const ar = ctx.pubEstAvalia(raros); assert.ok(ar.n >= 30 && ar.per === 0 && !ar.ok && ar.falta.some(f => /3 períodos/.test(f)), 'horários inválidos não entram na distribuição'); console.log('OK: horários inválidos ficam fora da distribuição (contam como medição e dia)'); ok++;
const semHora = base.map(x => Object.assign({}, x, { noTime: true })); assert.strictEqual(ctx.pubEstAvalia(semHora).ok, false, 'noTime não conta para períodos'); console.log('OK: registro sem horário não conta para períodos'); ok++;
const datas = [{ date: '2026-02-30', time: '08:00', glucose: 100 }, { date: 'abc', time: '08:00', glucose: 100 }, { date: '', time: '08:00', glucose: 100 }, { date: null, time: '08:00', glucose: 100 }, { date: '2026-13-01', time: '08:00', glucose: 100 }];
assert.strictEqual(ctx.pubEstAvalia(com(datas)).n, base.length, 'datas inconsistentes excluídas'); console.log('OK: datas inconsistentes excluídas'); ok++;
const vals = [0, -5, 5, 5000, NaN, Infinity, '120', null, undefined].map((g, i) => ({ date: day(i), time: '09:' + String(10 + i), glucose: g }));
assert.strictEqual(ctx.pubEstAvalia(com(vals)).n, base.length, 'valores inválidos excluídos'); console.log('OK: valores de glicemia inválidos excluídos'); ok++;
assert.strictEqual(ctx.pubEstAvalia(com([null, undefined, 3, 'x'])).n, base.length, 'entradas não-objeto ignoradas'); ok++;
const ex = ctx.pubEstAvalia(base.slice(0, 29).concat([{ date: day(60), time: '10:00', glucose: 100, source: 'exemplo' }])); assert.strictEqual(ex.ok, false); console.log('OK: exemplo não conta; dados insuficientes mesmo com lixo'); ok++;
/* ---- amostra única: o que passa na validação é exatamente o que alimenta quantidade, média e eA1c ---- */
const gl = i => 100 + (i % 7) * 10, limpa = base.map((x, i) => Object.assign({}, x, { id: 'v' + i, glucose: gl(i) }));
const media = a => a.reduce((t, x) => t + x.glucose, 0) / a.length, a1c = m => (m + 46.7) / 28.7;
const sujos = [].concat(limpa.slice(0, 10).map(x => Object.assign({}, x, { id: 'dup' + x.id })),   /* mesmo id? não: cópias por data+hora+valor */
  limpa.slice(0, 5).map(x => Object.assign({}, x, { id: x.id })),                                  /* mesmo id */
  [{ id: 'ex1', date: day(3), time: '10:15', glucose: 900, source: 'exemplo' }, { id: 'ex2', date: day(4), time: '10:16', glucose: 900, example: true }],
  [{ id: 'iv1', date: day(3), time: '10:17', glucose: 5000 }, { id: 'iv2', date: day(3), time: '10:18', glucose: 0 }, { id: 'iv3', date: day(3), time: '10:19', glucose: NaN }],
  [{ id: 'dt1', date: '2026-02-30', time: '10:20', glucose: 999 }, { id: 'dt2', date: 'xx', time: '10:21', glucose: 999 }]);
const am = ctx.pubEstAmostra(limpa.concat(sujos)), av = ctx.pubEstAvalia(limpa.concat(sujos));
assert.strictEqual(am.length, av.n, 'amostra e avaliação têm o mesmo n'); assert.strictEqual(am.length, limpa.length, 'só os registros válidos e únicos entram');
assert.strictEqual(media(am), media(limpa), 'duplicado, exemplo, valor inválido e data inválida não influenciam a média');
assert.strictEqual(a1c(media(am)), a1c(media(limpa)), 'eA1c idêntica à calculada só com os válidos');
assert.strictEqual(ctx.pubEstDistrib(am), ctx.pubEstDistrib(limpa.concat(sujos)), 'a mesma amostra aprova a elegibilidade'); console.log('OK: amostra única (média e eA1c sem influência de excluídos)'); ok++;
assert.strictEqual(ctx.pubEstAvalia(am).ok, true); ok++;
/* ---- nível 1: a partir de 54 e abaixo de 70, inclusive decimais ---- */
const c1 = ctx.pubHipoNiveisContagem([69.9, 69.99, 70, 70.1, 54, 53.9, 53.99, 54.0, 69].map(g => rec(g)));
assert.deepStrictEqual([c1.n1, c1.n2], [5, 2], 'nível 1 = [54, 70); nível 2 = < 54 (decimais)'); console.log('OK: nível 1 a partir de 54 e abaixo de 70 (decimais)'); ok++;
/* ---- pubHoraOk: só HH:mm integral ---- */
['00:00', '0:00', '8:05', '08:30', '09:45', '23:59'].forEach(h => assert.strictEqual(ctx.pubHoraOk(h), true, 'válido: ' + h));
['24:00', '23:60', '12:99', '08:30abc', '09:45:99', '09:45:00', '08:3', '8:5', 'abc', '', ' 08:30', '08:30 ', '08-30', '-1:30', '008:30', null, undefined, 830, {}].forEach(h => assert.strictEqual(ctx.pubHoraOk(h), false, 'inválido: ' + JSON.stringify(h)));
console.log('OK: pubHoraOk aceita só HH:mm válido (sem caracteres residuais)'); ok++;
const resid = mk(seq(20, 2), [8]).map((x, i) => Object.assign({}, x, { time: i % 2 ? '08:30abc' : '09:45:99' })), rr = ctx.pubEstAvalia(resid);
assert.ok(rr.n >= 30 && rr.days >= 20 && rr.per === 0 && !rr.ok, 'horário com resíduo: conta medição e dia, não entra nos períodos'); console.log('OK: horário com resíduo conta como medição e dia, mas fora dos períodos'); ok++;
/* ---- nível 3: regra de janela fixa de 12 h a partir do primeiro registro ---- */
const H = 3600e3, T0 = Date.UTC(2026, 0, 10, 8), m3 = (ts, g) => ({ glucose: g === undefined ? 100 : g, marks: ['hipo3'], ts });
const n3 = a => ctx.pubHipoNiveisContagem(a).n3;
assert.strictEqual(n3([m3(T0), m3(T0 + 6 * H)]), 1, 'dois registros a menos de 12 h = 1 evento'); ok++;
assert.strictEqual(n3([m3(T0), m3(T0 + 13 * H)]), 2, 'dois registros a mais de 12 h = 2 eventos'); ok++;
assert.strictEqual(n3([m3(T0), m3(T0 + 8 * H), m3(T0 + 16 * H), m3(T0 + 24 * H)]), 2, 'encadeamento: a janela conta do primeiro registro (0,8 | 16,24 => 2 eventos)'); ok++;
assert.strictEqual(n3([m3(T0), m3(T0 + 12 * H)]), 1, 'exatamente 12 h ainda é o mesmo evento'); ok++;
const sh = ctx.pubHipoNiveisContagem([m3(0), m3(null), m3(undefined), m3(NaN), m3(T0)]); assert.strictEqual(sh.n3, 5, 'sem horário válido: cada um isolado'); assert.strictEqual(sh.n3sem, 4); ok++;
assert.strictEqual(n3([m3(T0, 40), m3(T0 + H, 150), m3(T0 + 2 * H, 95)]), 1, 'valores diferentes no mesmo evento: independente da glicemia'); ok++;
assert.strictEqual(n3([m3(T0, 150), m3(T0 + 24 * H, 45), m3(T0 + 48 * H, 100)]), 3, 'eventos em dias diferentes'); ok++;
assert.strictEqual(n3([m3(T0 + 20 * H), m3(T0), m3(T0 + 5 * H)]), 2, 'ordem de entrada não importa'); ok++;
assert.strictEqual(ctx.pubHipoNiveisContagem([{ glucose: 150, marks: [], ts: T0 }]).n3, 0, 'sem marcação não há nível 3, mesmo com valor alto/baixo'); ok++;
assert.strictEqual(ctx.pubHipoNiveisContagem([{ glucose: 40, marks: [], ts: T0 }]).n3, 0, 'glicemia baixa sozinha não gera nível 3 automático'); console.log('OK: nível 3 (janela fixa, sem encadeamento, sem horário, independente do valor)'); ok++;
console.log('Total:', ok, 'verificações');
