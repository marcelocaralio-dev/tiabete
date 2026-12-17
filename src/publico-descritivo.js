/* ================= GLUXO · telas DESCRITIVAS do build PÚBLICO =================
   Só entra com "node scripts/build-web.js --public". O build oficial nunca inclui este arquivo.
   Substitui os módulos analíticos excluídos (config/build-publico.json): apenas números do que foi registrado, sem episódios, padrões,
   classificação, comparação interpretativa ou recomendação. Dados salvos por versões completas são mantidos como estão. */
TITLES.analise = 'Resumo dos registros';
let PA_RANGE = '30';
const paReal = () => (S.records || []).filter(r => r && r.source !== 'exemplo' && typeof r.glucose === 'number');
function viewAnalise() {
  const all = paReal(), recs = PA_RANGE === 'all' ? all : inRange(all, startOfDay(addDays(Date.now(), 1 - +PA_RANGE)), endOfDay(Date.now())), s = stats(recs);
  const row = (t, v) => `<tr><td>${t}</td><td class="num">${v}</td></tr>`, mg = x => x == null ? '—' : fm(x) + ' mg/dL';
  const seg = [['7', '7 dias'], ['30', '30 dias'], ['90', '90 dias'], ['all', 'Tudo']].map(([v, l]) => `<button type="button" data-act="pa-range" data-v="${v}" aria-pressed="${PA_RANGE === v}">${l}</button>`).join('');
  let h = banners() + `<div class="seg" role="group" aria-label="Período">${seg}</div>`;
  if (!recs.length) return h + `<div class="card" style="margin-top:12px">${emptyBlock('Sem medições neste período', 'Registre uma glicemia ou escolha outro período.')}</div>`;
  h += `<div class="card" style="margin-top:12px"><div class="tbl-wrap"><table class="t"><tbody>${row('Medições', s.n)}${row('Dias com registro', new Set(recs.map(r => r.date)).size)}${row('Média', mg(s.mean))}${row('Desvio-padrão', mg(s.sd))}${row('Menor', mg(s.min))}${row('Maior', mg(s.max))}</tbody></table></div></div>`;
  h += `<h2 class="sec">Medições por faixa numérica</h2><div class="card">${distBars(recs, false, true)}<p class="hint" style="margin:10px 0 0">Contagem das medições registradas. Não é avaliação clínica.</p></div>`;
  return h + `<div class="stack" style="margin-top:12px"><button class="btn full" data-act="go" data-r="historico">Ver histórico</button><button class="btn full" data-act="go" data-r="relatorios">Exportar PDF ou Excel</button></div>`;
}
document.addEventListener('click', e => { const el = e.target.closest('[data-act="pa-range"]'); if (el) { PA_RANGE = el.dataset.v; render(); } });

/* Conquista preservada: constância de registro (dias seguidos com pelo menos uma medição, qualquer valor). */
const paDay = d => Math.round(Date.parse(d + "T00:00:00Z") / 86400000);
function paStreak(records, todayIso) {
  const days = [...new Set(records.map(r => r.date).filter(Boolean))].map(paDay).sort((a, b) => a - b), t = paDay(todayIso);
  let run = 0, best = 0, last = null;
  for (const d of days) { if (d > t) break; run = last != null && d === last + 1 ? run + 1 : 1; last = d; if (run > best) best = run; }
  return { now: last != null && t - last <= 1 ? run : 0, best };
}
function viewConquistas() {
  const x = paStreak(paReal(), isoDate(new Date()));
  return banners() + `<div class="card"><b>Constância de registro</b><p class="hint" style="margin:6px 0 10px">Dias seguidos com pelo menos uma medição registrada, qualquer que seja o valor.</p><p>Sequência atual: <b class="num">${x.now}</b> · Maior sequência: <b class="num">${x.best}</b></p></div>
    <div class="stack" style="margin-top:12px">${[7, 14, 30, 90].map(n => `<div class="card"><div class="row sp"><span>${n} dias seguidos</span><span class="num">${x.best >= n ? 'Alcançada' : Math.min(x.best, n) + ' de ' + n}</span></div></div>`).join('')}</div>`;
}

