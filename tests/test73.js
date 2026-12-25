// test73: Central de lembretes do tratamento (etapa 2). Núcleo real (lembretes-core.js + insrem-core.js) e plan.js real em ambiente simulado.
process.removeAllListeners('warning');
const vm = require('vm'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), rd = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FALHOU:', m); } };
const L = require('../src/logic.js'), J = JSON.stringify, cp = x => JSON.parse(J(x));
const ctx = vm.createContext({ ...L, module: { exports: {} }, console });
const C = {}; for (const f of ['alertstate-core.js', 'insrem-core.js', 'lembretes-core.js']) { ctx.module.exports = {}; vm.runInContext(rd('src/' + f), ctx); Object.assign(C, ctx.module.exports); }
const NOW = new Date(2026, 11, 3, 10, 0).getTime(); /* quinta-feira 03/12/2026 10:00 */
const ins = (id, name, role, times, o = {}) => ({ id, name, role, times, days: [], off: [], dose: o.dose || '', notes: '', alarm: false, paused: false, sug: false, gate: null, guess: [], cat: '', ...o });
const mkPlan = () => ({ types: ['insulina', 'remedios', 'bomba'],
  insulin: [ins('b1', 'Glargina U100', 'basal', ['22:00'], { dose: '20 Ui' }), ins('r1', 'Lispro', 'rapida', ['07:00', '12:00', '19:00']), ins('m1', 'NPH + Regular 70/30', 'mista', ['08:00']), ins('p1', 'Asparte', 'rapida', ['10:00'], { paused: true }), ins('s1', 'Regular', 'rapida', ['13:00'], { sug: true }), ins('g1', 'Degludeca', 'basal', ['21:00'], { guess: ['21:00'] })],
  meds: [ins('d1', 'Metformina', 'oral', ['08:00', '20:00'], { dose: '1 comprimido', days: [1, 2, 3, 4, 5] }), ins('d2', 'Pioglitazona', 'oral', [])],
  checks: [ins('c1', 'Glicemia em jejum', '', ['06:45']), ins('c2', 'Glicemia ao deitar', '', ['22:30'])],
  pump: { model: 'Omnipod', notes: '', siteDays: 3, lastChange: '2026-12-01', siteTime: '08:00', alarm: false } });
const mkIr = () => ({ v: 1, on: true, adopted: [], tz: '', state: {}, items: [] });
const model = (plan, ir, cfg) => C.lcModel(plan, ir || mkIr(), { plan: true, ...(cfg || {}) }, NOW);
const grp = (m, k) => m.groups.find(g => g.k === k);

/* 1. grupos e itens: só o que está cadastrado */
let plan = mkPlan(), m = model(plan);
ok(m.groups.map(g => g.k).join() === 'basal,rapida,outra,med,medicao,bomba', 'seis grupos na ordem pedida');
ok(grp(m, 'basal').items.map(i => i.name).join('|') === 'Glargina U100|Degludeca', 'basal: só as insulinas basais cadastradas');
ok(grp(m, 'rapida').items.length === 3 && grp(m, 'outra').items.map(i => i.name).join() === 'NPH + Regular 70/30', 'rápidas e outros tipos separados');
ok(grp(m, 'med').items.length === 2 && grp(m, 'medicao').items.length === 2 && grp(m, 'bomba').items.length === 1, 'medicamentos, medições e bomba');
const lisp = grp(m, 'rapida').items.find(i => i.id === 'r1'); ok(lisp.rows.map(r => r.time).join() === '07:00,12:00,19:00', 'vários horários do mesmo item, um por linha e em ordem');
ok(grp(m, 'rapida').items.find(i => i.id === 'p1').rows.length === 0 && grp(m, 'rapida').items.find(i => i.id === 'p1').state === 'paused', 'insulina suspensa: sem linha de aviso');
ok(grp(m, 'rapida').items.find(i => i.id === 's1').rows.length === 0 && grp(m, 'rapida').items.find(i => i.id === 's1').state === 'confirm', 'item a confirmar: sem linha de aviso');
const g1 = grp(m, 'basal').items.find(i => i.id === 'g1'); ok(g1.rows.length === 0 && g1.tbd.join() === '21:00', 'horário a confirmar não vira lembrete e não é inventado');
ok(grp(m, 'med').items.find(i => i.id === 'd2').state === 'notimes' && grp(m, 'med').items.find(i => i.id === 'd2').rows.length === 0, 'item sem horário: sem controle vazio');
ok(m.rows === 10, 'total de linhas = horários reais cadastrados (10: basal 1, rápida 3, mista 1, remédio 2, medições 2, bomba 1)');
const allRows = m.groups.flatMap(g => g.items.flatMap(i => i.rows)); ok(new Set(allRows.map(r => r.id)).size === allRows.length, 'nenhuma linha duplicada');
ok(m.ring === 0 && m.on === 0, 'nada vem ligado por conta própria');
const e = model({ types: [], insulin: [], meds: [], checks: [], pump: {} }); ok(e.items === 0 && e.rows === 0 && e.groups.every(g => !g.items.length), 'sem cadastro: nenhum item, nenhuma linha');
ok(model({ types: ['insulina', 'remedios'], insulin: [], meds: [], checks: [] }).groups.find(g => g.k === 'bomba').items.length === 0, 'sem bomba: grupo da bomba vazio');

