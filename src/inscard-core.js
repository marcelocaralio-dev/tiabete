/* ================= Card de insulina do Histórico · núcleo (sem DOM, testável em Node) =================
   Só apresentação e identificação: não muda dose, tipo (kind), horário nem cálculo.
   Cada aplicação guarda em `med` { n: nome, b: marca, r: tipo } o que se sabia QUANDO foi registrada: mudar o cadastro depois não muda o histórico.
   `med` vazio = sem identificação (nada é atribuído depois). `ctx` = contexto escolhido pela pessoa (opcional). */
const IC_CTX = { jejum: 'Jejum', cafe: 'Pré-prandial · Café da manhã', almoco: 'Pré-prandial · Almoço', lanche: 'Pré-prandial · Lanche', jantar: 'Pré-prandial · Jantar', extra: 'Dose extra' };
const IC_KIND_CTX = { fast: 'jejum', lunch: 'almoco', dinner: 'jantar', extra: 'extra' };
const IC_MARCAS = /^(lantus|basaglar|toujeo|levemir|tresiba|humalog|novorapid|fiasp|apidra)$/i;
const icNorm = s => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
const icName = r => { const n = String((r && (r.name || r.insulin)) || '').trim(); return ['insulina', 'outra insulina'].includes(icNorm(n)) ? '' : n; };
/* "Lispro (Humalog)" → Lispro + Humalog. Só separa a marca do cadastro ou uma marca conhecida; qualquer outro parêntese continua no nome. */
function icSplit(name, brand) {
  let n = String(name || '').trim(), b = String(brand || '').trim();
  const m = /^(.+?)\s*\(([^(),]+)\)$/.exec(n);
  if (m && (b ? icNorm(m[2]) === icNorm(b) : IC_MARCAS.test(m[2].trim()))) { n = m[1]; if (!b) b = m[2].trim(); }
  return { n, b };
}
const icRole = (kind, name) => { const n = icNorm(name); return /\bmix|bifasica|70\/30|\+/.test(n) ? 'mista' : /glargina|detemir|degludeca|\bnph\b|basal/.test(n) ? 'basal' : ''; };
/* fresh = registro sendo criado agora: sem nome nem vínculo, vale a ÚNICA insulina em uso daquele tipo no tratamento. */
function icIdentify(r, plan, fresh) {
  plan = plan || {};
  const all = (plan.insulin || []).concat(plan.archive || []), name = icName(r);
  let it = r.insId ? all.find(x => x.id === r.insId) : null;
  if (it && name && icNorm(it.name) !== icNorm(name)) it = null;   /* o cadastro mudou de nome: vale o que foi gravado */
  if (!it && !r.insId && name) { const m = all.filter(x => icNorm(x.name) === icNorm(name)); if (m.length === 1) it = m[0]; }
  if (it && !fresh && (!name || (it.start && r.date && r.date < it.start))) it = null;
  if (!it && !name && !r.insId && fresh && r.kind !== 'extra') {
    const role = r.kind === 'basal' ? 'basal' : 'rapida', m = (plan.insulin || []).filter(x => x.role === role && !x.paused && !x.sug && !x.end && x.name);
    if (m.length === 1) it = m[0];
  }
  const n = name || (fresh && it ? it.name : '');
  if (!n) return {};
  const s = icSplit(n, it && it.brand), o = { n: s.n }; if (s.b) o.b = s.b; if (it && it.role) o.r = it.role;
  return o;
}
function icView(r) {
  const med = r.med && r.med.n ? r.med : null, s = med ? { n: med.n, b: med.b || '' } : icSplit(icName(r), '');
  const role = (med && med.r) || icRole(r.kind, s.n);
  const basal = r.kind === 'basal' || (r.kind === 'extra' && role === 'basal');
  const type = basal ? 'Basal aplicada' : r.kind === 'extra' && (role === 'mista' || role === 'outra') ? 'Insulina aplicada' : 'Insulina rápida aplicada';
  const ctx = r.kind === 'basal' ? '' : (IC_CTX[r.ctx] ? r.ctx : IC_KIND_CTX[r.kind] || '');
  return { type, name: s.n, brand: s.b, ctx, ctxTxt: IC_CTX[ctx] || '', pending: typeof r.units !== 'number' };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { IC_CTX, icSplit, icIdentify, icView };
