/* ================= Registro central de alertas · núcleo puro (sem DOM, testável em Node) =================
   Fonte única da Central de Alertas (0.50.0). Responde, num só lugar, a três perguntas:
   1) QUAIS alertas existem e sob qual identificação única (ids: pl:item@HH:MM, ir:id, pump, rem:k, post:k, ca:id, cfg:chave);
   2) quando DOIS cadastros representam o mesmo acontecimento (ex.: "Glicemia em jejum · 06:55" do tratamento e o lembrete diário
      "Medir glicemia em jejum"): o do tratamento é o dono, o outro é absorvido (some da lista, deixa de agendar, e o "ligado" passa ao dono);
   3) a regra de cobertura usada pelos agendadores do Android (native.js), para nenhum deles ter regra própria de duplicidade.
   Não existe motor novo: plan.js, insrem*.js, alertas.js e native/*.js continuam executando. Este arquivo só lê o estado e devolve a lista/decisões.
   Depende de lembretes-core.js e insrem-core.js (lcModel, lcSetRow, lcRealTimes, lcEffDays, lcNorm, lcKey, irRoleType). Idempotente: aplicar o resultado de novo não muda nada. */
const AR_VERSION = 2;
const AR_WIN = 90;                                       /* minutos: dois horários do mesmo propósito até aqui contam como o mesmo acontecimento */
const AR_DAILY = ['jejum', 'almoco', 'jantar', 'deitar', 'basal'];
const AR_DAILY_T = { jejum: 'Medir glicemia em jejum', almoco: 'Medir glicemia antes do almoço', jantar: 'Medir glicemia antes do jantar', deitar: 'Medir glicemia ao deitar', basal: 'Hora da insulina basal' };
const AR_POST = { fast: ['postFast', 'Medir 2 h depois · jejum'], lunch: ['postLunch', 'Medir 2 h depois · almoço'], dinner: ['postDinner', 'Medir 2 h depois · jantar'] };
const AR_GROUPS = [['med', 'Glicemia e medições'], ['ins', 'Insulina e medicamentos'], ['dia', 'Lembretes diários'], ['pos', 'Medições depois da insulina'], ['pers', 'Alertas personalizados'], ['out', 'Outros avisos']];
const AR_RE = { jejum: /jejum/i, almoco: /almo[cç]o/i, jantar: /jantar|janta\b/i, deitar: /deitar|dormir/i };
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

/* Dono de um lembrete diário: alerta do tratamento (ou lembrete de insulina, na basal) que já cobre o MESMO acontecimento: mesmo propósito,
   horário até AR_WIN min de diferença e todos os dias. Só o que está cadastrado e confirmado conta; horários "a confirmar" não contam. */
function arDailyOwner(k, time, plan, ir) {
  if (!AR_DAILY.includes(k) || !arTime(time)) return null;
  plan = plan || {}; const types = plan.types || [], cands = [];
  if (k === 'basal') {
    for (const r of (ir && ir.items) || []) if (r.type === 'basal' && arTime(r.time) && arEvery(r.days) && !r.flag && arDiff(r.time, time) <= AR_WIN) cands.push({ src: 'ir', id: 'ir:' + r.id, itemId: r.itemId, ref: r.id, time: r.time, d: arDiff(r.time, time) - 10000 });
    if (types.includes('insulina')) for (const it of plan.insulin || []) {
      if (!lcActive(it) || irRoleType(it.role) !== 'basal' || !arEvery(it.days)) continue;
      for (const t of lcRealTimes(it)) if (arDiff(t, time) <= AR_WIN && !((ir && ir.items) || []).some(r => r.itemId === it.id && (r.src || r.time) === t)) cands.push({ src: 'pl', id: 'pl:' + lcKey(it.id, t), itemId: it.id, ref: t, time: t, d: arDiff(t, time) });
    }
  } else for (const it of plan.checks || []) {
    if (!lcActive(it) || arCheckPurpose(it.name) !== k || !arEvery(it.days)) continue;
    for (const t of lcRealTimes(it)) if (arDiff(t, time) <= AR_WIN) cands.push({ src: 'pl', id: 'pl:' + lcKey(it.id, t), itemId: it.id, ref: t, time: t, d: arDiff(t, time) });
  }
  cands.sort((a, b) => a.d - b.d || a.id.localeCompare(b.id));
  return cands[0] || null;
}
/* O alarme do tratamento só em ALGUNS dias, no mesmo propósito/horário de um lembrete diário ativo, cede a vez a ele (o diário já toca todos os dias).
   a: { sec, label, time, days }; daily: [{ k, t }] só os lembretes diários que realmente tocam. */
