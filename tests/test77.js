/* Etapa 5.1 complementar: o app não pode simular persistência quando IndexedDB falha. */
const fs = require('fs');
const app = fs.readFileSync(require.resolve('../src/app.js'), 'utf8');
const init = fs.readFileSync(require.resolve('../src/init.js'), 'utf8');
const ok = (c, m) => { if (!c) { console.error('FALHOU: ' + m); process.exitCode = 1; } else console.log('ok: ' + m); };
ok(/typeof indexedDB === 'undefined'[\s\S]*?this\.initError = new Error\('indexeddb-unavailable'\); return false/.test(app), 'ausência de IndexedDB é detectada sem iniciar modo temporário');
ok(/if \(!this\.persistent\) return Promise\.reject\(new Error\('persistent-storage-unavailable'\)\)/.test(app), 'leituras não retornam listas vazias simuladas quando não há persistência');
ok(/if \(!this\.persistent\) \{ this\.wfail\+\+; return Promise\.reject\(new Error\('persistent-storage-unavailable'\)\); \}/.test(app), 'gravações são recusadas quando o banco persistente não está disponível');
ok(/if \(!storageReady\)[\s\S]*?Armazenamento indisponível[\s\S]*?location\.reload\(\)[\s\S]*?return;/.test(init), 'inicialização é interrompida com orientação e tentativa de reabertura');
ok(!/if \(!this\.persistent\) \{ arr\.forEach/.test(app), 'não existe mais gravação silenciosa no armazenamento em memória');
