/* ================= GLUXO Bolus · Minha configuração (Etapa 5) =================
   Área própria para consultar e administrar os parâmetros individuais do cálculo, separada da montagem da refeição.
   Regras desta área:
   - Nenhum valor terapêutico padrão e nenhuma sugestão de razão: todo número é digitado pela pessoa (definido com a sua equipe de saúde).
   - Valor já configurado só muda (ou é removido) depois de uma confirmação explícita, mostrando "de → para".
   - Aqui nada é calculado: o estado só descreve o que está configurado e o que falta. O cálculo continua em src/bolus.js (Etapa 1)
     e a montagem (src/bolusflow.js) apenas consulta os parâmetros válidos e manda para cá quando falta algo.
   - Explicações longas ficam em páginas secundárias ("Entender os parâmetros", "Registros de dose e acompanhamento"),
     abertas só quando a pessoa pede; a página principal mostra apenas nome, para que serve, valor atual e estado.
   Reaproveita as regras e os dados da Etapa 1 sem mudá-los: S.bl.ratio / ratioSrc ('user' | 'legacy'), S.bl.ratios[período], S.bl.bolusOn, S.bl.rnd, S.bl.rhist. */

const blcHas = v => v != null && v !== '';
const blcTxt = v => '1 Ui : ' + fn(v, 1) + ' g';
const blcInp = v => String(v).replace('.', ',');

/* Estado da configuração: só descreve. Nunca altera nem propõe valor. */
function blcState() {
  const rg = S.bl.ratio, gOk = blGen() != null, gLeg = blLegacy(), gBad = blcHas(rg) && !blValid(rg);
  const general = { st: gOk ? 'ok' : gLeg ? 'legacy' : gBad ? 'invalid' : 'missing', v: gOk ? rg : null, raw: rg };
  const per = BL_MEALS.map(m => {
    const own = S.bl.ratios && S.bl.ratios[m.id], ownOk = blValid(own), ownBad = blcHas(own) && !blValid(own), eff = blRatioOf(m.id), on = blOn(m.id);
    return { m, on, own: ownOk ? own : null, ownBad, eff, src: ownOk ? 'periodo' : gOk ? 'geral' : null, st: !on ? 'off' : eff != null ? 'ok' : 'missing' };
  });
  const act = per.filter(p => p.on), okN = act.filter(p => p.st === 'ok').length, lack = act.filter(p => p.st === 'missing'), bad = general.st === 'invalid' || per.some(p => p.ownBad);
  const overall = bad ? 'invalid' : !act.length ? 'idle' : okN === act.length ? (gLeg ? 'legacy' : 'ok') : okN ? 'partial' : gLeg ? 'legacy' : 'missing';
  const issues = [];
  if (general.st === 'invalid') issues.push({ k: 'geral', msg: 'A razão geral guardada não é válida (o aceito vai de 1 a 200 g por Ui). Ela não está sendo usada.' });
  per.filter(p => p.ownBad).forEach(p => issues.push({ k: p.m.id, msg: 'A razão guardada para ' + p.m.name.toLowerCase() + ' não é válida e não está sendo usada.' }));
  if (general.st === 'legacy') issues.push({ k: 'legacy', msg: 'Há uma razão de versão anterior aguardando a sua confirmação. Enquanto não for confirmada, ela não é usada.' });
  if (lack.length) issues.push({ k: 'geral', msg: 'Sem razão para calcular: ' + lack.map(p => p.m.name).join(', ') + '.' });
  return { general, per, rnd: blRoundRule(), overall, issues, active: act.length, okN };
}
const BLC_OVR = {
  ok: ['Configuração completa', 'ok', 'Todas as refeições com cálculo ativo têm uma razão válida.'],
  partial: ['Configuração parcial', 'warn', 'Algumas refeições com cálculo ativo ainda estão sem razão.'],
  missing: ['Configuração pendente', 'warn', 'Nenhuma razão configurada. Sem ela o app não calcula o bolus.'],
  legacy: ['Confirmação pendente', 'warn', 'Há uma razão de versão anterior que precisa da sua confirmação.'],
  invalid: ['Valor inválido guardado', 'warn', 'Há um valor fora do intervalo aceito. Ele não é usado em nenhum cálculo.'],
  idle: ['Cálculo desligado', '', 'Nenhuma refeição está com o cálculo de bolus ativo.']
};
const blcTag = (t, tone) => `<span class="tag blc-tag${tone ? ' ' + tone : ''}">${t}</span>`;

