/* ================= Painel em cards (visual novo) =================
   Reversível: o visual antigo continua inteiro em viewPainelClassic() (app.js).
   A chave "Visual do Início" (Cards | Clássico) fica no topo do Painel e guarda a escolha neste aparelho.
   Para voltar de vez ao antigo: troque o valor padrão de pnlGet() para 'classic'. */
const PNL_KEY = 'tb-pnl';
function pnlGet() { try { return localStorage.getItem(PNL_KEY) === 'classic' ? 'classic' : 'cards'; } catch (e) { return 'cards'; } }
let pnlMode = pnlGet();
function pnlSet(v) { pnlMode = v === 'classic' ? 'classic' : 'cards'; try { localStorage.setItem(PNL_KEY, pnlMode); } catch (e) { } }
/* A escolha do visual do Início agora fica em Aparência → Visual do Painel (mesma chave, mesmo armazenamento, mesmo efeito). */
function pnlCard() {
  const o = [['cards', 'Cartões', 'Visual novo, em cartões. Toque em um cartão para ver os detalhes.'], ['classic', 'Clássico', 'Visual antigo do Início, completo.']];
  return `<h2 class="sec">Visual do Painel</h2><div class="card" style="margin-bottom:12px"><p class="hint" style="margin:0 0 10px">Escolha como a tela Início é mostrada. A escolha é aplicada na hora e fica guardada neste aparelho.</p><div class="seg" role="group" aria-label="Visual do Início" style="display:flex">${o.map(([k, t]) => `<button class="grow" data-act="pnl-mode" data-v="${k}" aria-pressed="${pnlMode === k}">${t}</button>`).join('')}</div><p class="hint" style="margin:8px 0 0">${esc(o.find(x => x[0] === pnlMode)[2])}</p></div>`;
}
/* Central de métricas: UM bloco de acesso depois dos cartões (os cartões não mudam). Só aparece quando já há medições, como o resto do Início. */
function viewPainel() { const ed = typeof inEditing === 'function' && S.records.length && inEditing(); return (pnlMode === 'classic' ? viewPainelClassic() : viewPainelCards()) + (S.records.length && typeof mtHomeBlock === 'function' ? (ed ? inFixRow('bottom') : '') + mtHomeBlock() : ''); }

const PNI = {
  drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  hb: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/><circle cx="12" cy="14" r="2.4"/>',
  bars: '<path d="M5 20v-7M12 20V5M19 20v-10"/>',
  trend: '<path d="M3 17l6-6 4 4 8-9"/><path d="M15 6h6v6"/>',
  syringe: '<path d="M15 4l5 5M17 6l-9.5 9.5L6 19l3.5-1.5L19 8M12 9l3 3M3 21l3-3"/>',
  scale: '<path d="M12 4v16M7 20h10M5 7h14"/><path d="M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z"/>',
  down: '<path d="M12 4v16M6 14l6 6 6-6"/>',
  up: '<path d="M12 20V4M6 10l6-6 6 6"/>',
  warn: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>',
  pie: '<path d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M14.5 3.5A9 9 0 0 1 20.5 9.5h-6z"/>',
  cmp: '<path d="M4 7h13M13 3l4 4-4 4M20 17H7M11 13l-4 4 4 4"/>'
};
const pnIc = k => `<svg class="pn-ic" viewBox="0 0 24 24" aria-hidden="true">${PNI[k]}</svg>`;
const pnHead = (ic, t) => `<span class="pn-h">${pnIc(ic)}<span class="pn-t">${t}</span></span>`;
/* st: estado do cartão no padrão único de três estados (logic.js): 'normal' (borda verde, ✓) · 'attention' (âmbar, !) · 'critical' (vermelha, ▲) · null = sem classificação.
   Valores antigos (true/false, ok/warn/bad) ainda são aceitos (vsNorm). Além da cor, o estado vai em data-vs, no símbolo do canto e no texto lido pelo leitor de tela. */
const PN_VS_ARIA = { normal: ', estado normal', attention: ', estado de atenção', critical: ', estado crítico' };
const pnCard = (key, cls, ic, title, body, label, st) => { const vs = vsNorm(st); return `<button type="button" class="pn-c pn-${key} ${cls || ''}${vs ? ' ' + vsClass(vs) : ''}"${vs ? ` data-vs="${vs}" title="${vsText(vs)}"` : ''} data-pm="${key}" aria-haspopup="dialog" aria-label="${esc(label || title)}${vs ? PN_VS_ARIA[vs] : ''}. Toque para ver os detalhes.">${pnHead(ic, title)}${body}</button>`; };

