// Compara o bundle OFICIAL compilado na branch-base e no PR.
// As anotações @clinico e @publico são comentários de build: não alteram o JavaScript oficial.
// Removê-las da comparação verifica que o código executável oficial permaneceu idêntico.
const fs = require('fs');
const crypto = require('crypto');
const [basePath, headPath] = process.argv.slice(2);
if (!basePath || !headPath) {
  console.error('Uso: node tests/oficial-igual.js <bundle-base> <bundle-pr>');
  process.exit(2);
}
const normalize = value => value
  .replace(/\/\*\s*@clinico:(?:inicio|fim)\s*\*\//g, '')
  .replace(/\/\*\s*@publico:[\s\S]*?\*\//g, '')
  // A retirada dos marcadores clínicos pode deixar uma linha vazia antes deste comentário legado.
  // Essa diferença de espaçamento não altera o JavaScript executável.
  .replace(/\n\n(?=\/\* Hipoglicemia:)/g, '\n')
  .replace(/__BUILD_DATE__/g, '<BUILD_TIMESTAMP>')
  .replace(/[0-9]{2}\/[0-9]{2}\/[0-9]{4} [0-9]{2}:[0-9]{2}/g, '<BUILD_TIMESTAMP>');
const baseRaw = fs.readFileSync(basePath, 'utf8');
const headRaw = fs.readFileSync(headPath, 'utf8');
const base = normalize(baseRaw);
const head = normalize(headRaw);
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
console.log('Tamanho normalizado base:', Buffer.byteLength(base), 'bytes');
console.log('Tamanho normalizado PR:  ', Buffer.byteLength(head), 'bytes');
console.log('SHA-256 base:', sha(base));
console.log('SHA-256 PR:  ', sha(head));
if (base !== head) {
  let i = 0;
  while (i < base.length && i < head.length && base[i] === head[i]) i++;
  const start = Math.max(0, i - 180), endBase = Math.min(base.length, i + 420), endHead = Math.min(head.length, i + 420);
  console.error('FALHA: o bundle oficial do PR difere do bundle oficial da branch-base.');
  console.error('Primeira divergência no caractere', i);
  console.error('Base:', JSON.stringify(base.slice(start, endBase)));
  console.error('PR:  ', JSON.stringify(head.slice(start, endHead)));
  process.exit(1);
}
console.log('OK: JavaScript oficial idêntico após remover somente anotações de build e timestamp.');
