// test99: card de insulina do Histórico (identificação gravada, contexto, dose pendente).
const C = require('../src/inscard-core.js');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FALHOU:', m); } };
const plan = { insulin: [{ id: 'b', name: 'Glargina U100', brand: 'Basaglar', role: 'basal' }, { id: 'r', name: 'Lispro (Humalog)', role: 'rapida' }] };
const med = (r, fresh) => C.icIdentify(r, plan, fresh);
ok(med({ kind: 'basal' }, true).b === 'Basaglar', 'novo basal sem vínculo usa a única basal');
ok(!med({ kind: 'basal' }, false).n, 'antigo sem identificação não recebe nada');
ok(med({ kind: 'fast', insId: 'r', name: 'Lispro (Humalog)' }).b === 'Humalog', 'nome e marca separados');
ok(med({ kind: 'fast', insId: 'r', name: 'Regular' }).n === 'Regular' && !med({ kind: 'fast', insId: 'r', name: 'Regular' }).b, 'cadastro renomeado não troca o histórico');
const v = k => C.icView({ kind: k, med: { n: 'Lispro', b: 'Humalog' } });
ok(v('fast').ctxTxt === 'Jejum' && v('lunch').ctxTxt === 'Pré-prandial · Almoço' && v('dinner').ctxTxt === 'Pré-prandial · Jantar' && v('extra').ctxTxt === 'Dose extra', 'contexto pelo tipo registrado');
ok(['cafe', 'lanche'].every(c => C.icView({ kind: 'extra', ctx: c }).ctxTxt === C.IC_CTX[c]), 'contexto escolhido');
ok(C.icView({ kind: 'basal', med: {} }).type === 'Basal aplicada' && v('extra').type === 'Insulina rápida aplicada', 'tipos');
ok(C.icView({ kind: 'extra', name: 'NPH + Regular 70/30' }).type === 'Insulina aplicada', 'pré-misturada não é chamada de rápida');
ok(C.icView({ kind: 'lunch' }).pending && !C.icView({ kind: 'lunch', units: 8 }).pending, 'dose pendente');
ok(C.icSplit('Glargina U100 (Lantus, Basaglar)').n === 'Glargina U100 (Lantus, Basaglar)' && !C.icSplit('Minha (noite)').b, 'não inventa marca');
console.log(fail ? `${fail}/${n} falharam` : `test99: ${n} ok`); process.exit(fail ? 1 : 0);
