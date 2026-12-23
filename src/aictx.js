/* ================= GLUXO · IA contextual · telas e contextos =================
   Painel discreto "Entender com IA" em cada área. Cada área monta um contexto MÍNIMO a partir dos resultados oficiais que o app já calcula
   (Análise, Métricas, Descobertas, Bolus, Exames...): a IA não recalcula nada e nunca recebe o histórico inteiro.
   Somente leitura: nada aqui grava registro, dose ou tratamento. Regras, verificação e limites ficam em aictx-core.js.
   A chamada passa por getSample() (exams.js) → iaWrap → window.claude (native/ai-core.js): mesma chave local, consentimento, portão premium e estado da IA. */
const AIC_RUN = aicRunnerNew({
  load: () => { try { return JSON.parse(localStorage.getItem('tb-aic-use') || '[]'); } catch (e) { return []; } },
  save: t => { try { localStorage.setItem('tb-aic-use', JSON.stringify(t)); } catch (e) { } }
});
S.aic = { sub: 'visao', open: {}, res: {}, busy: null, abort: null, focus: null };
const AIC_SUBS = [['visao', 'Visão geral'], ['horarios', 'Horários'], ['refeicoes', 'Refeições'], ['recorrencia', 'Recorrência'], ['comparacao', 'Comparação'], ['correlacao', 'Correlações'], ['descobertas', 'Descobertas']];
const AIC_SRC = { horarios: ['tm'], refeicoes: ['rf'], recorrencia: ['rc'], comparacao: ['cmp'], correlacao: ['cr'], descobertas: null };
const AIC_POS_END = ['painel', 'bolus', 'esquemas', 'insulinas', 'insrem'];

function aicAreaOf(route) {
  switch (route) {
    case 'painel': return 'inicio'; case 'historico': return 'historico'; case 'metricas': case 'metrica': return 'metricas'; case 'analise': return 'analise';
    case 'bolus': return /* @clinico:inicio */S.blUi && S.blUi.area === 'alimentos' ? 'alimentos' : 'bolus'/* @clinico:fim *//* @publico:'alimentos' */;
    case 'esquemas': case 'insulinas': case 'insrem': return 'tratamento'; case 'linhatempo': return 'linhatempo'; case 'exames': return 'exames'; case 'relatorios': case 'relpers': return 'relatorios';
  } return null;
}
const aicEff = area => area === 'analise' ? (S.aic.sub === 'visao' ? 'analise' : S.aic.sub) : area;
const aicIso = ms => fmtDate(isoDate(new Date(ms)));
const aicIds = recs => (recs || []).map(r => r.id).slice(0, 300);

/* ---------- contextos (um por área) ---------- */
function aicWin(days) {
  const now = Date.now(), W = anWindows(S.records, days, now), rl = days === 'all' ? 'todo o histórico' : 'últimos ' + days + ' dias';
  return { W, rl, per: W.curR ? rl + ' (' + aicIso(W.curR[0]) + ' a ' + aicIso(W.curR[1]) + ')' : rl };
}
function aicSumCalc(s) { return { medicoes: s.n, dias_com_registro: s.days, media_mg_dl: aicFx(s.mean), desvio_padrao: aicFx(s.sd), cv_pct: aicFx(s.cv), menor_mg_dl: s.min, maior_mg_dl: s.max, pct_medicoes_na_faixa: aicFx(s.pIn, 0), pct_abaixo_de_70: aicFx(s.pLow, 0), pct_acima_da_faixa: aicFx(s.pHigh, 0) }; }
function aicSumFatos(s) { return s.n ? [`${s.n} medições em ${s.days} dias com registro.`, `Média ${aicBr(s.mean)} mg/dL; desvio-padrão ${aicBr(s.sd)}; coeficiente de variação ${aicBr(s.cv, 0)}%.`, `${aicBr(s.pIn, 0)}% das medições na faixa, ${aicBr(s.pLow, 0)}% abaixo de ${LIM.low} e ${aicBr(s.pHigh, 0)}% acima da faixa (proporção de medições, não de tempo).`] : []; }
const aicEmpty = (area, motivo) => ({ area, vazio: true, motivo, fatos: [motivo], n_registros: 0, periodo: '', ids: [] });
function aicBase(area, o) { return Object.assign({ area, sub: undefined, origem: '', calculos: {}, fatos: [], limites: [], ids: [] }, o); }

