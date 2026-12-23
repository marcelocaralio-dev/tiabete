/* Build PÚBLICO no navegador: alimentos com carboidrato 0 e fibra não informada em todo o registro de refeições.
   Rodar depois de "GLUXO_PUBLICO=1 npm run build:web". */
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright');
const WWW = path.join(__dirname, '..', 'www');
if (!/window\.GLUXO_VERSAO = "publica"/.test(fs.readFileSync(path.join(WWW, 'index.html'), 'utf8'))) { console.error('www não é build público'); process.exit(2); }
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(WWW, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!f.startsWith(WWW) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('Content-Type', f.endsWith('.html') ? 'text/html; charset=utf-8' : f.endsWith('.json') ? 'application/json' : 'application/octet-stream'); fs.createReadStream(f).pipe(r); });
  await new Promise(res => srv.listen(0, '127.0.0.1', res));
  const b = await chromium.launch(), p = await b.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  let f = 0; const ok = (c, m) => { console.log((c ? 'OK    ' : 'FALHA ') + m); if (!c) f++; };
  const ev = (fn, a) => p.evaluate(fn, a), espera = ms => p.waitForTimeout(ms);
  const abre = async () => { await p.goto('http://127.0.0.1:' + srv.address().port + '/'); await espera(2000); await ev(() => ['tb-gate', 'tb-splash', 'lk'].forEach(i => { const e = document.getElementById(i); if (e) e.remove(); })); await p.waitForFunction(() => typeof FL !== 'undefined' && FL.idx && FL.idx.length > 10000, null, { timeout: 60000 }); };
  await abre();
  await ev(() => go('bolus')); await espera(300);
  await p.click('[data-bf="new"]'); await p.click('[data-bf="pick"][data-meal="almoco"]'); await espera(300);
  /* 1–3: frango cozido, carne e peixe da TACO pela busca real */
  const alvos = await ev(() => ['peito de frango cozido sem pele', 'picanha grelhada com gordura', 'merluza file assado'].map(q => { const r = flSearch(FL.idx, q, { limit: 20 }).find(x => x.ds === 'taco' && x.carb === 0 && x.fiber === null); return r && { q, id: r.id, name: r.name }; }));
  for (const [i, a] of alvos.entries()) {
    if (!a) { ok(false, 'alvo ' + i + ' não encontrado'); continue; }
    await ev(id => blfFoodSheet(flPromote(id, true), -1), a.id); await espera(200);
    await p.fill('#blf-sq', '100'); await p.dispatchEvent('#blf-sq', 'input');
    const folha = await ev(() => document.querySelector('#blf-sadd').closest('.sheet, dialog, #sheet, body').innerText);
    ok(await p.locator('#blf-sadd:not([disabled])').count() === 1 && !/Fibras\s*\n?\s*0([,.]0)?\s*g/i.test(folha), `${i + 1} ${a.name}: pode adicionar; fibra não aparece como 0 g`);
    await p.click('[data-bf="sadd"]'); await espera(200);
  }
  const est = () => ev(() => { const t = blSum('almoco'); return { n: blfItems().length, inv: t.inv, carb: t.carb, net: t.net, fib: blFib(t), itens: blfItems().map(it => blFood(it.f).fiber), dose: typeof blDoseOf }; });
  let s = await est();
  ok(s.n === 3 && s.inv === 0 && s.carb === 0 && s.net === 0, '4 carboidrato considerado é zero, sem item bloqueado');
  ok(s.fib === null && s.itens.every(x => x === null), '5 fibra continua null');
  const tela = await ev(() => document.querySelector('#bl').innerText);
  ok(/fibra não informada/i.test(tela) && !/Cadastro sem carboidratos/i.test(tela) && !/Fibras\s*0([,.]0)?\s*g/i.test(tela), '10 montagem: avisa fibra não informada, sem "0 g"');
  await p.click('#blf-go'); await espera(200);
  const rev = await ev(() => document.querySelector('#bl').innerText);
  await p.click('[data-bf="next"]'); await espera(200);
  const res = await ev(() => document.querySelector('#bl').innerText);
  ok([rev, res].every(t => !/Fibras\s*0([,.]0)?\s*g/i.test(t)) && /Fibras\s*—/i.test(res), '10 revisão e resultado mostram fibra "—"');
  await p.fill('#al-tm', '00:05'); await p.click('[data-bf="save"]'); await espera(400);
  const m1 = await ev(() => blMeals()[blMeals().length - 1]);
  ok(m1 && m1.its.length === 3 && m1.carb === 0 && m1.net === 0 && m1.fiber === null, '6 refeição salva com carboidrato 0 e fibra null');
  /* 7: fecha e reabre */
  await espera(1200); await abre();
  const m2 = await ev(id => blMeals().find(x => x.id === id), m1.id);
  ok(m2 && m2.fiber === null && m2.carb === 0 && m2.net === 0 && m2.its.length === 3, '7 reaberta: mesmos dados, fibra null');
  ok(await ev(ids => ids.every(i => S.bl.foods.find(x => x.cid === i).fiber === null), alvos.map(a => a.id)), '7 alimentos reabertos continuam com fibra null');
  await ev(() => go('historico')); await espera(500);
  await p.click('[data-key="m' + m1.id + '"]'); await espera(300);
  const det = await ev(() => document.body.innerText);
  ok(/Fibras\s*—/i.test(det) && !/fibras\s*0([,.]0)?\s*g/i.test(det), '10 histórico e detalhe sem "0 g" de fibra');
  /* 8 e 9: editar, salvar de novo e recalcular */
  await ev(() => closeSheet()); await ev(id => mfOpen(id), m1.id); await espera(300);
  await ev(() => { mcD.items[0].q = 250; });
  const salvou = await ev(() => mfSave());
  const m3 = await ev(id => blMeals().find(x => x.id === id), m1.id);
  ok(salvou === true && m3.its[0].q === 250 && m3.fiber === null && m3.net === 0 && !!m3.fed, '8 editada e salva novamente');
  await ev(() => blSave());
  const rec = await ev(m => { const t = blSum('_', { _: m.its.map(i => ({ f: i.f, q: i.q })) }); return { inv: t.inv, net: t.net, fib: blFib(t) }; }, m3);
  ok(rec.inv === 0 && rec.net === 0 && rec.fib === null, '9 recálculo sem erro');
  /* mistura com alimento de fibra informada e bloqueios */
  const mix = await ev(() => {
    const base = o => ({ basis: 'g', unit: 'g', gpu: 0, kcal: 1, prot: 0, fat: 0, ...o });
    S.bl.foods.push(base({ id: 'z', name: 'z', carb: 0, fiber: null }), base({ id: 'k', name: 'k', carb: 20, fiber: 2 }), base({ id: 'p', name: 'p', carb: 5, fiber: null }), base({ id: 'n', name: 'n', carb: null, fiber: null }), base({ id: 'g', name: 'g', carb: -1, fiber: null }));
    const c = id => blCalc({ f: id, q: 100 }), t = blSum('_', { _: [{ f: 'z', q: 100 }, { f: 'k', q: 100 }] });
    const r = { net: t.net, rec: blRecFib(t), p: c('p').why, n: c('n').why, g: c('g').why };
    S.bl.foods = S.bl.foods.filter(x => !['z', 'k', 'p', 'n', 'g'].includes(x.id)); return r;
  });
  ok(mix.net === 18 && mix.rec.fiber === 2 && mix.rec.fpar === 1, 'mistura: líquido 18 g e fibra marcada como parcial');
  ok(mix.p === 'dado', '11 carboidrato positivo sem fibra continua bloqueado');
  ok(mix.n === 'dado' && mix.g === 'dado' && await ev(() => FL.idx.every(e => !(e.r.bad && e.r.bad.length) || !flUsable(e.r))), '12 carb null, negativo e inconsistentes bloqueados');
  ok(!errs.length, 'sem erros de página ' + errs.join(' | '));
  await b.close(); srv.close(); console.log(f ? f + ' FALHA(S)' : 'ok'); process.exit(f ? 1 : 0);
})();
