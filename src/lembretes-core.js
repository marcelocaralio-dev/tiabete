/* ================= Central de lembretes do tratamento · núcleo (sem DOM, testável em Node) =================
   Só LÊ o tratamento (S.plan) e os lembretes de insulina (S.ir) e monta uma lista única, em grupos, para a página Alertas e lembretes.
   Não existe motor novo: quem agenda, repete, confirma, adia e persiste continuam sendo plan.js (plCollect/planAlarms), insrem-core.js e
   native/*.js. Este arquivo só decide COMO a tela mostra e COMO os interruptores falam com esses mesmos campos.

   Separação entre tratamento e aviso:
   · Tratamento (nunca alterado aqui): nome, dose, horários, dias do item, suspensão, tipo.
   · Aviso (o que esta camada altera): interruptor de cada horário (alarm/off do item, ou "on" do lembrete de insulina) e os DIAS DO AVISO.
   · Dias do aviso de medicamentos e medições ficam em S.alerts.rp (preferência de aviso), nunca em S.plan. Só restringem: o aviso nunca toca
     em dia em que o tratamento não pede (dias do aviso ∩ dias do item). Se a interseção ficasse vazia, vale o dia do tratamento (nunca silencia sem querer).
   · Horário e dose só mudam em Meu tratamento; esta camada não escreve em nenhum deles. */

const LC_WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const LC_ALL = [0, 1, 2, 3, 4, 5, 6];
const LC_GROUPS = [
  ['basal', 'Insulina basal', 'Aplicação programada da basal'],
  ['rapida', 'Insulinas rápidas', 'Aplicações nas refeições'],
  ['outra', 'Outros tipos de insulina', 'Pré-misturadas, combinações e outras'],
  ['med', 'Medicamentos', 'Remédios que não são insulina'],
  ['medicao', 'Medições de glicemia', 'Horários para medir'],
  ['bomba', 'Bomba de insulina', 'Troca do cateter']
];
const lcTime = t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t || '');
const lcDaySet = d => [...new Set((Array.isArray(d) ? d : []).map(Number).filter(x => Number.isInteger(x) && x >= 0 && x <= 6))].sort();
const lcEffDays = d => { const s = lcDaySet(d); return s.length ? s : LC_ALL; };
const lcNorm = d => { const s = lcDaySet(d); return s.length === 7 ? [] : s; };       /* [] = todos os dias (mesma convenção do app) */
const lcDaysTxt = d => { const s = lcDaySet(d); return !s.length || s.length === 7 ? 'todos os dias' : s.join() === '1,2,3,4,5' ? 'dias úteis' : s.join() === '0,6' ? 'fins de semana' : s.map(x => LC_WD[x]).join(', '); };
const lcKey = (itemId, t) => itemId + '@' + t;
const lcSecOf = (plan, itemId) => ['insulin', 'meds', 'checks'].find(k => (plan[k] || []).some(x => x.id === itemId)) || '';
const lcItemOf = (plan, itemId) => { const k = lcSecOf(plan, itemId); return k ? plan[k].find(x => x.id === itemId) : null; };

