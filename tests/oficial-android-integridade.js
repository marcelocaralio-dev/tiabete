/* Integridade do que alimenta o APK OFICIAL, além do bundle web (tests/oficial-igual.js).
   ALCANCE: compara ARQUIVOS-FONTE com o commit original 0e1db2a (a main de referência; nada é gravado nela). NÃO compila nem compara APK:
   "bundle web idêntico" (oficial-igual.js) + "insumos Android idênticos" (este teste) não equivalem a "APK idêntico". */
const cp = require('child_process'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), REF = '0e1db2a';
const git = a => cp.execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 });
let falhas = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); if (!c) falhas++; };
try { git(['cat-file', '-e', REF + '^{commit}']); } catch (e) { try { git(['fetch', '--quiet', 'origin', 'main']); git(['cat-file', '-e', REF + '^{commit}']); } catch (x) { console.error('Commit de referência ' + REF + ' indisponível (use fetch-depth: 0).'); process.exit(2); } }
const tira = s => s.replace(/\$\{''\/\* @publico:[^*]*\*\/\}/g, '').replace(/\$\{\/\* @clinico:(inicio|fim) \*\/''\}/g, '').replace(/^\/\* @clinico:(inicio|fim) \*\/\n/gm, '').replace(/\/\* @(clinico:(inicio|fim)|publico:)[^*]*\*\//g, '');
const PUBLICOS = ['scripts/build-web.js', 'scripts/gluxo-publico.js'];   /* únicos arquivos de scripts/ alterados na Etapa 2 (só mudam o modo público) */
/* 1) Arquivos que entram no APK oficial e NÃO podem ter mudado desde 0e1db2a */
const fixos = ['capacitor.config.json', 'package.json', 'package-lock.json', 'android.yml', 'assets', 'config/google-client-id.txt', 'config/license-api.txt', 'config/license-public-key.json']
  .concat(fs.readdirSync(path.join(root, 'scripts')).map(f => 'scripts/' + f).filter(f => !PUBLICOS.includes(f)))
  .filter(f => { try { git(['cat-file', '-e', REF + ':' + f]); return true; } catch (e) { return false; } });
const mudou = fixos.filter(f => git(['diff', '--name-only', REF, '--', f]).trim());
ok(fixos.length > 5 && !mudou.length, 'insumos Android do oficial idênticos a ' + REF + ' (' + fixos.length + ' caminhos' + (mudou.length ? '; alterados: ' + mudou.join(', ') : '') + ')');
/* 2) Componentes nativos alterados na Etapa 2: com marcadores removidos devem ser idênticos ao original */
['native/native.js', 'native/drive.js'].forEach(f => ok(tira(fs.readFileSync(path.join(root, f), 'utf8')) === git(['show', REF + ':' + f]), f + ' sem marcadores é idêntico ao original (alterações só ativas no pacote público)'));
/* 3) O workflow oficial não aciona nada do modo público */
const wf = fs.readFileSync(path.join(root, '.github/workflows/android.yml'), 'utf8');
/* único acréscimo autorizado ao workflow oficial (integração): gerar e disponibilizar a PWA no fim; o restante (assinatura, testes, APK) é idêntico ao original */
const PWA = /\n      - name: Gerar PWA\n[\s\S]*$/;
ok(wf.replace(PWA, '') === git(['show', REF + ':.github/workflows/android.yml']).replace(/\n+$/, '') + '\n' || wf.replace(PWA, '').replace(/\n+$/, '') === git(['show', REF + ':.github/workflows/android.yml']).replace(/\n+$/, ''), 'workflow "APK Android" idêntico ao original, exceto o passo final da PWA');
ok(!/GLUXO_PUBLICO|gluxo-publico|--public/.test(wf), 'workflow "APK Android" não usa o modo público');
/* 4) Lista de tudo que a Etapa 2 alterou fora de src/tests/config (para documentação) */
const alt = git(['diff', '--name-only', REF, '--', '.', ':!src', ':!tests', ':!config']).trim().split('\n').filter(Boolean);
console.log('Alterados fora de src/tests/config: ' + alt.join(', '));
ok(alt.every(f => PUBLICOS.concat(['native/native.js', 'native/drive.js', '.github/workflows/android.yml', '.github/workflows/gluxo-publico-teste.yml', '.gitignore', 'worker/src/index.js', 'worker/migrations/0008_user_sync.sql', 'worker/migrations/0009_user_sync_v2.sql']).includes(f)), 'nenhum outro componente fora da lista conhecida foi alterado');
console.log('ESCOPO: arquivos-fonte e bundle web. O APK oficial NÃO foi compilado nem comparado.');
process.exit(falhas ? 1 : 0);
