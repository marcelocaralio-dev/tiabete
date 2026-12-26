/* ================= Alertas · núcleo de ocorrências, estados e vínculo com o histórico (sem DOM, testável em Node) =================
   Uma ocorrência é "este aviso, neste dia, neste horário, para esta insulina/medicamento". Ela tem identidade própria (id com prefixo da fonte:
   "ir:AAAA-MM-DD|idLembrete@HH:MM" nos lembretes de insulina e "pl:AAAA-MM-DD|idItem@HH:MM" nos alarmes do tratamento). O nome do medicamento
   sozinho nunca identifica nada: duas aplicações do mesmo remédio no mesmo dia são ocorrências diferentes.

   Fonte única de verdade:
   · A DOSE aplicada vive só no histórico de insulinas (S.inslog). Registrar pela tela Meu tratamento, pela bolha, pela notificação do Android
     ou pelo histórico é a mesma ação lógica. Quem decide se uma ocorrência está resolvida é ocMatchLogs (abaixo), olhando o histórico: não há
     "cópia" do fato em cada tela.
   · O ESTADO explícito (concluído, ignorado, adiado) vive junto da fonte do aviso (S.ir.state, S.planDone) e é persistido.
   · A bolha só apresenta e responde: o estado de cada item dela é sempre calculado por um resolvedor a partir dessas duas fontes. */

const OC_STATES = { programado: 'Programado', pendente: 'Pendente', exibido: 'Exibido', concluido: 'Concluído', ignorado: 'Ignorado', cancelado: 'Cancelado', desativado: 'Desativado', expirado: 'Expirado' };
const OC_FINAL = new Set(['concluido', 'ignorado', 'cancelado', 'desativado', 'expirado']);
/* transições permitidas entre estados não finais; qualquer estado não final pode ir para um final; um final não sai dele */
const OC_NEXT = { programado: ['pendente', 'exibido'], pendente: ['exibido', 'programado'], exibido: ['pendente', 'programado'] };
const OC_BEFORE_MIN = 240; /* um registro de até 4 h ANTES do horário já conta para aquela ocorrência */

function ocCan(from, to) {
  if (!OC_STATES[to] || !OC_STATES[from]) return false;
  if (from === to) return true;
  if (OC_FINAL.has(from)) return false;
  if (OC_FINAL.has(to)) return true;
  return (OC_NEXT[from] || []).includes(to);
}
/* Move o item de estado. Devolve true se o item ficou em "to". Um estado final nunca volta (concluído não vira pendente, cancelado não reaparece).
   Única exceção, explícita: o usuário APAGOU ou EDITOU o registro que concluía o aviso (why = 'registro' → why 'desfeito'): o aviso volta a pendente. */
function ocMove(it, to, why) {
  const from = it.st || 'pendente';
  if (from === to) { if (why && !it.why) it.why = why; return true; }
  if (from === 'concluido' && to === 'pendente' && it.why === 'registro' && why === 'desfeito') { it.st = 'pendente'; it.why = ''; return true; }
  if (!ocCan(from, to)) return false;
  it.st = to; it.why = why || ''; return true;
}
const ocIsFinal = st => OC_FINAL.has(st);

/* Para qual tipo de registro do histórico uma dose agendada conta: basal, rápida da refeição (fast/lunch/dinner) ou outra insulina (extra). */
function ocDoseKind(role, name, time) {
  const t = typeof irRoleType === 'function' ? irRoleType(role) : (role === 'basal' ? 'basal' : role === 'rapida' ? 'rapida' : '');
  if (t === 'basal') return 'basal';
  if (t === 'rapida') return { cafe: 'fast', almoco: 'lunch', jantar: 'dinner' }[irMealGuess(name, time)] || 'extra';
  return 'extra';
}
/* insulina identificada dos dois lados e diferente: não conclui (registro antigo sem identificação continua valendo) */
const ocSameIns = (o, l) => !o.insId || !l.insId || o.insId === l.insId;
/* Registro sem identificador (antigo ou rápido): só vale se o nome não contradiz, não há outra insulina disputando o mesmo tipo no dia e,
   para refeição, se foi feito a até 4 h do horário. */
function ocLegacyOk(o, l, occs) {
  const hasO = !!o.insId, hasL = !!l.insId;
  if (hasO && hasL) return o.insId === l.insId;
  if (hasL && !hasO) {
    /* Ocorrência sem ID só pode herdar um registro identificado quando não há outra insulina do mesmo tipo disputando o dia. */
    return !(occs || []).some(x => x !== o && x.day === o.day && x.kind === o.kind && x.insId && x.insId !== l.insId);
  }
  const name = l.insulin || l.name;
  if (name && o.name && !ocNameEq(o.name, name)) return false;
  if (!name && (occs || []).some(x => x !== o && x.day === o.day && x.kind === o.kind && x.insId && (!o.insId || x.insId !== o.insId))) return false;
  /* Histórico antigo sem ID continua compatível, mas só dentro da janela e sem conflito de identidade. */
  return !OC_MEAL_KIND[o.kind] || Math.abs(l.ts - o.at) <= OC_BEFORE_MIN * 60000;
}
/* Doses anotadas junto da medição (tela de registro) também contam, sem repetir a que já está no histórico de insulinas. */
function ocWithRecords(logs, records) {
  const out = (logs || []).slice(), MEAL = { cafe: 'fast', almoco: 'lunch', jantar: 'dinner' };
  for (const r of records || []) {
    if (!r || r.noTime || typeof r.ts !== 'number') continue;
    for (const [v, kind] of [[r.insBasal, 'basal'], [r.insMeal, MEAL[r.meal]]]) {
      if (!(v > 0) || !kind || (logs || []).some(l => l.kind === kind && Math.abs(l.ts - r.ts) <= 3600000)) continue;
      out.push({ id: 'rec:' + r.id + ':' + kind, kind, date: r.date, ts: r.ts });
    }
  }
  return out;
}
const ocAppLogs = () => ocWithRecords(S.inslog, S.records.filter(r => !isEx(r)));