/* ---------- dados comuns ---------- */
function pnData() {
  /* mesma base do Resumo do dia (inSituation): medições reais; os exemplos só contam quando não há nenhuma real */
  const real = S.records.filter(r => !isEx(r)), all = real.length ? real : S.records, last = all[all.length - 1], { cur, prev } = curRange();
  const rc = inRange(all, cur[0], cur[1]), rp = inRange(all, prev[0], prev[1]), sc = stats(rc), sp = stats(rp);
  const todayIso = isoDate(new Date()), iso = S.day || todayIso, rs = dayRecs(iso), sd = stats(rs);
  return { all, last, cur, prev, rc, rp, sc, sp, cmp: compareStats(sc, sp), iso, isToday: iso === todayIso, rs, sd };
}
/* percentual de medições: nunca mostra 0% havendo ocorrência, nem 100% faltando alguma */
const pnPct = (q, n) => { if (!n) return '—'; const v = q / n * 100; return (q && v < 0.5 ? '<1' : q < n && v >= 99.5 ? '>99' : v.toFixed(0)) + '%'; };
/* quantidade com o percentual; período sem medições é "—", não zero */
const pnQt = (q, n) => n ? `${q} (${pnPct(q, n)})` : '—';
const pnDayLab = (iso, isToday) => isToday ? 'Hoje' : iso === isoDate(new Date(addDays(Date.now(), -1))) ? 'Ontem' : fmtDate(iso);

/* ---------- Tratamento (resumo) ---------- */
/* relógio igual ao do card de Insulinas: horas e minutos grandes, segundos menores */
function pnClock(b, attrs) {
  const t = hms(Math.abs(b.rem)), over = b.st === 'over';
  return `<span class="pn-clk${over ? ' over' : ''}" data-st="${b.st}"${attrs || ''}><span class="pn-hm">${over ? '+' : ''}${t.slice(0, -3)}</span><small class="pn-s">${t.slice(-3)}</small></span>`;
}
/* Doses de insulina (basal e rápidas) pelos horários cadastrados em Meu tratamento.
   Destaque: a atrasada há até 2 h; senão a próxima; senão a atrasada mais recente; com o dia concluído, a primeira de amanhã. */