/* Dias em que o AVISO de um horário toca (convenção do app: [] = todos). rp = S.alerts.rp (preferências de aviso). */
/* extra = dias herdados de um lembrete diário juntado a este alerta (alerts.ch[ref].d): só ACRESCENTAM; nunca mexem no item. */
function lcRemDays(it, t, rp, extra) {
  const ex = Array.isArray(extra) ? { d: extra } : extra || {}, x = lcDaySet(ex.d);
  if (ex.x && x.length) return lcNorm(x);                /* só dias herdados: os dias do tratamento ficam como estão, apenas deixam de avisar */
  const res = lcRemDays0(it, t, rp);
  return res.length && x.length ? lcNorm([...res, ...x]) : res;
}
/* registro de alertas do horário: { d: dias herdados, x: 1 = avisa SÓ nos herdados } */
const lcExtraOf = (cfg, it, t) => it ? ((cfg && cfg.ch) || {})['plan:' + lcKey(it.id, t)] : undefined;
function lcRemDays0(it, t, rp) {
  const base = lcEffDays(it && it.days), ov = rp && it && rp[lcKey(it.id, t)];
  if (ov && Array.isArray(ov.days) && ov.days.length) { const inter = base.filter(d => lcDaySet(ov.days).includes(d)); if (inter.length) return lcNorm(inter); }
  return lcNorm(base);
}
/* Muda os dias do aviso de um horário. Devolve { ok, rp (novo objeto), err }. Nunca altera o item. */
function lcSetDays(rp, it, t, days) {
  const base = lcEffDays(it.days), sel = lcDaySet(days).filter(d => base.includes(d)), out = { ...(rp || {}) }, k = lcKey(it.id, t);
  if (!sel.length) return { ok: false, rp: out, err: 'Marque pelo menos um dia em que o tratamento pede este horário.' };
  if (sel.length === base.length) delete out[k]; else out[k] = { days: sel };
  return { ok: true, rp: out, err: '' };
}
/* Tira preferências de horários que não existem mais no tratamento (mudou o horário, o item foi removido) */
function lcPruneRp(rp, plan) {
  const out = {}; let ch = false;
  for (const [k, v] of Object.entries(rp || {})) {
    const i = k.indexOf('@'), it = i > 0 ? lcItemOf(plan, k.slice(0, i)) : null;
    if (it && (it.times || []).includes(k.slice(i + 1)) && v && Array.isArray(v.days) && v.days.length) out[k] = { days: lcDaySet(v.days) }; else ch = true;
  }
  return { rp: out, changed: ch || Object.keys(out).length !== Object.keys(rp || {}).length };
}
function lcQuietAt(cfg, t) {
  if (!cfg || !cfg.plQuiet || !cfg.quiet || !lcTime(t) || !lcTime(cfg.qFrom) || !lcTime(cfg.qTo)) return false;
  const m = x => +x.slice(0, 2) * 60 + +x.slice(3), v = m(t), f = m(cfg.qFrom), e = m(cfg.qTo);
  return f === e ? false : f < e ? (v >= f && v < e) : (v >= f || v < e);
}
function lcNextAt(days, time, now) {
  const d0 = new Date(now), ds = lcEffDays(days);
  for (let i = 0; i < 8; i++) { const x = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + i); if (!ds.includes(x.getDay())) continue; const ts = mkTs(isoDate(x), time); if (ts > now) return ts; }
  return null;
}
const lcRealTimes = it => ((it && it.times) || []).filter(t => lcTime(t) && !((it.guess || []).includes(t)));
const lcActive = it => !!it && !it.paused && !it.sug;

/* ---------- modelo da tela ----------
   { groups:[{ k, t, d, items:[item], rows, on, ring }], items, rows, ring, on }
   item: { id, sec:'insulin'|'meds'|'checks'|'pump', name, dose, state:'ok'|'paused'|'ended'|'confirm'|'typeoff'|'notimes'|'nodate'|'removed', tbd:[HH:MM], rows:[row], on, ring, next }
   row:  { id, src:'pl'|'ir'|'pump', itemId, ref (HH:MM do tratamento ou id do lembrete), time, days (convenção: [] = todos), daysTxt, switchOn, ring, locked, why, next, quiet, linked }
   why (só quando switchOn e não toca): 'masterPlan' | 'masterIr' | 'type' | 'removed' | 'timegone' | '' */
