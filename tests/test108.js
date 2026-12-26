// test108: virada do dia. Pulo de ontem não volta, dose concluída depois da meia-noite não marca o dia seguinte.
const vm = require('vm'), fs = require('fs'), path = require('path');
const rd = f => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'), ex = rd('extras.js');
const L = require('../src/logic.js');
const pick = (re, req = true) => { const m = ex.match(re); if (!m && req) throw new Error('não achei ' + re); return m ? m[0] : ''; };
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok     ' : 'FALHOU ') + m); if (!c) fail++; };
const day = n => L.isoDate(new Date(Date.now() + n * 864e5)), HOJE = day(0), ONTEM = day(-1);
const S = { plan: { insulin: [{ id: 'A', times: ['23:50'] }, { id: 'B', times: ['08:00'] }] }, ins: {}, inslog: [] };
const ctx = vm.createContext({ ...L, S });
vm.runInContext([/^function insSkipArchive[\s\S]*?^\}/m, /^function insRoll\(\) \{[\s\S]*?^\}/m, /^const skipped = .*$/m, /^const setSkip = [\s\S]*?^\};/m, /^const insIsBasal = .*$/m, /^function insBasalSync\(\).*$/m, /^function insSync\(\).*$/m,
  /^const todayLog = .*$/m, /^function insSkippedAt[\s\S]*?^\}/m].map(r => pick(r)).join('\n'), ctx);
const q = e => vm.runInContext(e, ctx);
S.ins = { day: ONTEM, skipDay: ONTEM, skip: { 'i:A@23:50': 1 } };
q('insSync()'); q("setSkip('i:B@08:00', true)");
ok(!q("skipped('i:A@23:50')") && q("skipped('i:B@08:00')"), 'pular uma dose hoje não ressuscita o pulo de ontem');
ok(q(`insSkippedAt('A', '23:50', '${ONTEM}')`) && !q(`insSkippedAt('A', '23:50', '${HOJE}')`), 'o pulo de ontem continua valendo só para a ocorrência de ontem');
S.ins = { day: ONTEM, skipDay: ONTEM, skip: { 'i:A@23:50': 1 } };
q("setSkip('i:B@08:00', true)");
ok(!q("skipped('i:A@23:50')"), 'app aberto na virada: idem sem recarregar');
const T = require('../src/tratamento-core.js'), mk = (d, t) => new Date(d + 'T' + t + ':00').getTime();
const it = { id: 'A' }, slots = [{ key: 'i:A@23:50', it, time: '23:50', kind: 'basal' }];
const as = occ => T.trAssign(slots, HOJE, [{ id: 'x', kind: 'basal', insId: 'A', date: HOJE, ts: mk(HOJE, '00:05'), occ }], mk)['i:A@23:50'].length;
ok(as(`pl:${ONTEM}|A@23:50`) === 0, 'dose de ontem concluída após a meia-noite não marca o cartão de hoje');
ok(as(`pl:${HOJE}|A@23:50`) === 1 && as(undefined) === 1, 'registro do próprio dia continua marcando');
const early = [{ id: 'y', kind: 'basal', insId: 'A', date: ONTEM, ts: mk(ONTEM, '23:55'), occ: `pl:${HOJE}|A@00:10` }];
ok(T.trAssign([{ key: 'k', it, time: '00:10', kind: 'basal' }], HOJE, early, mk).k.length === 1, 'dose de 00:10 confirmada antes da meia-noite conta no dia dela');
process.exit(fail ? 1 : 0);
