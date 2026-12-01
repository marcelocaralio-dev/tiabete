/* ================= Biblioteca inteligente de alimentos, etapa 2: núcleo da sincronização (lógica pura) =================
   Roda no app (escopo global) e no Worker/testes (module.exports). Sem rede, sem banco, sem tela.
   Cuida de: o que é sincronizado de um alimento, validação do que chega (app e servidor), impressão digital para detectar mudanças,
   fusão de três vias (base × local × nuvem) sem perda silenciosa, cópia da versão perdedora em conflito e exclusões.
   Nada aqui altera razão, dose ou regra de cálculo. */
const FS_ID_RE = /^[A-Za-z0-9._-]{1,64}$/;
const FS_MAX_REC = 4096, FS_MAX_ITEMS = 50, FS_MAX_FOODS = 5000;
const FS_CONTENT = ['name', 'basis', 'unit', 'gpu', 'ref', 'kcal', 'carb', 'prot', 'fat', 'sat', 'fiber', 'est', 'grp', 'syn', 'src'];
const FS_ORIGIN = ['cid', 'cv', 'ch', 'ps', 'usr', 'at'];
const FS_PREF = ['fav', 'meals', 'pr'];
const FS_GRP = ['cereal', 'pao', 'amil', 'leg', 'verd', 'fruta', 'prot', 'lat', 'beb', 'gord', 'ole', 'dce', 'sopa', 'outros'];
const FS_MEALS = ['cafe', 'almoco', 'lanche', 'jantar', 'ceia'];
const fsH = s => { let h = 0x811c9dc5; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); };
const fsEq = (a, b) => { try { return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b); } catch (e) { return false; } };
const fsNum = (v, max) => typeof v === 'number' && isFinite(v) && v >= 0 && v <= max;

/* valida e limpa um alimento recebido (da nuvem ou do app). Devolve o objeto limpo ou null. Nunca "corrige" um número: inválido = rejeitado. */
function fsClean(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  const o = {};
  if (typeof d.name !== 'string' || !d.name.trim() || d.name.length > 120) return null; o.name = d.name;
  if (d.basis !== 'g' && d.basis !== 'un') return null; o.basis = d.basis;
  if (typeof d.unit !== 'string' || d.unit.length > 40) return null; o.unit = d.unit;
  for (const k of ['gpu', 'ref', 'kcal', 'carb', 'prot', 'fat', 'fiber']) { if (d[k] == null) { if (k === 'kcal' || k === 'carb' || k === 'prot' || k === 'fat' || k === 'fiber') { o[k] = d[k] === undefined ? undefined : null; } continue; } if (!fsNum(d[k], k === 'kcal' ? 10000 : 100000)) return null; o[k] = d[k]; }
  if (d.sat != null) { if (!fsNum(d.sat, 100000)) return null; o.sat = d.sat; }
  if (d.est != null) o.est = !!d.est;
  if (d.grp != null) { if (!FS_GRP.includes(d.grp)) return null; o.grp = d.grp; }
  if (d.syn != null) { if (!Array.isArray(d.syn) || d.syn.length > 8 || d.syn.some(s => typeof s !== 'string' || s.length > 120)) return null; o.syn = d.syn.slice(); }
  if (d.src != null) { if (typeof d.src !== 'object' || Array.isArray(d.src) || JSON.stringify(d.src).length > 700) return null; o.src = JSON.parse(JSON.stringify(d.src)); }
  if (d.cid != null) { if (typeof d.cid !== 'string' || d.cid.length > 80) return null; o.cid = d.cid; }
  for (const k of ['cv', 'at', 'ut']) if (d[k] != null) { if (!fsNum(d[k], 1e15)) return null; o[k] = d[k]; }
  for (const k of ['ch', 'ps']) if (d[k] != null) { if (typeof d[k] !== 'string' || d[k].length > 16) return null; o[k] = d[k]; }
  if (d.usr != null) o.usr = !!d.usr;
  if (d.fav != null) o.fav = !!d.fav;
  if (d.meals != null) { if (!Array.isArray(d.meals) || d.meals.length > 8 || d.meals.some(m => !FS_MEALS.includes(m))) return null; o.meals = [...new Set(d.meals)]; }
  if (d.pr != null) { if (typeof d.pr !== 'object' || Array.isArray(d.pr)) return null; const p = {}; for (const m of Object.keys(d.pr)) { if (!FS_MEALS.includes(m) || !fsNum(d.pr[m], 9)) return null; p[m] = d.pr[m]; } o.pr = p; }
  Object.keys(o).forEach(k => { if (o[k] === undefined) delete o[k]; });
  if (JSON.stringify(o).length > FS_MAX_REC) return null;
  return o;
}
/* o que vai para a nuvem: só campos conhecidos. Campos só do aparelho (lu, pv, cu) nunca saem daqui. */
function fsPack(f) {
  if (!f || typeof f !== 'object') return null; const o = {};
  FS_CONTENT.concat(FS_ORIGIN, FS_PREF, ['ut']).forEach(k => { if (f[k] !== undefined && f[k] !== null) o[k] = f[k]; });
  return fsClean(o);
}
const fsHashC = d => fsH(JSON.stringify(FS_CONTENT.concat(FS_ORIGIN).map(k => d && d[k] !== undefined ? d[k] : null)));
const fsHashP = d => fsH(JSON.stringify(FS_PREF.map(k => d && d[k] !== undefined ? d[k] : null)));
const fsHash = d => fsHashC(d) + fsHashP(d);

