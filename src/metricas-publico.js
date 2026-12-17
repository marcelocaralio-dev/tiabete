/* ================= GLUXO público · apresentação da Central de Métricas =================
   Somente apresentação comercial/visual. Não calcula indicadores, não interpreta medições
   e não disponibiliza as telas avançadas removidas do pacote público. */
function mtHomeBlock() {
  const icon = '<svg class="mt-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 20V10M9 20V4M15 20v-7M21 20V8M2 20h20M3 8l5-4 4 3 8-5"/></svg>';
  const star = '<svg class="mt-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>';
  const arrow = '<svg class="mt-cta-a" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>';
  const chips = [['TIR', 'Na faixa'], ['TBR', 'Abaixo'], ['TAR', 'Acima'], ['DP', 'Desvio'], ['CV', 'Variabilidade']]
    .map(([sig, label]) => '<span class="mt-chip"><b>' + sig + '</b><small>' + label + '</small></span>').join('');
  return '<button type="button" class="mt-blk locked" data-act="go" data-r="licenca" aria-label="Central de Métricas, recurso Premium. Conheça a licença vitalícia.">' +
    '<span class="mt-blk-hd"><span class="mt-blk-ic">' + icon + '</span><span class="mt-blk-ti"><b>CENTRAL DE MÉTRICAS</b><small>ANÁLISE GLICÊMICA AVANÇADA</small></span><span class="mt-prem">' + star + 'PREMIUM</span></span>' +
    '<span class="mt-blk-msg">Entenda seu controle glicêmico além da média.</span>' +
    '<span class="mt-blk-sub">Uma visão aprofundada do seu comportamento glicêmico, com indicadores e análises históricas.</span>' +
    '<span class="mt-chips" aria-hidden="true">' + chips + '</span>' +
    '<span class="mt-cta"><span class="mt-cta-t">Conhecer recurso Premium<small>Exclusivo da licença vitalícia</small></span>' + arrow + '</span></button>';
}
