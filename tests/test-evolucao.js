/* Tratamento e Evolução: núcleo (horário real, doses individuais, seleção sem mistura, prescrição ≠ aplicação). */
const C = require('../src/evolucao-core.js');
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FALHOU', m); } };
const t = h => new Date(2026, 11, 26, h).getTime();
const plan = { insulin: [{ id: 'g', name: 'Glargina', role: 'basal', dose: '12 Ui' }, { id: 'l', name: 'Lispro', role: 'rapida', dose: '4 Ui' }], meds: [{ id: 'm', name: 'Glibenclamida' }] };
ok(C.evDoses([], plan).length === 0 && C.evIntakes(plan).length === 0, 'cadastro não vira aplicação nem tomada');
const d = C.evDoses([7, 12, 19, 22].map((h, i) => ({ id: 'a' + i, ts: t(h), insId: i < 3 ? 'l' : 'g', kind: i < 3 ? 'lunch' : 'basal', units: i ? 5 : undefined })), plan);
ok(d.length === 4 && d[0].units === null && d[0].role === 'rapida' && d[3].role === 'basal', 'quatro aplicações separadas');
ok(d.filter(x => C.evDoseIn(x, 'basal')).length === 1 && d.filter(x => C.evDoseIn(x, 'i:lispro')).length === 3 && !d.some(x => C.evDoseIn(x, 'm:glibenclamida')), 'seleção não mistura');
ok(C.evPoints([{ id: 1, ts: t(9), glucose: 120 }, { id: 2, ts: t(7), glucose: 100 }, { id: 3, ts: t(21), glucose: 95, noTime: true }]).map(p => p.glucose).join() === '100,120', 'ordem cronológica e sem horário');
const ev = [{ ts: t(1), cat: 'dose', itemId: 'g', groups: ['insulin'], name: 'Glargina' }, { ts: t(2), cat: 'pause', itemId: 'm', groups: ['med'], name: 'Glibenclamida' }, { ts: null, cat: 'start', groups: [] }];
ok(C.evEvents(ev, plan, 'all').length === 2 && C.evEvents(ev, plan, 'basal').length === 1 && C.evEvents(ev, plan, 'rapida').length === 0 && C.evEvents(ev, plan, 'm:glibenclamida').length === 1, 'eventos por tratamento');
{ const d = C.evSmooth([[0, 100], [10, 40], [20, 40], [30, 90]]), ys = d.replace(/^M/, '').split('C').flatMap(s => s.split(' ').map(Number).filter((v, i) => i % 2));
  ok(d.startsWith('M0 100') && d.endsWith('30 90') && Math.min(...ys) >= 40 && Math.max(...ys) <= 100, 'curva passa pelas medições sem ultrapassar'); }
{ const y = v => C.evY(v, 50, 250, 0, 200);
  ok(y(50) === 200 && y(250) === 0 && y(70) === 180 && y(180) === 70 && y(52) > y(70) && y(85) < y(70) && y(215) < y(180), 'conversão em coordenadas');
  const r = C.evRange([52, 85], 70, 180); ok(r.lo === 40 && r.hi === 250, 'escala contém a faixa'); }
/* rótulos: nenhuma aplicação some, grupos não se sobrepõem, mesmo horário e bordas */
{ const xs = [2, 100, 100, 110, 130, 400, 598], g = C.evClusters(xs, () => 76, 600, 4);
  ok(g.flatMap(k => k.idx).join() === '0,1,2,3,4,5,6', 'todas as aplicações em algum rótulo');
  ok(g.every((k, i) => k.cx - 38 >= 0 && k.cx + 38 <= 600 && (!i || k.cx - 38 >= g[i - 1].cx + 38 + 4)), 'rótulos sem sobrepor e dentro do gráfico');
  ok(C.evGroup([{ ts: 0 }, { ts: 5 }, { ts: 40 }], t => t, 14).map(x => x.items.length).join() === '2,1', 'marcadores agrupados'); }
