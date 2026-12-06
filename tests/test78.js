/* Etapa 5.4: cópias com IDs duplicados não podem sobrescrever registros silenciosamente. */
const fs = require('fs');
const vm = require('vm');
const src = fs.readFileSync(require.resolve('../src/app.js'), 'utf8');
const match = src.match(/function bkDuplicateIds\(groups\) \{[\s\S]*?\n\}/);
const ok = (c, m) => { if (!c) { console.error('FALHOU: ' + m); process.exitCode = 1; } else console.log('ok: ' + m); };
if (!match) { console.error('FALHOU: função bkDuplicateIds não encontrada'); process.exit(1); }
const fn = vm.runInNewContext('(' + match[0].replace(/^function bkDuplicateIds\(groups\) /, 'function (groups) ') + ')');
ok(fn([['Medições', [{ id: 'a' }, { id: 'b' }]]]).length === 0, 'IDs distintos são aceitos');
ok(fn([['Medições', [{ id: 'a' }, { id: 'a' }]]])[0] === 'Medições', 'IDs duplicados em medições são detectados');
ok(fn([['Exames', [{ id: 'e1' }, { id: 'e1' }]]])[0] === 'Exames', 'IDs duplicados em exames são detectados');
ok(fn([['HbA1c', [{ id: 'h1' }, { id: 'h1' }]]])[0] === 'HbA1c', 'IDs duplicados em HbA1c são detectados');
ok(fn([['Esquemas', [{ id: 's1' }, { id: 's1' }]]])[0] === 'Esquemas', 'IDs duplicados em esquemas são detectados');
ok(fn([['Registros de insulina', [{ id: 'i1' }, { id: 'i1' }]]])[0] === 'Registros de insulina', 'IDs duplicados em registros de insulina são detectados');
ok(fn([['Medições', [{ id: 'same' }]], ['Exames', [{ id: 'same' }]]]).length === 0, 'o mesmo ID em stores diferentes não é tratado como colisão');
ok(fn([['Medições', [{}, { id: 'x' }]]]).length === 0, 'registros sem ID recebem tratamento anterior sem falso positivo');
ok(/const duplicateIds = bkDuplicateIds\(/.test(src) && /nenhum dado foi alterado/.test(src), 'validação bloqueia a restauração antes de qualquer gravação e explica a proteção');
