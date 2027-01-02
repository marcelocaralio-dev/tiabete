// test86: tela inicial padronizada: mesma tela para gratuito e Premium, catálogo em Cards e Indicadores, cadeado nos itens Premium e sem lacunas.
const C = require('../src/inicio-core.js'), H = require('../src/homebase-core.js'), fs = require('fs'), path = require('path'), os = require('os'), ROOT = path.join(__dirname, '..');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FALHOU:', m); } };
const DEF = 'evotrat,trat,hba,per,hipo,hiper,evo,cmp', PREM = ['var', 'dist', 'eventos', 'hoje', 'ind-tend', 'ind-var', 'ind-hoje', 'ind-dist', 'ind-eventos'];
/* ---- lógica pura ---- */
ok(C.inVisible(C.IN_DEF()).join() === DEF, 'padrão: ordem pedida');
ok(C.IN_PREMIUM.slice().sort().join() === PREM.slice().sort().join(), 'Premium: só os cards e indicadores listados');
ok(H.hbLayout(null, false).order.join() === H.hbLayout(null, true).order.join() && C.inVisible(H.hbLayout(null, false)).join() === DEF && C.inVisible(H.hbLayout(null, true)).join() === DEF, 'padrão idêntico no gratuito e no Premium');
const full = PREM.reduce((p, k) => C.inShow(p, k), C.IN_DEF());
ok(PREM.every(k => !C.inVisible(H.hbLayout(full, false)).includes(k)) && PREM.every(k => C.inVisible(H.hbLayout(full, true)).includes(k)), 'itens Premium salvos só aparecem com Premium');
const saved = H.hbKeepPremium(C.inHide(H.hbLayout(full, false), 'cmp'), full);
ok(PREM.every(k => C.inVisible(H.hbLayout(saved, true)).includes(k)) && !C.inVisible(saved).includes('cmp'), 'salvar sem Premium preserva a escolha dos itens Premium');
ok(PREM.every(k => !C.inVisible(H.hbKeepPremium(full, null)).includes(k)), 'sem Premium não dá para gravar item Premium como visível');
const moved = C.inReorder(C.IN_DEF(), ['cmp', 'hba', 'per']); const mv = C.inVisible(moved);
ok(mv.indexOf('per') >= 0 && mv.indexOf('per') < mv.indexOf('cmp'), 'período sempre acima dos cards que dependem dele');
ok(C.inVisible(C.inHide(C.IN_DEF(), 'per')).includes('per') && !C.inCanHide(C.IN_DEF(), 'per'), 'período não sai enquanto houver card dependente');
/* ---- navegador ---- */
(async () => {
  let chromium, devices; try { ({ chromium, devices } = require('playwright')); } catch (e) { console.log('parte do navegador ignorada: playwright ausente'); return end(); }
  const { execSync } = require('child_process'), sleep = ms => new Promise(r => setTimeout(r, ms));
  execSync('node scripts/build-web.js --test', { cwd: ROOT, stdio: 'ignore' });
  const HTML = 'file://' + ROOT + '/www/index.html';
  const SEED = `(async () => { await Store.put('meta', { id: 'seeded', at: 1 }); await removeExamples(); const today = new Date(); today.setHours(0, 0, 0, 0); const recs = [];
    for (let i = 40; i >= 0; i--) { const d = new Date(today); d.setDate(d.getDate() - i); const date = isoDate(d); [['00:01', i % 5 ? 120 : 62], ['00:02', 210]].forEach(([t, v], j) => recs.push({ id: 'r' + i + '_' + j, date, time: t, ts: mkTs(date, t), glucose: v, context: 'antes', source: 'manual' })); }
    await Store.putMany('records', recs); await loadAll(); S.route = 'painel'; render(); })()`;
  /* linhas da grade que não chegam às duas bordas (lacunas) */
  const GAPS = () => { const g = document.querySelector('.pn-grid'), b = g.getBoundingClientRect(), gap = parseFloat(getComputedStyle(g).columnGap) || 0, rows = {}; [...g.children].forEach(c => { const r = c.getBoundingClientRect(); if (!r.height) return; (rows[Math.round(r.top)] = rows[Math.round(r.top)] || []).push(r); });
    return Object.values(rows).filter(rs => { rs.sort((a, z) => a.left - z.left); return Math.abs(rs[0].left - b.left) > 2 || Math.abs(rs[rs.length - 1].right - b.right) > 2 || rs.some((r, i) => i && r.left - rs[i - 1].right > gap + 2); }).length; };
  const shots = process.env.GLUXO_SHOTS;
  for (const [w, hh] of [[320, 640], [412, 900], [768, 1024], [1280, 900]]) for (const premium of [false, true]) {
    const name = (premium ? 'premium ' : 'gratuito ') + w + 'px';
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'in86-')), ctx = await chromium.launchPersistentContext(dir, Object.assign({}, devices['Pixel 7'], { viewport: { width: w, height: hh }, deviceScaleFactor: 1, isMobile: w < 600 })), pg = ctx.pages()[0] || await ctx.newPage(), errs = [];
    pg.on('pageerror', e => errs.push(e.message)); await pg.goto(HTML); await sleep(1000); try { await pg.getByText('Continuar sem conta').click({ timeout: 1500 }); } catch (e) { }
    await pg.evaluate(() => { for (const i of ['tb-gate', 'tb-splash']) { const e = document.getElementById(i); if (e) e.remove(); } });
    await pg.evaluate(SEED); await sleep(300); await pg.evaluate(p => { LK.dev = p; gxhPT.t = 0; render(); }, premium); await sleep(400);
    const q = s => pg.evaluate(s => document.querySelectorAll(s).length, s);
    ok(await pg.evaluate(() => gxhAuth()) === premium && await pg.evaluate(() => inVisible(inPrefs()).join()) === DEF, name + ': tela padrão');
    ok(await q('.in-hero') === 1 && await q('.mt-blk') === 1 && await q('[data-act="in-cust"]') === 1 && await q('.in-day, .in-ev, .pn-grid > .in-ind') === 0, name + ': Resumo, Central, botão Personalizar e nada Premium na tela');
    ok(await pg.evaluate(GAPS) === 0 && await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ': sem lacunas nem rolagem horizontal');
    if (shots) await pg.screenshot({ path: `${shots}/${premium ? 'premium' : 'gratuito'}-${w}.png`, fullPage: true });
    await pg.click('[data-act="in-cust"]'); await sleep(300); await pg.click('[data-act="in-avt"]'); await pg.click('[data-act="in-indt"]'); await sleep(400);
    ok(await pg.evaluate(() => [...document.querySelectorAll('.in-ed-pt')].map(e => e.textContent).join()) === 'Cards,Indicadores', name + ': duas categorias');
    const cat = await pg.evaluate(() => ({ c: [...document.querySelectorAll('.in-cat-c .in-prem')].length, i: [...document.querySelectorAll('.in-cat-i .in-prem')].length, lk: document.querySelectorAll('.in-av-lk').length, lkIc: document.querySelectorAll('.in-prem svg').length, add: [...document.querySelectorAll('.in-av-add')].map(e => e.dataset.k) }));
    ok(cat.c === 4 && cat.i === 3, name + ': 4 cards e 3 indicadores marcados PREMIUM');
    if (premium) ok(cat.lk === 0 && cat.lkIc === 0 && PREM.every(k => cat.add.includes(k)), name + ': sem cadeado e tudo adicionável');
    else ok(cat.lk === 7 && cat.lkIc === 7 && !PREM.some(k => cat.add.includes(k)) && cat.add.length > 0, name + ': cadeado nos 7; os gratuitos são adicionáveis');
    if (shots) await pg.screenshot({ path: `${shots}/menu-${premium ? 'premium' : 'gratuito'}-${w}.png`, fullPage: true });
    ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ': menu sem rolagem horizontal');
    if (premium) {
      for (const k of PREM) { await pg.click(`.in-av-add[data-k="${k}"]`); await sleep(120); }
      await pg.click('[data-act="in-done"]'); await sleep(500);
      ok(await pg.evaluate(() => inVisible(inPrefs()).length) === 19 && await pg.evaluate(GAPS) === 0, name + ': com todos os Premium, sem lacunas');
      await pg.evaluate(() => { LK.dev = false; gxhPT.t = 0; render(); }); await sleep(400);
      ok(await pg.evaluate(() => inVisible(inPrefs()).join()) === DEF && await q('.in-day, .in-ev, .pn-grid > .in-ind') === 0 && await pg.evaluate(GAPS) === 0, name + ': licença perdida: Premium sai da tela, sem lacunas');
      await pg.evaluate(() => { inPrefsSave(inHide(inPrefs(), 'min')); LK.dev = true; gxhPT.t = 0; render(); }); await sleep(400);
      ok(await pg.evaluate(() => inVisible(inPrefs()).join(',')).then(v => PREM.every(k => v.split(',').includes(k)) && !v.split(',').includes('min')), name + ': licença de volta: escolha Premium preservada e mudança gratuita mantida');
    } else {
      await pg.click('.in-av-lk'); await sleep(250); ok(await q('#sheet-bg') === 1 && await pg.evaluate(() => /Recurso Premium/.test(document.querySelector('#sheet-bg').textContent)), name + ': tocar no bloqueado explica o Premium');
      await pg.click('[data-act="close"]'); await sleep(200);
      /* tentativa de contornar o bloqueio pela ação de adicionar */
      await pg.evaluate(() => { const b = document.querySelector('.in-av-add'); b.dataset.k = 'hoje'; b.click(); }); await sleep(250);
      ok(await pg.evaluate(() => !inVisible(inPrefs()).includes('hoje') && !localStorage.getItem('tb-inicio')), name + ': não dá para adicionar Premium por outro caminho');
      await pg.evaluate(() => { const c = document.querySelector('#sheet-bg [data-act="close"]'); if (c) c.click(); });
      await sleep(200); await pg.click('.in-hide[data-k="min"]'); await sleep(200); await pg.click('[data-act="in-done"]'); await sleep(400);
      ok(await pg.evaluate(() => !inVisible(inPrefs()).includes('min')) && await pg.evaluate(GAPS) === 0 && await pg.evaluate(() => S.records.length) === 82, name + ': gratuito oculta card sem apagar dados nem deixar lacuna');
      await pg.evaluate(() => { pnlSet('classic'); render(); }); await sleep(300);
      ok(await pg.evaluate(() => !/Distribuição por faixa/.test(document.querySelector('#view').textContent)), name + ': visual clássico não mostra bloco Premium');
    }
    ok(!errs.length, name + ': sem erros de JavaScript' + (errs.length ? ' (' + errs[0] + ')' : '')); await ctx.close();
  }
  end();
})();
function end() { console.log(fail ? `test86 FALHOU (${fail} de ${n})` : `test86 ok (${n} verificações)`); process.exit(fail ? 1 : 0); }
