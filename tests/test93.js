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
const diff = run(plan(['06:55']), daily('08:20'));
ok(count(model(diff.plan, diff.pref)) === 2, '3. 06:55 e 08:20 permanecem separados');
const legacy = run(plan(['06:55']), { _v: 2, jejum: { on: false, t: '08:20', into: 'pl:c1@06:55', was: true } });
ok(legacy.pref.jejum.on === true && !legacy.pref.jejum.into, 'junção antiga entre horários diferentes é desfeita');
ok(!C.arPlanYields({ sec: 'Medição', label: 'Glicemia depois do almoço', time: '12:00', days: [1] }, [{ k: 'almoco', t: '12:00' }]), '2. antes × depois no mesmo horário: os dois ficam');
ok(C.arChGet({}, 'plan:x').b && C.arChGet({}, 'plan:x').p && !C.arChGet({}, 'post:fast').b, 'padrões preservam o comportamento anterior');
for (const [b, p] of [[1, 0], [0, 1], [1, 1], [0, 0]]) { const c = C.arChGet({ ch: C.arChSet({}, 'k', { b, p }) }, 'k'); ok(c.b === !!b && c.p === !!p, `6–9. bolha=${b} celular=${p} independentes`); }
console.log(`${n - bad}/${n} ok`); process.exit(bad ? 1 : 0);
