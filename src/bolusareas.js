/* ================= GLUXO Bolus · Histórico e Análise (Etapa 5 · integração final) =================
   Só consulta. Nada aqui calcula dose, altera parâmetro ou cria registro sozinho.
   Histórico: registros reais, em ordem cronológica — cálculos salvos (S.bl.meals) e registros de dose (S.bl.rlog). As listas de alimentos
   montadas em cada dia (S.bl.days) não são registros e por isso não entram aqui.
   Cálculo × aplicação: o cálculo nunca é mostrado como aplicado; só há "Aplicado" quando a pessoa informou a quantidade.
   Análise: indicadores descritivos, fora da montagem. Reaproveita o que já existia (comparação, razão observada, resumo por dia). */

const BLH_PAGE = 30;
const blhU = v => fn(v, 4) + ' Ui';   /* quantidade informada e razão: sem arredondar o que a pessoa digitou */
const blhRatio = v => '1 Ui : ' + fn(v, 4) + ' g';
const blhMealName = id => (blMeal(id) || { name: 'Refeição' }).name;
const blhFoodName = i => (blFood(i.f) || {}).name || (i.n ? (typeof fnShow === 'function' ? fnShow(flLogName(i)) : flLogName(i)) : 'Alimento removido'); /* nome atual e padronizado; o registro histórico (i.n) não é alterado */
/* porção como foi registrada (unidade guardada no registro); registros antigos sem a unidade usam o cadastro atual */
const blhPortion = i => i.ul ? fn(i.q, 4) + ' ' + i.ul : mcPortion(i);

function blhEntries() {
  return blMeals().map(m => ({ k: 'm', id: m.id, ts: m.ts, date: m.date, time: m.time, x: m, ap: blAppU(m) != null }))
    .concat(blRlog().map(r => ({ k: 'r', id: r.id, ts: r.ts, date: r.date, time: r.mealTime, x: r, ap: r.applied === 'sim' && r.ui > 0 })))
    .sort((a, b) => b.ts - a.ts);
}
/* marcas: cálculo (contorno tracejado) × aplicação (preenchida) */
function blhCalcMark(m) { return blLogCalc(m) ? `<span class="blh-calc">Calculado <b class="num">${blLogShort(m)}</b></span>` : '<span class="blh-none">Sem cálculo de bolus</span>'; }
function blhApMark(st, u, none) {
  return st === 'sim' && u > 0 ? `<span class="blh-ap">Aplicado <b class="num">${blhU(u)}</b></span>` : `<span class="blh-none">${st === 'nao' ? 'Não aplicou (informado)' : none || 'Aplicação não registrada'}</span>`;
}
function blhRow(e) {
  let title, sub, marks;
  if (e.k === 'm') {
    const m = e.x, names = (m.its || []).map(blhFoodName);
    title = esc(blhMealName(m.meal)) + (m.mn ? ` <i>${esc(m.mn)}</i>` : '');
    sub = names.length ? esc(names.slice(0, 3).join(', ')) + (names.length > 3 ? ` +${names.length - 3}` : '') : 'Alimentos não guardados';
    marks = blhCalcMark(m) + blhApMark(m.app && m.app.st, blAppU(m));
  } else {
    const r = e.x;
    title = esc(blhMealName(r.period)) + ' <i>registro de dose</i>';
    sub = fn(r.carb, 4) + ' g de carboidratos líquidos informados';
    marks = (r.calc ? `<span class="blh-calc">Calculado <b class="num">${blXtxt(r.calc.ex)} Ui</b></span>` : '') + blhApMark(r.applied, r.ui);
  }
  return `<button type="button" class="blh-row${e.ap ? ' ap' : ''}" role="listitem" data-bh="open" data-k="${e.k}" data-id="${esc(e.id)}"><span class="blh-tm num">${esc(e.time || '--:--')}</span><span class="blh-bd"><b>${title}</b><small>${sub}</small><span class="blh-marks">${marks}</span></span>${BLF_I.chev}</button>`;
}
function blhView() {
  const U = S.blUi, all = blhEntries(), dose = '<div class="blh-foot"><button type="button" class="blf-lk" data-bh="dose">Registrar dose avulsa</button><p>Para anotar refeição e aplicação sem montar a refeição.</p></div>';
  if (!all.length) return `<div class="blf-empty"><b>Nenhum registro ainda</b><p>Os cálculos que você salvar e as doses que registrar aparecem aqui.</p><button type="button" class="btn pri" data-bf="new">Montar refeição</button></div>${dose}`;
  const fl = U.hf === 'ap' || U.hf === 'nap' ? U.hf : 'all', list = all.filter(e => fl === 'all' || (fl === 'ap') === e.ap), max = U.hn || BLH_PAGE;
  let day = '', h = '';
  list.slice(0, max).forEach(e => { if (e.date !== day) { h += `${day ? '</div>' : ''}<h3 class="blh-day">${blfDay(e.date)}</h3><div role="list">`; day = e.date; } h += blhRow(e); });
  if (day) h += '</div>';
  return `<div class="blh-flt" role="group" aria-label="Filtrar registros">${[['all', 'Todos'], ['ap', 'Com aplicação'], ['nap', 'Sem aplicação']].map(c => `<button type="button" class="blf-cat${c[0] === fl ? ' on' : ''}" data-bh="flt" data-v="${c[0]}" aria-pressed="${c[0] === fl}">${c[1]}</button>`).join('')}</div>
    <p class="blh-leg"><span class="blh-calc">Calculado</span> é a conta do app. <span class="blh-ap">Aplicado</span> é só o que você informou.</p>
    ${h || '<div class="blf-empty"><b>Nenhum registro neste filtro</b></div>'}${list.length > max ? `<button type="button" class="btn full blh-mais" data-bh="more">Mostrar mais (${list.length - max})</button>` : ''}${dose}`;
}
const blhKV = (k, v, s) => `<div class="blr-r"><dt>${k}</dt><dd><span class="num">${v}</span>${s ? `<small>${s}</small>` : ''}</dd></div>`;
const blhApBlock = (st, u, extra, action) => st === 'sim' && u > 0
  ? `<section class="blh-box ap" aria-label="Aplicação"><p>Aplicação registrada por você</p><b class="num">${blhU(u)}</b>${extra ? `<small>${extra}</small>` : ''}</section>`
  : `<section class="blh-box" aria-label="Aplicação"><p>${st === 'nao' ? 'Você informou que não aplicou' : 'Aplicação não registrada'}</p>${action || ''}</section>`;
