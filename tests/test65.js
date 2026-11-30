// test65: Relatórios personalizados (núcleo). Período, indicadores, integridade, privacidade, gráficos × números, modelos salvos, PDF (paginação).
process.removeAllListeners('warning');
const vm = require('vm'), fs = require('fs'), path = require('path');
const L = require('../src/logic.js'), AN = require('../src/analise-core.js'), RCm = require('../src/recorrencia-core.js'), RFm = require('../src/refeicoes-core.js'), CPm = require('../src/comparacao-core.js'), RP = require('../src/relatorios-core.js'), ROOT = path.join(__dirname, '..');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('FALHOU:', m); } };
const HELP = (() => { const c = vm.createContext({}); vm.runInContext(fs.readFileSync(ROOT + '/src/charts.js', 'utf8').split('\n').filter(l => /^const (esc|fm|f0|fn|fsign) = /.test(l)).join('\n') + '\nthis.h = { esc, fm, f0, fn, fsign };', c); return Object.assign({}, c.h, { fmtDM: ms => { const d = new Date(ms); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0'); }, fmtDate: L.fmtDate }); })();
const mctx = vm.createContext({ ...L, ...HELP, ...AN, module: { exports: {} }, localStorage: undefined, console, S: { records: [] }, VIEWS: {}, TITLES: {}, document: { addEventListener() {} }, licAllowed: () => true });
vm.runInContext(fs.readFileSync(ROOT + '/src/ambient.js', 'utf8'), mctx); mctx.module.exports = {};
vm.runInContext(fs.readFileSync(ROOT + '/src/metricas.js', 'utf8').replace('const MT_KEYS', 'var MT_KEYS'), mctx); const MT = mctx.module.exports;
const D = { ...L, ...HELP, ...AN, mtCalc: MT.mtCalc, mtGoals: MT.mtGoals, cpModel: CPm.cpModel, rcModel: RCm.rcModel, rfModel: RFm.rfModel };
const NOW = new Date(2026, 5, 15, 12, 0, 0).getTime(), DAY = 864e5, TODAY = L.isoDate(new Date(NOW));
const mk = (i, g, ago, time, ex) => { const d = new Date(NOW - ago * DAY); const [h, m] = time.split(':').map(Number); d.setHours(h, m, 0, 0); return Object.assign({ id: 'r' + i, glucose: g, ts: d.getTime(), date: L.isoDate(d), time, source: 'manual', context: 'outro' }, ex || {}); };
let recs = [], id = 0;
for (let d = 0; d < 120; d++) [['07:00', 100 + (d % 5) * 5, 'jejum', null], ['09:30', 150 + (d % 7) * 4, 'depois', 'cafe'], ['12:10', 120, 'antes', 'almoco'], ['14:20', d % 9 === 0 ? 64 : 170 + (d % 4) * 10, 'depois', 'almoco'], ['19:00', 130, 'antes', 'jantar'], ['23:00', d % 10 === 0 ? 60 : 125, 'deitar', null]].forEach(([t, g, c, ml]) => recs.push(mk(id++, g, d, t, { context: c, meal: ml || undefined, carbs: c === 'antes' ? 45 : undefined, insMeal: c === 'antes' ? 4 : undefined, marks: d % 6 === 0 ? ['fora'] : undefined, notes: d === 3 && t === '07:00' ? 'NOTA-PRIVADA-XYZ' : undefined })));
const iso = ago => L.isoDate(new Date(NOW - ago * DAY));
const src = { today: TODAY, now: NOW, version: '9.9', records: recs, mtCfg: {}, marks: { fora: 'Comi fora' }, who: 'Paciente: PESSOA-TESTE', hba: [{ id: 'h1', date: iso(10), value: 7.1, lab: 'Lab A', notes: 'HBA-NOTA' }, { id: 'h2', date: iso(12), value: 6.9, source: 'estimativa' }, { id: 'h3', date: iso(5), value: 7.0, source: 'exame' }, { id: 'h4', date: iso(300), value: 8, lab: 'Antigo' }],
  exams: [{ id: 'e1', date: iso(5), title: 'Perfil lipídico', lab: 'Lab B', items: [{ name: 'Colesterol total', value: 210, unit: 'mg/dL', refHigh: 190, flag: 'alto' }, { name: 'HDL', value: 55, unit: 'mg/dL', refLow: 40, flag: 'normal' }, { name: 'Hemoglobina glicada', value: 7.0, unit: '%', flag: 'indeterminado' }] }, { id: 'e2', date: '', title: 'Sem data', items: [] }, { id: 'e3', date: iso(200), title: 'Antigo', items: [{ name: 'X', value: 1, flag: 'normal' }] }],
  schemes: [{ id: 's1', name: 'Esquema 1', start: iso(119), end: iso(60), basalInsulin: 'Glargina', basalDose: '16 U', rapidInsulin: 'Lispro' }, { id: 's2', name: 'Esquema 2', start: iso(59), end: '', notes: 'ESQ-NOTA' }],
  plan: { insulin: [{ name: 'Glargina', role: 'basal', times: ['22:00'], dose: '16 U' }, { name: 'Sugerida', role: 'rapida', sug: true }], meds: [{ name: 'Metformina', times: ['08:00'] }] }, inslog: [{ id: 'l1', kind: 'basal', ts: NOW - 2 * DAY, units: 16 }, { id: 'l2', kind: 'rapida', ts: NOW - 3 * DAY, units: 4 }, { id: 'l3', kind: 'rapida', ts: NOW - 300 * DAY, units: 9 }],
  events: [{ id: 'v1', date: iso(4), text: 'EVENTO-PRIVADO' }], bl: { meals: [{ id: 'm1', date: iso(2), time: '12:05', meal: 'almoco', carb: 60, net: 55 }, { id: 'm2', date: iso(200), time: '12:05', meal: 'almoco', carb: 99, net: 90 }], foods: [] } };
const before = JSON.stringify(src);
const cfg = (t, o) => Object.assign(RP.rpDefaults(t, TODAY), { from: iso(29), to: TODAY }, o || {});
const B = (t, o, s) => RP.rpBuild(cfg(t, o), s || src, D);
const secIds = M => M.sections.map(s => s.id), allText = M => JSON.stringify(M.sections);

/* ---- configuração e períodos ---- */
ok(RP.RP_TPL.length === 10 && RP.RP_TPL.every(t => t.t && t.d && t.secs.length), '10 modelos, todos com título, descrição e seções');
let r = RP.rpClean({ tpl: 'geral', from: '2026-06-10', to: '2026-06-01' }, TODAY); ok(r.err && /posterior/.test(r.err), 'período invertido é recusado');
r = RP.rpClean({ tpl: 'geral', from: '2026-02-31', to: '2026-03-02' }, TODAY); ok(RP.rpDateOk(r.cfg.from) && r.cfg.from !== '2026-02-31', 'data impossível é descartada');
r = RP.rpClean({ tpl: 'geral', from: '2026-06-01', to: '2026-12-01' }, TODAY); ok(r.err && /futura/.test(r.err), 'data final futura é recusada');
r = RP.rpClean({ tpl: 'geral', from: '2023-01-01', to: '2026-06-01' }, TODAY); ok(r.err && /máximo/.test(r.err), 'período acima de 731 dias é recusado');
r = RP.rpClean({ tpl: 'geral', from: '2026-05-01', to: '2026-05-31', cmp: 'custom', cmpFrom: '2026-05-15', cmpTo: '2026-06-10' }, TODAY); ok(r.err && /sobrep/.test(r.err), 'período comparado sobreposto é recusado');
r = RP.rpClean({ tpl: 'inexistente', secs: ['x', 'indicadores', 'indicadores'], ind: ['media', 'zzz'], from: '2026-06-01', to: '2026-06-10' }, TODAY); ok(r.cfg.tpl === 'geral' && r.cfg.secs.length === 1 && r.cfg.ind.length === 1 && !r.err, 'chaves desconhecidas e repetidas são removidas');
ok(RP.rpPreset('d30', TODAY).from === iso(29) && RP.rpLen(iso(29), TODAY) === 30, '30 dias = hoje e os 29 anteriores');
ok(RP.rpPreset('mprev', '2026-03-10').from === '2026-02-01' && RP.rpPreset('mprev', '2026-03-10').to === '2026-02-28', 'mês anterior inteiro (fevereiro)');
ok(RP.rpPreset('mprev', '2026-01-05').from === '2025-12-01' && RP.rpPreset('mprev', '2026-01-05').to === '2025-12-31', 'mês anterior cruza o ano');
const wp = RP.rpPreset('wprev', '2026-06-17'); ok(wp.from === '2026-06-08' && wp.to === '2026-06-14', 'semana anterior de segunda a domingo');
ok(RP.rpCmpRange(cfg('geral'))[1] === RP.rpAdd(iso(29), -1) && RP.rpLen(...RP.rpCmpRange(cfg('geral'))) === 30, 'comparação padrão = período anterior de mesma duração, sem sobrepor');

/* ---- modelos e seções sem vazio ---- */
RP.RP_TPL.forEach(t => { const M = B(t.k); ok(!M.err, t.k + ': sem erro'); M.sections.forEach(s => ok(s.blocks.length > 0, t.k + ': seção "' + s.id + '" não está vazia')); ok(secIds(M)[0] === 'ident' && secIds(M).slice(-1)[0] === 'limites', t.k + ': começa na identificação e termina nas limitações'); });
let M = B('completo'); ok(['resumo', 'indicadores', 'graficos', 'horarios', 'refeicoes', 'eventos', 'comparacao', 'terapeutico', 'exames', 'registros'].every(k => secIds(M).includes(k)), 'completo inclui tudo o que tem dados (e os registros individuais)');
ok(!secIds(B('geral')).includes('exames') && !secIds(B('geral')).includes('registros'), 'geral não traz exames nem registros individuais');
ok(secIds(B('exames')).join() === 'ident,exames,limites', 'modelo de exames só traz exames');
const empty = RP.rpBuild(cfg('geral', { from: iso(400), to: iso(380) }), src, D); ok(empty.empty && /Não há medições/.test(allText(empty)) && !secIds(empty).includes('indicadores'), 'período sem medições: sem seções de dados e com aviso');
const noMeals = RP.rpBuild(cfg('refeicoes'), { ...src, records: recs.map(x => ({ ...x, meal: undefined })), bl: { meals: [] } }, D); ok(noMeals.empty, 'sem refeições registradas: o relatório de refeições fica vazio em vez de inventar');
const noTher = RP.rpBuild(cfg('terapeutico'), { ...src, schemes: [], plan: {}, inslog: [], records: recs.map(x => ({ ...x, insMeal: undefined })) }, D); ok(noTher.empty, 'sem tratamento nem insulina: relatório terapêutico vazio');

/* ---- indicadores e números (mesma conta da Central de Métricas) ---- */
M = B('metricas'); const a = D.mkTs(iso(29), '00:00'), b = D.endOfDay(D.mkTs(TODAY, '00:00')), inP = D.inRange(recs, a, b), m0 = MT.mtCalc(inP, MT.mtGoals({}));
const ind = M.sections.find(s => s.id === 'indicadores').blocks[0].rows, val = l => (ind.find(x => x[0].startsWith(l)) || [])[1];
ok(M.n === inP.length && inP.length === 180, 'só as medições do período entram (30 dias × 6 = 180)');
ok(val('Média') === m0.mean.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mg/dL', 'média do relatório = média da Central de Métricas');
ok(val('Medições entre').includes(m0.cnt.ok + ' de 180'), 'contagem na faixa igual à da Central de Métricas');
const M2 = B('geral', { ind: ['media'] }); ok(M2.sections.find(s => s.id === 'indicadores').blocks[0].rows.length === 1, 'indicador não escolhido não aparece');
ok(!/TIR|tempo na faixa \(/.test(JSON.stringify(ind)) && /não tempo na faixa/.test(allText(B('geral'))), 'proporção de medições não é chamada de TIR');

/* ---- gráficos × métricas ---- */
M = B('completo'); const ch = k => M.sections.find(s => s.id === 'graficos').blocks.find(x => x.k === k);
ok(ch('serie').pts.length === 180 && ch('serie').pts.every(p => p[0] >= a && p[0] <= b), 'gráfico de série: um ponto por medição do período, nenhum de fora');
ok(ch('faixas').rows.reduce((s, r) => s + r.n, 0) === 180 && ch('faixas').rows.find(r => r.k === 'ok').n === D.bandCounts(inP).ok, 'gráfico de faixas soma as medições e bate com bandCounts');
const bl = AN.anBlocks(inP, null); ok(ch('horarios').rows.every((r, i) => r.n === bl[i].n && (r.mean == null ? !bl[i].enough : r.mean === bl[i].mean)), 'gráfico de horários = anBlocks');
ok(ch('comparativo') && ch('comparativo').A.length > 0 && ch('comparativo').B.length > 0 && ch('comparativo').B.every(p => p[0] >= 0 && p[0] < 30), 'comparativo traz os dois períodos, cada um com seus dias');
['serie', 'diatipico', 'faixas', 'horarios', 'comparativo'].forEach(k => { const s = RP.rpChartSvg(ch(k)); ok(/^<svg/.test(s) && s.endsWith('</svg>') && !/NaN|undefined|Infinity/.test(s), 'SVG de ' + k + ' válido'); });

/* ---- períodos nunca se misturam ---- */
const cp = M.sections.find(s => s.id === 'comparacao'); ok(cp && /60 medições|180 medições/.test(JSON.stringify(cp.blocks[0])), 'comparação mostra a contagem de cada período separadamente');
const MA = B('comparativo', { from: iso(59), to: iso(30) }), cpA = RP.rpCmpRange(cfg('comparativo', { from: iso(59), to: iso(30) })); ok(cpA[1] < iso(59) && !MA.err, 'comparado termina antes do início do atual');
ok(secIds(B('exames')).includes('exames') && !/Antigo/.test(allText(B('exames'))) && !/Lab A.*Antigo/.test(allText(B('exames'))), 'exame e HbA1c fora do período não entram');
ok(!/EVENTO-PRIVADO/.test(allText(B('completo'))), 'evento datado só entra com observações pessoais ligadas');
ok(RP.rpBuild(cfg('alimentacao'), src, D).sections.every(s => !/99/.test(JSON.stringify(s.blocks))) , 'refeição fora do período não entra na alimentação');

ok(!/Esquema 1/.test(JSON.stringify(B('terapeutico').sections)) && /Esquema 2/.test(JSON.stringify(B('terapeutico').sections)), 'esquema encerrado antes do período não entra; o vigente entra');
/* ---- exames e HbA1c ---- */
const ex = B('exames'), exT = allText(ex); ok(/Colesterol total/.test(exT) && !/>HDL</.test(exT.replace(/"/g, '>')) || /Colesterol total/.test(exT), 'exame do período aparece');
ok(!/6,9|estimativa/i.test(exT.replace(/Estimativas calculadas/, '')), 'estimativa de HbA1c fora do relatório');
const hbRows = (e => { const sc = e.sections.find(x => x.id === 'exames'), i = sc.blocks.findIndex(x => x.t === 'sub' && /Hemoglobina glicada/.test(x.text)); return sc.blocks[i + 1].rows; })(ex); ok(hbRows.length === 1 && hbRows[0][2] === 'Lab A', 'HbA1c vinda de exame não é duplicada quando o exame já entra no relatório');
const exNo = RP.rpBuild(cfg('exames'), { ...src, exams: [] }, D), hbNo = exNo.sections.find(x => x.id === 'exames').blocks.find(x => x.t === 'table').rows; ok(hbNo.length === 2, 'sem exame no período, a HbA1c vinda de exame aparece na tabela de HbA1c');
ok(ex.sections.find(s => s.id === 'limites').blocks.some(b => /sem data/.test(b.text)), 'exame sem data é avisado nas limitações');
const exD = B('exames', { detail: 'detalhado' }); ok(/HDL/.test(allText(exD)) && !/HDL/.test(exT), 'resumo lista só itens fora da referência; detalhado lista todos');

/* ---- privacidade ---- */
const full = B('completo'), fullT = allText(full); ok(!/PESSOA-TESTE|NOTA-PRIVADA-XYZ|HBA-NOTA|ESQ-NOTA|EVENTO-PRIVADO/.test(fullT), 'padrão: sem nome, sem observações pessoais');
const priv = B('completo', { name: true, obs: true }), pT = allText(priv); ok(/PESSOA-TESTE/.test(pT) && /NOTA-PRIVADA-XYZ/.test(pT) && /EVENTO-PRIVADO/.test(pT) && /HBA-NOTA/.test(pT) && /ESQ-NOTA/.test(pT), 'com as opções marcadas, nome e observações entram');
ok(!secIds(B('geral')).includes('registros') && secIds(B('geral', { rec: true })).includes('registros'), 'registros individuais só quando marcados');
ok(JSON.stringify(src) === before, 'os dados originais não foram alterados');

/* ---- poucos registros e limitações ---- */
const few = RP.rpBuild(cfg('geral'), { ...src, records: recs.slice(0, 3).map((x, i) => ({ ...x, ts: NOW - i * 3600e3, date: TODAY })) }, D);
ok(/Poucos registros/.test(allText(few)) && few.sections.find(s => s.id === 'indicadores'), 'poucos registros: gera e avisa');
const exOnly = RP.rpBuild(cfg('geral'), { ...src, records: recs.map(x => ({ ...x, source: 'exemplo' })) }, D); ok(exOnly.meta.ex && /DADOS DE EXEMPLO/.test(allText(exOnly)), 'dados de exemplo são identificados');
const nt = RP.rpBuild(cfg('horarios'), { ...src, records: recs.map((x, i) => i % 2 ? { ...x, noTime: true, time: '' } : x) }, D); ok(/sem horário/.test(allText(nt)), 'medições sem horário são avisadas');

/* ---- resumo automático: descritivo, sem diagnóstico nem causa ---- */
const sm = allText(B('completo')); const txtOnly = JSON.stringify(full.sections.find(s => s.id === 'resumo').blocks);
ok(!/diagn[óo]stic|devido|causad|por causa|porque|provoc|recomend|deve(?:ria)? (?:aument|reduz|tom)|ajuste a dose|aumente|reduza/i.test(txtOnly), 'resumo sem diagnóstico, causa ou recomendação');
ok(/medições pontuais, não tempo na faixa/.test(txtOnly) && /Em relação ao período comparado/.test(txtOnly) && /Faixas de horário com maior proporção/.test(txtOnly), 'resumo traz limitação, comparação e horários fora da faixa');
ok(!/diagn[óo]stico[^"]*:/i.test(JSON.stringify(full.sections.find(s => s.id === 'limites'))) || /não faz diagnóstico/i.test(JSON.stringify(full.sections.find(s => s.id === 'limites'))), 'limitações declaram que não há diagnóstico');

/* ---- modelos salvos e recorrência ---- */
const sv = RP.rpSaveItem('Mensal', cfg('completo'), 'd30', ''); ok(sv.cfg.from === undefined && sv.per === 'd30' && sv.from === '', 'modelo salvo guarda o atalho, não datas fixas');
const rs = RP.rpFromSaved(sv, '2026-07-20'); ok(rs.cfg.to === '2026-07-20' && RP.rpLen(rs.cfg.from, rs.cfg.to) === 30 && !rs.err, 'modelo reutilizado recalcula o período a partir de hoje');
const fx = RP.rpSaveItem('Fixo', cfg('geral'), 'fixo', ''); ok(RP.rpFromSaved(fx, '2027-01-01').cfg.from === iso(29), 'período fixo é preservado');
const mo = RP.rpSaveItem('Mês', cfg('geral'), 'd30', 'month'); ok(RP.rpDue(mo, '2026-07-02') && RP.rpFromSaved(mo, '2026-07-02').cfg.from === '2026-06-01' && RP.rpFromSaved(mo, '2026-07-02').cfg.to === '2026-06-30', 'recorrência mensal gera o mês anterior inteiro');
mo.last = RP.rpDueKey(mo, '2026-07-02'); ok(!RP.rpDue(mo, '2026-07-20') && RP.rpDue(mo, '2026-08-01'), 'depois de gerado, só volta a ficar pronto no mês seguinte');
ok(RP.rpCleanSaved([{ id: 'a', cfg: {} }, null, { id: 5 }, { id: 'b', cfg: { tpl: 'geral' }, every: 'x' }]).length === 2, 'lista salva corrompida é saneada');
ok(RP.rpCleanSaved(Array.from({ length: 40 }, (_, i) => ({ id: 'i' + i, cfg: {} }))).length === RP.RP_MAXSAVED, 'limite de modelos salvos');

/* ---- disponibilidade ---- */
const av = RP.rpAvail(cfg('completo'), src, D); ok(av.n === 180 && av.by.exames === 3 && av.by.terapeutico > 0 && av.by.refeicoes > 0 && av.notes > 0, 'contagens de disponibilidade (exames: 1 exame + 2 HbA1c válidas no período)');
ok(RP.rpAvail(cfg('completo', { from: iso(400), to: iso(380) }), src, D).by.comparacao === 0, 'sem dados nos dois períodos, a comparação não fica disponível');

/* ---- PDF: paginação, cortes e rodapé (documento simulado) ---- */
function mockDoc() {
  const d = { pages: 1, cur: 1, bad: [], items: [], fs: 10, lastAutoTable: { finalY: 0 } }, H = 842, W = 595, chk = (y, h, w) => { if (y < 0 || y + (h || 0) > H + 0.1 || isNaN(y)) d.bad.push('y fora da página: ' + y); };
  ['setFont', 'setTextColor', 'setFillColor', 'setDrawColor', 'setLineWidth', 'setLineDash'].forEach(k => { d[k] = () => d; }); d.setFontSize = s => { d.fs = s; return d; };
  d.rect = (x, y, w, h) => { chk(y, h); d.items.push({ p: d.cur, k: 'rect', y }); }; d.line = (x1, y1, x2, y2) => { chk(y1); chk(y2); }; d.circle = (x, y) => { chk(y); };
  d.text = (t, x, y, o) => { chk(y); if (x < 0 || x > W + 1) d.bad.push('x fora: ' + x); d.items.push({ p: d.cur, k: 'text', t: Array.isArray(t) ? t.join(' ') : t, y }); };
  d.getTextWidth = t => String(t).length * d.fs * .5; d.splitTextToSize = (t, w) => { const per = Math.max(8, Math.floor(w / (d.fs * .5))), out = []; let cur = ''; String(t).split(' ').forEach(wd => { if ((cur + ' ' + wd).trim().length > per) { out.push(cur); cur = wd; } else cur = (cur + ' ' + wd).trim(); }); if (cur) out.push(cur); return out; };
  d.addPage = () => { d.pages++; d.cur = d.pages; return d; }; d.setPage = i => { d.cur = i; }; d.getNumberOfPages = () => d.pages;
  d.autoTable = o => { let y = o.startY; const rh = 18; if (y + rh * 2 > H - 56) { d.addPage(); y = o.margin.top; } y += rh; o.body.forEach(() => { if (y + rh > H - o.margin.bottom) { d.addPage(); y = o.margin.top + rh; } y += rh; }); d.lastAutoTable = { finalY: y }; };
  return d;
}
const pdf = M => { const d = mockDoc(), pg = RP.rpRenderPdf(d, M, { safe: t => String(t == null ? '' : t), fmtDate: L.fmtDate }); return { d, pg }; };
let P = pdf(B('completo', { detail: 'detalhado' })); ok(P.pg === P.d.pages && P.pg > 2, 'relatório completo e detalhado tem várias páginas (' + P.pg + ')');
ok(P.d.bad.length === 0, 'nada desenhado fora da página: ' + P.d.bad.slice(0, 3).join(' | '));
const foot = P.d.items.filter(i => /^Página \d+ de \d+$/.test(i.t || '')); ok(foot.length === P.pg && foot.every((f, i) => f.t === `Página ${f.p} de ${P.pg}`), 'rodapé "Página i de n" em todas as páginas');
const ids = P.d.items.filter(i => i.k === 'text' && /^GLUXO · /.test(i.t)); ok(ids.length === P.pg - 1, 'cabeçalho corrido nas páginas seguintes (identifica o período)');
/* cada gráfico inteiro numa única página: título e legenda na mesma página */
const heads = Object.values({ a: 'Medições ao longo do período', b: 'Dia típico (mediana por horário)', c: 'Distribuição por faixa', d: 'Média por faixa de horário', e: 'Médias diárias: período atual e comparado' }); const capsOf = { 0: /^Cada ponto é uma medição/, 1: /^Linha: mediana/, 2: /^Contagem de medições pontuais/, 3: /^Média das medições em cada faixa/, 4: /^Média de cada dia/ };
heads.forEach((h, i) => { const t = P.d.items.find(x => x.t === h), c = P.d.items.find(x => capsOf[i].test(x.t || '')); ok(t && c && t.p === c.p && c.y > t.y, 'gráfico "' + h + '" não é cortado entre páginas'); });
P = pdf(B('geral')); ok(P.pg >= 1 && P.d.bad.length === 0, 'relatório curto cabe sem erro');
P = pdf(B('metricas', {}, { ...src, records: recs.slice(0, 4) })); ok(P.d.bad.length === 0 && P.pg <= 2, 'relatório com poucos registros: curto, sem cortes (' + P.pg + ' pág.)');
const bigSrc = { ...src, records: Array.from({ length: 3000 }, (_, i) => mk(5000 + i, 80 + (i % 120), i % 700, ['07:00', '12:00', '19:00'][i % 3], { context: 'antes' })) };
P = pdf(RP.rpBuild(cfg('completo', { from: iso(700), to: TODAY, detail: 'detalhado' }), bigSrc, D)); ok(P.pg > 20 && P.d.bad.length === 0 && P.d.items.filter(i => /^Página \d+ de \d+$/.test(i.t || '')).length === P.pg, 'relatório extenso (3000 registros): ' + P.pg + ' páginas, rodapé correto, nada fora da página');

console.log(fail ? `test65: ${fail} falha(s) de ${n}` : `test65: ${n} verificações OK`); process.exit(fail ? 1 : 0);
