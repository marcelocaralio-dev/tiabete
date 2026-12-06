/* Regressão: textos comuns não recebem truncamento global de duas linhas. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const readmore = fs.readFileSync('src/readmore.js', 'utf8');
const reports = fs.readFileSync('src/relatorios.js', 'utf8');
const css = fs.readFileSync('src/relatorios.css', 'utf8');
assert.match(readmore, /const CAND = '\[data-readmore\], \.rm-auto'/);
assert.doesNotMatch(readmore, /const CAND = '\.hint, p\.dim'/);
assert.match(readmore, /el\.style\.maxHeight = lh \* 2 \+ 'px'/);
assert.match(reports, /class=\"card rp-hero rp-intro\"/);
assert.match(css, /\.rp-hero\.rp-intro\{flex-direction:column;align-items:flex-start/);
assert.match(css, /\.rp-hero\.rp-intro>p\{width:100%;max-width:100%/);
console.log('test84 OK (6 verificações de escopo do Ler mais e layout do cabeçalho de Relatórios)');