/* ---- bloco de um parâmetro: nome · para que serve · valor atual · estado · ação ---- */
function blcParam(o) {
  return `<div class="blc-p"><div class="blc-ph"><b>${o.name}</b>${o.tag || ''}</div><p class="blc-pd">${o.use}</p>
    <div class="blc-pb"><div class="blc-pv">${o.val}</div>${o.btn || ''}</div></div>`;
}
const blcBtn = (k, has) => `<button type="button" class="btn sm" data-bc="edit" data-k="${k}">${has ? 'Alterar' : 'Configurar'}</button>`;

function blcMain() {
  const st = blcState(), g = st.general, U = S.blUi, o = BLC_OVR[st.overall];
  const fl = U.flow && U.flow.meal && U.flow.step !== 'meal' ? U.flow : null;
  const status = `<section class="blc-st ${o[1]}" aria-label="Estado da configuração"><div class="blc-sth"><span class="blc-eb">Estado da configuração</span>${blcTag(o[0], o[1])}</div>
    <p class="blc-stp">${o[2]}</p>
    ${st.issues.length ? `<ul class="blc-is">${st.issues.map(i => `<li><span>${esc(i.msg)}</span>${i.k === 'legacy' ? '' : `<button type="button" class="blf-lk" data-bc="edit" data-k="${i.k}">Configurar</button>`}</li>`).join('')}</ul>` : ''}
    ${fl ? `<button type="button" class="blf-lk blc-back" data-bf="area" data-area="">Voltar à refeição em andamento</button>` : ''}</section>`;
  const legacy = g.st === 'legacy' ? `<div class="card blc-lg" role="alert"><b>Razão de uma versão anterior, não confirmada</b><p class="hint" style="margin:6px 0 10px">Foi encontrada a razão geral ${blcTxt(g.raw)}, que versões antigas do app preenchiam sozinhas. Ela está guardada, mas <b>não está sendo usada</b>. Se esse é o valor definido pela sua equipe de saúde, confirme. Senão, informe a sua razão ou descarte este valor.</p><div class="stack" style="gap:8px"><button class="btn pri full" data-bl="ratio-ok">Confirmar ${blcTxt(g.raw)} como minha razão</button><button class="btn full" data-bl="ratio-drop">Descartar este valor</button></div></div>` : '';
  const gTag = { ok: blcTag('Configurada', 'ok'), legacy: blcTag('A confirmar', 'warn'), invalid: blcTag('Inválida', 'warn'), missing: blcTag('Ausente', 'warn') }[g.st];
  const gVal = g.st === 'ok' ? `<span class="num">${blcTxt(g.v)}</span>` : g.st === 'legacy' ? '<em>Não confirmada · não usada</em>' : g.st === 'invalid' ? '<em>Valor guardado inválido</em>' : '<em>Não configurada</em>';
  const general = blcParam({ name: 'Razão geral', tag: gTag, use: 'Quantos gramas de carboidrato líquido 1 Ui cobre. Vale para todas as refeições que não têm razão própria.', val: gVal, btn: blcBtn('geral', g.raw != null) });
  const rows = st.per.map(p => {
    const v = p.own != null ? `<span class="num">${blcTxt(p.own)}</span>` : p.ownBad ? '<em>Valor guardado inválido</em>' : p.src === 'geral' ? `<span class="dim">Usa a razão geral · ${blcTxt(g.v)}</span>` : p.on ? '<em>Sem razão</em>' : '<span class="dim">Sem cálculo de bolus</span>';
    const t = p.on ? (p.st === 'ok' ? '' : blcTag('Falta razão', 'warn')) : blcTag('Desligado');
    return `<div class="blc-r"><div class="blc-rn"><b>${esc(p.m.name)}</b>${t}</div><div class="blc-pv">${v}</div>${blcBtn(p.m.id, p.own != null || p.ownBad)}</div>`;
  }).join('');
  const per = `<div class="card blc-card"><p class="blc-pd" style="margin:0 0 4px">Opcional. Use só se a sua equipe indicou razões diferentes por refeição. Sem razão própria, vale a razão geral.</p>${rows}</div>`;
  const on = `<div class="card blc-card"><p class="blc-pd" style="margin:0 0 10px">Refeições desmarcadas não mostram resultado de bolus na montagem.</p><div class="row">${BL_MEALS.map(m => `<label class="bl-chk"><input type="checkbox" data-blon="${m.id}" ${blOn(m.id) ? 'checked' : ''}><span>${esc(m.short)}</span></label>`).join('')}</div></div>`;
  const rr = st.rnd;
  const prec = `<div class="card blc-card"><div class="blc-r"><div class="blc-rn"><b>Casas decimais na tela</b></div><div class="blc-pv"><span class="num">${BL_PREC}</span></div></div>
    <p class="blc-pd" style="margin:0 0 10px">Só formata a exibição. O valor completo do cálculo é mantido.</p>
    <div class="blc-r"><div class="blc-rn"><b>Regra de arredondamento</b>${rr ? blcTag('Configurada', 'ok') : blcTag('Não configurada')}</div><div class="blc-pv">${rr ? esc(blRuleTxt(rr)) : '<span class="dim">O app não arredonda</span>'}</div></div>
    <p class="blc-pd" style="margin:0">Somente consulta. O app não propõe regra de arredondamento: se existir uma, ela foi definida por você e aparece junto do resultado.</p></div>`;
  const nav = `<div class="blc-nav"><button type="button" data-bc="page" data-p="learn"><span><b>Entender os parâmetros</b><small>O que cada item significa e como conversar com a sua equipe</small></span>${BLF_I.chev}</button>
    <button type="button" data-bc="page" data-p="track"><span><b>Registros de dose e acompanhamento</b><small>Doses que você anotou e razão observada</small></span>${BLF_I.chev}</button></div>`;
  return `${status}${legacy}<h2 class="sec">Razão insulina/carboidrato</h2>${general}
    <h2 class="sec">Razão por refeição</h2>${per}
    <h2 class="sec">Refeições com cálculo</h2>${on}
    <h2 class="sec">Precisão e apresentação</h2>${prec}
    <h2 class="sec">Mais</h2>${nav}
    <details class="blc-det"><summary>Alterações anteriores da razão</summary>${blHistHTML()}</details>`;
}

