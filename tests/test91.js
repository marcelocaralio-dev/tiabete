// test91: linha do tempo: diferença entre o retrato gravado e o tratamento salvo (thDrift) não inventa eventos por item.
const T = require('../src/timeline-core.js');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FALHOU:', m); } else console.log('ok   ', m); };
const plan = (o = {}) => ({ types: ['insulina'], insulin: [{ id: 'a', name: 'Lantus', role: 'basal', dose: '10', times: ['22:00'], days: [] }], meds: [], others: [], ...o });
const base = T.thSnap(plan());
ok(T.thDrift(base, T.thSnap(plan())) === '', 'retrato igual ao tratamento: sem marcador');
ok(T.thDrift(null, T.thSnap(plan())) === '' && T.thDrift({}, T.thSnap(plan())) === '', 'sem retrato gravado: sem marcador');
ok(/1 item alterado/.test(T.thDrift(base, T.thSnap(plan({ insulin: [{ id: 'a', name: 'Lantus', role: 'basal', dose: '12', times: ['22:00'], days: [] }] })))), 'dose mudou fora do registro: resumo contado');
ok(/1 item removido/.test(T.thDrift(base, T.thSnap(plan({ insulin: [] })))), 'item removido fora do registro');
ok(/1 item novo/.test(T.thDrift(base, T.thSnap(plan({ insulin: plan().insulin.concat([{ id: 'b', name: 'Lispro', role: 'rapida', dose: '4', times: ['12:00'], days: [] }]) })))), 'item novo fora do registro');
ok(T.thDrift(base, T.thSnap(plan({ insulin: plan().insulin.concat([{ id: 'c', name: 'Modelo', role: 'rapida', sug: true, times: ['08:00'] }]) }))) === '', 'item de modelo "a confirmar" não conta');
const old = JSON.parse(JSON.stringify(base)); delete old.items.a.dose; delete old.items.a.days;
ok(T.thDrift(old, T.thSnap(plan())) === '', 'retrato de versão antiga sem campos novos: sem falso alarme');
console.log(fail ? 'FALHAS: ' + fail : 'test91 ok (' + n + ' verificações)'); process.exit(fail ? 1 : 0);
