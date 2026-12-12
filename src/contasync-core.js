/* ================= Conta Google: perfil e preferências sincronizados (núcleo, lógica pura) =================
   Roda no app público (escopo global) e no Worker/testes (module.exports). Sem rede, sem banco, sem tela.
   ESCOPO (lista fechada, nada além dela é aceito pelo app nem pelo servidor):
     perfil  → nome, foto, nascimento, sexo, altura, peso e histórico de peso (NADA de diabetes, tratamento, equipe ou registros)
     m:<id>  → preferências do banco local ("meta") que só mudam aparência e organização
     l:<id>  → preferências visuais guardadas no localStorage
   FORA do escopo, de propósito: glicemias, refeições, exames, registros de saúde, tipo de diabetes, insulina, bolus e razões, alertas e lembretes
   (dependem do aparelho e/ou são clínicos), PIN e segredos, licença, chaves de IA, preferências do backup no Drive, e avisos dispensados neste aparelho. */
const CPS_META = ['theme', 'ui-scale', 'ui-cfg', 'acc', 'swipe-nav', 'metrics-cfg'];
const CPS_LS = ['tb-gx', 'tb-modo', 'tb-inicio', 'tb-pnl', 'tb-mt-period', 'tb-mt-custom', 'tb-mt-cmp', 'tb-ana-open'];
const CPS_PF = ['name', 'birth', 'sex', 'height', 'weight', 'photo', 'wtHist'];
const CPS_MAX_ITEMS = 50, CPS_MAX_ROWS = 60, CPS_MAX_PREF = 16000, CPS_MAX_PERFIL = 300000, CPS_MAX_WT = 120;
/* 'perfil' (registro único) é o formato das versões anteriores: continua aceito; a versão atual sincroniza o perfil CAMPO A CAMPO (p:<campo>) para ter versão e exclusão por campo */
const CPS_ID_OK = id => typeof id === 'string' && (id === 'perfil' || (id.startsWith('p:') && CPS_PF.includes(id.slice(2))) || (id.startsWith('m:') && CPS_META.includes(id.slice(2))) || (id.startsWith('l:') && CPS_LS.includes(id.slice(2))));
const cpsH = s => { let h = 0x811c9dc5; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0') + String(s.length); };
const cpsIsoOk = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(Date.parse(d + 'T12:00:00Z'));
const cpsPhotoOk = x => typeof x === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(x) && x.length <= 250000;
const cpsNumIn = (v, a, b) => typeof v === 'number' && isFinite(v) && v >= a && v <= b;
/* perfil: só os campos do escopo; valor inválido = campo descartado (nunca "corrigido"); devolve null se não sobrar nada */
function cpsCleanPerfil(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  const o = {};
  if (typeof d.name === 'string' && d.name.trim()) o.name = d.name.trim().slice(0, 80);
  if (cpsIsoOk(d.birth)) o.birth = d.birth;
  if (d.sex === 'F' || d.sex === 'M') o.sex = d.sex;
  if (cpsNumIn(d.height, 50, 250)) o.height = Math.round(d.height * 10) / 10;
  if (cpsNumIn(d.weight, 20, 400)) o.weight = Math.round(d.weight * 10) / 10;
  if (cpsPhotoOk(d.photo)) o.photo = d.photo;
  if (Array.isArray(d.wtHist)) { const m = new Map(); d.wtHist.forEach(e => { if (e && cpsIsoOk(e.d) && cpsNumIn(e.kg, 20, 400)) m.set(e.d, Math.round(e.kg * 10) / 10); }); const w = [...m].map(([dd, kg]) => ({ d: dd, kg })).sort((a, b) => a.d < b.d ? -1 : 1).slice(-CPS_MAX_WT); if (w.length) o.wtHist = w; }
  return Object.keys(o).length ? o : null;
}
/* preferência: id válido + valor serializável pequeno. m:* guarda qualquer JSON; l:* guarda o texto exato do localStorage */
function cpsCleanPref(id, v) {
  if (!CPS_ID_OK(id) || id === 'perfil' || id.startsWith('p:')) return undefined;
  if (id.startsWith('l:')) return typeof v === 'string' && v.length <= CPS_MAX_PREF ? v : undefined;
  if (v === undefined) return undefined;
  let s; try { s = JSON.stringify(v); } catch (e) { return undefined; } if (typeof s !== 'string' || s.length > CPS_MAX_PREF) return undefined;
  return JSON.parse(s);
}
const cpsCleanField = (id, v) => { const f = id.slice(2), c = cpsCleanPerfil({ [f]: v }); return c && c[f] !== undefined ? c[f] : undefined; };
const cpsClean = (id, v) => id === 'perfil' ? cpsCleanPerfil(v) : id.startsWith('p:') ? (CPS_ID_OK(id) ? cpsCleanField(id, v) : undefined) : cpsCleanPref(id, v);
const cpsValid = (id, v) => { if (!CPS_ID_OK(id)) return false; const c = cpsClean(id, v); return c !== undefined && c !== null; };
const cpsCanon = v => v === null || typeof v !== 'object' ? JSON.stringify(v === undefined ? null : v) : Array.isArray(v) ? '[' + v.map(cpsCanon).join(',') + ']' : '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + cpsCanon(v[k])).join(',') + '}';
const cpsHash = (id, v) => cpsH(cpsCanon(v));  /* ordem das chaves não muda a impressão digital */
/* marcador de exclusão: valor "ausente" na impressão digital (diferente de "nunca preenchido", que é a falta de registro de base) */
const CPS_DEL = 'x';
const cpsHashV = (id, v) => v === undefined ? CPS_DEL : cpsHash(id, v);
/* quem vence quando duas edições partem da mesma base (concorrência): a mais recente pelo horário da edição, JÁ limitado pelo relógio do servidor
   (um relógio adiantado não domina para sempre); empate (menos de 2 s) é decidido pelo id do aparelho, igual em todos os lugares. Nunca depende só do relógio:
   o servidor atribui a revisão e guarda a versão derrotada no histórico. */
