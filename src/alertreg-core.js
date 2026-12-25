/* ================= Registro central de alertas · núcleo puro (sem DOM, testável em Node) =================
   Fonte única da Central de Alertas (0.50.0). Responde, num só lugar, a três perguntas:
   1) QUAIS alertas existem e sob qual identificação única (ids: pl:item@HH:MM, ir:id, pump, rem:k, post:k, ca:id, cfg:chave);
   2) quando DOIS cadastros representam o mesmo acontecimento (ex.: "Glicemia em jejum · 06:55" do tratamento e o lembrete diário
      "Medir glicemia em jejum"): o do tratamento é o dono, o outro é absorvido (some da lista, deixa de agendar, e o "ligado" passa ao dono);
   3) a regra de cobertura usada pelos agendadores do Android (native.js), para nenhum deles ter regra própria de duplicidade.
   Não existe motor novo: plan.js, insrem*.js, alertas.js e native/*.js continuam executando. Este arquivo só lê o estado e devolve a lista/decisões.
   Depende de lembretes-core.js e insrem-core.js (lcModel, lcSetRow, lcRealTimes, lcEffDays, lcNorm, lcKey, irRoleType). Idempotente: aplicar o resultado de novo não muda nada. */
const AR_VERSION = 2;
const AR_DAILY = ['jejum', 'almoco', 'jantar', 'deitar', 'basal'];
const AR_DAILY_T = { jejum: 'Medir glicemia em jejum', almoco: 'Medir glicemia antes do almoço', jantar: 'Medir glicemia antes do jantar', deitar: 'Medir glicemia ao deitar', basal: 'Hora da insulina basal' };
const AR_POST = { fast: ['postFast', 'Medir 2 h depois · jejum'], lunch: ['postLunch', 'Medir 2 h depois · almoço'], dinner: ['postDinner', 'Medir 2 h depois · jantar'] };
const AR_GROUPS = [['med', 'Glicemia e medições'], ['ins', 'Insulina e medicamentos'], ['pos', 'Medições depois da insulina'], ['pers', 'Alertas personalizados'], ['out', 'Outros avisos']];
const AR_RE = { jejum: /jejum|(antes|pr[ée][- ]?prandial) d[oe] caf[eé]/i, almoco: /almo[cç]o/i, jantar: /jantar|janta\b/i, deitar: /deitar|dormir/i };
const AR_POSTRE = /\b(ap[óo]s|depois|p[óo]s)\b/i;
const arTime = t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t || '');
const arMin = t => +t.slice(0, 2) * 60 + +t.slice(3);
const arDiff = (a, b) => { const d = Math.abs(arMin(a) - arMin(b)); return Math.min(d, 1440 - d); };
const arEvery = d => { const s = new Set((Array.isArray(d) ? d : []).map(Number)); return s.size === 0 || s.size === 7; };
const arClone = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
/* propósito de uma medição do tratamento: "jejum", "almoço", "jantar" ou "deitar". Medição "depois/após" nunca é uma dessas (é outro acontecimento). */
function arCheckPurpose(name) {
  const n = String(name || ''); if (AR_POSTRE.test(n)) return '';
  for (const k of ['jejum', 'almoco', 'jantar', 'deitar']) if (AR_RE[k].test(n)) return k;
  return '';
}
const arDailyTime = (pref, k, dflt) => { const p = pref && pref[k]; return p && arTime(p.t) ? p.t : (typeof dflt === 'function' ? dflt(k) : '') || ''; };

/* "Meu tratamento" é a única fonte sobre insulina em uso. Mesmo critério do núcleo: lcActive (nem suspensa/encerrada, nem a confirmar) e tipo de tratamento "insulina". */
const arInsActive = (plan, it) => !!(plan && (plan.types || []).includes('insulina') && lcActive(it));
function arBasalActive(plan) { return ((plan && plan.insulin) || []).some(it => arInsActive(plan, it) && irRoleType(it.role) === 'basal'); }
/* Sem basal ativa não existe lembrete diário de basal (a preferência fica guardada). Os demais diários não dependem de insulina. */
function arDailyAllowed(k, plan) { return k !== 'basal' || arBasalActive(plan); }
/* Dono de um lembrete diário: o alerta do tratamento (ou de insulina) com a MESMA FINALIDADE, qualquer que seja o horário ou os dias.
   Havendo mais de um (duas basais, por exemplo), fica o já vinculado; senão, o de horário mais próximo (só desempate, nunca critério de equivalência). */
