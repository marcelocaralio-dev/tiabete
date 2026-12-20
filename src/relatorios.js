/* ===== Relatórios personalizados: tela (modelos, configuração, pré-visualização), PDF, compartilhar, imprimir e modelos salvos =====
   Usa o núcleo relatorios-core.js; nada aqui altera os registros. Pré-visualização é livre; PDF, compartilhar e imprimir seguem a licença 'rel-pdf' (como o PDF atual). */
const RP_IC = { geral: 'M4 20V10M10 20V4M16 20v-8M22 20H2', metricas: 'M4 16a8 8 0 1 1 16 0M12 16l4-5', horarios: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', refeicoes: 'M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 2-2 6 0 8v10', eventos: 'M3 12h4l3-7 4 14 3-7h4', comparativo: 'M7 4L3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7', alimentacao: 'M12 7c-3-2-7 0-7 5 0 4 3 8 5 8 1 0 1.5-.5 2-.5s1 .5 2 .5c2 0 5-4 5-8 0-5-4-7-7-5zM12 7c0-2 1-4 3-4', terapeutico: 'M14 4l6 6-9 9a4.2 4.2 0 0 1-6-6l9-9zM9 9l6 6', exames: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3', completo: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7' };
const rpSvg = k => `<span class="rp-ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${RP_IC[k] || RP_IC.completo}"/></svg></span>`;
const rpToday = () => isoDate(new Date());
function rpUi() { if (!S.rp || !S.rp.step) S.rp = { step: 'pick', cfg: null, M: null, per: 'd30', savedId: '' }; if (!S.rpSaved) S.rpSaved = []; return S.rp; }
function rpDeps() { return { fn, fm, f0, fmtDate, fmtDM, mkTs, endOfDay, startOfDay, addDays, DAY, LIM, FAST, MIN_BUCKET, CONTEXTS, MEALS, inRange, bandCounts, bandOf, dailyMeans, hypoEpisodes, typicalDay, schemeOf, highOf, stats, isoDate, anBase, anBlocks, anSlots, ehSeries: typeof ehSeries === 'function' ? ehSeries : undefined, ehGroupKey: typeof ehGroupKey === 'function' ? ehGroupKey : undefined, ehRef: typeof ehRef === 'function' ? ehRef : undefined, ehDelta: typeof ehDelta === 'function' ? ehDelta : undefined, mtCalc, mtGoals, cpModel, rcModel, rfModel, blCalc: typeof blCalc === 'function' ? blCalc : undefined }; }
function rpSrc() { return { today: rpToday(), now: Date.now(), version: APP_VERSION, records: S.records, hba: S.hba, exams: S.exams, schemes: S.schemes, plan: S.plan, inslog: S.inslog, events: S.events, bl: S.bl, marks: MARKS, mtCfg: typeof MT_CFG !== 'undefined' ? MT_CFG : {}, who: typeof pfLine === 'function' ? pfLine() : '' }; }
const rpPersist = async () => { try { await Store.put('meta', { id: 'report-templates', value: S.rpSaved || [] }); } catch (e) { } };
const rpSecName = k => (RP_SECS.find(s => s[0] === k) || [k, k])[1];
const rpPerTxt = it => it.every === 'month' ? 'Todo mês (mês anterior)' : it.every === 'week' ? 'Toda semana (semana anterior)' : it.per && it.per !== 'fixo' ? (RP_PRESETS.find(p => p[0] === it.per) || ['', 'Período móvel'])[1] : it.from ? fmtDate(it.from) + ' a ' + fmtDate(it.to) : 'Período fixo';

/* ---- documento em HTML (pré-visualização e impressão): mesmo modelo do PDF ---- */
function rpHtml(M) {
  const tb = (head, rows, al) => `<div class="tbl-wrap" tabindex="0"><table class="t rp-t"><thead><tr>${head.map((h, i) => `<th class="${al && al[i] === 'r' ? 'r' : ''}">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((x, i) => `<td class="${al && al[i] === 'r' ? 'r' : ''}">${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const blk = b => b.t === 'kv' ? tb(b.head, b.rows, ['l', 'l']) : b.t === 'table' ? tb(b.head, b.rows, b.align) : b.t === 'sub' ? `<h4>${esc(b.text)}</h4>` : b.t === 'text' ? `<p>${esc(b.text)}</p>` : b.t === 'note' ? `<p class="rp-note">${esc(b.text)}</p>` : b.t === 'bullet' ? `<p class="rp-bl">${esc(b.text)}</p>` : b.t === 'chart' ? `<figure class="rp-fig"><b>${esc(b.title)}</b>${rpChartSvg(b)}<figcaption>${esc(b.cap)}</figcaption></figure>` : '';
  return `<article class="rp-doc" id="rp-doc"><header class="rp-hd"><img class="rp-logo" src="${GX_LOGO_LIGHT}" alt="GLUXO" width="110" height="40"><small>RELATÓRIO PERSONALIZADO · versão ${esc(M.meta.version)}</small></header><h2 class="rp-title">${esc(M.meta.title)}</h2><p class="rp-per">Período: ${fmtDate(M.meta.from)} a ${fmtDate(M.meta.to)} · ${M.meta.days} dia${M.meta.days === 1 ? '' : 's'}</p>${M.sections.map(s => `<section><h3>${esc(s.title)}</h3>${s.blocks.map(blk).join('')}</section>`).join('')}<footer class="rp-ft">GLUXO · Dados armazenados localmente · Descreve os registros; não substitui avaliação médica</footer></article>`;
}

/* ---- telas ---- */
function rpPick() {
  const u = rpUi(), today = rpToday(), av = RP_TPL.map(t => [t, RP_AVAIL_CACHE(t, today)]);
  const due = S.rpSaved.filter(it => rpDue(it, today));
  let h = `<div class="card rp-hero rp-intro"><div class="eyebrow">Relatórios personalizados</div><b>Transforme seus registros em documentos</b><p class="hint" style="margin:6px 0 0">Escolha um modelo, o período e o que entra. Pré-visualize, salve em PDF ou compartilhe. Nada é inventado: só entra o que você registrou.</p></div>`;
  if (due.length) h += `<h2 class="sec">Prontos para gerar</h2>${due.map(it => `<div class="card rp-due"><div><b>${esc(it.name)}</b><div class="hint" style="margin:2px 0 0">${esc(rpPerTxt(it))}. O app não gera sozinho: toque para criar agora.</div></div><button class="btn pri sm" data-act="rp-run" data-id="${esc(it.id)}">Gerar</button></div>`).join('')}`;
  if (S.rpSaved.length) h += `<h2 class="sec">Meus modelos salvos</h2>${S.rpSaved.map(it => `<div class="card rp-sv"><div class="rp-svt"><b>${esc(it.name)}</b><span class="hint">${esc(rpTpl(it.cfg.tpl).t)} · ${esc(rpPerTxt(it))}</span></div><div class="row"><button class="btn sm" data-act="rp-run" data-id="${esc(it.id)}">Usar</button><button class="btn sm" data-act="rp-del" data-id="${esc(it.id)}" aria-label="Excluir modelo">Excluir</button></div></div>`).join('')}`;
  h += `<h2 class="sec">Escolha o modelo</h2><div class="rp-grid">${av.map(([t, a]) => `<button type="button" class="rp-card" data-act="rp-tpl" data-k="${t.k}">${rpSvg(t.k)}<b>${esc(t.t)}</b><span>${esc(t.d)}</span><em class="${a ? 'on' : ''}">${a ? 'Com dados nos últimos 30 dias' : 'Sem registros nos últimos 30 dias'}</em></button>`).join('')}</div><p class="hint">Para exportar a planilha ou o resumo de consulta, use a <a href="#relatorios" data-act="go" data-r="relatorios">exportação rápida</a>.</p>`;
  return h;
}
const _rpAv = {}; function RP_AVAIL_CACHE(t, today) {
  const key = today + '|' + t.k + '|' + S.records.length + '|' + S.exams.length + '|' + S.schemes.length + '|' + S.hba.length;
  if (_rpAv[key] === undefined) { const c = rpDefaults(t.k, today), a = rpAvail(c, rpSrc(), rpDeps()); _rpAv[key] = t.secs.some(k => a.by[k] > 0); } return _rpAv[key];
}
function rpCfgView() {
  const u = rpUi(), c = u.cfg, today = rpToday(), cl = rpClean(c, today), a = rpAvail(cl.cfg, rpSrc(), rpDeps()), T = rpTpl(c.tpl), on = (arr, k) => arr.includes(k);
  const chip = (act, k, label, sel, dis, sub) => `<button type="button" class="rp-chip ${sel ? 'sel' : ''}" data-act="${act}" data-k="${k}" aria-pressed="${sel}" ${dis ? 'disabled' : ''}><i aria-hidden="true">${sel ? '✓' : ''}</i><span>${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ''}</span></button>`;
  let h = `<div class="row" style="margin-bottom:10px"><button class="btn sm" data-act="rp-back">← Modelos</button></div><div class="card rp-hero">${rpSvg(T.k)}<div><b>${esc(T.t)}</b><p class="hint" style="margin:4px 0 0">${esc(T.d)}</p></div></div>`;
  h += `<h2 class="sec">Período</h2><div class="card"><div class="form-grid"><div class="field"><label class="fl" for="rp-from">De</label><input class="in" type="date" id="rp-from" value="${c.from}" max="${today}"></div><div class="field"><label class="fl" for="rp-to">Até</label><input class="in" type="date" id="rp-to" value="${c.to}" max="${today}"></div></div><div class="row" style="margin-top:10px;flex-wrap:wrap;gap:6px">${RP_PRESETS.map(([k, l]) => `<button class="btn sm ${u.per === k ? 'pri' : ''}" data-act="rp-preset" data-k="${k}">${l}</button>`).join('')}</div>
    <p class="hint" style="margin:10px 0 0">${cl.err ? `<b style="color:var(--red-t)">${esc(cl.err)}</b>` : `${rpLen(cl.cfg.from, cl.cfg.to)} dias · <b>${a.n}</b> medições${a.ex ? ' (dados de exemplo)' : ''}`}</p></div>`;
  h += `<h2 class="sec">O que entra no relatório</h2><div class="rp-chips">${RP_SECS.map(([k, l]) => chip('rp-sec', k, l, on(c.secs, k), !a.by[k] && !on(c.secs, k), a.by[k] ? (k === 'comparacao' ? 'período comparado com dados' : a.by[k] + ' registro' + (a.by[k] === 1 ? '' : 's')) : 'sem registros no período')).join('')}</div>`;
  if (on(c.secs, 'exames') && typeof ehSeries === 'function') { const EL = ehSeries(S.exams).list.slice(0, 40), mo = c.exMode || 'laudo'; h += `<h2 class="sec">Exames no relatório</h2><div class="card"><div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn sm ${mo === 'laudo' ? 'pri' : ''}" data-act="rp-exmode" data-v="laudo">Laudos</button><button class="btn sm ${mo === 'hist' ? 'pri' : ''}" data-act="rp-exmode" data-v="hist">Evolução por exame</button><button class="btn sm ${mo === 'ambos' ? 'pri' : ''}" data-act="rp-exmode" data-v="ambos">Os dois</button></div><p class="hint" style="margin:8px 0 0">${(c.exKeys || []).length ? (c.exKeys || []).length + ' exame(s) selecionado(s).' : 'Todos os exames.'} Datas, unidades, resultados e referências saem como foram cadastrados. O período é o escolhido acima.</p></div>${EL.length ? `<div class="rp-chips sm" style="margin-top:8px">${EL.map(s => chip('rp-exk', s.key, s.name, on(c.exKeys || [], s.key), false, s.points.length + ' resultado' + (s.points.length === 1 ? '' : 's'))).join('')}</div><p class="hint">Sem seleção, entram todos.</p>` : ''}`; }
  if (on(c.secs, 'indicadores')) h += `<h2 class="sec">Indicadores</h2><div class="rp-chips sm">${Object.entries(RP_IND).map(([k, l]) => chip('rp-ind', k, l, on(c.ind, k))).join('')}</div>`;
  if (on(c.secs, 'graficos')) h += `<h2 class="sec">Gráficos</h2><div class="rp-chips sm">${Object.entries(RP_CHARTS).map(([k, l]) => chip('rp-ch', k, l, on(c.charts, k))).join('')}</div>`;
  if (on(c.secs, 'comparacao') || on(c.charts, 'comparativo')) { const [cf, ct] = rpCmpRange(cl.cfg); h += `<h2 class="sec">Período comparado</h2><div class="card"><div class="row" style="gap:6px"><button class="btn sm ${c.cmp !== 'custom' ? 'pri' : ''}" data-act="rp-cmp" data-v="prev">Período anterior</button><button class="btn sm ${c.cmp === 'custom' ? 'pri' : ''}" data-act="rp-cmp" data-v="custom">Escolher datas</button></div>${c.cmp === 'custom' ? `<div class="form-grid" style="margin-top:10px"><div class="field"><label class="fl" for="rp-cf">De</label><input class="in" type="date" id="rp-cf" value="${c.cmpFrom}" max="${today}"></div><div class="field"><label class="fl" for="rp-ct">Até</label><input class="in" type="date" id="rp-ct" value="${c.cmpTo}" max="${today}"></div></div>` : `<p class="hint" style="margin:8px 0 0">${fmtDate(cf)} a ${fmtDate(ct)}, mesma duração.</p>`}</div>`; }
  h += `<h2 class="sec">Detalhamento e privacidade</h2><div class="card"><div class="row" style="gap:6px"><button class="btn sm ${c.detail !== 'detalhado' ? 'pri' : ''}" data-act="rp-detail" data-v="resumo">Resumido</button><button class="btn sm ${c.detail === 'detalhado' ? 'pri' : ''}" data-act="rp-detail" data-v="detalhado">Detalhado</button></div></div><div class="rp-chips sm" style="margin-top:10px">${chip('rp-flag', 'rec', 'Incluir registros individuais', c.rec, !a.n, a.n ? 'lista cada medição' : 'sem medições')}${chip('rp-flag', 'obs', 'Incluir observações pessoais', c.obs, !a.notes, a.notes ? a.notes + ' anotação(ões)' : 'nenhuma anotação')}${chip('rp-flag', 'name', 'Incluir identificação do perfil', c.name, !(typeof pfLine === 'function' && pfLine()), 'nome, nascimento e equipe')}</div><p class="hint">Nome, observações e registros individuais ficam de fora, a menos que você marque.</p>`;
  const inc = c.secs.filter(k => a.by[k] > 0).map(rpSecName), ok = !cl.err && c.secs.length && inc.length;
  h += `<div class="card rp-sum"><div class="eyebrow">Conteúdo incluído</div><p style="margin:6px 0 0">${ok ? inc.map(esc).join(' · ') : 'Nada com dados para incluir. Ajuste o período ou as categorias.'}</p></div><div class="stack" style="margin-top:12px"><button class="btn pri full" data-act="rp-view" ${ok ? '' : 'disabled'}>Pré-visualizar relatório</button><button class="btn full" data-act="rp-save" ${cl.err ? 'disabled' : ''}>Salvar como modelo</button></div>`;
  return h;
}
function rpPreview() {
  const u = rpUi(), M = u.M; if (!M) return rpPick();
  return `<div class="rp-bar"><button class="btn sm" data-act="rp-edit">← Ajustar</button><button class="btn sm pri" data-act="rp-pdf">PDF</button><button class="btn sm" data-act="rp-share">Compartilhar</button>${IS_NATIVE ? '' : '<button class="btn sm" data-act="rp-print">Imprimir</button>'}<button class="btn sm" data-act="rp-save">Salvar modelo</button></div><p class="hint" id="rp-status" role="status" style="margin:0 0 8px"></p>${M.empty ? '<div class="banner warn" style="display:block">Não há dados para as categorias escolhidas neste período. Ajuste o período ou o modelo.</div>' : ''}${rpHtml(M)}`;
}
function viewRelPers() { const u = rpUi(); return banners() + (u.step === 'cfg' && u.cfg ? rpCfgView() : u.step === 'view' && u.M ? rpPreview() : rpPick()); }
/* ícone próprio (documento com controles): antes caía no ícone padrão e o test19 (I4) falhava */ if (typeof MI !== 'undefined' && !MI.relpers) MI.relpers = '<path d="M6 3h9l4 4v14H6zM14 3v5h5"/><path d="M9 12h3M9 16h3M14.5 12h1.5M14.5 16h1.5"/>';
VIEWS.relpers = viewRelPers; TITLES.relpers = 'Relatórios personalizados'; if (typeof SF_SHORT !== 'undefined') SF_SHORT.relpers = 'Documento descritivo dos seus registros. Não substitui o seu médico.';

/* ---- PDF, compartilhar e imprimir ---- */
async function rpMakePdf(share) {
  const u = rpUi(), M = u.M; if (!M) return;
  if (typeof licAllowed === 'function' && !licAllowed('rel-pdf')) { toast('O PDF do relatório é um recurso premium. A pré-visualização continua livre.'); go('licenca'); return; }
  const st = $('#rp-status'), say = t => { if (st) st.textContent = t; };
  try {
    say('Gerando PDF…');
    try { await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'); await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js'); } catch (e) { }
    if (!window.jspdf || !window.jspdf.jsPDF) { toast('A biblioteca de PDF não carregou. Verifique a conexão e recarregue.'); say(''); return; }
    const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' }); if (typeof doc.autoTable !== 'function') { toast('O módulo de tabelas do PDF não carregou.'); say(''); return; }
    rpRenderPdf(doc, M, { safe: pdfSafe, fmtDate });
    S._share = !!share; let ok; try { ok = await outFile(rpFile(M), doc.output('arraybuffer')); } finally { S._share = false; }
    say(ok ? (share ? 'PDF pronto para compartilhar.' : 'PDF gerado.') : '');
  } catch (e) { console.error(e); toast('Não consegui gerar o PDF: ' + (e && e.message || e)); say(''); }
}
function rpPrint() {
  if (typeof licAllowed === 'function' && !licAllowed('rel-pdf')) { toast('Imprimir o relatório é um recurso premium. A pré-visualização continua livre.'); go('licenca'); return; }
  if (typeof window.print !== 'function') { toast('A impressão não é suportada neste aparelho. Use o PDF.'); return; }
  document.body.classList.add('rp-printing'); const done = () => document.body.classList.remove('rp-printing'); window.addEventListener('afterprint', done, { once: true }); setTimeout(() => { try { window.print(); } catch (e) { toast('Não foi possível imprimir. Use o PDF.'); } setTimeout(done, 1500); }, 60);
}
function rpBuildNow() {
  const u = rpUi(), cl = rpClean(u.cfg, rpToday()); u.cfg = cl.cfg; if (cl.err) { toast(cl.err); return false; }
  try { u.M = rpBuild(u.cfg, rpSrc(), rpDeps()); } catch (e) { console.error(e); toast('Não consegui montar o relatório: ' + (e && e.message || e)); return false; }
  u.step = 'view'; return true;
}
function rpSaveSheet() { const u = rpUi(); openSheet(`<h2>Salvar como modelo</h2><p class="hint" style="margin:0 0 10px">Guarda o que você escolheu para reutilizar sem marcar tudo de novo. Só configurações são salvas, não dados de saúde.</p><label class="fl" for="rp-name">Nome</label><input class="in" id="rp-name" maxlength="40" value="${esc(rpTpl(u.cfg.tpl).t)}"><label class="fl" for="rp-per" style="margin-top:10px">Período ao reutilizar</label><select class="in" id="rp-per"><option value="${u.per && u.per !== 'fixo' ? u.per : 'd30'}">${u.per && u.per !== 'fixo' ? 'Atalho: ' + esc((RP_PRESETS.find(p => p[0] === u.per) || ['', ''])[1]) + ' (recalcula a partir de hoje)' : 'Últimos 30 dias (recalcula a partir de hoje)'}</option><option value="fixo" ${u.per === 'fixo' ? 'selected' : ''}>Estas datas: ${fmtDate(u.cfg.from)} a ${fmtDate(u.cfg.to)}</option></select><label class="fl" for="rp-every" style="margin-top:10px">Lembrar de gerar</label><select class="in" id="rp-every"><option value="">Não lembrar</option><option value="month">Todo mês (mês anterior)</option><option value="week">Toda semana (semana anterior)</option></select><p class="hint">O app não gera relatórios sozinho em segundo plano: quando o mês ou a semana fecha, o modelo aparece como “pronto para gerar” aqui.</p><div class="stack" style="margin-top:12px"><button class="btn pri full" data-act="rp-save-ok">Salvar</button><button class="btn full" data-act="close">Cancelar</button></div>`); }

document.addEventListener('click', async e => {
  const el = e.target.closest && e.target.closest('[data-act^="rp-"]'); if (!el || el.disabled) return; const a = el.dataset.act, u = rpUi(), k = el.dataset.k, today = rpToday(), tg = (arr, v) => { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v); };
  if (a === 'rp-tpl') { u.cfg = rpDefaults(k, today); u.per = 'd30'; u.step = 'cfg'; u.M = null; u.savedId = ''; }
  else if (a === 'rp-back') { u.step = 'pick'; }
  else if (a === 'rp-edit') { u.step = 'cfg'; }
  else if (a === 'rp-preset') { Object.assign(u.cfg, rpPreset(k, today)); u.per = k; }
  else if (a === 'rp-sec') tg(u.cfg.secs, k); else if (a === 'rp-ind') tg(u.cfg.ind, k); else if (a === 'rp-ch') tg(u.cfg.charts, k);
  else if (a === 'rp-flag') u.cfg[k] = !u.cfg[k];
  else if (a === 'rp-exmode') u.cfg.exMode = el.dataset.v;
  else if (a === 'rp-exk') { u.cfg.exKeys = u.cfg.exKeys || []; tg(u.cfg.exKeys, k); }
  else if (a === 'rp-detail') u.cfg.detail = el.dataset.v;
  else if (a === 'rp-cmp') { u.cfg.cmp = el.dataset.v; if (u.cfg.cmp === 'custom' && !rpDateOk(u.cfg.cmpFrom)) { const r = rpCmpRange({ ...u.cfg, cmp: 'prev' }); u.cfg.cmpFrom = r[0]; u.cfg.cmpTo = r[1]; } }
  else if (a === 'rp-view') { if (!rpBuildNow()) return; if (u.savedId) { const it = S.rpSaved.find(x => x.id === u.savedId); if (it && it.every) { it.last = rpDueKey(it, today); await rpPersist(); } } }
  else if (a === 'rp-pdf') { el.disabled = true; await rpMakePdf(false); el.disabled = false; return; }
  else if (a === 'rp-share') { el.disabled = true; await rpMakePdf(true); el.disabled = false; return; }
  else if (a === 'rp-print') { rpPrint(); return; }
  else if (a === 'rp-save') { rpSaveSheet(); return; }
  else if (a === 'rp-save-ok') { const nm = ($('#rp-name') || {}).value, per = ($('#rp-per') || {}).value || 'fixo', ev = ($('#rp-every') || {}).value || ''; if (S.rpSaved.length >= RP_MAXSAVED) { toast('Limite de ' + RP_MAXSAVED + ' modelos salvos. Exclua algum.'); return; } const it = rpSaveItem(nm, rpClean(u.cfg, today).cfg, per, ev); S.rpSaved.push(it); u.savedId = it.id; await rpPersist(); closeSheet(); toast('Modelo salvo.'); }
  else if (a === 'rp-del') { S.rpSaved = S.rpSaved.filter(x => x.id !== el.dataset.id); await rpPersist(); toast('Modelo excluído.'); }
  else if (a === 'rp-run') { const it = S.rpSaved.find(x => x.id === el.dataset.id); if (!it) return; const r = rpFromSaved(it, today); u.cfg = r.cfg; u.per = it.every === 'month' ? 'mprev' : it.every === 'week' ? 'wprev' : it.per; u.savedId = it.id; u.step = 'cfg'; if (r.err) { toast(r.err); } else if (rpBuildNow() && it.every) { it.last = rpDueKey(it, today); await rpPersist(); } }
  if (S.route === 'relpers') { render(); window.scrollTo(0, 0); }
});
document.addEventListener('change', e => {
  const t = e.target, id = t && t.id; if (!id || id.slice(0, 3) !== 'rp-' || S.route !== 'relpers') return; const u = rpUi(); if (!u.cfg) return;
  const m = { 'rp-from': 'from', 'rp-to': 'to', 'rp-cf': 'cmpFrom', 'rp-ct': 'cmpTo' }[id]; if (!m) return; u.cfg[m] = t.value; if (m === 'from' || m === 'to') u.per = 'fixo'; render();
});
