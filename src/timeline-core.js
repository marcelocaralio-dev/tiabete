/* ================= Linha do tempo terapêutica · núcleo (sem DOM, testável em Node) =================
   Fonte única de verdade, sem digitação dupla:
   · O tratamento cadastrado (S.plan, em "Meu tratamento", que também alimenta o histórico de insulinas) continua sendo o único lugar onde a
     pessoa edita doses, horários e itens. A cada gravação do tratamento (plSave), este módulo compara o ANTES com o DEPOIS e acrescenta
     eventos ao registro "ther-hist" (nome, campo, valor anterior e novo, data/hora real da alteração). Nada é pedido duas vezes.
   · Os esquemas cadastrados (S.schemes) entram como eventos de início/encerramento, calculados na hora (não são copiados).
   · O log de texto antigo do tratamento (S.plan.log) é aproveitado UMA vez (na criação do registro) como eventos "parciais".
   Regras de segurança:
   · NUNCA se inventa histórico retroativo: o que já existia quando o registro nasceu é só a base (sem evento). A linha do tempo começa
     na primeira alteração observada, no log antigo ou nos esquemas com data.
   · Modificar ou remover o tratamento atual não apaga eventos passados.
   · A relação com a glicemia é descritiva: proximidade no tempo não comprova causa. Sem recomendação clínica. */
const TH_CATS = { start: 'Início de tratamento', dose: 'Alteração de dose', schedule: 'Alteração de horário', freq: 'Mudança de frequência', type: 'Mudança de tipo de insulina', swap: 'Substituição', pause: 'Suspensão', resume: 'Retomada', end: 'Encerramento', scheme: 'Esquema terapêutico', other: 'Outro evento' };
const TH_ORIGINS = { auto: 'Registrado ao alterar Meu tratamento', scheme: 'Esquema cadastrado', log: 'Registro de texto anterior do tratamento', manual: 'Informado manualmente' };
const TH_ROLES = { basal: 'Basal', rapida: 'Rápida ou ultrarrápida', mista: 'Pré-misturada', outra: 'Outra' };
const TH_GROUPS = ['insulin', 'med', 'other'];
const TH_WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const TH_MERGE_MS = 10 * 60000;   /* correções seguidas do mesmo campo (digitou, errou, corrigiu) viram um só evento */
const TH_MAX = 600;
const thP2 = n => (n < 10 ? '0' : '') + n;
const thIso = ms => { const d = new Date(ms); return d.getFullYear() + '-' + thP2(d.getMonth() + 1) + '-' + thP2(d.getDate()); };
const thDateOk = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(new Date(s + 'T12:00:00').getTime());
const thMk = (date, time) => { const [y, m, d] = date.split('-').map(Number), [h, mi] = String(time || '00:00').split(':').map(Number); return new Date(y, m - 1, d, h || 0, mi || 0, 0, 0).getTime(); };
const thStartOfDay = ms => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
const thAddDays = (ms, n) => { const d = new Date(ms); d.setDate(d.getDate() + n); return d.getTime(); };
const thRoleTxt = r => TH_ROLES[r] || 'Outra';
const thId = () => 'th' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const thTimeOk = t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t || '');
const thGroupOf = sec => sec === 'insulin' ? ['insulin'] : sec === 'meds' ? ['med'] : ['other'];

