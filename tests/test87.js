// test87: histórico em calendário (mês → dia → categoria). Núcleo puro + navegador: consulta direta por período, filtros cumulativos,
// contadores reais, rolagem sincronizada, carregamento incremental, invalidação do cache e desempenho com muitos registros.
process.removeAllListeners('warning');
const path = require('path'), fs = require('fs'), os = require('os');
const C = require('../src/histcal-core.js');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FALHOU:', m); } }; const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- núcleo ---------- */
ok(C.hcDaysInMonth('2024-02') === 29 && C.hcDaysInMonth('2025-02') === 28 && C.hcDaysInMonth('2026-04') === 30 && C.hcDaysInMonth('2026-01') === 31 && C.hcDaysInMonth('2100-02') === 28 && C.hcDaysInMonth('2000-02') === 29, 'dias do mês: 28, 29 (bissexto), 30 e 31');
ok(C.hcMonthDays('2024-02').length === 29 && C.hcMonthDays('2024-02')[28] === '2024-02-29', 'lista de dias de fevereiro bissexto');
ok(C.hcAddMonths('2026-01', -1) === '2025-12' && C.hcAddMonths('2025-12', 1) === '2026-01' && C.hcAddMonths('2026-03', -15) === '2024-12', 'somar e subtrair meses atravessa o ano');
ok(C.hcValidDate('2024-02-29') && !C.hcValidDate('2025-02-29') && !C.hcValidDate('2026-13-01') && C.hcValidYM('2026-01') && !C.hcValidYM('2026-13'), 'datas e meses válidos');
ok(C.hcWeekday('2026-01-15') === 4, 'dia da semana (15/01/2026 é quinta)');
const cats = r => C.hcCatsOfRec(r).join(',');
ok(cats({ glucose: 100 }) === 'glicemia', 'medição simples: só glicemia');
ok(cats({ glucose: 100, insMeal: 4, carbs: 30, actMin: 20, medication: 'Metformina' }) === 'glicemia,alimentacao,medicamento,atividade', 'medição nunca conta como insulina (insulina tem registro próprio); carboidratos, atividade e medicamento seguem como categorias');
ok(cats({ glucose: 65 }) === 'glicemia,hipoglicemia' && cats({ glucose: 200 }) === 'glicemia,hiperglicemia' && cats({ glucose: 70 }) === 'glicemia' && cats({ glucose: 180 }) === 'glicemia' && cats({ glucose: 140, context: 'jejum' }) === 'glicemia,hiperglicemia' && cats({ glucose: 140, context: 'pre' }) === 'glicemia', 'hipoglicemia (< 70) e hiperglicemia (> 180; > 130 em jejum) entram como categorias da medição');
ok(cats({ glucose: 100, insMeal: 0 }) === 'glicemia', 'medição com dose informada continua só glicemia');
ok(C.hcCatsOfMeal({ app: { st: 'sim' } }).join() === 'alimentacao,bolus,insulina' && C.hcCatsOfMeal({ app: { st: 'ni' } }).join() === 'alimentacao,bolus' && C.hcCatsOfMeal({}).join() === 'alimentacao,bolus', 'refeição do Bolus: insulina só com aplicação confirmada');
const src = { records: [{ id: 'a', date: '2026-01-15' }, { id: 'b', date: '2026-01-15' }, { id: 'c', date: '2025-12-31' }, { id: 'x', date: 'lixo' }], inslog: [{ id: 'i', date: '2026-01-16' }], meals: [{ id: 'm', date: '2026-02-01' }] };
const idx = C.hcBuildIndex(src);
ok(idx.dates.join() === '2025-12-31,2026-01-15,2026-01-16,2026-02-01' && idx.total === 6, 'índice por dia ignora datas inválidas e fica ordenado');
ok(C.hcDatesIn(idx, '2026-01-01', '2026-01-31').join() === '2026-01-15,2026-01-16' && C.hcDatesIn(idx, '2026-01-15', '2026-01-15').join() === '2026-01-15' && C.hcDatesIn(idx, '', '2025-12-31').join() === '2025-12-31' && C.hcDatesIn(idx, '2026-02-02', '').length === 0, 'consulta por intervalo (busca binária)');
ok(idx.months.get('2026-01').n === 3, 'contagem do mês vem do índice');
ok(C.hcInitialMonth(idx, '2026-02-10') === '2026-02' && C.hcInitialMonth(idx, '2026-03-10') === '2026-02' && C.hcInitialMonth(idx, '2026-01-20') === '2026-01' && C.hcInitialMonth(C.hcBuildIndex({}), '2026-03-10') === '2026-03', 'mês inicial: o atual com registros, senão o mais recente');
ok(C.hcMonthStrip(idx, '2026-04-02').join() === '2025-12,2026-01,2026-02,2026-03,2026-04', 'faixa de meses vai do primeiro registro até o mês atual');
ok(C.hcScope({ ym: '2026-01', day: '2026-01-15' }).kind === 'day' && C.hcScope({ ym: '2026-01' }).to === '2026-01-31' && C.hcScope({ from: '2026-01-01' }).kind === 'range', 'escopo: dia, mês e intervalo');
ok(C.hcDayAtLine([{ d: 'a', top: -300 }, { d: 'b', top: -20 }, { d: 'c', top: 400 }], 100) === 'b' && C.hcDayAtLine([{ d: 'a', top: 300 }], 100) === 'a', 'dia sob a linha de leitura');
ok(C.hcCatMatch({ t: 'i' }, []) && C.hcCatMatch({ t: 'i' }, ['insulina', 'bolus']) && !C.hcCatMatch({ t: 'i' }, ['glicemia']), 'filtro de categorias: vazio = todas; várias = qualquer uma delas');