/* escala fixa de dose: não depende das outras doses; acima do limite para no topo */
ok(C.evDoseH(6, 30) === 6 && C.evDoseH(30, 30) === 30 && C.evDoseH(80, 30) === 30 && C.evDoseH(1, 30) === 2, 'escala fixa de dose');
/* classificação histórica: mudar o cadastro não muda aplicações antigas */
{ const agora = { insulin: [{ id: 'x', name: 'Nome novo', role: 'basal' }] };
  const d = C.evDoses([{ id: '1', ts: t(8), kind: 'lunch', insId: 'x', name: 'Lispro', units: 4, med: { n: 'Lispro', r: 'rapida' } },
    { id: '2', ts: t(9), kind: 'dinner', insId: 'x', name: 'Lispro' }, { id: '3', ts: t(10), kind: 'extra', insId: 'x' }], agora);
  ok(d[0].role === 'rapida' && d[0].name === 'Lispro' && d[1].role === 'rapida' && d[1].units === null, 'snapshot e tipo gravados valem');
  ok(d[2].role === 'basal' && d[2].name === 'Nome novo', 'sem histórico, usa o cadastro atual'); }
ok(C.evGaps([{ ts: t(0) }, { ts: t(10) }, { ts: t(10) + 20 * 3600e3 }]).map(g => g.h).join() === '20', 'intervalo longo');
{ const w = C.evWrap('Insulina Asparte FlexPen Ultrarrápida', 17, 2); ok(w.length === 2 && w[0] === 'Insulina Asparte' && w[1].startsWith('FlexPen') && w.every(l => l.length <= 17) && C.evWrap('Lispro', 17, 2).join() === 'Lispro', 'nome em linhas'); }
/* toque: ponto vence a linha-guia, linha-guia não rouba ponto distante, simultâneas pedem escolha */
{ const c = [{ t: 'g', id: 'p', x: 100, y0: 80, y1: 80 }, { t: 'dose', id: 'a', x: 104, y0: 10, y1: 300 }, { t: 'dose', id: 'b', x: 200, y0: 10, y1: 300 }, { t: 'dose', id: 'c', x: 200, y0: 10, y1: 300 }, { t: 'dose', id: 'e', x: 212, y0: 10, y1: 300 }];
  const ids = (x, y) => C.evHit(c, x, y).map(h => h.id).join();
  ok(ids(102, 82) === 'p', 'ponto tocado'); ok(ids(105, 180) === 'a', 'linha tocada longe do ponto');
  ok(ids(200, 150) === 'b,c', 'simultâneas'); ok(ids(212, 150) === 'e', 'próxima individualizada'); ok(ids(400, 100) === '', 'toque no vazio'); }
/* combinações de campos históricos */
{ const cad = { insulin: [{ id: 'x', name: 'Atual', role: 'mista', dose: '4' }] }, um = o => C.evDoses([{ id: 'h', ts: t(8), insId: 'x', ...o }], cad)[0];
  ok(um({ kind: 'lunch', name: 'Lispro' }).role === 'rapida', 'refeição sem retrato não herda o cadastro');
  ok(um({ kind: 'lunch', role: 'outra', med: { r: 'basal' } }).role === 'outra', 'r.role primeiro');
  ok(um({ kind: 'extra', med: { n: 'Antiga', r: 'basal' } }).role === 'basal' && um({ kind: 'extra', med: { n: 'Antiga', r: 'basal' } }).name === 'Antiga', 'retrato r.med');
  ok(um({ kind: 'basal', med: { r: 'rapida' } }).role === 'basal', 'kind basal');
  ok(um({ kind: 'extra', name: 'Outra insulina', med: { n: 'Asparte' } }).name === 'Asparte', 'nome genérico não esconde o retrato');
  ok(um({ kind: 'extra' }).role === 'mista' && um({ kind: 'extra' }).name === 'Atual', 'cadastro só como reserva');
  ok(um({ kind: 'lunch', units: 10 }).units === 10 && um({ kind: 'lunch', units: 10 }).prescrita === '4', 'aplicada x prescrita'); }
/* curva: vizinha de fora do período só se estiver perto da borda */
{ const p = [-20, -2, 3, 10, 12, 30].map(h => ({ ts: h * 3600e3 })), h = l => l.map(x => x.ts / 3600e3).join();
  ok(h(C.evSpanPts(p, 0, 11 * 3600e3)) === '-2,3,10,12', 'vizinhas próximas');
  ok(h(C.evSpanPts(p, 0, 20 * 3600e3)) === '-2,3,10,12', 'medição distante não entra'); }
