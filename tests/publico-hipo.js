/* Hipoglicemia no build PÚBLICO: classificação, alerta, episódio e emergência preservados; sem orientação de tratamento nem aviso automático; o cronômetro manual é testado em publico-cronometro.js. Requer playwright e www público. */
const fs = require('fs'), path = require('path');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('playwright-core')); }   /* no CI: playwright-core + o Chrome do runner */
const EXE = process.env.GLUXO_CHROME || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const HTML = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
if (!/window\.GLUXO_VERSAO = "publica"/.test(HTML)) { console.error('www não é build público'); process.exit(2); }
(async () => {
  const b = await chromium.launch(EXE && !process.env.PLAYWRIGHT_BROWSERS_PATH && !fs.existsSync(chromium.executablePath()) ? { executablePath: EXE } : {}), p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + require('path').join(__dirname, '..', 'www', 'index.html')); await p.waitForTimeout(2000);
  const r = await p.evaluate(async () => {
    const o = {}; const now = Date.now();
    o.n1 = bandOf(65).txt; o.n2 = bandOf(50).txt;
    S.records = [{ id: 'h1', date: isoDate(new Date(now - 600e3)), time: '10:00', glucose: 52, source: 'manual', marks: ['hipo'], ts: now - 600e3 }, { id: 'h2', date: isoDate(new Date(now - 3600e3)), time: '09:00', glucose: 60, source: 'manual', ts: now - 3600e3 }];
    HE.st.active = { id: 'h1', ms: S.records.map(r => ({ id: r.id, ts: r.ts, date: r.date, time: r.time, glucose: r.glucose })) }; const st = hypoState(); o.estado = !!st; o.epis = hypoEpisodes(S.records).length;
    const txt = [hypoBanner(), st ? hypoCardHTML(st) : '', hypoSheet(), hypoProtoBody('orient'), hypoProtoBody('tratar'), hypoProtoBody('que')].join(' ');
    o.alerta = /Hipoglicemia/.test(txt); o.emergencia = /SAMU 192/.test(txt); o.plano = /plano de hipoglicemia combinado com seu médico|plano combinado com seu médico/.test(txt);
    o.proibidos = ['15 g', 'O que fazer agora', 'Como tratar', 'colheres', 'suco', 'Meça', 'Reavali', 'Próxima medição'].filter(s => txt.includes(s));
    o.minutos = /Reavali|intervalo configurado/.test(txt); o.marca3 = !!MARKS.hipo3; o.estat = typeof hypoEpisodes === 'function' && hypoEpisodes(S.records).length === 1 && typeof pubHipoNiveisContagem === 'function'; o.abas = HY_TABS.map(t => t[1]); o.semTimer = typeof hypoLeft === 'undefined' && typeof HYPO_STEP === 'undefined';
    try { o.ep = typeof heEpisodes === 'function' ? 'ok' : 'n/d'; } catch (e) { }
    return o;
  });
  console.log(JSON.stringify(r));
  let f = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); if (!c) f++; };
  ok(r.n1 === 'Hipoglicemia nível 1' && r.n2 === 'Hipoglicemia nível 2', 'classificação níveis 1/2'); ok(r.estado && r.alerta && r.epis >= 1, 'episódio e alerta visual'); ok(r.emergencia && r.plano, 'emergência SAMU 192 e orientação de seguir o plano');
  ok(!r.minutos && r.proibidos.length === 0, 'sem orientação de tratamento/aviso (' + r.proibidos.join(',') + ')'); ok(r.abas.join() === 'O que é,Orientações', 'abas só O que é/Orientações'); ok(r.semTimer, 'sem cronômetro/intervalo'); ok(!errs.length, 'sem erros de página ' + errs.join('|'));
  const fonte = HTML.replace(/\/\*[\s\S]*?\*\//g, '');
  ok(r.marca3, 'marcação manual do nível 3 (hipo3) presente'); ok(r.estat, 'histórico/estatísticas de hipoglicemia presentes');
  ok(!/GLUXO · medir de novo|Hora de medir novamente|Reavaliação de hipoglicemia|Minutos para medir de novo|Meça novamente/.test(fonte), 'sem notificação/aviso automático de nova medição no pacote');
  ok(!/data-k="hypoMin"/.test(fonte), 'sem seletor do intervalo de reavaliação');
  await b.close(); process.exit(f ? 1 : 0);
})();
