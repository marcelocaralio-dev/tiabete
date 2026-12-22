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
const basalIr = { items: [{ id: 'r1', itemId: 'i1', type: 'basal', time: '14:30', days: [], on: true }], on: true, state: {}, adopted: [] };
const bz = C.arReconcile({ plan: { types: ['insulina'], insulin: [], meds: [], checks: [] }, ir: basalIr, pref: { _v: 2, basal: { on: true, t: '14:31' } }, cfg: {}, native: true, dflt: () => '' });
ok(bz.pref.basal.into === 'ir:r1' && C.arDailyActive(bz.pref, () => '', bz.plan, bz.ir).length === 0, 'basal 14:30 × diário 14:31: um alerta');
const two = { ...plan(['12:00'], 'Glicemia antes do almoço'), checks: [item(['12:00'], 'Glicemia antes do almoço'), { ...item(['12:00'], 'Glicemia depois do almoço'), id: 'c2' }] };
const t2 = run(two, { _v: 2, almoco: { on: true, t: '12:00' } }), m2 = model(t2.plan, t2.pref);
ok(m2.all.filter(a => a.group === 'med' && a.time === '12:00').length === 2 && !m2.byId['rem:almoco'], 'antes e depois do almoço no mesmo horário: dois eventos');
const part = plan(['06:50']); part.checks[0].days = [1, 2, 3, 4, 5];
const pd = run(part, { _v: 2, jejum: { on: true, t: '07:00' } });
ok(pd.pref.jejum.into && pd.cfgPatch.ch['plan:c1@06:50'].d.join() === '0,6' && part.checks[0].days.length === 5, 'dias diferentes: cobertura mantida sem alterar o tratamento');
const old = run(plan(['06:50']), { _v: 2, jejum: { on: true, t: '07:00' } }), re = run(old.plan, old.pref, { ch: old.cfgPatch.ch || {}, slots: old.cfgPatch.slots });
ok(!re.dirty.pref && !re.dirty.cfg && !re.dirty.plan, 'segunda migração não altera nada');
console.log(`${n - bad}/${n} ok`); process.exit(bad ? 1 : 0);
