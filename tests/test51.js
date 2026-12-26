// test51: Início personalizável (modo de edição no próprio painel): lógica pura + arrastar (mouse e toque), ocultar, cards disponíveis, restaurar, persistência e cards estruturais fixos.
const C = require('../src/inicio-core.js'), fs = require('fs'), path = require('path'), os = require('os'), ROOT = path.join(__dirname, '..');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FALHOU:', m); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), ALL = C.IN_CARDS.map(c => c.k);
/* ---- lógica pura ---- */
ok(ALL.length === 25 && new Set(ALL).size === 25 && ['per', 'atalhos', 'eventos'].every(k => ALL.includes(k)) && C.IN_IND.every(i => ALL.includes('ind-' + i.k)) && C.IN_CARDS.every(c => c.t && c.d), 'catálogo: ids estáveis, únicos, com nome e descrição');
ok(!ALL.includes('resumo') && !ALL.includes('metricas') && same(C.IN_FIXED.map(x => x.k + ':' + x.pos), ['resumo:top', 'metricas:bottom']), 'estruturais fora do catálogo personalizável');
const dirty = C.inCleanPrefs({ v: 2, order: ['resumo', 'metricas', 'dist', 'dist', 'x'], hidden: ['resumo', 'metricas', 'min', 'min'] });
ok(!dirty.order.includes('resumo') && !dirty.order.includes('metricas') && !dirty.hidden.includes('resumo') && !dirty.hidden.includes('metricas') && dirty.order.length === 25 && new Set(dirty.order).size === 25 && same(dirty.hidden, ['min']), 'estruturais nunca entram em ordem/ocultos; sem duplicações');
const LEG = { v: 2, order: ALL, hidden: ['ind-hipo', 'ind-hiper', 'ind-comp', 'ind-hba'] };   /* disposição anterior, salva por um usuário existente */
let p = C.inCleanPrefs(LEG); p = C.inHide(p, 'min'); p = C.inHide(p, 'max'); p = C.inHide(p, 'resumo');
ok(same(p.hidden, LEG.hidden.concat(['min', 'max'])) && C.inVisible(p).length === 19, 'ocultar vários; ocultar estrutural é ignorado');
ok(same(C.inHiddenCards(p).map(c => c.k), ['ind-hipo', 'ind-hiper', 'ind-comp', 'ind-hba', 'min', 'max']), 'cards disponíveis = ocultos');
const mv = C.inMoveVisible(p, 'n', -1); ok(mv.order.indexOf('n') < mv.order.indexOf('cmp') && same(mv.hidden, p.hidden), 'mover pula os ocultos');
const ro = C.inReorder(p, ['hba', 'hoje']); ok(ro.order[0] === 'hba' && ro.order[1] === 'hoje' && ro.order.length === 25 && same(ro.hidden, p.hidden) && ro.order.indexOf('min') > 0, 'reordenar mantém ocultos e todos os cartões (sem perda)');
const sh = C.inShow(p, 'min'); ok(sh.order[sh.order.length - 1] === 'min' && !sh.hidden.includes('min') && sh.order.length === 25, 'readicionar vai para o fim da lista personalizável');
ok(C.inIsDefault(C.IN_DEF()) && !C.inIsDefault(p), 'padrão reconhecido');
const old = C.inCleanPrefs({ v: 2, order: ALL.filter(k => k !== 'dist').reverse(), hidden: ['hoje'], pri: ['media'] });
ok(old.order[old.order.length - 1] === 'dist' && old.order[0] === 'evotrat' && old.order.indexOf('per') < old.order.indexOf('hiper') && same(old.hidden, ['hoje']) && old.order.length === 25, 'novo card futuro entra no fim sem sobrescrever a escolha do usuário');
/* ---- navegador ---- */
(async () => {
  let chromium, devices; try { ({ chromium, devices } = require('playwright')); } catch (e) { console.log('parte do navegador ignorada: playwright ausente'); return end(); }
  const { execSync } = require('child_process'), sleep = ms => new Promise(r => setTimeout(r, ms));
  execSync('node scripts/build-web.js --test', { cwd: ROOT, stdio: 'ignore' });
  const HTML = 'file://' + ROOT + '/www/index.html';
  const SEED = `(async () => { await Store.put('meta', { id: 'seeded', at: 1 }); await removeExamples(); const today = new Date(); today.setHours(0, 0, 0, 0); const recs = [];
    for (let i = 89; i >= 1; i--) { const d = new Date(today); d.setDate(d.getDate() - i); const date = isoDate(d); const g = i <= 7 ? 100 : i <= 30 ? 160 : 220; [['07:00', g], ['12:30', g + 10]].forEach(([t, v], j) => recs.push({ id: 'o' + i + '_' + j, date, time: t, ts: mkTs(date, t), glucose: v, context: 'antes', source: 'manual' })); }
    const date = isoDate(today), mk = (idn, t, g, o = {}) => ({ id: idn, date, time: t, ts: mkTs(date, t), glucose: g, source: 'manual', ...o });
    recs.push(mk('t1', '07:00', 95, { context: 'jejum' }), mk('t2', '09:30', 160, { context: 'depois', meal: 'cafe' }), mk('t3', '12:30', 210, { context: 'antes', meal: 'almoco' }), mk('t4', '15:00', 62, { context: 'antes' }), mk('t5', '16:45', 134, { context: 'antes', meal: 'lanche' }));
    await Store.putMany('records', recs); await loadAll(); localStorage.setItem('tb-inicio', JSON.stringify({ v: 2, order: IN_CARDS.map(c => c.k), hidden: ['ind-hipo', 'ind-hiper', 'ind-comp', 'ind-hba'] })); S.route = 'painel'; S.period = 7; render(); })()`;
  const run = async (name, fn, opt = {}) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'in51-')), ctx = await chromium.launchPersistentContext(dir, Object.assign({}, devices['Pixel 7'], opt)), pg = ctx.pages()[0] || await ctx.newPage(), errs = [];
    pg.on('pageerror', e => errs.push(e.message)); await pg.goto(HTML); await sleep(1000); try { await pg.getByText('Continuar sem conta').click({ timeout: 1500 }); } catch (e) { }
    await pg.evaluate(() => { for (const i of ['tb-gate', 'tb-splash']) { const e = document.getElementById(i); if (e) e.remove(); } });
    await pg.evaluate(() => { mdSave(mdSelect(mdStored(), 'experience', true).stored); }); await pg.evaluate(SEED); await sleep(500); await fn(pg, ctx); ok(!errs.length, name + ': sem erros de JavaScript' + (errs.length ? ' (' + errs[0] + ')' : '')); await ctx.close();
  };
  await run('edição', async (pg, ctx) => {
    const q = s => pg.evaluate(s => document.querySelectorAll(s).length, s), txt = s => pg.evaluate(s => (document.querySelector(s) || {}).textContent || '', s);
    const keys = () => pg.evaluate(() => inVisible(inPrefs()).join(','));
    const stored = () => pg.evaluate(() => localStorage.getItem('tb-inicio'));
    const grip = async k => { await pg.evaluate(k => document.querySelector(`.in-grip[data-grip="${k}"]`).scrollIntoView({ block: 'center' }), k); await sleep(250); return pg.evaluate(k => { const r = document.querySelector(`.in-grip[data-grip="${k}"]`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, k); };
    const DEF = await keys();
    ok(await q('[data-act="in-cust"]') === 1 && /Personalizar/.test(await txt('.in-pbtn')) && await q('.in-grip') === 0 && await q('.in-hide') === 0, 'botão Personalizar visível, sem alças fora da edição');
    const heroH = await pg.evaluate(() => document.querySelector('.in-hero').offsetHeight), cardH = await pg.evaluate(() => document.querySelector('.pn-med').offsetHeight);
    await pg.click('[data-act="in-cust"]'); await sleep(300);
    ok(await q('.in-grip') === 21 && await q('.in-hide') === 20 && await q('.in-ed-ok') === 1 && await q('.in-ed-rs') === 1 && await q('.in-av-add') === 4, 'edição: alça e ocultar nos 21 cards visíveis (25 no catálogo (0.49.0: sem Exames), 4 indicadores extras ocultos por padrão); Concluir e Restaurar padrão');
    ok(await pg.evaluate(() => ['per', 'ind-media', 'ind-tend', 'ind-var', 'ind-faixa', 'atalhos', 'eventos'].every(k => document.querySelectorAll(`.pn-ed[data-ed="${k}"] .in-grip, .pn-ed[data-ed="${k}"] .in-hide`).length === (k === 'per' ? 1 : 2))), 'edição: período, os 4 indicadores, atalhos e acontecimentos agora têm alça e ocultar');
    ok(await pg.evaluate(() => [...document.querySelectorAll('.pn-grid > .pn-ed')].map(e => e.dataset.ed).join() === inVisible(inPrefs()).join()), 'edição: ordem na tela = ordem salva');
    ok(await q('.in-hero .in-grip, .in-hero .in-hide, .mt-blk .in-grip, .mt-blk .in-hide, .in-hero [data-grip], .mt-blk [data-grip]') === 0 && await q('.in-fixrow') === 2 && await q('.in-hero') === 1 && await q('.mt-blk') === 1, 'edição: Resumo glicêmico e Central de Métricas visíveis, sem alça nem ocultar, com marca discreta de fixo');
    ok(await pg.evaluate(() => document.querySelector('.in-hero').offsetHeight) === heroH && await pg.evaluate(() => document.querySelector('.pn-ed[data-ed="med"] .pn-med').offsetHeight) === cardH, 'edição: altura do Resumo e dos cards não aumenta');
    ok(await pg.evaluate(() => [...document.querySelectorAll('.in-ed-p .in-ed-pt')].map(e => e.textContent).join() === 'Cards,Indicadores') && !(await pg.evaluate(() => !!document.querySelector('.in-ed-p.open'))), 'edição: duas categorias (Cards e Indicadores) recolhidas por padrão');
    await pg.click('[data-act="in-indt"]'); await sleep(350); ok(await q('#in-ai-b .in-av-i') === 4 && /Hipoglicemias/.test(await txt('#in-ai-b')) && /HbA1c estimada/.test(await txt('#in-ai-b')), 'Indicadores: os 4 ocultos aparecem na própria categoria'); await pg.click('[data-act="in-indt"]'); await sleep(200);
    /* tocar no cartão não abre detalhes */
    const r = await pg.evaluate(() => { document.querySelector('.pn-ed[data-ed="med"]').scrollIntoView({ block: 'center' }); const b = document.querySelector('.pn-ed[data-ed="med"]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
    await pg.mouse.click(r.x, r.y); await sleep(200); ok(await q('#pm-bg') === 0, 'edição: tocar no cartão não abre os detalhes');
    /* arrastar com mouse: para baixo */
    let g = await grip('hba'); await pg.mouse.move(g.x, g.y); await pg.mouse.down(); for (let i = 1; i <= 24; i++) { await pg.mouse.move(g.x, g.y + i * 12); await sleep(16); }
    ok(await q('.pn-ph') === 1 && await q('.pn-ed.dragging') === 1, 'arraste: marcador de destino e cartão flutuante');
    await pg.mouse.up(); await sleep(300); let k1 = await keys(); ok(k1.split(',').indexOf('hba') > 1 && k1.split(',').length === 21 && new Set(k1.split(',')).size === 21 && await q('.pn-ph') === 0 && await q('.pn-ed.dragging') === 0, 'mouse: arrastar para baixo (' + k1 + ')');
    /* para cima */
    g = await grip('hba'); await pg.mouse.move(g.x, g.y); await pg.mouse.down(); for (let i = 1; i <= 40; i++) { await pg.mouse.move(g.x, Math.max(130, g.y - i * 12)); await sleep(16); } await pg.mouse.up(); await sleep(300);
    let k2 = await keys(); ok(k2.split(',').indexOf('hba') < k1.split(',').indexOf('hba') && k2.split(',').length === 21, 'mouse: arrastar para cima (' + k2 + ')');
    const sv = JSON.parse(await stored() || 'null'); ok(sv != null && same(sv.order.filter(k => !sv.hidden.includes(k)), k2.split(',')), 'ordem do arraste salva na hora');
    /* toque (Android): gesto real */
    const cdp = await ctx.newCDPSession(pg), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    g = await grip('dist'); await touch('touchStart', g.x, g.y); await sleep(40); for (let i = 1; i <= 24; i++) { await touch('touchMove', g.x, g.y - i * 14); await sleep(16); } await touch('touchEnd'); await sleep(300);
    const k3 = await keys(); ok(k3.split(',').indexOf('dist') < k2.split(',').indexOf('dist') && k3.split(',').length === 21, 'toque: arrastar pela alça reordena (' + k3 + ')');
    ok(await pg.evaluate(() => getComputedStyle(document.querySelector('.in-grip')).touchAction) === 'none', 'alça não rola a página (touch-action: none)');
    /* rolagem automática */
    await pg.evaluate(() => scrollTo(0, 0)); g = await grip('hoje'); await pg.evaluate(() => scrollTo(0, 400)); await sleep(150); g = await grip('hoje');
    const y0 = await pg.evaluate(() => scrollY); await pg.mouse.move(g.x, g.y); await pg.mouse.down(); await pg.mouse.move(g.x, g.y + 60, { steps: 3 }); await pg.mouse.move(g.x, 780, { steps: 4 }); await sleep(900);
    const y1 = await pg.evaluate(() => scrollY); await pg.mouse.up(); await sleep(200); ok(y1 > y0 + 60, 'rolagem automática ao arrastar perto da borda inferior (' + y0 + ' → ' + y1 + ')');
    ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'sem rolagem horizontal');
    /* o estrutural não pode ser arrastado nem derrubado: soltar acima do Resumo/abaixo da Central mantém dentro da grade */
    const kk = (await keys()).split(','); ok(kk.length === 21 && new Set(kk).size === 21 && ALL.filter(k => !C.IN_HIDDEN_DEF.includes(k)).every(k => kk.includes(k)), 'nenhum cartão perdido ou duplicado');
    ok(await pg.evaluate(() => { const h = document.querySelector('.in-hero'), gr = document.querySelector('.pn-grid'), m = document.querySelector('.mt-blk'); return h.getBoundingClientRect().top < gr.getBoundingClientRect().top && (h.compareDocumentPosition(gr) & 4) && (gr.compareDocumentPosition(m) & 4) && !gr.contains(h) && !gr.contains(m); }), 'estrutura: Resumo → personalizáveis → Central de Métricas');
    /* ocultar vários */
    await pg.evaluate(() => scrollTo(0, 0)); for (const k of ['min', 'max', 'n']) { await pg.click(`.in-hide[data-k="${k}"]`); await sleep(250); }
    ok(await q('.pn-ed') === 18 && await q('.pn-ed[data-ed="min"], .pn-ed[data-ed="max"], .pn-ed[data-ed="n"]') === 0 && /^3$/.test((await txt('.in-cat-c .in-count')).trim()), 'ocultar vários: sai da tela na hora e entra em Cards disponíveis');
    ok(await pg.evaluate(() => !!document.querySelector('.in-hero') && !!document.querySelector('.mt-blk')), 'ocultar vários: estruturais intactos');
    await pg.click('[data-act="in-avt"]'); await sleep(350); ok(await q('.in-av-i') === 7 && /Menor/.test(await txt('.in-av-l')) && /Menor glicemia/.test(await txt('.in-av-l')) && await q('.in-av-add') === 7, 'Cards disponíveis: nome, descrição e "Adicionar à tela inicial"');
    const before = await keys(); await pg.click('[data-act="in-add"][data-k="max"]'); await sleep(300);
    const after = (await keys()).split(','); ok(after[after.length - 1] === 'max' && after.length === 19 && await q('.in-av-i') === 6, 'adicionar: volta ao fim dos personalizáveis, acima da Central');
    /* sair, reabrir, persistir */
    await pg.click('[data-act="in-done"]'); await sleep(300); ok(await q('.in-grip') === 0 && await q('.in-edit') === 0 && await q('.in-pbtn') === 1, 'Concluir encerra a edição');
    const saved = await keys(), raw = await stored(); await pg.reload(); await sleep(1000); try { await pg.getByText('Continuar sem conta').click({ timeout: 1000 }); } catch (e) { } await pg.evaluate(() => { for (const i of ['tb-gate', 'tb-splash']) { const e = document.getElementById(i); if (e) e.remove(); } });
    ok(await keys() === saved && await stored() === raw, 'persistência: ordem e ocultos iguais depois de atualizar');
    /* cópia durável no banco (reabertura sem localStorage) */
    await pg.evaluate(async () => { await psFlush(); }); await sleep(200);
    await pg.evaluate(() => localStorage.removeItem('tb-inicio')); await pg.evaluate(async () => { await psRestore(); inPrefsCache = null; render(); }); await sleep(300);
    ok(await keys() === saved, 'persistência: restaurada da cópia durável (banco) quando o localStorage some');
    /* restaurar padrão */
    await pg.click('[data-act="in-cust"]'); await sleep(250); await pg.click('[data-act="in-reset"]'); await sleep(200);
    ok(await q('#sheet-bg') === 1 && /substituída/.test(await txt('#sheet-bg')) && await stored() === raw, 'restaurar padrão: pede confirmação antes de mudar');
    await pg.click('[data-act="close"]'); await sleep(150); ok(await stored() === raw, 'restaurar padrão: cancelar não altera');
    await pg.click('[data-act="in-reset"]'); await pg.click('[data-act="in-reset-ok"]'); await sleep(300); await pg.click('[data-act="in-done"]'); await sleep(250);
    ok(await keys() === C.IN_VIS_DEF.join() && await stored() == null && await q('.in-hero') === 1 && await q('.mt-blk') === 1, 'restaurar padrão: volta à nova tela padrão, estruturais intactos');
    ok(await pg.evaluate(async () => (await Store.all('records')).length) > 100, 'dados glicêmicos intactos');
    /* Central de Métricas continua levando às Métricas */
    await pg.click('.mt-blk'); await sleep(300); ok(await pg.evaluate(() => S.route) === 'metricas', 'Central de Métricas continua navegando');
  });
  await run('indicadores como cards', async (pg, ctx) => {
    const q = s => pg.evaluate(s => document.querySelectorAll(s).length, s), txt = s => pg.evaluate(s => (document.querySelector(s) || {}).textContent || '', s);
    const keys = () => pg.evaluate(() => inVisible(inPrefs()).join(','));
    const grip = async k => { await pg.evaluate(k => document.querySelector(`.in-grip[data-grip="${k}"]`).scrollIntoView({ block: 'center' }), k); await sleep(250); return pg.evaluate(k => { const r = document.querySelector(`.in-grip[data-grip="${k}"]`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, k); };
    ok(await q('.pn-grid > .in-ind') === 4 && await q('.pn-grid > .in-pc') === 1 && await q('.in-hero .in-ind') === 0, 'fora da edição: 4 indicadores e o período aparecem como cards da grade');
    ok(await pg.evaluate(() => { const r = [...document.querySelectorAll('.pn-grid > .in-ind')].map(e => e.getBoundingClientRect()); return r[0].top === r[1].top && r[2].top === r[3].top && r[2].top > r[0].top && r[0].left < r[1].left; }), 'indicadores: 2 por linha no celular, como antes');
    await pg.click('.in-ind'); await sleep(250); ok(await q('#pm-bg') === 1, 'indicador continua abrindo os detalhes'); await pg.evaluate(() => pmClose(true));
    await pg.click('[data-act="in-cust"]'); await sleep(300);
    /* mover um indicador: arrastar "Na faixa" para a posição da "Média" */
    const g = await grip('ind-faixa'), tg = await pg.evaluate(() => { const r = document.querySelector('.pn-ed[data-ed="ind-media"]').getBoundingClientRect(); return { x: r.left + 20, y: r.top + 20 }; });
    await pg.mouse.move(g.x, g.y); await pg.mouse.down(); for (let i = 1; i <= 20; i++) { await pg.mouse.move(g.x + (tg.x - g.x) * i / 20, g.y + (tg.y - g.y) * i / 20); await sleep(16); } await pg.mouse.up(); await sleep(300);
    const k1 = (await keys()).split(','); ok(k1.indexOf('ind-faixa') < k1.indexOf('ind-media') && k1.length === 21 && new Set(k1).size === 21, 'mover: indicador arrastado para outra posição (' + k1.join() + ')');
    /* mover pelo teclado */
    await pg.focus('.in-grip[data-grip="ind-var"]'); await pg.keyboard.press('ArrowUp'); await sleep(200);
    const k2 = (await keys()).split(','); ok(k2.indexOf('ind-var') === k1.indexOf('ind-var') - 1, 'mover: setas movem o indicador');
    /* ocultar todos, inclusive o último */
    for (const k of ['ind-media', 'ind-tend', 'ind-var', 'ind-faixa']) { await pg.click(`.in-hide[data-k="${k}"]`); await sleep(120); }
    ok(await q('.pn-ed .in-ind') === 0 && await q('.pn-ed[data-ed="per"]') === 1 && /^8$/.test((await txt('.in-cat-i .in-count')).trim()), 'ocultar: todos os indicadores podem sair (sem mínimo); período segue');
    await pg.click('[data-act="in-done"]'); await sleep(300);
    ok(await q('.in-ind') === 0 && await q('.in-pc [data-act="period"]') === 3 && await q('.in-hero') === 1 && await q('.mt-blk') === 1, 'fora da edição: sem indicadores, o resto do Início funciona normalmente');
    /* o Período fica enquanto houver card que dependa dele; acontecimentos e atalhos saem */
    await pg.click('[data-act="in-cust"]'); await sleep(250); ok(await q('.in-hide[data-k="per"]') === 0, 'período não pode ser ocultado com cards dependentes visíveis'); await pg.click('.in-hide[data-k="eventos"]'); await sleep(150); await pg.click('.in-hide[data-k="atalhos"]'); await sleep(150);
    await pg.click('[data-act="in-done"]'); await sleep(300);
    ok(await q('.in-pc') === 1 && await q('.in-ev') === 0 && await q('.in-sc') === 0 && await q('.in-hero') === 1, 'acontecimentos e atalhos podem ser ocultados; período segue');
    ok(await pg.evaluate(() => S.period) === 7 && !/undefined|NaN/.test(await txt('#view')), 'ocultar acontecimentos e atalhos não quebra a tela');
    /* voltar pelos Cards disponíveis */
    await pg.click('[data-act="in-cust"]'); await sleep(250); await pg.click('[data-act="in-avt"]'); await sleep(350);
    await pg.click('.in-av-add[data-k="eventos"]'); await sleep(250); await pg.click('[data-act="in-indt"]'); await sleep(350); await pg.click('.in-av-add[data-k="ind-hba"]'); await sleep(250);
    await pg.click('[data-act="in-done"]'); await sleep(300);
    ok(await q('.in-ev') === 1 && await q('.in-ind') === 1 && /HbA1c/.test(await txt('.in-ind')), 'Cards disponíveis traz de volta acontecimentos e um indicador');
    /* Restaurar padrão */
    await pg.click('[data-act="in-cust"]'); await sleep(250); await pg.click('[data-act="in-reset"]'); await pg.click('[data-act="in-reset-ok"]'); await sleep(300); await pg.click('[data-act="in-done"]'); await sleep(250);
    ok(await q('.in-ind') === 0 && await q('.in-pc') === 1 && await q('.in-ev') === 0 && await pg.evaluate(() => localStorage.getItem('tb-inicio')) == null, 'restaurar padrão: nova tela padrão (sem indicadores extras nem acontecimentos)');
  });
  await run('migração do formato antigo', async (pg, ctx) => {
    const q = s => pg.evaluate(s => document.querySelectorAll(s).length, s);
    /* preferências salvas na versão anterior (14 cards + indicadores em pri) */
    await pg.evaluate(() => { localStorage.setItem('tb-inicio', JSON.stringify({ v: 1, order: ['dist', 'hoje', 'hba', 'exa', 'evo', 'trat', 'var', 'med', 'cmp', 'min', 'max', 'n', 'hipo', 'hiper'], hidden: ['hba', 'min'], pri: ['hipo', 'media'] })); inPrefsCache = null; render(); }); await sleep(400);
    const vis = await pg.evaluate(() => inVisible(inPrefs()).join());
    ok(vis === 'per,ind-hipo,ind-media,atalhos,eventos,dist,hoje,evo,trat,evotrat,var,med,cmp,max,n,hipo,hiper', 'migração: ordem e ocultos antigos mantidos; indicadores escolhidos na mesma ordem (' + vis + ')');
    ok(await q('.pn-grid > .in-ind') === 2 && /Abaixo de/.test(await pg.evaluate(() => document.querySelector('.pn-grid > .in-ind').textContent)), 'migração: a tela mostra só os 2 indicadores que a pessoa tinha escolhido');
    await pg.evaluate(() => { inPrefsSave(inPrefs()); }); ok(await pg.evaluate(() => JSON.parse(localStorage.getItem('tb-inicio')).v) === 2, 'migração: ao salvar, o formato novo (v2) é gravado');
  });
  for (const [w, hh] of [[320, 640], [768, 1024]]) await run('viewport ' + w, async pg => {
    await pg.click('[data-act="in-cust"]'); await sleep(300);
    ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && await pg.evaluate(() => document.querySelectorAll('.in-grip').length) === 21, 'tela ' + w + 'px: edição sem rolagem horizontal');
    const bad = await pg.evaluate(() => [...document.querySelectorAll('.in-ed-bar .btn, .in-grip, .in-hide')].filter(e => { const r = e.getBoundingClientRect(); return r.width < 22 || r.height < 22; }).length); ok(!bad, 'tela ' + w + 'px: controles com tamanho de toque');
  }, { viewport: { width: w, height: hh }, isMobile: w < 600, hasTouch: true });
  end();
})();
function end() { console.log(fail ? `test51 FALHOU (${fail} de ${n})` : `test51 ok (${n} verificações)`); process.exit(fail ? 1 : 0); }