/* ---- Exames: só o que foi cadastrado (valores e referência impressa no laudo). Sem leitura por IA, nota ou comentário. ---- */
function viewExames() {
  const act = typeof ehTopActions === 'function' ? ehTopActions(false) : { reg: '' };
  let h = banners() + `<p class="hint" style="margin:0 0 12px">Registre resultados de exames à mão e acompanhe cada item ao longo do tempo.</p><div class="stack">${act.reg}</div>`;
  if (typeof ehSection === 'function') h += ehSection();
  if (exLaudos().length) h += `<h2 class="sec">Laudos já guardados</h2><div class="stack">${exSorted().map(e => `<button class="btn full" data-act="ex-open" data-id="${e.id}">${e.date ? fmtDate(e.date) + ' · ' : ''}${esc(exLabel(e))}</button>`).join('')}</div>`;
  return h;
}
function viewExame() {
  const e = S.exams.find(x => x.id === S.ex.id);
  if (!e) return `<div class="card">${emptyBlock('Exame não encontrado', 'Volte à lista de exames.', '<br><br><button class="btn" data-act="go" data-r="exames">Ver exames</button>')}</div>`;
  return `<div class="card"><div class="eyebrow">${e.date ? fmtDate(e.date) : 'Data não identificada'}${e.lab ? ' · ' + esc(e.lab) : ''}</div><b>${esc(e.title)}</b><div class="row" style="margin-top:12px"><button class="btn sm" data-act="ex-edit" data-id="${e.id}">${e.date ? 'Editar dados' : 'Informar a data'}</button></div></div>
    <div class="gx-exi-list" style="margin-top:12px">${pubSemObs(e).items.map(itemRow).join('')}</div>`;
}
function viewComparar() { return viewExames(); }
async function processExamFile() { }
async function processExamText() { }
async function genNarrative() { }
async function ehAsk() { }

/* ---- Dados guardados por recursos que não existem nesta versão: apenas preservados (backup e restauração sem perda). ---- */
let paMetricsCfg, rwReady = false;
function mtLoadCfg(v) { paMetricsCfg = v; }
function mtCfgExport() { return paMetricsCfg; }
function rpCleanSaved(list) { return Array.isArray(list) ? list.filter(x => x && typeof x === 'object') : []; }
function dcLoad() { }
function cwRestore(r, replace) {
  const cur = rwState(), mine = replace ? {} : Object.assign({}, cur), cust = (mine.cust || []).concat((r.cust || []).filter(c => c && !(mine.cust || []).some(x => x.id === c.id)));
  if (replace) Object.keys(cur).forEach(k => delete cur[k]);
  Object.assign(cur, r, mine, cust.length ? { cust } : {});
}
function rwState() { S.rw = S.rw || {}; S.rw.got = S.rw.got || {}; return S.rw; }
function rwBanner() { return ''; }
function rewardSoon() { }
function rewardCheck() { }

/* ---- Pontos de chamada de módulos mantidos para recursos ausentes nesta versão (sem cálculo e sem efeito). ---- */
var RW_INFO = {};
var RW_STEPS = [];
function rewardEval() { return {}; }
function rwEval() { return {}; }
function rwOn() { return false; }
async function rwSave() { try { await Store.put('meta', { id: 'rewards', value: S.rw }); return true; } catch (e) { return false; } }
function rwCelebrate() { }
function closeRw() { }
function aicMount() { }
function compareCardHTML() { return ''; }
function dcWipe() { }
function cxAllow() { return false; }
function cxGxExtras() { return ''; }
function mtAllowed() { return false; }
function mtAmbientState() { return null; }
function mtHomeBlock() { return ''; }
function mtLoadPrefs() { }

/* Telas e ajustes de recursos ausentes nesta versão. */
delete VIEWS.padroes; delete TITLES.padroes;
if (typeof GXH_CATS !== 'undefined') Object.values(GXH_CATS).forEach(c => { c.fs = c.fs.filter(f => GXH[f] && f !== 'c_glic'); });

/* Telas e ajustes de recursos ausentes nesta versão. */
delete VIEWS.padroes; delete TITLES.padroes;
if (typeof GXH_CATS !== 'undefined') Object.values(GXH_CATS).forEach(c => { c.fs = c.fs.filter(f => GXH[f] && f !== 'c_glic'); });
delete VIEWS.gxctx; delete VIEWS.gxdados; delete TITLES.gxctx; delete TITLES.gxdados;
/* Recursos que não existem neste build não podem aparecer como item de compra nem como preferência. */
delete LIC_PREMIUM.padroes; delete LIC_PREMIUM.metricas; LIC_PREMIUM.analise = 'Resumo e gráficos';
delete GX_F.sound; delete GXH.sound; Object.values(GXH_CATS).forEach(c => { c.fs = c.fs.filter(k => k !== 'sound'); });

/* ---- HbA1c: resultado laboratorial (em destaque) e estimativa, sempre identificados e separados. ----
   O laboratorial é o exame com a data de coleta/realização mais recente (não a data de cadastro). A fórmula da estimativa não muda.
   As cores continuam as de a1cEval, aplicadas ao número exibido. */
const PUB_SEM_LAB = 'Não há resultado laboratorial disponível.';
function pubHbaLab() { return S.hba.filter(x => !isEx(x) && x.source !== 'estimativa' && x.date && typeof x.value === 'number').sort((a, b) => b.date.localeCompare(a.date))[0] || null; }
const pubEstTxt = e => e.ok ? '≈ ' + fn(e.value, 1) + '%' : 'indisponível';
document.head.insertAdjacentHTML('beforeend', '<style>.pub-hbe .hba2-v .num{font-size:30px}.dr-met{grid-template-columns:repeat(2,minmax(0,1fr))}.dr-met div:nth-child(2) b{font-size:24px}</style>');

