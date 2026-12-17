/* Build PÚBLICO: versão descritiva. Confere que os recursos interpretativos não existem (nem por rota/chamada direta) e que
   registro, histórico, PDF, Excel e a conquista preservada funcionam. Requer playwright e www público.
   PDF: jspdf vem de CDN no app; aqui pode ser injetado de GLUXO_PDF_LIBS (pasta com jspdf e jspdf-autotable do npm). */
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
  await p.evaluate(() => { ['tb-gate', 'tb-splash', 'lk'].forEach(i => { const e = document.getElementById(i); if (e) e.remove(); }); });
  await p.evaluate(async () => {
    const d = n => isoDate(new Date(addDays(Date.now(), -n)));
    for (let i = 1; i <= 10; i++) for (const [h, g] of [['07:00', 62], ['12:00', 150], ['19:00', 260]]) await Store.put('records', { id: 't' + i + h, date: d(i), time: h, ts: mkTs(d(i), h), glucose: g, context: 'jejum', marks: [] });
    await loadAll();
  });
  /* recursos premium liberados neste teste (licença não faz parte do que se verifica aqui) */
  await p.evaluate(() => { window.licAllowed = () => true; window.licGate = () => true; });
  /* registro manual pela própria tela */
  await p.evaluate(() => { go('historico'); openSheet(recordForm()); });
  await p.fill('#f-glu', '57'); await p.evaluate(() => document.getElementById('rec-form').requestSubmit()); await p.waitForTimeout(800);
  ok(await p.evaluate(() => S.records.some(r => r.glucose === 57) && !!document.body.innerText.match(/57/)), 'registro manual de glicemia baixa é salvo e aparece');
  ok(await p.evaluate(async () => (await Store.all('records')).length === 31), 'histórico persistido (31 registros)');
  ok(await p.evaluate(() => !document.querySelector('.banner.hypo,[id^="hy-"],.rw-bg')), 'nenhum alerta, protocolo ou comemoração após salvar');
  /* nenhuma API/rota interpretativa acessível */
  const vivos = await p.evaluate(() => ['anModel', 'anHypo', 'hypoEpisodes', 'patternNotes', 'dcData', 'crData', 'rcModel', 'rfBuild', 'mtBundle', 'rpDeps', 'aicBuild', 'askSend', 'viewPerguntas', 'analyzeExam', 'narrPrompt', 'ehAiPrompt', 'viewPadroes', 'typicalDayChart', 'heatmapCard'].filter(n => eval('typeof ' + n) !== 'undefined'));
  ok(!vivos.length, 'funções interpretativas não existem (' + vivos.join(',') + ')');
  ok(await p.evaluate(() => ['metricas', 'metrica', 'padroes', 'perguntas', 'relpers', 'gxdados', 'gxctx'].every(r => !VIEWS[r])), 'rotas interpretativas não existem');
  const telas = await p.evaluate(async () => {
    const out = {};
    for (const v of Object.keys(VIEWS)) { try { go(v); await new Promise(r => setTimeout(r, 120)); document.querySelectorAll('details').forEach(d => d.open = true); out[v] = document.body.innerText; } catch (e) { out[v] = 'ERRO-TELA ' + e.message; } }
    return out;
  });
  const re = /ERRO-TELA|hipoglic|hiperglic|episódio de|padrões|protocolo|correlaç|descobertas|pioraram|melhoraram|merecem atenção|SAMU 192 imediatamente/i;
  const achados = Object.entries(telas).flatMap(([v, t]) => t.split('\n').filter(l => re.test(l)).map(l => v + ': ' + l.slice(0, 90)));
  ok(!achados.length, Object.keys(telas).length + ' telas sem texto clínico interpretativo (' + achados.slice(0, 8).join(' | ') + ')');
  ok(await p.evaluate(() => { go('analise'); const t = document.body.innerText; return /Média/i.test(t) && /Medições/i.test(t) && /Desvio/i.test(t); }), 'resumo descritivo mostra contagem, média e desvio');
  /* licença, premium e ajuda (sem licença) não anunciam o que foi removido */
  const extra = await p.evaluate(async () => { let t = ''; for (const v of ['licenca', 'premium', 'sobre', 'gxhub', 'gxctxc']) { if (!VIEWS[v]) continue; go(v); await new Promise(r => setTimeout(r, 150)); document.querySelectorAll('details').forEach(d => d.open = true); t += document.body.innerText; } return t + JSON.stringify(LIC_PREMIUM) + Object.keys(GX_F).join(); });
  ok(!/Padrões e observações|Métricas Glicêmicas|hipoglic|“Episódio”|sound/i.test(extra), 'licença, ajuda e preferências não citam recursos removidos (' + (extra.match(/.{0,60}(Padrões e observações|Métricas Glic|hipoglic|Episódio|sound).{0,30}/i) || [''])[0] + ')');
  /* conquista preservada */
  ok(await p.evaluate(() => { const x = paStreak(paReal(), isoDate(new Date())); go('conquistas'); return x.best === 11 && x.now === 11 && /Constância de registro/.test(document.body.innerText); }), 'conquista de constância calcula 11 dias seguidos');
  /* Excel e PDF */
  const libs = process.env.GLUXO_PDF_LIBS;
  if (libs) { await p.addScriptTag({ path: path.join(libs, 'jspdf/dist/jspdf.umd.min.js') }); await p.addScriptTag({ path: path.join(libs, 'jspdf-autotable/dist/jspdf.plugin.autotable.min.js') }); }
  const arq = async fn => p.evaluate(async fn => {
    let got; const o = window.outFile, s = window.saveFile;
    window.outFile = window.saveFile = async (name, data) => { got = { name, b64: await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result.split(',')[1]); fr.readAsDataURL(new Blob([data])); }) }; return true; };
    S.rep = { from: isoDate(new Date(addDays(Date.now(), -20))), to: isoDate(new Date()) };
    if (fn === 'makePDF') window.licAllowed = () => true;
    await window[fn](); window.outFile = o; window.saveFile = s; return got;
  }, fn);
  const x = await arq('makeXLSX'), xs = x ? Buffer.from(x.b64, 'base64').toString('utf8') : '';
  ok(!!x && /name="Histórico"/.test(xs) && /name="Resumo"/.test(xs), 'Excel gerado com Resumo e Histórico');
  ok(!!x && !/name="Hipoglicemia"|name="Hiperglicemia"|Faixa horária/.test(xs), 'Excel sem planilhas de hipo/hiperglicemia e sem agrupamento por horário');
  if (libs) {
    const d = await arq('makePDF'), s = d ? Buffer.from(d.b64, 'base64').toString('latin1') : '';
    ok(s.startsWith('%PDF'), 'PDF gerado');
    ok(!!d && !/HIPOGLICEMIA|HIPERGLICEMIA|DIA T|POR HOR/.test(s) && /RESUMO GERAL/.test(s), 'PDF só com seções descritivas');
  } else console.log('PULADO PDF (defina GLUXO_PDF_LIBS)');
  ok(!errs.length, 'sem erros de página (' + errs.slice(0, 4).join(' | ') + ')');
  await b.close(); console.log(f ? f + ' falha(s)' : 'publico-descritivo ok (' + total + ' verificações)'); process.exit(f ? 1 : 0);
})();
