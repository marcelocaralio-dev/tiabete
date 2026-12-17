/* ================= Exames: acompanhamento individual por exame (telas) =================
   Usa os mesmos registros de S.exams (nenhuma base nova). Lógica em examhist-core.js. Informativo: não substitui a interpretação médica. */
S.eh = { cat: '', per: 'all', key: null, unit: null, dper: 'all', sel: [], all: false, narr: {}, busy: '', del: '' };
const EH_PER = [['all', 'Tudo'], ['6m', '6 meses'], ['1a', '1 ano'], ['2a', '2 anos']];
const ehFrom = p => p === '6m' ? isoDate(new Date(Date.now() - 182 * DAY)) : p === '1a' ? isoDate(new Date(Date.now() - 365 * DAY)) : p === '2a' ? isoDate(new Date(Date.now() - 730 * DAY)) : '';
const ehVal = p => p.value != null ? `<b class="num">${fnum(p.value, 3)}</b>${p.unit ? ' <span class="dim">' + esc(p.unit) + '</span>' : ''}` : `<b>${esc(p.text || '—')}</b>`;
const EH_REF_UI = { dentro: ['ok', '✓', 'Dentro da referência'], abaixo: ['low', '▼', 'Abaixo da referência'], acima: ['high', '▲', 'Acima da referência'], sem: ['', '–', 'Sem referência'] };
const ehBadgeShort = p => { const r = ehRef(p), u = EH_REF_UI[r.st]; return `<span class="badge ${u[0]}" title="${u[2]}" aria-label="${u[2]}">${u[1]} ${u[2]}</span>`; };
const ehBadge = p => { const r = ehRef(p), u = EH_REF_UI[r.st]; return `<span class="badge ${u[0]}">${u[1]} ${u[2]}</span>`; };
const ehHasKey = () => !!(S.eh.key && ehSeries(S.exams).by[S.eh.key]);
const ehArrow = d => d.dir === 'subiu' ? '▲' : d.dir === 'desceu' ? '▼' : '=';
const ehSign = (v, dg = 2) => (v > 0 ? '+' : v < 0 ? '−' : '') + fnum(Math.abs(v), dg);
function ehDeltaTxt(d) { return !d.ok ? '' : d.dir === 'igual' ? '= sem variação' : `${ehArrow(d)} ${ehSign(d.delta, 3)}${d.pct != null ? ' (' + ehSign(d.pct, 1) + '%)' : ''}`; }
function ehSpark(pts) {
  if (pts.length < 2) return '';
  const W = 96, H = 26, v = pts.map(p => p.value), lo = Math.min(...v), hi = Math.max(...v), sp = hi - lo || 1, t0 = pts[0].ts, t1 = pts[pts.length - 1].ts || 1;
  const X = p => 3 + (t1 === t0 ? 0 : (p.ts - t0) / (t1 - t0)) * (W - 6), Y = p => 3 + (H - 6) - (p.value - lo) / sp * (H - 6);
  return `<svg class="eh-spark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" points="${pts.map(p => X(p).toFixed(1) + ',' + Y(p).toFixed(1)).join(' ')}"/><circle cx="${X(pts[pts.length - 1]).toFixed(1)}" cy="${Y(pts[pts.length - 1]).toFixed(1)}" r="2.6" fill="currentColor"/></svg>`;
}

