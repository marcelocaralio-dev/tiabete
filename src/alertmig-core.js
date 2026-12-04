/* ================= Alertas e lembretes · migração das configurações (núcleo puro, sem DOM) =================
   Etapa 4. Leva as configurações gravadas por versões anteriores para o formato único usado pela página Alertas e lembretes,
   sem apagar nada e sem criar nada novo. Todas as funções são puras: recebem os dados e devolvem uma cópia limpa mais a lista do que mudou.
   Idempotente: aplicar o resultado de novo não muda mais nada (a lista de mudanças volta vazia).
   Regras:
   · nenhuma configuração é removida; chaves desconhecidas continuam onde estavam;
   · horários, dias, estados de conclusão e alertas personalizados nunca se perdem; só duplicatas EXATAS são juntadas;
   · registros clínicos (glicemia, insulina, tratamento) nem passam por aqui. */
const AM_VERSION = 1;
/* configurações de alertas guardadas em "meta" (a cópia de segurança antes da migração só guarda as que forem reescritas) */
const AM_KEYS = ['alerts', 'ins-rem', 'custom-alerts', 'alert-day', 'alert-center', 'ics-pref'];
const AM_BOOL = ['bHypo', 'bHyper', 'bBasal', 'bMiss', 'bLabel', 'postFast', 'postLunch', 'postDinner', 'backup', 'rewards', 'plan', 'chPhone', 'chInapp', 'plQuiet', 'hypo', 'quiet'];
const amIsTime = t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const amInt = (v, lo, hi, d) => { const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v; return typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi ? n : d; };
const amBool = (v, d) => typeof v === 'boolean' ? v : (v === 1 || v === 'true' || v === '1') ? true : (v === 0 || v === 'false' || v === '0') ? false : d;
const amClone = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
/* JSON com chaves em ordem fixa: dois conteúdos iguais dão o mesmo texto, qualquer que seja a ordem em que foram gravados */
function amCanon(v) {
  if (Array.isArray(v)) return '[' + v.map(amCanon).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ':' + amCanon(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}
const amSame = (a, b) => amCanon(a) === amCanon(b);

/* ----- preferências gerais (meta "alerts") ----- */
function amAlerts(raw, def, bubble) {
  const ch = [], src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}, out = { ...def, ...src };
  if (raw != null && src !== raw) ch.push('Preferências de alertas em formato inválido: padrão restaurado.');
  for (const k of AM_BOOL) {
    if (k === 'chInapp') continue;
    const v = amBool(out[k], def[k]); if (v !== out[k]) { if (k in src) ch.push('Opção “' + k + '” corrigida.'); out[k] = v; }
  }
  /* avisos dentro das telas: sem valor salvo, herda o comportamento antigo (faixas só quando a bolha estava desligada). Passa a ficar explícito. */
  const inapp = amBool(src.chInapp, undefined);
  if (typeof inapp === 'boolean') out.chInapp = inapp; else { out.chInapp = !bubble; ch.push('Avisos dentro do aplicativo: escolha antiga preservada (' + (out.chInapp ? 'ligado' : 'desligado') + ').'); }
  const hm = amInt(out.hypoMin, 5, 60, def.hypoMin); if (hm !== out.hypoMin) { ch.push('Minutos para medir de novo: valor inválido corrigido.'); out.hypoMin = hm; }
  const bd = amInt(out.backupDays, 1, 365, def.backupDays); if (bd !== out.backupDays) { ch.push('Intervalo da cópia: valor inválido corrigido.'); out.backupDays = bd; }
  for (const k of ['qFrom', 'qTo']) if (!amIsTime(out[k])) { out[k] = def[k]; ch.push('Horário do silêncio noturno inválido: padrão restaurado.'); }
  /* dias dos avisos (S.alerts.rp): só a forma é conferida; o vínculo com o tratamento é cuidado por quem edita */
  if ('rp' in out) {
    if (!out.rp || typeof out.rp !== 'object' || Array.isArray(out.rp)) { delete out.rp; ch.push('Dias dos avisos em formato inválido: removidos só os dados quebrados.'); }
    else {
      const rp = {}; let bad = 0;
      for (const [k, v] of Object.entries(out.rp)) {
        const days = v && Array.isArray(v.days) ? [...new Set(v.days.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [];
        if (days.length) rp[k] = { days }; else bad++;
      }
      if (bad || !amSame(rp, out.rp)) { out.rp = rp; if (bad) ch.push(bad + ' preferência(s) de dias do aviso sem dias válidos descartada(s).'); }
    }
  }
  return { value: out, changes: ch };
}

/* ----- lembretes de insulina com confirmação (meta "ins-rem") ----- */
const amDaysSet = r => (r.days && r.days.length ? r.days : [0, 1, 2, 3, 4, 5, 6]).slice().sort().join(',');
const amStateRid = k => { const i = k.indexOf('|'); if (i < 0) return ''; const rest = k.slice(i + 1), j = rest.indexOf('@'); return j < 0 ? rest : rest.slice(0, j); };
const amRename = (k, from, to) => { const i = k.indexOf('|'), rest = k.slice(i + 1), j = rest.indexOf('@'); return k.slice(0, i + 1) + to + (j < 0 ? '' : rest.slice(j)); };
/* ir já passou por irClean (formato válido). Aqui só se juntam repetições EXATAS e se separam ids repetidos com conteúdo diferente. */
function amIr(ir, mkId) {
  const ch = [], out = amClone(ir) || { items: [], state: {}, adopted: [] };
  if (!Array.isArray(out.items)) out.items = [];
  if (!out.state || typeof out.state !== 'object') out.state = {};
  const kept = [], byId = new Map();
  for (const r of out.items) {
    const twin = kept.find(x => x.itemId === r.itemId && x.type === r.type && x.meal === r.meal && x.time === r.time && amDaysSet(x) === amDaysSet(r));
    if (twin) {
      /* mesmo lembrete gravado duas vezes: fica um só; ligado se qualquer um estava ligado; o estado de conclusão do que sai passa para o que fica */
      if (r.on) twin.on = true;
      for (const k of Object.keys(out.state)) if (amStateRid(k) === r.id && r.id !== twin.id) { const nk = amRename(k, r.id, twin.id); if (!(nk in out.state)) out.state[nk] = out.state[k]; delete out.state[k]; }
      ch.push('Lembrete de insulina repetido às ' + r.time + ' juntado ao original.');
      continue;
    }
    if (byId.has(r.id)) { const nid = mkId(); ch.push('Lembrete com identificação repetida separado (' + r.time + ').'); r.id = nid; }
    byId.set(r.id, r); kept.push(r);
  }
  out.items = kept;
  return { value: out, changes: ch };
}

/* ----- alertas personalizados (meta "custom-alerts") ----- */
function amCa(ca, mkId) {
  const ch = [], out = amClone(ca) || { rules: [], state: {}, seeded: false };
  if (!Array.isArray(out.rules)) out.rules = [];
  if (!out.state || typeof out.state !== 'object') out.state = {};
  for (const k of ['once', 'seen', 'dis', 'rec']) if (!out.state[k] || typeof out.state[k] !== 'object' || Array.isArray(out.state[k])) out.state[k] = {};
  const ids = new Set();
  for (const r of out.rules) {
    if (ids.has(r.id)) { r.id = mkId(); ch.push('Alerta personalizado com identificação repetida separado (“' + r.name + '”).'); }
    ids.add(r.id);
  }
  return { value: out, changes: ch };
}

/* ----- horários fixos de todo dia (meta "ics-pref") ----- */
function amIcs(pref, keys) {
  if (pref == null) return { value: pref, changes: [] };
  const ch = [];
  if (typeof pref !== 'object' || Array.isArray(pref)) return { value: {}, changes: ['Horários fixos em formato inválido: recomeçam do padrão.'] };
  const out = { ...pref };
  for (const k of keys) {
    const p = out[k]; if (p == null) continue;
    if (typeof p !== 'object') { delete out[k]; ch.push('Horário fixo “' + k + '” inválido descartado.'); continue; }
    const q = { ...p }; if ('on' in q && typeof q.on !== 'boolean') q.on = amBool(q.on, false);
    if ('t' in q && q.t !== undefined && !amIsTime(q.t)) { delete q.t; ch.push('Horário fixo “' + k + '” inválido: volta ao padrão.'); }
    out[k] = q;
  }
  return { value: out, changes: ch };
}

/* ----- tudo junto ----- */
/* inp: { alerts, hasAlerts, ir, ca, icsPref, bubble, def (AL_DEF), icsKeys, mkId }. Devolve { alerts, ir, ca, icsPref, changes[] }. Não altera inp. */
function amMigrate(inp) {
  const mk = inp.mkId || (() => 'am' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7));
  const a = amAlerts(inp.hasAlerts === false ? undefined : inp.alerts, inp.def, !!inp.bubble), i = amIr(inp.ir, mk), c = amCa(inp.ca, mk), p = amIcs(inp.icsPref, inp.icsKeys || []);
  return { alerts: a.value, ir: i.value, ca: c.value, icsPref: p.value, changes: [].concat(a.changes, i.changes, c.changes, p.changes) };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { AM_VERSION, AM_KEYS, AM_BOOL, amCanon, amSame, amAlerts, amIr, amCa, amIcs, amMigrate, amIsTime };
