// test74: etapa 3 de Alertas e lembretes: canais independentes, formulário único de alerta personalizado, silêncio noturno e alertas de segurança. Chromium real (Pixel 7), sem esperas longas.
process.removeAllListeners('warning');
const path = require('path'), fs = require('fs'), os = require('os');
let chromium, devices; try { ({ chromium, devices } = require('playwright')); } catch (e) { console.log('test74 ignorado: playwright não está instalado'); process.exit(0); }
const SRC = process.env.HTML || path.join(__dirname, '../www/index.html'); if (!fs.existsSync(SRC)) { console.log('test74 ignorado: compile o app web antes'); process.exit(0); }
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FALHOU:', m); } }; const sleep = ms => new Promise(r => setTimeout(r, ms));
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ch74-'));
async function open() { const ctx = await chromium.launchPersistentContext(DIR, Object.assign({}, devices['Pixel 7'])), pg = ctx.pages()[0] || await ctx.newPage(); pg._errs = []; pg.on('pageerror', e => pg._errs.push(e.message)); await pg.route('**/fonts.*/**', r => r.abort()); await pg.goto('file://' + SRC); await pg.waitForSelector('#view'); await sleep(1200); await pg.evaluate(() => { for (const i of ['tb-gate', 'tb-splash']) { const e = document.getElementById(i); if (e) e.remove(); } S.irReady = true; }); return [ctx, pg]; }
(async () => {
  let [ctx, pg] = await open();
  await pg.evaluate(() => { S.lbOpen = { rec: true, pers: true, sil: true, seg: true }; go('lembretes'); }); await sleep(500);
  const txt = () => pg.evaluate(() => document.getElementById('view').innerText);
  let t = await txt();
  /* 1. canais */
  ok(/Como você quer receber os avisos\?/.test(t), 'seção com o título pedido');
  ok(/Notificações no celular/.test(t) && /Bolha de alertas/.test(t) && /Avisos dentro do aplicativo/.test(t), 'três canais na mesma seção');
  ok(!/data-k="(chPhone|chInapp)"[^>]*>\s*<span>[^<]*(chPhone|chInapp)/.test(await pg.content()) && !/chPhone|chInapp/.test(t), 'nenhuma chave técnica aparece para a pessoa');
  ok(await pg.evaluate(() => alPhoneOn() && alInapp() && !acBubbleOn()), 'padrão: celular e telas ligados, bolha desligada (igual ao comportamento anterior)');
  // bolha ligada junto com as faixas (independentes)
  await pg.evaluate(() => { document.querySelector('[data-ch-bubble]').click(); }); await sleep(500);
  ok(await pg.evaluate(() => acBubbleOn() && alInapp() && alPhoneOn()), 'ligar a bolha não desliga as faixas nem o celular');
  // faixa de segurança e comum aparecem nas telas e na bolha com a mesma identidade
  await pg.evaluate(async () => { const ts = Date.now() - 600e3, d = new Date(ts), r = { id: 'h1', date: isoDate(d), time: pad(d.getHours()) + ':' + pad(d.getMinutes()), ts, glucose: 480, context: 'antes', meal: 'almoco' }; await Store.put('records', r); await loadAll(); go('painel'); }); await sleep(600);
  let both = await pg.evaluate(() => ({ page: document.querySelectorAll('#view .banner').length, bubble: acList().length, hyperPage: /muito elevada/i.test(document.getElementById('view').innerText) }));
  ok(both.hyperPage && both.bubble >= 1, 'bolha e faixas ligadas mostram o mesmo aviso nos dois canais: ' + JSON.stringify(both));
  const keys = await pg.evaluate(() => { const k = S.ac.items.filter(x => x.active).map(x => x.key); return [k.length, new Set(k).size]; });
  ok(keys[0] === keys[1], 'um item por ocorrência (sem duplicar entre canais)');
  // bolha ligada e faixas desligadas: a bolha leva os avisos (como sempre foi no modo bolha); a página fica sem faixas
  await pg.evaluate(() => { S.alerts = { ...alCfg(), chInapp: false }; render(); }); await sleep(300);
  ok(await pg.evaluate(() => !document.querySelector('#view .banner') && acList().some(x => x.src === 'hiper')), 'bolha ligada e faixas desligadas: o alerta de segurança fica na bolha');
  // desligar a bolha e as faixas: o alerta de segurança continua na tela
  await pg.evaluate(() => { acSetMode('classic'); S.alerts = { ...alCfg(), chInapp: false }; render(); }); await sleep(300);
  both = await pg.evaluate(() => ({ page: document.querySelectorAll('#view .banner').length, txt: document.getElementById('view').innerText }));
  ok(both.page >= 1 && /muito elevada/i.test(both.txt), 'com “dentro do aplicativo” desligado, a faixa de segurança (glicemia muito alta) continua');
  await pg.evaluate(async () => { await Store.del('records', 'h1'); await loadAll(); S.alerts = { ...alCfg(), chInapp: false }; });
  // faixa comum some quando o canal está desligado
  await pg.evaluate(() => { S.ca.rules = []; S.alerts = { ...alCfg(), chInapp: false }; go('painel'); }); await sleep(300);
  ok(await pg.evaluate(() => !document.querySelector('#view .banners')), 'sem alerta de segurança e com faixas desligadas, a página fica sem faixas');
  // herança: sem valor salvo, bolha ligada = faixas desligadas (como antes)
  ok(await pg.evaluate(() => { S.alerts = { ...AL_DEF }; S.ac.mode = 'bubble'; const a = alInapp(); S.ac.mode = 'classic'; const b = alInapp(); return a === false && b === true; }), 'herança do modo antigo');
  await pg.evaluate(() => { S.alerts = { ...AL_DEF }; S.ac.mode = 'classic'; acRefresh(); });
  // canal do celular: nada agendado fora a reavaliação de hipoglicemia (gate nas camadas nativas)
  const src = fs.readFileSync(path.join(__dirname, '../native/native.js'), 'utf8') + fs.readFileSync(path.join(__dirname, '../native/insrem-native.js'), 'utf8');
  ok((src.match(/alPhoneOn\(\)/g) || []).length >= 8, 'celular desligado é respeitado em lembretes diários, tratamento, 2 h depois, insulina, personalizados e cópia');
  ok(!/alPhoneOn/.test(src.slice(src.indexOf('async function hypoSync'), src.indexOf('window.hypoSyncNow'))), 'reavaliação de hipoglicemia não depende do canal do celular');
  /* 2. alertas personalizados em formulário único */
  await pg.evaluate(() => { go('lembretes'); }); await sleep(300);
  await pg.evaluate(() => document.querySelector('[data-act="ca-new"]').click()); await sleep(200);
  ok(await pg.evaluate(() => !document.querySelector('.ca-dot') && !!document.getElementById('ca-tk') && !!document.getElementById('ca-wt') && !!document.getElementById('ca-msg') && !!document.getElementById('ca-more')), 'um único formulário (sem passos)');
  // valor de glicemia inválido
  await pg.evaluate(() => { const s = document.getElementById('ca-tk'); s.value = 'low'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await sleep(100);
  await pg.evaluate(() => document.querySelector('[data-act="ca-save"]').click()); await sleep(150);
  ok(/entre 20 e 600/.test(await pg.evaluate(() => document.getElementById('ca-err').textContent)), 'valida o valor de glicemia no próprio formulário'); await sleep(800); /* os botões travam por 0,7 s depois de um toque */
  await pg.evaluate(() => { const v = document.getElementById('ca-v'); v.value = '65'; v.dispatchEvent(new Event('input', { bubbles: true })); const m = document.getElementById('ca-msg'); m.value = 'Lembrete meu: avisar a família.'; m.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('[data-act="ca-save"]').click(); }); await sleep(400);
  let r = await pg.evaluate(() => S.ca.rules.map(x => ({ id: x.id, on: x.on, k: x.trig.k, v: x.trig.v, msg: x.msg })));
  ok(r.length === 1 && r[0].k === 'low' && r[0].v === 65 && /família/.test(r[0].msg) && r[0].on, 'criou o alerta por glicemia: ' + JSON.stringify(r));
  // edição
  await pg.evaluate(() => document.querySelector('[data-act="ca-edit"]').click()); await sleep(200);
  ok(await pg.evaluate(() => document.getElementById('ca-v').value === '65' && /Editar alerta/.test(document.getElementById('ca-wz').innerText)), 'edição abre o mesmo formulário já preenchido');
  await pg.evaluate(() => { const v = document.getElementById('ca-v'); v.value = '60'; v.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('[data-act="ca-save"]').click(); }); await sleep(400);
  ok(await pg.evaluate(() => S.ca.rules[0].trig.v === 60), 'editou o valor');
  // pausa e reativação
  await pg.evaluate(() => document.querySelector('[data-act="ca-tgl"]').click()); await sleep(300);
  ok(await pg.evaluate(() => S.ca.rules[0].on === false && /Pausado/.test(document.getElementById('view').innerText)), 'pausar mostra “Pausado”');
  await pg.evaluate(() => document.querySelector('[data-act="ca-tgl"]').click()); await sleep(300);
  ok(await pg.evaluate(() => S.ca.rules[0].on === true), 'reativar');
  // marcação + modelo rápido
  await pg.evaluate(() => document.querySelector('[data-act="ca-preset"]').click()); await sleep(200);
  ok(await pg.evaluate(() => !!document.getElementById('ca-msg') && document.getElementById('ca-msg').value.length > 0 && !document.querySelector('.ca-dot')), 'modelo rápido abre o formulário único já preenchido');
  await pg.evaluate(() => document.querySelector('[data-act="ca-save"]').click()); await sleep(300);
  ok(await pg.evaluate(() => S.ca.rules.length === 2), 'salvou o modelo');
  // exclusão (dois toques)
  await pg.evaluate(() => { const b = document.querySelectorAll('[data-act="ca-del"]'); b[b.length - 1].click(); }); await sleep(800);
  await pg.evaluate(() => { const b = document.querySelectorAll('[data-act="ca-del"]'); b[b.length - 1].click(); }); await sleep(300);
  ok(await pg.evaluate(() => S.ca.rules.length === 1), 'exclusão');
  // sem sugestão de dose no formulário
  await pg.evaluate(() => document.querySelector('[data-act="ca-new"]').click()); await sleep(150);
  const form = await pg.evaluate(() => document.getElementById('ca-wz').innerText); await pg.evaluate(() => document.querySelector('[data-act="ca-cancel"]').click());
  ok(/não define doses/.test(form) && !/\b\d+\s*(U|UI|unidades)\b/i.test(form), 'formulário sem sugestão de dose');
  /* 3. silêncio: glicemia não é silenciada; marcação é */
  const q = await pg.evaluate(() => {
    const now = new Date(); const day = isoDate(now), t0 = Date.now() - 20 * 60000;
    const recs = [{ id: 'a', date: day, time: '23:00', ts: t0, glucose: 40, marks: ['perna'] }];
    const mk = (id, trig) => ({ id, name: id, on: true, trig, when: { t: 'after', min: 5 }, freq: 'each', msg: '' });
    const quiet = { on: true, from: '00:00', to: '23:59' }; // sempre em silêncio
    const out = caCompute([mk('low', { k: 'low', v: 70 }), mk('mk', { k: 'mark', mark: 'perna' })], recs, Date.now(), { quiet });
    return out.map(x => x.ruleId + ':' + (x.at < Date.now() + 3600e3));
  });
  ok(q.includes('low:true') && !q.includes('mk:true'), 'silêncio adia marcação mas não alerta por valor de glicemia: ' + q);
  await pg.evaluate(() => { S.lbOpen.sil = true; render(); }); await sleep(300); t = await txt();
  ok(/Silenciar avisos durante a noite/.test(t) && /Início/.test(t) && /Término/.test(t) && /Ficam em silêncio/.test(t) && /Nunca ficam em silêncio/.test(t), 'seção de silêncio com início, término e explicação');
  ok(/Sempre ativos|Alertas de segurança sempre ativos/.test(t) && /Não existe uma chave que desligue todas/.test(t), 'informação de segurança clara na página');
  ok(!pg._errs.length, 'sem erros de script: ' + pg._errs.join(' | '));
  await ctx.close(); fs.rmSync(DIR, { recursive: true, force: true });
  console.log(fail ? `test74: ${fail} falha(s) de ${n}` : `test74 ok (${n} verificações)`); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('ERRO test74:', e && e.stack || e); process.exit(1); });
