/* e2e do bundle público (rode antes: GLUXO_PUBLICO=1 npm run build:web): etiquetas, ids originais, valores, offline e tela pequena */
const http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const root = path.join(__dirname, '..', 'www');
let bad = 0; const ok = (c, m) => { console.log((c ? 'OK    ' : 'FALHA ') + m); if (!c) bad++; };
const srv = http.createServer((q, r) => { let p = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith(path.sep)) p += 'index.html'; fs.readFile(p, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': p.endsWith('.json') ? 'application/json' : p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); r.end(e ? '' : d); }); });
(async () => {
  await new Promise(r => srv.listen(0, r));
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 320, height: 640 } }), pg = await c.newPage(), errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  await pg.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await pg.goto(`http://localhost:${srv.address().port}/`);
  await pg.waitForFunction(() => typeof flImport === 'function' && typeof S !== 'undefined' && S.bl);
  await pg.evaluate(async () => { await flImport(); await flEnsure(); ftLoad(); });
  await pg.waitForFunction(() => FTU.tags);
  await c.setOffline(true); /* daqui em diante, sem rede */
  /* monta a zona de busca real numa caixa da largura da tela */
  const busca = q => pg.evaluate(q => { let z = document.getElementById('blf-zone'); if (!z) { z = document.createElement('div'); z.id = 'blf-zone'; z.style.cssText = 'position:fixed;inset:0;overflow:auto;background:#000;color:#fff;z-index:99999;padding:0 12px'; document.body.appendChild(z); } if (typeof blfPick === 'undefined' || !blfPick) return false; blfPick.q = q; z.innerHTML = blfZone(); return true; }, q);
  const estado = () => pg.evaluate(() => { const z = document.getElementById('blf-zone'), s = z.querySelector('.ft'); return { on: [...z.querySelectorAll('.ft-chip.on')].map(x => x.dataset.ft), chips: [...z.querySelectorAll('.ft-chip')].map(x => x.dataset.ft), rows: s ? [...s.querySelectorAll('[data-food]')].map(x => ({ id: x.dataset.food, t: x.querySelector('b').textContent, s: x.querySelector('small').textContent })) : [], txt: s ? s.textContent : '', over: z.scrollWidth - z.clientWidth, texto: /Busca por texto/.test(z.textContent) }; });
  const toca = v => pg.click(`[data-ft="${v}"]`);
  await pg.evaluate(() => { if (!S.blf && typeof blfStart === 'function') { } });
  ok(await busca('peito de frango frito'), 'busca renderiza');
  let e = await estado();
  ok(e.on.includes('corte:peito') && e.on.includes('preparo:frito') && e.rows.length > 1 && e.texto, 'alimento e preparo reconhecidos; busca por texto continua');
  ok(['cob:empanado', 'cob:enfarinhado', 'cob:retirado'].every(v => e.chips.includes(v)) && !e.chips.includes('cob:milanesa') && !e.chips.some(c => c.endsWith(':?')) && !/Não informado/.test(e.txt), 'só etiquetas com registro; sem "Não informado"');
  await toca('cob:empanado'); e = await estado();
  ok(e.rows.length && e.rows.every(r => /empanad/i.test(r.t) && !/removido|retirado|enfarinhad/i.test(r.t)), 'empanado não inclui removido nem enfarinhado');
  await toca('cob:empanado'); await toca('cob:retirado'); e = await estado();
  ok(e.rows.length && e.rows.every(r => /empanamento removido/.test(r.t)), 'desmarcar, voltar e trocar a escolha');
  ok(e.over <= 1, 'cabe em 320 px sem rolagem lateral');
  ok(!/\b(chicken|breast|fried|coated|skin|raw)\b/i.test(e.txt), 'nada em inglês no painel');
  /* id original e valores intactos ao levar para a biblioteca */
  const v = await pg.evaluate(id => { const cid = id.slice(4), r = FL.byId.get(cid), f = blFood(flPromote(cid)); return { cid: f.cid === cid, v: ['kcal', 'carb', 'prot', 'fat', 'fiber'].every(k => f[k] === r[k]), mine: ftOfFood(f).a }; }, e.rows[0].id);
  ok(v.cid && v.v && v.mine === 'frango', 'id e valores originais preservados');
  await busca('peito de frango frito'); const e2 = await estado();
  ok(e2.rows.some(r => !r.id.startsWith('cat:')) && !e2.rows.some(r => r.id === e.rows[0].id), 'registro copiado aparece uma vez, pela biblioteca da pessoa');
  /* alimento pessoal com o mesmo nome e valores diferentes não esconde o registro do catálogo */
  const dup = await pg.evaluate(() => { const r = FL.byId.get('taco:410'); S.bl.foods.push({ id: 'meu-x', name: r.name, basis: 'g', unit: 'g', kcal: 1, carb: 1, prot: 1, fat: 1, fiber: 0 }); const a = ftCands('frango').filter(x => x.f.name === r.name).map(x => x.id), b = flFind(r.name, 12).some(x => x.id === r.id); S.bl.foods.pop(); return { a, b }; });
  ok(dup.a.includes('meu-x') && dup.a.includes('cat:taco:410') && dup.b, 'mesmo nome, valores diferentes: os dois aparecem (etiquetas e texto)');
  await busca('frango à milanesa'); e = await estado();
  ok(e.on.includes('cob:milanesa') && e.rows.every(r => /milanesa/i.test(r.t)) && e.rows.length, 'milanesa não vira empanado');
  await busca('peito de frango à milanesa'); e = await estado();
  ok(!e.rows.length && /Nenhum registro compatível/.test(e.txt), 'sem correspondência exata: avisa e não troca de alimento');
  await busca('frango empanado'); e = await estado();
  ok(e.on.includes('cob:empanado') && e.rows.every(r => !/milanesa/i.test(r.t)), 'empanado não vira milanesa');
  for (const q of ['arroz', 'leite', 'carne', 'aipim']) { await busca(q); e = await estado(); console.log('      ', q, e.chips.slice(0, 8).join(' '), '|', e.rows.length); ok(e.rows.length > 0, 'painel: ' + q); }
  await busca('bolo de frango'); e = await estado(); ok(!e.rows.length && !e.chips.length, 'busca não entendida: só o texto, sem painel');
  /* fluxo real de refeição: digitar, tocar etiqueta, abrir o registro, adicionar */
  await pg.evaluate(() => { document.getElementById('blf-zone').remove(); ['tb-gate', 'tb-splash', 'lk'].forEach(i => { const x = document.getElementById(i); if (x) x.remove(); }); go('bolus'); });
  await pg.click('[data-bf="new"]'); await pg.click('[data-bf="pick"][data-meal="almoco"]');
  await pg.fill('#blf-s', 'peito de frango frito');
  await pg.waitForSelector('#blf-zone .ft'); await toca('cob:empanado');
  const alvo = await pg.locator('#blf-zone .ft [data-food^="cat:"]').first().getAttribute('data-food');
  await pg.locator(`#blf-zone .ft [data-food="${alvo}"]`).click();
  await pg.fill('#blf-sq', '150'); await pg.dispatchEvent('#blf-sq', 'input'); await pg.click('[data-bf="sadd"]');
  const add = await pg.evaluate(id => { const r = FL.byId.get(id.slice(4)), it = blfItems()[0], f = it && blFood(it.f), c = it && blCalc(it); return f && { cid: f.cid === r.id, carb: Math.abs(c.carb - r.carb * 1.5) < 1e-9 }; }, alvo);
  ok(add && add.cid && add.carb, 'refeição real: registro escolhido pelas etiquetas, offline, com o cálculo sobre os valores originais');
  /* Etapa 2.1: nome na refeição e no histórico; cópia editada x original na mesma busca */
  const t = await pg.evaluate(() => {
    const rec = [...FL.byId.values()].find(x => ftShow(x.name) !== x.name), id = flPromote(rec.id), f = blFood(id);
    const nome = f.name === ftShow(rec.name), hist = flLogName({ f: id, n: rec.name }) === ftShow(rec.name);
    f.carb = rec.carb + 9; flReconcileLib(); const nomeEd = blFood(id).name === ftShow(rec.name);
    const mine = flMine(S.bl.foods, x => ftShow(x).toLowerCase())(rec), o = flPromote(rec.id), g = blFood(o), again = flPromote(rec.id);
    const q = blFood(id), keys = ['kcal', 'carb', 'prot', 'fat', 'fiber'];
    return { nome, hist, nomeEd, mine: !mine, dois: o !== id && again === o && g.cid === rec.id && keys.every(k => g[k] === rec[k]) && q.carb === rec.carb + 9,
      tags: flTag(q, S.bl.foods) === 'Sua versão' && flTag(g, S.bl.foods) === 'Original' };
  });
  ok(t.nome && t.hist && t.nomeEd, 'mesmo nome na biblioteca e no histórico, também depois de editar');
  ok(t.mine && t.dois && t.tags, 'original e versão editada convivem, identificados, com valores separados e sem duplicar');
  /* Etapa 2.2: backup não mistura versões com unidade/porção/valores diferentes. */
  const merge22 = await pg.evaluate(() => {
    const saved = S.bl;
    const base = blDefault();
    const original = { id: 'cat-original', cid: 'usda-sr:900001', name: 'Alimento teste', basis: 'g', unit: 'g', gpu: 0, ref: 100, kcal: 100, carb: 20, prot: 2, fat: 1, fiber: 1, est: false };
    const porcao = { ...original, id: 'cat-porcao', unit: 'porção', gpu: 50 };
    const semCid = { ...original, id: 'local-distinto', cid: undefined, carb: 31 };
    S.bl = { ...base, foods: [original] };
    const prev = blMergePreview({ foods: [porcao, semCid], tpl: {}, days: {} });
    blMerge({ foods: [porcao, semCid], tpl: {}, days: {} }, {});
    const preserva = S.bl.foods.length === 3 &&
      S.bl.foods.some(x => x.id === 'cat-original' && x.carb === 20) &&
      S.bl.foods.some(x => x.id === 'cat-porcao' && x.unit === 'porção') &&
      S.bl.foods.some(x => x.name === 'Alimento teste' && x.carb === 31);
    const originalTela = { ...original, id: 'orig-tela' };
    const pessoalTela = { ...original, id: 'pessoal-tela', carb: 29, ps: 'assinatura-anterior' };
    S.bl.foods = [originalTela, pessoalTela];
    const html = blfItemRow({ f: 'orig-tela', q: 100 }, 0, []);
    const htmlP = blfItemRow({ f: 'pessoal-tela', q: 100 }, 0, []);
    S.bl = saved;
    return { prev: prev.foods.added === 2, preserva, original: /Original/.test(html), pessoal: /Sua versão/.test(htmlP) };
  });
  ok(merge22.prev && merge22.preserva, 'backup: versões distintas não são fundidas e valores/unidades permanecem separados');
  ok(merge22.original && merge22.pessoal, 'refeição: mostra Original/Sua versão na linha do alimento');
  ok(!errs.length, 'sem erros na página ' + errs.join(' / '));
  if (process.env.SHOT) { await busca('peito de frango frito'); await pg.screenshot({ path: process.env.SHOT }); }
  await b.close(); srv.close(); process.exit(bad ? 1 : 0);
})();