ok(C.evLegRoles([{ t: 'dose', role: 'basal' }, { t: 'dose', role: 'rapida' }, { t: 'dose', role: 'rapida' }, { t: 'med' }]).map(x => x[0]).join() === 'rapida,basal', 'legenda sem duplicar');
ok(C.evDoseH(1, 44) < C.evDoseH(3, 44), 'doses pequenas distintas');
ok(C.evHit([{ t: 'med', id: 'm', x: 50, y0: 200, y1: 200 }, { t: 'dose', id: 'a', x: 50, y0: 10, y1: 210 }], 50, 200).map(h => h.id).join() === 'm', 'marcador tocado vence a linha');
/* cores por faixa: cenário A */
ok([54, 70, 133, 178, 180, 181, 182, 260].map(g => C.evZone(g, 70, 180)).join() === 'low,ok,ok,ok,ok,high,high,high', 'faixas da curva');
/* registros inválidos não viram ponto, aplicação, tomada nem alteração */
{ const bad = [null, undefined, '', 'x', NaN, 0, -1, '1700000000000'];
  ok(bad.every(v => !C.evPoints([{ id: 1, ts: v, glucose: 100 }]).length && !C.evDoses([{ id: '1', kind: 'lunch', ts: v }], plan).length && !C.evIntakes({ meds: [], intakes: [{ id: '1', name: 'x', ts: v }] }).length && !C.evEvents([{ ts: v }], plan, 'all').length), 'horário inválido');
  ok([null, undefined, '', '100', NaN, 0, 9, 1001].every(v => !C.evPoints([{ id: 1, ts: t(1), glucose: v }]).length), 'glicemia inválida');
  ok([null, '', '4', 0, -2, NaN].every(v => C.evDoses([{ id: '1', ts: t(1), kind: 'lunch', units: v }], plan)[0].units === null), 'quantidade inválida não vira número');
  ok(!C.evDoses([{ ts: t(1), kind: 'lunch' }, { id: '1', ts: t(1), kind: 'zzz' }], plan).length && !C.evIntakes({ meds: [], intakes: [{ id: '1', ts: t(1) }] }).length, 'registro incompleto'); }
/* filtros: só o que tem registro */
{ const o = (p, d, i) => C.evOptions(p, d, i).map(x => x[0]).join();
  ok(o(plan, [], []) === 'all', 'cadastro sem registro não vira filtro');
  ok(o(plan, C.evDoses([{ id: '1', ts: t(1), kind: 'basal', name: 'Glargina' }], plan), []) === 'all,basal,i:glargina', 'só basal'); }
/* prescrição: item arquivado não é cadastro atual */
ok(C.evDoses([{ id: '1', ts: t(1), kind: 'basal', insId: 'z' }], { insulin: [], archive: [{ id: 'z', name: 'Antiga', dose: '9' }] })[0].prescrita === '', 'arquivado sem prescrição atual');
/* trechos da curva por limite e últimos dias com registros */
ok(C.evCurveStops(70, 180).join(';') === '192,high;180,ok;70,ok;58,low', 'degradê só por valor');
/* cenários: [valor, limite do contexto, cor do marcador] */
ok([[54, 180, 'low'], [54, 130, 'low'], [70, 180, 'ok'], [120, 130, 'ok'], [130, 130, 'ok'], [150, 130, 'high'], [150, 180, 'ok'], [180, 180, 'ok'], [192, 180, 'high'], [260, 180, 'high']].every(([g, h, z]) => C.evZone(g, 70, h) === z), 'marcadores por contexto');
ok(C.evZone(133, 70, 130) === 'high' && C.evZone(133, 70, 180) === 'ok' && C.evZone(54, 70, 130) === 'low' && C.evZone(70, 70, 130) === 'ok', 'jejum');
{ const d = (day, h) => new Date(2026, 11, day, h).getTime();
  ok(C.evLastDays([d(1, 8), d(10, 23), d(26, 0), d(26, 23), d(2, 5)], 3).map(x => new Date(x).getDate()).join() === '2,10,26', 'últimos três dias com registros'); }
/* rótulos: uma linha só, sem sobrepor, dentro do gráfico; distantes ficam centrados */
for (const xs of [[130, 130, 134, 150, 160, 190, 420], [5, 6, 7], [1190, 1199]]) {
  const l = C.evRowLefts(xs, 48, 1200, 4);
  ok(l.length === xs.length && l.every((v, i) => v >= 0 && v + 48 <= 1200 && (!i || v >= l[i - 1] + 52 - 1e-6)), 'linha de rótulos ' + xs[0]); }
ok(C.evRowLefts([200, 500, 900], 48, 1200, 4).join() === '176,476,876', 'distantes centrados');
console.log(fail ? fail + ' falha(s)' : 'evolução: OK'); process.exit(fail ? 1 : 0);