/* ---------- lista: cards por exame ---------- */
function ehCard(s, pts) {
  const uk = ehPrimaryUnit(pts), up = uk == null ? [] : ehOfUnit(pts, uk), last = pts[pts.length - 1], tr = ehTrend(up);
  const multi = s.units.length > 1;
  return `<button type="button" class="card eh-card eh-s-${ehRef(last).st}" data-act="eh-open" data-k="${esc(s.key)}" aria-label="Abrir histórico de ${esc(s.name)}">
    <div class="eh-top"><span class="eh-nm">${esc(s.name)}</span><span class="eh-n dim">${pts.length}×</span></div>
    <div class="eh-val">${ehVal(last)}</div>
    <div class="eh-dt dim">${fmtDate(last.date)}${last.lab ? ' · ' + esc(last.lab) : ''}</div>
    <div class="eh-chips">${ehBadgeShort(last)}</div>
    <div class="eh-bot">${tr && tr.ok ? `<span class="eh-d">${esc(ehDeltaTxt(tr))}</span>` : multi ? '<span class="eh-d dim">unidades diferentes</span>' : '<span></span>'}${ehSpark(up)}</div></button>`;
}
function ehFilters() {
  const E = ehSeries(S.exams), cats = EH_CATS.filter(c => E.list.some(s => s.cat === c));
  const chip = (act, v, label, on) => `<button type="button" class="seg-b ${on ? 'on' : ''}" aria-pressed="${on}" data-act="${act}" data-v="${esc(v)}">${esc(label)}</button>`;
  return `${cats.length > 1 ? `<div class="pill-row eh-fl" role="group" aria-label="Filtrar por categoria">${chip('eh-cat', '', 'Todas', !S.eh.cat)}${cats.map(c => chip('eh-cat', c, c, S.eh.cat === c)).join('')}</div>` : ''}
    <div class="pill-row eh-fl" role="group" aria-label="Filtrar por período">${EH_PER.map(([k, l]) => chip('eh-per', k, l, S.eh.per === k)).join('')}</div>`;
}
function ehGrid() {
  const E = ehSeries(S.exams), from = ehFrom(S.eh.per);
  const items = E.list.filter(s => !S.eh.cat || s.cat === S.eh.cat).map(s => ({ s, pts: ehSlice(s.points, from) })).filter(x => x.pts.length);
  if (!items.length) return `<div class="card">${emptyBlock('Nenhum exame neste filtro', 'Tente outra categoria ou um período maior.')}</div>`;
  const cats = EH_CATS.filter(c => items.some(x => x.s.cat === c));
  return cats.map(c => `<h3 class="eh-cat">${esc(c)}</h3><div class="eh-grid">${items.filter(x => x.s.cat === c).map(x => ehCard(x.s, x.pts)).join('')}</div>`).join('') +
    (E.undated ? `<p class="hint" style="margin:10px 2px 0">${E.undated} resultado(s) de laudos sem data não entram no acompanhamento. Informe a data no laudo para incluí-los.</p>` : '');
}
function ehSection() {
  const E = ehSeries(S.exams);
  let h = `<h2 class="sec">Acompanhamento por exame</h2>`;
  if (!E.list.length) return h + `<div class="card">${emptyBlock('Nenhum resultado datado ainda', 'Registre um resultado ou envie um laudo. Cada exame ganha um histórico próprio.', '<br><br><button class="btn pri" data-act="eh-new">Registrar resultado</button>')}</div>`;
  h += `<p class="hint" style="margin:0 0 10px">Toque em um exame para ver todos os resultados, o gráfico e a comparação. Referências são as informadas por cada laboratório.</p>${ehFilters()}<div id="eh-grid">${ehGrid()}</div>`;
  return h;
}
/* Botões do topo de Exames. reg: registrar à mão (funciona sem IA; vira o botão principal quando a IA não está pronta).
   sum: resumo para a consulta (só com exames e IA). Montados em exams.js, que decide a ordem na tela. */
function ehTopActions(aiOk) {
  return {
    reg: `<button class="btn ${aiOk ? '' : 'pri '}full" data-act="eh-new">Registrar resultado de exame</button>`,
    /* @clinico:inicio */sum: S.exams.length && aiOk ? `<div class="row" style="margin-top:10px"><button class="btn full" data-act="eh-ai-all" ${S.eh.busy ? 'disabled' : ''}>Preparar resumo para a consulta</button></div><div id="eh-out-all">${ehOut('geral|*')}</div>` : ''/* @clinico:fim *//* @publico:sum: '' */
  };
}