function blhMealSheet(m) {
  const c = blLogCalc(m), a = m.app;
  const calc = !c ? '<section class="blh-box calc"><p>Sem cálculo de bolus neste registro</p></section>'
    : `<section class="blh-box calc" aria-label="Resultado matemático"><p>Resultado matemático · não é uma aplicação</p><b class="num">${blLogShort(m)}</b>${c.kind === 'legacy' ? '<small>Registro de versão anterior: só o valor arredondado foi guardado.</small>' : blApprox(c.v) ? `<small>Valor completo: ${blfRaw(c.v)} Ui</small>` : ''}${c.kind === 'exact' && c.adj != null ? `<small>Com a sua regra (${esc(blRuleTxt(c.rnd))}): ${fn(c.adj, 3)} Ui</small>` : ''}</section>`;
  const rows = (c ? blhKV('Razão utilizada', m.ratio ? blhRatio(m.ratio) : 'não guardada neste registro') : '')
    + blhKV(m.onet != null ? 'Carboidratos líquidos (composição atual)' : 'Carboidratos líquidos', fn(m.net, 4) + ' g', c && c.kind === 'exact' && m.ratio ? `${fn(m.onet != null ? m.onet : m.net, 4)} ÷ ${fn(m.ratio, 4)}` : '')
    + (m.onet != null ? blhKV('Carboidratos usados no cálculo original', fn(m.onet, 4) + ' g', 'o bolus calculado não foi alterado') : '')
    + (m.calcTs ? blhKV('Calculado em', `${fmtDate(isoDate(new Date(m.calcTs)))} às ${HM(m.calcTs)}`) : '');
  const ap = blhApBlock(a && a.st, blAppU(m), a && a.st === 'sim' ? [a.it ? esc(a.it) : '', a.tm ? 'às ' + esc(a.tm) : ''].filter(Boolean).join(' · ') : '', a ? '' : `<button type="button" class="btn full" data-bf="regrec" data-id="${esc(m.id)}">Registrar aplicação realizada</button>`);
  const foods = m.its && m.its.length ? `<ul class="mc-ul">${m.its.map(i => `<li><span>${esc(blhFoodName(i))}</span><b class="num">${esc(blhPortion(i))}</b></li>`).join('')}</ul>` : '<p class="hint" style="margin:0">Os alimentos não foram guardados neste registro, só os totais.</p>';
  const nut = [['Carboidratos totais', m.carb, 'g'], ['Fibras', m.fiber, 'g'], ['Proteínas', m.prot, 'g'], ['Gorduras', m.fat, 'g'], ['Calorias', m.kcal, 'kcal']];
  return `<div class="blh-sh"><h2>${esc(blhMealName(m.meal))}</h2><p class="blh-when">${fmtDate(m.date)} às ${esc(m.time)}${m.mn ? ' · ' + esc(m.mn) : ''}</p>
    ${calc}${ap}<dl class="blr-dl">${rows}</dl><h3 class="blf-h3">Alimentos registrados</h3>${m.fed ? `<p class="hint" style="margin:0 0 6px">Composição corrigida em ${fmtDate(isoDate(new Date(m.fed)))} às ${HM(m.fed)}. Insulina e bolus calculado seguem como foram registrados.</p>` : ''}${foods}
    <details class="blf-det"><summary><span>Dados nutricionais</span></summary><ul class="mc-ul">${nut.map(n => `<li><span>${n[0]}</span><b class="num">${fn(n[1], 1)} ${n[2]}</b></li>`).join('')}</ul><p class="hint">Soma dos dados cadastrados no momento do registro.</p></details>
    <div class="stack" style="margin-top:14px"><button type="button" class="btn pri full" data-mc="mfedit" data-id="${esc(m.id)}">Editar alimentos</button><button type="button" class="btn full" data-act="mlog-edit" data-id="${esc(m.id)}">Editar data, horário ou aplicação</button><button type="button" class="btn full" data-act="close">Fechar</button></div></div>`;
}
function blhDoseSheet(r) {
  const c = r.calc, gl = [r.gb != null ? 'antes ' + r.gb : '', r.ga != null ? 'depois ' + r.ga : ''].filter(Boolean).join(' · ');
  const rows = blhKV('Carboidratos líquidos informados', fn(r.carb, 4) + ' g') + (c && c.ratio ? blhKV('Razão utilizada no cálculo', blhRatio(c.ratio)) : '') + (gl ? blhKV('Glicemia (mg/dL)', gl) : '') + (r.notes ? blhKV('Observações', esc(r.notes)) : '');
  return `<div class="blh-sh"><h2>${esc(blhMealName(r.period))}</h2><p class="blh-when">Registro de dose · ${fmtDate(r.date)}${r.mealTime ? ' às ' + esc(r.mealTime) : ''}</p>
    ${c ? `<section class="blh-box calc"><p>Resultado calculado guardado como referência</p><b class="num">${blXtxt(c.ex)} Ui</b></section>` : ''}${blhApBlock(r.applied, r.ui, [r.itype ? esc(r.itype) : '', r.appTime ? 'às ' + esc(r.appTime) : ''].filter(Boolean).join(' · '))}
    <dl class="blr-dl">${rows}</dl><div class="stack" style="margin-top:14px"><button type="button" class="btn full" data-bh="redit" data-id="${esc(r.id)}">Editar registro</button><button type="button" class="btn full" data-act="close">Fechar</button></div></div>`;
}
/* abre um registro salvo no Histórico (usado também pela Análise geral) */
function blhOpenRecord(id) {
  const m = blMeals().find(x => x.id === id), U = S.blUi; if (!m) { toast('Registro não encontrado.'); return; }
  closeSheet(); U.area = 'dia'; U.hf = 'all'; if (S.route !== 'bolus') go('bolus'); else render();
  if (typeof licAllowed !== 'function' || licAllowed('bolus')) openSheet(blhMealSheet(m));
}

