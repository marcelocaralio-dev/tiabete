#!/usr/bin/env node
/* Verificações COMPARTILHADAS pelos dois builds Android do GLUXO (APK Oficial e APK TESTE).
   Os dois partem do mesmo commit da main e usam o MESMO bundle web em modo público (GLUXO_PUBLICO=1, definido de forma explícita nos workflows).
   Este script não altera o app: só confere e registra evidências. Diferenças legítimas entre Oficial e TESTE: identificador Android, nome, assinatura,
   versionName/versionCode e o prefixo dos retornos por link (app.tiabete.glicose: → app.tiabete.glicose.teste:), nada além disso.

   Uso: node scripts/gluxo-build-publico.js <comando> [argumentos]
     congelar <pasta>                  confere o www/ público recém-gerado e grava dele uma cópia de referência (antes de qualquer troca de identidade)
     equivalencia <pasta>              prova, a partir da referência, que Oficial e TESTE têm o mesmo conteúdo funcional (só mudam as referências de identidade)
     verificar-apk <apk> <oficial|teste> <pasta>   extrai o bundle de dentro do APK e confere: modo público, exclusões clínicas e igualdade com a referência
     origem <arquivo>                  grava commit, branch, modo de compilação e impressão digital do bundle */
const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto');
const root = path.join(__dirname, '..'), P = (...a) => path.join(root, ...a);
const OFICIAL = 'app.tiabete.glicose', TESTE = OFICIAL + '.teste';
const falha = m => { console.error('::error::' + m); process.exit(1); };
const ok = m => console.log('✔ ' + m);
const ler = f => { if (!fs.existsSync(f)) falha('Arquivo não encontrado: ' + f); return fs.readFileSync(f, 'utf8'); };
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const MARCA = /window\.GLUXO_VERSAO = "publica"/;
const DATA = /\b\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}\b/g;   /* única informação de compilação que varia: a data/hora do build (__BUILD_DATE__ em scripts/build-web.js) */
/* Forma canônica: sem a data de compilação e com as referências de identidade do TESTE trazidas de volta ao prefixo oficial. */
const canon = (h, teste) => { if (teste) h = h.split(TESTE + ':').join(OFICIAL + ':'); return h.replace(DATA, '<data-de-compilacao>'); };
const refF = d => path.join(d, 'bundle-publico-referencia.html');
const publico = h => { if (!MARCA.test(h)) falha('Bundle web NÃO está em modo público (faltou GLUXO_PUBLICO=1 na compilação).'); };
const exclusoes = arq => { const r = cp.spawnSync('node', ['tests/publico-simbolos.js', '--arquivo=' + arq], { cwd: root, encoding: 'utf8' }); process.stdout.write(r.stdout || ''); if (r.status !== 0) falha('Símbolos ou textos clínicos proibidos presentes no bundle (tests/publico-simbolos.js).'); };