const PN_LATE_MS = 2 * 3600e3;
function pnDoses(now = Date.now()) {
  const dayIso = n => isoDate(new Date(addDays(now, n))), today = dayIso(0);
  const occ = n => {
    const day = dayIso(n), sl = trSlots(S.plan, day, mkTs), as = trAssign(sl, day, S.inslog, mkTs);
    return sl.filter(x => x.time).map(x => ({ key: day + '|' + x.key, time: x.time, at: mkTs(day, x.time), name: x.it.name || 'Insulina', done: !!(as[x.key] || []).length, skip: insSkippedAt(x.it.id, x.time, day) }));
  };
  const hoje = occ(0), open = x => !x.done && !x.skip;
  /* antes da meia-noite: só o que venceu há pouco continua pendente */
  const pend = occ(-1).filter(x => open(x) && now - x.at <= PN_LATE_MS).concat(hoje.filter(open)).sort((a, b) => a.at - b.at);
  const late = pend.filter(x => x.at <= now), next = pend.filter(x => x.at > now), recent = late.filter(x => now - x.at <= PN_LATE_MS);
  let focus = recent[recent.length - 1] || next[0] || late[late.length - 1] || null;
  for (let n = 1; !focus && n <= 7; n++) focus = occ(n).find(open) || null;
  if (!focus) return null;
  const rem = focus.at - now, st = rem <= 0 ? 'over' : rem <= 3600e3 ? 'soon' : 'ok';
  const group = pend.filter(x => x.at === focus.at), names = (group.length ? group : [focus]).map(x => x.name).join(' + ');
  const day = isoDate(new Date(focus.at)), when = (day === today ? '' : day === dayIso(1) ? 'amanhã ' : day === dayIso(-1) ? 'ontem ' : PL_WD[new Date(focus.at).getDay()] + ' ') + focus.time;
  return { focus, rem, st, names, when, late: late.filter(x => x.at !== focus.at), after: next.filter(x => x.at > focus.at), total: hoje.length, done: hoje.filter(x => x.done).length };
}
setInterval(() => {
  if (typeof inDrag !== 'undefined' && inDrag.on) return;
  const el = document.querySelector('.pn-clk'); if (!el || typeof insLoaded === 'undefined' || !insLoaded) return;
  let b;
  if (el.dataset.key) { b = pnDoses(); if (!b || b.focus.key !== el.dataset.key) { render(); return; } }
  else b = basalInfo();
  if (!b || b.st !== el.dataset.st) { render(); return; }
  const t = hms(Math.abs(b.rem)), hm = el.querySelector('.pn-hm'), sec = el.querySelector('.pn-s');
  if (hm) hm.textContent = (b.st === 'over' ? '+' : '') + t.slice(0, -3); if (sec) sec.textContent = t.slice(-3);
}, 500);
function basalDayLab(ts) {
  const d = new Date(ts), t = new Date(), y = new Date(); y.setDate(t.getDate() - 1);
  return d.toDateString() === t.toDateString() ? 'hoje' : d.toDateString() === y.toDateString() ? 'ontem' : fmtDM(ts);
}
function pnTrat() {
  const p = S.plan, on = k => p.types.includes(k), lines = []; let big = '—', unit = '', st = null;
  if (!p.types.length) return { big, unit, sub: 'Escolha como você trata o diabetes.', lines: [] };
  if (on('insulina')) {
    try { insRoll(); } catch (e) { }
    const d = pnDoses();
    if (d) {
      st = d.st === 'over' ? 'critical' : d.st === 'soon' || d.late.length ? 'attention' : 'normal';
      big = pnClock(d, ` data-key="${esc(d.focus.key)}"`); unit = `${esc(d.names)} · ${d.st === 'over' ? (/^\d/.test(d.when) ? 'das ' : '') + d.when + ' · atrasada' : (/^\d/.test(d.when) ? 'às ' : '') + d.when}`;
      const list = l => l.slice(0, 3).map(x => `${x.name} ${x.time}`).join(', ') + (l.length > 3 ? ` +${l.length - 3}` : '');
      if (d.late.length) lines.push('Atrasadas: ' + list(d.late));
      if (d.after.length) lines.push('Depois: ' + list(d.after));
      if (d.total) lines.push(`Hoje: ${d.done} de ${d.total} registrada${d.done === 1 ? '' : 's'}`);
    } else { /* sem horário confirmado: continua valendo a contagem de 24 h da basal */
      const b = !(p.insulin || []).length || arBasalActive(p) ? basalInfo() : null /* basal suspensa ou removida não gera atraso */, activeIns = (p.insulin || []).filter(x => !x.paused && !x.sug && (x.name || (x.times || []).length)), sk = skipped('basal');
      if (sk) { big = 'Pulada'; unit = 'basal hoje'; }
      else if (b) { st = b.st === 'ok' ? 'normal' : b.st === 'soon' ? 'attention' : 'critical'; big = pnClock(b); unit = b.st === 'over' ? 'passaram 24 h · atraso' : 'faltam para a próxima basal'; lines.push(`Última basal: ${basalDayLab(S.ins.basalTs)} ${HM(S.ins.basalTs)}`); if (b.st !== 'ok') lines.push(b.st === 'over' ? '▲▲ Hora da basal' : '▲ Chegando a hora da basal'); }
      else { big = '—'; unit = 'basal sem contagem'; }
      lines.push(`Insulinas: ${activeIns.length}`);
    }
  }
  if (on('remedios')) { const n = p.meds.filter(x => x.name || x.times.length).length; lines.push(`Medicamentos: ${n || 'nenhum'}`); if (big === '—' && !on('insulina')) { big = String(n); unit = n === 1 ? 'medicamento' : 'medicamentos'; } }
  if (on('bomba')) lines.push('Bomba de insulina');
  return { big, unit, sub: lines.join(' · '), st, lines };
}

/* ---------- Painel (Início) ----------
   Resumo do dia (só o dia atual, recolhido/expandido; fixo) + cartões personalizáveis (inicio.js): Período de análise (seletor 7/30/90 independente), indicadores, atalhos, acontecimentos e os demais.
   Todos os cartões e janelas de detalhe de antes continuam existindo; o seletor de período segue valendo para os cartões e indicadores históricos. */