/* ---------- detalhe de um exame ---------- */
function ehDetail() {
  const E = ehSeries(S.exams), s = E.by[S.eh.key];
  if (!s) return `<div class="card">${emptyBlock('Exame não encontrado', 'Volte à lista de exames.', '<br><br><button class="btn" data-act="go" data-r="exames">Ver exames</button>')}</div>`;
  const from = ehFrom(S.eh.dper), all = ehSlice(s.points, from);
  const units = s.units, uk = units.some(u => u.uk === S.eh.unit) ? S.eh.unit : (ehPrimaryUnit(s.points) || (units[0] && units[0].uk) || ''), up = ehOfUnit(all, uk);
  const last = all[all.length - 1], tr = ehTrend(up), ulabel = (units.find(u => u.uk === uk) || {}).label || '';
  const chip = (act, v, label, on) => `<button type="button" class="seg-b ${on ? 'on' : ''}" aria-pressed="${on}" data-act="${act}" data-v="${esc(v)}">${esc(label)}</button>`;
  let h = `<div class="card red eh-head eh-s-${last ? ehRef(last).st : 'sem'}"><div class="eyebrow">${esc(s.cat)}</div><div class="eh-title">${esc(s.name)}</div>
    ${last ? `<div class="eh-big">${ehVal(last)}</div><div class="eh-dt dim">Resultado mais recente · ${fmtDate(last.date)}${last.lab ? ' · ' + esc(last.lab) : ''}</div><div class="eh-chips">${ehBadge(last)}${ehRef(last).text ? `<span class="tag">Referência do laudo: ${esc(ehRef(last).text)}</span>` : ''}</div>` : `<p class="hint">Nenhum resultado neste período.</p>`}
    <div class="row" style="margin-top:12px"><button class="btn sm pri" data-act="eh-new" data-k="${esc(s.key)}">Novo resultado</button></div></div>`;
  h += `<div class="pill-row eh-fl" style="margin-top:12px" role="group" aria-label="Período">${EH_PER.map(([k, l]) => chip('eh-dper', k, l, S.eh.dper === k)).join('')}</div>`;
  if (!all.length) return h + `<div class="card">${emptyBlock('Sem resultados no período', 'Escolha “Tudo” para ver o histórico completo.')}</div>`;
  if (units.length > 1) h += `<div class="card soft" style="margin-top:10px"><b>Mais de uma unidade registrada</b><p class="hint" style="margin:6px 0 8px">Este exame tem resultados em unidades diferentes. O app não converte: gráfico e variações usam uma unidade por vez.</p><div class="pill-row" role="group" aria-label="Unidade exibida">${units.map(u => chip('eh-unit', u.uk, (u.label || 'sem unidade') + ' (' + u.n + ')', u.uk === uk)).join('')}</div></div>`;
  const nums = up.map(p => p.value), prevD = tr;
  h += `<div class="eh-stats">
    <div class="tile"><div class="lb">Resultados</div><div class="v num">${all.length}</div><div class="sub">${fmtDate(all[0].date)} a ${fmtDate(last.date)}</div></div>
    <div class="tile"><div class="lb">Variação recente</div><div class="v num" style="font-size:22px">${prevD && prevD.ok ? esc(ehDeltaTxt(prevD)) : '—'}</div><div class="sub">${prevD && prevD.ok ? fmtDate(prevD.from.date) + ' → ' + fmtDate(prevD.to.date) : 'precisa de 2 resultados na mesma unidade'}</div></div>
    ${nums.length ? `<div class="tile"><div class="lb">Menor / maior</div><div class="v num" style="font-size:22px">${fnum(Math.min(...nums), 3)} / ${fnum(Math.max(...nums), 3)}</div><div class="sub">${esc(ulabel)} · valores registrados</div></div>` : ''}</div>`;
  /* gráfico */
  if (up.length >= 2) {
    const ref = ehSharedRef(up);
    h += `<h2 class="sec">Evolução${ulabel ? ' (' + esc(ulabel) + ')' : ''}</h2><div class="card">${trendChart(up.map(p => ({ ts: p.ts, value: p.value, tip: `<b>${fnum(p.value, 3)} ${esc(p.unit)}</b><br><span>${fmtDate(p.date)}${p.lab ? ' · ' + esc(p.lab) : ''}</span>` })), { refLow: ref ? ref.lo : null, refHigh: ref ? ref.hi : null, label: 'Evolução de ' + s.name })}
      <p class="hint" style="margin:8px 0 0">${ref ? 'A faixa clara é a referência informada nos laudos (a mesma em todos os pontos).' : up.some(p => p.refLow != null || p.refHigh != null) ? 'As referências informadas mudam entre os resultados, por isso nenhuma faixa é desenhada. Veja a referência de cada resultado abaixo.' : 'Nenhuma referência numérica foi informada.'} Toque no gráfico para ver cada valor.</p></div>`;
  } else h += `<p class="hint" style="margin:12px 2px 0">O gráfico aparece com 2 ou mais resultados numéricos na mesma unidade.</p>`;
  const labs = [...new Set(all.map(p => p.lab).filter(Boolean))];
  if (labs.length > 1) h += `<p class="hint" style="margin:8px 2px 0">Há resultados de laboratórios diferentes (${labs.map(esc).join(', ')}). Métodos e referências podem variar entre eles.</p>`;
  /* histórico */
  const rows = all.slice().reverse(), shown = S.eh.all ? rows : rows.slice(0, 5);
  h += `<h2 class="sec">Histórico (${rows.length})</h2><p class="hint" style="margin:0 0 8px">Marque dois ou mais resultados para compará-los.</p><div class="stack" style="gap:8px">${shown.map((p, i) => ehRow(p, i === 0)).join('')}</div>`;
  if (rows.length > 5) h += `<button class="btn full" style="margin-top:10px" data-act="eh-all">${S.eh.all ? 'Mostrar só os 5 mais recentes' : 'Ver todos os ' + rows.length + ' resultados'}</button>`;
  /* comparação */
  const sel = S.eh.sel.map(id => s.points.find(p => p.id === id)).filter(Boolean);
  h += `<div id="eh-cmp">${ehCompareHtml(sel)}</div>`;
/* @clinico:inicio */
  /* IA */
  h += `<h2 class="sec">Apoio da IA</h2>${aiState() === 'ok' ? `<div class="card"><p class="hint" style="margin:0 0 10px">A IA usa só os resultados cadastrados acima. Não faz diagnóstico nem indica tratamento.</p><div class="stack" style="gap:8px">${[['sobre', 'O que este exame mede e termos'], ['mudancas', 'Mudanças entre os resultados'], ['consulta', 'Perguntas para a consulta'], ['compartilhar', 'Resumo para compartilhar']].map(([k, l]) => `<button class="btn full" data-act="eh-ai" data-kind="${k}" ${S.eh.busy ? 'disabled' : ''}>${S.eh.busy === k ? 'Gerando…' : l}</button>`).join('')}</div><div id="eh-out">${S.eh.last && S.eh.last.endsWith('|' + s.key) ? ehOut(S.eh.last) : ''}</div></div>` : aiCard('exames')}`;
/* @clinico:fim */
  h += `<p class="hint" style="margin-top:16px">Organização das informações que você cadastrou. Referências variam conforme laboratório e método, e não são um diagnóstico. Converse com seu médico sobre qualquer resultado.</p>`;
  return h;
}
function ehRow(p, first) {
  const r = ehRef(p), on = S.eh.sel.includes(p.id), arm = S.eh.del === p.id;
  const only = p.manual ? false : (S.exams.find(e => e.id === p.examId) || { items: [] }).items.length <= 1;
  return `<details class="card eh-row" ${first ? 'open' : ''}><summary><span class="eh-rd">${fmtDate(p.date)}</span><span class="eh-rv">${ehVal(p)}</span>${ehBadge(p)}<span class="eh-ck ${on ? 'on' : ''}" role="checkbox" aria-checked="${on}" tabindex="0" data-act="eh-sel" data-p="${esc(p.id)}" aria-label="Selecionar para comparar">${on ? '✓' : ''}</span></summary>
    <div class="eh-bd"><div class="eh-kv"><span class="dim">Referência informada</span><span>${esc(r.text || 'não informada')}</span></div>
    ${p.lab ? `<div class="eh-kv"><span class="dim">Laboratório</span><span>${esc(p.lab)}</span></div>` : ''}
    <div class="eh-kv"><span class="dim">Origem</span><span>${p.manual ? 'Registro manual' : 'Laudo enviado' + (p.fileName ? ' (' + esc(p.fileName) + ')' : '')}</span></div>
    ${p.note ? `<div class="eh-kv"><span class="dim">Observações</span><span style="overflow-wrap:anywhere">${esc(p.note)}</span></div>` : ''}
    <div class="row" style="margin-top:10px;gap:6px"><button class="btn sm" data-act="eh-edit" data-p="${esc(p.id)}">Editar</button>${p.manual ? '' : `<button class="btn sm" data-act="ex-open" data-id="${esc(p.examId)}">Abrir laudo</button>`}<button class="btn sm danger" data-act="eh-del" data-p="${esc(p.id)}">${arm ? 'Toque de novo para excluir' : 'Excluir'}</button></div>${arm && only && !p.manual ? '<p class="hint" style="margin:6px 0 0">É o único item deste laudo: o laudo inteiro será excluído. Outros exames não são afetados.</p>' : ''}</div></details>`;
}
function ehCompareHtml(sel) {
  if (sel.length < 2) return sel.length === 1 ? '<p class="hint" style="margin:10px 2px 0">Marque mais um resultado para comparar.</p>' : '';
  const C = ehCompare(sel);
  let h = `<h2 class="sec">Comparação (${sel.length})</h2>`;
  if (!C.ok) return h + `<div class="card soft"><b>Não foi possível comparar com segurança</b><p class="hint" style="margin:6px 0 0">${esc(C.why)}</p>${C.rows ? `<ul class="plain" style="margin:8px 0 0">${C.rows.map(p => `<li>${fmtDate(p.date)}: ${ehVal(p)}</li>`).join('')}</ul>` : ''}</div>`;
  h += `<div class="card"><div class="tbl-wrap" tabindex="0"><table class="t eh-t"><thead><tr><th>Data</th><th>Resultado</th><th>Referência</th><th>Δ anterior</th><th>Δ primeiro</th></tr></thead><tbody>${C.rows.map(r => `<tr><td>${fmtDate(r.p.date)}${r.p.lab ? '<small>' + esc(r.p.lab) + '</small>' : ''}</td><td>${ehVal(r.p)}</td><td>${esc(ehRef(r.p).text || '—')}<small>${esc(EH_REF_UI[ehRef(r.p).st][2])}</small></td><td>${r.prev ? esc(ehDeltaTxt(r.prev)) : '—'}</td><td>${r.first ? esc(ehDeltaTxt(r.first)) : '—'}</td></tr>`).join('')}</tbody></table></div>
    ${C.rows.some(r => r.p.note) ? `<ul class="plain" style="margin:10px 0 0">${C.rows.filter(r => r.p.note).map(r => `<li><b>${fmtDate(r.p.date)}:</b> ${esc(r.p.note)}</li>`).join('')}</ul>` : ''}
    <p class="hint" style="margin:10px 0 0">Mesma unidade em todos. A variação percentual só aparece quando o resultado de partida não é zero.${C.labsDiffer ? ' Laboratórios diferentes (ou não informados) podem usar métodos distintos.' : ''}${C.refsDiffer ? ' As referências informadas não são as mesmas em todos os resultados.' : ''} São diferenças numéricas, não conclusões clínicas.</p></div>`;
  return h;
}
function ehOut(k) {
  const t = S.eh.narr[k] || (S.eh.busy && S.eh.last === k ? 'Gerando…' : ''); if (!t) return '';
  return `<div class="card soft" style="margin-top:12px"><div style="white-space:pre-wrap;overflow-wrap:anywhere" id="eh-txt">${esc(t)}</div><p class="hint" style="margin:10px 0 0">Texto gerado pela IA só com os resultados cadastrados. Pode conter erros e não é diagnóstico.</p>${S.eh.narr[k] ? `<button class="btn sm" style="margin-top:8px" data-act="eh-copy" data-k="${esc(k)}">Copiar texto</button>` : ''}</div>`;
}
function viewExameh() { return banners() + ehDetail(); }
VIEWS.exameh = viewExameh; TITLES.exameh = 'Histórico do exame'; if (typeof SF_SHORT !== 'undefined') SF_SHORT.exameh = 'Referências variam por laboratório. Não é diagnóstico: converse com seu médico.';

