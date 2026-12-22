// test90: registro central de alertas (0.50). Núcleo real: alertreg-core.js + lembretes-core.js + insrem-core.js em ambiente simulado.
process.removeAllListeners('warning');
const vm = require('vm'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), rd = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FALHOU:', m); } else console.log('ok:', m); };
const L = require('../src/logic.js'), J = JSON.stringify, cp = x => JSON.parse(J(x));
const ctx = vm.createContext({ ...L, module: { exports: {} }, console });
const C = {}; for (const f of ['alertstate-core.js', 'insrem-core.js', 'lembretes-core.js', 'alertreg-core.js']) { ctx.module.exports = {}; vm.runInContext(rd('src/' + f), ctx); Object.assign(C, ctx.module.exports); }
const NOW = new Date(2026, 11, 3, 10, 0).getTime();
const it = (id, name, role, times, o = {}) => ({ id, name, role, times, days: [], off: [], dose: '', notes: '', alarm: false, paused: false, sug: false, gate: null, guess: [], cat: '', ...o });
const mkPlan = () => ({ types: ['insulina'], insulin: [it('b1', 'Glargina', 'basal', ['22:00'], { alarm: true })], meds: [], checks: [it('c1', 'Glicemia em jejum', '', ['06:55'], { alarm: false }), it('c2', 'Glicemia depois do almoço', '', ['14:00'], { alarm: true }), it('c3', 'Glicemia antes do jantar', '', ['19:00'], { days: [1, 2, 3, 4, 5] })], pump: { model: '', siteDays: 3, lastChange: '', siteTime: '08:00', alarm: false } });
const mkIr = () => ({ v: 1, on: true, adopted: [], tz: '', state: {}, items: [] });
const dflt = k => ({ jejum: '07:00', almoco: '12:00', jantar: '19:00', deitar: '22:00', basal: '22:00' })[k];
const run = (o) => C.arReconcile({ plan: mkPlan(), ir: mkIr(), pref: {}, rem: null, cfg: {}, native: true, dflt, ...o });