/* ================= Análise ================= */
const BLA_PAGES = { nutri: 'Distribuição nutricional', cmp: 'Comparação entre refeições', evo: 'Evolução dos registros', freq: 'Frequência de uso', ratio: 'Razões utilizadas', dia: 'Resumo por dia', form: 'Fórmulas e critérios' };
const BLA_SUB = { nutri: 'Médias por registro e divisão por refeição', cmp: 'Refeições do dia e refeições salvas', evo: 'Registros ao longo do tempo', freq: 'Refeições, alimentos e refeições salvas', ratio: 'Razão dos cálculos e razão observada', dia: 'Totais das listas montadas em cada dia', form: 'Como cada número é obtido' };
const BLA_PER = [['7', '7 dias'], ['30', '30 dias'], ['90', '90 dias'], ['all', 'Tudo']];
const blaPer = () => BLA_PER.some(p => p[0] === S.blUi.anP) ? S.blUi.anP : '30';
function blaRecs() { const p = blaPer(), l = blMeals(); if (p === 'all') return l.slice(); const from = blAdd(blToday(), 1 - Number(p)); return l.filter(m => m.date >= from && m.date <= blToday()); }
const blaMean = (l, k) => { const v = l.filter(m => m[k] !== null); /* dado não informado fica fora da média */ return v.length ? v.reduce((s, m) => s + (+m[k] || 0), 0) / v.length : null; };
const blaByMeal = l => BL_MEALS.map(m => ({ m, l: l.filter(x => x.meal === m.id) })).filter(g => g.l.length);
const blaCount = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const blaRow = (title, right, text, pct) => `<div class="bla-r"><div class="bla-rh"><b>${title}</b><span class="num">${right}</span></div>${pct != null ? `<div class="bla-bar" aria-hidden="true"><i style="width:${Math.max(2, Math.min(100, pct))}%"></i></div>` : ''}${text ? `<p>${text}</p>` : ''}</div>`;
const blaPerBar = () => `<div class="blh-flt" role="group" aria-label="Período">${BLA_PER.map(c => `<button type="button" class="blf-cat${c[0] === blaPer() ? ' on' : ''}" data-bh="per" data-v="${c[0]}" aria-pressed="${c[0] === blaPer()}">${c[1]}</button>`).join('')}</div>`;
const blaEmpty = '<div class="blf-empty"><b>Sem registros neste período</b><p>Salve cálculos no histórico ou escolha um período maior.</p></div>';
const blaH = t => `<h3 class="blh-day">${t}</h3>`;
function blaNutri() {
  const l = blaRecs(); if (!l.length) return blaPerBar() + blaEmpty;
  const total = l.reduce((s, m) => s + m.net, 0), line = g => `Totais ${blN(blaMean(g, 'carb'))} g · fibras ${blN(blaMean(g, 'fiber'))} g · proteínas ${blN(blaMean(g, 'prot'))} g · gorduras ${blN(blaMean(g, 'fat'))} g · ${blN(blaMean(g, 'kcal'), 0)} kcal`;
  return blaPerBar() + blaH('Média por registro') + blaRow('Todas as refeições', blN(blaMean(l, 'net')) + ' g líq.', line(l))
    + blaH('Por refeição · parte dos carboidratos líquidos') + blaByMeal(l).map(g => { const p = total ? g.l.reduce((s, m) => s + m.net, 0) / total * 100 : 0; return blaRow(esc(g.m.name), blN(p, 0) + '%', `${blaCount(g.l.length, 'registro', 'registros')} · média ${blN(blaMean(g.l, 'net'))} g líq. · ${line(g.l)}`, p); }).join('')
    + '<p class="bla-nt">Um dado não cadastrado no alimento não entra na soma desse dado.</p>';
}
function blaCmp() {
  const l = blaRecs(), saved = mcSaved().filter(x => mcUses(x.id).length);
  return blaPerBar() + (l.length ? blaByMeal(l).map(g => { const n = g.l.length, nets = g.l.map(m => m.net); return blaRow(esc(g.m.name), blN(blaMean(g.l, 'net')) + ' g líq.', `${blaCount(n, 'registro', 'registros')} · de ${blN(Math.min(...nets))} a ${blN(Math.max(...nets))} g · ${g.l.filter(m => blLogCalc(m)).length} com cálculo · ${g.l.filter(m => blAppU(m) != null).length} com aplicação`); }).join('') : blaEmpty)
    + (blMeals().length ? '<button type="button" class="btn full blh-mais" data-bh="detail">Comparar registro a registro, com glicemias</button>' : '')
    + (saved.length ? blaH('Refeições salvas') + saved.map(x => `<button type="button" class="bla-nav" data-mc="hist" data-id="${esc(x.id)}"><span><b>${esc(x.name)}</b><small>Comparar ${blaCount(mcUses(x.id).length, 'utilização', 'utilizações')}</small></span>${BLF_I.chev}</button>`).join('') : '');
}
function blaEvo() {
  const l = blaRecs(); if (!l.length) return blaPerBar() + blaEmpty;
  const p = blaPer(), key = d => p === '7' ? d : p === 'all' ? d.slice(0, 7) : (() => { const [y, m, dd] = d.split('-').map(Number), w = new Date(y, m - 1, dd).getDay(); return blAdd(d, -((w + 6) % 7)); })();
  const g = new Map(); l.forEach(m => { const k = key(m.date); (g.get(k) || g.set(k, []).get(k)).push(m); });
  const max = Math.max(...[...g.values()].map(x => x.length)), label = k => p === '7' ? blfDay(k) : p === 'all' ? k.slice(5) + '/' + k.slice(0, 4) : 'Semana de ' + fmtDate(k).slice(0, 5);
  return blaPerBar() + [...g.keys()].sort().reverse().map(k => { const x = g.get(k); return blaRow(label(k), blaCount(x.length, 'registro', 'registros'), `Média ${blN(blaMean(x, 'net'))} g líq. · ${x.filter(m => blAppU(m) != null).length} com aplicação`, x.length / max * 100); }).join('');
}
function blaFreq() {
  const l = blaRecs(), st = blFoodStats(), foods = new Map();
  l.forEach(m => { const seen = new Set(); (m.its || []).forEach(i => { if (seen.has(i.f)) return; seen.add(i.f); const o = foods.get(i.f) || { name: blhFoodName(i), n: 0 }; o.n++; foods.set(i.f, o); }); });
  const top = [...foods.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'pt-BR')).slice(0, 12);
  const days = S.bl.foods.filter(f => st.cnt[f.id] > 0).sort((a, b) => st.cnt[b.id] - st.cnt[a.id]).slice(0, 12);
  const saved = mcSortList(mcSaved().filter(mcIsComp));
  return blaPerBar() + blaH('Registros por refeição') + (l.length ? blaByMeal(l).map(g => blaRow(esc(g.m.name), String(g.l.length), '', g.l.length / l.length * 100)).join('') : blaEmpty)
    + (top.length ? blaH('Alimentos nos registros do período') + top.map(f => blaRow(esc(f.name), blaCount(f.n, 'registro', 'registros'))).join('') : '')
    + (days.length ? `<details class="blf-det"><summary><span>Alimentos nas listas do dia (todo o período)</span></summary>${days.map(f => blaRow(esc(f.name), blaCount(st.cnt[f.id], 'dia', 'dias'), st.last[f.id] ? 'Último uso em ' + fmtDate(isoDate(new Date(st.last[f.id]))) : '')).join('')}</details>` : '')
    + (saved.length ? blaH('Refeições salvas') + saved.map(m => { const n = mcUses(m.id).length; return blaRow((m.fav ? '★ ' : '') + esc(m.name), n ? `usada ${n}×` : 'sem registros', n >= 3 ? 'Frequente' : ''); }).join('') + '<button type="button" class="btn full blh-mais" data-mc="hist" data-id="">Utilizações das refeições salvas</button>' : '');
}
function blaRatio() {
  const l = blaRecs().filter(m => blLogCalc(m)), g = new Map(); let none = 0;
  l.sort((a, b) => b.ts - a.ts).forEach(m => { if (!m.ratio) { none++; return; } const k = m.meal + '|' + m.ratio, o = g.get(k) || { m, n: 0 }; o.n++; g.set(k, o); });
  const log = blRlog().slice().sort((a, b) => b.ts - a.ts);
  return blaPerBar() + blaH('Nos cálculos salvos')
    + (g.size ? BL_MEALS.map(x => [...g.values()].filter(o => o.m.meal === x.id).map(o => blaRow(esc(x.name), blhRatio(o.m.ratio), `${blaCount(o.n, 'cálculo', 'cálculos')} · último em ${fmtDate(o.m.date)}`)).join('')).join('') : '<p class="bla-nt">Nenhum cálculo com razão guardada neste período.</p>')
    + (none ? `<p class="bla-nt">${blaCount(none, 'cálculo antigo não guardou', 'cálculos antigos não guardaram')} a razão.</p>` : '')
    + blaH('Razão observada nos registros de dose') + blTrackHTML()
    + (log.length ? `<details class="blf-det"><summary><span>Razão observada por registro (${log.length})</span></summary><div class="stack" style="gap:8px">${log.slice(0, 20).map(rlogHTML).join('')}</div></details>` : '');
}
function blaForm() {
  const rr = blRoundRule(), items = [
    ['Quantidade', 'Alimento por peso: valor de 100 g × gramas ÷ 100. Alimento por unidade: valor da unidade × quantidade. Em gramas, a quantidade é dividida pelo peso cadastrado da unidade.'],
    ['Carboidrato líquido', 'Carboidratos totais − fibras, calculado em cada alimento (nunca abaixo de zero) e depois somado.'],
    ['Resultado matemático', 'Carboidratos líquidos ÷ razão (gramas que 1 Ui cobre). Vale a razão da refeição; sem ela, a razão geral.'],
    ['Apresentação', `A tela mostra ${BL_PREC} casas decimais; o valor completo é guardado. ${rr ? 'Regra configurada por você: ' + esc(blRuleTxt(rr)) + '.' : 'Nenhuma regra de arredondamento está configurada.'}`],
    ['Razão observada', 'Soma dos carboidratos ÷ soma da insulina aplicada que você informou nos registros de dose. Não altera a razão configurada.'],
    ['Médias da Análise', 'Média simples dos registros salvos no período. As listas montadas e não salvas ficam de fora, exceto no Resumo por dia.']
  ];
  return `<dl class="blr-dl">${items.map(i => `<div class="blr-r"><dt>${i[0]}</dt><dd><small>${i[1]}</small></dd></div>`).join('')}</dl><p class="bla-nt">${BLF_SAFE}</p>`;
}
function blaView() {
  const pg = BLA_PAGES[S.blUi.an] ? S.blUi.an : null;
  if (pg === 'dia') return blfDayBar() + blDayView();
  if (pg) return { nutri: blaNutri, cmp: blaCmp, evo: blaEvo, freq: blaFreq, ratio: blaRatio, form: blaForm }[pg]();
  const n = blMeals().length;
  return `<p class="bla-lead">${n ? blaCount(n, 'cálculo ou refeição salva', 'cálculos e refeições salvas') + ' no histórico.' : 'Os indicadores aparecem conforme você salva registros.'}</p>
    <div>${Object.keys(BLA_PAGES).map(k => `<button type="button" class="bla-nav" data-bh="an" data-v="${k}"><span><b>${BLA_PAGES[k]}</b><small>${BLA_SUB[k]}</small></span>${BLF_I.chev}</button>`).join('')}
    ${VIEWS.analise && typeof anSet === 'function' ? `<button type="button" class="bla-nav" data-bh="global"><span><b>Refeições e glicemia</b><small>Abre a Análise geral do GLUXO</small></span>${BLF_I.chev}</button>` : ''}</div>
    <div id="bla-cx"></div><p class="bla-nt">Indicadores descritivos. Não use para mudar doses; leve à sua equipe de saúde.</p>`;
}

