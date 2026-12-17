/* Build PÚBLICO no navegador: est90() usa a amostra validada (quantidade, média, eA1c); faixas descritivas no limite de 70 mg/dL com decimais; textos públicos sem cronômetro. */
const fs = require('fs'), path = require('path');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('playwright-core')); }
const EXE = process.env.GLUXO_CHROME || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const HTML = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
if (!/window\.GLUXO_VERSAO = "publica"/.test(HTML)) { console.error('www não é build público'); process.exit(2); }
(async () => {
  const b = await chromium.launch(EXE && !process.env.PLAYWRIGHT_BROWSERS_PATH && !fs.existsSync(chromium.executablePath()) ? { executablePath: EXE } : {}), p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.join(__dirname, '..', 'www', 'index.html')); await p.waitForTimeout(2000);
  const r = await p.evaluate(() => {
    const o = {}, now = Date.now(), limpos = [];
    for (let i = 0; i < 40; i++) { const d = new Date(now - i * 2 * 86400000 * 0.9 - (i % 4) * 6 * 3600e3 * 0); limpos.push({ id: 'v' + i, date: isoDate(d), time: pad((i % 4) * 6 + 3) + ':00', glucose: 100 + (i % 7) * 10, source: 'manual', ts: d.getTime() }); }
    const hoje = limpos[0].date, sujos = [
      Object.assign({}, limpos[1], { id: 'dupdata' }), Object.assign({}, limpos[2]),                          /* duplicados (data+hora+valor) e mesmo id */
      { id: 'ex', date: hoje, time: '10:11', glucose: 900, source: 'exemplo', ts: now - 1000 },              /* exemplo */
      { id: 'iv', date: hoje, time: '10:12', glucose: 5000, ts: now - 2000 }, { id: 'iv2', date: hoje, time: '10:13', glucose: NaN, ts: now - 3000 }, /* valor inválido */
      { id: 'dt', date: '2026-02-30', time: '10:14', glucose: 999, ts: now - 4000 }];                         /* data inválida */
    S.records = limpos.concat(sujos).sort((a, b) => a.ts - b.ts);
    const e = est90(), media = limpos.reduce((t, x) => t + x.glucose, 0) / limpos.length;
    o.n = e.st.n; o.nEsp = limpos.length; o.media = e.st.mean; o.mediaEsp = media; o.valor = e.value; o.valorEsp = (media + 46.7) / 28.7; o.ok = e.ok;
    o.b = [69.9, 70, 53.9, 54, 69.99].map(g => bandOf(g).txt);
    o.fnAusentes = ['hypoProtoBody', 'hypoCardHTML', 'hypoSheet', 'hypoBanner'].every(n => { try { return eval('typeof ' + n) === 'undefined'; } catch (e) { return true; } });
    return o;
  });
  console.log(JSON.stringify(r));
  let f = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); if (!c) f++; };
  ok(r.n === r.nEsp, 'est90: quantidade só com registros válidos (' + r.n + ' de ' + r.nEsp + ')');
  ok(Math.abs(r.media - r.mediaEsp) < 1e-9, 'est90: média sem influência de duplicado, exemplo, valor e data inválidos');
  ok(Math.abs(r.valor - r.valorEsp) < 1e-9, 'est90: eA1c calculada pela mesma amostra validada (fórmula inalterada)');
  ok(r.ok === true, 'est90: elegibilidade aprovada com a mesma amostra');
  ok(r.b[0] === 'Entre 54 e 69 mg/dL' && r.b[4] === 'Entre 54 e 69 mg/dL' && r.b[3] === 'Entre 54 e 69 mg/dL' && r.b[2] === 'Abaixo de 54 mg/dL' && !/Entre 54|Abaixo de 54|nível/.test(r.b[1]), 'faixas descritivas por valor (sem nível clínico): 69,9 e 54 entre 54 e 69; 53,9 abaixo de 54; 70 fora (' + r.b.join(' | ') + ')');
  ok(r.fnAusentes, 'sem cartão/diálogo/banner de hipoglicemia no público');
  ok(!/cron[oô]metro/i.test(HTML.replace(/\/\*[\s\S]*?\*\//g, '')), 'texto público sem referência a cronômetro');
  ok(!errs.length, 'sem erros de página ' + errs.join('|'));
  await b.close(); process.exit(f ? 1 : 0);
})();
