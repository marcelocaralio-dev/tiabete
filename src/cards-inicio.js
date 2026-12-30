/* ================= Início: cards "Evolução da glicemia" e "Meu tratamento" =================
   Só apresentação. O registro, o pular e o desfazer são os MESMOS de Meu tratamento (tr-now, tr-skip, tr-time em tratamento.js). */
/* cor pela MÉDIA do período, com os limites já configurados (bandOf): dentro = verde, acima = vermelho, abaixo = convenção de "baixa" do app */
const evoTone = sc => { if (!sc.n) return ''; const k = bandOf(sc.mean).k; return k === 'ok' ? 'ok' : (k === 'low' || k === 'vlow') ? 'low' : 'high'; };
/* linha da MÉDIA: cada ponto é a média das medições dos 7, 30 ou 90 dias que terminam naquele dia; o último é a média do card */
function evoSeries(all, start, days) {
  /* all vem ordenado por horário: a janela só avança, sem refiltrar todo o histórico a cada dia */
  const out = []; let a = 0, b = 0, sum = 0;
  for (let i = 0; i < days; i++) {
    const day = addDays(start, i), from = startOfDay(addDays(day, 1 - days)), to = endOfDay(day);
    while (b < all.length && all[b].ts <= to) sum += all[b++].glucose;
    while (a < b && all[a].ts < from) sum -= all[a++].glucose;
    if (b > a) out.push({ i, ts: day, v: sum / (b - a) });
  }
  return out;
}
function evoChart(serie, days) {
  if (serie.length < 2) return '<span class="pn-sub">Ainda não há dias suficientes para traçar a linha da média</span>';
  const W = 320, H = 84, v = serie.map(q => q.v), lo = Math.min(...v), hi = Math.max(...v);
  /* escala mínima de 30 mg/dL: variação pequena da média não vira um sobe e desce exagerado */
  const gap = Math.max(5, (30 - (hi - lo)) / 2), mn = lo - gap, mx = hi + gap;
  const p = serie.map(q => [+(q.i / (days - 1) * (W - 12) + 6).toFixed(1), +(H - 6 - (q.v - mn) / (mx - mn) * (H - 12)).toFixed(1)]);
  const line = p.map(q => q.join(',')).join(' '), z = p[p.length - 1];
  return `<span class="evo-mm num">Curva: menor ${inMean(lo)} · maior ${inMean(hi)} mg/dL</span><svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><polygon class="a" points="${p[0][0]},${H} ${line} ${z[0]},${H}"/><polyline points="${line}"/>${days <= 7 ? p.slice(0, -1).map(q => `<circle cx="${q[0]}" cy="${q[1]}" r="2.4"/>`).join('') : ''}<circle class="z" cx="${z[0]}" cy="${z[1]}" r="4.5"/></svg>`;
}
function evoCard(d) {
  const { all, cur, rc, sc, sp, cmp } = d, tone = evoTone(sc), cmpOk = inCmpOk(sc, sp), diff = cmpOk ? cmp.diff : 0;
  const trend = !cmpOk ? ['', 'sem dados'] : Math.abs(diff) < 10 ? ['→', 'estável'] : diff > 0 ? ['↗', 'em alta'] : ['↘', 'em queda'];
  const delta = !cmpOk ? 'sem comparação' : Math.abs(diff) < 1 ? '● igual ao anterior' : `${diff > 0 ? '▲ +' : '▼ −'}${fn(Math.abs(diff), 1)} mg/dL`;
  const where = { ok: 'média dentro da faixa', high: 'média acima da faixa', low: 'média abaixo da faixa', '': 'sem medições' }[tone];
  const inside = sc.n - sc.hypo - sc.hyper, pct = sc.n ? Math.round(inside / sc.n * 100) : null;
  return `<button type="button" class="pn-c pn-evo wide evo ${tone}" data-pm="evo" aria-haspopup="dialog" aria-label="Evolução da glicemia, ${where}${pct == null ? '' : `, ${pct} por cento das medições na faixa`}. Toque para ver os detalhes.">${pnHead('trend', 'Evolução da glicemia')}
    <span class="evo-b"><span class="evo-m sp"><small>Média (${S.period} dias)</small><b class="num">${sc.n ? inMean(sc.mean) : '—'}<em> mg/dL</em></b><small class="evo-d num">${delta}</small></span><span class="evo-m evo-in sp"><small>Medições na faixa</small><b class="num">${pct == null ? '—' : pct + '<em>%</em>'}</b><small class="num">${sc.n ? `${inside} de ${sc.n}` : 'sem medições'}</small></span></span>
    <span class="evo-g">${sc.n ? evoChart(evoSeries(all, cur[0], S.period), S.period) : '<span class="pn-sub">Sem medições neste período</span>'}<span class="evo-x num"><span>${fmtDM(cur[0])}</span><span>média móvel de ${S.period} dias</span><span>${fmtDM(cur[1])}</span></span></span>
    <span class="evo-f"><span>${pnIc('bars')} ${rc.length} medi${rc.length === 1 ? 'ção' : 'ções'} · ${S.period} dias</span><span>${trend[0]} Comparado ao período anterior: ${trend[1]}</span></span></button>`;
}
/* ---------- Meu tratamento ---------- */
const tkSy = () => `<svg class="tk-ic" viewBox="0 0 24 24" aria-hidden="true">${MIC.seringa}</svg>`;
const tkDur = ms => { const m = Math.floor(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)}h${pad(m % 60)}` : `${m} min`; };
/* aplicações de hoje, lidas de Meu tratamento e do histórico */
function tkRows(now) {
  insRoll(); const { sl, as } = trToday(), day = isoDate(new Date(now));
  return sl.map(s => {
    const recs = as[s.key] || [], rec = recs[recs.length - 1] || null, single = sl.filter(x => x.kind === s.kind).every(x => x.it.id === s.it.id);
    let at = s.time ? mkTs(day, s.time) : 0;
    if (!at && s.kind === 'basal') { const l = trLastRec(s.it); if (l) at = l.ts + H24; } /* basal sem horário: a mesma contagem de 24 h */
    return { s, rec, at, skip: !rec && skipped(s.key), units: trLastUnits(s.it, S.inslog, single, s.kind, s.time) };
  });
}
function tkCard(tr) {
  /* rascunho de quantidade abandonado (folha fechada sem registrar) não fica guardado */
  if (S.tkDraft && !document.getElementById('tk-sheet')) { delete S.ud[S.tkDraft]; S.tkDraft = ''; }
  const now = Date.now(), rows = S.plan.types.includes('insulina') ? tkRows(now) : [], due = rows.filter(r => r.s.time);
  const done = due.filter(r => r.rec).length, state = !due.length ? '' : due.every(r => r.rec || r.skip) ? 'done' : 'open';
  const head = `<button type="button" class="tk-h" data-pm="trat" aria-haspopup="dialog" aria-label="Meu tratamento. Toque para ver os detalhes.">${tkSy()}<span class="pn-t">Meu tratamento</span>${due.length ? `<span class="tk-n num">${done} de ${due.length} hoje</span>` : ''}</button>`;
  if (!rows.length) return `<div class="pn-c pn-trat wide tk" data-pm="trat" tabindex="-1">${head}<span class="pn-big num">${tr.big}</span>${tr.unit ? `<span class="pn-unit">${tr.unit}</span>` : ''}<span class="pn-sub pn-trl">${tr.lines.length ? tr.lines.map(l => `<span class="sp">${esc(l)}</span>`).join('') : esc(tr.sub)}</span></div>`;
  const open = rows.filter(r => !r.rec && !r.skip && r.at).sort((a, b) => a.at - b.at), late = open.filter(r => r.at <= now && now - r.at <= PN_LATE_MS);
  const next = late[late.length - 1] || open.find(r => r.at > now) || open[open.length - 1];
  const order = (next ? [next] : []).concat(rows.filter(r => r !== next));
  const html = order.map(r => {
    const { s } = r, name = s.it.name || 'Insulina', per = s.kind === 'extra' ? '' : INS_KIND[s.kind], when = s.time || (s.pending ? 'horário a confirmar' : 'sem horário');
    let st, apply = `<button type="button" class="tk-b go" data-act="tk-apply" data-key="${s.key}">${tkSy()}Aplicar</button>`, skip = `<button type="button" class="tk-b" data-act="tr-skip" data-key="${s.key}">» Pular</button>`;
    if (r.rec) { st = `<small>Aplicada às ${HM(r.rec.ts)}${r.rec.units != null ? ' · ' + fU(r.rec.units) : ''}</small><span>Há <span data-tk-since="${r.rec.ts}">${tkDur(now - r.rec.ts)}</span> ✓</span>`; apply = `<button type="button" class="tk-b" disabled>${tkSy()}Aplicada</button>`; skip = ''; }
    else if (r.skip) { st = '<small>Pulada hoje</small><span>» não aplicada</span>'; apply = ''; skip = `<button type="button" class="tk-b" data-act="tr-skip" data-key="${s.key}">Desfazer pulo</button>`; }
    else if (r.at) { const rem = r.at - now; st = `<small>${rem > 0 ? (r === next ? 'Próxima aplicação em' : 'Faltam') : 'Atrasada há'}</small><b class="num" data-tk-at="${r.at}" data-over="${rem <= 0 ? 1 : 0}">${hms(Math.abs(rem))}</b>`; }
    else st = '<small>Sem contagem</small>';
    return `<div class="tk-r${r === next ? ' next' : ''}${r.rec ? ' ok' : ''}"><span class="tk-who sp">${tkSy()}<span><b>${esc(name)}</b><small>${per ? esc(per) + ' · ' : ''}${when}</small><small class="tk-last">${r.units != null ? 'Última: ' + fU(r.units) : 'Sem UI ainda'}</small></span></span><span class="tk-st sp">${st}</span><span class="tk-a">${apply}${skip}</span></div>`;
  }).join('');
  const f = !open.length && pnDoses(now), tail = f && f.focus.at > now ? `<span class="pn-sub">Próxima: ${esc(f.names)} · ${esc(f.when)}</span>` : '';
  const meds = S.plan.types.includes('remedios') ? S.plan.meds.filter(x => plActive(x) && (x.name || x.times.length)).length : 0;
  return `<div class="pn-c pn-trat wide tk ${state}" data-pm="trat" tabindex="-1">${head}${html}${tail}${meds ? `<span class="pn-sub">Medicamentos ativos: ${meds}</span>` : ''}</div>`;
}
/* Aplicar: folha com a quantidade em branco; o botão de confirmar é o mesmo da tela Meu tratamento */
document.addEventListener('click', e => {
  const el = e.target.closest && e.target.closest('[data-act="tk-apply"]'); if (!el) return;
  const s = trToday().sl.find(x => x.key === el.dataset.key); if (!s) return;
  const k = trItemKey(s.it), name = s.it.name || 'Insulina'; S.ud[k] = ''; S.tkDraft = k;
  openSheet(`<div id="tk-sheet"><h2>Aplicar ${esc(name)}</h2><p class="hint" style="margin:0 0 12px">${s.time ? 'Programada para ' + s.time + '. ' : ''}Informe a quantidade que você aplicou. O registro usa o horário atual.</p><div class="tc-ul">Quantidade em UI</div>${uipHTML({ id: 'tk-u', cls: 'un-in tr-draft', attrs: `data-it="${s.it.id}"`, value: '', rows: 3, label: 'Unidades de ' + name })}<div class="stack" style="margin-top:12px"><button type="button" class="btn pri full" data-act="tr-now" data-key="${s.key}" data-it="${s.it.id}" disabled aria-disabled="true">Confirmar dose aplicada</button><button type="button" class="btn full" data-act="tr-time" data-key="${s.key}" data-it="${s.it.id}" data-slot="${s.time}">Outro horário</button><button type="button" class="btn full" data-act="close">Cancelar</button></div></div>`);
});
setInterval(() => {
  if (typeof inDrag !== 'undefined' && inDrag.on) return;
  let redraw = false;
  document.querySelectorAll('[data-tk-at]').forEach(el => { const rem = +el.dataset.tkAt - Date.now(); if ((rem <= 0 ? '1' : '0') !== el.dataset.over) redraw = true; el.textContent = hms(Math.abs(rem)); });
  document.querySelectorAll('[data-tk-since]').forEach(el => { el.textContent = tkDur(Date.now() - +el.dataset.tkSince); });
  if (redraw && !document.getElementById('sheet-bg')) render();
}, 1000);