document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-bh]'); if (!b) return; const a = b.dataset.bh, v = b.dataset.v, U = S.blUi;
  if (a === 'flt') { U.hf = v; U.hn = BLH_PAGE; render(); return; }
  if (a === 'more') { U.hn = (U.hn || BLH_PAGE) + BLH_PAGE; render(); return; }
  if (a === 'open') { if (b.dataset.k === 'm') { const m = blMeals().find(x => x.id === b.dataset.id); if (m) openSheet(blhMealSheet(m)); } else { const r = blRlog().find(x => x.id === b.dataset.id); if (r) openSheet(blhDoseSheet(r)); } return; }
  if (a === 'dose') { openSheet(rlogForm()); return; }
  if (a === 'redit') { const r = blRlog().find(x => x.id === b.dataset.id); if (r) openSheet(rlogForm(r)); return; }
  if (a === 'an') { U.an = v; render(); window.scrollTo(0, 0); return; }
  if (a === 'per') { U.anP = v; render(); return; }
  if (a === 'detail') { openSheet(blCalcHistSheet('')); return; }
  if (a === 'global') { anSet('rfe', true); go('analise'); setTimeout(() => { const s = document.getElementById('an-rfe'); if (s) s.scrollIntoView({ block: 'start' }); }, 60); }
});
