// test93: deduplicação, canais por alerta e preservação da repetição (núcleo real)
const vm = require('vm'), fs = require('fs'), path = require('path'), L = require('../src/logic.js');
const ctx = vm.createContext({ ...L, module: { exports: {} }, console }), C = {};
for (const f of ['alertstate-core.js', 'insrem-core.js', 'lembretes-core.js', 'alertreg-core.js']) { ctx.module.exports = {}; vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'), ctx); Object.assign(C, ctx.module.exports); }
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) bad++; console.log((c ? 'ok: ' : 'FALHOU: ') + m); };
const item = (times, name = 'Glicemia em jejum') => ({ id: 'c1', name, role: '', times, days: [], off: [], alarm: true, paused: false, sug: false, gate: null });
const plan = (t, name) => ({ types: ['insulina'], insulin: [], meds: [], checks: [item(t, name)] });
const ir = { items: [], on: true, state: {}, adopted: [] };
const run = (p, pref, cfg = {}) => C.arReconcile({ plan: p, ir, pref, cfg, native: true, dflt: () => '' });
const model = (p, pref, cfg) => C.arModel({ plan: p, ir, pref, cfg: cfg || {}, ca: { rules: [] }, dflt: () => '', persist: {} });
const daily = t => ({ _v: 2, jejum: { on: true, t } }), count = m => m.all.filter(a => /jejum/i.test(a.title) && a.src !== 'post').length;
let r = run(plan(['06:55']), daily('06:55'), { ch: { 'rem:jejum': { r: 10, b: 1 } } });
ok(count(model(r.plan, r.pref)) === 1, '1. mesmo evento em duas origens: um alerta');
ok(r.cfgPatch.ch['plan:c1@06:55'].r === 10 && !r.cfgPatch.ch['rem:jejum'], '13. intervalo vai para o novo dono, sem cópia sobrando');
let cfg = { ch: r.cfgPatch.ch, slots: r.cfgPatch.slots };
const again = run(r.plan, r.pref, cfg); ok(!again.dirty.pref && !again.dirty.cfg, 'migração idempotente');
const moved = run(plan(['07:30']), r.pref, cfg);
ok(count(model(moved.plan, moved.pref)) === 1, '4. mudar o horário do dono não cria outro cadastro');
ok(moved.cfgPatch.ch['plan:c1@07:30'].r === 10 && !moved.cfgPatch.ch['plan:c1@06:55'], '14. intervalo preservado após mudar o horário');
ok(C.arDailyActive(moved.pref, () => '', moved.plan, ir).length === 0, '5. o absorvido não volta a agendar');
const gone = run({ types: ['insulina'], insulin: [], meds: [], checks: [] }, r.pref, cfg);
ok(gone.cfgPatch.ch['rem:jejum'].r === 10 && gone.pref.jejum.on === true, 'dono removido: preferência volta ao alerta independente');
ok(!C.arPlanYields({ sec: 'Medição', label: 'Glicemia depois do almoço', time: '12:00', days: [1] }, [{ k: 'almoco', t: '12:00' }]), '2. antes × depois no mesmo horário: os dois ficam');
ok(C.arChGet({}, 'plan:x').b && C.arChGet({}, 'plan:x').p && !C.arChGet({}, 'post:fast').b, 'padrões preservam o comportamento anterior');
for (const [b, p] of [[1, 0], [0, 1], [1, 1], [0, 0]]) { const c = C.arChGet({ ch: C.arChSet({}, 'k', { b, p }) }, 'k'); ok(c.b === !!b && c.p === !!p, `6–9. bolha=${b} celular=${p} independentes`); }
/* os quatro casos das capturas: horários diferentes, um só alerta */
for (const [k, name, own, t] of [['jejum', 'Glicemia em jejum', '06:50', '07:00'], ['almoco', 'Glicemia pré prandial do almoço', '11:50', '11:45'], ['jantar', 'Glicemia pré prandial do jantar', '18:50', '18:00']]) {
  const x = run(plan([own], name), { _v: 2, [k]: { on: true, t } }, { ch: { ['rem:' + k]: { r: 5, b: 0, p: 1 } } }), m = model(x.plan, x.pref);
  ok(m.all.filter(a => a.group === 'med' && a.time === own).length === 1 && !m.byId['rem:' + k] && C.arDailyActive(x.pref, () => '', x.plan, ir).length === 0, `${name} ${own} × diário ${t}: um alerta e um agendamento`);
  const c = x.cfgPatch.ch['plan:c1@' + own]; ok(c.r === 5 && c.b === 0 && c.p === 1, k + ': repetição e canais transferidos');
}
/* o lembrete de insulina só vale se a insulina dele existir em Meu tratamento (sem horário próprio aqui, para não criar outro candidato) */
const basalPlan = id => ({ types: ['insulina'], insulin: [{ id, name: 'Glargina', role: 'basal', times: [], days: [], off: [], alarm: true, paused: false, sug: false }], meds: [], checks: [] });
const basalIr = { items: [{ id: 'r1', itemId: 'i1', type: 'basal', time: '14:30', days: [], on: true }], on: true, state: {}, adopted: [] };
const bz = C.arReconcile({ plan: basalPlan('i1'), ir: basalIr, pref: { _v: 2, basal: { on: true, t: '14:31' } }, cfg: {}, native: true, dflt: () => '' });
ok(bz.pref.basal.into === 'ir:r1' && C.arDailyActive(bz.pref, () => '', bz.plan, bz.ir).length === 0, 'basal 14:30 × diário 14:31: um alerta');
const two = { ...plan(['12:00'], 'Glicemia antes do almoço'), checks: [item(['12:00'], 'Glicemia antes do almoço'), { ...item(['12:00'], 'Glicemia depois do almoço'), id: 'c2' }] };
const t2 = run(two, { _v: 2, almoco: { on: true, t: '12:00' } }), m2 = model(t2.plan, t2.pref);
ok(m2.all.filter(a => a.group === 'med' && a.time === '12:00').length === 2 && !m2.byId['rem:almoco'], 'antes e depois do almoço no mesmo horário: dois eventos');
const part = plan(['06:50']); part.checks[0].days = [1, 2, 3, 4, 5];
const pd = run(part, { _v: 2, jejum: { on: true, t: '07:00' } });
ok(pd.pref.jejum.into && pd.cfgPatch.ch['plan:c1@06:50'].d.join() === '0,6' && part.checks[0].days.length === 5, 'dias diferentes: cobertura mantida sem alterar o tratamento');
const old = run(plan(['06:50']), { _v: 2, jejum: { on: true, t: '07:00' } }), re = run(old.plan, old.pref, { ch: old.cfgPatch.ch || {}, slots: old.cfgPatch.slots });
ok(!re.dirty.pref && !re.dirty.cfg && !re.dirty.plan, 'segunda migração não altera nada');