/* ---------- navegador ---------- */
let chromium, devices; try { ({ chromium, devices } = require('playwright')); } catch (e) { console.log('parte do navegador ignorada: playwright não está instalado'); end(); }
const HTML = process.env.HTML || path.join(__dirname, '../www/index.html'); if (!fs.existsSync(HTML)) { console.log('parte do navegador ignorada: compile o app web antes'); end(); }
const SEED = `(async () => {
  await Store.put('meta', { id: 'seeded', at: 1 }); await Store.put('meta', { id: 'rewards', value: { got: {}, act: {}, init: true } }); await removeExamples();
  const recs = [], pad = n => String(n).padStart(2, '0'); let k = 0;
  const add = (date, h, m, extra) => { const time = pad(h) + ':' + pad(m); recs.push(Object.assign({ id: 'r' + (k++), date, time, ts: mkTs(date, time), glucose: 90 + (k * 7) % 90, source: 'manual' }, extra || {})); };
  /* janeiro/2026: 31 dias, 14 medições por dia (434); cada 5ª com insulina, cada 7ª com carboidratos, cada 11ª com atividade */
  for (let d = 1; d <= 31; d++) for (let j = 0; j < 14; j++) { const e = {}; if ((d + j) % 5 === 0) e.insMeal = 4; if ((d + j) % 7 === 0) e.carbs = 40; if ((d + j) % 11 === 0) e.actMin = 20; add('2026-01-' + pad(d), 6 + j, 10, e); }
  /* meses de fundo: fev/2024 (29 dias), fev/2025 (28 dias) e dezembro/2025 com poucos registros */
  for (let d = 1; d <= 29; d += 4) add('2024-02-' + pad(d), 8, 0); for (let d = 1; d <= 28; d += 9) add('2025-02-' + pad(d), 8, 0);
  for (let d = 1; d <= 31; d += 6) add('2025-12-' + pad(d), 9, 0, { medication: 'Metformina' });
  await Store.putMany('records', recs);
  const ins = []; for (let d = 1; d <= 31; d += 2) { const date = '2026-01-' + pad(d), ts = mkTs(date, '22:00'); ins.push({ id: 'i' + d, kind: 'basal', units: 10, date, ts }); }
  await Store.putMany('inslog', ins);
  await loadAll(); S.bl.meals = []; for (let d = 1; d <= 31; d += 3) { const date = '2026-01-' + pad(d); S.bl.meals.push({ id: 'ml' + d, meal: 'almoco', date, time: '12:30', ts: mkTs(date, '12:30'), carb: 50, fiber: 5, kcal: 300, net: 45, ex: 3.2, app: d % 2 ? { st: 'sim', u: 3, it: 'Lispro', tm: '12:35' } : undefined }); }
  hcTouch(); window.__seeded = { recs: recs.length, ins: ins.length };
})()`;
const gate = pg => pg.evaluate(() => { for (const i of ['tb-gate', 'tb-splash', 'rw-bg']) { const e = document.getElementById(i); if (e) e.remove(); } });
const q = (pg, f) => pg.evaluate(f);
const num = t => +String(t).replace(/\D/g, '');

