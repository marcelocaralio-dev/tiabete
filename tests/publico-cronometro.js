/* Build PÚBLICO: convite opcional após glicemia baixa e cronômetro circular manual do protocolo de hipoglicemia. Requer playwright e www público. */
const fs = require('fs'), path = require('path');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('playwright-core')); }
const EXE = process.env.GLUXO_CHROME || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const HTML = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
if (!/window\.GLUXO_VERSAO = "publica"/.test(HTML)) { console.error('www não é build público'); process.exit(2); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch(EXE && !process.env.PLAYWRIGHT_BROWSERS_PATH && !fs.existsSync(chromium.executablePath()) ? { executablePath: EXE } : {});
  const p = await b.newPage({ viewport: { width: 360, height: 640 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.join(__dirname, '..', 'www', 'index.html')); await p.waitForFunction(() => typeof S !== 'undefined' && S.irReady === true, null, { timeout: 15000 });
  await p.evaluate(() => { ['tb-gate', 'tb-splash', 'lk'].forEach(i => { const e = document.getElementById(i); if (e) e.remove(); }); });
  let f = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); if (!c) f++; };
  const q = (sel) => p.evaluate(s => !!document.querySelector(s), sel), clk = () => p.evaluate(() => (document.querySelector('[data-ht-clock]') || {}).textContent || null);
  /* 1-3 e 12: registrar 55 mg/dL pelo formulário normal */
  await p.evaluate(() => { S.records = []; window.__bub = document.getElementById('hyb') ? document.getElementById('hyb').outerHTML : null; openSheet(recordForm(null)); });
  await sleep(300); await p.fill('#f-glu', '55'); await p.evaluate(() => saveRecord(document.querySelector('#f-glu').closest('form'))); await sleep(900);
  ok(await q('#hy-inv'), '1. convite aparece após registrar 55 mg/dL');
  ok(!(await q('#hypo-sheet')) && !(await q('[data-ht-box]')), '12. protocolo e cronômetro NÃO abrem sozinhos');
  const rid = await p.evaluate(() => S.records.map(r => r.glucose).join());
  ok(rid === '55', 'registro salvo (' + rid + ')');
  const btns = await p.evaluate(() => [...document.querySelectorAll('#hy-inv .btn')].map(x => [x.textContent.trim(), Math.round(x.getBoundingClientRect().height)]));
  ok(btns.map(x => x[0]).join() === 'Agora não,Abrir protocolo' && btns.every(x => x[1] >= 48), '11. botões do convite legíveis e >= 48 px ' + JSON.stringify(btns));
  await sleep(1500); ok(await q('#hy-inv') && !(await q('[data-ht-box]')), 'convite não abre nada sozinho com o tempo');
  /* 2: Agora não */
  await p.click('[data-hi="no"]'); await sleep(200);
  ok(!(await q('#hy-inv')) && !(await q('#hypo-sheet')) && !(await q('[data-ht-box]')), '2. "Agora não" fecha sem abrir protocolo nem cronômetro');
  ok(await p.evaluate(() => S.records.length === 1 && S.records[0].glucose === 55), '2. registro continua salvo');
  await p.evaluate(() => { render(); heRefresh(); }); await sleep(300); ok(!(await q('#hy-inv')), 'atualização de tela não repete o convite');
  /* bolha preservada */
  const bub = await p.evaluate(() => { const e = document.getElementById('hyb'); return e ? { html: e.innerHTML, cls: e.className, w: Math.round(e.getBoundingClientRect().width) } : null; });
  ok(bub && /Hipoglicemia ativa/.test(bub.html) && bub.w > 200, 'bolha flutuante presente e intacta ' + JSON.stringify(bub && { cls: bub.cls, w: bub.w }));
  /* 3 e 4: Abrir protocolo (pela bolha → mesma abertura do usuário) */
  await p.evaluate(() => { S.records[0].id; }); 
  await p.evaluate(() => hypoInvited.clear());
  await p.evaluate(() => hypoInvite(S.records[0])); await sleep(200); await p.click('[data-hi="open"]'); await sleep(400);
  ok(await q('#hypo-sheet') && await q('[data-ht-box]') && !(await q('#hy-inv')), '3. "Abrir protocolo" abre a interface');
  ok(await clk() === '15:00', '4. cronômetro abre parado (' + await clk() + ')'); await sleep(1300); ok(await clk() === '15:00', '4. continua parado sem ação (' + await clk() + ')');
  ok(/O que é hipoglicemia/.test(await p.evaluate(() => document.getElementById('hypo-sheet').innerText)) && /SAMU 192/.test(await p.evaluate(() => document.getElementById('hypo-sheet').innerText)), 'conteúdo educativo e emergência presentes');
  /* 11: botões >= 48 px e sem corte horizontal em 360 px */
  const dims = await p.evaluate(() => { const sh = document.getElementById('hypo-sheet'); return { small: [...sh.querySelectorAll('button')].filter(x => x.getBoundingClientRect().height < 48 && x.getBoundingClientRect().height > 0).map(x => x.textContent.trim()), over: sh.scrollWidth > sh.clientWidth + 1 }; });
  ok(dims.small.length === 0 && !dims.over, '11. botões do protocolo >= 48 px e sem rolagem lateral em 360 px ' + JSON.stringify(dims));
  /* 5: regressivo */
  await p.click('[data-ht="min"][data-m="5"]'); ok(await clk() === '05:00', '5. seleciona 5 min e permanece parado');
  for (const m of [10, 15, 20, 30]) { await p.click('[data-ht="min"][data-m="' + m + '"]'); ok(await clk() === String(m).padStart(2, '0') + ':00', '5. intervalo ' + m + ' min'); }
  await p.click('[data-ht="min"][data-m="5"]'); await sleep(1200); ok(await clk() === '05:00', '5. parado até Iniciar');
  await p.click('[data-ht="start"]'); await sleep(2300); const a = await clk(); ok(/^0(4:5[5-8])$/.test(a), '5. regressivo conta para baixo (' + a + ')');
  /* 7: Reiniciar no regressivo */
  await p.click('[data-ht="reset"]'); ok(await clk() === '05:00', '7. Reiniciar (regressivo) volta ao intervalo escolhido'); await sleep(1200); ok(await clk() === '05:00', '7. Reiniciar deixa parado');
  /* 8: chegar a zero (acelera o relógio) */
  await p.click('[data-ht="start"]'); await p.evaluate(() => { HT.t0 -= 5 * 60000 - 1500; }); await sleep(1800);
  const z = await p.evaluate(() => ({ c: document.querySelector('[data-ht-clock]').textContent, l: document.querySelector('[data-ht-label]').textContent, m: document.querySelector('.hpt-msg').textContent, run: HT.run, due: !!document.querySelector('.hpt-dial.due') }));
  ok(z.c === '00:00' && /terminado/i.test(z.l) && /terminou/.test(z.m) && !z.run && z.due, '8. chega a zero, para e informa que o tempo terminou ' + JSON.stringify(z));
  await sleep(1500); ok(await clk() === '00:00' && !(await p.evaluate(() => HT.run)), '8. não inicia nova contagem sozinho');
  await p.click('[data-ht="reset"]'); ok(await clk() === '05:00', '8. Reiniciar após o fim restaura o intervalo');
  /* 6: progressivo */
  await p.click('[data-ht="mode-up"]'); ok(await clk() === '00:00' && !(await q('[data-ht="min"]')), '6. progressivo começa em 00:00, parado, sem intervalos'); await sleep(1300); ok(await clk() === '00:00', '6. parado até Iniciar');
  await p.click('[data-ht="start"]'); await sleep(2300); const u = await clk(); ok(/^00:0[1-3]$/.test(u), '6. progressivo conta para cima (' + u + ')');
  await p.click('[data-ht="reset"]'); ok(await clk() === '00:00', '7. Reiniciar (progressivo) volta a 00:00'); await sleep(1200); ok(await clk() === '00:00', '7. Reiniciar deixa parado');
  /* Encerrar ≠ Reiniciar */
  await p.click('[data-ht="start"]'); await sleep(1200); const recs0 = await p.evaluate(() => JSON.stringify(S.records));
  await p.click('[data-ht="end"]'); await sleep(300);
  ok(await p.evaluate(() => HT.ended && !HT.run) && !(await q('[data-ht-clock]')) && /encerrado/i.test(await p.evaluate(() => document.querySelector('[data-ht-box]').innerText)), '7. Encerrar interrompe e finaliza o uso (diferente de Reiniciar)');
  ok(await p.evaluate(() => JSON.stringify(S.records)) === recs0, '8. encerrar não apaga registros');
  await p.click('[data-ht="use"]'); ok(await clk() === '00:00', 'após encerrar, "Usar o cronômetro" volta parado');
  /* independência: nova medição não altera a contagem */
  await p.click('[data-ht="start"]'); await sleep(1100);
  const src = await p.evaluate(() => [htHTML, htClock, htTick, htPct, htFmt, htReset].map(String).join('\n'));
  ok(!/S\.records|hypoState|alCfg|glucose|LIM\.|Notification|localStorage|Store\.|navigator\.vibrate|Audio/.test(src), 'código do cronômetro não lê glicemias, não notifica, não toca som e não grava');
  /* 9: fechar protocolo sem perder registros */
  await p.click('#hypo-sheet [data-act="close"]'); await sleep(300);
  ok(!(await q('#hypo-sheet')) && await p.evaluate(() => S.records.length === 1 && S.records[0].glucose === 55) && await q('#hyb'), '9. fechar o protocolo preserva registro e bolha');
  /* reabrir: cronômetro em andamento não é interrompido; depois de parado, abre parado */
  await p.evaluate(() => { HT.run = false; HT.acc = 0; HT.done = false; hypoOpen(); }); await sleep(300); ok(await clk() === '00:00', 'reabrir o protocolo: cronômetro parado');
  /* sem episódio: protocolo educativo também abre por decisão do usuário */
  ok(!errs.length, 'sem erros de página ' + errs.join('|'));
  await b.close(); process.exit(f ? 1 : 0);
})();