/* ---------- ordenação determinística, dias e máscara do agendador ---------- */
const chk = (id, name, times, days) => ({ ...item(times, name), id, days: days || [] });
const withChecks = (...c) => ({ types: ['insulina'], insulin: [], meds: [], checks: c });
const ownerOf = (p, t = '07:00', link) => { const o = C.arDailyOwner('jejum', t, p, ir, link); return o && o.id; };
const perms = a => a.length < 2 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(r => [x, ...r]));
const sameAll = (list, want, t, link) => perms(list).every(l => ownerOf(withChecks(...l), t, link) === want);
ok(sameAll([chk('a', 'Glicemia em jejum', ['06:30']), chk('b', 'Glicemia em jejum', ['08:00'])], 'pl:a@06:30', '07:00'), '1/2. vários candidatos: o horário mais próximo vence, em qualquer ordem');
ok(sameAll([chk('b', 'Glicemia em jejum', ['06:30']), chk('a', 'Glicemia em jejum', ['07:30'])], 'pl:a@07:30', '07:00') && ownerOf(withChecks(chk('b', 'Glicemia em jejum', ['06:30']), chk('a', 'Glicemia em jejum', ['07:30']))) === 'pl:a@07:30', '1. empate de distância: desempate pelo identificador, sempre o mesmo');
ok(sameAll([chk('a', 'Glicemia em jejum', ['06:30']), chk('b', 'Glicemia em jejum', ['07:10'])], 'pl:a@06:30', '07:00', { x: 1, item: 'a', at: '06:30' }), '2. o proprietário já vinculado é preservado mesmo que outro fique mais perto');
const irJ = { items: [{ id: 'r1', itemId: 'ib', type: 'basal', time: '14:30', days: [], on: true }], on: true, state: {}, adopted: [] };
const bs = { types: ['insulina'], insulin: [{ id: 'ip', name: 'Glargina', role: 'basal', times: ['14:30'], days: [], off: [], alarm: true, paused: false }], meds: [], checks: [] };
const o1 = C.arDailyOwner('basal', '14:30', bs, irJ), o2 = C.arDailyOwner('basal', '14:30', { ...bs, insulin: [...bs.insulin].reverse() }, irJ);
ok(o1 && o1.id === o2.id, 'origens diferentes com a mesma distância: resultado estável');
const cmp = [chk('a', 'Glicemia em jejum', ['06:00']), chk('b', 'Glicemia em jejum', ['06:00']), chk('c', 'Glicemia em jejum', ['08:00'])];
ok(perms(cmp).every(l => ownerOf(withChecks(...l), '07:00') === 'pl:a@06:00'), 'três candidatos, seis ordens: sempre o mesmo dono');