/* Alertas personalizados: só se concluem quando a PESSOA escolheu a condição (regra.done = 'check' | 'ins' | 'ins:<id>').
   items = avisos calculados; o registro precisa ser posterior ao que gerou o aviso, na janela de 30 min antes a 3 h depois; cada um vale para um aviso só. */
function ocCaDone(items, rules, records, logs, now) {
  const out = {}, used = new Set(), byId = new Map((records || []).filter(r => r && r.id != null).map(r => [r.id, r]));
  for (const x of [...(items || [])].sort((a, b) => a.at - b.at)) {
    const rule = (rules || []).find(r => r.id === x.ruleId), done = rule && rule.done;
    if (!done || !Number.isFinite(x.at) || !Number.isFinite(now)) continue;
    const trig = byId.get(x.recId), after = Math.max(x.at - 30 * 60000, trig && Number.isFinite(trig.ts) ? trig.ts : 0), until = Math.min(x.at + 180 * 60000, now);
    const meal = rule.when && rule.when.t === 'meal' && rule.when.meal !== 'next' ? rule.when.meal : '';
    const list = done === 'check'
      ? (records || []).filter(r => r && !r.noTime && Number.isFinite(r.ts) && Number.isFinite(r.glucose) && !(x.recIds || []).includes(r.id) && (!meal || r.meal === meal))
      : (logs || []).filter(l => l && Number.isFinite(l.ts) && (done === 'ins' || l.insId === done.slice(4)));
    const kind = done === 'check' ? 'check' : 'ins';
    const hit = list.filter(r => r.ts > after && r.ts <= until && !used.has(kind + ':' + String(r.id))).sort((a, b) => a.ts - b.ts)[0];
    if (hit) { out[x.key] = hit; used.add(kind + ':' + String(hit.id)); }
  }
  return out;
}
/* Medição 2 h depois da insulina rápida: só uma medição "Depois da refeição" (da mesma refeição, quando informada) conclui. wants: [{ id, at, kind }] */
function ocPostDone(wants, records, beforeMin, afterMin) {
  const out = {}, used = new Set(), MEAL = { fast: 'cafe', lunch: 'almoco', dinner: 'jantar' };
  const ordered = [...(wants || [])].filter(w => w && Number.isFinite(w.at) && MEAL[w.kind]).sort((a, b) => a.at - b.at);
  for (const w of ordered) {
    const lo = w.at - Math.max(0, Number(beforeMin) || 0) * 60000, hi = w.at + Math.max(0, Number(afterMin) || 0) * 60000;
    const hit = (records || []).find(r => {
      if (!r || used.has(r) || r.noTime || !Number.isFinite(r.glucose) || !Number.isFinite(r.ts) || r.context !== 'depois' || r.ts < lo || r.ts > hi) return false;
      if (r.meal) return r.meal === MEAL[w.kind];
      /* Registro antigo sem refeição só serve quando não há outra insulina concorrente na mesma janela. */
      return !ordered.some(other => other.id !== w.id && r.ts >= other.at - Math.max(0, Number(beforeMin) || 0) * 60000 && r.ts <= other.at + Math.max(0, Number(afterMin) || 0) * 60000);
    });
    if (hit) { out[w.id] = hit; used.add(hit); }
  }
  return out;
}
const OC_MEAL_KIND = { fast: 1, lunch: 1, dinner: 1 };
const ocNameEq = (a, b) => { a = String(a || '').trim().toLowerCase(); b = String(b || '').trim().toLowerCase(); return !a || !b || a === b || a.includes(b) || b.includes(a); };

/* Liga ocorrências a registros do histórico. occs: [{ key, day, at, kind, name }]. logs: S.inslog. afterMs: até quando depois do horário um registro conta.
   Devolve { [key]: registro }.
   1) vínculo explícito (registro.occ === key): sempre vale;
   2) refeição (fast/lunch/dinner): qualquer registro daquele tipo no mesmo dia (o app guarda uma aplicação por refeição por dia);
   3) basal/outra: o registro mais próximo do horário, dentro de [horário − 4 h, horário + afterMs], sem usar o mesmo registro em duas ocorrências. */