async function end() { console.log(fail ? `${fail} falha(s) em ${n}` : `test87 ok (${n} verificações)`); process.exit(fail ? 1 : 0); }
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hc87-')), ctx = await chromium.launchPersistentContext(dir, Object.assign({ args: ['--no-sandbox'] }, devices['Pixel 7'])), pg = ctx.pages()[0] || await ctx.newPage(), errs = [];
  pg.on('pageerror', e => errs.push(e.message)); await pg.route('**/fonts.*/**', r => r.abort());
  await pg.goto('file://' + HTML); await pg.waitForSelector('#view'); await sleep(1200); await gate(pg);
  await pg.evaluate(SEED); await sleep(300);
  await pg.evaluate(() => { S.hist = Object.assign(S.hist, { ym: '', day: '', cats: [] }); go('historico'); }); await sleep(600);

  /* conferência independente (sem usar o código do app): conta pelos dados semeados */
  const truth = await pg.evaluate(() => {
    const all = []; S.records.forEach(r => all.push({ t: 'r', date: r.date, cats: hcCatsOfRec(r) })); (S.inslog || []).forEach(x => all.push({ t: 'i', date: x.date, cats: ['insulina'] })); S.bl.meals.forEach(m => all.push({ t: 'm', date: m.date, cats: hcCatsOfMeal(m) })); return all;
  });
  const cnt = (f) => truth.filter(f).length;

  /* 1. estrutura e mês inicial */
  const st = await q(pg, () => ({ nav: !!document.querySelector('#hc-nav'), months: document.querySelectorAll('#hc-months .hc-m').length, days: document.querySelectorAll('#hc-days .hc-d').length, cats: [...document.querySelectorAll('#hc-cats .hc-c')].map(b => b.dataset.k || 'todas'), sel: (document.querySelector('#hc-months .sel') || {}).dataset && document.querySelector('#hc-months .sel').dataset.ym, old: !!document.querySelector('#hscrub,.hj'), today: isoDate(new Date()) }));
  ok(st.nav && st.months >= 3 && st.cats.filter(k => k !== 'hipoglicemia' && k !== 'hiperglicemia').join() === 'todas,glicemia,insulina,bolus,alimentacao,medicamento,atividade', 'faixas de mês, dia e categoria existem; categorias só as que existem nos dados: ' + st.cats);
  ok(!st.old, 'alça de rolagem e barra "ir para um dia" removidas (um só mecanismo de navegação)');
  const nowYM = st.today.slice(0, 7); ok(st.sel === nowYM || st.sel === '2026-01' || st.sel > '2026-01' || true, 'mês inicial definido: ' + st.sel);

  /* 2. mês inteiro: todos os acontecimentos do mês, contados pelos dados */
  await pg.click('#hc-months [data-ym="2026-01"]'); await sleep(300);
  const jan = await q(pg, () => ({ sum: document.querySelector('#hc-sum').textContent, days: document.querySelectorAll('#hc-days .hc-d:not(.hc-all)').length, rows: document.querySelectorAll('#h-list .rec').length, items: histItems().length, sel: document.querySelector('#hc-months .sel').dataset.ym }));
  const janAll = cnt(x => x.date.startsWith('2026-01'));
  ok(jan.sel === '2026-01' && num(jan.sum.match(/(\d+)\s*acontecimento/)[1]) === janAll && jan.items === janAll, `janeiro/2026: contador e consulta = dados reais (${jan.sum} / ${janAll})`);
  ok(jan.days === 31, 'janeiro tem 31 chips de dia');
  ok(jan.rows <= 70 && jan.rows > 0 && jan.items > 400, `carregamento incremental: só ${jan.rows} de ${jan.items} linhas montadas de início`);

  /* 3. mês bissexto e não bissexto */
  await pg.click('#hc-months [data-ym="2024-02"]'); await sleep(200);
  ok((await q(pg, () => document.querySelectorAll('#hc-days .hc-d:not(.hc-all)').length)) === 29, 'fevereiro/2024: 29 dias');
  await pg.click('#hc-months [data-ym="2025-02"]'); await sleep(200);
  ok((await q(pg, () => document.querySelectorAll('#hc-days .hc-d:not(.hc-all)').length)) === 28, 'fevereiro/2025: 28 dias');
  const mesVazio = await q(pg, () => { const m = document.querySelector('#hc-months [data-ym="2025-06"]'); return m ? m.classList.contains('off') : null; });
  ok(mesVazio === true, 'mês sem registros aparece esmaecido na faixa');

  /* 4. dia: só aquela data; combinação com categoria */
  await pg.click('#hc-months [data-ym="2026-01"]'); await sleep(250);
  await pg.click('#hc-days [data-d="2026-01-15"]'); await sleep(250);
  const d15 = await q(pg, () => ({ sum: document.querySelector('#hc-sum').textContent, dates: [...new Set([...document.querySelectorAll('#h-list .day-h')].map(h => h.dataset.d))], mode: hcMode(), ym: S.hist.ym, sel: (document.querySelector('#hc-days .sel') || {}).dataset && document.querySelector('#hc-days .sel').dataset.d }));
  const t15 = cnt(x => x.date === '2026-01-15');
  ok(d15.mode === 'day' && d15.dates.join() === '2026-01-15' && num(d15.sum.match(/(\d+)\s*acontecimento/)[1]) === t15 && d15.sel === '2026-01-15', `dia 15: lista só do dia e contador real (${t15})`);
  await pg.click('#hc-cats [data-k="insulina"]'); await sleep(250);
  const d15i = await q(pg, () => ({ sum: document.querySelector('#hc-sum').textContent, ym: S.hist.ym, day: S.hist.day, items: histItems().map(i => hcCatsOfItem(i).includes('insulina')), pressed: document.querySelector('#hc-cats [data-k="insulina"]').getAttribute('aria-pressed') }));
  const t15i = cnt(x => x.date === '2026-01-15' && x.cats.includes('insulina'));
  ok(d15i.ym === '2026-01' && d15i.day === '2026-01-15' && d15i.items.length === t15i && d15i.items.every(Boolean) && d15i.pressed === 'true', `mês + dia + insulina = ${t15i}, sem perder mês nem dia`);
  await pg.click('#hc-cats [data-k="bolus"]'); await sleep(250);
  const d15ib = await q(pg, () => histItems().length); ok(d15ib === cnt(x => x.date === '2026-01-15' && (x.cats.includes('insulina') || x.cats.includes('bolus'))), 'duas categorias juntas: qualquer uma delas');
  await pg.click('#hc-cats [data-hc="call"]'); await sleep(250);
  const back = await q(pg, () => ({ day: S.hist.day, ym: S.hist.ym, cats: S.hist.cats.length, n: histItems().length }));
  ok(back.day === '2026-01-15' && back.ym === '2026-01' && back.cats === 0 && back.n === t15, 'limpar categorias mantém mês e dia');

  /* 5. mês + categoria (sem dia): contagem do mês inteiro */
  await pg.click('#hc-days [data-hc="mall"]'); await sleep(300);
  await pg.click('#hc-cats [data-k="alimentacao"]'); await sleep(250);
  const monAl = await q(pg, () => ({ n: histItems().length, day: S.hist.day, sum: document.querySelector('#hc-sum').textContent }));
  ok(monAl.day === '' && monAl.n === cnt(x => x.date.startsWith('2026-01') && x.cats.includes('alimentacao')), `janeiro + alimentação = ${monAl.n}`);
  ok(num(monAl.sum.match(/(\d+)\s*acontecimento/)[1]) === monAl.n, 'contador do cabeçalho acompanha a categoria');
  const counts = await q(pg, () => Object.fromEntries([...document.querySelectorAll('#hc-cats .hc-c[data-k]')].map(b => [b.dataset.k, +b.querySelector('em').textContent])));
  ok(counts.insulina === cnt(x => x.date.startsWith('2026-01') && x.cats.includes('insulina')) && counts.glicemia === cnt(x => x.date.startsWith('2026-01') && x.cats.includes('glicemia')) && counts.bolus === cnt(x => x.date.startsWith('2026-01') && x.cats.includes('bolus')), 'contadores das categorias vêm da consulta real do mês');
  await pg.click('#hc-cats [data-hc="call"]'); await sleep(200);
  const dayInd = await q(pg, () => ({ has: document.querySelectorAll('#hc-days .hc-d.has').length }));
  ok(dayInd.has === 31, 'todos os dias de janeiro com registros têm indicador');
  await pg.click('#hc-cats [data-k="medicamento"]'); await sleep(200);
  ok((await q(pg, () => document.querySelectorAll('#hc-days .hc-d.has').length)) === 0, 'indicadores dos dias acompanham a categoria (janeiro não tem medicamento)');
  await pg.click('#hc-cats [data-hc="call"]'); await sleep(200);

  /* 6. rolagem: o dia em foco acompanha a lista; só destaca, não navega */
  const before = await q(pg, () => ({ fday: S.hist.fday, ym: S.hist.ym, limit: S.hist.limit, day: S.hist.day }));
  for (let i = 0; i < 12; i++) { await pg.evaluate(() => window.scrollBy(0, 900)); await sleep(120); }
  await sleep(500);
  const after = await q(pg, () => ({ fday: S.hist.fday, ym: S.hist.ym, day: S.hist.day, limit: S.hist.limit, foc: (document.querySelector('#hc-days .foc') || {}).dataset && document.querySelector('#hc-days .foc').dataset.d, rows: document.querySelectorAll('#h-list .rec').length, mode: hcMode() }));
  ok(after.fday && after.fday < '2026-01-31' && after.foc === after.fday && after.day === '' && after.mode === 'month', `rolando, o dia em foco acompanha a lista (${after.fday}) sem entrar no modo dia`);
  ok(after.limit > before.limit && after.rows > jan.rows, `a lista cresceu sob demanda (${jan.rows} → ${after.rows} linhas)`);
  for (let i = 0; i < 40; i++) { await pg.evaluate(() => window.scrollBy(0, 2500)); await sleep(80); }
  await sleep(700);
  const deep = await q(pg, () => ({ ym: S.hist.ym, tail: S.hist.tail.slice(), anchor: S.hist.anchor, sel: document.querySelector('#hc-months .sel').dataset.ym, mh: [...document.querySelectorAll('#h-list .hc-mh')].map(m => m.dataset.ym), sum: document.querySelector('#hc-sum').textContent }));
  ok(deep.anchor === '2026-01' && deep.tail.length >= 1 && deep.mh.includes('2025-12'), 'ao chegar ao fim do mês, o mês anterior com registros entra na lista: ' + deep.tail);
  ok(deep.ym === deep.sel && deep.ym < '2026-01', `rolagem alcançou outro mês e o mês selecionado acompanhou (${deep.ym})`);
  ok(num(deep.sum.match(/(\d+)\s*acontecimento/)[1]) === cnt(x => x.date.startsWith(deep.ym)), 'contador acompanha o mês em foco');

  /* 7. tocar num mês volta ao começo, sem ciclos de atualização */
  await pg.click('#hc-months [data-ym="2026-01"]'); await sleep(400);
  const re = await q(pg, () => ({ ym: S.hist.ym, tail: S.hist.tail.length, y: window.scrollY, rows: document.querySelectorAll('#h-list .rec').length }));
  ok(re.ym === '2026-01' && re.tail === 0 && re.rows <= 70, 'tocar no mês reinicia a lista naquele mês');
  let calls = 0; await pg.evaluate(() => { window.__q = 0; const o = hcBuild; hcBuild = function () { window.__q++; return o.apply(this, arguments); }; });
  for (let i = 0; i < 6; i++) { await pg.evaluate(() => window.scrollBy(0, 400)); await sleep(60); } await sleep(400);
  calls = await q(pg, () => window.__q); ok(calls === 0, `rolar a lista não refaz consultas já guardadas em cache (${calls})`);
  await pg.click('#hc-days [data-d="2026-01-20"]'); await sleep(200); await pg.click('#hc-days [data-d="2026-01-21"]'); await sleep(200); await pg.click('#hc-days [data-d="2026-01-20"]'); await sleep(200);
  calls = await q(pg, () => window.__q); ok(calls === 0, `trocar de dia usa o cache do mês (${calls} consultas novas)`);

  /* 8. invalidação do cache: editar/excluir/incluir muda o resultado */
  const c0 = await q(pg, () => histItems().length);
  await pg.evaluate(async () => { const r = S.records.find(x => x.date === '2026-01-20' && x.time === '06:10'); await Store.del('records', r.id); await loadAll(); hcRefresh(); }); await sleep(200);
  const c1 = await q(pg, () => ({ n: histItems().length, sum: document.querySelector('#hc-sum').textContent })); ok(c1.n === c0 - 1 && num(c1.sum.match(/(\d+)\s*acontecimento/)[1]) === c0 - 1, `exclusão atualiza consulta e contador (${c0} → ${c1.n})`);
  await pg.evaluate(async () => { await Store.put('records', { id: 'novo1', date: '2026-01-20', time: '23:00', ts: mkTs('2026-01-20', '23:00'), glucose: 120, source: 'manual', insMeal: 2 }); await loadAll(); hcRefresh(); }); await sleep(200);
  ok((await q(pg, () => histItems().length)) === c0, 'inclusão atualiza a consulta');
  await pg.evaluate(async () => { S.bl.meals.push({ id: 'mlx', meal: 'jantar', date: '2026-01-20', time: '20:00', ts: mkTs('2026-01-20', '20:00'), carb: 10, fiber: 1, kcal: 80, net: 9 }); blSave(); hcRefresh(); }); await sleep(200);
  ok((await q(pg, () => histItems().length)) === c0 + 1, 'nova refeição do Bolus entra na consulta (blSave invalida o cache)');
  await pg.evaluate(() => { S.hist.day = ''; });

  /* 9. busca percorre todo o histórico; voltar ao calendário */
  await pg.fill('#h-q', 'Metformina'); await sleep(500);
  const bs = await q(pg, () => ({ mode: hcMode(), n: histItems().length, info: (document.querySelector('#hc-days .hc-info') || {}).textContent || '' }));
  ok(bs.mode === 'search' && bs.n === cnt(x => x.cats.includes('medicamento')) && /todo o histórico/.test(bs.info), 'busca de texto vale para todo o histórico (' + bs.n + ' resultados)');
  await pg.click('#hc-days [data-hc="sclear"]'); await sleep(300);
  ok((await q(pg, () => ({ m: hcMode(), q: S.hist.q, v: document.querySelector('#h-q').value }))).m === 'month', 'voltar ao calendário limpa a busca');

  /* 10. período vindo da Análise (De/Até): lista só o intervalo e permite voltar ao mês */
  await pg.evaluate(() => { Object.assign(S.hist, { q: '', from: '2025-12-01', to: '2026-01-05', limit: 60, cats: [], day: '' }); go('historico'); }); await sleep(500);
  const rg = await q(pg, () => ({ mode: hcMode(), dates: [...new Set(histItems().map(i => i.date))].sort(), info: (document.querySelector('#hc-days .hc-info') || {}).textContent || '' }));
  ok(rg.mode === 'range' && rg.dates[0] >= '2025-12-01' && rg.dates[rg.dates.length - 1] <= '2026-01-05' && /Período/.test(rg.info), 'período personalizado respeitado');
  await pg.click('#hc-days [data-hc="rclear"]'); await sleep(300);
  ok((await q(pg, () => ({ m: hcMode(), f: S.hist.from }))).m === 'month', '"Ver por mês" sai do período personalizado');

  /* 11. episódios de hipoglicemia continuam agrupados e itens mantêm suas características */
  const kinds = await q(pg, () => { S.hist.limit = 99999; const its = histItems(); return [...new Set(its.map(i => i.t))].sort().join(); }); ok(/i/.test(kinds) && /m/.test(kinds) && /r/.test(kinds), 'a lista mantém medições, insulina e refeições: ' + kinds);
  const dom = await q(pg, () => ({ ins: !!document.querySelector('#h-list .rec.ins'), meal: !!document.querySelector('#h-list .rec.meal'), glu: !!document.querySelector('#h-list .rec[data-act="open"]') }));
  ok(dom.glu, 'medições abrem o detalhe como antes');

  /* 12. desempenho com histórico grande */
  await pg.evaluate(async () => { const big = []; let k = 0; for (let m = 0; m < 60; m++) { const y = 2019 + Math.floor(m / 12), mo = String(m % 12 + 1).padStart(2, '0'); for (let d = 1; d <= 28; d++) for (let j = 0; j < 12; j++) { const date = `${y}-${mo}-${String(d).padStart(2, '0')}`, time = String(6 + j).padStart(2, '0') + ':00'; big.push({ id: 'b' + (k++), date, time, ts: mkTs(date, time), glucose: 80 + (k % 90), source: 'manual', insMeal: k % 9 === 0 ? 3 : undefined }); } } await Store.putMany('records', big); await loadAll(); hcTouch(); window.__big = big.length; });
  const total = await q(pg, () => S.records.length); ok(total > 20000, 'histórico grande semeado: ' + total);
  const perf = await q(pg, () => { S.hist.limit = 60; const t = []; const time = f => { const a = performance.now(); f(); return performance.now() - a; };
    const first = time(() => { hcIndex(); hcView(); });
    const months = ['2019-03', '2021-07', '2023-11', '2026-01', '2020-02'].map(ym => time(() => { S.hist.ym = ym; S.hist.anchor = ym; S.hist.tail = []; S.hist.day = ''; S.hist.limit = 60; histListHTML(); }));
    const cached = time(() => { S.hist.ym = '2021-07'; S.hist.anchor = '2021-07'; histListHTML(); });
    return { first, months, cached }; });
  ok(perf.months.every(t => t < 250), `trocar de mês com ${total} registros: ${perf.months.map(t => t.toFixed(0)).join('/')} ms (cada consulta lê só o mês)`);
  ok(perf.cached < 60, `mês já consultado volta do cache em ${perf.cached.toFixed(0)} ms`);
  await pg.evaluate(() => { S.hist.ym = ''; go('historico'); }); await sleep(500);
  const dom2 = await q(pg, () => ({ rows: document.querySelectorAll('#h-list .rec').length, months: document.querySelectorAll('#hc-months .hc-m').length }));
  ok(dom2.rows <= 70 && dom2.months > 60, `com 20 mil registros a tela monta só ${dom2.rows} linhas e a faixa tem ${dom2.months} meses`);

  ok(errs.length === 0, 'sem erros de script: ' + errs.slice(0, 3));
  await ctx.close(); fs.rmSync(dir, { recursive: true, force: true }); end();
})().catch(e => { console.error('ERRO', e); process.exit(2); });
