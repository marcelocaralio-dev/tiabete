#!/usr/bin/env node
/* Infraestrutura do APK PÚBLICO de TESTE do GLUXO (só roda no workflow da branch etapa1-separacao-clinica; nada aqui muda funcionalidades do app).
   Garante que o APK de teste tenha identidade Android própria e possa ser instalado ao lado do GLUXO oficial.
   Todas as alterações acontecem só na cópia de trabalho do runner (capacitor.config.json, www/, android/, assets/); nada é commitado.

   Uso: node scripts/gluxo-publico.js <comando> [argumentos]
     identidade            troca appId/appName no capacitor.config.json (antes de gerar o projeto Android)
     icone                 troca o fundo do ícone por azul para o app de teste ser reconhecível na tela inicial
     bundle                isola os retornos por link (OAuth do Google, pagamento) no bundle web em www/
     manifesto             isola o esquema de link do manifesto Android
     verificar-bundle      confere que o www/ é do build público
     versao                versionName do APK de teste (ex.: 0.49.0-publico.12+ab12cd3)
     verificar-projeto     confere Gradle, namespace, manifesto e código Java antes de compilar
     verificar-apk <txt>   confere a saída do "aapt dump badging" do APK compilado
     info <arquivo>        grava o resumo da compilação (commit, branch, versão, identificadores) */
