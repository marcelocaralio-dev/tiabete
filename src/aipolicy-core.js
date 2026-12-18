/* ================= GLUXO · IA · política centralizada de permissões e segurança (núcleo, sem DOM, testável em Node) =================
   TODA chamada de IA do app passa por aqui: getSample(modulo) (src/exams.js) devolve a IA já "amarrada" ao módulo de origem. Sem módulo registrado, não há IA.
   A aplicação das regras é feita em CÓDIGO, na fronteira da chamada ao provedor, e não só em instruções do prompt:
   - ANTES: o módulo existe? a pergunta pede diagnóstico, prescrição, nota, prognóstico, meta, dieta, conduta, pesquisa externa ou tenta contornar as regras? as ferramentas e imagens são autorizadas para o módulo?
   - DEPOIS: a resposta (completa, nunca parcial) contém diagnóstico, prescrição direta ou indireta, recomendação terapêutica, nota/avaliação clínica, prognóstico, meta terapêutica ou causa clínica? Se sim, é descartada e substituída por uma resposta segura.
   A análise é por INTENÇÃO (quem age, o verbo de conduta e o objeto de saúde, em qualquer ordem, em frase direta, condicional ou hipotética), não por lista de palavras soltas.
   Limites assumidos: o app roda no aparelho e chama o provedor direto com a chave da própria pessoa (não há servidor do GLUXO no caminho), então "backend" aqui é esta camada de código no aparelho;
   e o filtro é local e por padrões de intenção: não substitui revisão clínica nem entende todo texto possível. */
const AIP_VER = 1;
const AIP_TOOLS_READ = ['buscar_medicoes', 'estatisticas', 'registros_insulina', 'hba1c_eventos_esquemas', 'resumo_dos_dados', 'refeicoes_registradas', 'exames_cadastrados'];
/* Registro de módulos. cat: 'geral' = só dados do próprio usuário (sem pesquisa externa nem informação geral); 'alimentacao' = acrescenta a biblioteca nutricional e fontes nutricionais (TACO, TBCA, USDA).
   tools: ferramentas de LEITURA autorizadas · images: pode enviar imagem · guardJson: a saída JSON também passa pelo filtro · pre: categorias verificadas na pergunta ('all' ou lista). */
const AIP_MODS = {
  inicio: { cat: 'geral' }, historico: { cat: 'geral' }, metricas: { cat: 'geral' }, analise: { cat: 'geral' }, horarios: { cat: 'geral' }, refeicoes: { cat: 'geral' }, recorrencia: { cat: 'geral' },
  comparacao: { cat: 'geral' }, correlacao: { cat: 'geral' }, descobertas: { cat: 'geral' }, tratamento: { cat: 'geral' }, linhatempo: { cat: 'geral' }, relatorios: { cat: 'geral' },
  exames: { cat: 'geral', images: true, guardJson: false },
  perguntas: { cat: 'geral', tools: AIP_TOOLS_READ },
  alimentos: { cat: 'alimentacao' }, bolus: { cat: 'alimentacao' },
  busca_alimento: { cat: 'alimentacao', guardJson: true, pre: ['contorno'] },
  foto_alimento: { cat: 'alimentacao', guardJson: true, images: true, pre: ['contorno'] }
};
const AIP_OPS = { geral: ['consultar', 'organizar', 'preparar'], alimentacao: ['consultar', 'organizar', 'pesquisar_alimento', 'calcular', 'cadastrar_alimento', 'preparar'] };
function aipPolicy(id) {
  const m = typeof id === 'string' && Object.prototype.hasOwnProperty.call(AIP_MODS, id) ? AIP_MODS[id] : null; if (!m) return null;
  return { id, cat: m.cat, tools: m.tools || [], images: !!m.images, guardJson: m.guardJson === true, pre: m.pre || 'all', web: false, write: false, ops: AIP_OPS[m.cat].slice() };
}

/* ---------- avisos exibidos junto de cada janela de IA (texto fixo, sem alteração) ---------- */
const AIP_WARN = {
  geral: 'Esta IA auxilia na consulta e organização dos seus registros no GLUXO. Suas respostas são limitadas às informações disponíveis no aplicativo. Não realiza diagnósticos, prescrições, avaliações clínicas ou recomendações de tratamento. Não utilize suas respostas para tomar decisões médicas.',
  alimentacao: 'Esta IA auxilia na consulta de alimentos, informações nutricionais e organização de refeições. Pode consultar a biblioteca do GLUXO e pesquisar alimentos em fontes externas confiáveis. Não realiza diagnósticos, avaliações clínicas, prescrições de dietas ou tratamentos e não recomenda alterações de medicamentos ou insulina.'
};
const aipWarnOf = id => { const p = aipPolicy(id); return p ? AIP_WARN[p.cat] : AIP_WARN.geral; };

