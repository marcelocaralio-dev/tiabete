#!/usr/bin/env node
/* Prepara a publicação do catálogo nutricional (assets/foodlib/catalog.json, gerado por scripts/import-foods.js) no D1 para a atualização incremental do app.
   NÃO fala com a nuvem: só gera arquivos SQL (padrão: dist-foodlib/). Nenhum segredo é usado ou gravado.
   Uso:   node scripts/foodlib-publish.js [catalog.json] [pasta-de-saída] [--ver N] [--db nome-do-banco]
   Arquivos gerados (executar nesta ordem, na pasta worker, com "wrangler d1 execute <banco> --remote --file ../dist-foodlib/<arquivo>"):
     catalog-001.sql … catalog-NNN.sql   gravam os alimentos ESCONDIDOS (cver = 0): o app ainda não os enxerga
     catalog-promote.sql                 só depois de todos os anteriores: libera tudo de uma vez com a versão da publicação
     catalog-verify.sql                  consultas de conferência (somente leitura)
   Por que em duas fases: o app guarda a maior versão que viu. Se um lote ficasse visível antes dos outros, os lotes seguintes (mesma versão) nunca chegariam a quem já consultou.
   Repetir é seguro: a chave é o id da fonte (taco:<nº>, usda-…:<fdcId>); registro idêntico (mesmo h) não é tocado e mantém a versão antiga; só o alterado volta a ser publicado.
   A versão (--ver, padrão = "ver" do catalog.json) precisa ser MAIOR que a maior já publicada (marca em config.food_catalog_ver); senão o promote não libera nada (falha segura, e o verify mostra "pendentes > 0"). */
const fs = require('fs'), path = require('path'), core = require('../src/foodlib-core.js');
const argv = process.argv.slice(2), pos = [], opt = {};
for (let i = 0; i < argv.length; i++) { if (/^--(ver|db)$/.test(argv[i])) { opt[argv[i].slice(2)] = argv[++i]; } else pos.push(argv[i]); }
const src = pos[0] || path.join(__dirname, '..', 'assets', 'foodlib', 'catalog.json'), out = pos[1] || path.join(__dirname, '..', 'dist-foodlib'), db = opt.db || 'tiabete-licenses';
const die = m => { console.error(m); process.exit(1); };
if (!/^[\w-]{1,64}$/.test(db)) die('Nome de banco inválido para --db.');
if (!fs.existsSync(src)) die(`Catálogo não encontrado: ${src}\nGere-o antes com: node scripts/import-foods.js (veja o cabeçalho de scripts/import-foods.js para os arquivos de entrada).`);
let j; try { j = JSON.parse(fs.readFileSync(src, 'utf8')); } catch (e) { die('Catálogo ilegível (JSON inválido): ' + e.message); }
const rd = core.flReadCatalog(j); if (!rd.ok) die('Catálogo inválido: ' + rd.msg);
if (rd.foods.length !== j.foods.length) die(`${j.foods.length - rd.foods.length} registro(s) do catálogo são inválidos (id, nome ou fonte). Corrija o catálogo antes de publicar.`);
const ver = opt.ver != null ? Number(opt.ver) : rd.ver;
if (!Number.isSafeInteger(ver) || ver <= 0) die('A versão da publicação precisa ser um inteiro maior que zero (catalog.json "ver" ou --ver).');

/* validação por registro: o app descarta em silêncio o que não bater, então é melhor recusar aqui */
const ID_RE = /^[\w:.-]{1,80}$/, seen = new Set(), bad = [];
for (const r of rd.foods) {
  const why = !ID_RE.test(r.id) ? 'id fora do padrão' : seen.has(r.id) ? 'id duplicado' : r.h !== core.flHash([r.name, core.flNutSig(r)].join('#')) ? 'h não confere com nome+nutrientes' : !r.src || !r.src.ref || !r.src.ds ? 'sem fonte' : '';
  seen.add(r.id); if (why) bad.push(`${r.id}: ${why}`);
}
if (bad.length) die(`${bad.length} registro(s) reprovados na validação (primeiros: ${bad.slice(0, 5).join('; ')}). Nada foi gerado.`);

