/* GLUXO · HbA1c laboratorial e estimada juntas (só no pacote público). Não altera a fórmula da estimativa. */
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
  const h = pubViewHba();
  const sem = pubHbaLab() ? '' : `<h2 class="sec">HbA1c laboratorial</h2><div class="card soft"><b>${PUB_SEM_LAB}</b></div>`;
  /* com a seção da estimativa recolhida, o valor continua visível junto do laboratorial */
  const est = S.est ? '' : `<div class="card soft pub-hbr" style="margin-top:12px">HbA1c estimada: <b class="num">${pubEstTxt(est90())}</b><p class="hint" style="margin:4px 0 0">Calculada a partir dos registros de glicemia; não é um resultado laboratorial.</p></div>`;
  return h.replace('<div style="height:16px"></div>', m => sem + est + m);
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
