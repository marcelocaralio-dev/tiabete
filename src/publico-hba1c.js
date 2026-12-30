/* GLUXO · HbA1c laboratorial e estimada juntas (só no pacote público). Não altera a fórmula da estimativa. */
/* ---- HbA1c: resultado laboratorial (em destaque) e estimativa, sempre identificados e separados. ----
   O laboratorial é o exame com a data de coleta/realização mais recente (não a data de cadastro). A fórmula da estimativa não muda.
   As cores continuam as de a1cEval, aplicadas ao número exibido. */
const PUB_SEM_LAB = 'Não há resultado laboratorial disponível.';
function pubHbaLab() { return S.hba.filter(x => !isEx(x) && x.source !== 'estimativa' && x.date && typeof x.value === 'number').sort((a, b) => a.date.localeCompare(b.date)).pop() || null; }
const pubEstTxt = e => e.ok ? '≈ ' + fn(e.value, 1) + '%' : 'indisponível';
/* aviso, sem mudar o cálculo: estimativa disponível, mas a última medição usada tem mais de 14 dias */
function pubEstAviso(e) {
  if (!e.ok) return '';
  const u = pubEstAmostra(inRange(S.records, startOfDay(addDays(Date.now(), -89)), endOfDay(Date.now()))).map(r => r.date).sort().pop();
  return u && u < isoDate(new Date(addDays(Date.now(), -14))) ? 'Última medição em ' + fmtDate(u) : '';
}
document.head.insertAdjacentHTML('beforeend', '<style>.pub-hg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 10px;width:100%;margin-top:4px}.pub-hc{display:flex;flex-direction:column;align-items:flex-start;gap:4px;min-width:0}.pub-ht{font-size:17px;font-weight:700}.pub-hv{font-size:44px;font-weight:800;line-height:1.05}.pub-hc.est .pub-hv{font-size:34px;line-height:1.36}.pub-hv small{font-size:18px;font-weight:600;margin-left:2px}.pub-hs{font-size:15px;line-height:1.35;opacity:.78}.pub-hm{display:none;font-size:12px;line-height:1.3;opacity:.78}.pn-c .pub-hg+.badge{align-self:flex-start;margin-top:4px}.pub-hbe .hba2-v .num{font-size:30px}.dr-met{grid-template-columns:repeat(2,minmax(0,1fr))}.dr-met div:nth-child(2) b{font-size:24px}</style>');

function pubHbaLabCard() {
  const L = pubHbaLab(), h = '<h2 class="sec">HbA1c laboratorial</h2>';
  if (!L) return h + `<div class="card soft"><b>${PUB_SEM_LAB}</b></div>`;
  return h + `<div class="card hba2 hb-${a1cEval(L.value, S.a1cT).k}"><div class="hr-top"><div class="eyebrow">Resultado laboratorial · exame de ${fmtDate(L.date)}${L.lab ? ' · ' + esc(L.lab) : ''}</div></div><div class="hba2-v"><span class="num">${fn(L.value, 1)}</span><small>%</small></div><div class="hr-state" style="margin-top:6px">${a1cBadge(L.value)}</div>${a1cMeter(L.value, S.a1cT, false)}</div>`;
}
const pubHbaCardEst = hbaCard;
hbaCard = function () { const a = pubEstAviso(est90()); return pubHbaLabCard() + `<div class="pub-hbe">${pubHbaCardEst()}${a ? `<p class="hint"><b>${a}.</b> A estimativa pode não refletir o momento atual.</p>` : ''}</div>`; };

/* cartão do Início: duas colunas (laboratório em destaque e estimativa); uma só etiqueta quando as duas situações coincidem */
function pubHbaPn(card, e) {
  const L = pubHbaLab(), av = pubEstAviso(e);
  const igual = !!L && e.ok && a1cEval(L.value, S.a1cT).k === a1cEval(e.value, S.a1cT).k;
  const col = (cls, t, valor, pre, sub, curto, badge) => `<span class="pub-hc ${cls}"><span class="pub-ht">${t}</span><span class="pub-hv num">${valor == null ? '—' : pre + fn(valor, 1) + '<small>%</small>'}</span><span class="pub-hs">${sub}</span><span class="pub-hm">${curto}</span>${badge && valor != null ? a1cBadge(valor) : ''}</span>`;
  const lab = col('lab sp', 'Laboratório', L ? L.value : null, '', L ? 'Exame de ' + fmtDate(L.date) : PUB_SEM_LAB, L ? 'Exame de ' + fmtDate(L.date) : 'Sem resultado', !igual);
  const est = col('est sp', 'Estimada', e.ok ? e.value : null, '≈ ', e.ok ? 'Pela glicemia dos últimos 90 dias. Não é exame.' + (av ? ' ' + av + '.' : '') : `Indisponível: ${e.st.n} ${e.st.n === 1 ? 'medição' : 'medições'} em ${e.days} ${e.days === 1 ? 'dia' : 'dias'}`, e.ok ? 'Do app · não é exame' + (av ? '<br><b>' + av + '</b>' : '') : 'Dados insuficientes', !igual);
  const aria = (L ? `HbA1c laboratorial ${fn(L.value, 1)} por cento, exame de ${fmtDate(L.date)}. ` : 'Sem HbA1c laboratorial. ') + `HbA1c estimada ${pubEstTxt(e)}` + (av ? '. ' + av : '');
  return card('hba', 'wide', 'hb', 'Hemoglobina glicada (HbA1c)', `<span class="pub-hg">${lab}${est}</span>${igual ? a1cBadge(L.value) : ''}`, aria, L ? vsFromBand(a1cEval(L.value, S.a1cT).k) : null);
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
  const av = pubEstAviso(est90()), nota = av ? `<p class="hint"><b>${av}.</b> A estimativa pode não refletir o momento atual.</p>` : '';
  const h = pubViewHba().replace('<ul class="plain">', m => nota + m);
  const sem = pubHbaLab() ? '' : `<h2 class="sec">HbA1c laboratorial</h2><div class="card soft"><b>${PUB_SEM_LAB}</b></div>`;
  /* com a seção da estimativa recolhida, o valor continua visível junto do laboratorial */
  const est = S.est ? '' : `<div class="card soft pub-hbr" style="margin-top:12px">HbA1c estimada: <b class="num">${pubEstTxt(est90())}</b><p class="hint" style="margin:4px 0 0">Calculada a partir dos registros de glicemia; não é um resultado laboratorial.</p>${nota}</div>`;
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
