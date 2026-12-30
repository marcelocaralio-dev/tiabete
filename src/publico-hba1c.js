/* GLUXO · HbA1c laboratorial e estimada juntas (só no pacote público). Não altera a fórmula da estimativa. */
/* ---- HbA1c: resultado laboratorial (em destaque) e estimativa, sempre identificados e separados. ----
   O laboratorial é o exame com a data de coleta/realização mais recente (não a data de cadastro). A fórmula da estimativa não muda.
   As cores continuam as de a1cEval, aplicadas ao número exibido. */
const PUB_SEM_LAB = 'Não há resultado laboratorial disponível.';
function pubHbaLab() { return S.hba.filter(x => !isEx(x) && x.source !== 'estimativa' && x.date && typeof x.value === 'number').sort((a, b) => a.date.localeCompare(b.date)).pop() || null; }
const pubEstTxt = e => e.ok ? '≈ ' + fn(e.value, 1) + '%' : 'indisponível';
/* est90() do app público: um único cálculo (pubEstCalc) para todas as telas */
est90 = function () {
  const c = pubEstCalc(S.records, isoDate(new Date()));
  return { ...c, st: stats(c.amostra), value: c.n ? estimatedA1c(c.mean) : null };
};
const PUB_CONF_NOTA = 'Mostra a qualidade e a cobertura dos registros usados. Não é chance de acerto, margem de erro nem garantia clínica.';
const pubEstCurto = e => e.age > PUB_EST.idade ? 'Dados desatualizados' : 'Dados insuficientes';
/* barra: mesmo componente da confiabilidade dos alimentos por IA (.fai-rel), com preenchimento proporcional */
function pubEstBarra(e) {
  if (!e.ok) return '';
  const c = e.conf;
  return `<span class="fai-rel gx-conf" data-lv="${c.lv}" role="img" aria-label="Confiabilidade da HbA1c estimada: ${c.score}%, ${c.txt.toLowerCase()}"><span class="fai-lbl">Confiabilidade</span><span class="fai-bars" aria-hidden="true">${[0, 1, 2].map(i => `<i style="--f:${Math.max(0, Math.min(100, c.score * 3 - i * 100))}%"></i>`).join('')}</span><b>${c.score}% · ${c.txt}</b></span>`;
}
const pubEstLinhasDados = e => [['Glicemia média usada', fn(e.mean, 1) + ' mg/dL'], ['Medições', String(e.n)], ['Dias com medição', String(e.days)], ['Período coberto', fmtDate(e.first) + ' a ' + fmtDate(e.last)], ['Última medição', fmtDate(e.last)]];
const pubEstDados = (e, titulo) => `<span class="pub-hd">${titulo ? '<b>Dados da HbA1c estimada</b>' : ''}${pubEstLinhasDados(e).map(([k, v]) => `<span>${k}: <b>${v}</b></span>`).join('')}</span>`;
const pubEstExplica = () => `<details class="pub-hx"><summary>O que é a confiabilidade da estimativa?</summary><p class="hint">${PUB_CONF_NOTA}</p></details>`;
/* bloco completo da estimativa (tela HbA1c, cartão detalhado e Análise) */
function pubEstBloco(e) {
  if (!e.ok) return `<div class="pub-eb"><b>Estimativa indisponível</b><p class="hint">Falta: ${e.falta.join('; ')}.</p></div>`;
  return `<div class="pub-eb"><div class="eyebrow">HbA1c estimada · não é exame</div><div class="pub-ev num">≈ ${fn(e.value, 1)}<small>%</small></div>${a1cBadge(e.value)}${pubEstBarra(e)}${pubEstDados(e)}${pubEstExplica()}</div>`;
}
const pubEstResumo = e => e.ok ? `Confiabilidade da HbA1c estimada: ${e.conf.score}% (${e.conf.txt.toLowerCase()}). ${pubEstLinhasDados(e).map(x => x.join(': ')).join('; ')}.` : 'Estimativa indisponível. Falta: ' + e.falta.join('; ') + '.';
document.head.insertAdjacentHTML('beforeend', '<style>.pub-hg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 10px;width:100%;margin-top:4px}.pub-hc{display:flex;flex-direction:column;align-items:flex-start;gap:4px;min-width:0}.pub-ht{font-size:17px;font-weight:700}.pub-hv{font-size:44px;font-weight:800;line-height:1.05}.pub-hc.est .pub-hv{font-size:34px;line-height:1.36}.pub-hv small{font-size:18px;font-weight:600;margin-left:2px}.pub-hs{font-size:15px;line-height:1.35;opacity:.78}.pub-hm{display:none;font-size:12px;line-height:1.3;opacity:.78}.pn-c .pub-hg+.badge{align-self:flex-start;margin-top:4px}.pub-hbe .hba2-v .num{font-size:30px}.dr-met{grid-template-columns:repeat(2,minmax(0,1fr))}.dr-met div:nth-child(2) b{font-size:24px}.gx-conf{display:flex;width:100%;flex-wrap:nowrap!important;gap:8px}.gx-conf .fai-lbl{width:auto!important;margin:0!important;letter-spacing:.02em;text-transform:none}.gx-conf .fai-bars{flex:1;min-width:48px}.gx-conf .fai-bars i{flex:1;width:auto}.gx-conf b{font-size:13px!important;white-space:nowrap}:root .gx-conf.fai-rel[data-lv] .fai-bars i{background:linear-gradient(90deg,var(--c) var(--f),var(--line) var(--f))}.gx-conf[data-lv="1"]{--c:var(--ds-neg)}.gx-conf[data-lv="2"]{--c:var(--ds-warn)}.gx-conf[data-lv="3"]{--c:var(--ds-pos)}.pub-hc .gx-conf{flex-direction:column;align-items:stretch;gap:3px;margin-top:2px}.pub-hc .gx-conf .fai-bars{flex:none;min-width:0}.pub-hd{display:flex;flex-direction:column;gap:2px;font-size:14px;text-align:left;margin-top:6px}.pub-hx{font-size:14px;margin-top:6px;text-align:left}.pub-eb{display:flex;flex-direction:column;align-items:flex-start;gap:6px}.pub-ev{font-size:32px;font-weight:700}.pub-ev small{font-size:16px}</style>');

