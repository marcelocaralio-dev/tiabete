/* Textos da Ajuda Contextual: descrevem o que o código faz hoje. Ao mudar um cálculo, atualize o texto correspondente. */
function ajTextos(add) {
  const periodo = ['Período', 'Segue o “Intervalo de dias” escolhido no topo da Análise. A comparação usa o período anterior de mesmo tamanho; em “Tudo” ele não existe.'];
  const pontual = 'São medições capilares pontuais: representam só os momentos em que você mediu.';
  add('visao', 'Visão geral', 'Resume as medições do intervalo.', [periodo,
    ['Como é calculado', ['Faixa: parte das <b>medições</b> em cada faixa (não é tempo na faixa).', 'Desvio-padrão: o quanto as medições se afastam da média, em mg/dL.', 'Coeficiente de variação: desvio-padrão ÷ média, em %. A marca de 36% é referência usada com sensores contínuos.', 'Tendência: variação aproximada por semana; precisa de ao menos 10 dias e 20 medições.']],
    ['Limitações', [pontual, 'A tendência descreve o passado e não prevê o futuro.']]]);
  add('desc', 'Central de descobertas', 'Reúne, em ordem de prioridade, achados das outras análises do app.', [
    ['Como a ordem é definida', 'Considera recorrência, tamanho da diferença, consistência, atualidade, quantidade de evidência e importância. Eventos com pouca repetição não vão para o topo.'],
    ['Limitações', ['Precisa de quantidade mínima de registros e dias.', 'Descreve o que foi registrado: não indica causa.']]]);
  add('ctrl', 'Controle glicêmico', 'Distribuição por faixas, HbA1c estimada e janelas fixas.', [
    ['Períodos', 'As faixas seguem o intervalo do topo. A tabela usa sempre os últimos 7, 30, 90 e 180 dias. A estimativa usa os últimos 90 dias.'],
    ['HbA1c estimada', 'Calculada com a média das medições. Precisa de 30 medições em 20 dias diferentes.'],
    ['Limitações', ['A estimativa não é exame de laboratório.', pontual]]]);
  add('hipo', 'Hipoglicemias', `Medições abaixo de ${LIM.low} mg/dL no intervalo.`, [periodo,
    ['Como é contado', ['Percentual: medições baixas ÷ todas as medições.', 'Episódio: medições baixas seguidas, com até 60 minutos entre elas, contam como um.']],
    ['Gráficos', 'Cada coluna é a quantidade de medições baixas na faixa de horário ou no dia da semana; abaixo dela, o total de medições.'],
    ['Limitações', ['Uma baixa que não foi medida não aparece.']]]);
  add('hiper', 'Hiperglicemias', 'Medições acima da faixa no intervalo.', [periodo,
    ['Critério', `Acima de ${LIM.high} mg/dL; no contexto Jejum, acima de ${FAST.high} mg/dL. “Muito elevadas”: acima de ${LIM.vhigh} mg/dL.`],
    ['Gráficos', 'As colunas mostram quantidades; as barras por contexto mostram o percentual de medições elevadas daquele contexto.'],
    ['Limitações', [pontual]]]);
  add('var', 'Variabilidade glicêmica', 'O quanto as medições oscilam.', [periodo,
    ['Como é calculado', ['Desvio-padrão: afastamento típico da média, em mg/dL.', 'Coeficiente de variação: desvio-padrão ÷ média × 100.', 'Amplitude: maior menos menor.']],
    ['Como ler', 'Valores menores indicam medições mais próximas da média. Faixas com menos de 5 medições não mostram desvio-padrão.'],
    ['Limitações', ['Com poucas medições por dia, o coeficiente de variação é apenas indicativo.']]]);
  add('hor', 'Análise por horário', 'Agrupa por contexto, faixa de horário e dia.', [periodo,
    ['Gráficos', ['Cartões: média, menor e maior de cada contexto (mínimo de 3 medições).', 'Barras: média em blocos de 4 horas.', 'Dia típico: junta todos os dias em 24 horas; a linha é a mediana.', 'Mapa de calor: cruza dia da semana e horário.']],
    ['Limitações', ['Medições sem horário ficam fora dos gráficos por hora.', pontual]]]);
  add('tmp', 'Horários e períodos do dia', 'Detalha cada período do dia e permite comparar.', [
    ['Duas formas de agrupar', ['<b>Contexto:</b> o que você marcou ao registrar.', '<b>Faixa de horário:</b> a hora real da medição.']],
    ['Período', 'Pode seguir o intervalo da tela ou ter um próprio, neste quadro.'],
    ['Como ler o mapa', 'Cada quadro mostra, para o dia e a faixa, a parte das medições na categoria escolhida, ou a quantidade.'],
    ['Limitações', ['Grupos com poucas medições ou poucos dias recebem aviso.']]]);
  add('ref', 'Análise por refeição', 'Glicemia antes e depois das refeições.', [periodo,
    ['Como é calculado', 'Variação = depois − antes, nos dias que têm o par. Positivo: mais alta depois; negativo: mais baixa. Em mg/dL.'],
    ['Limitações', ['Depende do contexto e da refeição informados no registro.', 'A variação não identifica a causa.']]]);
  add('rfe', 'Refeições e glicemia', 'Organiza cada refeição como um episódio.', [
    ['Quais medições entram', ['Antes: de 3 horas antes até 15 minutos depois do horário da refeição.', 'Depois: de 30 minutos a 6 horas depois.']],
    ['Mínimos', 'Média: 3 medições. Comparações e padrões: 5 episódios com par antes e depois.'],
    ['Limitações', ['Não há sugestão de dose nem conclusão de causa.']]]);
  add('comp', 'Comparação entre períodos', 'Compara o período A com o B.', [
    ['Como ler', ['pp = pontos percentuais, a diferença entre duas porcentagens.', '“Melhor” só aparece para variabilidade, proporção na faixa, baixas e elevadas.', 'Na tabela, a diferença é A − B.']],
    ['Limitações', ['Cada período precisa de 3 medições.', 'Quantidades ou horários de medição diferentes podem distorcer a comparação.']]]);
  add('pad', 'Padrões recorrentes', 'Mostra eventos que se repetem nos registros.', [
    ['Critério padrão', 'Ao menos 3 ocorrências, em 3 dias diferentes, em 20% ou mais das oportunidades.'],
    ['Frequência', ['Frequente: 40% ou mais.', 'Moderada: 20% a 39%.', 'Ocasional: menos de 20%.']],
    ['Limitações', ['Repetição não demonstra causa.']]]);
  add('ass', 'Associações entre variáveis', 'Mostra como informações registradas variam juntas.', [
    ['Como ler', 'Usa correlação de Spearman entre pares da mesma observação. Verde: as duas sobem juntas; vermelho: uma sobe e a outra desce.'],
    ['Limitações', ['Associação não é causa.', 'Poucos dados não geram resultado.', 'Não orienta dose, alimentação ou tratamento.']]]);
  add('evo', 'Evolução histórica', 'Média por semana ou mês.', [periodo,
    ['Gráficos', ['Cada barra é a média de uma semana (começa na segunda) ou de um mês, em mg/dL; até as 12 últimas.', 'Proporção na faixa por mês: usa todo o histórico.', 'Barras com poucas medições não mostram valor.']],
    ['Limitações', [pontual]]]);
}
/* montado a cada abertura: os limites (LIM/FAST) mudam quando a pessoa ajusta as metas */
ajTextos(id => { AJ['an-' + id] = () => { let r; ajTextos((k, t, i, s) => { if (k === id) r = { t, i, s }; }); return r; }; });
AJ.mt = () => S.ajMt || { t: 'Indicador', s: [] };
/* Central de métricas: um (?) por card, com o mesmo conteúdo do (?) do detalhe daquele indicador. */
function ajIndicador(k) {
  const B = mtAllowed() ? mtBundle() : null, t = MT_IND[k].name;
  const pontual = 'Calculado com medições pontuais: representa só os momentos em que você mediu.';
  if (!B || !B.m.n) return { t, s: [['O que significa', MT_KEYS.includes(k) && B ? mtMeans(k, B.g) : MT_IND[k].short], ['Limitações dos dados', [pontual]]] };
  if (MT_KEYS.includes(k)) return { t, s: [['O que significa', mtMeans(k, B.g)], ['Como é calculado', mtFormula(k, B)], ['Limitações dos dados', [pontual]]] };
  const X = mtX(k, B, ['hor', 'ref', 'sem'].includes(k) ? mtTemporal(B.recs, B.g) : null);
  return { t, s: [['O que significa', X.means], ...(X.formula ? [['Como é calculado', `<div class="mt-fm"><code>${X.formula[0]}</code><span class="mt-fm-r">${X.formula[1]}</span></div>`]] : []), ['Limitações dos dados', X.limits]] };
}
/* metricas.js carrega depois deste arquivo: registra quando a página termina de ler os scripts */
function ajCentral() {
  MT_ALL.forEach(k => { AJ['c-' + k] = () => ajIndicador(k); });
  MT_GROUPS.forEach(g => { AJ['g-' + g.k] = () => ({ t: g.t, s: [['O que este grupo mostra', g.s], ['Indicadores', g.keys.map(k => `<b>${MT_IND[k].name}</b> (${MT_IND[k].short})`)]] }); });
}
