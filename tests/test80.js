/* GLUXO | Etapa 5.6 — guardas de integração da robustez (5.1 a 5.5).
   Verifica invariantes críticos entre armazenamento, restauração, sincronização e criptografia.
   É uma auditoria estática de integração; não simula Android físico nem serviços de produção. */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
let failures = 0, checks = 0;
const ok = (condition, label) => {
  checks++;
  if (!condition) { failures++; console.error('FALHOU: ' + label); }
  else console.log('ok: ' + label);
};
const app = read('src/app.js');
const secure = read('src/secure.js');
const foodSync = read('src/foodsync.js');
const pkg = JSON.parse(read('package.json'));
const testCommand = pkg.scripts && pkg.scripts.test || '';

/* 5.1 / 5.2: persistência real, sem fallback silencioso, e transações estritas. */
ok(/indexeddb-unavailable/.test(app) && /persistent-storage-unavailable/.test(app),
  'armazenamento indisponível não é apresentado como persistente');
ok(/db\.transaction\(names, 'readwrite', \{ durability: 'strict' \}\)/.test(app),
  'operações atômicas usam uma única transação readwrite estrita');
ok(/if \(!this\.persistent\) throw new Error\('not-persistent'\)/.test(app),
  'operações atômicas recusam execução sem banco persistente');

/* 5.3: exclusão local e fila remota são gravadas juntas e relidas para confirmação. */
ok(/async function fsMarkDel\(id\)[\s\S]*?await Store\.atomic\(\['meta'\][\s\S]*?FL_QID[\s\S]*?id: 'bolus'[\s\S]*?food-sync-delete-readback/.test(foodSync),
  'exclusão da biblioteca e fila pendente compartilham transação e leitura de confirmação');
ok(/test68\.js/.test(testCommand),
  'suíte principal inclui teste integrado da sincronização e isolamento simulado');

/* 5.4: checksum, validação de conteúdo e IDs repetidos precedem restauração. */
const ingestStart = app.indexOf('async function ingestBackup');
const ingestEnd = app.indexOf('\\nfunction readBackupFile', ingestStart);
const ingest = ingestStart >= 0 ? app.slice(ingestStart, ingestEnd > ingestStart ? ingestEnd : undefined) : '';
ok(ingest.includes("crypto.subtle.digest('SHA-256'") && ingest.indexOf('crypto.subtle.digest') < ingest.indexOf('bkValidate(j)'),
  'checksum SHA-256 é verificado antes de aceitar a cópia para restauração');
ok(/bkDuplicateIds\(groups\)/.test(app) && /const duplicateIds = bkDuplicateIds\(/.test(app) &&
   /nenhum dado foi alterado/.test(app),
  'IDs duplicados são detectados e bloqueiam restauração antes das gravações');
ok(/await Store\.atomic\(stores, o => \{/.test(app),
  'junção do backup usa transação única entre categorias clínicas');
ok(/test78\.js/.test(testCommand),
  'suíte principal inclui regressão de IDs duplicados');

/* 5.5: criptografia autenticada e KDF com limites, exercitadas também por test79. */
ok(/name: 'AES-GCM', length: 256/.test(secure) && /name: 'PBKDF2'/.test(secure) &&
   /hash: 'SHA-256'/.test(secure),
  'backup protegido usa AES-256-GCM e derivação PBKDF2-SHA256');
ok(/env\.iter >= 1e5 && env\.iter <= 2e6/.test(secure) && /test79\.js/.test(testCommand),
  'parâmetros KDF são limitados e regressões criptográficas estão na suíte principal');

/* Cobertura e rastreabilidade do conjunto de etapas. */
for (const file of ['tests/test76.js', 'tests/test77.js', 'tests/test78.js', 'tests/test79.js']) {
  ok(fs.existsSync(path.join(root, file)) && testCommand.includes(path.basename(file)),
    file + ' existe e está integrado ao npm test');
}
if (failures) {
  console.error(`test80 FALHOU: ${failures}/${checks} verificações`);
  process.exitCode = 1;
} else {
  console.log(`test80 OK (${checks} verificações integradas)`);
}
