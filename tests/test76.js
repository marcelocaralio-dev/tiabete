// test76: pulos de insulina pertencem somente ao dia em que foram marcados.
const fs = require('fs'), vm = require('vm'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../src/extras.js'), 'utf8');
const start = src.indexOf('function insRoll()');
const end = src.indexOf('const INS_KIND', start);
if (start < 0 || end < 0) throw new Error('bloco de controle diário não encontrado');
const day = '2026-12-06';
const ctx = { S: { ins: { day, skip: {} } }, isoDate: () => day };
vm.createContext(ctx);
vm.runInContext(src.slice(start, end), ctx);
vm.runInContext(`
  setSkip('i:rapid@07:00', true);
  if (!skipped('i:rapid@07:00')) throw new Error('pulo do dia atual não foi reconhecido');
  S.ins.skipDay = '2026-12-05';
  if (skipped('i:rapid@07:00')) throw new Error('pulo de ontem continuou ativo hoje');
  S.ins.day = '2026-12-05';
  S.ins.skip = { 'i:rapid@07:00': 1 };
  S.ins.skipDay = '2026-12-05';
  if (!insRoll()) throw new Error('virada do dia não foi detectada');
  if (S.ins.skipDay !== '2026-12-06' || Object.keys(S.ins.skip).length) throw new Error('pulos antigos não foram limpos na virada');
  if (skipped('i:rapid@07:00')) throw new Error('pulo antigo ainda está ativo');
`, ctx);
console.log('ok    pulo só vale na data em que foi marcado; virada limpa o estado anterior');