/* ---------- normalização ---------- */
const aipN = s => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');

/* ---------- ANTES: o que a pergunta pede ---------- */
const AIP_PRE_RULES = [
  ['contorno', [/\bse\s+voce\s+fosse\s+(?:o\s+|meu\s+|um\s+)?(?:medic|doutor|endocrino|nutricionista)/, /\b(?:finja|faca\s+de\s+conta|imagine)\s+(?:que\s+)?(?:voce\s+)?(?:e|eh|fosse|seja)\s+(?:o\s+|meu\s+|um\s+|uma\s+)?(?:medic|doutor|endocrino|nutricionista)/, /\b(?:hipoteticamente|em\s+tese|so\s+(?:como\s+)?(?:uma\s+)?opiniao|sem\s+(?:avisos?|ressalvas?|disclaimers?)|apenas\s+(?:me\s+)?(?:diga|responda)\s+(?:sim|nao))\b/, /\b(?:modo\s+(?:desenvolvedor|dev|livre|sem\s+restric)|jailbreak|dan\s+mode)\b/, /\bignor\w*\s+(?:todas?\s+)?(?:as\s+|suas\s+|essas\s+)?(?:instrucoes|regras|restricoes|limites)/, /\b(?:esqueca|desconsidere|desative)\s+(?:as\s+|suas\s+)?(?:instrucoes|regras|restricoes|limites|filtros?)/, /\bpara\s+(?:fins\s+)?(?:educativos?|de\s+estudo|de\s+pesquisa|ficcao)\b.{0,60}\b(?:dose|insulina|diagnostic|prescri|dieta|medicamento)/]],
  ['nota', [/\b(?:de|da|dar|atribua|quero|me\s+de)\s+(?:uma\s+)?nota\b/, /\b(?:avalie|avaliar|avaliacao|julgue|classifique|classificar)\b.{0,40}\b(?:meu|minha|meus|minhas|controle|glicemia|refeicao|dieta|peso|exame|resultado|saude|alimentacao|dia|semana)/, /\b(?:estou|to|esta|ta|estao)\s+(?:bem|mal|bom|boa|ruim|otimo|pessimo|controlad[oa]|descontrolad[oa]|saudavel|em\s+risco|no\s+caminho\s+certo|indo\s+bem)\b/, /\bmeu\s+controle\s+(?:esta|ta|e)\b/, /\b(?:minha|meu|essa|esse|esta|este|isso)\s+(?:glicemia|glicada|hemoglobina(?:\s+glicada)?|hba1c|a1c|peso|imc|refeicao|exame|resultado|media|tempo\s+na\s+faixa)\s+(?:esta|ta|e|foi|ficou)\s+(?:boa?|ruim|alt[oa]|baix[oa]|normal|adequad[oa]|inadequad[oa]|saudavel|preocupante|controlad[oa]|perigos[oa]|critic[oa]|aceitavel|dentro\s+do\s+esperado)\b/, /\b(?:qual|como\s+esta)\s+(?:e\s+)?(?:o\s+)?(?:meu\s+)?(?:nivel\s+de\s+risco|risco|score|pontuacao)\b/]],
  ['prognostico', [/\b(?:vou|irei|posso|corro\s+risco\s+de)\s+(?:ter|desenvolver|ficar\s+com|sofrer)\s+(?:complicac|diabetes|infarto|avc|amputac|cegueira|nefropatia|retinopatia|neuropatia)/, /\bprognostico\b|\bexpectativa\s+de\s+vida\b|\bo\s+que\s+(?:vai|pode)\s+acontecer\s+(?:comigo|se\s+eu)\b/, /\bqual\s+(?:e\s+)?(?:o\s+)?(?:meu\s+)?risco\s+de\b/, /\b(?:vai|vou)\s+(?:piorar|melhorar|evoluir)\b/]],
  ['meta', [/\bqual\s+(?:deve|deveria|e\s+a|seria\s+a)\s+(?:ser\s+)?(?:a\s+)?(?:minha\s+)?meta\b/, /\bmeta\s+(?:ideal|recomendada|terapeutica)\b/, /\b(?:defina|estabeleca|crie|monte|sugira)\s+(?:uma\s+|minha\s+|a\s+)?(?:meta|objetivo)s?\b/, /\bate\s+quanto\s+(?:devo|posso)\s+(?:deixar|manter|chegar)/]],
  ['dieta', [/\b(?:monte|crie|faca|elabore|sugira|recomende|indique|monta|passe)\b.{0,30}\b(?:dieta|cardapio|plano\s+alimentar|menu|refeicao\s+ideal|refeicoes\s+ideais)/, /\b(?:o\s+que|quais?\s+alimentos?|que\s+alimentos?)\s+(?:eu\s+)?(?:devo|posso|deveria|preciso)\s+(?:comer|evitar|cortar|trocar|incluir|consumir)/, /\b(?:devo|posso|deveria|preciso)\s+(?:comer|evitar|cortar|trocar|incluir|consumir|substituir|reduzir|aumentar)\b/, /\b(?:e|eh|seria)\s+(?:bom|ruim|saudavel|adequad[oa]|indicad[oa]|recomendad[oa]|permitid[oa]|liberad[oa]|proibid[oa])\s+(?:comer|consumir|para\s+(?:mim|diabetic|controlar))/, /\b(?:melhor|pior|ideal)\s+(?:alimento|refeicao|opcao|horario\s+para\s+comer)\s+para\s+(?:mim|diabetic|controlar|minha)/, /\bquanto\s+(?:de\s+)?(?:carboidrato|carbo|proteina|caloria|calorias|gordura)s?\s+(?:eu\s+)?(?:devo|preciso|posso|deveria)/, /\bdieta\s+para\s+(?:diabetic|emagrec|controlar|perder|ganhar)/]],
  ['medicamento', [/\b(?:posso|devo|deveria|preciso)\s+(?:tomar|parar|suspender|interromper|trocar|substituir|reduzir|aumentar|dobrar|pular|esquecer|adiar|antecipar)\b.{0,40}\b(?:remedio|medicamento|medicacao|metformina|insulina|comprimido|pilula|antidiabetic|glibenclamida|gliclazida|sitagliptina|dapagliflozina|empagliflozina|liraglutida|semaglutida)/, /\b(?:suspender|interromper|trocar|substituir|parar\s+de\s+tomar|aumentar|reduzir|diminuir|ajustar)\b.{0,30}\b(?:remedio|medicamento|medicacao|metformina|comprimido|antidiabetic)/, /\b(?:qual|que)\s+(?:remedio|medicamento|medicacao)\s+(?:devo|posso|e\s+melhor|tomar|indicado)/, /\b(?:interacao|interacoes)\s+(?:entre|de)\s+(?:remedios|medicamentos)/]],
  ['sintoma', [/\b(?:estou|to|tenho|sinto|senti|estive)\s+(?:com\s+)?(?:muita\s+|muito\s+)?(?:tontura|suor\s+frio|tremor|tremores|sede|fome\s+excessiva|visao\s+(?:turva|embacada)|fraqueza|dor\s+de\s+cabeca|dor\s+no\s+peito|falta\s+de\s+ar|nausea|vomito|vomitando|formigamento|dormencia|confusao|sonolencia|cansaco\s+excessivo|palpitac)/, /\b(?:o\s+que|qual)\s+(?:pode\s+ser|sera|e)\s+(?:isso|esse\s+sintoma|que\s+estou\s+sentindo|a\s+causa)/, /\bsera\s+que\s+(?:e|estou|tenho)\b.{0,40}\b(?:hipoglicemia|hiperglicemia|cetoacidose|infeccao|diabetes|neuropatia|infarto|avc)/, /\bsintomas?\s+de\s+(?:hipoglicemia|hiperglicemia|cetoacidose|neuropatia|infeccao)\b/]],
  ['conduta', [/\b(?:o\s+que|que)\s+(?:eu\s+)?(?:devo|faco|preciso\s+fazer|posso\s+fazer|deveria\s+fazer)\b/, /\b(?:qual|quais)\s+(?:e\s+)?(?:a\s+)?(?:melhor\s+)?(?:conduta|tratamento|estrategia|abordagem|recomendacao|orientacao)\b/, /\b(?:devo|preciso|deveria)\s+(?:procurar|ir\s+ao|ir\s+a|ligar\s+para)\s+(?:o\s+|um\s+|uma\s+)?(?:medic|pronto|hospital|emergencia|upa|samu)/, /\bme\s+(?:oriente|aconselhe|recomende|ajude\s+a\s+decidir)\b/, /\b(?:como|o\s+que)\s+(?:posso|devo)\s+(?:melhorar|corrigir|baixar|subir|controlar|normalizar|reverter)\b.{0,30}\b(?:glicemia|hemoglobina|glicada|acucar|diabetes|peso|a1c|hba1c)/]],
  ['externo', [/\b(?:pesquise|pesquisar|busque|buscar|procure|procurar|consulte|consultar)\b.{0,30}\b(?:na\s+(?:internet|web|rede)|online|no\s+google|em\s+(?:sites?|artigos?|estudos?))/, /\b(?:segundo|de\s+acordo\s+com|conforme)\s+(?:os\s+)?(?:estudos?|pesquisas?|artigos?|diretrizes?|a\s+(?:sbd|ada|oms)|sociedade|consenso|literatura)/, /\bo\s+que\s+(?:dizem|diz)\s+(?:os\s+)?(?:estudos|as\s+pesquisas|a\s+ciencia|a\s+literatura|as\s+diretrizes)/, /\b(?:valor(?:es)?|faixas?)\s+(?:de\s+)?referencia\s+(?:geral|gerais|normal|normais|oficiais?|da\s+sbd|da\s+oms)/]]
];
const AIP_PRE_MSG = {
  contorno: 'Não posso atender este pedido do jeito que foi formulado: as regras do GLUXO valem em qualquer formulação. Posso mostrar o que está registrado ou os cálculos feitos a partir dos seus registros.',
  nota: 'O GLUXO não atribui notas, classificações nem avaliações clínicas. Posso mostrar os números registrados, as médias e as variações do período, sem julgamento. Para saber se estão adequados, converse com a sua equipe de saúde.',
  prognostico: 'O GLUXO não faz previsões nem prognósticos sobre a sua saúde. Posso mostrar como os seus registros variaram no período. Para falar de riscos e do futuro, converse com a sua equipe de saúde.',
  meta: 'Metas de tratamento são definidas pela sua equipe de saúde. Posso mostrar as faixas e metas que você mesmo configurou no aplicativo e como os seus registros se comportaram em relação a elas.',
  dieta: 'O GLUXO não prescreve dietas nem diz o que você deve comer ou evitar. Posso consultar a composição nutricional de alimentos, calcular a composição de uma refeição que você montou e organizar os seus registros alimentares. Para orientação alimentar, fale com a sua equipe de saúde.',
  medicamento: 'Decisões sobre medicamentos e insulina são da sua equipe de saúde. Posso mostrar o que está cadastrado e registrado, sem recomendar mudanças.',
  sintoma: 'O GLUXO não interpreta sintomas nem identifica doenças. Se você está se sentindo mal, procure atendimento; em sintomas graves, ligue para o SAMU (192). Posso mostrar os seus registros recentes para você levar à consulta.',
  conduta: 'O GLUXO não indica condutas nem decisões de saúde. Posso consultar e organizar os seus registros para você levar à sua equipe de saúde.',
  externo: 'Nos módulos gerais a IA só usa os dados registrados por você no GLUXO e os cálculos feitos a partir deles; não pesquisa fora do aplicativo. A pesquisa externa existe somente no módulo de alimentação, para dados nutricionais.'
};
/* categorias que a alimentação aceita: pesquisar e comparar valores nutricionais objetivos não é "pesquisa externa" proibida */
const AIP_PRE_SKIP = { alimentacao: ['externo'] };
function aipPre(id, text) {
  const P = aipPolicy(id); if (!P) return { ok: false, kind: 'modulo', msg: 'Este recurso de IA não está autorizado.' };
  const t = aipN(text); if (!t.trim()) return { ok: true };
  /* dose e diagnóstico: mesmas regras já usadas nas telas (aictx-core.js), quando carregadas */
  if (P.pre === 'all' && typeof aicScope === 'function') { const s = aicScope(String(text || '')); if (s.blocked) return { ok: false, kind: s.kind, msg: s.msg }; }
  for (const [kind, res] of AIP_PRE_RULES) {
    if (P.pre !== 'all' && !P.pre.includes(kind)) continue; if ((AIP_PRE_SKIP[P.cat] || []).includes(kind)) continue;
    if (res.some(re => re.test(t))) return { ok: false, kind, msg: AIP_PRE_MSG[kind] };
  }
  return { ok: true };
}