/* 2. ligar e desligar sem mexer no tratamento */
const treat = p => J({ i: p.insulin.map(x => [x.id, x.name, x.dose, x.role, x.times, x.days, x.paused, x.sug]), m: p.meds.map(x => [x.id, x.name, x.dose, x.times, x.days]), c: p.checks.map(x => [x.id, x.name, x.times, x.days]), pump: [p.pump.siteDays, p.pump.lastChange, p.pump.model] });
const T0 = treat(plan), ir0 = mkIr();
ok(C.lcSetRow(plan, ir0, 'r1', 'pl', '12:00', true) === true, 'ligar um horário muda algo');
m = model(plan, ir0); let rows = grp(m, 'rapida').items.find(i => i.id === 'r1').rows;
ok(rows.find(r => r.time === '12:00').switchOn && rows.find(r => r.time === '12:00').ring && !rows.find(r => r.time === '07:00').switchOn && !rows.find(r => r.time === '19:00').switchOn, 'ligar 12:00 não liga 07:00 nem 19:00');
ok(grp(m, 'rapida').items.find(i => i.id === 'r1').next > NOW, 'próximo aviso calculado só do horário ligado');
C.lcSetRow(plan, ir0, 'r1', 'pl', '19:00', true); C.lcSetRow(plan, ir0, 'r1', 'pl', '12:00', false);
rows = grp(model(plan, ir0), 'rapida').items.find(i => i.id === 'r1').rows; ok(J(rows.map(r => r.switchOn)) === '[false,false,true]', 'desligar um horário deixa os demais como estavam');
ok(C.lcSetItem(plan, ir0, 'r1', true) && grp(model(plan, ir0), 'rapida').items.find(i => i.id === 'r1').rows.every(r => r.ring), 'ligar o item liga todos os horários dele');
ok(C.lcSetItem(plan, ir0, 'r1', false) && grp(model(plan, ir0), 'rapida').items.find(i => i.id === 'r1').rows.every(r => !r.switchOn && !r.ring), 'desligar o item desliga todos');
ok(C.lcSetRow(plan, ir0, 'zzz', 'pl', '08:00', true) === false, 'item inexistente: nada acontece');
ok(treat(plan) === T0, 'alterar avisos não muda nome, dose, horário, dias, suspensão nem bomba');
const pm = cp(plan); pm.pump.alarm = true; ok(model(pm).groups.find(g => g.k === 'bomba').items[0].rows[0].ring === true, 'bomba: chave do aviso liga a linha');
ok(model(plan, ir0, { plan: false }).ring === 0, 'chave geral desligada: nada toca');
let pOn = cp(plan); C.lcSetItem(pOn, ir0, 'd1', true); const mOff = model(pOn, ir0, { plan: false }); ok(mOff.on === 2 && mOff.ring === 0 && grp(mOff, 'med').items[0].rows[0].why === 'masterPlan', 'chave geral desligada: linha ligada avisa que não toca');

