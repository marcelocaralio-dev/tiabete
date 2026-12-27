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
console.log(fail ? fail + ' falha(s)' : 'evolução: OK'); process.exit(fail ? 1 : 0);