function pubHbaLabCard() {
  const L = pubHbaLab(), h = '<h2 class="sec">HbA1c laboratorial</h2>';
  if (!L) return h + `<div class="card soft"><b>${PUB_SEM_LAB}</b></div>`;
  return h + `<div class="card hba2 hb-${a1cEval(L.value, S.a1cT).k}"><div class="hr-top"><div class="eyebrow">Resultado laboratorial · exame de ${fmtDate(L.date)}${L.lab ? ' · ' + esc(L.lab) : ''}</div></div><div class="hba2-v"><span class="num">${fn(L.value, 1)}</span><small>%</small></div><div class="hr-state" style="margin-top:6px">${a1cBadge(L.value)}</div>${a1cMeter(L.value, S.a1cT, false)}</div>`;
}
const pubHbaCardEst = hbaCard;
hbaCard = function () { return pubHbaLabCard() + `<div class="pub-hbe">${pubHbaCardEst()}</div>`; };

/* cartão do Início */
function pubHbaPn(card, e) {
  const L = pubHbaLab(), v = L ? L.value : e.ok ? e.value : null;
  const lab = L ? `<span class="pn-row"><span class="pn-big num">${fn(L.value, 1)}<small>%</small></span>${a1cBadge(L.value)}<span class="pn-sub pn-r">Resultado laboratorial · ${fmtDate(L.date)}</span></span>`
    : `<span class="pn-sub">HbA1c laboratorial: ${PUB_SEM_LAB}</span>`;
  const est = `<span class="pn-sub">HbA1c estimada (não é exame): <b class="num">${pubEstTxt(e)}</b>${e.ok ? ' · 90 dias ' + a1cBadge(e.value) : ` · ${e.st.n} medições em ${e.days} dias`}</span>`;
  const aria = (L ? `HbA1c laboratorial ${fn(L.value, 1)} por cento, exame de ${fmtDate(L.date)}. ` : 'Sem HbA1c laboratorial. ') + `HbA1c estimada ${pubEstTxt(e)}`;
  return card('hba', 'wide', 'hb', 'Hemoglobina glicada (HbA1c)', lab + est, aria, v == null ? null : vsFromBand(a1cEval(v, S.a1cT).k));
}
const pubInIndicator = inIndicator;
inIndicator = function (k, m, extra) {
  if (k !== 'hba') return pubInIndicator(k, m, extra);
  const L = pubHbaLab(), e = m.hba && m.hba.ok ? m.hba : { ok: false };
  return { k, t: 'HbA1c laboratorial', v: L ? fn(L.value, 1) : '—', u: L ? '%' : '', sub: (L ? 'exame de ' + fmtDate(L.date) : 'sem resultado laboratorial') + ' · HbA1c estimada ' + pubEstTxt(e), tone: L ? vsFromBand(a1cEval(L.value, S.a1cT).k) : null, pm: 'hba' };
};
const pubInXRows = inXRows;
inXRows = function (pm, d, M) {
  if (pm !== 'hba') return pubInXRows(pm, d, M);
  const L = pubHbaLab(), e = est90();
  return [['HbA1c laboratorial', L ? `${fn(L.value, 1)}% · exame de ${fmtDate(L.date)}` : 'Não disponível'], ['HbA1c estimada (não é exame)', pubEstTxt(e)], ['Medições usadas (90 dias)', e.st.n], ['Dias com medição', e.days]];
};

/* topo do menu lateral */
const pubDrMetrics = drMetrics;
drMetrics = function () {
  const [n, est, media] = pubDrMetrics(), L = pubHbaLab();
  return [n, [L ? fn(L.value, 1) : '—', L ? '%' : '', L ? 'HbA1c laboratorial · ' + fmtDate(L.date) : 'Sem HbA1c laboratorial'], est, media];
};

/* tela Hemoglobina glicada: a estimativa aparece junto, sem precisar abrir */
const pubViewHba = VIEWS.hba1c;
VIEWS.hba1c = function () {
  S.est = true;
  const h = pubViewHba().replace(/<button[^>]*data-act="est-off">[^<]*<\/button>/, '');
  /* resumo da estimativa sempre visível, abaixo do laboratorial (a seção completa pode estar recolhida) */
  const sem = pubHbaLab() ? '' : `<h2 class="sec">HbA1c laboratorial</h2><div class="card soft"><b>${PUB_SEM_LAB}</b></div>`;
  return h.replace('<div style="height:16px"></div>', m => `${sem}<div class="card soft pub-hbr" style="margin-top:12px">HbA1c estimada: <b class="num">${pubEstTxt(est90())}</b><p class="hint" style="margin:4px 0 0">Calculada a partir dos registros de glicemia; não é um resultado laboratorial.</p></div>` + m);
};

