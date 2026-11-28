/* ================= Indicador geral de controle · iluminação ambiente do Painel =================
   O fundo da tela inicial recebe um brilho discreto (neon.css) conforme o estado calculado aqui:
   normal (verde) · attention (âmbar) · critical (vermelho) · none (cinza = sem iluminação). Os identificadores são os do núcleo único
   de três estados (logic.js: vsNorm, vsGeneral). Valores antigos (ok/warn/bad) ainda são aceitos na entrada e convertidos.
   Este módulo só escolhe o estado; não mexe em layout, textos, dados nem em outras classificações.

   Regras (todas nas constantes AMB, para revisão com a equipe de saúde):
   · Usa só medições reais dos últimos 14 dias (registros de exemplo ficam de fora).
   · Cada medição é enquadrada pela função bandOf() do app, que já respeita a faixa de jejum.
   · O app só importa medições pontuais (glicosímetro, tira, leitura do sensor); as leituras contínuas do
     sensor são descartadas na importação. Por isso o indicador é a PROPORÇÃO DE REGISTROS dentro e fora
     da faixa, nunca "tempo na faixa". Se um dia houver CGM completo, defina window.TB_CONTROL_STATE
     (função que recebe os registros e devolve 'ok' | 'warn' | 'bad' | 'none') e ela passa a mandar.
   · Nunca usa só a média. Combina: % dentro da faixa, % abaixo de 70, variabilidade (CV) e quantidade de dados.
   · Dados mínimos: 20 medições em 5 dias diferentes; abaixo disso o estado é "none" (cinza).
   · Prioridade (vsGeneral, logic.js): o estado proporcional abaixo é a BASE; os indicadores individuais da mesma janela (faixa, abaixo de 70,
     acima da faixa, média, menor, maior) só podem AGRAVAR o resultado, nunca atenuá-lo. Um indicador crítico de condição sustentada (percentual
     de medições) vale como crítico; um extremo isolado (uma medição muito baixa/elevada) eleva o geral a attention e não o deixa verde.
     Nunca é média de estados: vários indicadores normais não escondem um crítico. Sem dados suficientes continua none (cinza).
   · Uma medição isolada não troca o estado: com 20 ou mais medições ela move cada percentual em até 5 pontos,
     e para SAIR do estado atual é preciso passar do limite com folga de 5 pontos (histerese).

   Metas de "ok" seguem o consenso internacional de metas glicêmicas (Battelino et al., 2019): ≥ 70 % na faixa,
   < 4 % abaixo de 70 e CV ≤ 36 %. Os limites de "bad" (< 50 % na faixa ou ≥ 8 % abaixo de 70) são escolha
   deste projeto e precisam de validação clínica antes de qualquer uso além de efeito visual. */
const AMB = {
  days: 14, minN: 20, minDays: 5, hyst: 5,
  okIn: VS_T.tirOk, okLow: 4, okCv: 36,
  badIn: VS_T.tirCritical, badLow: VS_T.lowCritical
};

/* medições reais da janela do indicador geral (exemplos ficam de fora) */
const ambWindow = (records, now) => { const from = now - AMB.days * 864e5; return (records || []).filter(r => r && r.source !== 'exemplo' && r.example !== true && typeof r.glucose === 'number' && typeof r.ts === 'number' && r.ts >= from && r.ts <= now); };
function ambMetrics(records, now) {
  const w = ambWindow(records, now);
  const n = w.length, days = new Set(w.map(r => r.date)).size;
  if (!n) return { n, days, inP: null, lowP: null, hiP: null, cv: null };
  let inR = 0, low = 0, hi = 0;
  w.forEach(r => { const k = bandOf(r.glucose, r.context).k; if (k === 'ok') inR++; else if (k === 'low' || k === 'vlow') low++; else hi++; });
  const st = stats(w), cv = st.sd != null && st.mean > 0 ? st.sd / st.mean * 100 : null;
  return { n, days, inP: inR / n * 100, lowP: low / n * 100, hiP: hi / n * 100, cv };
}