/* 3. dias do aviso: preferência separada, só restringe, nunca silencia sem querer */
const d1 = plan.meds[0];
ok(C.lcRemDays(d1, '08:00', {}).join() === '1,2,3,4,5', 'sem preferência: vale o dia do tratamento');
let r1 = C.lcSetDays({}, d1, '08:00', [1, 3, 5]); ok(r1.ok && J(r1.rp) === J({ 'd1@08:00': { days: [1, 3, 5] } }), 'dias do aviso gravados à parte');
ok(C.lcRemDays(d1, '08:00', r1.rp).join() === '1,3,5' && C.lcRemDays(d1, '20:00', r1.rp).join() === '1,2,3,4,5', 'preferência vale só para aquele horário');
ok(C.lcSetDays({}, d1, '08:00', [0, 6]).ok === false, 'dias fora do tratamento não valem (nenhum dia restante: recusa)');
ok(C.lcSetDays(r1.rp, d1, '08:00', [1, 2, 3, 4, 5]).rp['d1@08:00'] === undefined, 'voltar a todos os dias do tratamento apaga a preferência');
ok(C.lcRemDays(d1, '08:00', { 'd1@08:00': { days: [0, 6] } }).join() === '1,2,3,4,5', 'preferência sem dia em comum não silencia: vale o tratamento');
ok(C.lcRemDays(plan.checks[0], '06:45', { 'c1@06:45': { days: [0, 1, 2, 3, 4, 5, 6] } }).length === 0, 'sete dias = todos (convenção do app)');
ok(treat(plan) === T0, 'dias do aviso não alteram o tratamento');
let pr = C.lcPruneRp({ 'd1@08:00': { days: [1] }, 'd1@07:11': { days: [1] }, 'xx@08:00': { days: [1] } }, plan); ok(J(pr.rp) === J({ 'd1@08:00': { days: [1] } }) && pr.changed, 'preferência de horário que saiu do tratamento é limpa');
const mDays = model(plan, ir0, { rp: r1.rp }); ok(grp(mDays, 'med').items[0].rows.find(r => r.time === '08:00').daysTxt === 'seg, qua, sex', 'dias aparecem na linha');

/* 4. lembretes de insulina com confirmação: mesma lista, sem duplicar horário */
let ir = mkIr(); ir.items = [C.irItem({ id: 'x1', itemId: 'r1', type: 'rapida', meal: 'almoco', time: '12:00', src: '12:00', days: [1, 2, 3], on: true, name: 'Lispro' }, () => 'zz'), C.irItem({ id: 'x2', itemId: 'b1', type: 'basal', time: '22:00', src: '22:00', on: false, name: 'Glargina U100' }, () => 'zy')];
const pl4 = mkPlan(); C.lcSetItem(pl4, ir, 'r1', true); C.lcSetItem(pl4, ir, 'b1', false);
m = model(pl4, ir); rows = grp(m, 'rapida').items.find(i => i.id === 'r1').rows;
ok(rows.length === 3 && rows.filter(r => r.time === '12:00').length === 1 && rows.find(r => r.time === '12:00').src === 'ir', 'horário com lembrete de insulina aparece uma vez (o lembrete responde por ele)');
ok(rows.find(r => r.time === '12:00').daysTxt === 'seg, ter, qua' && rows.find(r => r.time === '12:00').ring, 'dias e estado do lembrete de insulina aparecem na mesma lista');
ok(grp(m, 'basal').items.find(i => i.id === 'b1').rows[0].switchOn === false && grp(m, 'basal').items.find(i => i.id === 'b1').rows[0].src === 'ir', 'basal com lembrete desligado: linha desligada');
{ const keys = m.groups.flatMap(g => g.items.flatMap(i => i.rows.map(r => i => i))).length; const ids = m.groups.flatMap(g => g.items.flatMap(i => i.rows.map(r => r.itemId + '@' + r.time))); ok(new Set(ids).size === ids.length, 'um horário, uma linha: sem duplicidade entre lembrete de insulina e alarme do tratamento'); }
/* ligar a basal (alarme do item desligado) não liga as outras linhas do item */
{ const p = mkPlan(), i2 = mkIr(); p.insulin[1].times = ['07:00', '12:00']; i2.items = [C.irItem({ id: 'y1', itemId: 'r1', type: 'rapida', meal: 'cafe', time: '07:00', src: '07:00', on: true, name: 'Lispro' }, () => 'q'), C.irItem({ id: 'y2', itemId: 'r1', type: 'rapida', meal: 'almoco', time: '12:00', src: '12:00', on: true, name: 'Lispro' }, () => 'w')];
  let rr = grp(model(p, i2), 'rapida').items.find(i => i.id === 'r1').rows; ok(rr.every(r => !r.switchOn && !r.ring), 'alarme do item desligado: linhas de lembrete aparecem desligadas (sem ir a Meu tratamento para entender)');
  ok(C.lcSetRow(p, i2, 'r1', 'ir', 'y2', true), 'ligar 12:00 pela central');
  rr = grp(model(p, i2), 'rapida').items.find(i => i.id === 'r1').rows; ok(rr.find(r => r.time === '12:00').ring && !rr.find(r => r.time === '07:00').switchOn && !rr.find(r => r.time === '07:00').ring, 'ligar um não liga o outro (alarme do tratamento e lembrete ficam coerentes)');
  ok(p.insulin[1].alarm === true && p.insulin[1].off.includes('07:00') && !p.insulin[1].off.includes('12:00'), 'só campos de aviso foram usados (alarme e horários desligados)');
  C.lcSetRow(p, i2, 'r1', 'ir', 'y1', true); ok(grp(model(p, i2), 'rapida').items.find(i => i.id === 'r1').rows.every(r => r.ring), 'ligar o segundo: os dois tocam');
  C.lcSetRow(p, i2, 'r1', 'ir', 'y2', false); rr = grp(model(p, i2), 'rapida').items.find(i => i.id === 'r1').rows; ok(!rr.find(r => r.time === '12:00').switchOn && rr.find(r => r.time === '07:00').ring, 'desligar um mantém o outro');
  ok(treat(p) === treat(Object.assign(mkPlan(), { insulin: mkPlan().insulin.map((x, k) => k === 1 ? { ...x, times: ['07:00', '12:00'] } : x) })), 'tratamento intacto'); }