const fs = require('fs'), path = require('path'), cp = require('child_process');
const root = path.join(__dirname, '..');
const P = (...a) => path.join(root, ...a);
const OFICIAL = 'app.tiabete.glicose', DE_TESTE = OFICIAL + '.teste', TESTE = 'app.tiabete.gluxo.registro', NOME_TESTE = 'GLUXO Registro', NOME_OFICIAL = 'GLUXO';
/* TESTE aqui = identidade da versão PÚBLICA em avaliação (nome histórico do arquivo-base). Nunca pode coincidir com a oficial nem com a de TESTE (DE_TESTE). */
if (TESTE === OFICIAL || TESTE === DE_TESTE || TESTE.startsWith(OFICIAL + '.')) { console.error('::error::Identidade pública coincide com a oficial ou a de teste.'); process.exit(1); }
const falha = m => { console.error('::error::' + m); process.exit(1); };
const ok = m => console.log('✔ ' + m);
const ler = f => { if (!fs.existsSync(f)) falha('Arquivo não encontrado: ' + path.relative(root, f)); return fs.readFileSync(f, 'utf8'); };
const sh = c => { try { return cp.execSync(c, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (e) { return ''; } };
const pkg = () => JSON.parse(ler(P('package.json')));
const tag = () => {
  const run = process.env.GITHUB_RUN_NUMBER || '0', sha = (process.env.GITHUB_SHA || sh('git rev-parse HEAD') || 'local').slice(0, 7);
  return { run, sha, versionName: `${pkg().version}-publico.${run}+${sha}`, versionCode: parseInt(run, 10) || 1 };
};
const grade = () => ler(P('android', 'app', 'build.gradle'));
const manifestoF = () => P('android', 'app', 'src', 'main', 'AndroidManifest.xml');

const cmds = {
  identidade() {
    const f = P('capacitor.config.json'), c = JSON.parse(ler(f));
    if (c.appId !== OFICIAL) falha(`capacitor.config.json já não tem o identificador oficial (${c.appId}). Interrompido por segurança.`);
    c.appId = TESTE; c.appName = NOME_TESTE;
    fs.writeFileSync(f, JSON.stringify(c, null, 2) + '\n');
    if (c.appId === OFICIAL) falha('Identificador oficial não pode ser usado no APK de teste.');
    ok(`Identidade Android do teste: ${c.appId} / ${c.appName}`);
  },
  icone() {
    let sharp; try { sharp = require('sharp'); } catch (e) { console.warn('::warning::sharp indisponível; ícone de teste não alterado (o nome e o pacote continuam diferentes).'); return; }
    const f = P('assets', 'icon-background.png');
    const tmp = f + '.tmp';
    return sharp({ create: { width: 1024, height: 1024, channels: 3, background: '#2F80ED' } }).png().toFile(tmp).then(() => { fs.renameSync(tmp, f); ok('Fundo do ícone trocado para azul (reconhecível na tela inicial).'); });
  },
  bundle() {
    const f = P('www', 'index.html'); let h = ler(f);
    const n = h.split(OFICIAL + ':').length - 1;
    if (!n) falha('Nenhum retorno por link do app oficial encontrado no bundle (esperado pelo menos o do OAuth).');
    h = h.split(OFICIAL + ':').join(TESTE + ':');
    if (h.includes(OFICIAL + ':')) falha('O bundle ainda contém retorno por link do app oficial.');
    fs.writeFileSync(f, h); ok(`Bundle web: ${n} referência(s) a ${OFICIAL}: trocadas por ${TESTE}:`);
  },
  'verificar-bundle'() {
    const h = ler(P('www', 'index.html'));
    if (!/window\.GLUXO_VERSAO = "publica"/.test(h)) falha('www/index.html não foi gerado em modo público (GLUXO_PUBLICO=1).');
    ok('Bundle web gerado em modo público.');
  },
  manifesto() {
    const f = manifestoF(); let x = ler(f);
    const n = (x.match(/android:scheme="app\.tiabete\.glicose"/g) || []).length;
    x = x.replace(/android:scheme="app\.tiabete\.glicose"/g, `android:scheme="${TESTE}"`);
    if (/android:scheme="app\.tiabete\.glicose"/.test(x)) falha('Manifesto ainda contém o esquema de link do app oficial.');
    fs.writeFileSync(f, x); ok(`Manifesto: ${n} esquema(s) de link isolado(s) (${TESTE}).`);
  },
  versao() {
    const f = P('android', 'app', 'build.gradle'), t = tag(); let g = ler(f);
    g = g.replace(/versionCode\s+\d+/, 'versionCode ' + t.versionCode).replace(/versionName\s+"[^"]*"/, 'versionName "' + t.versionName + '"');
    fs.writeFileSync(f, g); ok(`versionCode ${t.versionCode} · versionName ${t.versionName}`);
  },
  'verificar-projeto'() {
    const g = grade();
    if (!new RegExp(`applicationId\\s+["']${TESTE.replace(/\./g, '\\.')}["']`).test(g)) falha('applicationId de teste não encontrado no Gradle.');
    if (new RegExp(`applicationId\\s+["']${OFICIAL.replace(/\./g, '\\.')}["']`).test(g)) falha('applicationId OFICIAL encontrado no Gradle do teste.');
    ok('Gradle: applicationId = ' + TESTE);
    const ns = /namespace\s+["']([^"']+)["']/.exec(g); if (!ns) falha('namespace não encontrado no Gradle.');
    if (ns[1] !== TESTE) falha(`namespace inesperado (${ns[1]}); esperado ${TESTE}.`);
    ok('Gradle: namespace = ' + ns[1]);
    const vc = /versionCode\s+(\d+)/.exec(g), vn = /versionName\s+"([^"]*)"/.exec(g);
    if (!vc || !vn || !/-publico\./.test(vn[1])) falha('versionName/versionCode de teste não aplicados.');
    ok(`Gradle: versionCode ${vc[1]} · versionName ${vn[1]}`);
    const m = ler(manifestoF());
    if (m.includes(`"${OFICIAL}"`)) falha('Manifesto contém referência direta ao identificador oficial.');
    if (!m.includes(`android:scheme="${TESTE}"`)) falha('Manifesto sem o esquema de link do teste (login Google/pagamento ficariam sem destino).');
    ok('Manifesto: esquema de link isolado, sem o do app oficial.');
    const sv = ler(P('android', 'app', 'src', 'main', 'res', 'values', 'strings.xml'));
    if (!sv.includes(`>${NOME_TESTE}<`)) falha('strings.xml sem o nome "' + NOME_TESTE + '".');
    ok('Nome exibido: ' + NOME_TESTE);
    const bad = [];
    (function walk(d) { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (/\.java$/.test(e.name) && new RegExp(`^package\\s+${OFICIAL.replace(/\./g, '\\.')}\\s*;`, 'm').test(fs.readFileSync(f, 'utf8'))) bad.push(path.relative(root, f)); } })(P('android', 'app', 'src', 'main', 'java'));
    if (bad.length) falha('Código Java ainda no pacote oficial: ' + bad.join(', '));
    ok('Código Java gerado no pacote de teste.');
  },
  'verificar-apk'(arq) {
    const t = ler(path.resolve(arq || ''));
    const pk = /package: name='([^']+)' versionCode='(\d+)' versionName='([^']*)'/.exec(t);
    if (!pk) falha('Não consegui ler o pacote do APK (aapt dump badging).');
    if (pk[1] === OFICIAL) falha('O APK de teste tem o identificador OFICIAL. Descartado.');
    if (pk[1] !== TESTE) falha(`Identificador inesperado no APK: ${pk[1]} (esperado ${TESTE}).`);
    ok(`APK: pacote ${pk[1]} · versionCode ${pk[2]} · versionName ${pk[3]}`);
    const lb = /application-label:'([^']*)'/.exec(t);
    if (!lb || lb[1] !== NOME_TESTE) falha(`Nome do app no APK: "${lb ? lb[1] : '?'}" (esperado "${NOME_TESTE}").`);
    ok('APK: nome exibido ' + lb[1]);
    if (t.includes(`scheme: ${OFICIAL}`) || new RegExp(`data android:scheme.*${OFICIAL.replace(/\./g, '\\.')}(?!\\.)`).test(t)) falha('APK registra o esquema de link do app oficial.');
    ok('APK: sem o esquema de link do app oficial (não disputa links com o GLUXO oficial).');
  },
  info(arq) {
    const t = tag(), g = fs.existsSync(P('android', 'app', 'build.gradle')) ? grade() : '';
    const L = [
      'GLUXO PÚBLICO (TESTE) — resumo da compilação', '',
      'Commit: ' + (process.env.GITHUB_SHA || sh('git rev-parse HEAD')),
      'Branch: ' + (process.env.GITHUB_REF_NAME || sh('git rev-parse --abbrev-ref HEAD')),
      'main (oficial) no momento da compilação: ' + (process.env.GLUXO_MAIN_SHA || 'não informado'),
      'Execução (run): ' + t.run + (process.env.GITHUB_SERVER_URL ? ' — ' + process.env.GITHUB_SERVER_URL + '/' + process.env.GITHUB_REPOSITORY + '/actions/runs/' + process.env.GITHUB_RUN_ID : ''),
      'Versão do app (package.json): ' + pkg().version,
      'versionName do APK de teste: ' + t.versionName, 'versionCode do APK de teste: ' + t.versionCode,
      'Identificador Android oficial: ' + OFICIAL, 'Identificador Android de teste: ' + TESTE,
      'Nome exibido: ' + NOME_TESTE + ' (oficial: ' + NOME_OFICIAL + ')',
      'applicationId no Gradle: ' + ((/applicationId\s+["']([^"']+)["']/.exec(g) || [])[1] || 'n/d'),
      'Assinatura: chave de depuração do runner (nunca a chave do GLUXO oficial); instala em paralelo, não atualiza o oficial nem o APK de TESTE (app.tiabete.glicose.teste).',
      'Login Google/pagamento por link: só funcionam no app oficial (a versão pública usa outro esquema de link).'
    ];
    fs.writeFileSync(path.resolve(arq || 'build-info.txt'), L.join('\n') + '\n'); ok('Resumo gravado.');
  }
};
const c = process.argv[2];
if (!cmds[c]) { console.error('Comando inválido. Disponíveis: ' + Object.keys(cmds).join(', ')); process.exit(2); }
Promise.resolve(cmds[c](process.argv[3])).catch(e => falha(String(e && e.message || e)));