/* ---------- retrato do tratamento (o que interessa para a história) ---------- */
function thSnap(plan) {
  plan = plan && typeof plan === 'object' ? plan : {}; const items = {};
  const add = (sec, list) => (Array.isArray(list) ? list : []).forEach(it => {
    if (!it || typeof it !== 'object' || !it.id) return;
    const guess = Array.isArray(it.guess) ? it.guess : [];
    items[it.id] = { sec, name: String(it.name || '').trim(), role: it.role || '', dose: String(it.dose || '').trim(), times: (Array.isArray(it.times) ? it.times : []).filter(t => thTimeOk(t) && !guess.includes(t)).sort(),
      days: (Array.isArray(it.days) ? it.days : []).map(Number).filter(d => d >= 0 && d <= 6).sort().join(','), paused: !!it.paused, sug: !!it.sug, gate: it.gate && it.gate.on && it.gate.min ? +it.gate.min : 0, start: thDateOk(it.start) ? it.start : '', end: thDateOk(it.end) ? it.end : '' };
  });
  add('insulin', plan.insulin); add('meds', plan.meds); add('others', plan.others);
  const p = plan.pump && typeof plan.pump === 'object' ? plan.pump : {};
  return { items, types: (Array.isArray(plan.types) ? plan.types : []).slice().sort(), pump: { model: String(p.model || '').trim(), last: thDateOk(p.lastChange) ? p.lastChange : '' } };
}
const thDaysTxt = d => { const a = String(d || '').split(',').filter(x => x !== '').map(Number); return !a.length || a.length === 7 ? '' : a.join() === '1,2,3,4,5' ? 'dias úteis' : a.join() === '0,6' ? 'fins de semana' : a.map(x => TH_WD[x]).join(', '); };
const thSchedTxt = it => { const t = it.times.length ? it.times.join(' · ') : 'sem horário fixo', d = thDaysTxt(it.days); return d ? t + ' · ' + d : t; };
const thDayCount = d => d ? String(d).split(',').length : 7;
const thTypesTxt = ty => ty.length ? ty.map(t => t === 'insulina' ? 'insulina' : t === 'remedios' ? 'medicamentos' : t === 'bomba' ? 'bomba de insulina' : t).join(', ') : 'nenhum';

/* data informada (AAAA-MM-DD) → instante do evento, sem horário; nunca no futuro */
const thDayAt = (date, now) => ({ ts: Math.min(thMk(date, '00:00'), now), dateOnly: true });
/* registro explícito da pessoa ("Registrar alteração"): aplica a data e a observação informadas aos eventos daquelas insulinas.
   meta = { ids, ts, dateOnly, note, subst: { oldId, newId, from, to } } */
function thApplyMeta(evs, meta) {
  if (!meta) return evs; let out = evs.slice(); const s = meta.subst;
  if (s) {
    out = out.filter(e => !(e.itemId === s.oldId && (e.cat === 'end' || e.cat === 'pause')));
    out.push({ ts: meta.ts, itemId: s.oldId, ref: s.newId, sec: 'insulin', groups: ['insulin'], name: s.from, from: s.from, to: s.to, cat: 'swap', field: 'subst', origin: 'auto' });
  }
  return out.map(e => !e.drop && (meta.ids || []).includes(e.itemId) ? { ...e, ts: meta.ts, dateOnly: !!meta.dateOnly, note: meta.note || e.note || '', flags: [...new Set([...(e.flags || []), 'informado'])] } : e);
}