/* ---- páginas secundárias (só abrem quando a pessoa pede) ---- */
const BLC_GLOS = [
  ['Razão geral', '<p>Gramas de carboidrato líquido que 1 Ui de insulina rápida cobre, segundo o seu plano. É usada nas refeições que não têm razão própria.</p>'],
  ['Razão por refeição', '<p>Se a sua equipe indicou valores diferentes no café, almoço, lanche, jantar ou ceia, cada um pode ter a sua razão. Em branco, vale a razão geral.</p>'],
  ['Refeições com cálculo', '<p>Define em quais refeições o app mostra o resultado calculado. Uma refeição desmarcada continua podendo ser montada e registrada, mas sem resultado de bolus.</p>'],
  ['Casas decimais e arredondamento', '<p>As casas decimais só controlam como o número aparece na tela. O app guarda o resultado matemático completo e só arredonda se existir uma regra definida por você.</p>'],
  ['Estado da configuração', '<p>Resume se as refeições com cálculo ativo têm uma razão válida. Valores ausentes, inválidos ou ainda não confirmados aparecem como pendências, sem mudar nenhum dado.</p>']
];
function blcLearn() {
  return `<div class="card soft" style="margin-bottom:10px"><p class="hint" style="margin:0"><b>Segurança.</b> Este conteúdo é educativo. A definição e os ajustes dos parâmetros são feitos com o profissional que cuida do seu tratamento. O app nunca calcula, sugere ou altera uma razão sozinho.</p></div>
    <h3 class="blf-h3">Significado dos parâmetros</h3>${BLC_GLOS.map(([t, b]) => `<details class="ic-tut"><summary>${t}</summary><div class="ic-tb">${b}</div></details>`).join('')}
    <h3 class="blf-h3">Tutorial: entenda a sua razão</h3>${BL_TUT.map(([t, b], i) => `<details class="ic-tut"><summary>${i + 1}. ${t}</summary><div class="ic-tb">${b}</div></details>`).join('')}`;
}
function blcTrack() {
  const log = blRlog().slice().sort((a, b) => b.ts - a.ts);
  return `<div class="card"><p class="hint" style="margin:0 0 12px">Anote cada refeição e a insulina que você de fato aplicou (ou que não aplicou): quantidade, carboidratos, horários e glicemias de antes e depois. Esses dados ajudam você e a sua equipe a acompanhar a razão. Eles não alteram a sua configuração.</p><button class="btn pri full" data-bl="rlogadd">+ Registrar dose e refeição</button></div>
    ${log.length ? `<div class="stack" style="gap:8px;margin-top:12px">${log.slice(0, 20).map(rlogHTML).join('')}</div>${log.length > 20 ? `<p class="hint" style="margin:8px 2px 0">Mostrando os 20 mais recentes de ${log.length}.</p>` : ''}` : ''}
    <h2 class="sec">Acompanhamento</h2>${blTrackHTML()}`;
}
function blCfgView() { return blcView(); }
function blcView() {
  const pg = S.blUi.cfgPage;
  if (pg === 'learn' || pg === 'track') return `<button type="button" class="blf-lk blc-back" data-bc="page" data-p="">${BLF_I.back}<span>Minha configuração</span></button>
    <h2 class="sec" style="margin-top:6px">${pg === 'learn' ? 'Entender os parâmetros' : 'Registros de dose e acompanhamento'}</h2>${pg === 'learn' ? blcLearn() : blcTrack()}`;
  return blcMain();
}

