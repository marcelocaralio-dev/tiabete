/* Build PÚBLICO no navegador: est90() usa a amostra validada (quantidade, média, eA1c); classificação de nível 1 no limite de 70 mg/dL com decimais; textos públicos sem cronômetro. */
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
    o.txt = [hypoProtoBody('orient'), hypoProtoBody('que'), hypoCardHTML({ last: { glucose: 50, time: '10:00' }, protocol: true, ep: [{}] }), hypoSheet()].join(' ');
    return o;
  });
  console.log(JSON.stringify(r));
  let f = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); if (!c) f++; };
  ok(r.n === r.nEsp, 'est90: quantidade só com registros válidos (' + r.n + ' de ' + r.nEsp + ')');
  ok(Math.abs(r.media - r.mediaEsp) < 1e-9, 'est90: média sem influência de duplicado, exemplo, valor e data inválidos');
  ok(Math.abs(r.valor - r.valorEsp) < 1e-9, 'est90: eA1c calculada pela mesma amostra validada (fórmula inalterada)');
  ok(r.ok === true, 'est90: elegibilidade aprovada com a mesma amostra');
  ok(r.b[0] === 'Hipoglicemia nível 1' && r.b[4] === 'Hipoglicemia nível 1' && r.b[3] === 'Hipoglicemia nível 1' && r.b[2] === 'Hipoglicemia nível 2' && r.b[1] !== 'Hipoglicemia nível 1' && !/nível/.test(r.b[1]), 'classificação: 69,9 e 54 = nível 1; 53,9 = nível 2; 70 fora (' + r.b.join(' | ') + ')');
  ok(!errs.length, 'sem erros de página ' + errs.join('|'));
  /* motor único: elegibilidade e índice de confiabilidade, com "hoje" fixo */
  const m = await p.evaluate(() => {
    const H = '2026-06-30', d = i => new Date(Date.parse(H + 'T12:00:00Z') - i * 86400000).toISOString().slice(0, 10);
    const mk = (idades, horas, porDia) => idades.flatMap((i, n) => Array.from({ length: porDia }, (_, k) => ({ id: i + '-' + k + Math.random(), date: d(i), time: pad(horas[(n + k) % horas.length]) + ':0' + k, glucose: 100 + k * 7 })));
    const q = (n, de, passo) => Array.from({ length: n }, (_, i) => (de || 0) + i * (passo || 1)), T = [3, 9, 15, 21];
    const c = x => { const e = pubEstCalc(x, H); return { ok: e.ok, s: e.conf && e.conf.score, lv: e.conf && e.conf.lv, falta: e.falta.join(' | '), n: e.n }; };
    const bom = mk(q(90), T, 4), base = pubEstCalc(bom, H);
    return { bom: c(bom), minimo: c(mk(q(20, 0, 2), T, 2)), antiga: c(mk(q(60, 15), T, 2)), poucos: c(mk(q(5), T, 60)),
      pico: c(mk(q(29, 1), T, 2).concat(mk([0], T, 40).map((x, k) => ({ ...x, time: '10:' + pad(k) })))),
      lacuna: c(mk(q(10).concat(q(25, 45)), T, 2)), irregular: c(mk(q(30).concat([55, 80]), T, 3)),
      periodo: c(mk(q(84), [8], 4).concat(mk(q(3), [13, 20], 1).map((x, k) => ({ ...x, time: (k % 2 ? '13' : '20') + ':30' })))),
      futura: c(bom.concat([{ id: 'f', date: d(-3), time: '10:00', glucose: 999 }])),
      media: Math.abs(base.mean - bom.reduce((t, x) => t + x.glucose, 0) / bom.length) < 1e-9 };
  });
  console.log(JSON.stringify(m));
  ok(m.bom.ok && m.bom.s === 100 && m.bom.lv === 3, 'amostra bem distribuída: confiabilidade alta');
  ok(m.minimo.ok && m.minimo.s < 75, 'mínimo elegível não é confiabilidade alta (' + m.minimo.s + ')');
  ok(!m.antiga.ok && /atualizados/.test(m.antiga.falta), 'última medição antiga: indisponível');
  ok(!m.poucos.ok && /20 dias/.test(m.poucos.falta), '300 medições em 5 dias: indisponível');
  ok(!m.pico.ok && /concentradas/.test(m.pico.falta), 'um dia com mais de 20%: indisponível');
  ok(!m.lacuna.ok && /intervalos/.test(m.lacuna.falta), 'intervalo maior que 30 dias: indisponível');
  ok(m.irregular.ok && m.irregular.s < 75, 'semanas irregulares: não é alta (' + m.irregular.s + ')');
  ok(m.periodo.ok && m.periodo.s < 75, 'concentração em um período: não é alta (' + m.periodo.s + ')');
  ok(m.futura.n === m.bom.n, 'data futura fora do cálculo');
  ok(m.media, 'média exata');
  await b.close(); process.exit(f ? 1 : 0);
})();