/* ---------- formulário de cadastro/edição ---------- */
function ehForm(o) {
  const E = ehSeries(S.exams), edit = o.p, manual = edit ? edit.manual : true, rec = edit ? S.exams.find(e => e.id === edit.examId) : null, it = rec ? rec.items[edit.idx] : null;
  const g = (v) => v == null || v === '' ? '' : esc(String(v).replace('.', ','));
  const nameV = it ? it.name : (o.name || ''), unitV = it ? it.unit : (o.unit || '');
  const resV = it ? (it.value != null ? g(it.value) : esc(it.text || '')) : '';
  return `<h2>${edit ? 'Editar resultado' : 'Registrar resultado'}</h2><form id="eh-form" data-id="${edit ? esc(edit.examId) : ''}" data-i="${edit ? edit.idx : ''}" novalidate><div class="form-grid">
    <div class="field full"><label class="fl" for="eh-n">Nome do exame</label><input class="in" id="eh-n" list="eh-names" value="${esc(nameV)}" maxlength="90" ${manual ? '' : 'disabled'} placeholder="Ex.: Hemoglobina glicada" autocomplete="off"><datalist id="eh-names">${E.list.map(s => `<option value="${esc(s.name)}">`).join('')}</datalist>${manual ? '<p class="hint" style="margin:4px 0 0">Use o mesmo nome de um exame que já existe para somar ao histórico dele.</p>' : '<p class="hint" style="margin:4px 0 0">O nome vem do laudo e não muda aqui.</p>'}</div>
    <div class="field"><label class="fl" for="eh-d">Data de realização</label><input class="in" type="date" id="eh-d" value="${rec ? rec.date || '' : ''}" max="${isoDate(new Date())}" ${manual ? '' : 'disabled'}></div>
    <div class="field"><label class="fl" for="eh-l">Laboratório ou instituição</label><input class="in" id="eh-l" value="${esc(rec ? rec.lab || '' : '')}" maxlength="80" ${manual ? '' : 'disabled'}></div>
    <div class="field"><label class="fl" for="eh-v">Resultado</label><input class="in" id="eh-v" inputmode="decimal" value="${resV}" autocomplete="off" placeholder="Ex.: 5,8"></div>
    <div class="field"><label class="fl" for="eh-u">Unidade</label><input class="in" id="eh-u" value="${esc(unitV)}" maxlength="24" autocomplete="off" placeholder="Ex.: %, mg/dL"></div>
    <div class="field"><label class="fl" for="eh-rl">Referência: mínimo</label><input class="in" id="eh-rl" inputmode="decimal" value="${it ? g(it.refLow) : ''}" autocomplete="off"></div>
    <div class="field"><label class="fl" for="eh-rh">Referência: máximo</label><input class="in" id="eh-rh" inputmode="decimal" value="${it ? g(it.refHigh) : ''}" autocomplete="off"></div>
    <div class="field full"><label class="fl" for="eh-rt">Referência como impressa no laudo (opcional)</label><input class="in" id="eh-rt" value="${esc(it ? it.refText || '' : '')}" maxlength="90" placeholder="Ex.: Desejável: inferior a 100"></div>
    <div class="field full"><label class="fl" for="eh-o">Observações</label><textarea class="in" id="eh-o" maxlength="600" style="min-height:70px">${esc(it ? it.note || '' : '')}</textarea></div></div>
    <p class="hint" style="margin:0 0 8px">Só preencha a referência se ela constar no resultado do laboratório: o app não sugere valores. Unidades não são convertidas. O app não guarda o arquivo do laudo: mantenha o original com você.</p>
    <p class="err" id="eh-err" role="alert"></p><div class="row"><button class="btn pri grow" type="submit">Salvar</button><button class="btn" type="button" data-act="close">Cancelar</button></div></form>`;
}

