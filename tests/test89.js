// test89: persistência confiável das preferências de alertas (chPhone, chInapp, bolha). Chromium real (Pixel 7) + núcleo puro. Sem esperas longas.
process.removeAllListeners('warning');
const path = require('path'), fs = require('fs'), os = require('os');
let chromium, devices; try { ({ chromium, devices } = require('playwright')); } catch (e) { console.log('test89 ignorado: playwright não está instalado'); process.exit(0); }
const SRC = process.env.HTML || path.join(__dirname, '../www/index.html'); if (!fs.existsSync(SRC)) { console.log('test89 ignorado: compile o app web antes'); process.exit(0); }
const { amAlerts } = require('../src/alertmig-core.js');
const { ntDiagnose } = require('../src/insrem-core.js');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FALHOU:', m); } else console.log('ok:', m); }; const sleep = ms => new Promise(r => setTimeout(r, ms));
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ch89-'));
async function open() { const ctx = await chromium.launchPersistentContext(DIR, Object.assign({}, devices['Pixel 7'])), pg = ctx.pages()[0] || await ctx.newPage(); pg._errs = []; pg.on('pageerror', e => pg._errs.push(e.message)); await pg.route('**/fonts.*/**', r => r.abort()); await pg.goto('file://' + SRC); await pg.waitForSelector('#view'); await sleep(1200); await pg.evaluate(() => { for (const i of ['tb-gate', 'tb-splash']) { const e = document.getElementById(i); if (e) e.remove(); } S.irReady = true; }); return [ctx, pg]; }
const db = pg => pg.evaluate(async () => { const m = await Store.get('meta', 'alerts'); return m && m.value; });
const lem = async pg => { await pg.evaluate(() => { S.lbOpen = { rec: true, pers: true, sil: true, seg: true }; go('lembretes'); }); await sleep(400); };
/* o interruptor do celular só existe habilitado no app Android; no navegador de teste ele vem desabilitado, então liberamos para exercitar o mesmo tratador de "change" */
const flip = (pg, k, v) => pg.evaluate(([k, v]) => { const el = document.querySelector('[data-k="' + k + '"]'); el.disabled = false; el.checked = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, [k, v]);
const settle = pg => pg.evaluate(() => alSave());
(async () => {
  let [ctx, pg] = await open(); await lem(pg);
  /* 1. persistência ligada */
  await flip(pg, 'chPhone', false); await settle(pg); await flip(pg, 'chPhone', true); await sleep(250); ok(await settle(pg) === true, 'T1 gravação confirmada (alSave devolve true)');
  let d = await db(pg); ok(d && d.chPhone === true, 'T1 banco: chPhone ligado');
  await ctx.close(); [ctx, pg] = await open(); ok((await db(pg)).chPhone === true && await pg.evaluate(() => S.alerts.chPhone) === true && await pg.evaluate(() => alPhoneOn()), 'T1 reaberto: continua ligado');
  /* 2. persistência desligada */
  await lem(pg); await flip(pg, 'chPhone', false); await sleep(250); await settle(pg); d = await db(pg); ok(d.chPhone === false, 'T2 banco: chPhone desligado');
  await ctx.close(); [ctx, pg] = await open(); ok((await db(pg)).chPhone === false && await pg.evaluate(() => alPhoneOn()) === false, 'T2 reaberto: continua desligado');
  /* 3. reinicialização com os três canais ligados */
  await lem(pg); await flip(pg, 'chPhone', true); await flip(pg, 'chInapp', true); await sleep(250);
  await pg.evaluate(() => { acSetMode('bubble'); return alSave(); }); await sleep(400); await settle(pg);
  await ctx.close(); [ctx, pg] = await open();
  let st = await pg.evaluate(() => ({ p: alPhoneOn(), i: alInapp(), b: S.ac.mode, raw: S.alerts.chInapp }));
  ok(st.p === true && st.i === true && st.raw === true && st.b === 'bubble', 'T3 após fechar e reabrir: celular, telas e bolha recuperados ' + JSON.stringify(st));
  /* 6. independência */
  await lem(pg);
  await flip(pg, 'chPhone', false); await sleep(250); await settle(pg);
  st = await pg.evaluate(() => ({ p: alPhoneOn(), i: alInapp(), b: S.ac.mode })); ok(st.p === false && st.i === true && st.b === 'bubble', 'T6 mexer no celular não muda telas nem bolha');
  await flip(pg, 'chPhone', true); await flip(pg, 'chInapp', false); await sleep(250); await settle(pg);
  st = await pg.evaluate(() => ({ p: alPhoneOn(), i: alInapp(), b: S.ac.mode })); ok(st.p === true && st.i === false && st.b === 'bubble', 'T6 mexer nas telas não muda celular nem bolha');
  await pg.evaluate(() => { acSetMode('classic'); return alSave(); }); await sleep(300);
  st = await pg.evaluate(() => ({ p: alPhoneOn(), i: alInapp(), b: S.ac.mode })); ok(st.p === true && st.i === false && st.b === 'classic', 'T6 mexer na bolha não muda celular nem telas');
  d = await db(pg); ok(d.chPhone === true && d.chInapp === false, 'T6 banco coerente');
  /* 7. concorrência: toques rápidos, a última escolha prevalece */
  await lem(pg);
  await pg.evaluate(() => { const el = document.querySelector('[data-k="chPhone"]'); el.disabled = false; for (const v of [false, true, false, true, false]) { el.checked = v; el.dispatchEvent(new Event('change', { bubbles: true })); } });
  await settle(pg); d = await db(pg); ok(d.chPhone === false, 'T7 toques rápidos: última escolha (desligado) no banco');
  /* primeira gravação falha e é refeita: não pode trazer o valor antigo de volta */
  await pg.evaluate(() => { window.__p = Store.put; let c = 0; Store.put = function (st, v) { if (st === 'meta' && v.id === 'alerts' && c++ === 0) return Promise.reject(new Error('falha-simulada')); return window.__p.apply(this, arguments); }; });
  await pg.evaluate(() => { const el = document.querySelector('[data-k="chPhone"]'); el.disabled = false; for (const v of [true, false, true]) { el.checked = v; el.dispatchEvent(new Event('change', { bubbles: true })); } });
  ok(await settle(pg) === true, 'T7 falha seguida de nova tentativa termina gravada'); d = await db(pg); ok(d.chPhone === true, 'T7 gravação antiga não sobrescreve a escolha mais recente');
  await pg.evaluate(() => { Store.put = window.__p; });
  /* 8. migração */
  ok(amAlerts({ chPhone: true, hypo: 'false' }, { chPhone: true, hypoMin: 15, qFrom: '22:00', qTo: '06:00', backupDays: 7 }, false).value.chPhone === true, 'T8 migração mantém chPhone ligado');
  ok(amAlerts({ chPhone: false }, { chPhone: true, hypoMin: 15, qFrom: '22:00', qTo: '06:00', backupDays: 7 }, true).value.chPhone === false, 'T8 migração mantém chPhone desligado (escolha do usuário)');
  for (const bad of [undefined, null, 'x', 5, {}]) ok(amAlerts({ chPhone: bad }, { chPhone: true, hypoMin: 15, qFrom: '22:00', qTo: '06:00', backupDays: 7 }, false).value.chPhone === true, 'T8 valor ilegível (' + JSON.stringify(bad) + ') nunca vira desligado');
  const race = await pg.evaluate(async () => {
    await Store.put('meta', { id: 'alerts', value: { ...alCfg(), hypo: 'false', chPhone: true, chInapp: true } }); S.alerts = { ...alCfg(), hypo: 'false', chPhone: true, chInapp: true };
    const p = alMigRun(); S.alerts = { ...S.alerts, chPhone: false }; await alSave(); await p; await alSave();
    const m = await Store.get('meta', 'alerts'); return { mem: S.alerts.chPhone, db: m.value.chPhone };
  });
  ok(race.mem === false && race.db === false, 'T8 escolha feita durante a migração prevalece ' + JSON.stringify(race));
  /* 4 e 5. permissão do Android é estado separado da preferência */
  await pg.evaluate(() => { S.alerts = { ...alCfg(), chPhone: true }; return alSave(); });
  const den = ntDiagnose({ perm: 'denied', sysEnabled: null, blocked: [], exact: 'na', battery: null, expected: 3, pending: 0, pref: true }, 'nt');
  ok(den.lvl === 'bad' && den.lines.some(l => l.k === 'perm' && l.lvl === 'bad') && den.lines.some(l => l.k === 'pref' && /ligadas/.test(l.t) && /continua ligada/.test(l.t)), 'T4 permissão revogada: diagnóstico mostra o bloqueio e a preferência continua ligada');
  await pg.evaluate(() => { window.TB_IR_ST = { perm: 'denied' }; try { apPermNudge(); } catch (e) { } try { irStatus(); } catch (e) { } });
  ok(await pg.evaluate(() => alPhoneOn()) === true && (await db(pg)).chPhone === true, 'T4 revogar a permissão não altera chPhone (memória e banco)');
  const okd = ntDiagnose({ perm: 'granted', sysEnabled: true, blocked: [], exact: 'granted', battery: true, expected: 3, pending: 3, pref: true }, 'nt');
  ok(okd.lvl === 'ok' && /Só o teste/.test(okd.d) && okd.lines.some(l => l.k === 'pref'), 'T5 permissão restaurada: preferência ligada, agendamentos na fila, entrega ainda não comprovada');
  const part = ntDiagnose({ perm: 'granted', sysEnabled: true, blocked: [], exact: 'granted', battery: true, expected: 3, pending: 1, pref: true }, 'nt');
  ok(part.lvl === 'warn' && part.b.some(b => /resync/.test(b[0])), 'T5 agendamento incompleto oferece refazer');
  const off = ntDiagnose({ perm: 'granted', expected: 0, pref: false }, 'nt'); ok(off.lines.some(l => l.k === 'pref' && /desligadas por você/.test(l.t)), 'T4 preferência desligada pelo usuário é diagnosticada como tal');
  /* garantia estática: nenhum módulo grava chPhone=false fora do interruptor do usuário */
  const walk = d => fs.readdirSync(d).flatMap(f => { const p = path.join(d, f); return fs.statSync(p).isDirectory() ? walk(p) : p.endsWith('.js') ? [p] : []; });
  const writers = [...walk(path.join(__dirname, '../src')), ...walk(path.join(__dirname, '../native'))].filter(f => /chPhone\s*[:=]\s*false|\.chPhone\s*=[^=]|\['chPhone'\]\s*=[^=]/.test(fs.readFileSync(f, 'utf8')));
  ok(writers.length === 0, 'T4 nenhum código define chPhone = false (só o interruptor genérico grava o que a pessoa escolheu) ' + writers.join(','));
  /* 9. alertas simultâneos: sem ocorrências duplicadas na lista única dos canais */
  await lem(pg); await pg.evaluate(() => { S.alerts = { ...alCfg(), chPhone: true, chInapp: true }; acSetMode('bubble'); acSync(); });
  const occ = await pg.evaluate(() => { const o = S.ac.items.map(i => i.occ || i.id); return { n: o.length, u: new Set(o).size }; });
  ok(occ.n === occ.u, 'T9 com os três canais ligados, cada ocorrência aparece uma única vez (' + occ.n + ')');
  /* 10. falha de armazenamento */
  await lem(pg);
  await pg.evaluate(() => { window.__p = Store.put; Store.put = function (st, v) { if (st === 'meta' && v.id === 'alerts') return Promise.reject(new Error('falha-simulada')); return window.__p.apply(this, arguments); }; });
  await pg.evaluate(() => { window.__t0 = Date.now(); document.querySelectorAll('.toast').forEach(e => e.remove()); });
  await flip(pg, 'chPhone', false); await sleep(400);
  const f = await pg.evaluate(() => ({ fail: !!S.alSaveFail, txt: document.getElementById('view').innerText, toastTxt: S.ac.items.filter(x => x.src === 'toast' && x.ts >= window.__t0).map(x => x.text).join(' | ') }));
  ok(f.fail === true, 'T10 falha de gravação detectada (S.alSaveFail)'); ok(/Preferência não salva/.test(f.txt), 'T10 a tela informa que a preferência não foi salva'); ok(!/Preferência salva\./.test(f.toastTxt) && /Não foi possível salvar/.test(f.toastTxt), 'T10 avisa a falha e não diz "Preferência salva." ['+f.toastTxt+']');
  await pg.evaluate(() => { Store.put = window.__p; });
  await pg.evaluate(() => document.querySelector('[data-act="al-retry"]').click()); await sleep(500);
  ok(await pg.evaluate(() => !S.alSaveFail) && (await db(pg)).chPhone === false, 'T10 nova tentativa recupera: gravado e aviso some');
  ok(!pg._errs.length, 'sem erros de script na página ' + pg._errs.join('|'));
  await ctx.close(); fs.rmSync(DIR, { recursive: true, force: true });
  console.log(n + ' verificações, ' + fail + ' falha(s)'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
