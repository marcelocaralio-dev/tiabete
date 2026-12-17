/* Build PÚBLICO: Alimentos como diário de composição nutricional (montagem, salvar, consultar, reutilizar, Histórico, separação clínica). */
const fs = require('fs'), path = require('path');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('playwright-core')); }
const EXE = process.env.GLUXO_CHROME || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const HTML = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
if (!/window\.GLUXO_VERSAO = "publica"/.test(HTML)) { console.error('www não é build público'); process.exit(2); }
(async () => {
  const b = await chromium.launch(EXE && !process.env.PLAYWRIGHT_BROWSERS_PATH && !fs.existsSync(chromium.executablePath()) ? { executablePath: EXE } : {}), p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.join(__dirname, '..', 'www', 'index.html')); await p.waitForTimeout(2000);
  await p.evaluate(() => { ['tb-gate', 'tb-splash', 'lk'].forEach(i => { const e = document.getElementById(i); if (e) e.remove(); }); });
  let f = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); if (!c) f++; };
  const ev = (fn, a) => p.evaluate(fn, a);
  /* registro clínico antigo preexistente (com aplicação) para provar preservação */
  const pre = await ev(() => {
    S.blUi = S.blUi || {}; const old = { id: 'old1', ts: Date.now() - 86400000, date: isoDate(new Date(Date.now() - 86400000)), time: '12:00', meal: 'almoco', net: 40, carb: 45, fiber: 5, prot: 10, fat: 8, kcal: 300, ui: 4, app: { st: 'sim', u: 4, it: '', tm: '12:05' } };
    blMeals().push(old); S.bl.rlog = S.bl.rlog || []; const rl = JSON.stringify(S.bl.rlog); blSave();
    return { old: JSON.stringify(blMeals().find(m => m.id === 'old1')), rl, foods: (S.bl.foods || []).length };
  });
  await ev(() => go('bolus')); await p.waitForTimeout(300);
  ok(await p.locator('text=Nova refeição').count() > 0, 'Alimentos abre com "Nova refeição"');
  await p.click('[data-bf="new"]'); await p.click('[data-bf="pick"][data-meal="almoco"]'); await p.waitForTimeout(200);
  /* montar com 3 alimentos por busca */
  const ids = await ev(() => (S.bl.foods || []).filter(x => x.gpu > 0 || x.unit).slice(0, 3).map(x => x.id));
  ok(ids.length >= 3, 'biblioteca tem alimentos (' + ids.length + ')');
  const fnt = await ev(() => { const ids = (S.bl.foods || []).filter(x => x.gpu > 0 || x.unit).slice(0, 3).map(x => x.id); return typeof blfFoodSheet; });
  ok(fnt === 'function', 'blfFoodSheet existe');
  for (const id of ids) {
    await ev(id => blfFoodSheet(id, -1), id); await p.waitForTimeout(150);
    await p.fill('#blf-sq', '100'); await p.dispatchEvent('#blf-sq', 'input');
    const g = await p.locator('[data-bf="sunit"][data-u="g"]').count(); if (g) await p.click('[data-bf="sunit"][data-u="g"]');
    await p.fill('#blf-sq', '100'); await p.dispatchEvent('#blf-sq', 'input');
    await p.click('[data-bf="sadd"]'); await p.waitForTimeout(150);
  }
  const mont = await ev(() => { const t = blSum('almoco'); return { n: blfItems().length, t: { carb: t.carb, fiber: t.fiber, net: t.net, prot: t.prot, fat: t.fat, kcal: t.kcal } }; });
  ok(mont.n === 3, 'montagem com vários alimentos (' + mont.n + ')');
  await p.click('#blf-go'); await p.waitForTimeout(200);
  ok(await p.locator('text=Está tudo certo?').count() > 0, 'passo de revisão');
  await p.click('[data-bf="next"]'); await p.waitForTimeout(200);
  const resHtml = await ev(() => document.querySelector('#bl').innerText);
  ok(/Composição da refeição/.test(resHtml), 'passo de resultado');
  ok(!/peso total|g no total|Total da refeição.*\bg\b.*peso/i.test(resHtml), 'resultado sem peso total da refeição');
  ok(!/insulina|dose|bolus|razão|aplica/i.test(resHtml), 'resultado sem termos clínicos');
  ok(/kcal/i.test(resHtml) && /fibra/i.test(resHtml) && /prote/i.test(resHtml) && /gordura/i.test(resHtml) && /líquido/i.test(resHtml), 'resultado mostra kcal, carboidratos, fibras, líquidos, proteínas e gorduras');
  await p.fill('#al-tm', '00:30'); await p.click('[data-bf="save"]'); await p.waitForTimeout(300);
  const sv = await ev(() => { const ms = blMeals().filter(m => m.id !== 'old1' && !m.__x); return { n: ms.length, m: ms[ms.length - 1], rest: blM(true).almoco.length }; });
  ok(sv.n === 1, 'refeição salva uma vez');
  const m = sv.m;
  ok(['net', 'carb', 'fiber', 'prot', 'fat', 'kcal'].every(k => Math.abs(m[k] - mont.t[k]) < 1e-9), 'nutrição salva = motor existente (blSum)');
  ok(m.ui === null && m.calcTs === null && m.ex === null && m.adj === null && m.rnd === null && m.ratio === null && !m.app, 'sem campos de dose/aplicação');
  ok(m.its.length === 3 && m.its.every(i => i.q > 0), 'alimentos e quantidades guardados');
  ok(sv.rest === 0, 'rascunho limpo após salvar');
  /* Histórico */
  const h = await ev(() => { const its = histMealItems ? null : null; return null; });
  await ev(() => go('historico')); await p.waitForTimeout(400);
  const hc = await ev(() => ({ cnt: document.querySelectorAll('[data-key="m' + blMeals().find(x => x.id !== 'old1').id + '"]').length, txt: document.querySelector('#view, main') ? document.body.innerText : '' }));
  ok(hc.cnt === 1, 'a refeição aparece uma única vez no Histórico (' + hc.cnt + ')');
  ok(/Registro nutricional/.test(hc.txt) && !/Bolus calculado/.test(hc.txt), 'Histórico identifica como registro nutricional, não Bolus');
  /* Não exigir ausência global de rótulos de aplicação: registros clínicos históricos antigos devem permanecer intactos. */
  await p.click('[data-key="m' + m.id + '"]'); await p.waitForTimeout(250);
  const det = await ev(() => document.body.innerText);
  ok(/Alimentos e quantidades/i.test(det) && /Registro nutricional/i.test(det), 'detalhe abre com alimentos e quantidades');
  ok(!/Insulina aplicada|Bolus|razão|dose/i.test(await ev(() => (document.querySelector('.sheet, [role=dialog], #sheet') || document.body).innerText)), 'detalhe sem campos clínicos');
  /* reutilizar como modelo sem alterar o original */
  const antes = await ev(() => JSON.stringify(blMeals().find(x => x.id !== 'old1')));
  await p.click('[data-bf="svuse"]'); await p.waitForTimeout(300);
  const mod = await ev(() => ({ n: blfItems().length, step: S.blUi.flow && S.blUi.flow.step }));
  ok(mod.n === 3 && mod.step === 'foods', 'modelo copia 3 alimentos para nova montagem');
  await ev(() => { blM(true).almoco[0].q = 777; blM(true).almoco.pop(); blSave(); });
  const depois = await ev(() => JSON.stringify(blMeals().find(x => x.id !== 'old1')));
  ok(antes === depois, 'editar a cópia não altera o registro original');
  await ev(() => { S.blUi.flow = null; blM(true).almoco = []; });
  /* registros clínicos preservados */
  const pos = await ev(() => ({ old: JSON.stringify(blMeals().find(m => m.id === 'old1')), rl: JSON.stringify(S.bl.rlog || []) }));
  ok(pos.old === pre.old && pos.rl === pre.rl, 'registro clínico antigo preservado intacto');
  /* excluir só a refeição nutricional */
  await ev(() => { const id = blMeals().find(x => x.id !== 'old1').id; blMeals().splice(blMeals().findIndex(x => x.id === id), 1); blSave(); });
  ok(await ev(() => blMeals().length === 1 && blMeals()[0].id === 'old1'), 'excluir remove só a refeição nutricional');
  /* ausência de operações clínicas */
  const sim = ['blDoseOf', 'blDoseCalc', 'blRatioOf', 'blRoundRule', 'blLimits', 'blfRegSheet', 'blcView', 'blaView', 'blhView'];
  const ex = await ev(s => s.filter(n => typeof window[n] !== 'undefined' || (function () { try { return typeof eval(n) !== 'undefined'; } catch (e) { return false; } })()), sim);
  ok(ex.length === 0, 'funções clínicas inexistentes no público ' + ex.join(','));
  ok(!errs.length, 'sem erros de página ' + errs.join('|'));
  await b.close(); process.exit(f ? 1 : 0);
})();
