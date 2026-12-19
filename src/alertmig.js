/* ================= Alertas e lembretes · migração das configurações antigas (Etapa 4) =================
   Roda uma vez na abertura (depois de todas as configurações serem lidas e antes de qualquer agendamento) e depois de restaurar uma cópia de segurança.
   A lógica está em alertmig-core.js. Aqui só leitura/gravação, na ordem segura:
   1) lê o que está gravado;  2) calcula a versão limpa (sem alterar nada ainda);
   3) guarda UMA cópia do original das chaves que serão reescritas (meta "alerts-mig-orig", nunca sobrescrita nem apagada);
   4) grava;  5) relê e confere. Só então registra a migração como confirmada (meta "alerts-mig").
   Se a conferência falhar, o original é devolvido e a migração tenta de novo na próxima abertura.
   Idempotente: sem nada a mudar, não grava nada. Não toca em registros clínicos nem em Meu tratamento. */
let amBusy = false;
async function alMigRun(opt) {
  opt = opt || {};
  if (amBusy) return { skipped: 'busy' };
  if (Store.persistent && !Store.metaOk) return { skipped: 'meta' }; /* sem conseguir ler as configurações, nada é gravado por cima */
  amBusy = true;
  try {
    const metas = await Store.all('meta'), find = id => metas.find(x => x.id === id), has = id => !!find(id), val = id => (find(id) || {}).value;
    const alSnap = amCanon(S.alerts); /* foto das preferências em memória: se a pessoa mexer enquanto a migração grava, a escolha dela vale */
    const next = amMigrate({ alerts: S.alerts, hasAlerts: has('alerts'), ir: S.ir, ca: S.ca, icsPref: S.icsPref, bubble: !!(S.ac && S.ac.mode === 'bubble'), def: AL_DEF, icsKeys: ICS_ITEMS.map(x => x.k), mkId: uid });
    /* o que realmente precisa ser reescrito: só as chaves que já existiam gravadas e diferem da versão limpa */
    const todo = [];
    if (has('alerts') && !amSame(val('alerts'), next.alerts)) todo.push({ id: 'alerts', value: next.alerts });
    if (has('ins-rem') && !amSame(val('ins-rem'), next.ir)) todo.push({ id: 'ins-rem', value: next.ir });
    if (has('custom-alerts') && !amSame(val('custom-alerts'), next.ca)) todo.push({ id: 'custom-alerts', value: next.ca });
    if (has('ics-pref') && val('ics-pref') != null && !amSame(val('ics-pref'), next.icsPref)) todo.push({ id: 'ics-pref', value: next.icsPref });
    const mark = find('alerts-mig'), res = { ok: true, changes: next.changes, written: todo.map(t => t.id) };
    if (todo.length) {
      if (!has('alerts-mig-orig')) { const data = {}; for (const t of todo) data[t.id] = val(t.id); await Store.put('meta', { id: 'alerts-mig-orig', v: AM_VERSION, at: Date.now(), data }); }
      /* a pessoa mudou uma preferência durante a migração: não grava a versão antiga por cima (a próxima abertura migra de novo, é idempotente) */
      if (amCanon(S.alerts) !== alSnap) { const i = todo.findIndex(t => t.id === 'alerts'); if (i >= 0) todo.splice(i, 1); }
      for (const t of todo.slice()) { if (t.id === 'alerts' && amCanon(S.alerts) !== alSnap) { todo.splice(todo.indexOf(t), 1); continue; } await Store.put('meta', { id: t.id, value: t.value }); }
      /* confirmação: relê do armazenamento e confere, uma a uma */
      const after = await Store.all('meta'), bad = todo.filter(t => !amSame((after.find(x => x.id === t.id) || {}).value, t.value));
      if (bad.length) {
        for (const t of bad) { try { await Store.put('meta', { id: t.id, value: val(t.id) }); } catch (e) { } } /* devolve o original; tenta de novo na próxima abertura */
        return { ok: false, changes: next.changes, failed: bad.map(t => t.id) };
      }
      /* só agora a memória passa a usar a versão migrada (e os agendamentos se refazem a partir dela) */
      if (todo.some(t => t.id === 'alerts') && amCanon(S.alerts) === alSnap) S.alerts = next.alerts;
      if (todo.some(t => t.id === 'ins-rem')) { irLoad(next.ir); try { irSync(300); } catch (e) { } }
      if (todo.some(t => t.id === 'custom-alerts')) { caLoad(next.ca); try { caSync(); } catch (e) { } }
      if (todo.some(t => t.id === 'ics-pref')) S.icsPref = next.icsPref;
    }
    if (!mark || mark.v !== AM_VERSION) await Store.put('meta', { id: 'alerts-mig', v: AM_VERSION, at: Date.now(), n: next.changes.length, written: res.written, confirmed: true, from: opt.restore ? 'restore' : 'boot' });
    return res;
  } catch (e) { console.error(e); return { ok: false, error: String(e && e.message || e) }; }
  finally { amBusy = false; }
}
