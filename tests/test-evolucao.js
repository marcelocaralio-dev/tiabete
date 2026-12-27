/* Tratamento e Evolução: núcleo (horário real, doses individuais, seleção sem mistura, prescrição ≠ aplicação). */
const C = require('../src/evolucao-core.js');
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FALHOU', m); } };
const t = h => new Date(2026, 11, 26, h).getTime();
const plan = { insulin: [{ id: 'g', name: 'Glargina', role: 'basal', dose: '12 Ui' }, { id: 'l', name: 'Lispro', role: 'rapida', dose: '4 Ui' }], meds: [{ id: 'm', name: 'Glibenclamida' }] };
ok(C.evDoses([], plan).length === 0 && C.evIntakes(plan).length === 0, 'cadastro não vira aplicação nem tomada');
const d = C.evDoses([7, 12, 19, 22].map((h, i) => ({ id: 'a' + i, ts: t(h), insId: i < 3 ? 'l' : 'g', kind: i < 3 ? 'lunch' : 'basal', units: i ? 5 : undefined })), plan);
ok(d.length === 4 && d[0].units === null && d[0].role === 'rapida' && d[3].role === 'basal', 'quatro aplicações separadas');
ok(d.filter(x => C.evDoseIn(x, 'basal')).length === 1 && d.filter(x => C.evDoseIn(x, 'i:lispro')).length === 3 && !d.some(x => C.evDoseIn(x, 'm:glibenclamida')), 'seleção não mistura');
ok(C.evPoints([{ ts: t(9), glucose: 120 }, { ts: t(7), glucose: 100 }, { ts: t(21), glucose: 95, noTime: true }]).map(p => p.glucose).join() === '100,120', 'ordem cronológica e sem horário');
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
/* cartões: sem sobreposição, dentro do gráfico e sem cobrir a ligação de outro (muitos, iguais, distantes) */
{ const run = xs => C.evCardLayout(xs.map((x, i) => ({ x, w: 80 + (i % 3) * 18, h: i % 4 ? 33 : 44 })), 1200, 5);
  for (const xs of [[130, 130, 134, 150, 160, 190, 200, 200, 420], [200, 500, 900], [1190, 1192, 1196], Array.from({ length: 20 }, (_, i) => 140 + i * 9)]) {
    const r = run(xs);
    ok(r.every(c => c.left >= 0 && c.left + c.w <= 1200), 'dentro do gráfico ' + xs[0]);
    ok(r.every((a, i) => r.every((b, j) => i >= j || a.left + a.w <= b.left || b.left + b.w <= a.left || a.y + a.h <= b.y || b.y + b.h <= a.y)), 'sem sobreposição ' + xs[0]);
    ok(r.every((a, i) => r.every((b, j) => i === j || b.x <= a.left || b.x >= a.left + a.w || a.y >= b.top)), 'ligação livre ' + xs[0]); }
  ok(Math.max(...run([430, 434, 440, 446, 452, 458, 470]).map(c => c.y + c.h)) <= 200, 'grupo de 7 sem pilha alta');
  ok(run([200, 500, 900]).every(c => c.y === 0 && c.side === 'c'), 'distantes ficam centrados e embaixo'); }
console.log(fail ? fail + ' falha(s)' : 'evolução: OK'); process.exit(fail ? 1 : 0);
