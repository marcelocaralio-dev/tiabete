/* Build PÚBLICO: situação frente à referência e variações numéricas dos exames. Requer playwright e www público. */
const fs = require('fs'), path = require('path');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('playwright-core')); }
const root = path.join(__dirname, '..'), EXE = process.env.GLUXO_CHROME;
if (!/window\.GLUXO_VERSAO = "publica"/.test(fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8'))) { console.error('www não é build público'); process.exit(2); }
let f = 0, total = 0; const ok = (c, m) => { total++; console.log((c ? 'OK    ' : 'FALHA ') + m); if (!c) f++; };
(async () => {
  const b = await chromium.launch(EXE ? { executablePath: EXE } : {}), p = await b.newPage({ viewport: { width: 390, height: 844 } }), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.join(root, 'www', 'index.html'));
  await p.waitForFunction(() => typeof Store !== 'undefined' && Store.persistent && typeof rwReady !== 'undefined' && rwReady);
  const r = await p.evaluate(async () => {
    const it = (value, refLow, refHigh, extra) => Object.assign({ name: 'Item X', key: 'item x', value, text: '', unit: 'mg/dL', refLow, refHigh, refText: '', flag: 'alto', flagModel: 'alto', note: '' }, extra);
    const casos = { dentro: it(80, 70, 99), limiteMin: it(70, 70, 99), limiteMax: it(99, 70, 99), abaixo: it(60, 70, 99), acima: it(120, 70, 99), soMax: it(90, null, 100), soMin: it(30, 40, null), semRef: it(120, null, null), soTexto: it(120, null, null, { refText: 'ver laudo' }), textual: it(null, 70, 99, { text: 'Reagente' }) };
    const st = {}, linha = {};
    for (const [k, v] of Object.entries(casos)) { st[k] = ehRef(v).st; const d = document.createElement('div'); d.innerHTML = itemRow(v); linha[k] = d.querySelector('.badge').textContent; }
    const items = [[200, 90, 'alto'], [100, 110, 'alto'], [40, 99, 'baixo']];
    for (const [n, v, fl] of items) await Store.put('exams', { id: 'e' + n, addedAt: n, hash: 'h' + n, fileName: 'Laudo', date: isoDate(new Date(addDays(Date.now(), -n))), lab: '', title: 'Glicose', items: [it(v, 70, 99, { name: 'Glicose', key: 'glicose', flag: fl })], summary: '', attention: [], questions: [] });
    await loadAll();
    const antes = JSON.stringify(await Store.all('exams'));
    const s = ehSeries(S.exams).list[0], d = document.createElement('div'); d.innerHTML = ehCompareHtml(s.points);
    const linhas = [...d.querySelectorAll('tbody tr')].map(tr => [...tr.cells].map(c => c.textContent));
    S.eh.key = s.key; go('exameh'); render(); S.ex.id = 'e200'; go('exame'); render();
    return { st, linha, linhas, th: d.querySelector('thead').textContent, nota: d.textContent, intacto: antes === JSON.stringify(await Store.all('exams')) };
  });
  ok(r.st.dentro === 'dentro' && r.st.limiteMin === 'dentro' && r.st.limiteMax === 'dentro' && r.st.soMax === 'dentro', 'dentro da referência (inclusive nos limites)');
  ok(r.st.abaixo === 'abaixo' && r.st.soMin === 'abaixo' && r.st.acima === 'acima', 'abaixo e acima da referência');
  ok(r.st.semRef === 'sem' && r.st.soTexto === 'sem' && r.st.textual === 'sem', 'sem limite numérico (ou sem valor numérico) não há classificação');
  ok(/Dentro/.test(r.linha.dentro) && /Abaixo/.test(r.linha.abaixo) && /Acima/.test(r.linha.acima) && /Sem faixa/.test(r.linha.semRef) && /Sem faixa/.test(r.linha.soTexto), 'tela do laudo segue a mesma regra');
  const [a, m, z] = r.linhas;
  ok(a[3] === '—' && /\+20 \(\+22,2%\)/.test(m[3]) && /−11 \(−10%\)/.test(z[3]) && /\+9 \(\+10%\)/.test(z[4]), 'Δ anterior e Δ primeiro calculados corretamente (' + r.linhas.map(l => l.slice(3).join(' / ')).join(' | ') + ')');
  ok(/variação numérica/.test(r.th) && /não conclusões clínicas/.test(r.nota), 'colunas identificadas como variação numérica');
  ok(r.intacto, 'registros originais dos exames preservados');
  /* observações: ocultas nos laudos importados, visíveis nos registros manuais, nada apagado */
  await p.evaluate(async () => {
    const it = (value, note) => ({ name: 'Ureia', key: 'ureia', value, text: '', unit: 'mg/dL', refLow: 10, refHigh: 50, refText: '', flag: 'normal', flagModel: '', note });
    const rec = (id, n, source, value, note) => Object.assign({ id, addedAt: n, hash: id, fileName: id, date: isoDate(new Date(addDays(Date.now(), -n))), lab: '', title: 'Ureia', items: [it(value, note)], summary: '', attention: [], questions: [] }, source ? { source } : {});
    await Store.put('exams', rec('man', 60, 'manual', 30, 'MINHAOBS'));
    await Store.put('exams', rec('imp', 2, null, 40, 'OBSDAIA'));
    await loadAll();
    window.licAllowed = () => true; window.licGate = () => true;
  });
  const v = await p.evaluate(async () => {
    const espera = () => new Promise(r => setTimeout(r, 300));
    const corpo = () => { const c = document.body.cloneNode(true); c.querySelectorAll('script,style').forEach(e => e.remove()); return c.textContent; };
    const s = ehSeries(S.exams).by.ureia, out = {};
    S.eh.key = 'ureia'; S.eh.dper = 'all'; S.eh.sel = s.points.map(x => x.id); go('exameh'); render(); await espera(); out.hist = corpo();
    S.ex.id = 'imp'; go('exame'); render(); await espera(); out.laudo = corpo();
    openSheet(ehForm({ p: s.points.find(x => x.examId === 'man') })); out.formMan = (document.querySelector('#eh-o') || {}).value;
    openSheet(ehForm({ p: s.points.find(x => x.examId === 'imp') })); out.formImp = !!document.querySelector('#eh-o'); out.formTxt = document.querySelector('#eh-form').innerHTML;
    document.querySelector('#eh-v').value = '45'; document.querySelector('#eh-form').requestSubmit(); await espera(); await espera();
    const g = (await Store.all('exams')).find(e => e.id === 'imp').items[0]; out.gravado = [g.value, g.note];
    return out;
  });
  ok(!v.hist.includes('OBSDAIA') && v.hist.includes('MINHAOBS'), 'histórico e comparação: só a observação do registro manual');
  ok(!v.laudo.includes('OBSDAIA') && /Ureia/.test(v.laudo), 'detalhes do laudo importado sem a observação');
  ok(v.formMan === 'MINHAOBS', 'registro manual: campo de observações continua editável');
  ok(v.formImp === false && !v.formTxt.includes('OBSDAIA'), 'edição do laudo importado não mostra o campo');
  ok(v.gravado[0] === 45 && v.gravado[1] === 'OBSDAIA', 'editar o laudo importado mantém a observação gravada');
  const libs = process.env.GLUXO_PDF_LIBS;
  if (libs) { await p.addScriptTag({ path: path.join(libs, 'jspdf/dist/jspdf.umd.min.js') }); await p.addScriptTag({ path: path.join(libs, 'jspdf-autotable/dist/jspdf.plugin.autotable.min.js') }); }
  const saidas = await p.evaluate(async libs => {
    const out = { share: shareText() }, o = window.outFile, s = window.saveFile; let got;
    window.outFile = window.saveFile = async (n, data) => { got = await new Blob([data]).text(); return true; };
    S.rep = { from: isoDate(new Date(addDays(Date.now(), -90))), to: isoDate(new Date()) };
    for (const fn of libs ? ['makeXLSX', 'makePDF', 'makeSummaryPDF'] : ['makeXLSX']) { got = ''; await window[fn](); out[fn] = got; }
    window.outFile = o; window.saveFile = s; return out;
  }, !!libs);
  ok(Object.entries(saidas).every(([k, t]) => !t.includes('OBSDAIA') && (k === 'share' || t.length > 500)), 'compartilhamento, Excel' + (libs ? ' e PDFs' : '') + ' sem a observação do laudo importado (' + Object.keys(saidas).join(', ') + ')');
  ok(!errs.length, 'sem erros de página (' + errs.slice(0, 4).join(' | ') + ')');
  await b.close(); console.log(f ? f + ' falha(s)' : 'publico-exames ok (' + total + ' verificações)'); process.exit(f ? 1 : 0);
})();