function arPlanYields(a, daily) {
  if (!a || !a.days || !a.days.length || a.days.length >= 7) return false;
  for (const d of daily || []) {
    if (!arTime(d.t) || !arTime(a.time)) continue;
    if (a.sec === 'Insulina') { if (d.k === 'basal' && arDiff(a.time, d.t) <= AR_WIN && a.basal) return true; continue; }
    if (a.sec !== 'Medição' || d.k === 'basal') continue;
    if (a.time === d.t || (arCheckPurpose(a.label) === d.k && arDiff(a.time, d.t) <= AR_WIN)) return true;
  }
  return false;
}
/* "Medir 2 h depois da insulina" que cai a até 45 min de um alarme de medição "depois/após" do tratamento: um aviso só. alarms: planAlarms(dia). */
function arPostCovered(at, day, alarms, mkTs) {
  return (alarms || []).some(a => a.sec === 'Medição' && !a.pump && AR_POSTRE.test(a.label || '') && Math.abs(mkTs(day, a.time) - at) <= 45 * 60000);
}

/* ---------- reconciliação (migração e uso contínuo) ----------
   inp: { plan, ir, pref (meta ics-pref), rem (meta rem-active), cfg (alCfg), native, dflt(k) }
   Devolve { plan, ir, pref, cfgPatch, changes[], moves[{from,to}], dirty:{plan,ir,pref,cfg} }. Não altera inp. */
function arReconcile(inp) {
  const plan = arClone(inp.plan) || {}, ir = arClone(inp.ir) || { items: [], adopted: [], state: {}, on: true }, pref0 = inp.pref && typeof inp.pref === 'object' && !Array.isArray(inp.pref) ? inp.pref : {};
  const pref = arClone(pref0), ch = [], moves = [], dirty = { plan: false, ir: false, pref: false, cfg: false }, cfgPatch = {};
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
  /* 2) acontecimentos repetidos: o alerta do tratamento é o dono, o lembrete diário é absorvido */
  for (const k of AR_DAILY) {
    const p = pref[k]; if (!p) continue;
    const t = arDailyTime(pref, k, inp.dflt), own = arDailyOwner(k, t, plan, ir);
    if (own && p.into !== own.id) {
      const was = p.into ? !!p.was : !!p.on;
      if (was) {
        const before = JSON.stringify([plan.insulin, plan.checks, ir.items]);
        lcSetRow(plan, ir, own.itemId, own.src === 'ir' ? 'ir' : 'pl', own.ref, true);
        if (before !== JSON.stringify([plan.insulin, plan.checks, ir.items])) { if (own.src === 'ir') dirty.ir = true; dirty.plan = true; }
      }
      pref[k] = { ...p, on: false, into: own.id, was }; dirty.pref = true;
      const from = 'rem:' + k, to = own.src === 'ir' ? 'ir:' + own.ref : 'plan:' + own.itemId + '@' + own.ref; moves.push({ from, to });
      ch.push('Lembrete diário “' + AR_DAILY_T[k] + '” juntado ao alerta das ' + own.time + ' (um só cadastro).');
    } else if (!own && p.into) {
      pref[k] = { ...p, on: !!p.was }; delete pref[k].into; delete pref[k].was; dirty.pref = true;
      ch.push('Lembrete diário “' + AR_DAILY_T[k] + '”: o alerta que o cobria saiu do tratamento; voltou a ser independente.');
    }
  }
  return { plan, ir, pref, cfgPatch, changes: ch, moves, dirty };
}

/* Lembretes diários que de fato devem tocar (alimenta o rem-active): ligados e não absorvidos. */
function arDailyActive(pref, dflt, plan, ir) {
  const out = [];
  for (const k of AR_DAILY) { const p = pref && pref[k]; if (!p || !p.on || p.into) continue; const t = arDailyTime(pref, k, dflt); if (!arTime(t) || arDailyOwner(k, t, plan, ir)) continue; out.push({ k, t, title: AR_DAILY_T[k] }); }
  return out;
}

/* ---------- modelo da tela: a lista única, por categoria ----------
   inp: { plan, ir, cfg (alCfg), pref, ca ({rules}), now, dflt, persist ({ref:min}), caNext (fn regra → texto) }
   Cada alerta: { id, group, src, title, time, days, daysTxt, on, ring, locked, why, ref, itemId, persistRef, next, quiet, orphan, state } */
