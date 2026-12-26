/* Tratamento e Evolução: núcleo (lacunas, doses individuais, seleção sem mistura, prescrição ≠ aplicação). */
const C = require('../src/evolucao-core.js');
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FALHOU', m); } };
const t = h => new Date(2026, 11, 26, h).getTime();
const plan = { insulin: [{ id: 'g', name: 'Glargina', role: 'basal', dose: '12 Ui' }, { id: 'l', name: 'Lispro', role: 'rapida', dose: '4 Ui' }], meds: [{ id: 'm', name: 'Glibenclamida' }] };
ok(C.evDoses([], plan).length === 0 && C.evIntakes(plan).length === 0, 'cadastro não vira aplicação nem tomada');
const d = C.evDoses([7, 12, 19, 22].map((h, i) => ({ id: 'a' + i, ts: t(h), insId: i < 3 ? 'l' : 'g', kind: i < 3 ? 'lunch' : 'basal', units: i ? 5 : undefined })), plan);
ok(d.length === 4 && d[0].units === null && d[0].role === 'rapida' && d[3].role === 'basal', 'quatro aplicações separadas');
ok(d.filter(x => C.evDoseIn(x, 'basal')).length === 1 && d.filter(x => C.evDoseIn(x, 'i:lispro')).length === 3 && !d.some(x => C.evDoseIn(x, 'm:glibenclamida')), 'seleção não mistura');
ok(C.evSegments(C.evPoints([{ ts: t(7), glucose: 100 }, { ts: t(9), glucose: 120 }, { ts: t(20), glucose: 90 }, { ts: t(21), glucose: 95, noTime: true }])).map(s => s.length).join() === '2,1', 'lacuna e sem horário');
const ev = [{ ts: t(1), cat: 'dose', itemId: 'g', groups: ['insulin'], name: 'Glargina' }, { ts: t(2), cat: 'pause', itemId: 'm', groups: ['med'], name: 'Glibenclamida' }, { ts: null, cat: 'start', groups: [] }];
ok(C.evEvents(ev, plan, 'all').length === 2 && C.evEvents(ev, plan, 'basal').length === 1 && C.evEvents(ev, plan, 'rapida').length === 0 && C.evEvents(ev, plan, 'm:glibenclamida').length === 1, 'eventos por tratamento');
const l = C.evLanes([0, 5, 10, 40], 22, 5); ok(l.join() === '0,1,2,0', 'marcadores próximos em linhas diferentes');
const s = C.evSummary([{ ts: t(1), glucose: 100 }, { ts: t(2), glucose: 200 }], d, [], t(0), t(23), 70, () => 180); ok(s.mean === 150 && s.median === 150 && s.inRange === 50 && s.doses === 4, 'indicadores');
console.log(fail ? fail + ' falha(s)' : 'evolução: OK'); process.exit(fail ? 1 : 0);
