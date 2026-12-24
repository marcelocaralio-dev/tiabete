/* ================= Catálogo de insulinas (Brasil) · dados e regras puras, sem DOM =================
   Para atualizar: edite só INSC_CAT. Campos: b = nome comercial, i = princípio ativo, t = tipo, f = fabricante ('' = não confirmado),
   c = concentrações, p = apresentações ([] = não confirmada: a tela oferece os formatos comuns e a digitação), n = aviso opcional.
   É apoio ao cadastro: nada daqui entra no tratamento sem a pessoa escolher. Levantamento: dez/2026 (Anvisa, bulas e fabricantes). */
const insCadP = (b, i, t, f, c, p, n) => ({ b, i, t, f, c, p, n: n || '' });
const INSC_CAT = [
  insCadP('Lantus', 'Glargina', 'basal', 'Sanofi', ['U-100'], ['SoloStar', 'Refil (carpule)', 'Frasco']),
  insCadP('Basaglar', 'Glargina', 'basal', 'Eli Lilly', ['U-100'], ['KwikPen', 'Refil (carpule)']),
  insCadP('Glargilin', 'Glargina', 'basal', 'Biomm', ['U-100'], ['Caneta UnoPen', 'Refil (carpule)', 'Frasco']),
  insCadP('Glatus', 'Glargina', 'basal', 'Aspen', ['U-100'], []),
  insCadP('Semglee', 'Glargina', 'basal', 'Mylan', ['U-100'], []),
  insCadP('Veluxus', 'Glargina', 'basal', 'Medley', ['U-100'], []),
  insCadP('Toujeo', 'Glargina', 'basal', 'Sanofi', ['U-300'], ['SoloStar']),
  insCadP('Tresiba', 'Degludeca', 'basal', 'Novo Nordisk', ['U-100'], ['FlexTouch', 'Penfill']),
  insCadP('Awiqli', 'Icodeca', 'basal', 'Novo Nordisk', ['U-700'], ['Caneta pré-preenchida'], 'Aprovada pela Anvisa (semanal); confira a disponibilidade'),
  insCadP('Levemir', 'Detemir', 'basal', 'Novo Nordisk', ['U-100'], ['FlexPen'], 'Descontinuada no Brasil'),
  insCadP('Humulin N', 'NPH', 'basal', 'Eli Lilly', ['U-100'], ['KwikPen', 'Refil (carpule)', 'Frasco']),
  insCadP('Novolin N', 'NPH', 'basal', 'Novo Nordisk', ['U-100'], ['FlexPen', 'Penfill', 'Frasco']),
  insCadP('Insunorm N', 'NPH', 'basal', '', ['U-100'], []),
  insCadP('Wosulin N', 'NPH', 'basal', '', ['U-100'], []),
  insCadP('Humalog', 'Lispro', 'rapida', 'Eli Lilly', ['U-100'], ['KwikPen', 'Refil (carpule)', 'Frasco']),
  insCadP('Admelog', 'Lispro', 'rapida', 'Sanofi', ['U-100'], []),
  insCadP('NovoRapid', 'Asparte', 'rapida', 'Novo Nordisk', ['U-100'], ['FlexPen', 'Penfill', 'Frasco']),
  insCadP('Fiasp', 'Asparte', 'rapida', 'Novo Nordisk', ['U-100'], ['FlexTouch', 'Penfill', 'Frasco']),
  insCadP('BioRapi', 'Asparte', 'rapida', 'Biomm', ['U-100'], [], 'Aprovada recentemente; confira a disponibilidade'),
  insCadP('Apidra', 'Glulisina', 'rapida', 'Sanofi', ['U-100'], ['SoloStar', 'Refil (carpule)', 'Frasco']),
  insCadP('Humulin R', 'Regular', 'rapida', 'Eli Lilly', ['U-100'], ['Refil (carpule)', 'Frasco']),
  insCadP('Novolin R', 'Regular', 'rapida', 'Novo Nordisk', ['U-100'], ['FlexPen', 'Penfill', 'Frasco']),
  insCadP('Insunorm R', 'Regular', 'rapida', '', ['U-100'], []),
  insCadP('Wosulin R', 'Regular', 'rapida', '', ['U-100'], []),
  insCadP('Gansulin R', 'Regular', 'rapida', '', ['U-100'], []),
  insCadP('Insuliv R', 'Regular', 'rapida', 'Biocon', ['U-100'], []),
  insCadP('Afrezza', 'Insulina humana inalável', 'rapida', 'Biomm', [], ['Refil para inalação'], 'Via inalatória: doses em refis de 4, 8 ou 12 U')
];
const INSC_ING = { basal: ['Glargina', 'Degludeca', 'Detemir', 'NPH', 'Icodeca'], rapida: ['Lispro', 'Asparte', 'Glulisina', 'Regular', 'Insulina humana inalável'] };
const INSC_PRES = ['Caneta pré-preenchida', 'Refil (carpule)', 'Frasco'];
const INSC_CONC = ['U-100', 'U-200', 'U-300'];
const insCadNorm = s => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
const insCadProduct = b => INSC_CAT.find(x => insCadNorm(x.b) === insCadNorm(b)) || null;
/* Opções de um campo, sempre compatíveis com o que já foi escolhido (it = item do tratamento). */
function insCadOptions(field, it) {
  const t = INSC_ING[it.role] ? it.role : '', pr = insCadProduct(it.brand);
  const manualOnly = it.role === 'mista' || it.role === 'outra';
  const byType = INSC_CAT.filter(x => !t || x.t === t);
  const byIng = byType.filter(x => !it.ingredient || insCadNorm(x.i) === insCadNorm(it.ingredient));
  /* Pré-misturada e "outra" não têm catálogo validado aqui: não sugerir basal/rápida por aproximação. */
  if (manualOnly && ['ingredient', 'brand', 'maker'].includes(field)) return [];
  if (field === 'ingredient') return (t ? INSC_ING[t] : INSC_ING.basal.concat(INSC_ING.rapida)).map(v => ({ v, s: '' }));
  if (field === 'brand') return byIng.map(x => ({ v: x.b, s: [x.i, x.f, x.n].filter(Boolean).join(' · ') }));
  if (field === 'pres') return (pr && pr.p.length ? pr.p : INSC_PRES).map(v => ({ v, s: pr && pr.p.length ? '' : 'formato comum: confira na embalagem' }));
  if (field === 'conc') return (pr && pr.c.length ? pr.c : INSC_CONC).map(v => ({ v, s: '' }));
  if (field === 'maker') { /* só quem faz o produto escolhido; sem produto, quem faz o princípio ativo; marca própria não tem sugestão */
    const l = pr ? [pr.f] : it.brand ? [] : it.ingredient ? byIng.map(x => x.f) : byType.map(x => x.f);
    return [...new Set(l.filter(Boolean))].sort().map(v => ({ v, s: '' }));
  }
  return [];
}
/* nomes que o app pode trocar pelo nome comercial (os demais, como "Insulina rápida · café", são da pessoa e ficam) */
const INSC_GENERIC = ['', 'insulina', 'insulina basal', 'insulina rapida',
  /* nomes agrupados da lista antiga do app: só são trocados quando a pessoa confirma os campos */
  'glargina u100 (lantus, basaglar)', 'glargina u300 (toujeo)', 'detemir (levemir)', 'degludeca (tresiba)', 'lispro (humalog)', 'nph (humulin n, novolin n)', 'regular (humulin r, novolin r)', 'asparte (novorapid, fiasp)', 'glulisina (apidra)'];