/* lembrete sem insulina no tratamento: fora da lista; horário que mudou: aparece travado */
{ const p = mkPlan(), i3 = mkIr(); i3.items = [C.irItem({ id: 'o1', itemId: 'sumiu', type: 'basal', time: '21:00', src: '21:00', on: false, name: 'Antiga', flag: 'removed' }, () => 'e'), C.irItem({ id: 'o2', itemId: 'b1', type: 'basal', time: '20:00', src: '20:00', on: false, flag: 'timegone', name: 'Glargina U100' }, () => 'f')];
  const mm = model(p, i3); ok(!mm.groups.some(g => g.items.some(i => i.id.startsWith('orphan:') || i.rows.some(r => r.ref === 'o1'))) && i3.items.length === 2, 'lembrete sem insulina no tratamento: não aparece (e não é apagado)');
  const tg = grp(mm, 'basal').items.find(i => i.id === 'b1').rows.find(r => r.ref === 'o2'); ok(tg && tg.locked && tg.why === 'timegone', 'horário mudou no tratamento: linha pede atualização');
  ok(C.lcSetRow(p, i3, 'b1', 'ir', 'o2', true) === false, 'lembrete com pendência não liga por interruptor'); }

/* 5. persistência e atualização quando o tratamento muda */
const saved = { plan: cp(plan), ir: cp(ir), alerts: { rp: r1.rp } };
const back = C.lcModel(saved.plan, C.irClean(saved.ir), { plan: true, rp: saved.alerts.rp }, NOW), orig = C.lcModel(plan, C.irClean(ir), { plan: true, rp: r1.rp }, NOW);
ok(J(back) === J(orig), 'depois de gravar e reabrir (JSON), a central mostra o mesmo');
{ const p = cp(plan); p.meds[0].times = ['09:00', '20:00']; const mm = model(p, ir0, { rp: r1.rp }), rs = grp(mm, 'med').items[0].rows; ok(rs.map(r => r.time).join() === '09:00,20:00', 'mudou o horário no tratamento: a lista acompanha, sem horário antigo nem duplicado'); ok(C.lcPruneRp(r1.rp, p).changed && !Object.keys(C.lcPruneRp(r1.rp, p).rp).length, 'preferência do horário antigo é descartada'); }
{ const p = cp(plan); p.meds = p.meds.filter(x => x.id !== 'd1'); ok(grp(model(p, ir0), 'med').items.map(i => i.id).join() === 'd2', 'item removido do tratamento some da lista'); }
{ const p = cp(plan); p.types = p.types.filter(t => t !== 'remedios'); ok(grp(model(p, ir0), 'med').items.every(i => i.state === 'typeoff' || i.state === 'notimes') && grp(model(p, ir0), 'med').rows === 0, 'tipo de tratamento desmarcado: sem linhas de aviso'); }