function lcModel(plan, ir, cfg, now) {
  plan = plan || {}; ir = ir || { items: [], on: true, adopted: [], state: {} }; cfg = cfg || {}; now = now || Date.now();
  const types = plan.types || [], rp = cfg.rp || {}, masterPlan = cfg.plan !== false;
  const G = {}; for (const g of LC_GROUPS) G[g[0]] = { k: g[0], t: g[1], d: g[2], items: [] };
  const covered = new Set((ir.items || []).map(r => lcKey(r.itemId, r.src || r.time)));
  const placed = new Set(), quiet = t => lcQuietAt(cfg, t);
  const finish = it => {
    it.rows.sort((a, b) => a.time.localeCompare(b.time) || (a.src === 'ir' ? 1 : -1));
    it.on = it.rows.filter(r => r.switchOn).length; it.ring = it.rows.filter(r => r.ring).length;
    it.next = it.rows.filter(r => r.ring && r.next).reduce((m, r) => (m == null || r.next < m ? r.next : m), null); return it;
  };
  const irRow = (r, it, plItem) => {
    const st = irStatusOf(r, plan), why = st === 'paused' ? irPausedWhy(r, plan) : '', ring = irActive(ir, r, plan);
    const lockedLink = st === 'removed' || st === 'timegone', lockedItem = st === 'paused' && ['suspended', 'confirm', 'type'].includes(why);
    const perceived = !!(r.on && !r.flag && st !== 'removed' && st !== 'paused');
    const linked = !!(plItem && r.src && (plItem.times || []).includes(r.src));
    return { id: 'ir:' + r.id, src: 'ir', itemId: r.itemId, ref: r.id, time: r.time, days: r.days || [], daysTxt: lcDaysTxt(r.days), switchOn: perceived, ring,
      locked: lockedLink || lockedItem, why: !ring && st === 'paused' && lockedItem ? why : !ring && perceived ? (!ir.on ? 'masterIr' : '') : (lockedLink ? st : ''), next: ring ? irNextShown(ir, r, now) : null, quiet: ring && quiet(r.time), linked, meal: r.meal || '', irType: r.type };
  };
  const mk = (id, sec, name, dose, state) => ({ id, sec, name: name || 'Sem nome', dose: dose || '', state, tbd: [], rows: [], on: 0, ring: 0, next: null });
  /* insulinas do tratamento */
  for (const p of plan.insulin || []) {
    const role = irRoleType(p.role), g = role === 'basal' ? 'basal' : role === 'rapida' ? 'rapida' : 'outra';
    const state = p.sug ? 'confirm' : p.paused ? (p.end ? 'ended' : 'paused') : !types.includes('insulina') ? 'typeoff' : 'ok';
    const it = mk(p.id, 'insulin', p.name, p.dose, state); it.tbd = (p.guess || []).filter(lcTime);
    /* Lembretes vinculados a uma insulina inativa não entram na Central de Alertas.
       Marcamos o vínculo como reconhecido para que não reapareçam como lembretes órfãos. */
    for (const r of ir.items || []) if (r.itemId === p.id) {
      placed.add(r.id);
      if (state === 'ok') it.rows.push(irRow(r, it, p));
    }
    if (state === 'ok') for (const t of lcRealTimes(p)) {
      if (covered.has(lcKey(p.id, t))) continue;
      const on = !!p.alarm && !(p.off || []).includes(t), days = lcRemDays(p, t, rp, lcExtraOf(cfg, p, t)), ring = on && masterPlan;
      it.rows.push({ id: 'pl:' + lcKey(p.id, t), src: 'pl', itemId: p.id, ref: t, time: t, days, daysTxt: lcDaysTxt(days), switchOn: on, ring, locked: false, why: on && !masterPlan ? 'masterPlan' : '', next: ring ? lcNextAt(days, t, now) : null, quiet: ring && quiet(t), linked: true });
    }
    if (state === 'ok' && !it.rows.length && !it.tbd.length) it.state = 'notimes';
    G[g].items.push(finish(it));
  }
  /* lembretes de insulina que perderam a insulina do tratamento: aparecem para a pessoa decidir (nada é apagado sozinho) */
  const orphans = (ir.items || []).filter(r => !placed.has(r.id));
  for (const r of orphans) {
    const g = r.type === 'basal' ? 'basal' : 'rapida'; let it = G[g].items.find(x => x.id === 'orphan:' + g);
    if (!it) { it = mk('orphan:' + g, 'insulin', 'Lembretes sem insulina no tratamento', '', 'removed'); G[g].items.push(it); }
    it.rows.push(irRow(r, it, null)); finish(it);
  }
  /* medicamentos e medições */
  const plainItems = (sec, grp, typeKey) => {
    for (const p of plan[sec] || []) {
      const typeOk = !typeKey || types.includes(typeKey), state = p.sug ? 'confirm' : p.paused ? (p.end ? 'ended' : 'paused') : !typeOk ? 'typeoff' : 'ok';
      const it = mk(p.id, sec, p.name, sec === 'checks' ? '' : p.dose, state); it.tbd = (p.guess || []).filter(lcTime);
      if (state === 'ok') for (const t of lcRealTimes(p)) {
        const on = !!p.alarm && !(p.off || []).includes(t), days = lcRemDays(p, t, rp, lcExtraOf(cfg, p, t)), ring = on && masterPlan;
        it.rows.push({ id: 'pl:' + lcKey(p.id, t), src: 'pl', itemId: p.id, ref: t, time: t, days, daysTxt: lcDaysTxt(days), switchOn: on, ring, locked: false, why: on && !masterPlan ? 'masterPlan' : '', next: ring ? lcNextAt(days, t, now) : null, quiet: ring && quiet(t), linked: true });
        }
      if (state === 'ok' && !it.rows.length && !it.tbd.length) it.state = 'notimes';
      G[grp].items.push(finish(it));
    }
  };
  plainItems('meds', 'med', 'remedios'); plainItems('checks', 'medicao', '');
  /* bomba: uma única linha, o aviso da troca do cateter (horário do aviso e intervalo vêm de Meu tratamento) */
  if (types.includes('bomba')) {
    const pu = plan.pump || {}, it = mk('pump', 'pump', 'Troca do cateter' + (pu.model ? ' · ' + pu.model : ''), '', pu.lastChange ? 'ok' : 'nodate');
    if (pu.lastChange) {
      const due = isoDate(new Date(addDays(mkTs(pu.lastChange, '12:00'), pu.siteDays || 3))), at = mkTs(due, lcTime(pu.siteTime) ? pu.siteTime : '08:00'), on = !!pu.alarm, ring = on && masterPlan;
      it.rows.push({ id: 'pump', src: 'pump', itemId: 'pump', ref: pu.siteTime, time: lcTime(pu.siteTime) ? pu.siteTime : '08:00', days: [], daysTxt: 'a cada ' + (pu.siteDays || 3) + ' dias', switchOn: on, ring, locked: false, why: on && !masterPlan ? 'masterPlan' : '', next: ring && at > now ? at : null, quiet: ring && quiet(pu.siteTime), linked: true, due, overdue: at <= now });
    }
    G.bomba.items.push(finish(it));
  }
  const groups = LC_GROUPS.map(g => { const x = G[g[0]]; x.rows = x.items.reduce((n, i) => n + i.rows.length, 0); x.on = x.items.reduce((n, i) => n + i.on, 0); x.ring = x.items.reduce((n, i) => n + i.ring, 0); return x; });
  return { groups, items: groups.reduce((n, g) => n + g.items.length, 0), rows: groups.reduce((n, g) => n + g.rows, 0), on: groups.reduce((n, g) => n + g.on, 0), ring: groups.reduce((n, g) => n + g.ring, 0) };
}

