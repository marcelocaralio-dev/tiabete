// Monta www/index.html (um único arquivo) a partir de src/ + native/native.js, com fontes locais (@fontsource).
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'); let rd = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const order = ['src/brand-assets.js', 'native/ai-core.js', 'src/logic.js', 'src/histcal-core.js', 'src/hypoepisode-core.js', 'src/alertstate-core.js', 'src/lembretes-core.js', 'src/tratamento-core.js', 'src/inscard-core.js', 'src/insulin-catalog.js', 'src/timeline-core.js', 'src/evolucao-core.js', 'src/ds.js', 'src/cards.js', 'src/xlsx.js', 'src/charts.js', 'src/app.js', 'src/report.js', 'src/exams.js', 'src/examhist-core.js', 'src/examhist.js', 'src/extras.js', 'src/hypoepisode.js', 'src/foodname-core.js', 'src/foodai-core.js', 'src/foodlib-core.js', 'src/foodtag-core.js', 'src/foodsync-core.js', 'src/prov-core.js', 'src/prov.js', 'src/bolusfoods.js', 'src/bolus.js', 'src/refcomp.js', 'src/bolusflow.js', 'src/histcal.js', 'src/foodai.js', 'src/foodlib.js', 'src/foodtags.js', 'src/bolusconfig.js', 'src/bolusareas.js', 'src/plan.js', 'src/insulin-form.js', 'src/tratamento.js', 'src/insrem-core.js', 'src/insrem.js', 'src/timeline.js', 'src/inshist-core.js', 'src/inshist.js', 'src/alertas.js', 'src/alertcenter.js', 'src/alertreg-core.js', 'src/central-alertas.js', 'src/alertmig-core.js', 'src/alertmig.js', 'src/inicio-core.js', 'src/modos-core.js', 'src/homebase-core.js', 'src/homebase.js', 'src/experience.js', 'src/navx.js', 'src/experience3.js', 'src/evolucao.js', 'src/painel2.js', 'src/cards-inicio.js', 'src/inicio.js', 'src/organizacao-core.js', 'src/organizacao.js', 'src/contexto-core.js', 'src/contexto.js', 'src/gxhub-data.js', 'src/gxhub.js', 'src/modos.js', 'src/refeicoes-core.js', 'src/ajuda.js', 'src/ajuda-textos.js', 'src/analise-core.js', 'src/analise.js', 'src/recorrencia-core.js', 'src/recorrencia.js', 'src/comparacao-core.js', 'src/comparacao.js', 'src/correlacao-core.js', 'src/correlacao.js', 'src/descobertas-core.js', 'src/descobertas.js', 'src/aipolicy-core.js', 'src/aictx-core.js', 'src/aictx.js', 'src/refeicoes.js', 'src/metricas.js', 'src/relatorios-core.js', 'src/relatorios.js', 'src/conquistas2.js', 'src/prontidao.js', 'src/iastatus.js', 'src/ambient.js', 'src/glucoform.js', 'src/buttons.js', 'src/drawer.js', 'src/secure.js', 'src/licensecore.js', 'src/license.js', 'src/foodsync.js', 'src/premium.js', 'src/premiumlock.js', 'native/native.js', 'native/insrem-native.js', 'native/ai-ui.js', 'native/drive.js', 'native/login.js', 'native/migrate.js', 'src/uipicker.js', 'src/relogio-core.js', 'src/relogio.js', 'src/ptr.js', 'src/readmore.js', 'src/iconset.js', 'src/overlayguard.js', 'src/saudacao.js', 'src/voltar.js', 'src/persist.js', 'src/init.js'];
/* ID do cliente Google (OAuth) para o backup no Drive: arquivo config/google-client-id.txt (não é segredo). Se não existir, o app pede para colar na tela. */
let gid = ''; try { gid = rd('config', 'google-client-id.txt').trim().split(/\s+/)[0] || ''; } catch (e) { }
/* Licenciamento: PRODUÇÃO é o padrão. O modo de desenvolvimento só liga com "--dev" ou GLUXO_DEV=1 (npm run build:web:dev). */
const TEST_STD = process.argv.includes('--test-std');   /* igual a --test, mas o app abre no Modo Padrão (como o app publicado) */
const TEST = TEST_STD || process.argv.includes('--test') || process.env.GLUXO_TEST === '1';   /* build para os testes de navegador: modo dev e SEM endereço de licenciamento (os testes esperam o app sem Premium/servidor) */
const DEV = TEST || process.argv.includes('--dev') || (process.env.GLUXO_DEV === '1' || process.env.TIABETE_DEV === '1');
let lapi = '', lpub = '';
try { lapi = rd('config', 'license-api.txt').trim().split(/\s+/)[0] || ''; } catch (e) { }
if (TEST) lapi = '';
if (lapi && !/^https:\/\/[a-z0-9.-]+(:\d+)?\/?$/i.test(lapi)) { console.error('config/license-api.txt deve ter SÓ o endereço público https://… (sem caminho, senha ou token). Ignorado.'); lapi = ''; }
lapi = lapi.replace(/\/$/, '');
try { const k = JSON.parse(rd('config', 'license-public-key.json')); if (k.d || k.p || k.q) throw new Error('private'); lpub = JSON.stringify(k); }
catch (e) { if (e && e.message === 'private') { console.error('ERRO: config/license-public-key.json contém parte PRIVADA da chave (d/p/q). Gere de novo com "node worker/gen-keys.js" e NUNCA coloque a chave privada no app.'); process.exit(1); } }
console.log(DEV ? 'MODO DESENVOLVIMENTO: premium liberado quando não há servidor. NÃO publique este build.' : 'Modo produção' + (lapi && lpub ? ': licenciamento configurado.' : ': licenciamento NÃO configurado, o premium fica bloqueado.'));
/* Textos do app web que citam o Claude viram textos neutros: no APK a IA é a que o usuário configurar. */
const APK_TEXT = [
  [/Perguntar ao Claude/g, 'Perguntar à IA'], [/Pergunte ao Claude/g, 'Pergunte à IA'],
  [/ao Claude da sua conta/g, 'ao provedor de IA que você configurou (Mais → Inteligência artificial)'],
  [/Leitura comparativa do Claude/g, 'Leitura comparativa da IA'],
  [/ao Claude/g, 'à IA'], [/do Claude/g, 'da IA'], [/pelo Claude/g, 'pela IA'], [/O Claude/g, 'A IA'], [/o Claude/g, 'a IA'],
  [/<h2 class="sec">Versão web<\/h2><div class="card"><p class="hint" style="margin:0">[^<]*<\/p><\/div>/, '<h2 class="sec">Aplicativo Android</h2><div class="card"><p class="hint" style="margin:0">Aplicativo instalável do GLUXO. Os registros ficam no banco local deste aparelho. Recursos opcionais: IA com a sua própria chave (Mais → Inteligência artificial) e cópia de segurança no seu Google Drive (Mais → Cópia de segurança). Com conta Google, licença, perfil e alimentos passam pelo servidor do GLUXO.</p></div>'],
];
/* ---- Build PÚBLICO (--public): mesmo código-fonte, sem os módulos clínicos listados em config/build-publico.json. Sem a opção, nada abaixo muda o build oficial. ---- */
const PUBLICO = process.argv.includes('--public') || process.env.GLUXO_PUBLICO === '1';
let CFGP = { excluirJs: [], excluirCss: [], neutro: null };
if (PUBLICO) { CFGP = Object.assign(CFGP, JSON.parse(rd('config', 'build-publico.json'))); }
const exclP = f => PUBLICO && (CFGP.excluirJs.includes(f) || CFGP.excluirCss.includes(f));
const rd0 = rd; rd = (...p) => exclP(p.join('/')) ? '' : rd0(...p);
let ordemFinal = order.filter(f => !exclP(f));
(PUBLICO ? (CFGP.neutros || []) : []).forEach(n => { if (!fs.existsSync(path.join(root, n.arquivo))) return; const i = ordemFinal.indexOf(n.depoisDe || n.antesDe); const pos = i < 0 ? ordemFinal.length : (n.depoisDe ? i + 1 : i); ordemFinal.splice(pos, 0, n.arquivo); });
let js = ordemFinal.map(f => rd(f)).join('\n');
if (PUBLICO) {
  /* Símbolos de nível superior que o pacote público perde (arquivos excluídos + trechos marcados): o teste tests/publico-simbolos.js confere que nada que ficou ainda os chama. */
  const defsDe = txt => { const s = new Set(); let m; const re = /^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)|^(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/gm; while ((m = re.exec(txt))) s.add(m[1] || m[2]); return s; };
  const rem = new Set();
  order.filter(f => exclP(f) && f.endsWith('.js')).forEach(f => defsDe(rd0(f)).forEach(n => rem.add(n)));
  const todo = ordemFinal.map(f => rd(f)).join('\n'); let mm; const reM = /\/\* @clinico:inicio[\s\S]*?@clinico:fim \*\//g;
  while ((mm = reM.exec(todo))) defsDe(mm[0].replace(/^\/\*[^]*?\*\/\s*/, '')).forEach(n => rem.add(n));
  fs.writeFileSync(path.join(root, '.publico-removidos.json'), JSON.stringify([...rem].filter(n => n.length > 3).sort()));
  js = js.replace(/\/\* @clinico:inicio[\s\S]*?@clinico:fim \*\//g, '');
  js = js.replace(/\/\* @publico:([\s\S]*?)\*\//g, '$1');
  /* substituições de vocabulário só do pacote público (config/build-publico.json → substituicoes: [[de, para], …], na ordem) */
  (CFGP.substituicoes || []).forEach(([de, para]) => { js = js.split(de).join(para); });   /* comentário @publico:TEXTO vira TEXTO só no pacote público (substituto de um trecho clínico removido) */
  fs.writeFileSync(path.join(root, '.publico-fonte.js'), js);   /* só para depuração local (ignorado pelo git) */
}   /* trechos clínicos marcados dentro de arquivos que permanecem */
/* Logotipo oficial GLUXO (assets/brand/web-logo-completo.png) embutido como data URI, uma única vez. */
js = js.replace('%%GX_LOGO_FULL%%', 'data:image/png;base64,' + fs.readFileSync(path.join(root, 'assets', 'brand', 'web-logo-completo.png')).toString('base64')).replace('%%GX_LOGO_FULL_LIGHT%%', 'data:image/png;base64,' + fs.readFileSync(path.join(root, 'assets', 'brand', 'web-logo-completo-claro.png')).toString('base64')).replace('%%GX_DROP%%', 'data:image/png;base64,' + fs.readFileSync(path.join(root, 'assets', 'brand', 'web-gota.png')).toString('base64'));
/* Fotografia de fundo da tela de entrada (native/login.js). */
js = js.replace('%%GX_LOGIN_BG%%', () => fs.readFileSync(path.join(root, 'assets', 'brand', 'login-fundo.jpg')).toString('base64'));
for (const [a, b] of APK_TEXT) js = js.replace(a, b);
/* Data/hora da compilação (horário de Brasília) para a tela Sobre */
const BR = new Date(Date.now() - 3 * 3600e3), p2 = n => String(n).padStart(2, '0');
js = js.replace('__BUILD_DATE__', `${p2(BR.getUTCDate())}/${p2(BR.getUTCMonth() + 1)}/${BR.getUTCFullYear()} ${p2(BR.getUTCHours())}:${p2(BR.getUTCMinutes())}`);
if (PUBLICO) js = 'window.GLUXO_VERSAO = "publica";\n' + js;
js = 'window.TB_PUBLIC = true;\nwindow.TB_GOOGLE_CLIENT_ID = ' + JSON.stringify(gid) + ';\nwindow.TB_DEV_MODE = ' + (DEV ? 'true' : 'false') + ';\n' + (TEST && !TEST_STD ? 'window.TB_DEFAULT_MODE = "experience";\n' : '') + 'window.TB_LICENSE_API = ' + JSON.stringify(lapi) + ';\nwindow.TB_LICENSE_PUBKEY = ' + JSON.stringify(lpub) + ';\n' + js;
const fonts = [['unbounded', 'Unbounded', [500, 700]], ['manrope', 'Manrope', [400, 500, 600, 700, 800]], ['jetbrains-mono', 'JetBrains Mono', [400, 500]]];
const out = path.join(root, 'www'); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
let css = '', missing = 0;
for (const [pkg, fam, ws] of fonts) for (const w of ws) {
  const f = `${pkg}-latin-${w}-normal.woff2`, src = path.join(root, 'node_modules', '@fontsource', pkg, 'files', f);
  if (!fs.existsSync(src)) { missing++; continue; }
  fs.copyFileSync(src, path.join(out, 'fonts', f));
  css += `@font-face{font-family:'${fam}';font-style:normal;font-weight:${w};font-display:swap;src:url('fonts/${f}') format('woff2')}\n`;
}
if (missing) console.warn(`Aviso: ${missing} arquivo(s) de fonte não encontrados (rode "npm install"). O app usará fontes do sistema.`);
/* Abertura (splash): vídeo oficial da animação do logotipo, copiado SEM alteração para www/splash/ e tocado localmente (sem internet). */
const splashSrc = path.join(root, 'assets', 'splash', 'gluxo-splash.mp4');
if (!fs.existsSync(splashSrc)) { console.error('ERRO: assets/splash/gluxo-splash.mp4 (animação oficial de abertura) não encontrado.'); process.exit(1); }
fs.mkdirSync(path.join(out, 'splash'), { recursive: true }); fs.copyFileSync(splashSrc, path.join(out, 'splash', 'gluxo-splash.mp4'));
/* Com as fontes locais presentes, o link para o Google Fonts é dispensável: sairia da rede e atrasaria a execução do app (e a abertura) sem internet. Sem as fontes locais ele continua como reserva. */
let headHtml = rd('src/head.html').replace('{{SPLASH}}', () => rd('src/splash.html').trim());
if (!missing) headHtml = headHtml.replace(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com[^>]*>\n?/, '');
const body = headHtml.replace('{{FONTS}}', () => css).replace('{{CSS}}', () => rd('src/style.css') + '\n' + rd('src/brand.css') + '\n' + rd('src/neon.css') + '\n' + rd('src/glucoform.css') + '\n' + rd('src/gauge.css') + '\n' + rd('src/buttons.css') + '\n' + rd('src/uipicker.css') + '\n' + rd('src/relogio.css') + '\n' + rd('src/tratamento.css') + '\n' + rd('src/ptr.css') + '\n' + rd('src/readmore.css') + '\n' + rd('src/bolus2.css') + '\n' + rd('src/bolusflow.css') + '\n' + rd('src/foodai.css') + '\n' + rd('src/foodtags.css') + '\n' + rd('src/insrem.css') + '\n' + rd('src/central-alertas.css') + '\n' + rd('src/timeline.css') + '\n' + rd('src/inshist.css') + '\n' + rd('src/acchat.css') + '\n' + rd('src/hypobubble.css') + '\n' + rd('src/hypotimer.css') + '\n' + rd('src/metricas.css') + '\n' + rd('src/premium.css') + '\n' + rd('src/premiumlock.css') + '\n' + rd('src/conta.css') + '\n' + rd('src/ds.css') + '\n' + rd('src/inicio.css') + '\n' + rd('src/analise.css') + '\n' + rd('src/correlacao.css') + '\n' + rd('src/descobertas.css') + '\n' + rd('src/refeicoes.css') + '\n' + rd('src/refcomp.css') + '\n' + rd('src/cards.css') + '\n' + rd('src/histcal.css') + '\n' + rd('src/conquistas-rec.css') + '\n' + rd('src/layout.css') + '\n' + rd('src/brand-ui.css') + '\n' + rd('src/conta.css') + '\n' + rd('src/saudacao.css') + '\n' + rd('src/experience3.css') + '\n' + rd('src/organizacao.css') + '\n' + rd('src/contexto.css') + '\n' + rd('src/gxhub.css') + '\n' + rd('src/modos.css') + '\n' + rd('src/relatorios.css') + '\n' + rd('src/examhist.css') + '\n' + rd('src/aictx.css') + '\n' + rd('src/consistencia.css') + '\n' + rd('src/evolucao.css') + '\n' + rd('src/inicio-compacto.css') + '\n' + rd('src/touch.css') + '\n' + rd('src/separadores.css')).replace('{{JS}}', () => js);
/* Escala de interface: no Claude o app é desenhado numa largura virtual maior e reduzido para caber. Aqui o mesmo efeito vem do CSS "zoom".
   Ajuste K: valores maiores deixam tudo menor (1 = tamanho nativo do Android). */
const K = 1.29;
const SCALE = `<style>html{zoom:${(1 / K).toFixed(4)}}</style>`;
fs.writeFileSync(path.join(out, 'index.html'), '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">' + SCALE + '<meta name="theme-color" content="#0a090c"></head><body>' + body + '</body></html>');
/* Biblioteca nutricional local: catálogo gerado por "node scripts/import-foods.js" (opcional; sem ele o app segue só com a biblioteca atual) */
const FLC = path.join(root, 'assets', 'foodlib', 'catalog.json');
if (fs.existsSync(FLC)) { fs.mkdirSync(path.join(out, 'foodlib'), { recursive: true }); fs.copyFileSync(FLC, path.join(out, 'foodlib', 'catalog.json')); const TG = path.join(root, 'assets', 'foodlib', 'tags.json'); if (fs.existsSync(TG)) fs.copyFileSync(TG, path.join(out, 'foodlib', 'tags.json')); console.log('www/foodlib/catalog.json'); }
console.log('www/index.html', Math.round(fs.statSync(path.join(out, 'index.html')).size / 1024) + ' KB');
