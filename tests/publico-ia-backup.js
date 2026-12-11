/* Verificações pontuais do build PÚBLICO (rode antes: node scripts/build-web.js --public): IA sem contexto de Bolus e backup do Bolus preservado. */
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
let falhas = 0;
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); if (!c) falhas++; };
if (!/window\.GLUXO_VERSAO = "publica"/.test(html)) { console.error('www não é build público'); process.exit(2); }
const sc = html.replace(/\/\*[\s\S]*?\*\//g, '');
const aic = (sc.match(/const AIC_AREAS = \{[\s\S]*?\n\};/) || [''])[0];
ok(aic.length > 0, 'AIC_AREAS encontrado');
ok(!/^\s*bolus\s*:/m.test(aic), 'AIC_AREAS sem a área "bolus"');
ok(/alimentos\s*:/.test(aic), 'AIC_AREAS tem a área "alimentos"');
const f = (sc.match(/function aicAreaOf\(route\) \{[\s\S]*?\n\}/) || [''])[0];
ok(/case 'bolus':\s*return 'alimentos'/.test(f), "aicAreaOf('bolus') devolve 'alimentos'");
ok(!/cálculo inteligente de bolus|calcular e salvar|Calcular e salvar/i.test(sc), 'sem textos de cálculo de bolus/“Calcular e salvar” na IA');
ok(!/IA preenche[^'"]*dose/i.test(sc), 'IA sem sugestão de dose');
ok(/formatVersion: 1, origem: 'registro'/.test(sc) && /bolus:\s*(?:blExport|\{)/.test(sc) || /state\.bolus|bolus\s*:/.test(sc), 'payload de backup inclui o Bolus');
ok(/RS_META = \[[^\]]*'bolus'/.test(sc), "RS_META inclui 'bolus' (restauração)");
ok(/await run\('bolus', 'Dados do Bolus'/.test(sc), 'restauração dos dados do Bolus presente');
process.exit(falhas ? 1 : 0);
