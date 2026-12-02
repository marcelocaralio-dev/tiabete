/* Etapa 4: aplica a normalização central de nomes ao catálogo já importado (assets/foodlib/catalog.json), SEM reimportar as fontes.
   Idempotente: preserva id, hash (h), valores nutricionais e nome original (on). Só acrescenta/atualiza name, on, ol, nv, nr.
   Uso: node scripts/foodname-apply.js */
const fs = require('fs'), path = require('path');
const F = path.join(__dirname, '..', 'assets', 'foodlib', 'catalog.json'), core = require('../src/foodlib-core.js'), fn = require('../src/foodname-core.js');
const j = JSON.parse(fs.readFileSync(F, 'utf8')); const st = { pt: 0, tr: 0, rev: 0 };
j.foods.forEach(o => { if (!o.on) o.on = o.name; o.nv = 0; /* recalcula sempre: regras novas valem para tudo */ core.flNormRec(o); const r = fn.fnNormalize(o.on, { ds: o.ds }); st[r.st]++; if (o.ol === 'pt') delete o.ol; });
if (!j.nameVer || j.nameVer < fn.FN_VER) { j.ver = (j.ver || 1) + 1; j.nameVer = fn.FN_VER; }
j.revisao = j.foods.filter(o => o.nr).length; j.traduzidos = st.tr;
fs.writeFileSync(F, JSON.stringify(j)); console.log(JSON.stringify({ ver: j.ver, n: j.foods.length, ...st }));
