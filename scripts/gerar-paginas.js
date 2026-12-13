#!/usr/bin/env node
// Gera worker/src/privacidade-texto.js a partir de PRIVACY.md (fonte única da política publicada em /privacidade). Rode depois de editar PRIVACY.md.
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/https:\/\/[^\s<]+[^\s<.,)]/g, u => `<a href="${u}">${u}</a>`);
function md(src) {
  let out = '', list = false, rows = [];
  const flush = () => {
    if (list) { out += '</ul>'; list = false; }
    if (rows.length) { const cells = r => r.slice(1, -1).split('|').map(c => inline(c.trim())); out += '<table><tr>' + cells(rows[0]).map(c => `<th>${c}</th>`).join('') + '</tr>' + rows.slice(2).map(r => '<tr>' + cells(r).map(c => `<td>${c}</td>`).join('') + '</tr>').join('') + '</table>'; rows = []; }
  };
  for (const line of src.split('\n')) {
    let m;
    if (line.startsWith('|')) { if (list) flush(); rows.push(line.trim()); continue; }
    if (m = /^- (.*)/.exec(line)) { if (rows.length) flush(); if (!list) { out += '<ul>'; list = true; } out += `<li>${inline(m[1])}</li>`; continue; }
    flush();
    if (m = /^(#{1,3}) (.*)/.exec(line)) out += `<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`;
    else if (line.trim()) out += `<p>${inline(line)}</p>`;
  }
  flush(); return out;
}
const conteudo = () => '// GERADO por scripts/gerar-paginas.js a partir de PRIVACY.md. Não edite.\nexport const PRIVACY_HTML = ' + JSON.stringify(md(fs.readFileSync(path.join(root, 'PRIVACY.md'), 'utf8'))) + ';\n';
const saida = path.join(root, 'worker', 'src', 'privacidade-texto.js');
if (require.main === module) { fs.writeFileSync(saida, conteudo()); console.log('worker/src/privacidade-texto.js gerado.'); }
module.exports = { conteudo, saida };