function viewPainelCards() {
  const d = pnData(), { all, sc, cmp, rc } = d;
  if (!all.length) return viewPainelClassic(); // boas-vindas
  const M = inModel();
  const ed = inEditing();
  let h = (ed ? inEditBar() : inTopBtn() + (typeof gxNavBar === 'function' ? gxNavBar() : '')) + banners() + labelBanner() + pfInvite() + prNotice('painel');
  const C = {};
  C.hoje = inDayCard(d, inSzOf('hoje'));
  const e = est90();
/* @clinico:inicio */
  C.hba = pnCard('hba', 'wide', 'hb', 'Hemoglobina glicada',
    e.ok ? `<span class="pn-row"><span class="pn-big num">≈ ${fn(e.value, 1)}<small>%</small></span>${a1cBadge(e.value)}<span class="pn-sub pn-r">Estimativa: 90 dias</span></span>`
      : `<span class="pn-row"><span class="pn-big num">—</span><span class="pn-sub pn-r">Estimativa indisponível: ${e.st.n} medições em ${e.days} dias (precisa de 30 em 20 dias)</span></span>`,
    e.ok ? `HbA1c estimada: aproximadamente ${fn(e.value, 1)} por cento` : 'HbA1c estimada indisponível', e.ok ? vsFromBand(a1cEval(e.value, S.a1cT).k) : null);
/* @clinico:fim */
/* @publico: C.hba = pubHbaPn(pnCard, e); */
  C.evo = evoCard(d);
  const tr = pnTrat();
  C.evotrat = evCard();
  C.trat = tkCard(tr);
  C.var = inVarCard(M);
  C.med = pnCard('med', '', 'bars', 'Média no período', `<span class="pn-big num">${fm(sc.mean)}<small>mg/dL</small></span><span class="pn-sub">${inDiffText(sc, d.sp, cmp, S.period)}</span>`, 'Média no período', sc.n ? vsFromBand(bandOf(sc.mean).k) : null);
  C.cmp = pnCard('cmp', '', 'cmp', 'Variação da média', `<span class="pn-big num">${inCmpOk(sc, d.sp) ? fsign(cmp.pct, 0) : '—'}<small>%</small></span>${inCmpOk(sc, d.sp) ? inCmpBars(d.sc.mean, d.sp.mean) : ''}<span class="pn-sub">${inCmpOk(sc, d.sp) ? `na média, em relação aos ${S.period} dias anteriores` : 'precisa de 5 medições em cada período'}</span>`, inCmpOk(sc, d.sp) ? `Comparação: média atual ${fm(sc.mean)} mg/dL, anterior ${fm(d.sp.mean)} mg/dL, ${fsign(cmp.pct, 0)} por cento` : 'Comparação indisponível: precisa de 5 medições em cada período');
  C.min = pnCard('min', 'mini', 'down', 'Menor glicemia', `<span class="pn-big num">${f0(sc.min)}</span><span class="pn-unit">mg/dL</span>`, 'Menor glicemia do período', sc.n ? vsFromBand(bandOf(sc.min).k) : null);
  C.max = pnCard('max', 'mini', 'up', 'Maior glicemia', `<span class="pn-big num">${f0(sc.max)}</span><span class="pn-unit">mg/dL</span>`, 'Maior glicemia do período', sc.n ? vsFromBand(bandOf(sc.max).k) : null);
  C.n = pnCard('n', 'mini', 'bars', 'Medições', `<span class="pn-big num">${sc.n}</span><span class="pn-unit">no período</span>`, 'Quantidade de medições no período');
  const bc0 = bandCounts(rc), hipoVs = sc.n ? vsFromLows(sc.hypo, sc.n, bc0.vlow > 0) : null, hiperVs = sc.n ? vsFromHighs(sc.hyper, sc.n, bc0.vhigh > 0) : null;
  C.hipo = pnCard('hipo', '', 'warn', 'Hipoglicemias', `<span class="pn-big num">${sc.n ? sc.hypo : '—'}<small>${sc.hypo === 1 ? 'medição' : 'medições'}</small></span>${inMiniBar(sc.hypo, sc.n, vsNorm(hipoVs) === 'attention' ? 'warn' : 'bad')}<span class="pn-sub">${sc.n ? pnPct(sc.hypo, sc.n) + ' das medições' : 'sem medições'}</span>`, `Medições abaixo de ${LIM.low}`, hipoVs);
  C.hiper = pnCard('hiper', '', 'warn', 'Hiperglicemias', `<span class="pn-big num">${sc.n ? sc.hyper : '—'}<small>${sc.hyper === 1 ? 'medição' : 'medições'}</small></span>${inMiniBar(sc.hyper, sc.n, vsNorm(hiperVs) === 'critical' ? 'bad' : 'warn')}<span class="pn-sub">${sc.n ? pnPct(sc.hyper, sc.n) + ' das medições' : 'sem medições'}</span>`, 'Medições acima da faixa', hiperVs);
  /* Início: Menor + abaixo da faixa e Maior + acima da faixa num card só. Só quando os dois estão visíveis; na personalização continuam separados. */
  if (!ed) {
    const on = inVisible(inPrefs());
    const uni = (k, mk, title, lab, v, qt, tone, vs) => {
      if (!on.includes(k) || !on.includes(mk)) return;
      const pct = sc.n ? pnPct(qt, sc.n) + ' das medições' : 'sem medições';
      C[k] = pnCard(k, 'wide pn-uni', mk === 'min' ? 'down' : 'up', title, `<span class="uni"><span class="uni-x sp"><small>${lab}</small><span class="pn-big num">${sc.n ? f0(v) : '—'}<small>mg/dL</small></span></span><span class="uni-q sp"><span class="pn-big num">${sc.n ? qt : '—'}<small>${qt === 1 ? 'medição' : 'medições'}</small></span>${inMiniBar(qt, sc.n, tone)}<span class="pn-sub">${pct}</span></span></span>`, `${title}. ${lab}: ${sc.n ? f0(v) + ' mg/dL' : 'sem dados'}. ${sc.n ? `${qt} ${qt === 1 ? 'medição' : 'medições'}, ` : ''}${pct}`, vs);
      C[mk] = '';
    };
    uni('hipo', 'min', 'Hipoglicemias', 'Menor glicemia', sc.min, sc.hypo, vsNorm(hipoVs) === 'attention' ? 'warn' : 'bad', hipoVs);
    uni('hiper', 'max', 'Hiperglicemias', 'Maior glicemia', sc.max, sc.hyper, vsNorm(hiperVs) === 'critical' ? 'bad' : 'warn', hiperVs);
    if (C.min === '' && C.max === '') C.n = C.n.replace('pn-n mini', 'pn-n wide pn-uni-n');
  }
  const bc = bandCounts(rc), n = rc.length;
  C.dist = pnCard('dist', 'wide pn-dist-c', 'pie', 'Distribuição por faixa',
    n ? `<span class="pn-bar" aria-hidden="true">${BAND_LIST.filter(b => bc[b.k]).map(b => `<i class="d-${b.k}" style="flex:${bc[b.k]}"></i>`).join('')}</span><span class="pn-leg">${BAND_LIST.filter(b => bc[b.k]).map(b => `<span><i class="d-${b.k}"></i><b class="num">${pnPct(bc[b.k], n)}</b> ${b.name.toLowerCase()}</span>`).join('')}</span>` : '<span class="pn-sub">Sem medições neste período.</span>',
    'Distribuição por faixa');
  /* cards que antes eram fixos (período, indicadores, atalhos, acontecimentos): agora entram na lista personalizável */
  C.per = inPeriodo(M);
  IN_IND.forEach(i => { C[inIndId(i.k)] = inIndCard(i.k, M); });
  C.atalhos = inShortcutsHTML();
  C.eventos = inEventsCard(M, inSzOf('eventos'));
  /* tamanhos (0.49.0): marca cada card com data-sz e, no expandido, acrescenta as linhas complementares */
  const pmOf = { med: 'med', cmp: 'cmp', min: 'min', max: 'max', n: 'n', hipo: 'hipo', hiper: 'hiper', var: 'var', dist: 'dist', hba: 'hba' };
  Object.keys(C).forEach(k => {
    if (!C[k]) return;
    const pm = k.startsWith('ind-') ? inIndicator(k.slice(4), M).pm : pmOf[k];
    let x = pm && inSzOf(k) === 'x' ? inXRows(pm, d, M) : [];
    if (k === 'evo' && inSzOf(k) === 'x') x = [['Menor · maior', sc.n ? `${f0(sc.min)} · ${f0(sc.max)} mg/dL` : '—']];
    if (k === 'trat' && inSzOf(k) === 'x') x = tr.lines.filter(l => l.indexOf(':') > 0).map(l => { const i = l.indexOf(':'); return [l.slice(0, i), l.slice(i + 1).trim()]; });
    C[k] = inSized(k, C[k], (k === 'evo' && inSzOf(k) === 'x' ? (rc.length > 1 ? `<span class="in-xch">${glucoseChart(rc, d.cur[0], d.cur[1], { h: 150 })}</span>` : '') : '') + inXr(x));
    C[k] = inCompact(k, C[k]);
  });
  const vis = inVisible(inPrefs()), cards = ed ? vis.map(k => inEditCard(k, C[k] || '')).join('') : vis.map(k => C[k] || '').join('');
  return h + (ed ? inFixRow('top') : '') + inHero() + inStale(M) + `<div class="pn-grid${ed ? ' editing' : ''}">${cards}</div>`;
}