/* ---------- ANTES × DEPOIS → eventos (sem id; quem grava dá o id) ---------- */
function thDiff(prev, cur, now) {
  const out = []; if (!prev || !cur) return out;
  const mk = (id, c, o) => ({ ts: now, dateOnly: false, itemId: id, sec: c.sec, groups: thGroupOf(c.sec), name: c.name, origin: 'auto', ...o });
  for (const id of Object.keys(cur.items)) {
    const c = cur.items[id], p = prev.items[id];
    const begin = flags => mk(id, c, { cat: 'start', dose: c.dose, sched: c.sec === 'others' ? '' : thSchedTxt(c), role: c.sec === 'insulin' ? thRoleTxt(c.role) : '', flags: flags.concat(c.start ? ['informado'] : []), ...(c.start ? thDayAt(c.start, now) : {}) });
    const finish = () => mk(id, c, { cat: 'end', field: 'fim', txt: 'Data de encerramento informada', flags: ['informado'], ...thDayAt(c.end, now) });
    if (!p) { /* item novo já suspenso e sem data de início = insulina anterior: não se inventa um início na data do cadastro */
      if (!c.sug) { if (!c.paused || c.start) out.push(begin([])); if (c.end) out.push(finish()); } continue; }
    if (c.sug) continue;                                                     /* item de modelo ainda "a confirmar": não é tratamento */
    if (p.sug) { out.push(begin(['confirmado'])); if (c.end) out.push(finish()); continue; }
    if ((p.start || '') !== (c.start || '')) out.push(c.start ? mk(id, c, { id: 'ini:' + id, cat: 'start', field: 'ini', txt: 'Data de início informada', flags: ['informado'], ...thDayAt(c.start, now) }) : { drop: 'ini:' + id, itemId: id });
    if (!p.end && c.end) out.push(finish());
    else if (p.end && c.end && p.end !== c.end) out.push({ ...finish(), field: 'fimfix' });
    else if (p.end && !c.end && c.paused) out.push(mk(id, c, { cat: 'other', txt: 'Data de encerramento removida' }));
    if (!p.paused && c.paused && !(c.end && !p.end)) out.push(mk(id, c, { cat: 'pause' }));
    if (p.paused && !c.paused) out.push(mk(id, c, { cat: 'resume' }));
    if (p.name !== c.name && c.name) out.push(mk(id, c, { cat: 'swap', field: 'name', from: p.name, to: c.name }));
    if (c.sec === 'insulin' && p.role !== c.role) out.push(mk(id, c, { cat: 'type', field: 'role', from: thRoleTxt(p.role), to: thRoleTxt(c.role) }));
    if (p.dose !== c.dose) out.push(mk(id, c, { cat: 'dose', field: 'dose', from: p.dose, to: c.dose }));
    if (c.sec !== 'others' && (p.times.join() !== c.times.join() || p.days !== c.days)) out.push(mk(id, c, { cat: p.times.length !== c.times.length || thDayCount(p.days) !== thDayCount(c.days) ? 'freq' : 'schedule', field: 'sched', from: thSchedTxt(p), to: thSchedTxt(c) }));
    if (p.gate !== c.gate) out.push(mk(id, c, { cat: 'other', field: 'gate', txt: c.gate ? 'Condição de registro definida: glicemia a partir de ' + c.gate + ' mg/dL' : 'Condição de registro removida' }));
  }
  for (const id of Object.keys(prev.items)) { const p = prev.items[id]; if (!cur.items[id] && !p.sug) out.push(mk(id, p, { cat: 'end', txt: 'Removido da lista do tratamento' })); }
  if (prev.types.join() !== cur.types.join()) out.push({ ts: now, dateOnly: false, itemId: '', sec: '', groups: [], name: 'Tipos de tratamento', origin: 'auto', cat: 'scheme', sub: 'change', field: 'types', from: thTypesTxt(prev.types), to: thTypesTxt(cur.types) });
  if (prev.pump.model !== cur.pump.model && cur.pump.model) out.push({ ts: now, dateOnly: false, itemId: '', sec: '', groups: ['insulin'], name: 'Bomba de insulina', origin: 'auto', cat: 'swap', field: 'pump', from: prev.pump.model, to: cur.pump.model });
  if (prev.pump.last !== cur.pump.last && cur.pump.last) { const t = thMk(cur.pump.last, '00:00'); out.push({ ts: t <= now ? t : now, dateOnly: t <= now, itemId: '', sec: '', groups: ['insulin'], name: 'Bomba de insulina', origin: 'auto', cat: 'other', field: 'pumpchange', txt: 'Troca de cateter/infusão registrada' }); }
  return out;
}

/* Diferença entre o retrato gravado junto ao registro e o tratamento salvo ao abrir o app (alteração feita sem passar pelo registro automático: outra versão, outro aparelho, gravação interrompida).
   Não gera eventos por item nem valores: só devolve um resumo contado, e a data real é desconhecida. Campos que o retrato antigo não tinha são ignorados (evita falso alarme entre versões). */
