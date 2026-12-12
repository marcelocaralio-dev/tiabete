/* Build PÚBLICO: formulário do perfil com sexo, altura e peso; salva, guarda histórico de peso e não mexe em campos clínicos. */
const fs = require('fs'), path = require('path');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('playwright-core')); }
const HTML = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
if (!/window\.GLUXO_VERSAO = "publica"/.test(HTML)) { console.error('www não é build público'); process.exit(2); }
(async () => {
  const b = await chromium.launch(), p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.join(__dirname, '..', 'www', 'index.html')); await p.waitForTimeout(2000);
  await p.evaluate(() => { ['tb-gate', 'tb-splash', 'lk'].forEach(i => { const e = document.getElementById(i); if (e) e.remove(); }); });
  let f = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); if (!c) f++; };
  await p.evaluate(() => { S.profile = pfClean({ name: 'Ana', dcat: S.profile && S.profile.dcat || '', team: 'Dr. Silva' }); return go('perfil'); }); await p.waitForTimeout(300);
  ok(await p.locator('#pf-sex').count() === 1 && await p.locator('#pf-height').count() === 1 && await p.locator('#pf-weight').count() === 1, 'perfil mostra sexo, altura e peso (opcionais)');
  await p.selectOption('#pf-sex', 'F'); await p.fill('#pf-height', '165,5'); await p.fill('#pf-weight', '70,2'); await p.click('#pf-form button[type=submit]'); await p.waitForTimeout(400);
  const s = await p.evaluate(() => S.profile);
  ok(s.sex === 'F' && s.height === 165.5 && s.weight === 70.2 && s.wtHist.length === 1 && s.wtHist[0].kg === 70.2 && s.team === 'Dr. Silva' && s.name === 'Ana', 'salvou os campos novos e preservou os existentes');
  await p.fill('#pf-weight', '71'); await p.click('#pf-form button[type=submit]'); await p.waitForTimeout(400);
  const t = await p.evaluate(() => S.profile.wtHist); ok(t.length === 1 && t[0].kg === 71, 'novo peso no mesmo dia substitui o do dia (histórico sem duplicar)');
  await p.fill('#pf-weight', 'abc'); await p.fill('#pf-height', '5'); await p.click('#pf-form button[type=submit]'); await p.waitForTimeout(400);
  const u = await p.evaluate(() => S.profile); ok(u.weight === undefined && u.height === undefined && u.name === 'Ana', 'valores inválidos não são gravados');
  const body = await p.evaluate(() => document.body.textContent); ok(/Perfil e preferências/i.test(body) && /sincronizados entre seus aparelhos/i.test(body), 'tela informa o que é sincronizado');
  const keys = await p.evaluate(() => [CPS_META, CPS_LS].flat().join()); ok(!/bolus|alert|insul|plan|lock|a1c/i.test(keys), 'lista de sincronização sem itens clínicos nem de segurança');
  ok(!errs.length, 'sem erros de página ' + errs.join('|'));
  await b.close(); process.exit(f ? 1 : 0);
})();
