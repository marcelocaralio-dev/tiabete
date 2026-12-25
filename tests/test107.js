// test107: o card do Início usa a última basal do histórico, mesmo com o horário guardado (basalTs) desatualizado.
const vm = require('vm'), fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'extras.js'), 'utf8');
const pick = re => { const m = src.match(re); if (!m) throw new Error('não achei ' + re); return m[0]; };
const code = [/^const insIsBasal = .*$/m, /^function insBasalSync\(\).*$/m, /^function basalInfo\(\) \{[\s\S]*?^\}/m].map(pick).join('\n');
const H24 = 864e5, now = Date.now(), ontem = now - H24 - 1000, hoje = now - 5000;
const S = { plan: { insulin: [{ id: 'L', role: 'basal' }, { id: 'R', role: 'rapida' }] }, ins: {}, inslog: [] };
const ctx = vm.createContext({ S, H24, Date }); vm.runInContext(code, ctx);
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok     ' : 'FALHOU ') + m); if (!c) fail++; };
const run = (basalTs, log) => { S.ins.basalTs = basalTs; S.inslog = log; return vm.runInContext('basalInfo()', ctx); };
const old = { kind: 'basal', ts: ontem, insId: 'L' };
ok(run(ontem, [old, { kind: 'basal', ts: hoje, insId: 'L' }]).st === 'ok' && S.ins.basalTs === hoje, 'registro gravado por fora substitui o horário antigo');
ok(run(ontem, [old, { kind: 'extra', ts: hoje, insId: 'L' }]).st === 'ok', 'registro ligado à insulina basal conta mesmo com outro tipo');
ok(run(ontem, [old, { kind: 'fast', ts: hoje, insId: 'R' }]).st === 'over', 'insulina rápida não altera a basal');
ok(run(hoje, [old]).st === 'over', 'sem a dose de hoje (apagada ou movida), volta à anterior');
ok(run(ontem, []).st === 'over', 'sem histórico, mantém o horário antigo (legado)');
process.exit(fail ? 1 : 0);