/* ---------- Janela flutuante (detalhes) ---------- */
const PM_TITLES = { var: 'Variabilidade', hba: 'Hemoglobina glicada', evo: 'Evolução da glicemia', trat: 'Meu tratamento', med: 'Média no período', tend: 'Tendência recente', cmp: 'Comparativo glicêmico', min: 'Menor glicemia', max: 'Maior glicemia', n: 'Medições', hipo: 'Hipoglicemias', hiper: 'Hiperglicemias', dist: 'Distribuição por faixa' };
const pmBig = (v, u, sub) => `<div class="pm-big"><span class="num">${v}</span>${u ? `<small>${u}</small>` : ''}</div>${sub ? `<p class="pm-sub">${sub}</p>` : ''}`;
const pmRow = (a, b) => `<div class="row sp pm-r"><span class="dim">${a}</span><b class="num">${b}</b></div>`;
const pmRecLine = r => r ? `${fn(r.glucose, 0)} mg/dL em ${fmtDate(r.date).slice(0, 5)}${r.noTime ? '' : ' às ' + r.time}` : 'nenhuma registrada';
function pmRecList(arr) {
  if (!arr.length) return '<p class="pm-sub">Nenhuma medição neste período.</p>';
  const corte = arr.length > 10 ? `<p class="pm-sub">Mostrando as 10 mais recentes de ${arr.length}.</p>` : '';
  return corte + `<div style="margin-top:12px">` + arr.slice().reverse().slice(0, 10).map(r => `<button class="rec g-${bandOf(r.glucose, r.context).k}" data-act="open" data-id="${r.id}"><span class="tm num"><b>${r.noTime ? '—:—' : r.time}</b></span><span class="info">${badge(r.glucose, r.context)}<span class="chips"><span class="tag">${fmtDate(r.date).slice(0, 5)}</span>${recChips(r)}</span></span><span class="gl num">${fn(r.glucose, 1)}<small>mg/dL</small></span></button>`).join('') + (arr.length > 10 ? `<p class="hint">Mostrando as 10 mais recentes de ${arr.length}. O histórico completo está na aba Histórico.</p>` : '') + `</div>`;
}
function pmDetail(key) {
  iconCutSet();
  const d = pnData(), { all, last, cur, prev, rc, rp, sc, sp, cmp } = d, per = `${fmtDM(cur[0])} – ${fmtDM(cur[1])} · ${S.period} dias`;
  switch (key) {
    case 'hba': return hbaCard();
    case 'trat': return treatmentCard();
    case 'evo': {
      const selBar = `<div class="row sp" style="margin:0 0 12px;flex-wrap:wrap;gap:8px"><div class="seg" role="group" aria-label="Período">${[7, 30, 90].map(p => `<button data-act="period" data-p="${p}" aria-pressed="${S.period === p}">${p} dias</button>`).join('')}</div><span class="eyebrow">${fmtDM(cur[0])} – ${fmtDM(cur[1])}</span></div>`;
      const inside = sc.n - sc.hypo - sc.hyper;
      const resumo = sc.n ? `<div class="evo-res">${[['Média', inMean(sc.mean), 'mg/dL'], ['Na faixa', Math.round(inside / sc.n * 100) + '%', `${inside} de ${sc.n}`], ['Medições', sc.n, 'no período']].map(([a, b, c]) => `<span><small>${a}</small><b class="num">${b}</b><small class="num">${c}</small></span>`).join('')}</div>` : '';
      const avg = evoSeries(all, cur[0], S.period), mm = avg.length > 1;
      return `<div class="card">${selBar}${resumo}${rc.length ? glucoseChart(rc, cur[0], cur[1], { avg }) + `<div class="legend"><span><i class="lg-dot"></i>medição</span>${mm ? `<span><i class="lg-line"></i>média móvel de ${S.period} dias</span>` : ''}<span><i class="lg-line${mm ? ' fraca' : ''}"></i>média diária</span><span><i class="lg-dash"></i>70 e 180 mg/dL</span></div><p class="hint">Pontilhado: limite de 130 mg/dL em jejum. Cada ponto é uma medição real. Toque para ver o valor.</p>` : emptyBlock('Sem medições', 'Nenhuma medição nos últimos ' + S.period + ' dias.')}</div>${eventLegend(cur[0], cur[1])}`;
    }
    case 'med': return pmBig(fm(sc.mean), 'mg/dL', per) + pmRow('Média no período anterior', sp.n ? fm(sp.mean) + ' mg/dL' : '—') + pmRow('Diferença', inCmpOk(sc, sp) ? fsign(cmp.diff) + ' mg/dL' : '—') + pmRow('Medições no período', sc.n);
    case 'tend': {
      const t = inTrend(S.records, Date.now());
      if (!t) return '<p class="pm-sub">A tendência precisa de 5 medições nos últimos 7 dias e 5 nos 7 anteriores.</p>';
      return pmBig(t.dir === 'flat' ? 'Estável' : fsign(t.diff), t.dir === 'flat' ? '' : 'mg/dL', 'Últimos 7 dias comparados aos 7 anteriores') + pmRow('Média dos últimos 7 dias', fm(t.cur) + ' mg/dL') + pmRow('Média dos 7 dias anteriores', fm(t.prev) + ' mg/dL') + pmRow('Diferença', fsign(t.diff) + ' mg/dL') + pmRow('Medições (atual · anterior)', t.nCur + ' · ' + t.nPrev) + '<p class="hint">Diferença menor que 10 mg/dL conta como estável. Este indicador não muda com o seletor 7/30/90 dias.</p>';
    }
    case 'cmp': {
      const up = cmp.diff > 0 && sc.mean > LIM.high ? 'delta-up' : '', row = (lb, a, b, dd, cls = '') => `<tr><td>${lb}</td><td>${a}</td><td class="dim">${b}</td><td class="${cls}">${dd}</td></tr>`, few = (sc.n && sc.n < 5) || (sp.n && sp.n < 5);
      return pmBig(inCmpOk(sc, sp) ? fsign(cmp.pct, 0) : '—', '%', 'em relação ao período anterior') + `<div class="tbl-wrap"><table class="t"><thead><tr><th></th><th>Atual<small>${fmtDM(cur[0])}–${fmtDM(cur[1])}</small></th><th>Anterior<small>${fmtDM(prev[0])}–${fmtDM(prev[1])}</small></th><th>Diferença<small>&nbsp;</small></th></tr></thead><tbody>
        ${row('Média (mg/dL)', fm(sc.mean), fm(sp.mean), inCmpOk(sc, sp) ? fsign(cmp.diff) : '—', inCmpOk(sc, sp) ? up : '')}
        ${row('Variação %', '', '', inCmpOk(sc, sp) ? fsign(cmp.pct) + '%' : '—', inCmpOk(sc, sp) ? up : '')}
        ${row('Medições', sc.n, sp.n, fsign(sc.n - sp.n, 0))}
        ${row(`Hipoglicemia (&lt; ${LIM.low})`, sc.n ? `${sc.hypo}<small>${pnPct(sc.hypo, sc.n)}</small>` : '—', sp.n ? `${sp.hypo}<small>${pnPct(sp.hypo, sp.n)}</small>` : '—', sc.n && sp.n ? fsign(sc.hypo - sp.hypo, 0) : '—')}
        ${row('Hiperglicemia (acima da faixa)', sc.n ? `${sc.hyper}<small>${pnPct(sc.hyper, sc.n)}</small>` : '—', sp.n ? `${sp.hyper}<small>${pnPct(sp.hyper, sp.n)}</small>` : '—', sc.n && sp.n ? fsign(sc.hyper - sp.hyper, 0) : '—')}
        </tbody></table></div>${few ? '<p class="hint"><b>Poucas medições</b> em um dos períodos. Compare com cautela.</p>' : ''}<p class="hint">As contagens dependem de quantas medições há em cada período; compare pelos percentuais.</p>`;
    }
    case 'min': case 'max': {
      const r = rc.find(x => x.glucose === (key === 'min' ? sc.min : sc.max));
      return pmBig(f0(key === 'min' ? sc.min : sc.max), 'mg/dL', per) + (sc.n ? pmRow(key === 'min' ? 'Menor glicemia' : 'Maior glicemia', pmRecLine(r)) + pmRow('Média no período', fm(sc.mean) + ' mg/dL') + (r ? `<button class="btn full" style="margin-top:12px" data-act="open" data-id="${r.id}">Abrir esta medição</button>` : '') : '<p class="pm-sub">Sem medições neste período.</p>');
    }
    case 'n': {
      const days = new Set(rc.map(x => x.date)).size;
      return pmBig(sc.n, 'no período', per) + pmRow('Dias com medição', days) + pmRow('Período anterior', sp.n) + pmRow('Média por dia com medição', days ? fm(sc.n / days) : '—');
    }
    case 'hipo': case 'hiper': {
      const lo = key === 'hipo', arr = rc.filter(r => lo ? r.glucose < LIM.low : r.glucose > highOf(r)), v = lo ? sc.hypo : sc.hyper;
      return pmBig(sc.n ? v : '—', v === 1 ? 'medição' : 'medições', per) + pmRow('Critério', lo ? `abaixo de ${LIM.low} mg/dL` : `acima de ${LIM.high} mg/dL (jejum: ${FAST.high})`) + pmRow('Parte das medições', pnPct(v, sc.n)) + pmRow('Período anterior', pnQt(lo ? sp.hypo : sp.hyper, sp.n)) + pmRecList(arr);
    }
    case 'var': {
      const v = d.sc.n >= 5 ? inSituation(S.records, Date.now(), S.period, null).vari : null;
      if (!v) return `<p class="pm-sub">${per}</p><p class="pm-sub">Para calcular a variabilidade são necessárias pelo menos 5 medições no período. Há ${sc.n}.</p>`;
      const cvOk = typeof mtAllowed === 'function' && mtAllowed() && v.cv != null;
      return pmBig(f0(v.sd), 'mg/dL de desvio-padrão', per) + pmRow('Amplitude (maior − menor)', f0(v.amp) + ' mg/dL') + pmRow('Menor · maior', f0(sc.min) + ' · ' + f0(sc.max) + ' mg/dL') + pmRow('Média', fm(sc.mean) + ' mg/dL') + (cvOk ? pmRow('Coeficiente de variação', fn(v.cv, 0) + '%') : '') + pmRow('Desvio-padrão no período anterior', v.prevSd != null ? f0(v.prevSd) + ' mg/dL' : '—') + '<p class="hint">O desvio-padrão mostra o quanto as medições se afastam da média. Valores maiores indicam medições mais espalhadas. É uma descrição dos seus registros, não um diagnóstico.</p>';
    }
    case 'dist': return distBars(rc);
  }
  return '';
}
let pmFocus = '';
function pmOpenNow() { return !!(typeof S !== 'undefined' && S.pm); }
function pmDraw() {
  const key = S.pm; if (!key) return;
  if (S.route !== 'painel' || pnlMode === 'classic' || (!S.records.length && key !== 'trat')) { pmClose(true); return; }
  let bg = document.getElementById('pm-bg');
  if (!bg) {
    bg = document.createElement('div'); bg.className = 'sheet-bg pm-bg'; bg.id = 'pm-bg';
    bg.innerHTML = `<div class="sheet pm" role="dialog" aria-modal="true" aria-labelledby="pm-t"><div class="grab"></div><div class="pm-hd"><h2 id="pm-t"></h2><button type="button" class="btn sm" data-act="pm-close" aria-label="Fechar">✕</button></div><div class="pm-b"></div></div>`;
    outsideClose(bg, () => pmClose());
    document.body.appendChild(bg); document.body.style.overflow = 'hidden';
    setTimeout(() => { const c = bg.querySelector('[data-act="pm-close"]'); if (c) c.focus(); }, 60);
  }
  const sh = bg.querySelector('.sheet'), top = sh.scrollTop, pb = bg.querySelector('.pm-b');
  bg.querySelector('#pm-t').textContent = PM_TITLES[key] || '';
  pb.innerHTML = pmDetail(key); attachCharts(pb); sh.scrollTop = top;
}
function pmClose(quiet) {
  const key = S.pm; S.pm = null; const b = document.getElementById('pm-bg'); if (b) b.remove();
  if (!document.getElementById('sheet-bg')) document.body.style.overflow = '';
  if (!quiet && key) setTimeout(() => { const c = document.querySelector(`[data-pm="${key}"]`); if (c) c.focus({ preventScroll: true }); }, 30);
}
document.addEventListener('click', e => {
  const c = e.target.closest('[data-pm]'), own = e.target.closest('button,[data-act]');
  /* botão de ação dentro de um card (Aplicar, Pular) só executa a ação: não abre os detalhes */
  if (c && !(own && own !== c && c.contains(own))) { S.pm = c.dataset.pm; pmDraw(); return; }
  const a = e.target.closest('[data-act]'); if (!a) return;
  if (a.dataset.act === 'pm-close') pmClose();
  else if (a.dataset.act === 'pnl-mode') { pmClose(true); pnlSet(a.dataset.v); render(); if (S.route === 'painel') window.scrollTo(0, 0); }
  else if (a.dataset.act === 'go' && S.pm) pmClose(true);
});
let pmEscSheet = false; // Esc fecha só a folha por cima (se houver); o modal fecha no Esc seguinte
document.addEventListener('keydown', e => { pmEscSheet = !!document.getElementById('sheet-bg'); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.pm && !pmEscSheet) pmClose(); });
