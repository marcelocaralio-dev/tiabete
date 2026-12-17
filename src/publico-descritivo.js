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
    <div class="gx-exi-list" style="margin-top:12px">${e.items.map(itemRow).join('')}</div>`;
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