/* fusão de três vias. b = última versão sincronizada (ou null), l = local, r = nuvem (todos já limpos).
   Devolve { d: resultado, copy: versão perdedora preservada ou null, conflict: boolean, push: se o resultado difere da nuvem }.
   Regras: o que só um lado mudou, esse lado vale; o que os dois mudaram igual, vale; conflito de conteúdo: vale a edição mais recente
   (empate: desempate determinístico, igual nos dois aparelhos) e a outra versão INTEIRA é preservada como cópia; preferências nunca se perdem
   (favorito se um dos lados marcou; refeições e porções em união). */
function fsWinner(l, r) { const a = l.ut || 0, c = r.ut || 0; if (a !== c) return a > c ? 'l' : 'r'; return fsHash(l) >= fsHash(r) ? 'l' : 'r'; }
function fsMerge(b, l, r, now) {
  b = b || {}; const out = {}; let conflict = false, copy = null;
  const cc = FS_CONTENT.some(k => !fsEq(l[k], r[k]) && !fsEq(l[k], b[k]) && !fsEq(r[k], b[k]));
  let base = null;
  if (cc) {
    conflict = true; const w = fsWinner(l, r), W = w === 'l' ? l : r, L = w === 'l' ? r : l;
    FS_CONTENT.forEach(k => { if (W[k] !== undefined) out[k] = W[k]; });
    if (!fsEq(FS_CONTENT.map(k => L[k]), FS_CONTENT.map(k => W[k]))) { copy = fsCopyOf(L, now); }
    FS_ORIGIN.forEach(k => { if (W[k] !== undefined) out[k] = W[k]; });
    base = W;
  } else {
    FS_CONTENT.forEach(k => { const v = fsEq(l[k], r[k]) ? l[k] : fsEq(r[k], b[k]) ? l[k] : r[k]; if (v !== undefined) out[k] = v; });
    FS_ORIGIN.forEach(k => {
      let v; if (fsEq(l[k], r[k])) v = l[k]; else if (fsEq(r[k], b[k])) v = l[k]; else if (fsEq(l[k], b[k])) v = r[k];
      else v = k === 'cv' || k === 'at' ? Math.max(l[k] || 0, r[k] || 0) : l[k];
      if (v !== undefined && v !== 0) out[k] = v;
    });
  }
  /* preferências: nunca se perdem */
  const bf = !!b.fav, lf = !!l.fav, rf = !!r.fav; const fav = lf === rf ? lf : (lf === bf ? rf : (rf === bf ? lf : (lf || rf))); if (fav) out.fav = true;
  const ms = [...new Set([].concat(l.meals || [], r.meals || []))]; /* união: marcar uma refeição nunca é desfeito por outro aparelho */
  if (ms.length) out.meals = ms;
  const pr = Object.assign({}, r.pr || {}, l.pr || {}); if (Object.keys(pr).length) out.pr = pr;
  out.ut = Math.max(l.ut || 0, r.ut || 0) || undefined; if (out.ut === undefined) delete out.ut;
  const d = fsClean(out) || (base && fsClean(base)) || fsClean(l) || r;
  return { d, copy, conflict, push: !fsEq(d, r) };
}
/* cópia determinística da versão perdedora: o mesmo conflito gera o MESMO id nos dois aparelhos, então nunca duplica ao sincronizar */
function fsCopyOf(L, now) {
  const d = {}; FS_CONTENT.forEach(k => { if (L[k] !== undefined) d[k] = L[k]; });
  d.name = String(L.name).replace(/ \(outra versão\)$/, '').slice(0, 98) + ' (outra versão)'; d.usr = true; d.at = now || L.ut || 1; d.ut = now || L.ut || 1;
  if (d.src && typeof d.src === 'object') d.src = { ...d.src };
  return { id: null, d: fsClean(d), key: fsH(JSON.stringify(FS_CONTENT.map(k => L[k] === undefined ? null : L[k]))).slice(0, 6) };
}
const fsCopyId = (id, key) => String(id).slice(0, 56) + '-v' + key;

if (typeof module !== 'undefined' && module.exports) module.exports = { FS_ID_RE, FS_MAX_REC, FS_MAX_ITEMS, FS_MAX_FOODS, FS_CONTENT, FS_ORIGIN, FS_PREF, fsClean, fsPack, fsHash, fsHashC, fsHashP, fsMerge, fsWinner, fsCopyOf, fsCopyId, fsEq, fsH };