/* Aplica a escolha de um campo, limpando o que ficou incompatível e preenchendo o que o catálogo sabe. Muda `it`; não toca em dose nem horários. */
function insCadApply(it, field, value) {
  const v = String(value || '').trim().slice(0, 80), auto = INSC_GENERIC.includes(insCadNorm(it.name)) || [it.brand, it.ingredient].some(x => x && insCadNorm(x) === insCadNorm(it.name));
  if (insCadNorm(it[field]) === insCadNorm(v)) return false;
  const clear = keys => keys.forEach(k => { it[k] = ''; });
  if (field === 'role') {
    it.role = v;
    const pr = insCadProduct(it.brand);
    if (v === 'mista' || v === 'outra') {
      /* Só apagar dados de catálogo comprovadamente incompatíveis; preservar identificação manual. */
      if (pr) clear(['ingredient', 'brand', 'pres', 'conc', 'maker']);
    } else {
      const other = INSC_ING[v === 'basal' ? 'rapida' : 'basal'] || [];
      if (pr ? pr.t !== v : other.some(x => insCadNorm(x) === insCadNorm(it.ingredient))) clear(['ingredient', 'brand', 'pres', 'conc', 'maker']);
    }
  }
  else if (field === 'ingredient') {
    const had = !!it.ingredient, pr = insCadProduct(it.brand); it.ingredient = v;
    /* marca própria digitada antes do princípio ativo fica; só sai o que é comprovadamente de outro princípio */
    if (it.brand) { if (pr ? insCadNorm(pr.i) !== insCadNorm(v) : had) clear(['brand', 'pres', 'conc', 'maker']); }
    else if (v && INSC_CAT.some(x => x.f === it.maker) && !INSC_CAT.some(x => x.f === it.maker && insCadNorm(x.i) === insCadNorm(v))) clear(['maker']);
  }
  else if (field === 'brand') {
    const old = insCadProduct(it.brand), pr = insCadProduct(v), had = !!it.brand; it.brand = pr ? pr.b : v;
    /* valor que veio do produto anterior (e não serve ao novo) sai; o que continua compatível fica */
    const deOld = (k, list) => old && list.length === 1 && it[k] === list[0];
    if (pr) {
      it.ingredient = pr.i; it.role = pr.t;
      if (pr.f) it.maker = pr.f; else if (had) it.maker = '';
      if (!pr.c.includes(it.conc)) it.conc = pr.c.length === 1 ? pr.c[0] : '';
      if (!(pr.p.length ? pr.p.includes(it.pres) : INSC_PRES.includes(it.pres))) it.pres = pr.p.length === 1 ? pr.p[0] : '';
    } else if (old) {
      if (it.maker === old.f) it.maker = '';
      if (deOld('conc', old.c)) it.conc = '';
      if (old.p.includes(it.pres) && !INSC_PRES.includes(it.pres)) it.pres = '';
    }
  } else it[field] = v;
  if (auto) { const n = it.brand || it.ingredient || ''; if (n) it.name = n.slice(0, 80); }
  return true;
}
if (typeof module !== 'undefined' && module.exports) module.exports = { INSC_CAT, INSC_ING, insCadProduct, insCadOptions, insCadApply };