/* prev = estado anterior; ele ganha uma folga (AMB.hyst) para continuar valendo. Devolve o estado BASE (proporções), em normal/attention/critical. */
function ambClassify(records, now, prev) {
  const m = ambMetrics(records, now), pv = vsNorm(prev);
  if (m.n < AMB.minN || m.days < AMB.minDays) return { state: 'none', ...m };
  const sl = k => pv === k ? AMB.hyst : 0;
  let state;
  if (m.inP < AMB.badIn + sl('critical') || m.lowP >= AMB.badLow - sl('critical')) state = 'critical';
  else if (m.inP >= AMB.okIn - sl('normal') && m.lowP < AMB.okLow + sl('normal') && (m.cv == null || m.cv <= AMB.okCv + sl('normal'))) state = 'normal';
  else state = 'attention';
  return { state, ...m };
}
/* Estado final do indicador geral = base (acima, ou a do Premium/TB_CONTROL_STATE) combinada com os indicadores individuais (vsGeneral). */
function ambCombine(base, records, now) {
  const b = vsNorm(base); if (!b) return 'none';
  const ind = vsIndicators(ambWindow(records, now));
  return vsGeneral(b, Object.keys(ind).map(k => ind[k])) || 'none';
}

let ambPrev = 'none';
try { const v = vsNorm(localStorage.getItem('tb-amb')); if (v) ambPrev = v; } catch (e) { }   /* valores antigos (ok/warn/bad) já salvos são convertidos */
function ambState() {
  /* ambPrev guarda o estado BASE (o das proporções), que é o que a histerese compara; o estado final pode ser mais grave (vsGeneral). */
  let base, forced = false;
  if (typeof window !== 'undefined' && typeof window.TB_CONTROL_STATE === 'function') { base = vsNorm(window.TB_CONTROL_STATE(S.records)); forced = true; }   /* CGM completo: manda sozinho */
  else {
    /* Premium vitalício: considera TIR, TBR, TAR, DP e CV (metricas.js). Gratuito/sem licença: devolve null e vale a lógica abaixo, sem mudança. */
    let pm = null; try { if (typeof mtAmbientState === 'function') pm = mtAmbientState(S.records, Date.now(), ambPrev); } catch (e) { pm = null; }
    base = vsNorm(pm) || ambClassify(S.records, Date.now(), ambPrev).state;
  }
  if (!vsNorm(base)) base = 'none';
  if (base !== ambPrev) { ambPrev = base; try { localStorage.setItem('tb-amb', base); } catch (e) { } }
  return forced ? base : ambCombine(base, S.records, Date.now());
}
/* Chamado ao fim de render(): só a tela inicial tem iluminação; nas demais o brilho some com transição suave.
   Além da cor, o estado vai em texto para leitor de tela (Normal · Atenção · Crítico) num aviso invisível: nenhum elemento visível muda de lugar. */
function ambSync() {
  let st = 'none';
  try { if (S.route === 'painel' && S.records && S.records.length) st = ambState(); } catch (e) { }
  const el = document.documentElement;
  if (el.getAttribute('data-amb') !== st) el.setAttribute('data-amb', st);
  try {
    let sr = document.getElementById('amb-sr');
    if (!sr) { sr = document.createElement('div'); sr.id = 'amb-sr'; sr.setAttribute('role', 'status'); sr.setAttribute('aria-live', 'polite'); sr.style.cssText = 'position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0'; document.body.appendChild(sr); }
    const t = st === 'none' ? '' : 'Indicador geral de controle: ' + vsText(st);
    if (sr.textContent !== t) sr.textContent = t;
  } catch (e) { }
}
if (typeof module !== 'undefined' && module.exports) module.exports = { AMB, ambMetrics, ambClassify, ambCombine };