function thDrift(prev, cur) {
  if (!prev || typeof prev !== 'object' || !prev.items || !cur || !cur.items) return '';
  let add = 0, rem = 0, chg = 0, config = 0;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const fields = ['sec', 'name', 'role', 'dose', 'times', 'days', 'paused', 'sug', 'gate', 'start', 'end'];
  for (const id of Object.keys(cur.items)) {
    const c = cur.items[id], p = prev.items[id];
    if (!p) { if (!c.sug) add++; continue; }
    /* Sugestões continuam fora do tratamento; só a transição entre pendente e confirmado conta.
       Campos ausentes em retratos antigos são ignorados para manter compatibilidade entre versões. */
    if (p.sug && c.sug) continue;
    if (p.sug !== c.sug) { chg++; continue; }
    const changed = fields.filter(k => k !== 'sug').some(k => k in p && !same(p[k], c[k]));
    if (changed) chg++;
  }
  for (const id of Object.keys(prev.items)) if (!cur.items[id] && !prev.items[id].sug) rem++;
  /* Configurações globais também fazem parte do retrato. Só comparar quando existiam na versão salva. */
  if ('types' in prev && !same(prev.types || [], cur.types || [])) config++;
  if (prev.pump && cur.pump) {
    if ('model' in prev.pump && prev.pump.model !== cur.pump.model) config++;
    if ('last' in prev.pump && prev.pump.last !== cur.pump.last) config++;
  }
  const parts = [
    add && add + (add === 1 ? ' item novo' : ' itens novos'),
    rem && rem + (rem === 1 ? ' item removido' : ' itens removidos'),
    chg && chg + (chg === 1 ? ' item alterado' : ' itens alterados'),
    config && config + (config === 1 ? ' configuração alterada' : ' configurações alteradas')
  ].filter(Boolean);
  return parts.join(', ');
}
/* ---------- eventos gravados: limpeza e acréscimo ---------- */
const thS = (v, n) => String(v == null ? '' : v).slice(0, n);
function thClean(e) {
  if (!e || typeof e !== 'object') return null;
  const cat = TH_CATS[e.cat] ? e.cat : 'other', ts = isFinite(+e.ts) && +e.ts > 0 ? +e.ts : null;
  return { id: typeof e.id === 'string' && e.id ? e.id.slice(0, 40) : thId(), ts, dateOnly: !!e.dateOnly, cat, sub: thS(e.sub, 10), itemId: thS(e.itemId, 40), sec: thS(e.sec, 10), groups: (Array.isArray(e.groups) ? e.groups : []).filter(g => TH_GROUPS.includes(g)),
    name: thS(e.name, 80), ref: thS(e.ref, 40), field: thS(e.field, 12), from: thS(e.from, 140), to: thS(e.to, 140), dose: thS(e.dose, 120), sched: thS(e.sched, 160), role: thS(e.role, 40), txt: thS(e.txt, 200), note: thS(e.note, 300),
    origin: TH_ORIGINS[e.origin] && e.origin !== 'scheme' ? e.origin : 'manual', flags: (Array.isArray(e.flags) ? e.flags : []).map(f => thS(f, 20)).slice(0, 4), edited: isFinite(+e.edited) && +e.edited > 0 ? +e.edited : 0 };
}
function thClone(doc) {
  doc = doc && typeof doc === 'object' ? doc : {};
  return { v: 1, since: isFinite(+doc.since) && +doc.since > 0 ? +doc.since : 0, snap: doc.snap && typeof doc.snap === 'object' && doc.snap.items ? doc.snap : null, events: (Array.isArray(doc.events) ? doc.events : []).map(thClean).filter(Boolean).slice(-TH_MAX) };
}
/* acrescenta eventos novos; junta correções seguidas do mesmo campo do mesmo item */
function thAppend(events, news, mkId) {
  const list = events.slice();
  for (const n of news) {
    if (n.drop) { const i = list.findIndex(e => e.id === n.drop); if (i >= 0) list.splice(i, 1); continue; }
    const ne = thClean({ ...n, id: n.id || (mkId || thId)() });
    const redate = i => { list[i] = { ...list[i], ts: ne.ts, dateOnly: ne.dateOnly, edited: Date.now() }; };
    if (ne.field === 'ini') {   /* correção da data de início: um só evento por insulina */
      const j = list.findIndex(e => e.itemId === ne.itemId && e.cat === 'start' && e.field !== 'ini' && e.origin === 'auto' && e.flags.includes('informado'));
      if (j >= 0) { redate(j); continue; }
      const i = list.findIndex(e => e.id === ne.id); if (i >= 0) list[i] = ne; else list.push(ne); continue;
    }
    if (ne.field === 'fimfix') { let j = -1; list.forEach((e, i) => { if (e.itemId === ne.itemId && (e.field === 'fim' || e.field === 'subst')) j = i; }); if (j >= 0) redate(j); else list.push({ ...ne, field: 'fim' }); continue; }
    let k = -1;
    const mergeable = e => e.origin === 'auto' && !['fim', 'subst'].includes(e.field) && !e.flags.includes('informado') && !e.flags.includes('mesma');   /* registros com data informada nunca se fundem */
    if (ne.field && ne.itemId && mergeable(ne)) for (let i = list.length - 1; i >= 0 && i >= list.length - 12; i--) { const e = list[i]; if (mergeable(e) && !e.edited && e.itemId === ne.itemId && e.field === ne.field && e.ts && ne.ts - e.ts <= TH_MERGE_MS && ne.ts >= e.ts) { k = i; break; } }
    if (k >= 0) { const m = { ...list[k], to: ne.to, ts: ne.ts, name: ne.name || list[k].name, cat: ne.cat === 'schedule' && list[k].cat === 'freq' ? 'freq' : ne.cat }; if (m.from === m.to) list.splice(k, 1); else list[k] = m; }
    else list.push(ne);
  }
  return list.slice(-TH_MAX);
}

