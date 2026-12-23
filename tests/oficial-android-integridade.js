/* Integridade do que alimenta o APK OFICIAL, além do bundle web (tests/oficial-igual.js).
   ALCANCE: compara ARQUIVOS-FONTE com o commit original 0e1db2a (a main de referência; nada é gravado nela). NÃO compila nem compara APK:
   "bundle web idêntico" (oficial-igual.js) + "insumos Android idênticos" (este teste) não equivalem a "APK idêntico". */
const cp = require('child_process'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), REF = '0e1db2a';
const git = a => cp.execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 });
let falhas = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); if (!c) falhas++; };
try { git(['cat-file', '-e', REF + '^{commit}']); } catch (e) { try { git(['fetch', '--quiet', 'origin', 'apk-oficial']); git(['cat-file', '-e', REF + '^{commit}']); } catch (x) { console.error('Commit de referência ' + REF + ' indisponível (use fetch-depth: 0).'); process.exit(2); } }
const tira = s => s.replace(/\$\{''\/\* @publico:[^*]*\*\/\}/g, '').replace(/\$\{\/\* @clinico:(inicio|fim) \*\/''\}/g, '').replace(/^\/\* @clinico:(inicio|fim) \*\/\n/gm, '').replace(/\/\* @(clinico:(inicio|fim)|publico:)[^*]*\*\//g, '');
const PUBLICOS = ['scripts/build-web.js', 'scripts/gluxo-publico.js', 'scripts/build-pwa.js'];   /* build-pwa.js só gera a PWA (pwa/), não alimenta o APK */   /* únicos arquivos de scripts/ alterados na Etapa 2 (só mudam o modo público) */
/* LIBERADOS (2026-12-19, autorizado pelo responsável): correções de alarmes/lembretes (alarmsExist, receiver de hora/fuso, Doze, de-duplicação). Deixam de ser comparados ao original; o oficial passa a usá-los. */
/* LIBERADO (2026-12-22, autorizado pelo responsável, somente na apk-de-testes): padronização dos nomes dos alimentos (catálogo e script de nomes).
   Levar ao oficial exige nova autorização. */
const LIBERADOS_NOMES = ['scripts/foodname-apply.js', 'scripts/foodname-key.js', 'scripts/data/nomes-usda.tsv'];
const LIBERADOS = ['scripts/patch-android.js'].concat(LIBERADOS_NOMES);
/* LIBERADO (2026-12-19, autorizado expressamente pelo responsável): logotipo do cabeçalho no tema claro. Arquivo NOVO, usado só no bundle web; todos os demais arquivos de assets/ continuam protegidos. */
const LIBERADOS_ASSETS = ['assets/brand/web-logo-completo-claro.png', 'assets/foodlib/catalog.json'];
/* LIBERADOS (2026-12-23, autorizado pelo responsável, somente na apk-de-testes): só estes três caminhos exatos (etiquetas de alimentos, seu
   gerador e o inventário da biblioteca nativa). Levar ao oficial exige nova autorização. */
const LIBERADOS_ETIQUETAS = ['assets/foodlib/tags.json', 'scripts/foodtags-build.js', 'docs/biblioteca-nativa.md'];
/* 1) Arquivos que entram no APK oficial e NÃO podem ter mudado desde 0e1db2a */
const fixos = ['capacitor.config.json', 'android.yml', 'assets', 'config/google-client-id.txt', 'config/license-api.txt', 'config/license-public-key.json']
  .concat(fs.readdirSync(path.join(root, 'scripts')).map(f => 'scripts/' + f).filter(f => !PUBLICOS.includes(f) && !LIBERADOS.includes(f)))
  .filter(f => { try { git(['cat-file', '-e', REF + ':' + f]); return true; } catch (e) { return false; } });
const mudou = fixos.filter(f => git(['diff', '--name-only', REF, '--', f]).trim().split('\n').filter(x => x && !LIBERADOS_ASSETS.includes(x) && !LIBERADOS_ETIQUETAS.includes(x)).length);
ok(fixos.length > 5 && !mudou.length, 'insumos Android do oficial idênticos a ' + REF + ' (' + fixos.length + ' caminhos' + (mudou.length ? '; alterados: ' + mudou.join(', ') : '') + ')');
/* 1b) Migração de ferramenta Android: permite atualizar somente as versões Capacitor,
   mantendo identidade, scripts, versão do produto e demais dependências do app.
   Exceção única: o script "test" (lista de testes, que não entra no APK) pode receber novos testes. */
const pkgNow = require('../package.json'), pkgOrig = JSON.parse(git(['show', REF + ':package.json']));
const estavel = p => JSON.stringify({ name:p.name, version:p.version, private:p.private, description:p.description, license:p.license, scripts:{ ...p.scripts, test: undefined }, engines:p.engines,
  devDependencies:Object.fromEntries(Object.entries(p.devDependencies || {}).filter(([k]) => !['@capacitor/cli','@capacitor/assets'].includes(k))) });
ok(estavel(pkgNow) === estavel(pkgOrig), 'package.json preserva identidade, scripts, versão do GLUXO e dependências não relacionadas ao Capacitor');
const versoesCap = {
  '@capacitor/android':'8.7.1', '@capacitor/app':'8.1.2', '@capacitor/browser':'8.0.5',
  '@capacitor/core':'8.7.1', '@capacitor/filesystem':'8.1.6',
  '@capacitor/local-notifications':'8.3.1', '@capacitor/share':'8.0.3',
  '@capacitor/cli':'8.7.1', '@capacitor/assets':'4.0.0'
};
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const depsOk = Object.entries(versoesCap).every(([k,v]) =>
  (pkgNow.dependencies || {})[k] === v || (pkgNow.devDependencies || {})[k] === v);
const lockOk = Object.entries(versoesCap).every(([k,v]) =>
  lock.packages && lock.packages['node_modules/' + k] && lock.packages['node_modules/' + k].version === v);
ok(depsOk && lockOk, 'Capacitor 8 e plugins Android com versões exatas e lockfile coerente');
/* 2) Componentes nativos alterados na Etapa 2: com marcadores removidos devem ser idênticos ao original */
['native/drive.js'].forEach(f => ok(tira(fs.readFileSync(path.join(root, f), 'utf8')) === git(['show', REF + ':' + f]), f + ' sem marcadores é idêntico ao original (alterações só ativas no pacote público)'));
/* 3) O workflow oficial não aciona nada do modo público */
const wf = fs.readFileSync(path.join(root, '.github/workflows/android.yml'), 'utf8');
/* Desde a Opção 1 (2026-12-12) o APK oficial é compilado em modo PÚBLICO, explícito no workflow. O que continua travado em relação ao original 0e1db2a:
   segredos e assinatura (env KS_*, etapa de release assinado e etapa de depuração) e a execução dos testes. */
const orig = git(['show', REF + ':.github/workflows/android.yml']);
const trecho = (t, ini, fim) => { const i = t.indexOf(ini), j = t.indexOf(fim, i + ini.length); return i < 0 || j < 0 ? null : t.slice(i, j); };
ok(trecho(wf, 'env:\n  KS_B64', 'jobs:') !== null && trecho(wf, 'env:\n  KS_B64', 'jobs:') === trecho(orig, 'env:\n  KS_B64', 'jobs:'), 'workflow oficial: segredos/keystore idênticos ao original');
ok(trecho(wf, '      - name: APK assinado (release)', '      - name: Verificar o APK gerado') !== null && trecho(wf, '      - name: APK assinado (release)', '      - name: Verificar o APK gerado') === trecho(orig, '      - name: APK assinado (release)', '      - name: Disponibilizar APK'), 'workflow oficial: assinatura (release) e APK de depuração idênticos ao original');
ok(trecho(wf, '      - name: Executar testes', '      - name: Controle de identidade') === trecho(orig, '      - name: Executar testes', '      - name: Preparar projeto Android'), 'workflow oficial: etapa de testes idêntica ao original');
ok(/Preparar projeto Android \(bundle web em modo público\)\n        env:\n          GLUXO_PUBLICO: "1"\n        run: npm run android:prepare/.test(wf) && /Gerar PWA \(mesmo bundle público\)\n        env:\n          GLUXO_PUBLICO: "1"/.test(wf), 'workflow oficial: modo público ativado de forma explícita no preparo do Android e na PWA');
/* 4) Lista de tudo que a Etapa 2 alterou fora de src/tests/config (para documentação) */
const alt = git(['diff', '--name-only', REF, '--', '.', ':!src', ':!tests', ':!config']).trim().split('\n').filter(Boolean);
console.log('Alterados fora de src/tests/config: ' + alt.join(', '));
ok(alt.every(f => f.startsWith('deploy/gluxo-worker/public/') || LIBERADOS_ASSETS.includes(f) || LIBERADOS_NOMES.includes(f) || LIBERADOS_ETIQUETAS.includes(f) || PUBLICOS.concat(['native/native.js', 'native/insrem-native.js', 'scripts/patch-android.js', 'native/drive.js', '.github/workflows/android.yml', '.github/workflows/gluxo-publico-teste.yml', '.github/workflows/gluxo-apk-debug.yml', 'scripts/gluxo-teste.js', 'scripts/gluxo-build-publico.js', 'CLAUDE.md', '.gitignore', 'worker/src/index.js', 'worker/migrations/0008_user_sync.sql', 'worker/migrations/0009_user_sync_v2.sql', 'worker/migrations/0010_account_deletion.sql', 'worker/migrations/0011_deletion_lineage.sql', 'worker/migrations/0012_provenance.sql', 'worker/src/paginas.js', 'worker/src/privacidade-texto.js', 'worker/wrangler.toml', 'scripts/gerar-paginas.js', 'docs/ETAPA-1-PRIVACIDADE.md', 'docs/CONFIGURACAO-EXCLUSAO-DE-CONTA.md', 'docs/GOOGLE-DRIVE.md', 'docs/LICENCIAMENTO.md', 'docs/AUDITORIA-SERVIDOR-APK.md', '.github/workflows/etapa3-google-play.yml', 'package.json', 'package-lock.json', 'scripts/excluir-conta-manual.js', 'native/login.js', 'native/google-nativo.js', 'native/ai-ui.js', 'PRIVACY.md', 'README.md']).includes(f)), 'nenhum outro componente fora da lista conhecida foi alterado');
console.log('ESCOPO: arquivos-fonte e bundle web. O APK oficial NÃO foi compilado nem comparado.');
process.exit(falhas ? 1 : 0);
