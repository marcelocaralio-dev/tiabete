/* Hipoglicemia no build PÚBLICO: classificação, alerta, episódio e emergência preservados; sem orientação de tratamento, cronômetro ou aviso automático. Requer playwright e www público. */
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(), p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + require('path').join(__dirname, '..', 'www', 'index.html')); await p.waitForTimeout(2000);
  const r = await p.evaluate(async () => {
    const o = {}; const now = Date.now();
    o.n1 = bandOf(65).txt; o.n2 = bandOf(50).txt;
    S.records = [{ id: 'h1', date: isoDate(new Date(now - 600e3)), time: '10:00', glucose: 52, source: 'manual', marks: ['hipo'], ts: now - 600e3 }, { id: 'h2', date: isoDate(new Date(now - 3600e3)), time: '09:00', glucose: 60, source: 'manual', ts: now - 3600e3 }];
    HE.st.active = { id: 'h1', ms: S.records.map(r => ({ id: r.id, ts: r.ts, date: r.date, time: r.time, glucose: r.glucose })) }; const st = hypoState(); o.estado = !!st; o.epis = hypoEpisodes(S.records).length;
    const txt = [hypoBanner(), st ? hypoCardHTML(st) : '', hypoSheet(), hypoProtoBody('orient'), hypoProtoBody('tratar'), hypoProtoBody('que')].join(' ');
    o.alerta = /Hipoglicemia/.test(txt); o.emergencia = /SAMU 192/.test(txt); o.plano = /plano de hipoglicemia combinado com seu médico|plano combinado com seu médico/.test(txt);
    o.proibidos = ['15 g', 'O que fazer agora', 'Como tratar', 'colheres', 'suco', 'Meça', 'Reavali', 'Próxima medição'].filter(s => txt.includes(s));
    o.minutos = /\d+ min/.test(txt); o.abas = HY_TABS.map(t => t[1]); o.semTimer = typeof hypoLeft === 'undefined' && typeof HYPO_STEP === 'undefined';
    try { o.ep = typeof heEpisodes === 'function' ? 'ok' : 'n/d'; } catch (e) { }
    return o;
  });
  console.log(JSON.stringify(r));
  let f = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); if (!c) f++; };
  ok(r.n1 === 'Hipoglicemia nível 1' && r.n2 === 'Hipoglicemia nível 2', 'classificação níveis 1/2'); ok(r.estado && r.alerta && r.epis >= 1, 'episódio e alerta visual'); ok(r.emergencia && r.plano, 'emergência SAMU 192 e orientação de seguir o plano');
  ok(!r.minutos && r.proibidos.length === 0, 'sem orientação de tratamento/aviso (' + r.proibidos.join(',') + ')'); ok(r.abas.join() === 'O que é,Orientações', 'abas só O que é/Orientações'); ok(r.semTimer, 'sem cronômetro/intervalo'); ok(!errs.length, 'sem erros de página ' + errs.join('|'));
  await b.close(); process.exit(f ? 1 : 0);
})();
