/* Teste do build PÚBLICO: lê www/index.html (gerado por "node scripts/build-web.js --public") e procura símbolos e textos proibidos de config/build-publico.json.
   Uso: node tests/publico-simbolos.js [--informativo]   (informativo: só lista, não falha; usado enquanto a retirada ainda está em andamento) */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), ARQ = (process.argv.find(a => a.startsWith('--arquivo=')) || '').slice(10) || path.join(root, 'www', 'index.html'), html = fs.readFileSync(ARQ, 'utf8'), cfg = JSON.parse(fs.readFileSync(path.join(root, 'config', 'build-publico.json'), 'utf8')).proibidos;
if (!/window\.GLUXO_VERSAO = "publica"/.test(html)) { console.error('www/index.html não é um build público (rode: node scripts/build-web.js --public).'); process.exit(2); }
const ach = [];
try { if (fs.existsSync(path.join(root, '.publico-fonte.js'))) new (require('vm').Script)(require('fs').readFileSync(path.join(root, '.publico-fonte.js'), 'utf8')); } catch (e) { if (e instanceof SyntaxError) ach.push(['ERRO DE SINTAXE no pacote público', e.message, 1]); }
const semComentarios = html.replace(/\/\*[\s\S]*?\*\//g, '').replace(/module\.exports\s*=\s*\{[\s\S]*?\};/g, '').replace(/typeof\s+[\w$]+\s*===?\s*'(?:function|undefined)'/g, 'false');   /* exportações de módulo (inativas no navegador) e guardas typeof não são chamadas */   /* comentários não executam */
const definido = s => new RegExp('(?:^|[;}{\\s])(?:async\\s+)?function\\s+' + s.replace(/\$/g, '\\$') + '\\b|(?:^|[;}{\\s])(?:const|let|var)\\s+' + s.replace(/\$/g, '\\$') + '\\s*=', 'm').test(semComentarios);   /* redefinido por substituto neutro */
/* Referências soltas: símbolos removidos do pacote público que ainda são chamados por código que ficou. */
try { JSON.parse(fs.readFileSync(path.join(root, '.publico-removidos.json'), 'utf8')).forEach(s => { if (definido(s)) return; const n = (semComentarios.match(new RegExp('(?<![\\w$.])' + s.replace(/\$/g, '\\$') + '(?![\\w$])', 'g')) || []).length; if (n) ach.push(['referência solta a símbolo removido', s, n]); }); } catch (e) { console.log('(sem .publico-removidos.json: rode o build público antes)'); }
cfg.simbolos.forEach(s => { const n = (html.match(new RegExp('(?<![\\w$.])' + s.replace(/\$/g, '\\$') + '(?![\\w$])', 'g')) || []).length; if (n) ach.push(['símbolo', s, n]); });
cfg.textos.forEach(s => { const n = semComentarios.split(s).length - 1; if (n) ach.push(['texto', s, n]); });
ach.forEach(a => console.log(a[0] + ' proibido presente: ' + a[1] + ' (' + a[2] + ')'));
console.log(ach.length ? ach.length + ' item(ns) proibido(s) ainda no pacote público.' : 'OK: nenhum símbolo ou texto proibido no pacote público.');
process.exit(ach.length && !process.argv.includes('--informativo') ? 1 : 0);
