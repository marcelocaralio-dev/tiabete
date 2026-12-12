/* Prova de que o build OFICIAL não mudou: gera o www oficial, tira só os marcadores /* @clinico:... *\/ e compara o hash (sem a data de compilação) com a linha de base da Etapa 2 (main 0e1db2a).
   Uso: node tests/oficial-igual.js */
const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto');
/* Linhas de base do build da main 0e1db2a: com @fontsource instalado (CI, npm ci) e sem ele (link das fontes do Google mantido). Ambas medidas no build da própria main. */
const BASES = ['cbac8731d7325591d6c657cc95f73ec681853c5e5180768d4e58ab0a0a3b351b', '9b0af512ae604af20a2c1de9ec83f6738620567e18fc9e521ab4a7fc59860c1c'];
const root = path.join(__dirname, '..'); cp.execSync('node scripts/build-web.js', { cwd: root, stdio: 'ignore', env: Object.assign({}, process.env, { GLUXO_PUBLICO: '' }) });
const h = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8').replace(/\$\{''\/\* @publico:[^*]*\*\/\}/g, '').replace(/\$\{\/\* @clinico:(inicio|fim) \*\/''\}/g, '').replace(/^\/\* @clinico:(inicio|fim) \*\/\n/gm, '').replace(/\/\* @(clinico:(inicio|fim)|publico:)[^*]*\*\//g, '').replace(/\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/g, 'DATA');
const got = crypto.createHash('sha256').update(h).digest('hex');
console.log(BASES.includes(got) ? 'OK: build oficial idêntico à linha de base (marcadores ignorados).' : 'DIFERENTE do build oficial de referência: ' + got);
process.exit(BASES.includes(got) ? 0 : 1);