/* 6. plan.js real: a central e o motor existente enxergam as mesmas ocorrências */
const store = { S: { plan: null, alerts: { plan: true, rp: {} }, ir: ir0, inslog: [], records: [], remOff: {}, route: 'x' }, uid: () => 'u' + Math.random().toString(36).slice(2, 8), document: { addEventListener() {} }, setInterval: () => 0, console, Store: { put: async () => { }, all: async () => [] }, alCfg: () => ({ plan: true, plQuiet: false, quiet: false, qFrom: '22:00', qTo: '07:00', rp: store.S.alerts.rp }), irCoversTime: (id, t) => store.S.ir.items.some(r => r.itemId === id && (r.src || r.time) === t), fU: x => x };
const ctx2 = vm.createContext({ ...L, ...store, ...C, module: { exports: {} } });
vm.runInContext(rd('src/plan.js') + '\nthis.P = { plCollect, planAlarms, plOccStatus, plClean };', ctx2);
const P = ctx2.P;
{ const p = P.plClean(cp(plan)); store.S.plan = p; store.S.ir = mkIr(); C.lcSetItem(p, store.S.ir, 'r1', true); C.lcSetItem(p, store.S.ir, 'd1', true); C.lcSetItem(p, store.S.ir, 'c1', true);
  const mm = C.lcModel(p, store.S.ir, { plan: true, rp: {} }, NOW), mine = mm.groups.flatMap(g => g.items.flatMap(i => i.rows.filter(r => r.ring && r.src === 'pl').map(r => r.itemId + '@' + r.time))).sort().join();
  ok(mine === P.plCollect(false).map(a => a.key).sort().join() && mine.length > 0, 'linhas ativas da central = o que o motor de lembretes do tratamento agenda (mesmas chaves)');
  ok(new Set(P.plCollect(false).map(a => a.key)).size === P.plCollect(false).length, 'o motor não gera chave repetida');
  store.S.alerts.rp = { 'd1@08:00': { days: [1, 3] } };
  const a8 = P.plCollect(false).find(a => a.key === 'd1@08:00'), a20 = P.plCollect(false).find(a => a.key === 'd1@20:00'); ok(a8.days.join() === '1,3' && a20.days.join() === '1,2,3,4,5', 'o motor respeita os dias do aviso (e só o horário escolhido)');
  const dayOf = dow => { for (let i = 0; i < 7; i++) { const d = new Date(2026, 11, 7 + i); if (d.getDay() === dow) return L.isoDate(d); } };
  const dTue = dayOf(2), dWed = dayOf(3);
  ok(!P.planAlarms(dTue).some(a => a.key === 'd1@08:00') && P.planAlarms(dWed).some(a => a.key === 'd1@08:00') && P.planAlarms(dTue).some(a => a.key === 'd1@20:00'), 'terça sem aviso das 08:00 (escolha), quarta com; o outro horário segue o tratamento');
  ok(P.plOccStatus('pl:' + dTue + '|d1@08:00', NOW).st === 'cancelado' && P.plOccStatus('pl:' + dTue + '|d1@08:00', NOW).why === 'dia', 'ocorrência de um dia desmarcado fica cancelada na bolha');
  ok(P.plOccStatus('pl:' + dWed + '|d1@08:00', mkTs0(dWed, '07:00')).st === 'programado', 'ocorrência de dia marcado segue programada');
  store.S.alerts.rp = {}; C.lcSetItem(p, store.S.ir, 'd1', false); ok(!P.plCollect(false).some(a => a.itemId === 'd1'), 'desligar o item cancela os avisos dele no motor');
  ok(treat(p) === treat(P.plClean(cp(plan))), 'depois de ligar, desligar e restringir dias, o tratamento segue idêntico'); }
function mkTs0(day, t) { return L.mkTs(day, t); }
console.log(fail ? `test73: ${fail} falha(s) em ${n}` : `test73: ${n} verificações OK`); process.exit(fail ? 1 : 0);
