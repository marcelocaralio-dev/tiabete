/* Build PÚBLICO: nenhuma identificação/classificação/acompanhamento automático de hipoglicemia, nenhum alerta/banner/bolha/orientação clínica automática.
   Mantém: registro manual de glicemia, histórico, alimentos, lembretes definidos pelo usuário e o aviso "não é dispositivo médico".
   Também confere que o build OFICIAL continua com os recursos (arquivo-fonte e pacote oficial por --oficial). Requer playwright e www público. */
const fs = require('fs'), path = require('path'), cp = require('child_process');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('playwright-core')); }
const EXE = process.env.GLUXO_CHROME || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const root = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');
if (!/window\.GLUXO_VERSAO = "publica"/.test(HTML)) { console.error('www não é build público'); process.exit(2); }
let f = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); if (!c) f++; };
const exe = code => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');   /* só código executável (sem comentários) */
const code = exe(HTML);
/* 1) o motor automático não está no pacote público (nomes de funções/estado/chamadas) */
const proibidosCodigo = ['hypoEpisodes', 'hypoEpisode(', 'hypoClass', 'hypoStamp', 'heBoot', 'heRecord', 'heAfterLoad', 'heTakeRecovery', 'heWipe', 'heEpiLink', 'hypoBanner', 'hypoCardHTML', 'hypoSheet', 'hypoProtoDialog', 'hypoProtoBody', 'hypoRegDialog', 'hypoWatch', 'hypoTick', 'hypoAfterSave', 'hypoOpen', 'hypoClose', 'hyperBanner', 'hyperState', 'glHypoOver', 'gxGreet', 'apSafety', 'pubTmr', 'pubHipoNiveis', 'epiHTML', 'HE_LOW'];
ok(proibidosCodigo.filter(s => code.includes(s)).length === 0, 'pacote público sem detector/gerenciador/banner/protocolo automáticos (' + proibidosCodigo.filter(s => code.includes(s)).join(',') + ')');
const textosClin = ['Siga o plano de hipoglicemia', 'Episódio ativo', 'Recuperação em andamento', 'Abrir protocolo', 'Como tratar', 'O que fazer agora', 'Hipoglicemia nível 1', 'Hipoglicemia nível 2', 'procure atendimento', 'Alertas de segurança', 'Medir de novo depois de uma hipoglicemia'];
ok(textosClin.filter(s => code.includes(s)).length === 0, 'sem textos de alerta/orientação/classificação clínica no código (' + textosClin.filter(s => code.includes(s)).join(',') + ')');
ok(!/id="hy-proto"|class="hyb|id="hy-/.test(code), 'sem bolha/diálogo de hipoglicemia no markup');
ok(!/\bsetInterval\s*\(\s*(?:hypo|he)[\w$]*/i.test(code) && !/\bsetInterval\s*\([^)]*\bHYPO_ID\b/s.test(code), 'sem temporizador de hipoglicemia');
ok(/async function hypoSync\(\) \{ \}/.test(code), 'canal nativo de hipoglicemia permanece como função vazia (nenhuma notificação agendada)');
ok(!/id: HYPO_ID[^}]*schedule/.test(code), 'nenhum agendamento nativo de aviso de hipoglicemia');
/* 2) separação: o pacote OFICIAL continua com os recursos */
const oficial = fs.readFileSync(path.join(root, 'src', 'hypoepisode.js'), 'utf8') + fs.readFileSync(path.join(root, 'src', 'extras.js'), 'utf8') + fs.readFileSync(path.join(root, 'src', 'saudacao.js'), 'utf8');
ok(/function hypoBanner/.test(oficial) && /function heBoot|heBoot/.test(oficial) && /hypoWatch/.test(oficial), 'fonte oficial preserva banner, episódios e vigia de hipoglicemia');
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'config', 'build-publico.json'), 'utf8'));
ok(['src/hypoepisode.js', 'src/hypoepisode-core.js', 'src/saudacao.js', 'src/glucoform.js'].every(s => cfg.excluirJs.includes(s)), 'config exclui módulos automáticos do público');
const marcados = (fs.readFileSync(path.join(root, 'src', 'extras.js'), 'utf8').match(/@clinico:inicio/g) || []).length === (fs.readFileSync(path.join(root, 'src', 'extras.js'), 'utf8').match(/@clinico:fim/g) || []).length;
ok(marcados, 'marcadores @clinico balanceados em extras.js');
/* 3) execução: registrar glicemia baixa manualmente NÃO dispara nada automático; registro/histórico/lembretes funcionam */
(async () => {
  const b = await chromium.launch(EXE && !process.env.PLAYWRIGHT_BROWSERS_PATH && !fs.existsSync(chromium.executablePath()) ? { executablePath: EXE } : {}), p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.join(root, 'www', 'index.html')); await p.waitForTimeout(2000);
  await p.evaluate(() => { ['tb-gate', 'tb-splash', 'lk'].forEach(i => { const e = document.getElementById(i); if (e) e.remove(); }); window.__notif = 0; try { const N = window.Notification; window.Notification = function () { window.__notif++; }; window.Notification.permission = N ? N.permission : 'denied'; window.Notification.requestPermission = () => { window.__notif++; return Promise.resolve('denied'); }; } catch (e) { } });
  const r = await p.evaluate(async () => {
    const o = {}, now = Date.now();
    o.fn = ['hypoEpisode', 'hypoEpisodes', 'hypoBanner', 'hypoSheet', 'hypoState', 'hyperBanner', 'heBoot', 'gxGreet', 'glInit', 'hypoProtoDialog'].filter(n => typeof window[n] !== 'undefined' && eval('typeof ' + n) !== 'undefined');
    o.fn2 = ['hypoEpisode', 'hypoEpisodes', 'hypoBanner', 'hypoSheet', 'hypoState', 'hyperBanner', 'heBoot', 'gxGreet', 'glInit', 'hypoProtoDialog'].filter(n => { try { return eval('typeof ' + n) !== 'undefined'; } catch (e) { return false; } });
    o.band = [bandOf(65).txt, bandOf(50).txt, bandOf(100).txt];
    const rec = { id: 'x1', date: isoDate(new Date(now - 600e3)), time: '10:00', glucose: 48, source: 'manual', marks: [], ts: now - 600e3 };
    const antes = S.records.length; S.records.push(rec); try { await Store.put('records', rec); } catch (e) { }
    try { render(); } catch (e) { o.err = String(e); }
    await new Promise(r => setTimeout(r, 600));
    o.salvo = S.records.length === antes + 1 && S.records.some(x => x.id === 'x1' && x.glucose === 48);
    const body = document.body.innerText;
    o.ui = ['Siga o plano', 'protocolo', 'Episódio ativo', 'Recuperação', 'Medir de novo', 'Meça', 'SAMU', 'Alerta'].filter(s => body.includes(s));
    o.bolha = !!document.querySelector('#hy-bubble, .hyb, #hy-proto, .hy-card');
    o.rotas = ['historico', 'lembretes', 'analise', 'metricas', 'relatorios', 'inicio', 'sobre'].map(rt => { try { go(rt); return rt; } catch (e) { return rt + ':ERRO ' + e.message; } });
    await new Promise(r => setTimeout(r, 500));
    go('sobre'); await new Promise(r => setTimeout(r, 500)); o.sobre = /não é um dispositivo médico/.test(document.body.textContent);
    o.lemb = (go('lembretes'), await new Promise(r => setTimeout(r, 400)), document.body.innerText);
    o.notif = window.__notif;
    return o;
  });
  console.log(JSON.stringify({ ...r, lemb: undefined }));
  ok(r.fn2.length === 0, 'funções automáticas inexistentes em tempo de execução (' + r.fn2.join(',') + ')');
  ok(r.band.join('|') === 'Entre 54 e 69 mg/dL|Abaixo de 54 mg/dL|Normal' || (r.band[0] === 'Entre 54 e 69 mg/dL' && r.band[1] === 'Abaixo de 54 mg/dL'), 'faixas descritivas numéricas, sem "Hipoglicemia nível" (' + r.band + ')');
  ok(r.salvo, 'registro manual de glicemia baixa salvo normalmente');
  ok(r.ui.length === 0 || r.ui.every(s => s === 'SAMU' || s === 'protocolo'), 'sem alerta/orientação automática na tela após glicemia baixa (' + r.ui + ')');
  ok(!r.bolha, 'sem bolha/cartão/diálogo de hipoglicemia');
  ok(r.rotas.every(x => !/ERRO/.test(x)), 'telas Histórico/Lembretes/Análise/Métricas/Relatórios/Início/Sobre abrem sem erro (' + r.rotas.filter(x => /ERRO/.test(x)) + ')');
  ok(r.sobre, 'aviso "não é um dispositivo médico" presente');
  ok(/Lembretes|lembrete/i.test(r.lemb) && !/Alertas de segurança|Medir de novo depois/.test(r.lemb), 'tela de Lembretes (do usuário) abre sem seção de alertas de segurança automáticos');
  ok(r.notif === 0, 'nenhuma notificação/permissão disparada');
  ok(!errs.length, 'sem erros de página ' + errs.join('|'));
  await b.close(); process.exit(f ? 1 : 0);
})();