function aicRecent(recs, n) { return recs.slice().sort((a, b) => b.ts - a.ts).slice(0, n).map(r => ({ data: fmtDate(r.date), hora: r.noTime ? null : r.time, glicemia_mg_dl: r.glucose, contexto: r.context ? CONTEXTS[r.context] : null, refeicao: r.meal ? MEALS[r.meal] : null })); }

function aicBuild(id) {
  try {
    switch (id) {
      case 'inicio': case 'historico': case 'relatorios': {
        const days = id === 'inicio' ? 14 : 30, { W, per } = aicWin(days), s = anSummary(W.cur); if (!s.n) return aicEmpty(id, 'Não há medições reais neste período para resumir.');
        const c = aicBase(id, { periodo: per, n_registros: s.n, origem: 'Resumo da Análise do GLUXO (cálculos oficiais do aplicativo)', calculos: { periodo_atual: aicSumCalc(s) }, fatos: aicSumFatos(s), ids: aicIds(W.cur) });
        if (W.prev && W.prev.length) { const p = anSummary(W.prev); c.calculos.periodo_anterior = aicSumCalc(p); c.fatos.push(`Período anterior de mesmo tamanho: ${p.n} medições, média ${aicBr(p.mean)} mg/dL.`); }
        if (id === 'historico') c.calculos.registros_mais_recentes = aicRecent(W.cur, 15);
        if (id === 'relatorios') { c.calculos.hba1c_laboratorio = S.hba.filter(x => !isEx(x)).slice(-5).map(x => ({ data: fmtDate(x.date), valor_percent: x.value })); c.calculos.exames_cadastrados = S.exams.length; }
        return c;
      }
      case 'metricas': {
        const B = mtBundle(); if (!B) return aicEmpty(id, 'As Métricas não estão disponíveis neste plano.'); const m = B.m, p = B.pm; if (!m.n) return aicEmpty(id, 'Não há medições neste período.');
        const mm = x => ({ medicoes: x.n, dias: x.days, media_mg_dl: aicFx(x.mean), mediana_mg_dl: aicFx(x.median), desvio_padrao: aicFx(x.sd), cv_pct: aicFx(x.cv), tempo_na_faixa_pct_das_medicoes: aicFx(x.tir, 0), abaixo_pct: aicFx(x.tbr, 0), acima_pct: aicFx(x.tar, 0), muito_abaixo_pct: aicFx(x.tbr2, 0), muito_acima_pct: aicFx(x.tar2, 0) });
        const per = (B.period === 'custom' ? 'período personalizado' : 'últimos ' + B.period + ' dias') + ' (' + aicIso(B.cur[0]) + ' a ' + aicIso(B.cur[1]) + ')';
        const c = aicBase(id, { periodo: per, n_registros: m.n, origem: 'Central de Métricas do GLUXO', calculos: { periodo_atual: mm(m), metas_configuradas: { baixa_mg_dl: B.g.low, alta_mg_dl: B.g.high } }, ids: aicIds(B.recs), fatos: [`${m.n} medições em ${m.days} dias.`, `Média ${aicBr(m.mean)} mg/dL, mediana ${aicBr(m.median)}, CV ${aicBr(m.cv, 0)}%.`, `Na faixa ${aicBr(m.tir, 0)}% · abaixo ${aicBr(m.tbr, 0)}% · acima ${aicBr(m.tar, 0)}% (proporção das medições).`] });
        if (p && p.n) { c.calculos.periodo_anterior = mm(p); c.fatos.push(`Período anterior: ${p.n} medições, média ${aicBr(p.mean)} mg/dL, CV ${aicBr(p.cv, 0)}%.`); }
        if (m.small) c.limites.push('Poucas medições ou dias neste período: os indicadores são menos confiáveis.');
        return c;
      }
      case 'analise': case 'horarios': case 'refeicoes': case 'recorrencia': case 'comparacao': case 'correlacao': case 'descobertas': {
        const M = anModel(), s = M.sum; if (!s.n) return aicEmpty(id, 'Não há medições reais neste período para analisar.');
        const per = M.rl + (M.curR ? ' (' + aicIso(M.curR[0]) + ' a ' + aicIso(M.curR[1]) + ')' : '');
        const c = aicBase(id, { sub: (AIC_SUBS.find(x => x[0] === (id === 'analise' ? 'visao' : id)) || [])[1], periodo: per, n_registros: s.n, origem: 'Resultados da Análise do GLUXO', ids: aicIds(M.cur) });
        if (id === 'analise') {
          const h = M.hypo(), hi = M.hyper(), v = M.vari();
          c.calculos = { resumo: aicSumCalc(s), hipoglicemia: { medicoes_abaixo: h.lowN, episodios: h.epN, menor_mg_dl: h.min, madrugada: h.nightly }, hiperglicemia: { medicoes_acima: hi.highN, maior_mg_dl: hi.max }, variabilidade: v.enough ? { dp: aicFx(v.sd), cv_pct: aicFx(v.cv), amplitude: v.amp } : 'dados insuficientes' };
          if (M.psum) c.calculos.periodo_anterior = aicSumCalc(M.psum); c.fatos = aicSumFatos(s).concat([`${h.lowN} medições abaixo de ${LIM.low} (${h.epN} episódios); ${hi.highN} acima da faixa.`]);
          return c;
        }
        if (id === 'horarios') { const sl = M.slots().filter(x => x.enough); c.calculos.contextos = sl.map(x => ({ contexto: x.t, medicoes: x.n, media_mg_dl: aicFx(x.mean), abaixo_pct: aicFx(x.lowPct, 0), acima_pct: aicFx(x.highPct, 0) })); c.fatos = sl.map(x => `${x.t}: ${x.n} medições, média ${aicBr(x.mean)} mg/dL.`); if (!sl.length) c.limites.push('Poucas medições por contexto para mostrar médias.'); }
        if (id === 'comparacao') {
          if (!M.prev || !M.prev.length) return aicEmpty(id, 'Sem período anterior para comparar. Escolha 7, 14, 30, 90 ou 180 dias em vez de "Tudo".');
          const cp = anCompare(M.cur, M.prev); c.calculos.comparacao = cp.rows.map(r => ({ indicador: r.t, atual: aicFx(r.a, r.dec), anterior: aicFx(r.b, r.dec) })); c.limites = cp.warn.slice(); c.fatos = cp.rows.filter(r => ['mean', 'cv', 'pIn'].includes(r.k)).map(r => `${r.t}: ${aicBr(r.a, r.dec)} agora × ${aicBr(r.b, r.dec)} no período anterior.`); c.ids = aicIds(M.cur.concat(M.prev));
        }
        const D = dcData(M); let list = D.res.list; const src = AIC_SRC[id];
        if (src) list = list.filter(d => src.includes(d.src));
        if (id === 'descobertas' && S.aic.focus) { const f = list.filter(d => d.key === S.aic.focus); if (f.length) list = f; }
        list = list.slice(0, id === 'descobertas' && S.aic.focus ? 1 : 10);
        c.calculos.descobertas = list.map(d => ({ id: d.key, titulo: d.title, texto: aicClean(d.text, 300), origem: DS_SRC[d.src], ocorrencias: d.n, dias: d.days, periodo: d.period, evidencias: d.evidence.slice(0, 5), limitacoes: d.limits.slice(0, 3) }));
        c.fatos = c.fatos.concat(list.map(d => `${d.title}: ${aicClean(d.text, 220)} (${d.n} registros em ${d.days} dias)`));
        if (list.length) c.ids = [...new Set([].concat(...list.map(d => d.recIds)))].slice(0, 300);
        else if (!c.calculos.contextos && !c.calculos.comparacao) { c.limites.push(D.res.why || 'Nenhum destaque claro neste período.'); c.limites.push(...D.res.gaps.slice(0, 3).map(g => g.area + ': ' + g.need)); }
        return c;
      }
      case 'alimentos': case 'bolus': {
        const f = S.blUi && S.blUi.flow, meal = f && f.meal, t = meal ? blSum(meal) : null, rows = t ? t.rows : [];
        const item = c => ({ alimento: aicClean(c.f.name, 80), quantidade: c.q, base_cadastro: c.f.basis === 'g' ? '100 g' : 'por unidade', carboidratos_g: aicFx(c.carb), fibras_g: aicFx(c.fib || c.fiber), carboidratos_liquidos_g: aicFx(c.net), proteinas_g: aicFx(c.prot), gorduras_g: aicFx(c.fat), calorias_kcal: aicFx(c.kcal, 0), estimado: !!c.f.est, valores_invalidos_ou_ausentes: !!c.inv });
/* @clinico:inicio */
        if (id === 'bolus') {
          if (!meal || !rows.length) return aicEmpty(id, 'Monte uma refeição com alimentos no cálculo de bolus para eu explicar como o resultado foi obtido.');
          const cd = blDoseOf(t, meal), rr = blRoundRule(), lim = blLimits(meal, (blM()[meal] || []));
          const c = aicBase(id, { periodo: 'refeição em andamento (' + (blMeal(meal) ? blMeal(meal).name : meal) + ')', n_registros: rows.length, origem: 'Cálculo oficial do módulo de bolus do GLUXO (a IA não recalcula)', limites: lim.map(x => aicClean(x, 300)),
            calculos: { itens: rows.map(item), total_carboidratos_g: aicFx(t.carb), total_fibras_g: aicFx(blFib(t)), carboidratos_liquidos_g: aicFx(t.net), razao_insulina_carboidrato_cadastrada: cd.ratio, origem_da_razao: blRatioSrc(meal) === 'periodo' ? 'razão do período' : blRatioSrc(meal) === 'geral' ? 'razão geral' : 'não configurada', resultado_matematico_exato: cd.exact, regra_de_arredondamento_do_usuario: rr, resultado_ajustado_pela_regra: cd.adjusted, motivo_sem_resultado: cd.why ? BL_WHY[cd.why] : null, formula: 'carboidratos líquidos ÷ razão cadastrada' } });
          c.fatos = [`Refeição com ${rows.length} alimento(s); carboidratos líquidos ${aicBr(t.net)} g.`, cd.ratio != null ? `Razão cadastrada: 1:${aicBr(cd.ratio)}.` : 'Razão insulina/carboidrato não configurada.', cd.exact != null ? `Resultado matemático do aplicativo: ${aicBr(cd.exact, 2)} (carboidratos líquidos ÷ razão). Não é recomendação.` : `Sem resultado: ${cd.why ? BL_WHY[cd.why] : 'dados incompletos'}.`]; return c;
        }
/* @clinico:fim */
        const foods = (S.bl.foods || []).slice(0, 15).map(x => ({ alimento: aicClean(x.name, 80), base_cadastro: x.basis === 'g' ? '100 g' : 'por unidade', carboidratos_g: x.carb == null || x.carb === '' ? null : x.carb, fibras_g: x.fiber == null || x.fiber === '' ? null : x.fiber, proteinas_g: x.prot == null || x.prot === '' ? null : x.prot, gorduras_g: x.fat == null || x.fat === '' ? null : x.fat, calorias_kcal: x.kcal == null || x.kcal === '' ? null : x.kcal, estimado: !!x.est }));
        const meals = blMeals().slice(-6).map(m => ({ data: fmtDate(m.date), hora: m.time, refeicao: blMeal(m.meal) ? blMeal(m.meal).name : m.meal, carboidratos_g: aicFx(m.carb), fibras_g: aicFx(m.fiber), liquidos_g: aicFx(m.net), proteinas_g: aicFx(m.prot), gorduras_g: aicFx(m.fat), calorias_kcal: aicFx(m.kcal, 0) }));
        if (!rows.length && !foods.length) return aicEmpty(id, 'Não há alimentos cadastrados para explicar.');
        const c = aicBase(id, { periodo: rows.length ? 'refeição em andamento' : 'alimentos cadastrados', n_registros: rows.length || foods.length, origem: 'Cadastro de alimentos do GLUXO (valores nutricionais cadastrados)', calculos: rows.length ? { refeicao_em_andamento: rows.map(item), carboidratos_liquidos_g: aicFx(t.net) } : { alimentos_cadastrados: foods, refeicoes_registradas_recentes: meals } });
        c.fatos = rows.length ? [`${rows.length} alimento(s) na refeição; carboidratos líquidos ${aicBr(t.net)} g.`] : [`${foods.length} alimento(s) mostrados do cadastro.`].concat(meals.length ? [`${meals.length} refeição(ões) registradas recentes.`] : []);
        if (rows.some(r => r.f.est)) c.limites.push('Há valores estimados (tabelas médias, não medidos).'); return c;
      }
      case 'tratamento': {
        const hasPlan = typeof plHas === 'function' && plHas(), since = Date.now() - 30 * 864e5, log = S.inslog.filter(x => x.ts >= since); if (!hasPlan && !log.length) return aicEmpty(id, 'Não há tratamento cadastrado nem aplicações registradas nos últimos 30 dias.');
        const txt = trExportText(S.plan, S.schemes, { fmtDate, fmtTs: ts => new Date(ts).toLocaleString('pt-BR') }).split('\n').map(l => aicClean(l, 300)).filter(Boolean).slice(0, 80), byKind = {}; log.forEach(x => { const k = INS_KIND[x.kind] || 'Outra'; byKind[k] = (byKind[k] || 0) + 1; });
        return aicBase(id, { periodo: 'tratamento cadastrado e aplicações dos últimos 30 dias', n_registros: log.length, origem: 'Tratamento e registros de insulina do GLUXO (informados pela própria pessoa)', calculos: { tratamento_cadastrado: txt, aplicacoes_registradas_por_tipo: byKind, aplicacoes_recentes: log.slice(-15).map(x => ({ data: fmtDate(x.date), hora: HM(x.ts), tipo: INS_KIND[x.kind] || 'Outra', unidades_anotadas: x.units != null ? x.units : null })) }, fatos: [`${log.length} aplicação(ões) registradas nos últimos 30 dias.`].concat(Object.keys(byKind).map(k => `${k}: ${byKind[k]} registro(s).`)), limites: ['Descreve o que foi cadastrado e anotado; não avalia se doses ou horários estão adequados.'] });
      }
      case 'linhatempo': {
        const ev = thTimeline(TH.events, S.schemes, isoDate(new Date()), isEx).slice(0, 25); if (!ev.length) return aicEmpty(id, 'A linha do tempo ainda não tem mudanças registradas.');
        return aicBase(id, { periodo: 'mudanças mais recentes da linha do tempo', n_registros: ev.length, origem: 'Linha do tempo terapêutica do GLUXO', calculos: { eventos: ev.map(e => ({ data: e.ts ? aicIso(e.ts) : null, texto: aicClean(thDesc(e), 200) })) }, fatos: [`${ev.length} mudança(s) mais recentes registradas.`] });
      }
      case 'exames': {
        if (!S.exams.length) return aicEmpty(id, 'Não há exames cadastrados.'); const ser = ehSeries(S.exams), lines = ehLines(ser).split('\n').map(l => aicClean(l, 700)).filter(Boolean), ds = S.exams.map(e => e.date).filter(Boolean).sort();
        return aicBase(id, { periodo: ds.length ? fmtDate(ds[0]) + ' a ' + fmtDate(ds[ds.length - 1]) : 'exames cadastrados', n_registros: S.exams.length, origem: 'Exames cadastrados no GLUXO (valores, unidades e referências do laudo)', calculos: { resultados_por_exame: lines }, fatos: [`${S.exams.length} exame(s) cadastrado(s), ${ser.length} tipo(s) de resultado.`], limites: ['Referências variam entre laboratórios e a interpretação não é diagnóstico.'] });
      }
    }
  } catch (e) { console.error(e); }
  return null;
}