function pubHbaLabCard() {
  const L = pubHbaLab(), h = '<h2 class="sec">HbA1c laboratorial</h2>';
  if (!L) return h + `<div class="card soft"><b>${PUB_SEM_LAB}</b></div>`;
  return h + `<div class="card hba2 hb-${a1cEval(L.value, S.a1cT).k}"><div class="hr-top"><div class="eyebrow">Resultado laboratorial · exame de ${fmtDate(L.date)}${L.lab ? ' · ' + esc(L.lab) : ''}</div></div><div class="hba2-v"><span class="num">${fn(L.value, 1)}</span><small>%</small></div><div class="hr-state" style="margin-top:6px">${a1cBadge(L.value)}</div>${a1cMeter(L.value, S.a1cT, false)}</div>`;
}
hbaCard = function () { return pubHbaLabCard() + `<h2 class="sec">HbA1c estimada (eA1c)</h2><div class="card soft pub-hbe" style="border-style:dashed">${pubEstBloco(est90())}</div>`; };

/* cartão do Início: duas colunas (laboratório em destaque e estimativa); uma só etiqueta quando as duas situações coincidem */
function pubHbaPn(card, e) {
  const L = pubHbaLab();
  const igual = !!L && e.ok && a1cEval(L.value, S.a1cT).k === a1cEval(e.value, S.a1cT).k;
  const col = (cls, t, valor, pre, sub, curto, badge, extra = '') => `<span class="pub-hc ${cls}"><span class="pub-ht">${t}</span><span class="pub-hv num">${valor == null ? '—' : pre + fn(valor, 1) + '<small>%</small>'}</span><span class="pub-hs">${sub}</span><span class="pub-hm">${curto}</span>${extra}${badge && valor != null ? a1cBadge(valor) : ''}</span>`;
  const lab = col('lab sp', 'Laboratório', L ? L.value : null, '', L ? 'Exame de ' + fmtDate(L.date) : PUB_SEM_LAB, L ? 'Exame de ' + fmtDate(L.date) : 'Sem resultado', !igual);
  const est = col('est sp', 'Estimada', e.ok ? e.value : null, '≈ ', e.ok ? 'Pela glicemia dos últimos 90 dias. Não é exame.' : 'Estimativa indisponível. Falta: ' + e.falta.join('; ') + '.', e.ok ? 'Do app · não é exame' : pubEstCurto(e), !igual, pubEstBarra(e));
  const aria = (L ? `HbA1c laboratorial ${fn(L.value, 1)} por cento, exame de ${fmtDate(L.date)}. ` : 'Sem HbA1c laboratorial. ') + `HbA1c estimada ${pubEstTxt(e)}` + (e.ok ? `, confiabilidade da estimativa ${e.conf.score}%, ${e.conf.txt.toLowerCase()}` : '');
  return card('hba', 'wide', 'hb', 'Hemoglobina glicada (HbA1c)', `<span class="pub-hg">${lab}${est}</span>${e.ok ? pubEstDados(e, true) + pubEstExplica() : ''}${igual ? a1cBadge(L.value) : ''}`, aria, L ? vsFromBand(a1cEval(L.value, S.a1cT).k) : null);
}
const pubInIndicator = inIndicator;
inIndicator = function (k, m, extra) {
  if (k !== 'hba') return pubInIndicator(k, m, extra);
  const L = pubHbaLab(), e = m.hba && m.hba.ok ? m.hba : { ok: false };
  return { k, t: 'HbA1c laboratorial', v: L ? fn(L.value, 1) : '—', u: L ? '%' : '', sub: (L ? 'exame de ' + fmtDate(L.date) : 'sem resultado laboratorial') + ' · HbA1c estimada ' + pubEstTxt(e) + (m.hba && m.hba.ok ? ' · confiabilidade ' + est90().conf.score + '%' : ''), tone: L ? vsFromBand(a1cEval(L.value, S.a1cT).k) : null, pm: 'hba' };
};
const pubInXRows = inXRows;
inXRows = function (pm, d, M) {
  if (pm !== 'hba') return pubInXRows(pm, d, M);
  const L = pubHbaLab(), e = est90();
  return [['HbA1c laboratorial', L ? `${fn(L.value, 1)}% · exame de ${fmtDate(L.date)}` : 'Não disponível'], ['HbA1c estimada (não é exame)', pubEstTxt(e)], ...(e.ok ? [['Confiabilidade da HbA1c estimada', `${e.conf.score}% · ${e.conf.txt}`], ...pubEstLinhasDados(e)] : [['Estimativa indisponível', 'Falta: ' + e.falta.join('; ')]])];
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
  let h = pubViewHba();
  const e = est90();
  if (S.est) { /* seção aberta: troca o conteúdo pelo bloco único, mantendo as ressalvas e o botão de ocultar */
    const ini = h.lastIndexOf('<div class="card soft" style="border-style:dashed">'), fim = h.indexOf('<ul class="plain">', ini);
    if (ini >= 0 && fim > ini) h = h.slice(0, h.indexOf('>', ini) + 1) + pubEstBloco(e) + h.slice(fim);
  }
  const sem = pubHbaLab() ? '' : `<h2 class="sec">HbA1c laboratorial</h2><div class="card soft"><b>${PUB_SEM_LAB}</b></div>`;
  /* com a seção da estimativa recolhida, o valor continua visível junto do laboratorial */
  const est = S.est ? '' : `<div class="card soft pub-hbr" style="margin-top:12px">HbA1c estimada: <b class="num">${pubEstTxt(e)}</b>${e.ok ? pubEstBarra(e) : ''}<p class="hint" style="margin:4px 0 0">${e.ok ? 'Calculada a partir dos registros de glicemia; não é um resultado laboratorial.' : 'Falta: ' + e.falta.join('; ') + '.'}</p></div>`;
  return h.replace('<div style="height:16px"></div>', m => sem + est + m);
};