ok(C.arDayMask([]) === 127 && C.arDayMask([0, 1, 2, 3, 4, 5, 6]) === 127 && C.arDayMask([1, 3, 6]) === 74 && C.arDayMask([0]) === 1 && C.arDayMask(['6']) === 64, '9. máscara Android (domingo = bit 0; [] = todos)');
/* dias do dono: seg–sex; o diário (todos os dias) herda sáb e dom */
const wk = withChecks(chk('c1', 'Glicemia em jejum', ['06:50'], [1, 2, 3, 4, 5]));
const rw = run(wk, daily('07:00')), cfgW = { ch: rw.cfgPatch.ch, slots: rw.cfgPatch.slots };
ok(rw.cfgPatch.ch['plan:c1@06:50'].d.join() === '0,6' && rw.plan.checks[0].days.join() === '1,2,3,4,5', '4. herda sábado e domingo sem alterar os dias do tratamento');
const rowW = C.arModel({ plan: rw.plan, ir, pref: rw.pref, cfg: cfgW, ca: { rules: [] }, dflt: () => '', persist: {} }).byId['pl:c1@06:50'];
ok(rowW.daysTxt === 'todos os dias' && rowW.days.length === 0 && C.arDayMask(rowW.days) === 127, '8. dias exibidos = dias agendados (todos), máscara 127');
const again2 = run(rw.plan, rw.pref, cfgW);
ok(!again2.dirty.plan && !again2.dirty.ir && !again2.dirty.pref && !again2.dirty.cfg, '5. reconciliação repetida não muda nada');
/* o usuário restringe os dias herdados: só sábado; o resultado exibido e o enviado coincidem */
const cfgE = { ...cfgW, ch: { ...cfgW.ch, 'plan:c1@06:50': { ...cfgW.ch['plan:c1@06:50'], d: [6] } } };
const rowE = C.arModel({ plan: rw.plan, ir, pref: rw.pref, cfg: cfgE, ca: { rules: [] }, dflt: () => '', persist: {} }).byId['pl:c1@06:50'];
ok(rowE.days.join() === '1,2,3,4,5,6' && C.arDayMask(rowE.days) === 126, '3/8/9. dias por horário: seg–sáb, máscara 126');
ok(C.lcRemDays(rw.plan.checks[0], '06:50', {}, [6]).join() === '1,2,3,4,5,6' && C.lcRemDays(rw.plan.checks[0], '06:50', { 'c1@06:50': { days: [1, 3] } }, [6]).join() === '1,3,6', '3. override por horário + dias herdados somam, sem acrescentar outros');
const stay = run(rw.plan, rw.pref, cfgE); ok(!stay.cfgPatch.ch || stay.cfgPatch.ch['plan:c1@06:50'].d.join() === '6', 'a escolha do usuário sobre os dias herdados não é refeita');
const wk2 = withChecks(chk('c1', 'Glicemia em jejum', ['06:50'], [1, 2, 3, 4, 5, 6]));
const pr = run(wk2, rw.pref, cfgW); ok(pr.cfgPatch.ch['plan:c1@06:50'].d.join() === '0', 'dono passou a cobrir sábado: só o domingo continua herdado');
const gone2 = run(withChecks(), rw.pref, cfgW);
ok(gone2.pref.jejum.on === true && !gone2.pref.jejum.into && gone2.cfgPatch.ch['rem:jejum'] && gone2.cfgPatch.ch['rem:jejum'].d === undefined, '6. dono removido: lembrete diário independente, todos os dias, sem dias herdados sobrando');
/* insulina: dono com dias restritos; os dias originais voltam quando o dono some */
const irD = { items: [{ id: 'r1', itemId: 'ib', type: 'basal', time: '14:30', days: [1, 3, 5], on: true }], on: true, state: {}, adopted: [] };
const bi = C.arReconcile({ plan: basalPlan('ib'), ir: irD, pref: { _v: 2, basal: { on: true, t: '14:31' } }, cfg: {}, native: true, dflt: () => '' });
ok(bi.ir.items[0].days.length === 0 && bi.pref.basal.irDays.join() === '1,3,5', 'basal com dias restritos: cobertura completa, dias originais guardados');
const bk = C.arReconcile({ plan: basalPlan('ib'), ir: { ...bi.ir, items: [] }, pref: bi.pref, cfg: {}, native: true, dflt: () => '' });
ok(!bk.pref.basal.into && bk.pref.basal.on === true, 'basal: dono removido, lembrete independente');
const bk2 = C.arReconcile({ plan: basalPlan('ib'), ir: bi.ir, pref: { ...bi.pref, basal: { ...bi.pref.basal, into: 'ir:r9', ref: 'ir:r9' } }, cfg: {}, native: true, dflt: () => '' });
ok(bk2.pref.basal.into === 'ir:r1' && bk2.pref.basal.ref === 'ir:r1' && bk2.pref.basal.on === false, 'vínculo com dono inexistente é refeito para o dono válido do mesmo propósito, sem duplicar');