/* ---------- log de texto antigo (S.plan.log) → eventos "parciais" (aproveitado uma única vez) ---------- */
const TH_LOG_RULES = [[/^Adicionou sugest/i, null], [/^Confirmou os hor/i, null], [/^Adicionou: (.+)$/, 'start'], [/^Duplicou: (.+)$/, 'start'], [/^Confirmou: (.+)$/, 'start'], [/^Removeu: (.+)$/, 'end'], [/^Suspendeu: (.+)$/, 'pause'], [/^Reativou: (.+)$/, 'resume'],
  [/^Renomeou: (.+?) → (.+)$/, 'swap'], [/^Alterou horário de: (.+)$/, 'schedule'], [/^Frequência de (.+): (\d+) por dia$/, 'schedule']];
function thFromLog(log, plan, mkId) {
  const out = [], names = {}; const reg = (sec, l) => (Array.isArray(l) ? l : []).forEach(it => { if (it && it.name) names[String(it.name).trim().toLowerCase()] = sec; });
  plan = plan || {}; reg('insulin', plan.insulin); reg('meds', plan.meds); reg('others', plan.others);
  for (const l of (Array.isArray(log) ? log : [])) {
    if (!l || !isFinite(+l.ts) || !l.txt) continue; const txt = String(l.txt);
    for (const [re, cat] of TH_LOG_RULES) {
      const m = re.exec(txt); if (!m) continue; if (!cat) break;
      const nm = cat === 'swap' ? m[2] : m[1], sec = names[String(nm).trim().toLowerCase()] || (cat === 'swap' ? names[String(m[2]).trim().toLowerCase()] : '');
      const o = { id: (mkId || thId)(), ts: +l.ts, cat, name: nm === 'item sem nome' || nm === 'item' ? '' : nm, sec: sec || '', groups: sec ? thGroupOf(sec) : [], origin: 'log', flags: ['parcial'], txt: cat === 'schedule' && m[2] ? 'Frequência: ' + m[2] + ' por dia' : '' };
      if (cat === 'swap') { o.from = m[1]; o.to = m[2]; o.field = 'name'; }
      out.push(o); break;
    }
  }
  return out;
}