/* texto compartilhado, PDF e Excel */
function pubHbaLinhas() {
  const L = pubHbaLab(), e = est90();
  return [L ? `HbA1c laboratorial: ${fn(L.value, 1)}% (exame de ${fmtDate(L.date)})` : 'HbA1c laboratorial: não há resultado disponível',
    e.ok ? `HbA1c estimada (calculada pelos registros, não é exame): aprox. ${fn(e.value, 1)}%` : 'HbA1c estimada: indisponível', pubEstResumo(e)];
}
function pubHbaPdf(note, tbl) {
  const L = pubHbaLab();
  if (L) tbl(['HbA1c laboratorial (último exame)', 'Data do exame'], [[fn(L.value, 1) + '%', fmtDate(L.date)]], { cols: { 0: { fontStyle: 'bold', fontSize: 13 } } }); else note('HbA1c laboratorial: ' + PUB_SEM_LAB);
  note(pubHbaLinhas()[1] + ' · registros dos últimos 90 dias até a geração do relatório.');
  note(pubEstResumo(est90()));
}
function pubHbaSheet() {
  const L = pubHbaLab(), e = est90();
  return { name: 'HbA1c estimada', widths: [48, 16, 40], rows: [['Indicador', 'Valor (%)', 'Base'],
    ['HbA1c laboratorial (último exame)', L ? L.value : 'sem resultado', L ? 'Exame de ' + fmtDate(L.date) : ''],
    ['HbA1c estimada (não é resultado laboratorial)', e.ok ? +e.value.toFixed(1) : 'indisponível', 'Registros de glicemia dos últimos 90 dias'], [],
    ...(e.ok ? [['Confiabilidade da HbA1c estimada (%)', e.conf.score, e.conf.txt], ...pubEstLinhasDados(e).map(([k, v]) => [k, v, ''])] : [['Estimativa indisponível', '', e.falta.join('; ')]])] };
}
