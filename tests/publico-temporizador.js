/* Build PÚBLICO: temporizador opcional do protocolo de hipoglicemia: desligado por padrão, só por ação do usuário, independente de dados glicêmicos e sem texto clínico. */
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
  const clk = () => p.evaluate(() => (document.getElementById('pub-tmr-clk') || {}).textContent || null);
  const dlg = () => p.evaluate(() => (document.getElementById('hy-proto') || {}).innerText || '');
  const calls = []; await p.exposeFunction('nota', () => { });
  await p.evaluate(() => { window.__notif = 0; try { const N = window.Notification; window.Notification = function () { window.__notif++; }; window.Notification.permission = N ? N.permission : 'denied'; window.Notification.requestPermission = () => { window.__notif++; return Promise.resolve('denied'); }; } catch (e) { } });
  const recs0 = await p.evaluate(() => JSON.stringify(S.records));
  await p.evaluate(() => hypoProtoDialog()); await p.waitForTimeout(200);
  ok(await clk() === null && /Ativar temporizador/.test(await dlg()), 'protocolo abre com temporizador desativado (só o controle discreto)');
  await p.waitForTimeout(1500); ok(await clk() === null, 'não inicia sozinho');
  await p.click('[data-tmr="on"]'); await p.waitForTimeout(1300);
  ok(await clk() === '00:00', 'ativar não inicia a contagem (' + await clk() + ')');
  await p.click('[data-tmr="start"]'); await p.waitForTimeout(2300);
  const a = await clk(); ok(/^00:0[1-3]$/.test(a), 'iniciar: conta (' + a + ')');
  await p.click('[data-tmr="pause"]'); const pz = await clk(); await p.waitForTimeout(1500);
  ok(await clk() === pz, 'pausar: congela (' + pz + ')');
  await p.click('[data-tmr="start"]'); await p.waitForTimeout(1300);
  ok(/Pausar/.test(await dlg()) && (await clk()) > pz, 'retomar: continua a partir do valor pausado (' + await clk() + ')');
  await p.click('[data-tmr="reset"]'); await p.waitForTimeout(1200);
  ok(await clk() === '00:00', 'reiniciar: zera e pausa');
  await p.click('[data-tmr="off"]'); ok(await clk() === null && /Ativar temporizador/.test(await dlg()), 'encerrar: desativa e volta ao controle discreto');
  await p.click('[data-tmr="on"]'); ok(await clk() === '00:00', 'reativar começa do zero, parado');
  const txt = await dlg(); await p.click('[data-tmr="start"]');
  ok(!/reavali|repet|resolvid|recuper|tratar|dose|g de carboidrato|pr[óo]xima medi|monitor|segur/i.test(await dlg()), 'texto do temporizador sem linguagem clínica');
  ok(/Orienta|O que é/i.test(await dlg()) && /SAMU 192/.test(await p.evaluate(() => hypoProtoBody('orient'))), 'conteúdo informativo do protocolo preservado');
  const src = await p.evaluate(() => [pubTmrHTML, pubTmrClock, pubTmrRefresh, pubTmrTick].map(String).join('\n') + String(pubTmr));
  ok(!/hypoState|S\.records|S\.alerts|alCfg|glucose|LIM\.|Notification|localStorage|alSave|blSave|\bsave\(/.test(src), 'código do temporizador não lê glicemias/episódios/configurações, não notifica e não grava');
  ok(await p.evaluate(() => window.__notif) === 0, 'nenhuma notificação/permissão solicitada');
  ok(await p.evaluate(() => JSON.stringify(S.records)) === recs0, 'registros glicêmicos intactos');
  ok(!errs.length, 'sem erros de página ' + errs.join('|'));
  await b.close(); process.exit(f ? 1 : 0);
})();
