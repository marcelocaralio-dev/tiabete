/* Build PÚBLICO: HbA1c laboratorial e estimada exibidas juntas, identificadas e sem troca entre si. Requer playwright e www público.
   PDF: jspdf vem de CDN no app; aqui é injetado de GLUXO_PDF_LIBS. */
const fs = require('fs'), path = require('path');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('playwright-core')); }
const root = path.join(__dirname, '..'), EXE = process.env.GLUXO_CHROME, SHOTS = process.env.GLUXO_SHOTS;
if (!/window\.GLUXO_VERSAO = "publica"/.test(fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8'))) { console.error('www não é build público'); process.exit(2); }
let f = 0, total = 0; const ok = (c, m) => { total++; console.log((c ? 'OK    ' : 'FALHA ') + m); if (!c) f++; };
(async () => {
  const b = await chromium.launch(EXE ? { executablePath: EXE } : {}), p = await b.newPage({ viewport: { width: 390, height: 844 } }), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.join(root, 'www', 'index.html'));
  await p.waitForFunction(() => typeof Store !== 'undefined' && Store.persistent && typeof rwReady !== 'undefined' && rwReady);
  await p.evaluate(() => { ['tb-gate', 'tb-splash', 'lk'].forEach(i => { const e = document.getElementById(i); if (e) e.remove(); }); window.licAllowed = () => true; window.licGate = () => true; });
  /* 80 medições em 40 dias, 4 períodos do dia: estimativa disponível */
  await p.evaluate(async () => {
    const d = n => isoDate(new Date(addDays(Date.now(), -n)));
    for (let i = 1; i <= 40; i++) for (const h of [i % 2 ? '03:00' : '09:00', i % 2 ? '15:00' : '21:00']) await Store.put('records', { id: 'r' + i + h, date: d(i), time: h, ts: mkTs(d(i), h), glucose: 120, context: 'outro', marks: [] });
    await loadAll();
  });
  const tela = v => p.evaluate(async v => { go(v); render(); await new Promise(r => setTimeout(r, 400)); return document.querySelector('#app, main, body').innerText.replace(/\s+/g, ' '); }, v);
  const texto = fn => p.evaluate(fn);
  const hbaTxt = () => texto(() => { const d = document.createElement('div'); d.innerHTML = hbaCard(); document.body.appendChild(d); const t = d.innerText.replace(/\s+/g, ' '); d.remove(); return t; });
  const menu = () => texto(() => JSON.stringify(drMetrics()));

  /* sem exame laboratorial */
  let t = await tela('hba1c');
  ok(/Não há resultado laboratorial disponível/i.test(t) && /HbA1c estimada/i.test(t) && !/último exame/i.test(t), 'sem exame: a tela informa a ausência e mostra só a estimativa identificada');
  t = await hbaTxt(); ok(/Não há resultado laboratorial disponível/i.test(t) && !/Resultado laboratorial · exame/i.test(t), 'sem exame: cartão detalhado não apresenta estimativa como laboratorial');
  t = await tela('painel'); ok(/Laboratório\s*—\s*Sem resultado/i.test(t) && /Estimada\s*≈/i.test(t), 'sem exame: Início informa a ausência e identifica a estimativa');
  ok(/Sem HbA1c laboratorial/.test(await menu()), 'sem exame: menu lateral informa a ausência');
  ok(await texto(() => /não há resultado disponível/.test(shareText())), 'sem exame: texto compartilhado informa a ausência');

  /* dois exames: o de realização mais recente foi cadastrado PRIMEIRO */
  const datas = await p.evaluate(async () => {
    const d = n => isoDate(new Date(addDays(Date.now(), -n))), recente = d(10), antigo = d(200);
    await Store.put('hba1c', { id: 'a', date: recente, value: 6.3, lab: 'Lab Novo', notes: '' });
    await Store.put('hba1c', { id: 'z', date: antigo, value: 8.9, lab: 'Lab Antigo', notes: '' });
    await loadAll(); return { recente: fmtDate(recente), antigo: fmtDate(antigo), est: fn(est90().value, 1) };
  });
  ok(datas.est === fn1((120 + 46.7) / 28.7), 'fórmula da estimativa inalterada (' + datas.est + ')');
  ok(await texto(() => pubHbaLab().value === 6.3), 'vale a data de realização, não a ordem de cadastro');
  for (const [nome, txt] of [['Início', await tela('painel')], ['tela HbA1c', await tela('hba1c')], ['cartão detalhado', await hbaTxt()]]) {
    ok(/6,3/.test(txt) && txt.includes(datas.recente) && /laborat(orial|ório)/i.test(txt) && /estimada/i.test(txt) && txt.includes(datas.est), nome + ': laboratorial (com data) e estimada juntas');
  }
  /* mesma data: Início e tela HbA1c mostram o mesmo exame; a classificação usa o número exibido (1 casa) */
  ok(await texto(() => { const a = S.hba; S.hba = [{ id: '1', date: '2026-01-01', value: 6.1 }, { id: '2', date: '2026-01-01', value: 6.4 }]; const v = pubHbaLab() === S.hba[S.hba.length - 1]; S.hba = a; return v; }), 'exames na mesma data: o mesmo resultado nas duas telas');
  ok(await texto(() => a1cEval(7.04, 7).k === 'ok' && a1cEval(7.06, 7).k === 'high'), 'etiqueta coerente com o valor exibido');
  /* índice e barra: o mesmo número em todas as telas; dados antigos deixam a estimativa indisponível */
  const k = await texto(() => { const e = est90(), c = e.conf.score + '%', h = x => { const d = document.createElement('div'); d.innerHTML = x; return d.textContent; };
    go('painel'); render(); const inicio = document.querySelector('[data-cp="hba"]').textContent;
    go('analise'); const an = anBodyCtrl({ sum: stats(S.records), now: Date.now(), cur: S.records });
    S.est = true; const tela = VIEWS.hba1c(); S.est = false;
    const todos = { inicio, tela: h(tela), fechada: h(VIEWS.hba1c()), detalhado: h(hbaCard()), analise: h(an), menu: JSON.stringify(drMetrics()), indicador: inIndicator('hba', { hba: { ok: true } }).sub, linhas: JSON.stringify(inXRows('hba', null, {})), texto: shareText(), excel: JSON.stringify(pubHbaSheet().rows) };
    return Object.entries(todos).filter(([n, t]) => !(t.includes(c) || (n === 'excel' && t.includes(',' + e.conf.score + ',')))).map(x => x[0]).join(' '); });
  ok(k === '', 'mesmo índice em todas as telas ' + k);
  ok(await texto(() => [1, 2, 3].every(lv => { const d = document.createElement('div'); d.innerHTML = pubEstBarra({ ok: true, conf: { score: [30, 60, 90][lv - 1], lv, txt: ['Baixa', 'Moderada', 'Alta'][lv - 1] } }); document.body.appendChild(d); const i = [...d.querySelectorAll('i')], r = i.map(x => x.style.getPropertyValue('--f')).join(); const bg = getComputedStyle(i[0]).backgroundImage; d.remove(); return /gradient/.test(bg) && r === ['90%,0%,0%', '100%,80%,0%', '100%,100%,70%'][lv - 1]; })), 'barra: preenchimento proporcional nas três faixas');
  ok(await texto(() => { const all = S.records, lim = isoDate(new Date(addDays(Date.now(), -14))); S.records = all.filter(r => r.date < lim); const e = est90(), t = hbaCard(), m = JSON.stringify(drMetrics()); S.records = all; return !e.ok && !e.conf && /Estimativa indisponível/.test(t) && /última medição/.test(t) && !/≈/.test(m); }), 'última medição antiga: indisponível, com o motivo');
  if (SHOTS) { await tela('painel'); await p.screenshot({ path: path.join(SHOTS, 'inicio.png'), fullPage: true }); await tela('hba1c'); await p.screenshot({ path: path.join(SHOTS, 'hba.png'), fullPage: true }); }
  const m = await menu(); ok(/"6,3","%","HbA1c laboratorial/.test(m) && /HbA1c estimada/.test(m), 'menu lateral: os dois, identificados');
  const x = await texto(() => JSON.stringify([inIndicator('hba', { hba: { ok: true, value: est90().value } }), inXRows('hba', null, {})]));
  ok(/"v":"6,3"/.test(x) && /HbA1c estimada/.test(x) && /HbA1c laboratorial/.test(x), 'indicador e detalhes do Início: os dois, identificados');
  const s = await texto(() => shareText());
  ok(s.includes('HbA1c laboratorial: 6,3% (exame de ' + datas.recente) && /HbA1c estimada \(calculada pelos registros, não é exame\)/.test(s), 'texto compartilhado: os dois, identificados');

  /* cores: mesmo critério de antes */
  ok(await p.evaluate(() => { go('hba1c'); render(); return !!document.querySelector('.hba2.hb-' + a1cEval(6.3, S.a1cT).k); }), 'classificação por cores: mesma regra a1cEval aplicada ao valor exibido');

  /* exames: PDF, Excel e resumo para a consulta */
  await p.evaluate(async () => {
    const d = n => isoDate(new Date(addDays(Date.now(), -n)));
    for (const [id, n, v] of [['e1', 100, 98], ['e2', 20, 105]]) await Store.put('exams', { id, addedAt: Date.now(), hash: id, fileName: 'Registro manual', source: 'manual', date: d(n), lab: '', title: 'Glicemia de jejum', items: [{ name: 'Glicemia de jejum', key: 'glicemia de jejum', value: v, unit: 'mg/dL', refLow: 70, refHigh: 99, refText: '70 a 99', flag: v > 99 ? 'alto' : 'normal' }], summary: '', attention: ['TEXTOGERADO'], questions: ['PERGUNTAGERADA'] });
    await loadAll();
  });
  const libs = process.env.GLUXO_PDF_LIBS;
  if (libs) { await p.addScriptTag({ path: path.join(libs, 'jspdf/dist/jspdf.umd.min.js') }); await p.addScriptTag({ path: path.join(libs, 'jspdf-autotable/dist/jspdf.plugin.autotable.min.js') }); }
  const arq = async nome => p.evaluate(async nome => {
    let got; const o = window.outFile, s = window.saveFile;
    window.outFile = window.saveFile = async (n, data) => { got = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result.split(',')[1]); fr.readAsDataURL(new Blob([data])); }); return true; };
    S.rep = { from: isoDate(new Date(addDays(Date.now(), -40))), to: isoDate(new Date()) };
    await window[nome](); window.outFile = o; window.saveFile = s; return got || '';
  }, nome);
  const xlsx = Buffer.from(await arq('makeXLSX'), 'base64').toString('utf8');
  ok(/name="HbA1c estimada"/.test(xlsx) && /HbA1c laboratorial \(%\)/.test(xlsx) && /não é resultado laboratorial/.test(xlsx), 'Excel: laboratorial e estimada em planilhas identificadas');
  if (libs) {
    for (const [fnome, nome] of [['makePDF', 'PDF do relatório'], ['makeSummaryPDF', 'PDF resumo para consulta']]) {
      const pdf = Buffer.from(await arq(fnome), 'base64').toString('latin1');
      ok(pdf.startsWith('%PDF') && /HbA1c laboratorial/.test(pdf) && /HbA1c estimada/.test(pdf) && /6,3%/.test(pdf), nome + ': os dois, identificados');
    }
  } else console.log('PULADO PDF (defina GLUXO_PDF_LIBS)');

  /* comparação entre exames segue disponível, com os valores cadastrados */
  const c = await p.evaluate(() => { const s = ehSeries(S.exams).list.find(z => /glicemia/i.test(z.name)); const d = document.createElement('div'); d.innerHTML = ehCompareHtml(s.points); return d.textContent; });
  ok(/Comparação \(2\)/.test(c) && /98/.test(c) && /105/.test(c) && /70 a 99/.test(c) && /Δ anterior/.test(c), 'comparação entre exames preservada');
  ok(!errs.length, 'sem erros de página (' + errs.slice(0, 4).join(' | ') + ')');
  await b.close(); console.log(f ? f + ' falha(s)' : 'publico-hba1c ok (' + total + ' verificações)'); process.exit(f ? 1 : 0);
})();
function fn1(v) { return v.toFixed(1).replace('.', ','); }