/* ---------- só dias herdados (tratamento seg–sex; sáb e dom herdados) ---------- */
const itW = rw.plan.checks[0];
ok(C.lcRemDays(itW, '06:50', {}, { d: [6], x: 1 }).join() === '6' && C.arDayMask(C.lcRemDays(itW, '06:50', {}, { d: [6], x: 1 })) === 64, '2/5/9. só sábado herdado: avisa apenas no sábado (máscara 64)');
ok(C.lcRemDays(itW, '06:50', {}, { d: [0, 6], x: 1 }).join() === '0,6' && C.lcRemDays(itW, '06:50', {}, { d: [0, 6] }).length === 0, '2. só herdados (x) × herdados somados aos do tratamento (todos os dias)');
ok(C.lcRemDays(itW, '06:50', {}, { d: [], x: 1 }).join() === '1,2,3,4,5' && C.lcRemDays(itW, '06:50', {}, { x: 1 }).join() === '1,2,3,4,5', 'x sem dias herdados não apaga o aviso: volta aos dias do tratamento');
ok(C.lcRemDays(itW, '06:50', { 'c1@06:50': { days: [1, 3] } }, { d: [6] }).join() === '1,3,6' && itW.days.join() === '1,2,3,4,5', '3/6. combinação própria + herdado; dias do tratamento intactos');
const modelOf = ch => C.arModel({ plan: rw.plan, ir, pref: rw.pref, cfg: { ch: { 'plan:c1@06:50': ch }, slots: cfgW.slots }, ca: { rules: [] }, dflt: () => '', persist: {} }).byId['pl:c1@06:50'];
ok(modelOf({ d: [6], x: 1 }).days.join() === '6' && modelOf({ d: [6], x: 1 }).daysTxt === 'sáb', '8. a lista mostra exatamente os dias que serão agendados');
const pv = run(rw.plan, rw.pref, { ch: { 'plan:c1@06:50': { d: [0, 6], x: 1 } }, slots: cfgW.slots });
ok(!pv.dirty.cfg, '10. idempotência: seleção salva não é refeita pela reconciliação');
const six = withChecks(chk('c1', 'Glicemia em jejum', ['06:50'], [1, 2, 3, 4, 5, 6])), p6 = run(six, rw.pref, { ch: { 'plan:c1@06:50': { d: [0, 6], x: 1 } }, slots: cfgW.slots });
ok(p6.cfgPatch.ch['plan:c1@06:50'].d.join() === '0' && p6.cfgPatch.ch['plan:c1@06:50'].x === 1, 'dono passou a cobrir sábado: sobra só o domingo herdado');
const all7 = withChecks(chk('c1', 'Glicemia em jejum', ['06:50'], [])), p7 = run(all7, rw.pref, { ch: { 'plan:c1@06:50': { d: [6], x: 1 } }, slots: cfgW.slots });
ok(!p7.cfgPatch.ch['plan:c1@06:50'] || (!p7.cfgPatch.ch['plan:c1@06:50'].d && !p7.cfgPatch.ch['plan:c1@06:50'].x), 'dono cobre todos os dias: dias herdados e "só herdados" desaparecem, sem deixar aviso vazio');
console.log(`${n - bad}/${n} ok`); process.exit(bad ? 1 : 0);