/* ---------- interruptores (só campos de AVISO; nunca dose, horário ou nome) ---------- */
const lcSnap = (plan, ir, it) => JSON.stringify([it && it.alarm, it && (it.off || []).slice().sort(), (ir.items || []).filter(r => it && r.itemId === it.id).map(r => [r.id, r.on])]);
/* estado percebido de cada horário do item (o que a tela mostra: ligado/desligado) */
function lcPerceived(plan, ir, it) {
  const out = {}, covered = new Set((ir.items || []).filter(r => r.itemId === it.id).map(r => r.src || r.time));
  for (const t of lcRealTimes(it)) if (!covered.has(t)) out['pl@' + t] = !!it.alarm && !(it.off || []).includes(t);
  for (const r of (ir.items || []).filter(r => r.itemId === it.id)) { const st = irStatusOf(r, plan), why = st === 'paused' ? irPausedWhy(r, plan) : ''; out['ir@' + r.id] = !!(r.on && !r.flag && st !== 'removed' && !(st === 'paused' && ['alarm', 'time'].includes(why))); }
  return out;
}
/* Liga/desliga UM horário. Ligar um horário não liga os outros sem querer (o que estava desligado continua desligado). Devolve true se algo mudou. */
function lcSetRow(plan, ir, itemId, kind, ref, on) {
  const it = lcItemOf(plan, itemId); if (!it) return false; const before = lcSnap(plan, ir, it), was = lcPerceived(plan, ir, it), target = (kind === 'ir' ? 'ir@' : 'pl@') + ref;
  const r0 = kind === 'ir' ? (ir.items || []).find(x => x.id === ref && x.itemId === itemId) : null; if (kind === 'ir' && !r0) return false;
  if (!on) { if (kind === 'ir') r0.on = false; else it.off = [...new Set([...(it.off || []), ref])]; return lcSnap(plan, ir, it) !== before; }
  if (kind === 'ir' && (r0.flag === 'removed' || r0.flag === 'timegone')) return false;
  it.alarm = true; if (kind === 'ir') { r0.on = true; if (r0.src) it.off = (it.off || []).filter(x => x !== r0.src); } else it.off = (it.off || []).filter(x => x !== ref);
  const now = lcPerceived(plan, ir, it);
  for (const k of Object.keys(now)) {
    if (k === target || !now[k] || was[k]) continue;                       /* ficou ligado sem a pessoa pedir: volta a desligado */
    if (k.startsWith('pl@')) it.off = [...new Set([...(it.off || []), k.slice(3)])];
    else { const r = ir.items.find(x => x.id === k.slice(3)); if (r) { if (r.src) it.off = [...new Set([...(it.off || []), r.src])]; else r.on = false; } }
  }
  return lcSnap(plan, ir, it) !== before;
}
/* Liga/desliga todos os avisos de um item */
function lcSetItem(plan, ir, itemId, on) {
  const it = lcItemOf(plan, itemId); if (!it) return false; const before = lcSnap(plan, ir, it), mine = (ir.items || []).filter(r => r.itemId === itemId);
  if (on) { it.alarm = true; it.off = []; for (const r of mine) if (!r.flag) r.on = true; }
  else { it.alarm = false; for (const r of mine) r.on = false; }
  return lcSnap(plan, ir, it) !== before;
}
if (typeof module !== 'undefined' && module.exports) module.exports = { LC_GROUPS, LC_WD, lcTime, lcDaySet, lcEffDays, lcNorm, lcDaysTxt, lcKey, lcItemOf, lcRemDays, lcExtraOf, lcSetDays, lcPruneRp, lcQuietAt, lcNextAt, lcRealTimes, lcModel, lcPerceived, lcSetRow, lcSetItem };
