// Verificações de conformidade do build público e do manifesto Android efetivamente gerado.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
let fail = 0, n = 0;
const ok = (v, m) => { n++; console.log((v ? 'OK    ' : 'FALHA ') + m); if (!v) fail++; };
const disclaimer = 'não é um dispositivo médico e não diagnostica, trata, cura ou previne qualquer condição médica';
const source = read('src/publico-neutro-final.js');
const privacy = read('PRIVACY.md');
const htmlPath = path.join(root, 'www', 'index.html');
const html = fs.existsSync(htmlPath) ? fs.readFileSync(htmlPath, 'utf8').toLowerCase() : '';
ok(source.toLowerCase().includes(disclaimer), 'fonte pública contém divulgação explícita de que não é dispositivo médico');
ok(html.includes(disclaimer), 'divulgação está presente no bundle público compilado');
ok(privacy.includes('https://tiabete-license-api.marcelocaralio.workers.dev/excluir-conta'), 'política informa recurso externo de exclusão de conta');
ok(privacy.includes('gluxoapp@gmail.com'), 'política informa contato de privacidade');
const manifestPath = path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
if (!fs.existsSync(manifestPath)) {
  ok(false, 'manifesto Android gerado existe (execute npx cap add android e scripts/patch-android.js)');
} else {
  const manifest = fs.readFileSync(manifestPath, 'utf8');
  const hasPermission = name => new RegExp('<uses-permission\\s+android:name=["\\']' + name.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&') + '["\\']').test(manifest);
  ok(hasPermission('android.permission.POST_NOTIFICATIONS'), 'manifesto Android efetivo declara POST_NOTIFICATIONS');
  ok(hasPermission('android.permission.SCHEDULE_EXACT_ALARM'), 'manifesto Android efetivo declara SCHEDULE_EXACT_ALARM');
  ok(!hasPermission('android.permission.USE_EXACT_ALARM'), 'manifesto Android não declara USE_EXACT_ALARM');
  ok(/android:allowBackup="false"/.test(manifest), 'backup automático Android está desativado no manifesto efetivo');
}
console.log(`${n - fail}/${n} verificações aprovadas.`);
process.exit(fail ? 1 : 0);
