/* Aplica a camada de apresentação ao catálogo (assets/foodlib/catalog.json), SEM reimportar as fontes.
   USDA: nomes curados em scripts/data/nomes-usda.tsv (chave, nome, preparo, R = revisar). TACO: reordenação por regras.
   Preserva id, hash (h), valores, porções, fonte e nome original (on). Idempotente. Uso: node scripts/foodname-apply.js [--relatorio] */
const fs = require('fs'), path = require('path');
const F = path.join(__dirname, '..', 'assets', 'foodlib', 'catalog.json'), fn = require('../src/foodname-core.js'), key = require('./foodname-key.js');
const T = new Map(fs.readFileSync(path.join(__dirname, 'data', 'nomes-usda.tsv'), 'utf8').split('\n').filter(Boolean).map(l => { const p = l.split('\t'); return [p[0], { name: p[1], prep: (p[2] || '').trim(), rev: (p[3] || '').trim() === 'R' }]; }));
const j = JSON.parse(fs.readFileSync(F, 'utf8')), st = {};
j.foods.forEach(o => {
  if (!o.on) o.on = o.name;
  const s = st[o.ds] || (st[o.ds] = { total: 0, curado: 0, mudou: 0, preparo: 0, revisar: 0, pendente: 0 }); s.total++;
  let name = o.name, prep = o.prep || '', rev = !!o.nr, ok = false;
  if (o.ds === 'taco') { name = (T.get(o.id) && T.get(o.id).name) || fn.fnTacoName(o.desc || o.on); prep = fn.fnPrepOf(name); rev = false; ok = true; }
  else { const t = T.get(key(o.on)); if (t && t.name) { name = fn.fnPolish(t.name); prep = fn.FN_PREPS[t.prep] ? t.prep : ''; rev = t.rev; ok = true; } }
  if (ok) { s.curado++; o.nv = fn.FN_VER; delete o.ol; } else { s.pendente++; o.nv = fn.FN_VER; prep = fn.fnPrepOf(name); rev = true; }
  /* nunca dois preparos no mesmo nome: sem certeza de qual foi, fica "preparado" sem categoria */
  const P = '(assad|grelhad|frit|cozid|refogad|ensopad)([oa])s?', mix = new RegExp(P + '(?:\\/| ou )' + P, 'i');
  if (mix.test(name)) { name = name.replace(mix, (m, a, g) => 'preparad' + g); prep = ''; }
  o.name = name.slice(0, 120); if (fn.fnKey(o.name) !== fn.fnKey(o.on)) s.mudou++;
  if (prep) { o.prep = prep; s.preparo++; } else delete o.prep;
  const car = fn.fnCarOf(o.name); if (car.length) o.car = car; else delete o.car;
  /* sinônimos herdados que trocam o preparo ("frito cru", vindo de "from raw") ou chamam de milanesa o que teve o empanado retirado são descartados */
  const syn = [...new Set((o.syn || []).concat(fn.fnSynOf(o.name)))].filter(x => !/ (frito|assado) cru$/.test(x) && !(x === 'à milanesa' && /empanado retirado/.test(o.name))).slice(0, 6); if (syn.length) o.syn = syn; else delete o.syn;
  if (rev) { o.nr = 1; s.revisar++; } else delete o.nr;
});
const before = fs.readFileSync(F, 'utf8'); j.nameVer = fn.FN_VER; j.revisao = j.foods.filter(o => o.nr).length; j.traduzidos = j.foods.filter(o => o.ds !== 'taco' && !o.nr).length;
if (JSON.stringify(j) !== before) { j.ver = (j.ver || 1) + 1; fs.writeFileSync(F, JSON.stringify(j)); }
console.log(JSON.stringify({ ver: j.ver, n: j.foods.length, fontes: st }, null, 1));