/* @clinico:inicio */
/* ---------- IA ---------- */
async function ehAsk(kind, all) {
  const E = ehSeries(S.exams), from = all ? '' : ehFrom(S.eh.dper), s = E.by[S.eh.key];
  const list = all ? E.list : s ? [s] : []; if (!list.length) return;
  const nk = (all ? 'geral|*' : (kind + '|' + s.key)), box = () => $(all ? '#eh-out-all' : '#eh-out');
  S.eh.busy = all ? 'geral' : kind; S.eh.last = nk; render();
  try {
    const sample = await getSample(); if (!sample) throw { code: 'not_declared' };
    let last = '';
    const r = await sample(ehAiPrompt(all ? 'compartilhar' : kind, list, from, all ? 'todos os exames cadastrados' : s.name), { modelTier: 'default', cache: false, onText: ({ text }) => { last = text; const el = $('#eh-txt'); if (el) el.textContent = text; } });
    const t = (r && r.text || last || '').trim(); if (t) S.eh.narr[nk] = t; else delete S.eh.narr[nk];
  } catch (e) { console.error(e); toast(sampleErrMsg(e)); }
  S.eh.busy = ''; if (S.route === 'exameh' || S.route === 'exames') render();
}

/* @clinico:fim */
/* ---------- eventos ---------- */
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act^="eh-"]'); if (!el) return;
  const a = el.dataset.act, v = el.dataset.v, find = id => ehSeries(S.exams).list.flatMap(s => s.points).find(p => p.id === id);
  if (el.tagName === 'SUMMARY' || (el.closest('summary') && a === 'eh-sel')) e.preventDefault();
  try {
    switch (a) {
      case 'eh-open': S.eh.key = el.dataset.k; S.eh.unit = null; S.eh.dper = 'all'; S.eh.sel = []; S.eh.all = false; S.eh.del = ''; S.eh.last = null; go('exameh'); break;
      case 'eh-cat': S.eh.cat = v; render(); break;
      case 'eh-per': S.eh.per = v; render(); break;
      case 'eh-dper': S.eh.dper = v; S.eh.sel = []; render(); break;
      case 'eh-unit': S.eh.unit = v; S.eh.sel = []; render(); break;
      case 'eh-all': S.eh.all = !S.eh.all; render(); break;
      case 'eh-sel': { const id = el.dataset.p; S.eh.sel = S.eh.sel.includes(id) ? S.eh.sel.filter(x => x !== id) : [...S.eh.sel, id]; render(); break; }
      case 'eh-new': { const s = el.dataset.k ? ehSeries(S.exams).by[el.dataset.k] : null, up = s ? ehOfUnit(s.points, s.units[0] ? s.units[0].uk : '') : []; openSheet(ehForm({ name: s ? s.name : '', unit: up.length ? up[up.length - 1].unit : '' })); break; }
      case 'eh-edit': { const p = find(el.dataset.p); if (p) openSheet(ehForm({ p })); break; }
      case 'eh-del': {
        const id = el.dataset.p, p = find(id); if (!p) break;
        if (S.eh.del !== id) { S.eh.del = id; render(); setTimeout(() => { if (S.eh.del === id) { S.eh.del = ''; if (S.route === 'exameh') render(); } }, 4000); break; }
        S.eh.del = ''; const rec = S.exams.find(x => x.id === p.examId); if (!rec) break;
        const r = ehRemove(rec, p.idx); if (r.del) await Store.del('exams', rec.id); else await Store.put('exams', r.rec);
        await loadAll(); S.eh.sel = S.eh.sel.filter(x => x !== id).filter(find); toast('Resultado excluído. Os demais foram mantidos.');
        if (!ehHasKey()) go('exames'); else render(); break;
      }
      case 'eh-ai': await ehAsk(el.dataset.kind, false); break;
      case 'eh-ai-all': await ehAsk('compartilhar', true); break;
      case 'eh-copy': { const t = S.eh.narr[el.dataset.k] || ''; try { await navigator.clipboard.writeText(t); toast('Texto copiado.'); } catch (er) { toast('Não consegui copiar. Selecione o texto e copie.'); } break; }
    }
  } catch (err) { console.error(err); toast('Algo deu errado: ' + (err && err.message || err)); }
});
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('eh-ck')) { e.preventDefault(); e.target.click(); } });
document.addEventListener('submit', async e => {
  if (e.target.id !== 'eh-form') return; e.preventDefault();
  const f = e.target, err = m => { $('#eh-err').textContent = m; }, val = id => ($('#' + id) || {}).value || '', today = isoDate(new Date());
  const fields = { name: val('eh-n'), date: val('eh-d'), lab: val('eh-l'), result: val('eh-v'), unit: val('eh-u'), refLow: val('eh-rl'), refHigh: val('eh-rh'), refText: val('eh-rt'), note: val('eh-o') };
  try {
    let key;
    if (f.dataset.id) {
      const rec = S.exams.find(x => x.id === f.dataset.id); if (!rec) { err('Registro não encontrado.'); return; }
      const r = ehApplyEdit(rec, +f.dataset.i, fields, today); if (r.err) { err(r.err); return; }
      await Store.put('exams', r.rec); key = ehGroupKey(r.rec.items[+f.dataset.i]);
    } else {
      const r = ehManualRecord(fields, today, uid(), Date.now()); if (r.err) { err(r.err); return; }
      await Store.put('exams', r.rec); key = ehGroupKey(r.rec.items[0]);
    }
    await loadAll(); S.ex.sel = null; S.ex.narr = {}; closeSheet();
    if (S.route === 'exameh' && S.eh.key === key) render(); else { S.eh.key = key; S.eh.unit = null; S.eh.dper = 'all'; S.eh.sel = []; S.eh.all = false; go('exameh'); }
    toast(f.dataset.id ? 'Resultado atualizado.' : 'Resultado registrado. O histórico anterior foi mantido.');
  } catch (er) { console.error(er); toast('Não foi possível salvar: ' + (er && er.message || er)); }
});
