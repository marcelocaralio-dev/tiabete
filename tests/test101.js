const C = require('../src/alertstate-core.js');
let n = 0; const ok = (c, m) => { if (!c) { console.error('FALHOU: ' + m); process.exit(1); } n++; };
const at = h => new Date('2026-12-24T' + h + ':00').getTime(), day = '2026-12-24';
const o = (key, time, name) => ({ key, day, at: at(time), name }), r = (time, context, meal, d = day) => ({ date: d, ts: at(time), context, meal });
const alm = o('a', '12:30', 'Antes do almoço'), m = (occs, recs) => C.ocMatchChecks(occs, recs);
ok(m([alm], [r('11:48', 'antes', 'almoco')]).a, 'pré-almoço registrado antes');
ok(m([alm], [r('12:30', 'antes', 'almoco')]).a, 'no horário');
ok(m([alm], [r('13:50', 'antes', 'almoco')]).a, 'depois, na janela');
ok(!m([alm], [r('12:30', 'depois', 'almoco')]).a, 'classificação diferente');
ok(!m([alm], [r('12:30', 'antes', 'jantar')]).a, 'outra refeição');
ok(m([alm], [r('12:20', '', '')]).a, 'sem classificação, perto do horário');
ok(!m([alm], [r('11:00', '', '')]).a, 'sem classificação, longe');
ok(!m([alm], [r('12:30', 'antes', 'almoco', '2026-12-23')]).a, 'outro dia não conclui');
let x = m([o('g1', '12:00', 'Medição'), o('g2', '12:30', 'Medição')], [r('12:10', '', '')]); ok(x.g1 && !x.g2, 'um registro, uma ocorrência');
x = m([alm], [r('12:00', 'antes', 'almoco'), r('12:10', 'antes', 'almoco')]); ok(Object.keys(x).length === 1, 'duplicados');
ok(!m([alm], []).a, 'registro excluído volta a pendente');
const io = (key, insId) => ({ key, day, at: at('12:00'), kind: 'lunch', insId }), lg = insId => [{ id: 'l1', kind: 'lunch', date: day, ts: at('11:50'), insId }];
ok(C.ocMatchLogs([io('a', 'A')], lg('A')).a, 'insulina correspondente');
ok(!C.ocMatchLogs([io('a', 'A')], lg('B')).a, 'insulina diferente');
ok(C.ocMatchLogs([io('a', 'A')], lg('')).a, 'registro antigo sem identificação');
x = C.ocMatchLogs([io('a', 'A'), io('b', 'A')], lg('A')); ok(x.a && !x.b, 'um registro, um lembrete');

/* Identidade antiga: fallback só é permitido quando não há outra insulina concorrente. */
const legacy = [{ id: 'old', kind: 'lunch', date: day, ts: at('11:50') }];
const competing = [io('a', 'A'), io('b', 'B')];
ok(Object.keys(C.ocMatchLogs(competing, legacy)).length === 0, 'registro sem ID não escolhe entre duas insulinas');
ok(C.ocMatchLogs([io('b', 'B')], lg('B')).b, 'ID igual continua reconhecido');
ok(!C.ocMatchLogs([io('a', 'A')], lg('B')).a, 'ID diferente nunca conclui');

const caAt = at('12:00'), caItem = { key: 'rule|minute', ruleId: 'rule', recId: 'trigger', recIds: ['trigger'], at: caAt };
const caRule = { id: 'rule', done: 'check', when: { t: 'meal', meal: 'almoco' } };
const trigger = { id: 'trigger', ts: at('10:00'), glucose: 180, meal: 'almoco' };
const checkLunch = { id: 'check-l', ts: at('11:45'), glucose: 120, meal: 'almoco' };
ok(C.ocCaDone([caItem], [caRule], [trigger, checkLunch], [], at('12:10'))[caItem.key], 'alerta personalizado conclui com medição da refeição escolhida');
ok(!C.ocCaDone([caItem], [caRule], [trigger, { ...checkLunch, meal: 'jantar' }], [], at('12:10'))[caItem.key], 'alerta personalizado não conclui com outra refeição');
ok(!C.ocCaDone([caItem], [caRule], [trigger, { ...checkLunch, meal: '' }], [], at('12:10'))[caItem.key], 'refeição específica não aceita registro sem refeição');
ok(!C.ocCaDone([caItem], [caRule], [trigger], [], at('12:10'))[caItem.key], 'alerta personalizado permanece pendente sem condição cumprida');
const caIns = { ...caItem, key: 'rule-ins|minute', ruleId: 'rule-ins' };
ok(C.ocCaDone([caIns], [{ id: 'rule-ins', done: 'ins:INS-A' }], [trigger], [{ id: 'dose', ts: at('11:50'), insId: 'INS-A' }], at('12:10'))[caIns.key], 'alerta personalizado reconhece insulina selecionada');
ok(!C.ocCaDone([caIns], [{ id: 'rule-ins', done: 'ins:INS-A' }], [trigger], [{ id: 'dose', ts: at('11:50'), insId: 'INS-B' }], at('12:10'))[caIns.key], 'alerta personalizado não aceita outra insulina');

const post = (id, time, kind) => ({ id, at: at(time), kind });
const postRec = (time, meal, context = 'depois') => ({ id: 'post-' + time + meal, ts: at(time), glucose: 130, meal, context });
ok(C.ocPostDone([post('l', '14:00', 'lunch')], [postRec('13:50', 'almoco')], 20, 10).l, 'pós-prandial da mesma refeição conclui');
ok(!C.ocPostDone([post('l', '14:00', 'lunch')], [postRec('13:50', 'jantar')], 20, 10).l, 'pós-prandial de outra refeição não conclui');
ok(!C.ocPostDone([post('l', '14:00', 'lunch')], [postRec('13:50', 'almoco', 'antes')], 20, 10).l, 'medição antes não conclui aviso pós-prandial');
ok(!C.ocPostDone([post('l', '14:00', 'lunch'), post('d', '14:05', 'dinner')], [postRec('14:00', '')], 20, 10).l, 'registro antigo sem refeição não escolhe entre alertas concorrentes');
ok(C.ocPostDone([post('l', '14:00', 'lunch')], [postRec('14:00', '')], 20, 10).l, 'registro antigo sem refeição é aceito quando não há ambiguidade');

console.log('test101: ' + n + ' ok');