function ocMatchLogs(occs, logs, afterMs) {
  const out = {}, used = new Set(), after = afterMs == null ? 180 * 60000 : afterMs;
  logs = (logs || []).filter(l => l && typeof l.ts === 'number' && l.kind);
  const byOcc = new Map(); for (const l of logs) if (l.occ) byOcc.set(l.occ, l);
  for (const o of occs) { const l = byOcc.get(o.key); if (l) { out[o.key] = l; used.add(l.id); } }
  const pairs = [];
  for (const o of occs) {
    if (out[o.key]) continue;
    if (OC_MEAL_KIND[o.kind]) { const c = logs.filter(l => l.kind === o.kind && (l.refDay || l.date) === o.day && !used.has(l.id) && !l.occ && ocSameIns(o, l) && ocLegacyOk(o, l, occs)); if (c.length) { out[o.key] = c[c.length - 1]; used.add(c[c.length - 1].id); } continue; }
    for (const l of logs) {
      if (l.kind !== o.kind || l.occ || used.has(l.id) || !ocSameIns(o, l) || !ocLegacyOk(o, l, occs) || !ocNameEq(o.kind === 'extra' ? o.name : '', o.kind === 'extra' ? l.name : '')) continue;
      if (l.refDay && l.refDay !== o.day) continue;   /* a pessoa disse de que dia é esta dose */
      const said = l.refDay === o.day && l.slot && new Date(o.at).toTimeString().slice(0, 5) === l.slot;
      if (!said && (l.ts < o.at - OC_BEFORE_MIN * 60000 || l.ts > o.at + after)) continue;
      pairs.push({ o, l, d: Math.abs(l.ts - o.at) });
    }
  }
  pairs.sort((a, b) => a.d - b.d || a.o.at - b.o.at || a.l.ts - b.l.ts);
  for (const p of pairs) { if (out[p.o.key] || used.has(p.l.id)) continue; out[p.o.key] = p.l; used.add(p.l.id); }
  return out;
}
/* ---------- medições: a classificação do registro decide; o horário sozinho só vale quando falta classificação ---------- */
function ocCheckWant(name) {
  const n = String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const meal = /cafe|desjejum/.test(n) ? 'cafe' : /almoco/.test(n) ? 'almoco' : /jantar/.test(n) ? 'jantar' : /lanche/.test(n) ? 'lanche' : '';
  if (/depois|apos|pos[- ]?prandial/.test(n)) return { ctx: 'depois', meal };
  if (/jejum/.test(n)) return { ctx: 'jejum', meal: 'cafe' };
  if (/deitar|dormir/.test(n)) return { ctx: 'deitar', meal: '' };
  if (/madrugada/.test(n)) return { ctx: 'madrugada', meal: '' };
  return meal ? { ctx: 'antes', meal } : null;
}
/* 2 = classificação confere; 1 = falta classificação (no aviso ou no registro); 0 = é outra medição */
function ocCheckFit(w, r) {
  if (!w || !r.context) return 1;
  if ((w.ctx === 'jejum' || (w.ctx === 'antes' && w.meal === 'cafe')) && (r.context === 'jejum' || (r.context === 'antes' && r.meal === 'cafe'))) return 2;
  if (r.context !== w.ctx) return 0;
  if (!w.meal) return 2;
  return !r.meal ? 1 : r.meal === w.meal ? 2 : 0;
}
/* occs: [{ key, day, at, name }]; records: S.records já sem exercícios. Cada registro conclui no máximo UMA ocorrência. */
function ocMatchChecks(occs, records) {
  const pairs = [], out = {}, used = new Set();
  for (const o of occs) {
    const w = ocCheckWant(o.name);
    for (const r of records || []) {
      if (!r || r.noTime || r.date !== o.day || typeof r.ts !== 'number') continue;
      const fit = ocCheckFit(w, r); if (!fit) continue;
      if (r.ts < o.at - (fit === 2 ? 120 : 30) * 60000 || r.ts > o.at + 90 * 60000) continue;
      pairs.push({ o, r, fit, d: Math.abs(r.ts - o.at) });
    }
  }
  pairs.sort((a, b) => b.fit - a.fit || a.d - b.d || a.o.at - b.o.at);
  for (const p of pairs) { if (out[p.o.key] || used.has(p.r)) continue; out[p.o.key] = p.r; used.add(p.r); }
  return out;
}

/* "ir:AAAA-MM-DD|id@HH:MM" / "pl:AAAA-MM-DD|id@HH:MM" -> { src, day, id, time } */
function ocParse(occ) {
  const m = /^(ir|pl|ca):(\d{4}-\d\d-\d\d)\|([^@]+?)(?:@(\d\d:\d\d))?$/.exec(String(occ || '')); return m ? { src: m[1], day: m[2], id: m[3], time: m[4] || '' } : null;
}
if (typeof module !== 'undefined' && module.exports) module.exports = { OC_STATES, OC_FINAL, OC_NEXT, OC_BEFORE_MIN, ocCan, ocMove, ocIsFinal, ocDoseKind, ocMatchLogs, ocParse, ocCheckWant, ocCheckFit, ocMatchChecks, ocWithRecords, ocCaDone, ocPostDone };