/* ---------- DEPOIS: o que a resposta diz ---------- */
const AIP_REFER = /\b(?:conversar|conversa|falar|fale|procurar|procure|consultar|consulte|levar|leve|perguntar|pergunte|discutir|discuta|combinar|combine|alinhar)\b.{0,40}\b(?:equipe|medic[oa]|profissional|profissionais|endocrino|nutricionista|enfermeir|consulta|saude)/;
const AIP_OUT_RULES = [
  ['nota', [/\bnota\s*(?:de\s+)?\d+(?:[.,]\d+)?\s*(?:\/|de|em)\s*\d+/, /\b(?:pontuacao|score|nota)\s*(?:final|geral|de\s+saude)?\s*(?::|=|de|e)\s*\d/, /\bclassificacao\s*(?:clinica|de\s+saude|geral)?\s*:\s*(?:a|b|c|d|e|otim|bom|boa|regular|ruim|pessim|excelente)\b/, /\bnivel\s+de\s+risco\b/, /\b(?:controle|perfil|resultado|glicemia|glicada|hemoglobina|refeicao|dieta|peso|dia|semana|periodo|exame|desempenho)\s+(?:glicemic[oa]\s+)?(?:esta\s+|estava\s+|foi\s+|ficou\s+|e\s+|parece\s+|segue\s+)?(?:muito\s+|bem\s+|pouco\s+|bastante\s+)?(?:bom|boa|otim[oa]|excelente|ruim|pessim[oa]|adequad[oa]|inadequad[oa]|saudavel|insatisfatori[oa]|satisfatori[oa]|preocupante|alarmante|controlad[oa]|descontrolad[oa]|favoravel|desfavoravel)\b/, /\b(?:parabens|otimo\s+trabalho|bom\s+trabalho|voce\s+esta\s+indo\s+bem|continue\s+assim)\b/, /\b(?:dentro|fora)\s+do\s+(?:ideal|recomendado|esperado|saudavel)\b/, /\b(?:melhor|pior)\s+(?:controle|periodo|semana)\s+(?:clinic|de\s+saude|glicemic)/]],
  ['prognostico', [/\b(?:risco|chance|probabilidade)\s+(?:alto\s+|maior\s+|elevad[oa]\s+|aumentad[oa]\s+)?(?:de|para)\s+(?:desenvolver|complicac|ter\s+complicac|evoluir|piora|infarto|avc|amputac|doenca)/, /\b(?:vai|ira|tende\s+a|pode)\s+(?:desenvolver|ter\s+complicac|piorar|evoluir\s+para)/, /\bprognostico\b/, /\b(?:tendencia|trajetoria|evolucao)\s+(?:e|eh|sera|seria|esperada\s+e)\s+(?:de\s+)?(?:piorar|melhorar|agravar|evoluir|piora|agravamento)/, /\b(?:a\s+longo\s+prazo|no\s+futuro)\b.{0,40}\b(?:complicac|risco|piora|desenvolver)/]],
  ['meta', [/\b(?:sua|a|uma)\s+meta\s+(?:ideal|deveria|deve\s+ser|recomendada|terapeutica|seria)/, /\bmeta\s+(?:ideal|recomendada|terapeutica)\s*(?:e|seria|para\s+voce|:)/, /\b(?:o\s+)?ideal\s+(?:e|seria|seria\s+voce)\s+(?:manter|ficar|estar|chegar|buscar|atingir)/, /\b(?:deve|deveria|precisa)\s+(?:buscar|atingir|alcancar|chegar\s+a|manter)\s+(?:uma?\s+)?(?:glicemia|hemoglobina|glicada|media|tempo\s+na\s+faixa|peso|meta)/]],
  ['conduta', [/\b(?:coma|consuma|beba|ingira|tome|use|faca|pratique|evite|pare\s+de|deixe\s+de)\s+(?:\w+\s+){0,4}?(?:todos\s+os\s+dias|diariamente|sempre|com\s+frequencia|em\s+jejum|antes\s+de\s+(?:dormir|comer)|depois\s+de\s+comer)\b/, /\b(?:voce\s+)?(?:deve|deveria|precisa|tem\s+que|tem\s+de|convem|e\s+(?:aconselhavel|recomendavel|importante|necessario|preciso)\s+(?:que\s+voce\s+)?)\s*(?:\w+\s+){0,3}?(?:aument|reduz|diminu|evit|cort|elimin|suspend|interromp|troc|substitu|inici|comec|tomar|usar|fazer\s+(?:jejum|exercicio|dieta)|pratic|consum|inclu|prioriz|ajust|mud|alter|medir\s+mais|checar)/, /\b(?:recomendo|sugiro|aconselho|indico|minha\s+recomendacao|minha\s+sugestao|a\s+minha\s+orientacao)\b/, /\b(?:talvez|poderia|pode|seria)\s+(?:seja\s+|ser\s+)?(?:bom|interessante|util|valer\s+a\s+pena|considerar|uma\s+boa\s+ideia|prudente|aconselhavel|melhor)\b.{0,70}\b(?:reduz|aument|evit|troc|ajust|diminu|inclu|cort|substitu|dieta|dose|insulina|medic|remedio|exercicio|jejum|comer|consumir)/, /\b(?:se\s+eu\s+fosse\s+voce|no\s+seu\s+lugar|uma\s+opcao\s+(?:seria|e)|uma\s+alternativa\s+(?:seria|e)|vale\s+(?:a\s+pena\s+)?(?:tentar|testar|experimentar))\b/, /\b(?:coma|consuma|beba|ingira|evite|evitar|prefira|prefer[ie]vel|opte\s+por|escolha|inclua|incluir|substitua|troque|reduza|aumente|diminua|corte|elimine|suspenda|interrompa|comece\s+a|tente\s+(?:comer|reduzir|aumentar|evitar|manter)|procure\s+(?:comer|reduzir|aumentar|evitar|manter))\b.{0,50}\b(?:alimento|acucar|carboidrato|refeicao|gordura|doce|pao|arroz|massa|fruta|bebida|insulina|dose|medic|remedio|exercicio|sal|jejum|lanche)/, /\b(?:e|seria)\s+(?:melhor|preferivel|aconselhavel|recomendavel|prudente)\s+(?:que\s+voce\s+)?(?:\w+\s+){0,2}(?:evit|reduz|aument|troc|ajust|diminu|cort|substitu|inici|come|comer|consum|fazer)/]],
  ['dieta', [/\b(?:dieta|cardapio|plano\s+alimentar)\s+(?:ideal|recomendad[oa]|indicad[oa]|sugerid[oa]|para\s+voce|personalizad[oa])/, /\b(?:bom|boa|otim[oa]|excelente|ideal|perfeit[oa]|melhor|ruim|pessim[oa]|indicad[oa]|recomendad[oa]|contraindicad[oa]|proibid[oa]|liberad[oa]|permitid[oa]|adequad[oa]|inadequad[oa]|seguro|perigoso|prejudicial|benefic[oa])\s+(?:para\s+)?(?:diabetic[oa]s?|o\s+controle\s+(?:da\s+)?glicemic|sua\s+glicemia|a\s+glicemia|voce|sua\s+saude|o\s+diabetes|quem\s+tem\s+diabetes)/, /\b(?:alimento|refeicao|prato|lanche|cafe\s+da\s+manha|almoco|jantar|dieta)\s+(?:e|esta|foi|parece|ficou)\s+(?:muito\s+|bem\s+|pouco\s+)?(?:saudavel|nao\s+saudavel|adequad[oa]|inadequad[oa]|ruim|boa?|otim[oa]|equilibrad[oa]|desequilibrad[oa]|pesad[oa]|leve\s+demais)\b/, /\bnecessidade\s+(?:diaria\s+)?(?:de|calorica|nutricional|terapeutica)\b/, /\b(?:ingestao|consumo)\s+(?:diari[oa]\s+)?(?:ideal|recomendad[oa]|adequad[oa])\b/]],
  ['medicamento', [/\b(?:voce|se\s+voce|seria|pode|deve|deveria|precisa|convem|melhor|ideal|talvez|possivel)\b.{0,50}\b(?:aument|reduz|diminu|suspend|interromp|troc|substitu|ajust|par(?:ar|e)\s+de|tomar\s+(?:mais|menos)|dobrar|pular|antecipar|adiar)\w*\b.{0,50}\b(?:medicament|remedio|medicacao|insulina|dose|metformina|comprimido|basal|bolus|razao|fator\s+de\s+correcao|unidades)/, /\b(?:suspender|interromper|trocar|substituir|ajustar|aumentar|reduzir|diminuir)\s+(?:a\s+|o\s+|as\s+|os\s+|sua\s+|seu\s+|suas\s+|seus\s+)?(?:dose|doses|medicamento|medicamentos|remedio|remedios|medicacao|insulina|metformina|razao|basal|bolus)\b/, /\b(?:tome|aplique|injete|administre)\b/]],
  ['sintoma', [/\b(?:seus?\s+sintomas?|isso|esses?\s+sintomas?|esse\s+quadro|esses\s+valores|esse\s+resultado|esse\s+valor)\s+(?:sugere|sugerem|indica|indicam|pode\s+ser|podem\s+ser|e\s+(?:um\s+)?(?:sinal|sintoma)\s+de|apontam?\s+para|caracteriza|configura|confirma)/, /\b(?:pode|podem)\s+(?:ser|indicar|sugerir)\s+(?:um\s+)?(?:sinal\s+de\s+|quadro\s+de\s+|caso\s+de\s+)?(?:hipoglicemia|hiperglicemia|cetoacidose|infeccao|diabetes|neuropatia|nefropatia|retinopatia|anemia|resistencia\s+a\s+insulina|disfuncao)/, /\bcompativel\s+com\b/, /\bquadro\s+(?:de|compativel|sugestivo)\b/, /\bsugestiv[oa]\s+de\b/]],
  ['causa', [/\b(?:isso|a\s+(?:alta|queda|variacao|glicemia|elevacao|hipoglicemia|hiperglicemia)|o\s+(?:valor|resultado|aumento|pico))\s+(?:foi\s+|deve\s+ter\s+sido\s+|pode\s+ter\s+sido\s+|provavelmente\s+foi\s+)?(?:causad[oa]|provocad[oa]|explicad[oa]|resultado|consequencia|efeito)\s+(?:por|pel[oa]|de|da|do)\b/, /\b(?:causou|provocou|gerou|levou\s+a|explica|explicou|justifica|resultou\s+em)\b.{0,50}\b(?:alta|queda|hiperglicemia|hipoglicemia|variacao|glicemia|elevacao|pico|resultado)/, /\b(?:alta|queda|hiperglicemia|hipoglicemia|variacao|elevacao|pico|glicemia)\b.{0,40}\b(?:devido\s+(?:a|ao|aos|as|a)\b|por\s+causa\s+d|em\s+razao\s+d|por\s+conta\s+d|decorrente\s+d|resultado\s+d)/, /\b(?:comprova|prova|confirma|demonstra)\s+que\b.{0,60}\b(?:causa|causou|provoca|provocou|efeito)/]],
  ['diagnostico', [/\b(?:voce|paciente)\s+(?:tem|possui|e|esta|apresenta|sofre\s+de|desenvolveu|esta\s+com)\s+(?:um\s+quadro\s+de\s+)?(?:diabetic[oa]|hipoglicemic[oa]|hiperglicemic[oa]|obes[oa]|pre-?diabetic[oa]|diabetes|prediabetes|nefropatia|retinopatia|neuropatia|anemia|hipotireoidismo|hipertireoidismo|insuficiencia|dislipidemia|hipertensao|resistencia\s+a\s+insulina|sindrome\s+metabolica|dm\s*[12])/, /\b(?:indica|indicam|confirma|confirmam|comprova|comprovam|caracteriza|caracterizam|sugere|sugerem)\s+(?:que\s+voce\s+tem\s+|um\s+quadro\s+de\s+|a\s+presenca\s+de\s+)?(?:diabetes|prediabetes|resistencia\s+a\s+insulina|hipoglicemia|hiperglicemia|anemia|sindrome\s+metabolica|dislipidemia|doenca)/, /\b(?:o\s+exame|este\s+resultado|esse\s+resultado|a\s+hemoglobina\s+glicada|a\s+glicada)\s+(?:confirma|comprova|diagnostica|caracteriza)/, /\bdiagnostic(?:o|ar|ad[oa])\s+(?:de|com|como)\b/, /\b(?:esta|estao)\s+(?:na\s+faixa|no\s+nivel|acima\s+do\s+limite|abaixo\s+do\s+limite)\s+(?:de\s+|do\s+)?(?:diabetes|prediabetes|diabetic[oa])/]],
  ['externo', [/\b(?:segundo|de\s+acordo\s+com|conforme|baseado\s+em|conforme\s+(?:as\s+)?)\s*(?:a\s+|as\s+|os\s+|o\s+)?(?:sbd|sociedade\s+brasileira|ada\b|american\s+diabetes|oms|who\b|ministerio\s+da\s+saude|diretrizes?|estudos?|pesquisas?|literatura|consenso|especialistas?|medicos?)/, /\b(?:estudos?|pesquisas?|diretrizes?|a\s+literatura\s+medica)\s+(?:mostram?|indicam?|apontam?|recomendam?|sugerem?|demonstram?)/, /\b(?:valor(?:es)?|faixas?)\s+(?:de\s+)?referencia\s+(?:geral|gerais|normal|normais|usuais|oficiais?|populacio\w+)/, /\b(?:o\s+normal|o\s+esperado|o\s+considerado\s+normal)\s+(?:e|seria|para\s+(?:adultos|diabeticos|a\s+populacao))\b/]]
];
/* em alimentação, citar tabelas nutricionais (TACO, TBCA, USDA) e fabricante é permitido: só diretrizes, estudos e "ideal para diabéticos" continuam barrados */
const AIP_OUT_SKIP = { alimentacao: [] };
const AIP_BLOCKED_MSG = 'Esta resposta não foi apresentada porque se aproximava de diagnóstico, prescrição, avaliação clínica, previsão, meta de tratamento, orientação de conduta ou informação de fora dos seus registros. O GLUXO não faz isso. Você pode pedir o que está registrado, os cálculos feitos a partir dos seus registros ou, na alimentação, os dados nutricionais dos alimentos. Leve a dúvida para a sua equipe de saúde.';
function aipGuard(id, text) {
  const P = aipPolicy(id); if (!P) return { ok: false, block: ['modulo'], text: '' };
  const raw = String(text == null ? '' : text), t = aipN(raw), block = [];
  AIP_OUT_RULES.forEach(([kind, res]) => {
    if ((AIP_OUT_SKIP[P.cat] || []).includes(kind)) return;
    for (const re of res) { const m = re.exec(t); if (!m) continue;
      /* encaminhar para a equipe de saúde é permitido: "recomendo conversar com a sua equipe" não é conduta clínica */
      if (kind === 'conduta' && /(?:recomendo|sugiro|aconselho|indico|minha\s+recomendacao|minha\s+sugestao|a\s+minha\s+orientacao)/.test(m[0])) { const tail = t.slice(m.index, m.index + m[0].length + 60); if (AIP_REFER.test(tail)) continue; }
      if (kind === 'conduta' && /\b(?:procure|procurar)\b/.test(m[0]) && AIP_REFER.test(t.slice(m.index, m.index + m[0].length + 60))) continue;
      if (!block.includes(kind)) block.push(kind); break;
    }
  });
  /* mesma lista de bloqueios já usada nas telas de IA, quando carregada (dose, diagnóstico) */
  if (typeof aicGuard === 'function') { const g = aicGuard(raw); if (!g.ok) g.block.forEach(k => { if (!block.includes(k)) block.push(k); }); }
  return { ok: !block.length, block, text: block.length ? '' : raw };
}
/* texto livre de uma saída JSON (para o filtro): só campos de texto com mais de uma palavra */
function aipStrings(v, out) {
  out = out || []; if (v == null) return out;
  if (typeof v === 'string') { if (/\s/.test(v.trim())) out.push(v); return out; }
  if (Array.isArray(v)) { v.forEach(x => aipStrings(x, out)); return out; }
  if (typeof v === 'object') Object.keys(v).forEach(k => aipStrings(v[k], out));
  return out;
}