/* 1. o exemplo do pedido: jejum do tratamento 06:55 × lembrete diário de jejum 07:00 */
const rem = { items: [{ k: 'jejum', t: '06:55', title: 'x' }, { k: 'almoco', t: '12:00', title: 'y' }], adv: 5 };
let r = run({ rem, pref: { jejum: { on: true, t: '06:55' }, almoco: { on: true, t: '12:00' } } });
ok(r.pref.jejum.into === 'pl:c1@06:55' && r.pref.jejum.on === false && r.pref.jejum.was === true, 'jejum diário absorvido pelo alerta do tratamento');
ok(r.plan.checks[0].alarm === true && !r.plan.checks[0].off.length, 'o "ligado" do diário passou para o alerta do tratamento (preferência preservada)');
ok(r.pref.almoco.on === true && !r.pref.almoco.into && r.pref.adv === 5, 'sem alerta equivalente no tratamento (só há "depois do almoço"): diário continua independente; antecedência migrada');
const rc = run({ rem, pref: { jejum: { on: true, t: '06:55' } }, cfg: { ch: { 'rem:jejum': { r: 5 } } } });
ok(rc.moves.length === 1 && rc.moves[0].from === 'rem:jejum' && rc.moves[0].to === 'plan:c1@06:55' && rc.cfgPatch.ch['plan:c1@06:55'].r === 5, 'repetição persistente acompanha o alerta dono');
/* 2. idempotência */
const r2 = C.arReconcile({ plan: r.plan, ir: r.ir, pref: r.pref, rem: null, cfg: {}, native: true, dflt });
ok(!r2.dirty.plan && !r2.dirty.ir && !r2.dirty.pref && !r2.moves.length && !r2.changes.length, 'segunda execução não muda nada (idempotente)');
/* 3. a entrada não é alterada */
const p0 = mkPlan(); C.arReconcile({ plan: p0, ir: mkIr(), pref: { jejum: { on: true } }, rem, cfg: {}, native: true, dflt }); ok(J(p0) === J(mkPlan()), 'dados de entrada intactos');
/* 4. dia parcial: um alerta só, sem perder dias */
let r3 = run({ pref: { jantar: { on: true, t: '19:00', _x: 1 } }, rem: { items: [{ k: 'jantar', t: '19:00' }], adv: 0 } });
ok(!!r3.pref.jantar.into && r3.pref.jantar.on === false && C.arDailyActive(r3.pref, dflt, r3.plan, r3.ir).length === 0 && (Object.values(r3.cfgPatch.ch || {})[0] || {}).d.join() === '0,6', 'jantar só seg-sex: um alerta, que passa a cobrir também sábado e domingo');
ok(C.arPlanYields({ sec: 'Medição', label: 'Glicemia antes do jantar', time: '19:00', days: [1, 2, 3, 4, 5] }, [{ k: 'jantar', t: '19:00' }]) === true, 'alarme parcial cede ao diário do mesmo acontecimento');
ok(C.arPlanYields({ sec: 'Medição', label: 'Glicemia antes do jantar', time: '19:00', days: [] }, [{ k: 'jantar', t: '19:00' }]) === false, 'alarme todos os dias não cede');
/* 5. "depois do almoço" nunca é o diário "antes do almoço" */
ok(C.arCheckPurpose('Glicemia depois do almoço') === '' && C.arCheckPurpose('Glicemia ao deitar') === 'deitar' && C.arCheckPurpose('Jejum') === 'jejum', 'propósito da medição');
/* 6. liberar: o alerta que cobria saiu */
const p4 = cp(r.plan); p4.checks = p4.checks.filter(c => c.id !== 'c1');
const r4 = C.arReconcile({ plan: p4, ir: r.ir, pref: r.pref, rem: null, cfg: {}, native: true, dflt });
ok(!r4.pref.jejum.into && r4.pref.jejum.on === true, 'alerta do tratamento removido: diário volta a ser independente e ligado');
/* 7. chaves gerais */
const p5 = mkPlan(), i5 = mkIr(); i5.on = false; i5.items = [{ id: 'x1', type: 'rapida', time: '08:00', on: true, days: [], itemId: 'b1', name: 'a' }];
const r5 = C.arReconcile({ plan: p5, ir: i5, pref: {}, rem: null, cfg: { plan: false }, native: true, dflt });
ok(r5.plan.insulin[0].alarm === false && r5.plan.checks[1].alarm === false && r5.cfgPatch.plan === true && r5.ir.on === true && r5.ir.items[0].on === false, 'chaves gerais desligadas viram alertas desligados um a um');
/* 8. modelo: sem ids duplicados, sem o mesmo acontecimento em duas categorias, deduplicação por lógica */
const mdl = C.arModel({ plan: r.plan, ir: r.ir, cfg: { plan: true, bMiss: true, bBasal: true, backup: true }, pref: r.pref, ca: { rules: [{ id: 'z1', name: 'Beber água', on: true }] }, now: NOW, dflt, persist: {}, caNext: () => 'x' });
ok(C.arDupIds(mdl).length === 0, 'nenhuma identificação duplicada');
ok(!mdl.byId['rem:jejum'] && !!mdl.byId['pl:c1@06:55'], 'jejum aparece uma vez só (no tratamento), não no diário');
ok(!!mdl.byId['rem:almoco'] && !!mdl.byId['ca:z1'] && !mdl.byId['cfg:bBasal'], 'diário independente listado; genérico de basal oculto porque a basal já tem alerta');
ok(mdl.groups.map(g => g.id).join() === 'med,ins,pos,pers,out', 'categorias na ordem esperada (sem Lembretes diários)');
/* 9. sem alerta no tratamento o diário aparece (modelo dinâmico, sem pref salvo) */
const m6 = C.arModel({ plan: { ...mkPlan(), checks: [] }, ir: mkIr(), cfg: {}, pref: {}, ca: { rules: [] }, now: NOW, dflt, persist: {} });
ok(['jejum', 'almoco', 'jantar', 'deitar'].every(k => m6.byId['rem:' + k]), 'diários listados quando nada do tratamento os cobre');
/* 10. cobertura de "depois da insulina" */
ok(C.arPostCovered(Date.UTC(2026, 0, 1, 15, 0), '2026-01-01', [{ sec: 'Medição', label: 'Glicemia depois do almoço', time: '12:00' }], () => Date.UTC(2026, 0, 1, 15, 0), 'lunch') === true, 'medição "depois" do tratamento cobre a de depois-da-insulina (mesmo minuto)');
console.log(n - fail + '/' + n + ' ok'); process.exit(fail ? 1 : 0);
