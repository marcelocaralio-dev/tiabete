/* Registrar medicamento utilizado: a lista vem de Meu tratamento (insulinas e outros medicamentos). */
const { evChoices } = require('../src/evolucao-core.js');
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FALHOU', m); } };
const names = p => evChoices(p).map(x => x.name).join();
const plan = { types: ['insulina', 'remedios'], insulin: [{ id: 'b', name: 'Lantus', role: 'basal' }, { id: 'r', name: 'Humalog', role: 'rapida' }], meds: [{ id: 'm', name: 'Metformina' }] };
ok(names(plan) === 'Lantus,Humalog,Metformina', 'basal, rápida e oral');
plan.meds.push({ id: 'n', name: 'Gliclazida' }); ok(names(plan).endsWith('Gliclazida'), 'inclusão');
plan.meds[1].paused = true; ok(!names(plan).includes('Gliclazida'), 'suspensão');
plan.insulin[1].end = '2026-12-01'; plan.insulin.push({ id: 'a', name: 'Asparte', role: 'rapida' }); ok(names(plan) === 'Lantus,Asparte,Metformina', 'substituição');
ok(names(JSON.parse(JSON.stringify(plan))) === names(plan), 'mesma lista após salvar e reler');
ok(evChoices({ ...plan, meds: [plan.meds[0], plan.meds[0], { id: 'z', name: 'metformina' }] }).filter(x => x.t === 'm').length === 1, 'sem duplicação');
ok(evChoices({ types: [], insulin: [], meds: [] }).length === 0 && evChoices({}).length === 0, 'sem cadastro');
ok(names({ ...plan, types: ['remedios'] }) === 'Metformina' && !names({ ...plan, insulin: [{ id: 's', name: 'Sugestão', sug: true }] }).includes('Sug'), 'tipo desmarcado e sugestão');
if (fail) process.exit(1); console.log('test112 ok');