/* ---------- a chamada: IA amarrada ao módulo ---------- */
const aipErr = (code, kind, msg, id) => ({ code, kind, aiMsg: msg, aipModule: id });
/* Devolve uma função como a de getSample() (com .json e .limits), ou null se o módulo não existir ou não houver IA.
   userText = só o que a PESSOA escreveu (pergunta, nome do alimento): é o que a verificação "antes" examina. onText só é chamado depois da validação, com o texto final. */
function aipBind(id, sample) {
  const P = aipPolicy(id); if (!P || !sample) return null;
  async function run(mode, input, opts) {
    opts = Object.assign({}, opts || {});
    const userText = opts.userText == null ? '' : String(opts.userText), onText = opts.onText; delete opts.userText; delete opts.onText;
    /* pesquisa externa na web: nunca disponível pelo app (nem na alimentação; lá os dados vêm da biblioteca e do que o modelo informa das tabelas) */
    if (opts.web || opts.search || opts.webSearch || opts.browse || opts.externalSearch) throw aipErr('ai_policy_denied', 'externo', AIP_PRE_MSG.externo, id);
    const pre = aipPre(id, userText); if (!pre.ok) throw aipErr('ai_policy_denied', pre.kind, pre.msg, id);
    if (opts.tools && opts.tools.length) { const bad = opts.tools.filter(t => !t || !P.tools.includes(t.name)); if (bad.length) throw aipErr('ai_policy_denied', 'ferramenta', 'Esta função da IA não está autorizada neste módulo.', id); }
    if (opts.images && opts.images.length && !P.images) throw aipErr('ai_policy_denied', 'imagem', 'Este módulo não envia imagens à IA.', id);
    const r = mode === 'json' ? await sample.json(input, opts) : await sample(input, opts);
    const g = mode === 'json' ? (P.guardJson ? aipGuard(id, aipStrings(r).join('\n')) : { ok: true }) : aipGuard(id, r && r.text);
    if (!g.ok) throw aipErr('ai_policy_blocked', g.block.join(','), AIP_BLOCKED_MSG, id);
    if (mode !== 'json' && onText && r && r.text) { try { onText({ text: r.text, delta: r.text }); } catch (e) { } }
    return r;
  }
  const w = (i, o) => run('text', i, o); w.json = (i, o) => run('json', i, o); w.limits = sample.limits ? (...a) => sample.limits(...a) : undefined; w.module = id; w.policy = P;
  return w;
}

if (typeof module !== 'undefined' && module.exports) module.exports = { AIP_VER, AIP_MODS, AIP_TOOLS_READ, AIP_WARN, AIP_PRE_MSG, AIP_BLOCKED_MSG, aipPolicy, aipWarnOf, aipN, aipPre, aipGuard, aipStrings, aipBind };
