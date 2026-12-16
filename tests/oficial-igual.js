// Compara os bundles OFICIAIS compilados na branch-base e no PR.
const fs = require('fs');
const crypto = require('crypto');
const [basePath, headPath] = process.argv.slice(2);
if (!basePath || !headPath) {
  console.error('Uso: node tests/oficial-igual.js <bundle-base> <bundle-pr>');
  process.exit(2);
}
const normalize = value => value.replace(/\\b\\d{2}\\/\\d{2}\\/\\d{4} \\d{2}:\\d{2}\\b/g, '<BUILD_TIMESTAMP>');
const base = normalize(fs.readFileSync(basePath, 'utf8'));
const head = normalize(fs.readFileSync(headPath, 'utf8'));
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
console.log('SHA-256 base:', sha(base));
console.log('SHA-256 PR:  ', sha(head));
if (base !== head) {
  console.error('FALHA: o bundle oficial do PR difere do bundle oficial da branch-base.');
  process.exit(1);
}
console.log('OK: bundles oficiais idênticos; somente a data/hora de compilação foi normalizada.');
