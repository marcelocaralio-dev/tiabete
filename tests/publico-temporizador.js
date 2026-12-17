/* Build PÚBLICO: o temporizador do protocolo de hipoglicemia foi REMOVIDO junto com o protocolo (único ponto de entrada era o diálogo de orientação, que não existe mais).
   Este teste agora garante a ausência do temporizador e de qualquer cronômetro clínico; o comportamento antigo deixou de se aplicar. */
const fs = require('fs'), path = require('path');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
if (!/window\.GLUXO_VERSAO = "publica"/.test(HTML)) { console.error('www não é build público'); process.exit(2); }
const code = HTML.replace(/\/\*[\s\S]*?\*\//g, '');
let f = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); if (!c) f++; };
ok(!/pubTmr|data-tmr=|pub-tmr/.test(code), 'sem temporizador do protocolo no pacote público');
ok(!/Ativar temporizador/.test(code), 'sem controle "Ativar temporizador"');
ok(!/hypoProtoDialog|hypoProtoBody/.test(code), 'sem diálogo de protocolo que hospedava o temporizador');
process.exit(f ? 1 : 0);