/* ---- edição com confirmação ---- */
let blcEd = null; /* { k, n } alteração aguardando confirmação: n = novo valor, ou null = remover */
function blcMeta(k) {
  if (k === 'geral') return { k, title: 'Razão geral', use: 'Vale para todas as refeições que não têm razão própria.', cur: S.bl.ratio, curOk: blGen() != null, leg: blLegacy(), p: 'geral' };
  const m = blMeal(k); if (!m) return null;
  const c = S.bl.ratios && S.bl.ratios[k];
  return { k, title: 'Razão · ' + m.name, use: 'Vale só para esta refeição. Em branco, vale a razão geral.', cur: blcHas(c) ? c : null, curOk: blValid(c), leg: false, p: k, meal: m };
}
const blcCurTxt = d => d.cur == null ? 'Não configurada' : d.curOk ? blcTxt(d.cur) : d.leg ? blcTxt(d.cur) + ' (anterior, não confirmada)' : 'valor guardado inválido';
function blcSheet(k, msg, val) {
  const d = blcMeta(k); if (!d) return; blcEd = null;
  openSheet(`<h2>${esc(d.title)}</h2><p class="hint" style="margin:0 0 12px">${d.use}</p>
    <div class="blr-sh"><span>Valor atual</span><b class="num">${esc(blcCurTxt(d))}</b></div>
    <form id="blc-form" data-k="${k}" novalidate><label class="fl" for="blc-v">1 Ui cobre quantos gramas de carboidrato líquido?</label>
    <div class="blf-qin sm"><input id="blc-v" class="blf-qn num" type="text" inputmode="decimal" autocomplete="off" placeholder="g por Ui" value="${val != null ? esc(val) : (d.curOk ? blcInp(d.cur) : '')}" autofocus><span class="blf-qu">g</span></div>
    <p class="blf-qmsg" id="blc-err" role="alert">${msg ? esc(msg) : ''}</p>
    <p class="hint" style="margin:0">Informe o valor definido pela sua equipe de saúde, de 1 a 200. O app não sugere nem calcula esse número.${d.cur != null ? ' Para remover, deixe em branco e salve.' : ''}</p>
    <div class="stack" style="margin-top:14px"><button class="btn pri full" type="submit">Salvar</button><button class="btn full" type="button" data-act="close">Cancelar</button></div></form>`);
}
function blcConfirm(d, n) {
  blcEd = { k: d.k, n };
  const rem = n == null, was = d.leg ? blcTxt(d.cur) + ' (não confirmada)' : d.curOk ? blcTxt(d.cur) : 'valor guardado inválido';
  const gen = d.k !== 'geral' && blGen() != null ? blcTxt(blGen()) : null;
  openSheet(`<h2>${rem ? 'Remover esta razão?' : 'Confirmar alteração?'}</h2><div class="blr-sh"><span>${esc(d.title)}</span><b class="num">${rem ? esc(was) + ' → removida' : esc(was) + ' → ' + esc(blcTxt(n))}</b></div>
    <p class="hint" style="margin:0 0 4px">${rem ? (d.k === 'geral' ? 'Sem a razão geral, as refeições que não têm razão própria ficam sem cálculo de bolus.' : gen ? 'Esta refeição passará a usar a razão geral (' + esc(gen) + ').' : 'Sem razão própria e sem razão geral, esta refeição fica sem cálculo de bolus.') : 'A nova razão passa a valer nos próximos cálculos.'} Cálculos e registros já salvos não são alterados.</p>
    <div class="stack" style="margin-top:14px"><button class="btn pri full" type="button" data-bc="apply">${rem ? 'Confirmar remoção' : 'Confirmar alteração'}</button><button class="btn full" type="button" data-bc="back">Voltar</button></div>`);
}
function blcApply() {
  const e = blcEd; blcEd = null; if (!e) return; const d = blcMeta(e.k); if (!d) return; const n = e.n;
  if (e.k === 'geral') {
    if (n == null) { if (blGen() != null) blRh('geral', null); S.bl.ratio = null; S.bl.ratioSrc = null; }
    else { if (n !== blGen()) blRh('geral', n); S.bl.ratio = n; S.bl.ratioSrc = 'user'; }
  } else {
    S.bl.ratios = S.bl.ratios || {}; const cur = blValid(S.bl.ratios[e.k]) ? S.bl.ratios[e.k] : null;
    if (n == null) { if (cur != null) blRh(e.k, null); delete S.bl.ratios[e.k]; } else { if (n !== cur) blRh(e.k, n); S.bl.ratios[e.k] = n; }
  }
  blSave(); closeSheet(); render(); toast(n == null ? 'Razão removida.' : 'Razão salva.');
}

