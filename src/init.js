/* ================= Início ================= */
(async function init() {
  const today = Date.now();
  S.ana.A = { from: isoDate(new Date(addDays(today, -29))), to: isoDate(new Date(today)) };
  S.ana.B = { from: isoDate(new Date(addDays(today, -59))), to: isoDate(new Date(addDays(today, -30))) };
  const storageReady = await Store.init();
  /* Não inicializa uma sessão vazia quando o banco persistente não abre. Isso evita que
     registros pareçam ausentes, que dados de exemplo sejam criados e que o usuário grave
     alterações apenas em memória. Um reload permite tentar novamente após corrigir o ambiente. */
  if (!storageReady) {
    const reason = Store.initError && Store.initError.message === 'indexeddb-unavailable'
      ? 'O armazenamento local deste ambiente está desativado ou não é compatível.'
      : 'Não foi possível abrir o banco de dados local do GLUXO.';
    document.body.innerHTML = `<main style="min-height:100vh;display:grid;place-items:center;padding:24px;background:#09080b;color:#f5f2f6;font-family:Manrope,system-ui,sans-serif"><section style="width:min(100%,440px);padding:24px;border:1px solid #71313d;border-radius:18px;background:#151116"><div style="font-size:12px;letter-spacing:.14em;color:#ff667d;font-weight:800">GLUXO · PROTEÇÃO DE DADOS</div><h1 style="font-size:23px;margin:14px 0 8px">Armazenamento indisponível</h1><p style="line-height:1.55;color:#d2cbd4">${reason} Para proteger seu histórico, o aplicativo não abriu uma sessão temporária nem permitirá alterações que poderiam desaparecer ao fechar o app.</p><p style="line-height:1.55;color:#aaa1ad;font-size:13px">Seus dados existentes não foram apagados por esta tentativa. Verifique se o armazenamento do aplicativo/navegador está habilitado e tente novamente.</p><button onclick="location.reload()" style="width:100%;padding:14px;border:0;border-radius:12px;background:#e44760;color:white;font-weight:800;font-size:15px">Tentar novamente</button></section></main>`;
    try { if (window.GxSplash) GxSplash.done('app'); } catch (e) { }
    return;
  }
  /* As configurações salvas precisam ser LIDAS antes de qualquer gravação. Se a leitura falhar, nada em "meta" é gravado por cima (Store.metaOk). */
  if (Store.persistent) { let ok = false; for (let i = 0; i < 3 && !ok; i++) { try { await Store.all('meta'); ok = true; } catch (e) { await new Promise(r => setTimeout(r, 500 * (i + 1))); } } Store.metaOk = ok; if (!ok) { try { toast('Não consegui ler suas configurações salvas. Feche e abra o app de novo; nada foi apagado.'); } catch (e) { } } }
  try { await rsBoot(); } catch (e) { console.error(e); } /* ANTES de ler qualquer dado: substituição interrompida na vez anterior é desfeita por inteiro (snapshot), nunca fica pela metade */
  try { await psRestore(); } catch (e) { }
  try { mdBoot(); } catch (e) { }   /* modo de interface: escolha inicial e perda de Premium, antes de a primeira tela ser desenhada */
  await loadAll();
  let seeded = false;
  try { const ms = await Store.all('meta'); const lb = ms.find(x => x.id === 'last-backup'), bh = ms.find(x => x.id === 'backup-history'), sn = ms.find(x => x.id === 'bk-snooze'); const si = ms.find(x => x.id === 'insulin'); if (si) { const { id, ...rest } = si; Object.assign(S.ins, rest); S.skipBoot = JSON.parse(JSON.stringify([S.ins.skipPrev || null, { day: S.ins.skipDay, keys: S.ins.skip || {} }])); } if (lb) S.lastBackup = lb.ts; if (bh && S.backupHistory) Object.assign(S.backupHistory, { generatedAt: bh.generatedAt || 0, deviceAt: bh.deviceAt || 0, deviceName: bh.deviceName || '', deviceUri: bh.deviceUri || '', driveAt: bh.driveAt || 0, driveFileId: bh.driveFileId || '', driveStatus: bh.driveStatus || '', driveAttemptAt: bh.driveAttemptAt || 0, driveAttemptStatus: bh.driveAttemptStatus || '', importedAt: bh.importedAt || 0 }); if (sn) S.bkSnooze = sn.ts; } catch (e) { }
  /* Um processo encerrado não pode manter um envio em andamento: registra a interrupção ao reabrir. */
  if (S.backupHistory && S.backupHistory.driveAttemptStatus === 'sending') { S.backupHistory.driveAttemptStatus = 'interrupted'; if (typeof saveBackupHistory === 'function') await saveBackupHistory(); }
  insLoaded = true;
  try { const m = (await Store.all('meta')).find(x => x.id === 'a1c-target'); if (m && m.value >= 4 && m.value <= 12) S.a1cT = m.value; } catch (e) { }
  try { if (S.ins.dinnerMin === 150) S.ins.dinnerMin = 140; await insBackfill(); insSync(); await insSave(); } catch (e) { }
  try { const cm = (await Store.all('meta')).find(x => x.id === 'custom-alerts'); if (cm) caLoad(cm.value); if (caSeed()) await caSave(); caSync(); } catch (e) { }
  try { const am2 = (await Store.all('meta')).find(x => x.id === 'alert-center'); if (am2) acLoad(am2.value); acRefresh(); } catch (e) { }
  try { const sn = (await Store.all('meta')).find(x => x.id === 'swipe-nav'); if (sn && typeof sn.value === 'boolean') S.swipeNav = sn.value; } catch (e) { }
  try { const uc = (await Store.all('meta')).find(x => x.id === 'ui-cfg'); if (uc) S.uip = uipClean(uc.value); } catch (e) { }
  try { const us = (await Store.all('meta')).find(x => x.id === 'ui-scale'); if (us && SCALES.some(x => x[0] === us.value)) { S.scale = us.value; applyScale(); } } catch (e) { }
  try { const th = (await Store.all('meta')).find(x => x.id === 'theme'); if (th && ['light', 'dark', 'auto'].includes(th.value)) { S.theme = th.value; try { localStorage.setItem('tb-theme', th.value); } catch (e) { } } applyTheme(); } catch (e) { }
  try { const ac = (await Store.all('meta')).find(x => x.id === 'acc'); if (ac && ac.value && typeof ac.value === 'object') { S.acc = ac.value; try { localStorage.setItem('tb-acc', JSON.stringify(S.acc)); } catch (e) { } } } catch (e) { }
  try { const rw = (await Store.all('meta')).find(x => x.id === 'rewards'); if (rw && rw.value) S.rw = { got: {}, act: {}, init: false, ...rw.value }; rwReady = true; /* só agora as conquistas podem ser avaliadas: o estado salvo já foi lido */ } catch (e) { }
  try { const am = (await Store.all('meta')).find(x => x.id === 'alerts'); if (am && am.value) S.alerts = { ...AL_DEF, ...am.value }; if (S.ac.mode === 'bubble') alChFreeze(); alTrace('abertura', alPhoneOn()); { const mp = alChMirror(); if (mp && mp.v !== alPhoneOn()) { alTrace('espelho corrigiu', mp.v); S.alerts = { ...alCfg(), chPhone: mp.v }; alSave(); } } } catch (e) { }
  try { const pm = (await Store.all('meta')).find(x => x.id === 'profile'); if (pm && pm.value) S.profile = pfClean(pm.value); } catch (e) { }
  try { const pi = (await Store.all('meta')).find(x => x.id === 'profile-invite'); if (pi && pi.value > 0) S.pfSnooze = pi.value; } catch (e) { }
  try { const bm = (await Store.all('meta')).find(x => x.id === 'bolus'); if (bm) blLoad(bm.value); blReady = true; } catch (e) { blReady = false; }
/* @clinico:inicio */  try { const bf = (await Store.all('meta')).find(x => x.id === 'bolusflow'); if (bf) blfLoad(bf.value); } catch (e) { }/* @clinico:fim */
  try { const pm = (await Store.all('meta')).find(x => x.id === 'plan'); if (pm) plLoad(pm.value); else if (S.inslog.length || S.ins.basalTs) { S.plan.types = ['insulina']; await plSave(); } } catch (e) { }
  try { await insStamp(); } catch (e) { console.error(e); }
  try { if (skBackfill(S.skipBoot)) await insSave(); delete S.skipBoot; } catch (e) { console.error(e); }
  try { const th = (await Store.all('meta')).find(x => x.id === 'ther-hist'); thLoad(th ? th.value : null); } catch (e) { }
  try { const im = (await Store.all('meta')).find(x => x.id === 'ins-rem'); if (im) irLoad(im.value); const rr = irReconcile(S.ir, S.plan), pr = irPrune(S.ir, Date.now()); if (rr.changed || pr) await irSave(); irTzCheck(); } catch (e) { console.error(e); }
  try { const dm = (await Store.all('meta')).find(x => x.id === 'discoveries'); dcLoad(dm ? dm.value : null); } catch (e) { }
  try { const mc = (await Store.all('meta')).find(x => x.id === 'metrics-cfg'); if (mc && typeof mtLoadCfg === 'function') mtLoadCfg(mc.value); } catch (e) { }
  try { const ad = (await Store.all('meta')).find(x => x.id === 'alert-day'); if (ad) adLoad(ad.value); } catch (e) { }
  /* Etapa 4: migração das configurações antigas de alertas, depois de TUDO ter sido lido e antes de qualquer agendamento (tbCfgReady, irSync). Idempotente; não apaga nada. */
  try { const ip = (await Store.all('meta')).find(x => x.id === 'ics-pref'); if (ip && ip.value) S.icsPref = ip.value; } catch (e) { }
  try { await alMigRun({ boot: true }); } catch (e) { console.error(e); }
  /* Central de Alertas 0.50: um acontecimento, um alerta (junta duplicidades e troca chaves gerais), ANTES de qualquer agendamento. */
  try { await arLive(true); } catch (e) { console.error(e); }
  S.adReady = true; S.irReady = true; try { acSync(); } catch (e) { }
  try { if (typeof tbCfgReady === 'function') tbCfgReady(); } catch (e) { }
  try { await drvLoadPref(); setTimeout(() => { try { drvAuto(); } catch (e) { } }, 3000); } catch (e) { }
  try { const sv = (await Store.all('meta')).find(x => x.id === 'saved-meals'); if (sv && Array.isArray(sv.value)) S.saved = sv.value; } catch (e) { }
  try { const rt = (await Store.all('meta')).find(x => x.id === 'report-templates'); if (rt && Array.isArray(rt.value)) S.rpSaved = rpCleanSaved(rt.value); } catch (e) { }
  askPersist();
  try { seeded = (await Store.all('meta')).some(x => x.id === 'seeded'); } catch (e) { }
  if (!seeded) {
    if (!S.records.length && !S.hba.length && !S.schemes.length) {
      const ex = makeExamples();
      await Store.putMany('records', ex.recs); await Store.putMany('schemes', ex.schemes); await Store.putMany('hba1c', ex.hba); await loadAll();
    }
    try { await Store.put('meta', { id: 'seeded', at: Date.now() }); } catch (e) { }
  }
  try { await heBoot(); } catch (e) { console.error(e); }
  S.route = routeFromHash();
  render();
  try { rsAfterBoot(); } catch (e) { }
  try { if (window.GxSplash) GxSplash.done('app'); } catch (e) { }
  S.irLive = true; try { irFlushQueue(); irSync(1500); } catch (e) { }
  try { flSchedule(); } catch (e) { } /* biblioteca nutricional: importação e índice só depois da abertura, em segundo plano */
})();