/* ---------- eventos dos esquemas cadastrados (calculados na hora) ---------- */
const TH_SCH_FIELDS = [['basalInsulin', 'Insulina basal'], ['basalDose', 'Dose basal'], ['rapidInsulin', 'Insulina rápida'], ['mealDoses', 'Doses nas refeições'], ['times', 'Horários'], ['extraMeds', 'Outros medicamentos']];
function thSchemeEvents(schemes, todayIso, isEx) {
  const list = (Array.isArray(schemes) ? schemes : []).filter(s => s && !(isEx && isEx(s)) && s.name), out = [];
  const dated = list.filter(s => thDateOk(s.start)).sort((a, b) => a.start.localeCompare(b.start));
  list.filter(s => !thDateOk(s.start)).forEach(s => out.push({ id: 'sch:' + s.id + ':u', ts: null, dateOnly: true, cat: 'scheme', sub: 'start', name: String(s.name), origin: 'scheme', schemeId: s.id, groups: thSchGroups(s), flags: ['sem-data'], det: thSchDet(s), changes: [] }));
  dated.forEach((s, i) => {
    const pv = i ? dated[i - 1] : null, ch = [];
    if (pv) TH_SCH_FIELDS.forEach(([k, lb]) => { const a = String(pv[k] || '').trim(), b = String(s[k] || '').trim(); if (a !== b) ch.push({ label: lb, from: a, to: b }); });
    const fl = []; if (ch.some(c => c.label === 'Dose basal' || c.label === 'Doses nas refeições')) fl.push('dose'); if (ch.some(c => c.label === 'Insulina basal' || c.label === 'Insulina rápida')) fl.push('troca');
    out.push({ id: 'sch:' + s.id + ':s', ts: thMk(s.start, '00:00'), dateOnly: true, cat: 'scheme', sub: 'start', name: String(s.name), origin: 'scheme', schemeId: s.id, groups: thSchGroups(s), flags: fl, prevName: pv ? String(pv.name) : '', det: thSchDet(s), changes: ch, end: thDateOk(s.end) ? s.end : '' });
    if (thDateOk(s.end) && s.end >= s.start && s.end <= todayIso) out.push({ id: 'sch:' + s.id + ':e', ts: thMk(s.end, '23:59'), dateOnly: true, cat: 'scheme', sub: 'end', name: String(s.name), origin: 'scheme', schemeId: s.id, groups: thSchGroups(s), flags: [], det: thSchDet(s), changes: [], start: s.start });
  });
  return out;
}
const thSchGroups = s => { const g = []; if (s.basalInsulin || s.rapidInsulin || s.basalDose || s.mealDoses) g.push('insulin'); if (s.extraMeds) g.push('med'); return g; };
const thSchDet = s => TH_SCH_FIELDS.map(([k, lb]) => [lb, String(s[k] || '').trim()]).filter(x => x[1]).concat(s.notes ? [['Observações do esquema', String(s.notes).trim()]] : []);