const cmds = {
  congelar(d) {
    const f = P('www', 'index.html'), h = ler(f); publico(h); exclusoes(f);
    fs.mkdirSync(d, { recursive: true }); fs.copyFileSync(f, refF(d));
    fs.writeFileSync(path.join(d, 'impressao-bundle.txt'), sha(canon(h, false)) + '\n');
    ok('Bundle público conferido e referência gravada. Impressão (sem data de compilação): ' + sha(canon(h, false)));
  },
  equivalencia(d) {
    const base = ler(refF(d)); publico(base);
    const n = base.split(OFICIAL + ':').length - 1; if (!n) falha('Nenhuma referência de identidade encontrada no bundle (nada a isolar?).');
    const oficial = base, teste = base.split(OFICIAL + ':').join(TESTE + ':');
    if (teste === oficial) falha('A variante TESTE ficou idêntica à oficial: identidade não aplicada.');
    if (canon(teste, true) !== canon(oficial, false)) falha('Oficial e TESTE diferem em algo além da identidade.');
    if (teste.split(TESTE + ':').length - 1 !== n || teste.includes(OFICIAL + ':')) falha('Contagem de referências de identidade inconsistente.');
    ok(`Equivalência funcional: Oficial × TESTE idênticos após trocar apenas ${n} referência(s) de identidade e ignorar a data de compilação. Impressão: ${sha(canon(oficial, false))}`);
  },
  'verificar-apk'(apk, variante, d) {
    if (!['oficial', 'teste'].includes(variante)) falha('Variante inválida.');
    const dest = fs.mkdtempSync(path.join(require('os').tmpdir(), 'apk-')), arq = path.join(dest, 'index.html');
    const r = cp.spawnSync('unzip', ['-p', apk, 'assets/public/index.html'], { maxBuffer: 256 << 20 }); if (r.status !== 0 || !r.stdout.length) falha('Não encontrei assets/public/index.html dentro do APK.');
    fs.writeFileSync(arq, r.stdout); const h = r.stdout.toString('utf8');
    publico(h); ok('APK contém o bundle em modo público.'); exclusoes(arq);
    const ref = ler(refF(d));
    if (canon(h, variante === 'teste') !== canon(ref, false)) falha('O bundle dentro do APK difere do bundle público de referência do mesmo commit.');
    ok(`Bundle do APK ${variante.toUpperCase()} == bundle público do commit (impressão ${sha(canon(h, variante === 'teste'))}).`);
    if (variante === 'teste' && h.includes(OFICIAL + ':')) falha('APK TESTE ainda contém retorno por link do app oficial.');
    if (variante === 'oficial' && h.includes(TESTE + ':')) falha('APK OFICIAL contém identidade do TESTE.');
    ok('Identidade de links coerente com a variante.');
  },
  origem(arq) {
    const sh = c => { try { return cp.execSync(c, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (e) { return ''; } };
    /* só informações conferidas: o modo vem do bundle gerado, não de uma variável que o passo pode não receber */
    const ref = process.env.GITHUB_REF_NAME || sh('git rev-parse --abbrev-ref HEAD'), idx = P('www', 'index.html');
    const modo = !fs.existsSync(idx) ? 'não verificado (bundle ausente)' : MARCA.test(fs.readFileSync(idx, 'utf8')) ? 'PÚBLICO (marca conferida no bundle gerado' + (process.env.GLUXO_PUBLICO ? '; GLUXO_PUBLICO=' + process.env.GLUXO_PUBLICO : '') + ')' : 'NÃO público';
    const gradle = P('android', 'app', 'build.gradle'), app = fs.existsSync(gradle) ? (/applicationId\s+["']([^"']+)["']/.exec(fs.readFileSync(gradle, 'utf8')) || [])[1] : '';
    const catTxt = fs.readFileSync(P('assets', 'foodlib', 'catalog.json'), 'utf8'), cat = JSON.parse(catTxt);
    const L = ['Commit de origem: ' + (process.env.GITHUB_SHA || sh('git rev-parse HEAD')), 'Branch de origem: ' + ref,
      'Modo de compilação do bundle: ' + modo, 'Identificador do aplicativo compilado: ' + (app || 'não disponível'),
      'Execução (run): ' + (process.env.GITHUB_RUN_NUMBER || 'compilação local'),
      `Catálogo de alimentos: versão ${cat.ver}, nomes v${cat.nameVer}, ${cat.foods.length} registros, sha256 ${sha(catTxt)}`,
      'Data da compilação (UTC): ' + new Date().toISOString()];
    fs.appendFileSync(path.resolve(arq || 'build-info.txt'), L.join('\n') + '\n'); ok('Origem registrada.');
  }
};
const c = process.argv[2]; if (!cmds[c]) { console.error('Comando inválido. Disponíveis: ' + Object.keys(cmds).join(', ')); process.exit(2); }
cmds[c](process.argv[3], process.argv[4], process.argv[5]);
