/* Interpreta o catálogo UMA vez e grava assets/foodlib/tags.json (características por id original). Só lê o catálogo: nunca o altera. */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..'), ft = require('../src/foodtag-core.js'), fl = require('../src/foodlib-core.js');
function build() {
  const raw = fs.readFileSync(path.join(root, 'assets/foodlib/catalog.json'));
  const rd = fl.flReadCatalog(JSON.parse(raw)); const tags = {}, rev = {}, status = {};
  rd.foods.forEach(r => { const p = ft.ftParse(r); tags[r.id] = p.a ? [p.a, p.c, p.st] : 0; status[p.st] = (status[p.st] || 0) + 1; if (p.rev) rev[p.rev] = (rev[p.rev] || 0) + 1; });
  return { v: ft.FT_VER, catalog: crypto.createHash('sha256').update(raw).digest('hex'), total: rd.foods.length, identified: Object.values(tags).filter(Boolean).length, status, review: rev, tags };
}
/* revisão de qualidade (node scripts/foodtags-build.js --relatorio): não grava nada */
const EN = /\b(with|and|raw|cooked|fried|baked|broiled|beef|chicken|pork|sauce|from|breast|skin|coated|nfs|ns as to)\b|usda-|c[oó]d\./i;
function quality() {
  const F = fl.flReadCatalog(JSON.parse(fs.readFileSync(path.join(root, 'assets/foodlib/catalog.json')))).foods;
  const all = F.map(r => ({ r, p: ft.ftParse(r) }));
  const contra = all.filter(x => { const d = String(x.r.desc || '').toLowerCase().replace(/[^a-z0-9]+/g, ' '); return (/\bwith salt\b/.test(d) && /\bwithout salt\b/.test(d)) || (/\bcom sal\b/.test(d) && /\bsem sal\b/.test(d)); });
  /* suspeita: o nome em português e a descrição original dizem coisas diferentes sobre a mesma característica */
  const susp = all.filter(x => { if (!x.p.a || !/^usda/.test(x.r.ds)) return false; const n = ft.ftParsePt(x.r.name); return !!n && ['preparo', 'cob', 'pele', 'osso'].some(k => n.c[k] && x.p.c[k] && n.c[k] !== x.p.c[k] && !(k === 'cob' && n.c[k] === 'milanesa') && !(k === 'preparo' && x.p.c[k] === 'espeto' && n.c[k] === 'assado')); });
  const tecnicos = all.filter(x => EN.test(ft.ftShow(x.r.name)));
  const manual = all.filter(x => ['parcial', 'ambiguo'].includes(x.p.st) || (x.p.st === 'nao'));
  return { all, contra, susp, tecnicos, manual };
}
if (require.main === module && process.argv[2] === '--relatorio') {
  const o = build(), q = quality(), ex = x => `- ${x.r.desc} → ${ft.ftShow(x.r.name)} [${x.p.a || 'sem alimento principal'} · ${x.p.st}] ${JSON.stringify(x.p.c)} (${x.r.id})`;
  const pick = (t, f) => `\n### ${t}\n` + q.all.filter(f).filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 5)) === 0).slice(0, 5).map(ex).join('\n');
  console.log(JSON.stringify({ total: o.total, identificados: o.identified, semIdentificacao: o.total - o.identified, situacao: o.status, suspeitas: q.susp.length, contraditorios: q.contra.length, nomesTecnicos: q.tecnicos.length, revisaoManual: q.manual.length }));
  console.log(pick('Simples', x => x.p.st === 'seguro'), pick('Carnes e aves', x => ['frango', 'carne-bovina', 'carne-suina', 'peru'].includes(x.p.a)), pick('Peixes', x => x.p.a === 'peixe'), pick('Empanados', x => x.p.c.cob === 'empanado'), pick('Enfarinhados', x => x.p.c.cob === 'enfarinhado'), pick('Assados', x => x.p.c.preparo === 'assado'), pick('Fritos', x => x.p.c.preparo === 'frito'), pick('Cozidos', x => x.p.c.preparo === 'cozido'), pick('Pratos compostos', x => x.p.st === 'composto'), pick('Ambíguos', x => x.p.st === 'ambiguo'), pick('Brasileiros (TACO)', x => x.r.ds === 'taco'), pick('Industrializados', x => ['doce', 'barra-cereal', 'batata-chips', 'pudim', 'molho-salada', 'salsicha'].includes(x.p.a)));
  console.log('\n### Registros pessoais (interpretados só pelo nome)\n' + ['Arroz branco cozido', 'Peito de frango frito', 'Arroz com feijão', 'Macarrão Bonsabor', 'Ovo mexido', 'Shake do café'].map(n => { const p = ft.ftParse({ name: n }); return `- ${n} [${p.a || 'sem alimento principal'} · ${p.st}] ${JSON.stringify(p.c)}`; }).join('\n'));
  console.log('\n### Suspeitas\n' + q.susp.map(ex).join('\n') + '\n\n### Nomes com termo técnico ou inglês\n' + q.tecnicos.map(ex).join('\n'));
}
else if (require.main === module) { const o = build(); fs.writeFileSync(path.join(root, 'assets/foodlib/tags.json'), JSON.stringify(o)); console.log(o.total, o.identified, o.status); }
module.exports = { build, quality };