const cpsWins = (a, b) => Math.abs(a.ut - b.ut) < 2000 ? String(a.dev) > String(b.dev) : a.ut > b.ut;
const cpsUnionWt = (a, b) => { const m = new Map(); (b || []).forEach(e => m.set(e.d, e.kg)); (a || []).forEach(e => m.set(e.d, e.kg)); return [...m].map(([d, kg]) => ({ d, kg })).sort((x, y) => x.d < y.d ? -1 : 1).slice(-CPS_MAX_WT); };
/* fusão do perfil quando as duas pontas têm dados: o que o aparelho já tem prevalece; a nuvem só preenche o que falta.
   Histórico de peso: união por data (a data que existe nos dois fica com o valor local). Nunca apaga nada. */
function cpsMergePerfil(local, remote) {
  const l = cpsCleanPerfil(local) || {}, r = cpsCleanPerfil(remote) || {}, o = { ...r, ...l };
  const w = new Map(); (r.wtHist || []).forEach(e => w.set(e.d, e.kg)); (l.wtHist || []).forEach(e => w.set(e.d, e.kg));
  if (w.size) o.wtHist = [...w].map(([d, kg]) => ({ d, kg })).sort((a, b) => a.d < b.d ? -1 : 1).slice(-CPS_MAX_WT); else delete o.wtHist;
  return o;
}
/* o que o aparelho enviaria: somente ids da lista, valores válidos */
function cpsPack(map) { const out = {}; Object.keys(map || {}).forEach(id => { if (!CPS_ID_OK(id)) return; const c = cpsClean(id, map[id]); if (c !== undefined && c !== null) out[id] = c; }); return out; }

if (typeof module !== 'undefined' && module.exports) module.exports = { CPS_PF, CPS_DEL, cpsHashV, cpsWins, cpsUnionWt, cpsCleanField, CPS_META, CPS_LS, CPS_MAX_ITEMS, CPS_MAX_ROWS, CPS_MAX_PERFIL, CPS_MAX_PREF, CPS_ID_OK, cpsH, cpsClean, cpsCleanPerfil, cpsCleanPref, cpsValid, cpsHash, cpsMergePerfil, cpsPack };