/* ---------- lista final, filtros ---------- */
/* Com data de início informada, o "início" automático (dia do cadastro) passa a aparecer como cadastro; nada é apagado do registro guardado. */
function thStarts(list) {
  const ini = new Map(list.filter(e => e.field === 'ini' && e.ts != null).map(e => [e.itemId, e])); if (!ini.size) return list;
  const hide = new Set();
  return list.map(e => { const i = e.cat === 'start' && e.field !== 'ini' ? ini.get(e.itemId) : null; if (!i || e.ts == null) return e; if (thIso(e.ts) === thIso(i.ts)) { hide.add(i.id); return e; } return { ...e, cat: 'other', txt: 'Cadastrada no app', flags: [...(e.flags || []), 'cadastro'] }; }).filter(e => !hide.has(e.id));
}
function thTimeline(stored, schemes, todayIso, isEx) {
  const all = thStarts(Array.isArray(stored) ? stored : []).concat(thSchemeEvents(schemes, todayIso, isEx));
  const idx = new Map(all.map((e, i) => [e.id, i]));
  return all.slice().sort((a, b) => (a.ts == null ? 1 : 0) - (b.ts == null ? 1 : 0) || (b.ts || 0) - (a.ts || 0) || idx.get(b.id) - idx.get(a.id));
}
function thKinds(e) {
  const k = new Set(); if (e.cat === 'start' || (e.cat === 'scheme' && e.sub === 'start')) k.add('start'); if (e.cat === 'dose' || (e.flags || []).includes('dose')) k.add('dose');
  if (e.cat === 'pause' || e.cat === 'end' || (e.cat === 'scheme' && e.sub === 'end')) k.add('suspend'); return k;
}
/* f = { kind:'' | 'insulin' | 'med' | 'dose' | 'suspend' | 'start', from:'AAAA-MM-DD', to:'AAAA-MM-DD' } */
function thFilter(list, f) {
  f = f || {};
  return list.filter(e => {
    if (f.kind === 'insulin' && !(e.groups || []).includes('insulin')) return false;
    if (f.kind === 'med' && !(e.groups || []).includes('med')) return false;
    if (f.kind === 'dose' || f.kind === 'suspend' || f.kind === 'start') { if (!thKinds(e).has(f.kind)) return false; }
    if (f.from || f.to) { if (e.ts == null) return false; const d = thIso(e.ts); if (f.from && d < f.from) return false; if (f.to && d > f.to) return false; }
    return true;
  });
}
/* texto objetivo do evento (apenas o que foi registrado) */
function thDesc(e) {
  const n = e.name || 'tratamento', a = v => v || 'não informada';
  switch (e.cat) {
    case 'start': return 'Início: ' + n;
    case 'dose': return 'Dose de ' + n + ': ' + a(e.from) + ' → ' + a(e.to);
    case 'schedule': return e.from || e.to ? 'Horário de ' + n + ': ' + (e.from || '—') + ' → ' + (e.to || '—') : 'Horário de ' + n + ' alterado' + (e.txt ? ' (' + e.txt + ')' : '');
    case 'freq': return 'Frequência de ' + n + ': ' + (e.from || '—') + ' → ' + (e.to || '—');
    case 'type': return 'Tipo de ' + n + ': ' + (e.from || '—') + ' → ' + (e.to || '—');
    case 'swap': if ((e.flags || []).includes('mesma')) return 'Correção de nome: ' + (e.from || '—') + ' → ' + (e.to || '—'); if (e.field === 'subst') return 'Substituição: ' + (e.from || '—') + ' → ' + (e.to || '—'); return e.field === 'pump' ? 'Bomba: ' + (e.from || '—') + ' → ' + (e.to || '—') : e.field === 'name' && (e.from || e.to) ? 'Nome alterado: ' + (e.from || '—') + ' → ' + (e.to || '—') : e.from || e.to ? 'Substituição/renomeação: ' + (e.from || '—') + ' → ' + (e.to || '—') : 'Substituição: ' + n;
    case 'pause': return 'Suspensão: ' + n;
    case 'resume': return 'Retomada: ' + n;
    case 'end': return /^Removido/.test(e.txt || '') ? 'Removido da lista do tratamento: ' + n : 'Encerramento: ' + n;
    case 'scheme': return e.sub === 'end' ? 'Esquema encerrado: ' + n : e.sub === 'start' ? (e.prevName ? 'Mudança de esquema: ' + e.prevName + ' → ' + n : 'Início do esquema: ' + n) : 'Tipos de tratamento: ' + (e.from || '—') + ' → ' + (e.to || '—');
    default: return e.txt ? (e.name ? e.name + ': ' : '') + e.txt : 'Evento: ' + n;
  }
}

