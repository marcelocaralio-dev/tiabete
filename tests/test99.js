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
console.log(fail ? `${fail}/${n} falharam` : `test99: ${n} ok`);

/* cadastro estruturado: apresentação por aplicação e independência do histórico */
{
  const a = require('assert'), ic = require('../src/inscard-core.js');
  const it = { id: 'x', name: 'Lantus', role: 'basal', brand: 'Lantus', pres: 'SoloStar', identAt: 1000, times: [] };
  const rec = { id: 'r', kind: 'basal', ts: 2000, date: '2026-12-24', insId: 'x', name: 'Lantus', units: 28 };
  rec.med = ic.icIdentify(rec, { insulin: [it] }, true);
  Object.assign(it, { brand: 'Basaglar', pres: 'KwikPen', identAt: 5000 });
  a.deepStrictEqual([ic.icView(rec).brand, ic.icView(rec).pres], ['Lantus', 'SoloStar']);
  const antigo = ic.icIdentify({ kind: 'basal', ts: 500, date: '2026-12-01', insId: 'x', name: 'Glargina U100 (Lantus, Basaglar)' }, { insulin: [{ ...it, name: 'Glargina U100 (Lantus, Basaglar)' }] }, false);
  a(!antigo.b && !antigo.p && antigo.n === 'Glargina U100 (Lantus, Basaglar)');
  const sem = ic.icIdentify({ kind: 'basal', ts: 500, date: '2026-12-01', insId: 'x', name: 'Basal' }, { insulin: [{ ...it, name: 'Basal' }] }, false);
  a(!sem.b && !sem.p);
  console.log('ok histórico preserva marca/apresentação e não identifica registro antigo');
}

/* rodada de correções: cópia completa por aplicação e identificação assistida */
{
  const a = require('assert'), ic = require('../src/inscard-core.js'), { INSC_CAT } = require('../src/insulin-catalog.js');
  const it = { id: 'x', name: 'Minha', role: 'basal', brand: 'Lantus', pres: 'SoloStar', ingredient: 'Glargina', maker: 'Sanofi', conc: 'U-100', identAt: 1, times: [] };
  const med = ic.icIdentify({ kind: 'basal', ts: 9, date: '2026-12-24', insId: 'x', name: 'Minha' }, { insulin: [it] }, true);
  a.deepStrictEqual(med, { n: 'Minha', b: 'Lantus', p: 'SoloStar', r: 'basal', i: 'Glargina', f: 'Sanofi', c: 'U-100' });
  Object.assign(it, { brand: 'Basaglar', maker: 'Eli Lilly' }); a.strictEqual(med.f, 'Sanofi');
  const old = { kind: 'basal', ts: 5, units: 20, med: { n: 'Glargina U100 (Lantus, Basaglar)' } }, copia = JSON.stringify(old);
  const l = ic.icCandidates(old, { insulin: [] }, INSC_CAT);
  a.deepStrictEqual(l.map(c => c.med.b), ['Lantus', 'Basaglar']); a(l.every(c => !c.med.p && !c.med.f)); a.strictEqual(JSON.stringify(old), copia);
  a(ic.icView(old).ambiguous);
  a.strictEqual(ic.icCandidates(old, { insulin: [it] }, INSC_CAT)[0].med.p, 'SoloStar');
  const semNome = ic.icCandidates({ kind: 'basal', med: {} }, { insulin: [] }, INSC_CAT);
  a(semNome.length > 0 && semNome.every(c => c.med.r === 'basal' && c.med.b), 'registro antigo sem nome oferece escolha manual só de basais');
  const semNomeRapida = ic.icCandidates({ kind: 'fast', med: {} }, { insulin: [] }, INSC_CAT);
  a(semNomeRapida.length > 0 && semNomeRapida.every(c => c.med.r === 'rapida'), 'registro antigo sem nome oferece escolha manual só de rápidas');
  const semNomeComTratamento = ic.icCandidates({ kind: 'basal', med: {} }, { insulin: [{ brand: 'Minha basal', role: 'basal', pres: 'Caneta X' }, { brand: 'Minha rápida', role: 'rapida' }] }, INSC_CAT);
  a(semNomeComTratamento.some(c => c.med.b === 'Minha basal') && !semNomeComTratamento.some(c => c.med.b === 'Minha rápida'), 'sem nome inclui opções compatíveis do tratamento');
  a.deepStrictEqual(ic.icCandidates({ kind: 'basal', med: { n: 'Lantus', b: 'Lantus' } }, { insulin: [it] }, INSC_CAT), []);
  const css = require('fs').readFileSync(require('path').join(__dirname, '../src/style.css'), 'utf8');
  a(/\.rec\.ins \.chips \.tag \{[^}]*overflow-wrap: anywhere[^}]*white-space: normal/.test(css));
  console.log('ok cópia completa, identificação assistida e etiquetas com quebra');
}

process.exit(fail ? 1 : 0);