document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-bc]'); if (!b) return; const a = b.dataset.bc;
  if (a === 'edit') { blcSheet(b.dataset.k); return; }
  if (a === 'page') { S.blUi.cfgPage = b.dataset.p || null; render(); window.scrollTo(0, 0); return; }
  if (a === 'apply') { blcApply(); return; }
  if (a === 'back') { if (blcEd) blcSheet(blcEd.k); return; }
});
document.addEventListener('submit', e => {
  if (e.target.id !== 'blc-form') return; e.preventDefault();
  const k = e.target.dataset.k, d = blcMeta(k); if (!d) { closeSheet(); return; }
  const txt = String($('#blc-v').value).trim(), n = blNumV(txt), has = d.cur != null;
  if (!txt) { if (has) { blcConfirm(d, null); return; } blcSheet(k, 'Informe um valor entre 1 e 200 gramas por Ui.', ''); return; }
  if (!blValid(n)) { blcSheet(k, 'Informe um valor entre 1 e 200 gramas por Ui.', txt); return; }
  if (d.curOk && !d.leg && n === d.cur) { closeSheet(); toast('Nenhuma alteração.'); return; }
  if (has) { blcConfirm(d, n); return; } /* já existe um valor guardado (inclusive não confirmado ou inválido): só muda depois de confirmar */
  blcEd = { k, n }; blcApply();
});
document.addEventListener('change', e => { /* as marcações "refeições com cálculo" continuam salvas por bolus.js; aqui só se atualiza o estado mostrado */
  const t = e.target; if (t && t.dataset && t.dataset.blon !== undefined && S.route === 'bolus' && S.blUi.area === 'razao') render();
});
