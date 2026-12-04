/* Etapa 4: migração das configurações de alertas (núcleo puro). Rápido, sem DOM. */
const A = require('../src/alertmig-core.js');
let f = 0; const ok = (c, m) => { if (!c) { f++; console.error('FALHOU: ' + m); } else console.log('ok: ' + m); };
const DEF = { bHypo: true, plan: true, chPhone: true, plQuiet: false, hypo: false, hypoMin: 15, quiet: false, qFrom: '22:00', qTo: '06:30', backupDays: 7 };
let n = 0; const mk = () => 'n' + (++n);
const it = (id, on, time) => ({ id, itemId: 'i1', type: 'rapida', meal: 'cafe', time: time || '07:30', days: [], on });
const legacy = { alerts: { hypo: 'false', qFrom: '25:99', hypoMin: '20', rp: { a: { days: [1, 9, 1] }, b: { days: [] } } }, hasAlerts: true, bubble: true, def: DEF,
  ir: { items: [it('a', false), it('b', true), it('a', true, '12:00'), it('c', true, '19:00')], state: { '2026-12-03|b@07:30': { done: 1 } } },
  ca: { rules: [{ id: 'r', name: 'x' }, { id: 'r', name: 'y' }], state: {} }, icsPref: { a: { on: 'true', t: '99:99' } }, icsKeys: ['a'], mkId: mk };
const r = A.amMigrate(legacy);
ok(r.alerts.hypo === false && r.alerts.hypoMin === 20 && r.alerts.qFrom === '22:00', 'valores antigos coerentes sem perder o que era válido');
ok(r.alerts.chInapp === false, 'avisos na tela herdam o comportamento antigo (bolha ligada = desligado) e ficam explícitos');
ok(JSON.stringify(r.alerts.rp) === '{"a":{"days":[1]}}', 'dias dos avisos: só os dias válidos ficam');
ok(r.ir.items.length === 3 && r.ir.items.filter(x => x.time === '07:30').length === 1, 'lembrete idêntico juntado; horários distintos preservados');
ok(r.ir.items.find(x => x.time === '07:30').on === true, 'lembrete juntado fica ligado se algum estava ligado');
ok(r.ir.state['2026-12-03|a@07:30'] && !r.ir.state['2026-12-03|b@07:30'], 'estado de conclusão passa para o lembrete que fica');
ok(new Set(r.ir.items.map(x => x.id)).size === 3, 'ids repetidos com conteúdo diferente são separados, sem perder o lembrete');
ok(r.ca.rules.length === 2 && r.ca.rules[0].id !== r.ca.rules[1].id, 'alertas personalizados: nenhum perdido, ids únicos');
ok(r.icsPref.a.on === true && !('t' in r.icsPref.a), 'horário fixo inválido volta ao padrão, interruptor preservado');
ok(legacy.ir.items.length === 4 && legacy.alerts.hypo === 'false', 'entrada não é alterada');
const r2 = A.amMigrate({ ...legacy, alerts: r.alerts, ir: r.ir, ca: r.ca, icsPref: r.icsPref });
ok(r2.changes.length === 0 && A.amSame(r2.alerts, r.alerts) && A.amSame(r2.ir, r.ir) && A.amSame(r2.ca, r.ca), 'idempotente: segunda passada não muda nada');
ok(A.amAlerts({ chInapp: true }, DEF, true).value.chInapp === true, 'escolha explícita de avisos na tela é respeitada');
ok(A.amSame({ a: 1, b: [1, 2] }, { b: [1, 2], a: 1 }), 'comparação independe da ordem das chaves');
process.exit(f ? 1 : 0);