const q = s => "'" + String(s).replace(/'/g, "''") + "'", bytes = s => Buffer.byteLength(s, 'utf8');
const MAX_ROWS = 150, MAX_STMT = 60000, MAX_FILE = 400000;   /* D1 aceita ~100 KB por comando: ficamos bem abaixo */
const TAIL = '\nON CONFLICT(id) DO UPDATE SET cver=0, h=excluded.h, data=excluded.data WHERE food_catalog.h <> excluded.h;\n', HEAD = 'INSERT INTO food_catalog(id,cver,h,data) VALUES\n';
const rows = rd.foods.slice().sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0).map(r => `(${q(r.id)},0,${q(r.h)},${q(JSON.stringify(core.flPack(r)))})`);
const stmts = []; let cur = [], curB = 0;
for (const r of rows) {
  const b = bytes(r) + 2;
  if (b > MAX_STMT) die('Um registro isolado passa do limite de tamanho do comando SQL.');
  if (cur.length && (cur.length >= MAX_ROWS || curB + b > MAX_STMT)) { stmts.push(HEAD + cur.join(',\n') + TAIL); cur = []; curB = 0; }
  cur.push(r); curB += b;
}
if (cur.length) stmts.push(HEAD + cur.join(',\n') + TAIL);
const files = []; let buf = '';
for (const s of stmts) { if (buf && bytes(buf) + bytes(s) > MAX_FILE) { files.push(buf); buf = ''; } buf += s; }
if (buf) files.push(buf);

fs.mkdirSync(out, { recursive: true });
fs.readdirSync(out).filter(f => /^catalog-(\d{3}|promote|verify)\.sql$/.test(f)).forEach(f => fs.unlinkSync(path.join(out, f)));   /* só apaga arquivos gerados por este script */
const names = files.map((c, i) => { const f = 'catalog-' + String(i + 1).padStart(3, '0') + '.sql'; fs.writeFileSync(path.join(out, f), c); return f; });
/* promote: libera os escondidos (cver = 0) de uma vez, só se a versão for maior que a maior JÁ publicada (marca guardada em config.food_catalog_ver, que não se perde quando registros voltam a ficar escondidos). Senão nada muda (falha segura). */
const HW = `COALESCE((SELECT CAST(value AS INTEGER) FROM config WHERE key='food_catalog_ver'),0)`;
fs.writeFileSync(path.join(out, 'catalog-promote.sql'),
  `UPDATE food_catalog SET cver=${ver} WHERE cver=0 AND ${ver} > ${HW} AND ${ver} > (SELECT COALESCE(MAX(cver),0) FROM food_catalog);\n` +
  `INSERT INTO config(key,value) VALUES('food_catalog_ver','${ver}') ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE CAST(config.value AS INTEGER) < CAST(excluded.value AS INTEGER);\n`);
fs.writeFileSync(path.join(out, 'catalog-verify.sql'),
  `SELECT COUNT(*) AS total, SUM(cver=0) AS pendentes, MAX(cver) AS versao_publicada FROM food_catalog;\n` +
  `SELECT value AS marca_versao FROM config WHERE key='food_catalog_ver';\n` +
  `SELECT substr(id,1,instr(id,':')-1) AS fonte, COUNT(*) AS n FROM food_catalog GROUP BY 1 ORDER BY 1;\n` +
  `SELECT id, cver, substr(data,1,90) AS inicio FROM food_catalog ORDER BY id LIMIT 3;\n`);

const by = {}; rd.foods.forEach(r => { by[r.ds] = (by[r.ds] || 0) + 1; });
console.log(`${rd.foods.length} alimentos · versão ${ver} · ${stmts.length} comando(s) em ${names.length} arquivo(s) de dados + promote + verify, em ${out}`);
console.log('Por fonte (conferir com o verify): ' + Object.keys(by).sort().map(k => `${k}=${by[k]}`).join(', '));
console.log(`\nNa pasta worker, em ordem (um por vez; pare se algum falhar):`);
names.concat(['catalog-promote.sql', 'catalog-verify.sql']).forEach(f => console.log(`  npx wrangler d1 execute ${db} --remote --file ../${path.relative(path.join(__dirname, '..'), path.join(out, f)).replace(/\\/g, '/')}`));
