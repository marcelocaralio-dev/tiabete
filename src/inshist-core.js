/* ================= Histórico por insulina · núcleo (sem DOM, testável em Node) =================
   Nenhum dado próprio: é uma LEITURA do cadastro (S.plan.insulin e S.plan.archive), da linha do tempo terapêutica (mesmos eventos),
   das aplicações registradas (S.inslog) e das medições. Nada é copiado.
   Regras para não misturar nem inventar:
   · cada cadastro é uma insulina; se o NOME do cadastro mudou, cada nome vira um histórico próprio, até a pessoa dizer que foi só correção (flag 'mesma');
   · registro sem vínculo só entra numa insulina quando o nome é idêntico ao de UMA única; sem nome, fica em "sem identificação";
   · período sempre com a origem da data; dia de suspensão, troca ou retomada sem horário fica fora dos indicadores;
   · glicemia: só medições registradas (nada é estimado entre elas; não é tempo em faixa). */
const hxNorm = s => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
const hxSod = ms => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
const hxNext = ms => { const d = new Date(hxSod(ms)); d.setDate(d.getDate() + 1); return d.getTime(); };
const hxIso = ms => { const d = new Date(ms), p = n => (n < 10 ? '0' : '') + n; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
const hxDay = s => /^\d{4}-\d\d-\d\d$/.test(s || '') ? new Date(s + 'T00:00:00').getTime() : null;
const hxHas = (e, f) => (e.flags || []).includes(f);
const hxIsRename = e => e.cat === 'swap' && e.field === 'name' && e.itemId && e.from && e.to && e.ts != null;

/* ---------- uma entrada por insulina ---------- */
function hxModel(o) {
  const plan = o.plan || {}, now = o.now || Date.now(), isEx = o.isEx || (() => false);
  const events = (o.events || []).filter(e => e && e.cat !== 'scheme' && (e.sec === 'insulin' || (e.groups || []).includes('insulin')) && e.field !== 'pump' && e.field !== 'pumpchange').slice().sort((a, b) => (a.ts || 0) - (b.ts || 0));
  const logs = (o.inslog || []).filter(r => r && !isEx(r) && Number.isFinite(r.ts)).slice().sort((a, b) => a.ts - b.ts);
  const items = new Map();
  (plan.insulin || []).forEach(it => items.set(it.id, { it, archived: false }));
  (plan.archive || []).forEach(it => { if (!items.has(it.id)) items.set(it.id, { it, archived: true }); });
  const medIds = new Set([...(plan.meds || []), ...(plan.others || [])].map(x => x.id));
  const ghost = (id, name) => { if (id && !items.has(id) && !medIds.has(id)) items.set(id, { it: { id, name: name || '' }, archived: true, ghost: true }); else if (id && items.has(id) && items.get(id).ghost && name) items.get(id).it.name = name; };
  events.forEach(e => { if (e.itemId && e.sec === 'insulin') ghost(e.itemId, e.name); });
  logs.forEach(r => { if (r.insId) ghost(r.insId, r.name || r.insulin); });

  const entries = [], byId = new Map();
  for (const [id, x] of items) {
    const renames = events.filter(e => e.itemId === id && hxIsRename(e) && !hxHas(e, 'mesma'));
    const names = renames.length ? [renames[0].from].concat(renames.map(e => e.to)) : [x.it.name || ''];
    const list = names.map((name, i) => {
      const last = i === names.length - 1;
      return { key: 'i:' + id + (last ? '' : '~' + i), itemId: id, name: last ? (x.it.name || name) : name, item: last ? x.it : null, base: x.it, archived: x.archived, ghost: !!x.ghost, k: i, n: names.length, last,
        from: i ? renames[i - 1].ts : -Infinity, to: last ? Infinity : renames[i].ts, events: [], logs: [] };
    });
    byId.set(id, list); entries.push(...list);
  }
  const phaseAt = (list, ts) => list.find(p => ts >= p.from && ts < p.to) || list[list.length - 1];
  events.forEach(e => {
    const list = e.itemId && byId.get(e.itemId);
    if (list) {
      if (hxIsRename(e) && !hxHas(e, 'mesma')) { list.filter(p => p.from === e.ts || p.to === e.ts).forEach(p => p.events.push(e)); }
      else if (e.field === 'ini') list[0].events.push(e);
      else if (e.field === 'fim') list[list.length - 1].events.push(e);
      else if (e.cat === 'start' || hxHas(e, 'cadastro')) list[0].events.push(e);
      else phaseAt(list, e.ts == null ? Infinity : e.ts).events.push(e);
    }
    if (e.ref && byId.get(e.ref) && e.ref !== e.itemId) phaseAt(byId.get(e.ref), e.ts || Infinity).events.push(e);
  });
  /* sem vínculo: só pelo nome idêntico a uma única insulina */
  const nameMap = new Map();
  entries.forEach(p => { const k = hxNorm(p.name); if (k) nameMap.set(k, (nameMap.get(k) || []).concat([p])); });
  const named = new Map();
  const byName = (name, create) => {
    const k = hxNorm(name); if (!k) return null; const m = nameMap.get(k);
    if (m && m.length === 1) return m[0];
    if (!create) return null;
    if (!named.has(k)) { const p = { key: 'n:' + k, itemId: '', name: String(name).trim(), item: null, base: null, onlyName: true, ambiguous: !!m, k: 0, n: 1, last: true, from: -Infinity, to: Infinity, events: [], logs: [] }; named.set(k, p); entries.push(p); }
    return named.get(k);
  };
  const unidentified = [];
  logs.forEach(r => {
    const list = r.insId && byId.get(r.insId);
    if (list) { const nm = hxNorm(r.name || r.insulin), m = list.filter(p => hxNorm(p.name) === nm); (m.length === 1 ? m[0] : phaseAt(list, r.ts)).logs.push(r); return; }
    const name = r.name || r.insulin, p = name ? byName(name, true) : null;
    if (p) p.logs.push(r); else unidentified.push(r);
  });
  events.forEach(e => { if (!e.itemId && e.name) { const p = byName(e.name, e.origin === 'manual'); if (p) p.events.push(e); } });
  entries.forEach(p => { p.events.sort((a, b) => (a.ts == null ? 1 : 0) - (b.ts == null ? 1 : 0) || (a.ts || 0) - (b.ts || 0)); hxPeriod(p, now); });
  const rank = { now: 0, paused: 1, past: 2, name: 3, tbd: 4 };
  entries.sort((a, b) => rank[a.status] - rank[b.status] || ((b.start ? b.start.ts : 0) - (a.start ? a.start.ts : 0)) || a.name.localeCompare(b.name));
  return { entries, unidentified };
}

/* ---------- situação, período (com a origem de cada data) e trechos de uso ---------- */
function hxPeriod(p, now) {
  const ev = p.events.filter(e => e.ts != null), it = p.base, cur = p.item && !p.archived;
  const incoming = e => e.cat === 'swap' && e.field === 'subst' && e.ref && e.ref === p.itemId;
  const outgoing = e => e.cat === 'swap' && !hxHas(e, 'mesma') && e.field === 'subst' && !incoming(e);
  const swapped = ev.filter(outgoing).slice(-1)[0];
  if (p.onlyName) { p.status = 'name'; p.statusTxt = 'Registrada só pelo nome'; }
  else if (!p.last) { p.status = 'past'; p.statusTxt = 'Anterior (nome alterado)'; }
  else if (p.archived) { p.status = 'past'; p.statusTxt = p.ghost ? 'Anterior' : 'Removida do tratamento'; }
  else if (it.sug) { p.status = 'tbd'; p.statusTxt = 'A confirmar'; }
  else if (it.end) { p.status = 'past'; p.statusTxt = swapped ? 'Substituída' : 'Encerrada'; }
  else if (it.paused) { p.status = 'paused'; p.statusTxt = 'Suspensa'; }
  else { p.status = 'now'; p.statusTxt = 'Em utilização'; }

  const rec1 = p.logs[0], recN = p.logs[p.logs.length - 1];
  const decl = p.k === 0 && it && !p.onlyName ? hxDay(it.start) : null;
  const st = ev.find(e => e.cat === 'start' || incoming(e) || (p.onlyName && e.cat === 'resume'));
  let start = null;
  if (decl != null) start = { ts: decl, src: 'informada' };
  else if (p.k > 0) start = { ts: p.from, src: 'nome alterado' };
  else if (st && hxHas(st, 'informado')) start = { ts: st.ts, src: 'informada' };
  else {
    const cad = st || ev.find(e => hxHas(e, 'cadastro'));
    if (cad && (!rec1 || cad.ts <= rec1.ts)) start = { ts: cad.ts, src: 'cadastro no app' };
    else if (rec1) start = { ts: rec1.ts, src: 'primeiro registro' };
    else if (ev.length && !['end', 'pause'].includes(ev[0].cat) && !outgoing(ev[0])) start = { ts: ev[0].ts, src: 'primeiro registro' };   /* só o encerramento não diz quando começou */
  }
  const lastData = Math.max(recN ? recN.ts : 0, ev.length ? ev[ev.length - 1].ts : 0) || null;
  const closer = ev.filter(e => e.cat === 'end' || e.cat === 'pause' || outgoing(e)).slice(-1)[0];
  let end = null, ongoing = false;
  if (!p.last) end = { ts: p.to, src: 'nome alterado' };
  else if (cur && it.end) end = { ts: hxDay(it.end), src: swapped ? 'troca registrada' : 'informada' };
  else if (cur && !it.paused && !it.sug) ongoing = true;
  else if (closer && !(cur && it.paused && closer.cat !== 'pause')) end = { ts: closer.ts, src: closer.cat === 'pause' ? 'suspensão registrada' : 'registrada' };
  else if (!(cur && it.sug) && lastData) end = { ts: lastData, src: cur ? 'último registro (data da suspensão não registrada)' : 'último registro' };
  p.start = start; p.end = end; p.ongoing = ongoing; p.segments = []; p.bounds = [];
  if (!start) return;

  const incSame = ev.find(e => incoming(e) && hxIso(e.ts) === hxIso(start.ts));
  let open = incSame ? (incSame.dateOnly ? hxNext(incSame.ts) : incSame.ts) : start.ts, closed = false;
  if (incSame) p.bounds.push(hxIso(incSame.ts));
  const lo = hxSod(start.ts);
  for (const e of ev) {
    if (e.ts < lo || hxIsRename(e)) continue;
    const inc = incoming(e), close = !inc && (e.cat === 'end' || e.cat === 'pause' || outgoing(e)), reopen = e.cat === 'resume' || (inc && e !== incSame);
    if (close && open != null) { const to = e.dateOnly ? hxSod(e.ts) : e.ts; if (to > open) p.segments.push({ from: open, to }); open = null; closed = true; p.bounds.push(hxIso(e.ts)); }
    else if (reopen && open == null && closed) { open = e.dateOnly ? hxNext(e.ts) : e.ts; p.bounds.push(hxIso(e.ts)); }
  }
  if (open != null) {
    const to = !p.last ? p.to : ongoing ? now : cur && it.end ? hxDay(it.end) : end ? end.ts + 1 : now;
    if (to > open) p.segments.push({ from: open, to });
  }
  p.segments = p.segments.map(s => ({ from: s.from, to: Math.min(s.to, now) })).filter(s => s.to > s.from);
}

/* ---------- recortes e indicadores ---------- */
const hxClip = (segs, from, to) => segs.map(s => ({ from: Math.max(s.from, from == null ? -Infinity : from), to: Math.min(s.to, to == null ? Infinity : to) })).filter(s => s.to > s.from);
function hxDaySet(segs) {
  const out = new Set();
  for (const s of segs) for (let d = hxSod(s.from), n = 0; d < s.to && n < 8000; d = hxNext(d), n++) out.add(hxIso(d));
  return out;
}
const hxOverlap = (a, b) => { const x = hxDaySet(a); let n = 0; hxDaySet(b).forEach(d => { if (x.has(d)) n++; }); return n; };
const hxIn = (segs, ts) => segs.some(s => ts >= s.from && ts < s.to);
const hxMedian = v => { if (!v.length) return null; const a = v.slice().sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
/* o = { vlow, low, vhigh, high: r => limite, bounds: [dias de transição] } */
function hxGlyc(segs, recs, o) {
  const bounds = new Set(o.bounds || []), list = recs.filter(r => hxIn(segs, r.ts) && !(r.noTime && bounds.has(r.date))), v = list.map(r => r.glucose), n = list.length, days = hxDaySet(segs).size;
  const dist = { vlow: 0, low: 0, ok: 0, high: 0, vhigh: 0 };
  list.forEach(r => { const g = r.glucose; dist[g < o.vlow ? 'vlow' : g < o.low ? 'low' : g > o.vhigh ? 'vhigh' : g > o.high(r) ? 'high' : 'ok']++; });
  const measured = new Set(list.map(r => r.date)).size;
  return { n, days, measured, perDay: days ? n / days : null, mean: n ? v.reduce((a, b) => a + b, 0) / n : null, median: hxMedian(v), min: n ? Math.min(...v) : null, max: n ? Math.max(...v) : null,
    dist, hypo: dist.vlow + dist.low, hyper: dist.high + dist.vhigh, few: n < 20, short: days < 14, list };
}
const HX_UI = /^\s*(\d+(?:[.,]\d+)?)\s*(?:ui|u)?(?![\w.,])/i;
const hxUi = s => { const m = HX_UI.exec(String(s || '')); return m ? parseFloat(m[1].replace(',', '.')) : null; };
function hxDoses(logs) {
  const l = logs.filter(r => typeof r.units === 'number'), u = l.map(r => r.units);
  return { n: logs.length, withUnits: u.length, mean: u.length ? u.reduce((a, b) => a + b, 0) / u.length : null, min: u.length ? Math.min(...u) : null, max: u.length ? Math.max(...u) : null, points: l.map(r => [r.ts, r.units]) };
}
/* dose CADASTRADA ao longo do tempo: só as alterações registradas cujo texto começa por um número de unidades */
function hxSteps(events) { return events.filter(e => e.cat === 'dose' && e.ts != null).map(e => ({ ts: e.ts, from: hxUi(e.from), to: hxUi(e.to) })); }
const HX_TOD = [['Madrugada (0–5 h)', 0, 5], ['Manhã (5–11 h)', 5, 11], ['Tarde (11–17 h)', 11, 17], ['Noite (17–24 h)', 17, 24]];
function hxTimes(logs) {
  return HX_TOD.map(([label, a, b]) => { const m = logs.map(r => { const d = new Date(r.ts); return d.getHours() * 60 + d.getMinutes(); }).filter(x => x >= a * 60 && x < b * 60); return { label, n: m.length, min: m.length ? Math.min(...m) : null, max: m.length ? Math.max(...m) : null }; }).filter(x => x.n);
}
const HX_CHANGES = ['dose', 'schedule', 'freq', 'type', 'swap', 'pause', 'resume', 'end'];
const hxChanges = events => events.filter(e => HX_CHANGES.includes(e.cat) && !hxHas(e, 'mesma'));
if (typeof module !== 'undefined' && module.exports) module.exports = { hxNorm, hxModel, hxClip, hxDaySet, hxOverlap, hxIn, hxGlyc, hxDoses, hxSteps, hxUi, hxTimes, hxChanges, hxMedian, hxIso };