function arDailyOwner(k, time, plan, ir, link) {
  if (!AR_DAILY.includes(k)) return null;
  plan = plan || {}; const cands = [], items = (ir && ir.items) || [];
  const ref0 = arTime(link && link.at) ? link.at : arTime(time) ? time : '00:00';
  const add = (src, itemId, ref, t, days) => cands.push({ src, id: src === 'ir' ? 'ir:' + ref : 'pl:' + lcKey(itemId, ref), itemId, ref, time: t, days: days || [], keep: link && link.item === itemId ? 0 : 1, d: arDiff(t, ref0) });
  if (k === 'basal') {
    /* lembrete de insulina só é candidato se apontar para uma insulina realmente em uso (sem vínculo, removida, suspensa ou a confirmar ficam de fora) */
    for (const r of items) if (r.type === 'basal' && arTime(r.time) && !r.flag) { const it = irPlanItem(plan, r); if (arInsActive(plan, it) && irRoleType(it.role) !== 'rapida') add('ir', r.itemId, r.id, r.time, r.days); }
    for (const it of plan.insulin || []) {
      if (!arInsActive(plan, it) || irRoleType(it.role) !== 'basal') continue;
      for (const t of lcRealTimes(it)) if (!items.some(r => r.itemId === it.id && (r.src || r.time) === t)) add('pl', it.id, t, t, it.days);
    }
  } else for (const it of plan.checks || []) {
    if (!lcActive(it) || arCheckPurpose(it.name) !== k) continue;
    for (const t of lcRealTimes(it)) add('pl', it.id, t, t, it.days);
  }
  cands.sort((a, b) => a.keep - b.keep || a.d - b.d || (a.src === b.src ? 0 : a.src === 'ir' ? -1 : 1) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return cands[0] || null;
}
/* dias em que o lembrete diário tocava e o dono não: o dono passa a avisar neles (sem mexer no tratamento) */
/* máscara do agendador Android: bit 0 = domingo; [] = todos os dias (127) */
const arDayMask = days => { const s = lcDaySet(days); return s.length && s.length < 7 ? s.reduce((v, d) => v | (1 << d), 0) : 127; };
const arGapDays = days => arEvery(days) ? [] : [0, 1, 2, 3, 4, 5, 6].filter(d => !days.map(Number).includes(d));
const arRefOf = own => own.src === 'ir' ? 'ir:' + own.ref : 'plan:' + lcKey(own.itemId, own.ref);

/* ---------- preferências por alerta: UM registro (cfg.ch[ref] = { b: bolha, p: celular, r: minutos da repetição }) ---------- */
const arChGet = (cfg, ref) => { const c = (cfg && cfg.ch && cfg.ch[ref]) || {}; return { b: c.b !== undefined ? !!c.b : !/^(rem|post):/.test(ref), p: c.p !== undefined ? !!c.p : true, r: +c.r || 0 }; };
function arChSet(ch, ref, patch) { const out = { ...(ch || {}) }; out[ref] = { ...(out[ref] || {}), ...patch }; return out; }
/* muda o registro de identificador; o destino que já tem escolha própria não é sobrescrito */
function arChMove(ch, from, to) { if (from === to || !ch[from]) return false; const r = (ch[to] && ch[to].r) || ch[from].r; ch[to] = { ...ch[from], ...(ch[to] || {}) }; if (r) ch[to].r = r; delete ch[from]; return true; }
/* qual alerta gerou um item da bolha */
function arBubbleRef(src, occ, text) {
  let m = /^pl:\d{4}-\d\d-\d\d\|(.+)$/.exec(occ || ''); if (m) return 'plan:' + m[1];
  m = /^ir:\d{4}-\d\d-\d\d\|([^@]+)/.exec(occ || ''); if (m) return 'ir:' + m[1];
  m = /^ca:([^|]+)\|/.exec(occ || ''); if (m) return 'ca:' + m[1];
  m = /^ar:\d{4}-\d\d-\d\d\|((?:rem|post):\w+)/.exec(occ || ''); if (m) return m[1];
  if (src === 'plano' && /bomba|cateter/i.test(text || '')) return 'pump';
  return { rem: 'cfg:bMiss', basal: 'cfg:bBasal', bkp: 'cfg:backup', conq: 'cfg:rewards' }[src] || '';
}
/* horários de cada item: permite levar as preferências quando o horário ou a origem mudam */
function arSlots(plan, ir) {
  const s = {};
  for (const sec of ['insulin', 'meds', 'checks']) for (const it of (plan && plan[sec]) || []) s['p:' + it.id] = lcRealTimes(it).slice().sort();
  for (const r of (ir && ir.items) || []) if (r.itemId) s['i:' + r.id] = r.itemId + '@' + (r.src || r.time);
  return s;
}
function arRekey(ch, prev, cur) {
  let moved = [];
  const go = (a, b) => { if (arChMove(ch, a, b)) moved.push({ from: a, to: b }); };
  const irAt = (slots, key) => Object.keys(slots).find(k => k[0] === 'i' && slots[k] === key);
  for (const k of Object.keys(cur)) if (k[0] === 'p') {
    const id = k.slice(2), was = (prev && prev[k]) || [], gone = was.filter(t => !cur[k].includes(t)), born = cur[k].filter(t => !was.includes(t));
    if (gone.length && gone.length === born.length) gone.forEach((t, i) => go('plan:' + lcKey(id, t), 'plan:' + lcKey(id, born[i])));
    for (const t of cur[k]) { const i = irAt(cur, id + '@' + t); if (i) go('plan:' + lcKey(id, t), 'ir:' + i.slice(2)); }
  }
  for (const k of Object.keys(prev || {})) if (k[0] === 'i' && !cur[k]) { const [id, t] = prev[k].split('@'); if ((cur['p:' + id] || []).includes(t)) go('ir:' + k.slice(2), 'plan:' + lcKey(id, t)); }
  return moved;
}

/* O alarme do tratamento só em ALGUNS dias cede ao lembrete diário do MESMO acontecimento (mesma finalidade e mesmo horário). */
function arPlanYields(a, daily) {
  if (!a || !a.days || !a.days.length || a.days.length >= 7) return false;
  for (const d of daily || []) {
    if (!arTime(d.t) || a.time !== d.t) continue;
    if (a.sec === 'Insulina') { if (d.k === 'basal' && a.basal) return true; continue; }
    if (a.sec === 'Medição' && d.k !== 'basal' && arCheckPurpose(a.label) === d.k) return true;
  }
  return false;
}
/* "Medir 2 h depois" só é coberto por um alarme "depois/após" da MESMA refeição no MESMO minuto. */
function arPostCovered(at, day, alarms, mkTs, kind) {
  const re = kind === 'fast' ? /jejum|caf[eé]/i : AR_RE[{ lunch: 'almoco', dinner: 'jantar' }[kind]];
  return !!re && (alarms || []).some(a => a.sec === 'Medição' && !a.pump && AR_POSTRE.test(a.label || '') && re.test(a.label || '') && Math.abs(mkTs(day, a.time) - at) < 60000);
}

/* ---------- reconciliação (migração e uso contínuo) ----------
   inp: { plan, ir, pref (meta ics-pref), rem (meta rem-active), cfg (alCfg), native, dflt(k) }
   Devolve { plan, ir, pref, cfgPatch, changes[], moves[{from,to}], dirty:{plan,ir,pref,cfg} }. Não altera inp. */
/* dias em que o dono avisa SEM o que foi herdado: por horário (rp) para o tratamento; dias do lembrete para insulina */
function arOwnerDays(own, plan, ir, cfg) {
  if (own.src === 'ir') { const r = ((ir && ir.items) || []).find(x => x.id === own.ref); return (r && r.days) || []; }
  return lcRemDays(lcItemOf(plan, own.itemId), own.ref, cfg && cfg.rp);
}
function arReconcile(inp) {
  const plan = arClone(inp.plan) || {}, ir = arClone(inp.ir) || { items: [], adopted: [], state: {}, on: true }, pref0 = inp.pref && typeof inp.pref === 'object' && !Array.isArray(inp.pref) ? inp.pref : {};
  const pref = arClone(pref0), ch = [], moves = [], dirty = { plan: false, ir: false, pref: false, cfg: false }, cfgPatch = {};
  const chan = arClone((inp.cfg && inp.cfg.ch) || {});
  /* 0) chaves gerais deixam de existir: cada alerta tem o seu interruptor. Chave geral desligada vira "todos os alertas dela desligados" (o efeito que a pessoa tinha continua igual). */
  if (inp.cfg && inp.cfg.plan === false) {
    for (const sec of ['insulin', 'meds', 'checks']) for (const it of plan[sec] || []) if (it.alarm) { it.alarm = false; dirty.plan = true; }
    if (plan.pump && plan.pump.alarm) { plan.pump.alarm = false; dirty.plan = true; }
    cfgPatch.plan = true; dirty.cfg = true; ch.push('Chave geral dos lembretes do tratamento (desligada) trocada por alertas desligados um a um.');
  }
  if (ir.on === false) {
    for (const r of ir.items || []) if (r.on) { r.on = false; }
    ir.on = true; dirty.ir = true; ch.push('Chave geral dos lembretes de insulina (desligada) trocada por lembretes desligados um a um.');
  }
  /* 1) formato novo: o interruptor de cada lembrete diário fica em ics-pref (antes, o que tocava era o rem-active; o do formulário podia divergir) */
  if (pref._v !== AR_VERSION) {
    const rem = inp.rem && Array.isArray(inp.rem.items) ? inp.rem : null;
    if (inp.native) for (const k of AR_DAILY) {
      const it = rem && rem.items.find(x => x && x.k === k), p = pref[k] || {};
      if (it || pref[k]) { const on = !!it; if (p.on !== on || (it && arTime(it.t) && p.t !== it.t)) { ch.push('Lembrete diário “' + AR_DAILY_T[k] + '”: ' + (on ? 'ligado' : 'desligado') + ' conforme o que realmente tocava.'); } pref[k] = { ...p, on, t: it && arTime(it.t) ? it.t : p.t }; if (pref[k].t === undefined) delete pref[k].t; }
    }
    pref.adv = rem && [0, 5, 10, 15].includes(+rem.adv) ? +rem.adv : ([0, 5, 10, 15].includes(+pref.adv) ? +pref.adv : 0);
    pref._v = AR_VERSION; dirty.pref = true;
  }
  /* 2) horário ou origem mudou: as preferências acompanham o alerta */
  const slots = arSlots(plan, ir), prev = inp.cfg && inp.cfg.slots;
  moves.push(...arRekey(chan, prev, slots));
  /* 3) mesmo acontecimento: o alerta do tratamento é o dono; vínculos antigos entre horários diferentes são desfeitos */
  for (const k of AR_DAILY) {
    const p = pref[k]; if (!p) continue;
    /* sem basal ativa: o vínculo com uma insulina que continua cadastrada (suspensa/encerrada) fica como está, para a reativação
       voltar igual; nada é religado. Se ela foi removida, segue a regra normal abaixo (o diário volta a ser independente, e oculto). */
    const onPlan = id => (plan.insulin || []).some(x => x.id === id);
    if (p.into && !arDailyAllowed(k, plan) && onPlan(p.item)) continue;
    const t = arDailyTime(pref, k, inp.dflt), own = arDailyOwner(k, t, plan, ir, p), rk = 'rem:' + k;
    let pref0irDays = null; const oldRef = p.ref || (p.into ? p.into.replace(/^pl:/, 'plan:') : '');
    if (own) {
      const ref = arRefOf(own);
      if (p.into === own.id && p.x && p.at === own.time) {            /* já vinculado: só poda dias herdados que o dono passou a cobrir */
        const d = (chan[ref] || {}).d;
        if (d && d.length) { const keep = d.filter(x => arGapDays(arOwnerDays(own, plan, ir, inp.cfg)).includes(x)); if (keep.length !== d.length) { chan[ref] = { ...chan[ref], d: keep }; if (!keep.length) { delete chan[ref].d; delete chan[ref].x; } } }
        continue;
      }
      const fresh = !p.into, was = fresh ? !!p.on : !!p.was;
      /* troca de dono: devolve os dias do lembrete anterior; se a insulina anterior só está suspensa, as preferências dela ficam com ela */
      const p0 = { ...p }; delete p0.irDays;
      if (!fresh && p.irDays && oldRef.startsWith('ir:')) { const row = ir.items.find(x => 'ir:' + x.id === oldRef); if (row && !(row.days || []).length) { row.days = p.irDays; dirty.ir = true; } }
      const keepOld = !fresh && p.item !== own.itemId && onPlan(p.item);
      if (fresh && was) {
        const before = JSON.stringify([plan.insulin, plan.checks, ir.items]);
        lcSetRow(plan, ir, own.itemId, own.src === 'ir' ? 'ir' : 'pl', own.ref, true);
        if (before !== JSON.stringify([plan.insulin, plan.checks, ir.items])) { if (own.src === 'ir') dirty.ir = true; dirty.plan = true; }
      }
      const from = fresh ? rk : oldRef; if (!keepOld && (!fresh || was) && arChMove(chan, from, ref)) moves.push({ from, to: ref });
      const gap = was ? arGapDays(arOwnerDays(own, plan, ir, inp.cfg)) : [];
      if (own.src === 'pl') { const c = { ...(chan[ref] || {}) }; delete c.x; if (gap.length) c.d = gap; else delete c.d; if (Object.keys(c).length) chan[ref] = c; }
      if (gap.length && own.src === 'ir') { const row = ir.items.find(x => x.id === own.ref); if (row) { pref0irDays = row.days || []; row.days = []; dirty.ir = true; } }
      pref[k] = { ...p0, on: false, into: own.id, was, x: 1, at: own.time, item: own.itemId, ref }; if (pref0irDays) pref[k].irDays = pref0irDays; dirty.pref = true;
      if (fresh) ch.push('Lembrete diário “' + AR_DAILY_T[k] + '” juntado ao alerta das ' + own.time + ' (um só cadastro).');
    } else if (p.into) {
      const [oid, ot] = oldRef.replace(/^plan:/, '').split('@');
      const alive = oldRef.startsWith('ir:') ? !!slots['i:' + oldRef.slice(3)] : (slots['p:' + oid] || []).includes(ot);
      if (!alive && arChMove(chan, oldRef, rk)) { moves.push({ from: oldRef, to: rk }); delete chan[rk].d; delete chan[rk].x; }
      if (p.irDays && oldRef.startsWith('ir:')) { const row = ir.items.find(x => 'ir:' + x.id === oldRef); if (row && !(row.days || []).length) { row.days = p.irDays; dirty.ir = true; } }
      pref[k] = { ...p, on: !!p.was }; for (const x of ['into', 'was', 'x', 'at', 'item', 'ref', 'irDays']) delete pref[k][x]; dirty.pref = true;
      ch.push('Lembrete diário “' + AR_DAILY_T[k] + '”: voltou a ser independente.');
    }
  }
  if (JSON.stringify(chan) !== JSON.stringify((inp.cfg && inp.cfg.ch) || {})) { cfgPatch.ch = chan; dirty.cfg = true; }
  if (JSON.stringify(slots) !== JSON.stringify(prev || {})) { cfgPatch.slots = slots; dirty.cfg = true; }
  return { plan, ir, pref, cfgPatch, changes: ch, moves, dirty };
}

/* Lembretes diários que de fato devem tocar (alimenta o rem-active): ligados e não absorvidos. */
function arDailyActive(pref, dflt, plan, ir) {
  const out = [];
  for (const k of AR_DAILY) { const p = pref && pref[k]; if (!p || !p.on || p.into || !arDailyAllowed(k, plan)) continue; const t = arDailyTime(pref, k, dflt); if (!arTime(t) || arDailyOwner(k, t, plan, ir, p)) continue; out.push({ k, t, title: AR_DAILY_T[k] }); }
  return out;
}

/* ---------- modelo da tela: a lista única, por categoria ----------
   inp: { plan, ir, cfg (alCfg), pref, ca ({rules}), now, dflt, persist ({ref:min}), caNext (fn regra → texto) }
   Cada alerta: { id, group, src, title, time, days, daysTxt, on, ring, locked, why, ref, itemId, persistRef, next, quiet, orphan, state } */
function arModel(inp) {
  const plan = inp.plan || {}, ir = inp.ir || { items: [] }, cfg = inp.cfg || {}, pref = inp.pref || {}, now = inp.now || Date.now(), per = inp.persist || {};
  const lc = lcModel(plan, ir, cfg, now), G = {}; for (const g of AR_GROUPS) G[g[0]] = { id: g[0], t: g[1], items: [] };
  const push = a => { a.chRef = a.persistRef || a.id; const c = arChGet(cfg, a.chRef); a.bubble = c.b; a.phone = c.p; a.persistMin = a.persistRef ? (c.r || +per[a.persistRef] || 0) : 0; G[a.group].items.push(a); return a; };
  let basalRows = 0;
  for (const g of lc.groups) for (const it of g.items) for (const r of it.rows) {
    const grp = g.k === 'medicao' ? 'med' : 'ins', orphan = it.state === 'removed', ri = r.src === 'ir' ? (ir.items || []).find(x => x.id === r.ref) : null;
    if (g.k === 'basal') basalRows++;
    push({ id: r.id, group: grp, src: r.src, title: orphan ? ((ri && ri.name) || 'Lembrete de insulina') : it.name, time: r.time, days: r.days, daysTxt: r.daysTxt, on: r.switchOn, ring: r.ring, locked: r.locked, why: r.why, ref: r.ref, itemId: r.itemId, next: r.next, quiet: r.quiet, orphan, state: it.state, persistRef: r.src === 'ir' ? 'ir:' + r.ref : r.src === 'pump' ? 'pump' : 'plan:' + lcKey(r.itemId, r.ref), overdue: !!r.overdue, due: r.due });
  }
  for (const k of AR_DAILY) {
    const p = pref[k] || {}, t = arDailyTime(pref, k, inp.dflt); if (!arDailyAllowed(k, plan) || p.into || arDailyOwner(k, t, plan, ir, p)) continue;      /* sem basal ativa, ou já é um alerta do tratamento (não aparece duas vezes) */
    push({ id: 'rem:' + k, group: k === 'basal' ? 'ins' : 'med', src: 'rem', title: AR_DAILY_T[k], time: t, days: [], daysTxt: 'todos os dias', on: !!p.on, ring: !!p.on, ref: k, persistRef: 'rem:' + k });
  }
  for (const k of ['fast', 'lunch', 'dinner']) push({ id: 'post:' + k, group: 'pos', src: 'post', title: AR_POST[k][1], time: '', days: [], daysTxt: '', on: !!cfg[AR_POST[k][0]], ring: !!cfg[AR_POST[k][0]], ref: AR_POST[k][0], persistRef: 'post:' + k });
  for (const [key, t, grp] of [['bMiss', 'Medição esquecida', 'med'], ['bLabel', 'Medição sem classificação', 'med'], ['bBasal', 'Basal: 24 horas desde a última dose', 'ins'], ['backup', 'Cópia de segurança', 'out'], ['rewards', 'Conquistas', 'out']]) {
    if (key === 'bBasal' && (basalRows || !arBasalActive(plan))) continue;            /* só com basal ativa e sem alerta próprio (ex.: sem horário fixo) */
    push({ id: 'cfg:' + key, group: grp, src: 'cfg', title: t, time: '', days: [], daysTxt: '', on: !!cfg[key], ring: !!cfg[key], ref: key, persistRef: '' });
  }
  for (const r of (inp.ca && inp.ca.rules) || []) push({ id: 'ca:' + r.id, group: 'pers', src: 'ca', title: r.name, time: '', days: [], daysTxt: '', on: !!r.on, ring: !!r.on, ref: r.id, persistRef: 'ca:' + r.id, sub: typeof inp.caNext === 'function' ? inp.caNext(r) : '' });
  const groups = AR_GROUPS.map(g => { const x = G[g[0]]; x.items.sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99') || a.title.localeCompare(b.title)); x.on = x.items.filter(i => i.on).length; return x; }).filter(g => g.items.length || g.id === 'pers');   /* “Alertas personalizados” sempre aparece: é onde se cria um novo */
  const all = groups.reduce((a, g) => a.concat(g.items), []), byId = {}; for (const a of all) byId[a.id] = a;
  return { groups, all, byId, total: all.length, on: all.filter(a => a.on).length };
}
/* Identificações duplicadas na lista (nunca devem existir) */
const arDupIds = model => { const seen = new Set(), dup = []; for (const a of model.all) { if (seen.has(a.id)) dup.push(a.id); seen.add(a.id); } return dup; };
if (typeof module !== 'undefined' && module.exports) module.exports = { arInsActive, arBasalActive, arDailyAllowed, arDayMask, arGapDays, AR_VERSION, arRefOf, arChGet, arChSet, arChMove, arBubbleRef, arSlots, arRekey, AR_DAILY, AR_DAILY_T, AR_GROUPS, arCheckPurpose, arDailyTime, arDailyOwner, arPlanYields, arPostCovered, arReconcile, arDailyActive, arModel, arDupIds };