/* ---------- painel ---------- */
/* Aviso fixo da janela de IA (texto de src/aipolicy-core.js), sempre dentro da própria janela e nunca só em termos de uso */
function aipWarnHTML(id) { return typeof aipWarnOf === 'function' ? `<div class="aip-warn" role="note"><b>Aviso</b><p>${esc(aipWarnOf(id))}</p></div>` : ''; }
const aicSvg = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/></svg>';
const aicFp = () => typeof IAS !== 'undefined' ? IAS.fp || '' : '';
function aicBlocksHTML(parsed) { return parsed.blocks.map(b => `<div class="aic-b k-${b.k}"><span class="aic-t">${esc(AIC_LABELS[b.k])}</span>${askFmt(b.text)}</div>`).join(''); }
function aicUsedHTML(ctx) {
  const ids = ctx.ids || [], recs = ids.length ? anRecs(ids.slice(0, 60)) : [];
  return recs.length ? `<details class="aic-d"><summary>Registros usados (${ids.length})</summary>${ids.length > recs.length ? `<p class="an-note">Mostrando ${recs.length} de ${ids.length}.</p>` : ''}${pmRecList(recs)}</details>` : '';
}
function aicResHTML(id) {
  const x = S.aic.res[id]; if (!x) return '';
  if (x.scope) return `<div class="aic-res aic-warn" role="status"><b>Fora do que a IA pode fazer</b><p>${esc(x.scope)}</p></div>`;
  if (x.err) return `<div class="aic-res aic-warn" role="alert"><b>Não consegui obter a resposta da IA</b><p>${esc(x.err)}</p><p class="hint">O resumo calculado pelo aplicativo continua disponível acima.</p></div>`;
  const ctx = x.ctx, g = x.g, r = x.r; let h = '<div class="aic-res" role="status" aria-live="polite">';
  h += g.ok ? aicBlocksHTML(x.parsed) : `<div class="aic-b k-insuf"><span class="aic-t">Resposta descartada</span><p>${esc(AIC_BLOCKED_MSG)}</p></div>`;
  if (g.ok && x.parsed.unlabeled) h += '<p class="an-note">A IA não separou a resposta em blocos: leia tudo como interpretação, não como dado do aplicativo.</p>';
  if (r.truncated) h += '<p class="aic-warn-l">Resposta incompleta: foi cortada pelo limite do modelo. Pergunte de novo de forma mais específica.</p>';
  g.warn.forEach(w => { h += `<p class="aic-warn-l">${esc(AIC_WARN_MSG[w])}</p>`; });
  h += `<p class="aic-meta">Origem: ${esc(ctx.origem || 'registros do GLUXO')} · Operação: ${esc(AIC_AREAS[ctx.area] && AIC_AREAS[ctx.area].op || 'consulta e organização dos registros')}</p><p class="aic-meta">Base: ${esc(ctx.periodo)} · ${ctx.n_registros} registro(s)${r.cached ? ' · resposta reaproveitada (mesmos dados)' : ''}${x.env && x.env.cut ? ' · parte dos dados foi omitida por tamanho' : ''}</p>`;
  h += `<details class="aic-d"><summary>O que foi enviado à IA</summary><p class="an-note">Só este resumo calculado e a sua pergunta, sem nome, CPF, e-mail ou telefone. O envio é para o provedor que você configurou.</p><pre class="aic-pre">${esc(JSON.stringify(x.env.sent, null, 1).slice(0, 6000))}</pre></details>`;
  h += aicUsedHTML(ctx);
  h += `<div class="aic-act"><button type="button" class="btn sm" data-aic="copy" data-id="${id}">Copiar</button><button type="button" class="btn sm" data-aic="again" data-id="${id}">Perguntar de novo</button><button type="button" class="btn sm" data-aic="chat" data-id="${id}">Continuar na conversa</button></div>`;
  return h + '<p class="aic-disc">A IA pode errar e não substitui a sua equipe de saúde.</p></div>';
}
function aicPanelHTML(area) {
  const id = aicEff(area), A = AIC_AREAS[id], st = S.aic, open = !!st.open[area];
  let h = `<details class="aic" data-aic-area="${area}" ${open ? 'open' : ''}><summary><span class="aic-i">${aicSvg}</span><span class="aic-s"><b>Entender com IA</b><small>${esc(AIC_AREAS[area].t)}</small></span></summary>`;
  if (!open) return h + '</details>';
  h += '<div class="aic-body">' + aipWarnHTML(id);
  if (area === 'analise') h += `<div class="aic-chips" role="group" aria-label="O que explicar">${AIC_SUBS.map(([k, l]) => `<button type="button" class="aic-chip" data-aic="sub" data-k="${k}" aria-pressed="${st.sub === k}">${l}</button>`).join('')}</div>`;
  const ctx = aicBuild(id), ai = aiState(), off = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (!ctx) h += '<p class="hint">Não consegui montar o resumo desta tela agora.</p>';
  else {
    h += `<div class="aic-sum"><p class="aic-meta">${ctx.vazio ? '' : `Período: ${esc(ctx.periodo)} · ${ctx.n_registros} registro(s) · ${esc(ctx.origem)}`}</p>${ctx.fatos.length ? `<ul class="plain">${ctx.fatos.map(f => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}${(ctx.limites || []).length && !ctx.vazio ? `<p class="an-note">${ctx.limites.map(esc).join(' ')}</p>` : ''}${id === 'descobertas' && st.focus ? '<button type="button" class="btn sm" data-aic="unfocus">Voltar a todas as descobertas</button>' : ''}</div>`;
    if (!ctx.vazio) {
      if (ai !== 'ok') h += `<div class="aic-need"><b>${ai === 'none' ? 'IA indisponível aqui' : 'Configure a IA para pedir explicações'}</b><p class="hint">O resumo acima funciona sem IA.${ai === 'notcfg' && VIEWS.ia ? '' : ''}</p>${ai === 'notcfg' && VIEWS.ia ? '<button type="button" class="btn sm pri" data-act="go" data-r="ia">Configurar a IA</button>' : ''}</div>`;
      else {
        if (off) h += '<p class="aic-warn-l">Sem conexão: o resumo acima continua disponível, mas a IA só responde com internet.</p>';
        const busy = st.busy === id;
        h += `<div class="aic-q">${A.sug.map((q, i) => `<button type="button" class="aic-sug" data-aic="sug" data-i="${i}" ${busy ? 'disabled' : ''}>${esc(q)}</button>`).join('')}</div>`;
        h += `<div class="aic-ask"><textarea class="in" id="aic-q" rows="2" maxlength="300" placeholder="Pergunte algo sobre esta tela" ${busy ? 'disabled' : ''}></textarea><button type="button" class="btn pri sm" data-aic="ask" ${busy ? 'disabled' : ''}>${busy ? 'Consultando…' : 'Perguntar'}</button></div>`;
        if (busy) h += `<p class="aic-wait"><span class="ia-spin" aria-hidden="true"></span> Consultando a IA com o resumo de ${ctx.n_registros} registro(s)… <button type="button" class="btn sm" data-aic="cancel">Cancelar</button></p>`;
      }
    }
  }
  h += aicResHTML(id) + '</div>';
  return h + '</details>';
}
function aicPaint() { const el = document.querySelector('details.aic'); if (el) { const y = window.scrollY; el.outerHTML = aicPanelHTML(el.dataset.aicArea); window.scrollTo(0, y); } }
function aicMount(view, route) {
  if (!HAS_CLAUDE || !view || view.querySelector('.aic')) return;
  const area = aicAreaOf(route); if (!area) return; const wrap = document.createElement('div'); wrap.innerHTML = aicPanelHTML(area); const el = wrap.firstElementChild;
  if (AIC_POS_END.includes(route)) { const sn = view.querySelector('.sf-note.bottom'); if (sn) sn.before(el); else view.appendChild(el); }
  else { const a = view.querySelector('.sf-note') || view.querySelector('#ia-tag') || view.querySelector('h1.pg'); if (a) a.after(el); else view.prepend(el); }
}

/* ---------- pedido ---------- */
async function aicAsk(area, question, fresh) {
  const id = aicEff(area), st = S.aic; if (st.busy) return; question = String(question || '').trim() || AIC_AREAS[id].q;
  const ctx = aicBuild(id); if (!ctx || ctx.vazio) return;
  const sc = aicScope(question); if (sc.blocked) { st.res[id] = { scope: sc.msg }; aicPaint(); return; }
  if (navigator.onLine === false) { st.res[id] = { err: 'Sem conexão com a internet. Tente de novo quando voltar a rede.' }; aicPaint(); return; }
  const sample = await getSample(id); if (!sample) { st.res[id] = { err: 'A IA não está disponível aqui. Configure em Mais → Inteligência artificial.' }; aicPaint(); return; }
  const env = aicEnvelope(id, question, ctx, { today: fmtDate(isoDate(new Date())) }), key = aicKey(id, question, ctx, aicFp());
  st.busy = id; st.abort = typeof AbortController !== 'undefined' ? new AbortController() : null; aicPaint();
  try {
    const r = await AIC_RUN.run(key, async () => { const o = await sample(env.prompt, { modelTier: 'default', cache: false, userText: question, signal: st.abort && st.abort.signal }); return { text: (o && o.text) || '', truncated: !!(o && o.truncated) }; }, { fresh });
    if (!String(r.text).trim()) throw { aiMsg: 'A IA não devolveu texto. Tente de novo.' };
    const g = aicGuard(r.text); st.res[id] = { ctx, env, r, g, parsed: aicParse(g.text) };
  } catch (e) { if (e && (e.code === 'ai_policy_denied' || e.code === 'ai_policy_blocked')) st.res[id] = { scope: e.aiMsg }; else if (!(e && e.code === 'aborted')) st.res[id] = { err: e && e.aiMsg ? e.aiMsg : sampleErrMsg(e) }; else delete st.res[id]; }
  st.busy = null; st.abort = null; aicPaint();
}
window.addEventListener('tb-ai-config', () => { try { AIC_RUN.reset(); S.aic.res = {}; } catch (e) { } });
document.addEventListener('toggle', e => { const el = e.target; if (el && el.classList && el.classList.contains('aic')) { S.aic.open[el.dataset.aicArea] = el.open; if (el.open && !el.querySelector('.aic-body')) aicPaint(); } }, true);
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-aic],[data-aic-disc]'); if (!b) return;
  const pn = document.querySelector('details.aic'), area = pn && pn.dataset.aicArea, id = area ? aicEff(area) : null, st = S.aic;
  if (b.dataset.aicDisc) { e.preventDefault(); st.sub = 'descobertas'; st.focus = b.dataset.aicDisc; S.route === 'analise' && (st.open.analise = true); st.res.descobertas = null; delete st.res.descobertas; render(); const p = document.querySelector('details.aic'); if (p) { p.scrollIntoView({ block: 'start' }); aicAsk('analise', 'Explique por que esta descoberta foi identificada e quais são as suas limitações.'); } return; }
  const a = b.dataset.aic;
  if (a === 'sub') { st.sub = b.dataset.k; st.focus = null; aicPaint(); }
  else if (a === 'unfocus') { st.focus = null; delete st.res.descobertas; aicPaint(); }
  else if (a === 'sug') aicAsk(area, AIC_AREAS[id].sug[+b.dataset.i]);
  else if (a === 'ask') { const q = document.getElementById('aic-q'); aicAsk(area, q && q.value); }
  else if (a === 'again') { const x = st.res[id]; aicAsk(area, x && x.env ? x.env.question : '', true); }
  else if (a === 'cancel') { try { st.abort && st.abort.abort(); } catch (x) { } }
  else if (a === 'copy') { const x = st.res[id]; if (x && x.g && x.g.ok) { const t = x.parsed.blocks.map(k => AIC_LABELS[k.k] + '\n' + k.text).join('\n\n') + '\n\nBase: ' + x.ctx.periodo + ' · ' + x.ctx.n_registros + ' registro(s). Gerado por IA; não substitui a equipe de saúde.'; try { navigator.clipboard.writeText(t); toast('Resposta copiada.'); } catch (z) { toast('Não consegui copiar.'); } } }
  else if (a === 'chat') { const c = aicBuild(id); S.askCtx = { id, t: AIC_AREAS[id].t, fatos: c ? aicLocal(c).slice(0, 12) : [] }; go('perguntas'); }
});
/* Contexto da tela de origem para a conversa: só o resumo calculado (limitado), nunca registros brutos. */
function aicChatCtx() {
  const c = S.askCtx; if (!c || !c.fatos || !c.fatos.length) return '';
  return '\nTela de origem da conversa: ' + c.t + '. Resumo já calculado pelo aplicativo nessa tela (use como ponto de partida e confirme com as ferramentas): ' + c.fatos.map(f => aicClean(f, 240)).join(' | ').slice(0, 1500);
}