function arModel(inp) {
  const plan = inp.plan || {}, ir = inp.ir || { items: [] }, cfg = inp.cfg || {}, pref = inp.pref || {}, now = inp.now || Date.now(), per = inp.persist || {};
  const lc = lcModel(plan, ir, cfg, now), G = {}; for (const g of AR_GROUPS) G[g[0]] = { id: g[0], t: g[1], items: [] };
  const push = a => { a.persistMin = a.persistRef ? (+per[a.persistRef] || 0) : 0; G[a.group].items.push(a); return a; };
  let basalRows = 0;
  for (const g of lc.groups) for (const it of g.items) for (const r of it.rows) {
    const grp = g.k === 'medicao' ? 'med' : 'ins', orphan = it.state === 'removed', ri = r.src === 'ir' ? (ir.items || []).find(x => x.id === r.ref) : null;
    if (g.k === 'basal') basalRows++;
    push({ id: r.id, group: grp, src: r.src, title: orphan ? ((ri && ri.name) || 'Lembrete de insulina') : it.name, time: r.time, days: r.days, daysTxt: r.daysTxt, on: r.switchOn, ring: r.ring, locked: r.locked, why: r.why, ref: r.ref, itemId: r.itemId, next: r.next, quiet: r.quiet, orphan, state: it.state, persistRef: r.src === 'ir' ? 'ir:' + r.ref : r.src === 'pump' ? 'pump' : 'plan:' + lcKey(r.itemId, r.ref), overdue: !!r.overdue, due: r.due });
  }
  for (const k of AR_DAILY) {
    const p = pref[k] || {}, t = arDailyTime(pref, k, inp.dflt); if (p.into || arDailyOwner(k, t, plan, ir)) continue;      /* já é um alerta do tratamento: não aparece duas vezes */
    push({ id: 'rem:' + k, group: 'dia', src: 'rem', title: AR_DAILY_T[k], time: t, days: [], daysTxt: 'todos os dias', on: !!p.on, ring: !!p.on, ref: k, persistRef: 'rem:' + k });
  }
  for (const k of ['fast', 'lunch', 'dinner']) push({ id: 'post:' + k, group: 'pos', src: 'post', title: AR_POST[k][1], time: '', days: [], daysTxt: '', on: !!cfg[AR_POST[k][0]], ring: !!cfg[AR_POST[k][0]], ref: AR_POST[k][0], persistRef: 'post:' + k });
  for (const [key, t, grp] of [['bMiss', 'Medição esquecida', 'med'], ['bLabel', 'Medição sem classificação', 'med'], ['bBasal', 'Basal: 24 horas desde a última dose', 'ins'], ['backup', 'Cópia de segurança', 'out'], ['rewards', 'Conquistas', 'out']]) {
    if (key === 'bBasal' && basalRows) continue;                                     /* a basal já tem alerta próprio: o genérico de 24 h seria o mesmo acontecimento */
    push({ id: 'cfg:' + key, group: grp, src: 'cfg', title: t, time: '', days: [], daysTxt: '', on: !!cfg[key], ring: !!cfg[key], ref: key, persistRef: '' });
  }
  for (const r of (inp.ca && inp.ca.rules) || []) push({ id: 'ca:' + r.id, group: 'pers', src: 'ca', title: r.name, time: '', days: [], daysTxt: '', on: !!r.on, ring: !!r.on, ref: r.id, persistRef: 'ca:' + r.id, sub: typeof inp.caNext === 'function' ? inp.caNext(r) : '' });
  const groups = AR_GROUPS.map(g => { const x = G[g[0]]; x.items.sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99') || a.title.localeCompare(b.title)); x.on = x.items.filter(i => i.on).length; return x; }).filter(g => g.items.length || g.id === 'pers');   /* “Alertas personalizados” sempre aparece: é onde se cria um novo */
  const all = groups.reduce((a, g) => a.concat(g.items), []), byId = {}; for (const a of all) byId[a.id] = a;
  return { groups, all, byId, total: all.length, on: all.filter(a => a.on).length };
}
/* Identificações duplicadas na lista (nunca devem existir) */
const arDupIds = model => { const seen = new Set(), dup = []; for (const a of model.all) { if (seen.has(a.id)) dup.push(a.id); seen.add(a.id); } return dup; };
if (typeof module !== 'undefined' && module.exports) module.exports = { AR_VERSION, AR_WIN, AR_DAILY, AR_DAILY_T, AR_GROUPS, arCheckPurpose, arDailyTime, arDailyOwner, arPlanYields, arPostCovered, arReconcile, arDailyActive, arModel, arDupIds };
