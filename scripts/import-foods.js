#!/usr/bin/env node
/* Importador da biblioteca nutricional do GLUXO (TACO + USDA FoodData Central). Roda no computador de desenvolvimento, NUNCA no aparelho.
   Gera assets/foodlib/catalog.json, que o "npm run build:web" copia para o app; o app o instala no banco local em segundo plano.

   Uso:   node scripts/import-foods.js [--in data/foods] [--out assets/foodlib/catalog.json] [--ver AAAAMMDD]
   Entrada (pasta --in; descompacte os .zip antes):
     TACO   (4ª edição ampliada e revisada)  nome contendo "taco", .csv (exportado da planilha oficial) ou .json
     USDA   Foundation Foods  .json com "foundation" no nome  (FoodData_Central_foundation_food_json_*.json)
            SR Legacy         .json com "sr" e "legacy" no nome (FoodData_Central_sr_legacy_food_json_*.json)
            FNDDS (opcional)  .json com "fndds" ou "survey" no nome; só categorias de alimentos naturais e preparações entram
   Base de produtos industrializados (Branded) é recusada. A TBCA não é lida nesta etapa.
   Bases grandes: NODE_OPTIONS=--max-old-space-size=4096 node scripts/import-foods.js
   Reexecutar com bases novas é seguro: o id de cada alimento vem da fonte (taco:<nº>, usda:<fdcId>), então nada duplica. */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), fl = require(path.join(root, 'src', 'foodlib-core.js'));
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const inDir = path.resolve(root, arg('in', 'data/foods')), outFile = path.resolve(root, arg('out', 'assets/foodlib/catalog.json'));
const d = new Date(), ver = parseInt(arg('ver', '' + (d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate())), 10), now = Date.now();
if (!fs.existsSync(inDir)) { console.error(`Pasta de entrada não encontrada: ${inDir}\nColoque ali os arquivos da TACO e do USDA (veja o cabeçalho deste script).`); process.exit(1); }
/* UTF-8 (com ou sem BOM); se o arquivo não for UTF-8 válido (planilha exportada do Excel em Windows-1252/Latin-1), decodifica como Windows-1252 para não corromper acentos dos cabeçalhos e nomes */
const readText = p => { const b = fs.readFileSync(p); try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { return new TextDecoder('windows-1252').decode(b); } };
const files = fs.readdirSync(inDir).filter(f => /\.(csv|json)$/i.test(f)).sort();
let all = []; const rep = { arquivos: [], ignorados: [], puladosUsda: {}, semId: 0 };
for (const f of files) {
  const p = path.join(inDir, f), n = f.toLowerCase(); let r = null;
  try {
    if (/taco/.test(n)) { r = fl.flParseTaco(readText(p), { ts: now }); rep.tacoPulados = r.skipped || {}; if (!r.records.length) { console.error(`${f}: nenhum alimento TACO reconhecido (pulados: ${JSON.stringify(r.skipped || {})}). Confira cabeçalhos, delimitador e codificação.`); process.exit(1); } }
    else if (/\.json$/.test(n) && /foundation|legacy|\bsr\b|sr_|fndds|survey|usda|fooddata/.test(n)) {
      const ds = /foundation/.test(n) ? 'usda-foundation' : /legacy|\bsr\b|sr_/.test(n) ? 'usda-sr' : /fndds|survey/.test(n) ? 'usda-fndds' : '';
      r = fl.flParseUsda(fs.readFileSync(p, 'utf8'), { ts: now, ds });
    } else { rep.ignorados.push(f); continue; }
  } catch (e) { console.error(`Erro ao ler ${f}: ${e.message}`); process.exit(1); }
  if (r.rejected) { console.error(`${f}: ${r.rejected}`); process.exit(1); }
  rep.arquivos.push({ arquivo: f, lidos: r.records.length }); Object.keys(r.skipped || {}).forEach(k => { if (!/taco/.test(n)) rep.puladosUsda[k] = (rep.puladosUsda[k] || 0) + r.skipped[k]; });
  all = all.concat(r.records);
}
if (!all.length) { console.error('Nenhum alimento importado. Confira os nomes e formatos dos arquivos.'); process.exit(1); }
const dd = fl.flDedupe(all), recs = dd.records.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
fs.mkdirSync(path.dirname(outFile), { recursive: true });
const cat = fl.flCatalog(recs, { ver, builtAt: now });
fs.writeFileSync(outFile, JSON.stringify(cat));
console.log(`Biblioteca gerada: ${path.relative(root, outFile)} (${Math.round(fs.statSync(outFile).size / 1024)} KB), versão ${ver}`);
console.log(`Lidos: ${all.length} · gravados: ${recs.length} · duplicados removidos: id ${dd.removed.id}, mesmo registro USDA ${dd.removed.ndb}, mesmo nome/valores ${dd.removed.nome}`);
console.log(`Incompletos (falta carboidrato, fibra, proteína, gordura ou caloria): ${cat.incompletos} · fora da busca do bolus (sem carboidrato/fibra ou inválidos): ${cat.inutilizaveis}`);
Object.keys(cat.fontes).forEach(k => console.log(`  ${k}: ${cat.fontes[k].n}`));
if (Object.keys(rep.puladosUsda).length) console.log('USDA não importado (industrializado/categoria fora do escopo): ' + JSON.stringify(rep.puladosUsda));
if (rep.tacoPulados) console.log('TACO descartado: ' + (rep.tacoPulados.semId || 0) + ' sem número de alimento válido, ' + (rep.tacoPulados.semNome || 0) + ' sem descrição (linhas de unidade/rodapé incluídas)');
if (rep.ignorados.length) console.log('Arquivos ignorados: ' + rep.ignorados.join(', '));
