/* Etapa 5.1: regressões de persistência e atomicidade da junção de backup. */
const fs = require('fs');
const app = fs.readFileSync(require.resolve('../src/app.js'), 'utf8');
const ok = (c, m) => { if (!c) { console.error('FALHOU: ' + m); process.exitCode = 1; } else console.log('ok: ' + m); };
ok(/let settled = false;[\s\S]*?if \(settled\) \{ if \(!err && value\) \{ try \{ value\.close\(\)/.test(app), 'abertura tardia do IndexedDB fecha a conexão que chegou depois do timeout/bloqueio');
ok(/rq\.onblocked = \(\) => finish\(new Error\('blocked'\)\)/.test(app), 'bloqueio encerra a tentativa de abertura pelo mesmo caminho protegido');
ok(/if \(Store\.persistent\) \{[\s\S]*?await Store\.atomic\(stores, o => \{[\s\S]*?L\.fix\.forEach\(r => o\.inslog\.put\(r\)\)/.test(app), 'junção de backup grava as seis categorias e correções de insulina em uma transação');
ok(/exampleIds\[n\]\.forEach\(id => o\[n\]\.delete\(id\)\)/.test(app), 'remoção dos registros de demonstração participa da mesma transação');
ok(/else \{[\s\S]*?if \(hadExamples\) await removeExamples\(\)/.test(app), 'caminho de fallback legado da restauração permanece isolado');