/* texto compartilhado, PDF e Excel */
function pubHbaLinhas() {
  const L = pubHbaLab(), e = est90();
  return [L ? `HbA1c laboratorial: ${fn(L.value, 1)}% (exame de ${fmtDate(L.date)})` : 'HbA1c laboratorial: não há resultado disponível',
    e.ok ? `HbA1c estimada (calculada pelos registros, não é exame): aprox. ${fn(e.value, 1)}%` : 'HbA1c estimada: indisponível'];
}
function pubHbaPdf(note, tbl) {
  const L = pubHbaLab();
  if (L) tbl(['HbA1c laboratorial (último exame)', 'Data do exame'], [[fn(L.value, 1) + '%', fmtDate(L.date)]], { cols: { 0: { fontStyle: 'bold', fontSize: 13 } } }); else note('HbA1c laboratorial: ' + PUB_SEM_LAB);
  note(pubHbaLinhas()[1] + ' · registros dos últimos 90 dias até a geração do relatório.');
}
function pubHbaSheet() {
  const L = pubHbaLab(), e = est90();
  return { name: 'HbA1c estimada', widths: [48, 16, 40], rows: [['Indicador', 'Valor (%)', 'Base'],
    ['HbA1c laboratorial (último exame)', L ? L.value : 'sem resultado', L ? 'Exame de ' + fmtDate(L.date) : ''],
    ['HbA1c estimada (não é resultado laboratorial)', e.ok ? +e.value.toFixed(1) : 'indisponível', 'Registros de glicemia dos últimos 90 dias']] };
}
/* resumo para a consulta: só os itens cadastrados do último exame, sem nota, comparação automática ou texto gerado */
function pubResumoExame(x, para, tbl) {
  para(`Exame de ${fmtDate(x.date)}${x.lab ? ' (' + x.lab + ')' : ''}`, { b: true });
  if (x.items.length) tbl(['Item', 'Resultado', 'Referencia do laudo'], x.items.slice(0, 24).map(i => [i.name, i.value != null ? fn(i.value) + ' ' + (i.unit || '') : (i.text || '-'), i.refText || (i.refLow != null || i.refHigh != null ? `${i.refLow != null ? fn(i.refLow) : ''} - ${i.refHigh != null ? fn(i.refHigh) : ''}` : '-')]));
  if (x.items.length > 24) para(`(+${x.items.length - 24} itens no aplicativo)`, { fs: 8 });
}

/* ---- Situação frente à referência: SÓ comparação matemática do resultado numérico com os limites numéricos cadastrados naquele resultado.
   Sem os dois requisitos não há classificação (a situação antiga lida por IA não é usada). Nada é regravado. ---- */
const pubTemLimite = x => typeof x.value === 'number' && (x.refLow != null || x.refHigh != null);
const pubEhRef = ehRef;
ehRef = p => pubEhRef(pubTemLimite(p) ? p : Object.assign({}, p, { flag: 'indeterminado' }));
const pubItemRow = itemRow;
itemRow = it => pubItemRow(Object.assign({}, it, { flag: examFlag(Object.assign({}, it, { flagModel: '' })) }));

/* ---- Laudos importados (todo exame que não é registro manual): as observações podem ter texto interpretativo da IA e não são exibidas.
   Continuam gravadas sem alteração (inclusive na cópia de segurança). Nos registros manuais, nada muda. ---- */
const pubLaudoImportado = e => !!e && e.source !== 'manual';
const pubSemObs = e => pubLaudoImportado(e) && Array.isArray(e.items) ? Object.assign({}, e, { items: e.items.map(i => i && Object.assign({}, i, { note: '' })) }) : e;
const pubEhSeries = ehSeries;
ehSeries = exams => pubEhSeries((exams || []).map(pubSemObs));   /* histórico e comparação */
const pubEhForm = ehForm;
ehForm = o => {
  const h = pubEhForm(o), rec = o && o.p && S.exams.find(e => e.id === o.p.examId);
  return pubLaudoImportado(rec) ? h.replace(/<div class="field full"><label class="fl" for="eh-o">[\s\S]*?<\/textarea><\/div>/, '') : h;
};
const pubEhApplyEdit = ehApplyEdit;
ehApplyEdit = (rec, idx, f, today) => {   /* sem o campo no formulário, a observação gravada é mantida como estava */
  const r = pubEhApplyEdit(rec, idx, f, today);
  if (!r.err && pubLaudoImportado(rec)) { if ('note' in rec.items[idx]) r.rec.items[idx].note = rec.items[idx].note; else delete r.rec.items[idx].note; }
  return r;
};