/* ---------- relação descritiva com a glicemia ----------
   recs: medições (já sem exemplos), com { ts, date, glucose, noTime, context }. o: { days, now, low, high:r=>limite, firstTs }
   Antes = [B − dias, B); depois = [B, B + dias] limitado a "agora". Evento só com data: B = início do dia e o próprio dia fica de fora (ambíguo).
   Medições sem horário no dia de um evento com horário também ficam de fora (não dá para saber se foram antes ou depois). */
function thSide(rs, spanDays, o) {
  const n = rs.length, days = new Set(rs.map(r => r.date)).size, v = rs.map(r => r.glucose), mean = n ? v.reduce((a, b) => a + b, 0) / n : null;
  const hypo = rs.filter(r => r.glucose < o.low).length, hyper = rs.filter(r => r.glucose > o.high(r)).length;
  return { n, days, mean, min: n ? Math.min(...v) : null, max: n ? Math.max(...v) : null, hypo, hyper, span: spanDays, perDay: spanDays > 0 ? n / spanDays : null, level: n < 5 ? 'insuficiente' : n < 10 ? 'poucos' : 'ok' };
}
function thGlyc(ev, recs, others, o) {
  const D = 864e5, days = o.days || 14, now = o.now || Date.now(); if (ev.ts == null) return null;
  const S0 = thStartOfDay(ev.ts), B = ev.dateOnly ? S0 : ev.ts, A0 = ev.dateOnly ? thAddDays(S0, 1) : ev.ts, evDay = thIso(ev.ts);
  const bFrom = B - days * D, aTo = Math.min(A0 + days * D, now), firstTs = o.firstTs != null ? o.firstTs : (recs.length ? Math.min(...recs.map(r => r.ts)) : null);
  let ambig = 0; const bef = [], aft = [];
  for (const r of recs) {
    if (!isFinite(r.glucose) || !isFinite(r.ts)) continue;
    if (r.date === evDay && (ev.dateOnly || r.noTime)) { ambig++; continue; }
    if (r.ts < B && r.ts >= bFrom) bef.push(r); else if (r.ts >= A0 && r.ts <= aTo) aft.push(r);
  }
  const bStart = firstTs != null ? Math.max(bFrom, Math.min(firstTs, B)) : B, bSpan = Math.max(0, (B - bStart) / D), aSpan = Math.max(0, (aTo - A0) / D);
  const before = thSide(bef, bSpan, o), after = thSide(aft, aSpan, o);
  const near = (ev2) => ev2 && ev2.id !== ev.id && ev2.ts != null && ev2.ts >= bFrom && ev2.ts <= A0 + days * D;
  const oth = (others || []).filter(near).map(e => ({ id: e.id, ts: e.ts, name: e.name, cat: e.cat }));
  const both = before.level === 'ok' && after.level === 'ok';
  return { days, before, after, ambig, others: oth, delta: both ? after.mean - before.mean : null, enough: both, partialAfter: A0 + days * D > now,
    nearBefore: bef.slice().sort((a, b) => b.ts - a.ts).slice(0, 5), nearAfter: aft.slice().sort((a, b) => a.ts - b.ts).slice(0, 5), ptsBefore: bef.map(r => [r.ts, r.glucose, r.context === 'jejum' ? 1 : 0]).slice(-250), ptsAfter: aft.map(r => [r.ts, r.glucose, r.context === 'jejum' ? 1 : 0]).slice(0, 250), B, A0 };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { thDrift, TH_CATS, TH_ORIGINS, thApplyMeta, thStarts, thSnap, thDiff, thClean, thClone, thAppend, thFromLog, thSchemeEvents, thTimeline, thKinds, thFilter, thDesc, thGlyc, thIso, thDateOk, thMk, thId };
