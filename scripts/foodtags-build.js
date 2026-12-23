/* Interpreta o catálogo UMA vez e grava assets/foodlib/tags.json (características por id original). Só lê o catálogo: nunca o altera. */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..'), ft = require('../src/foodtag-core.js'), fl = require('../src/foodlib-core.js');
function build() {
  const raw = fs.readFileSync(path.join(root, 'assets/foodlib/catalog.json'));
  const rd = fl.flReadCatalog(JSON.parse(raw)); const tags = {}, rev = {};
  rd.foods.forEach(r => { const p = ft.ftParse(r); tags[r.id] = p.a ? [p.a, p.c] : 0; if (p.rev) rev[p.rev] = (rev[p.rev] || 0) + 1; });
  return { v: ft.FT_VER, catalog: crypto.createHash('sha256').update(raw).digest('hex'), total: rd.foods.length, identified: Object.values(tags).filter(Boolean).length, review: rev, tags };
}
if (require.main === module) { const o = build(); fs.writeFileSync(path.join(root, 'assets/foodlib/tags.json'), JSON.stringify(o)); console.log(o.total, o.identified, o.review); }
module.exports = { build };
