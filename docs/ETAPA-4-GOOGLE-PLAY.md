# GLUXO | Etapa 4: conformidade Google Play

**Base:** `etapa1-privacidade-exclusao`, commit integrado da Etapa 3 `11df7f0f92b60aade498e51dfe67117b0b09c7a1`.
**Branch de trabalho:** `etapa4-google-play-conformidade`.
**Objetivo:** preparar evidências técnicas e documentais para a distribuição, sem publicar nem alterar `main`.

## Resultado inicial da auditoria

### Itens implementados no código
- Política de privacidade versionada em `PRIVACY.md`, publicada pelo Worker em `/privacidade`.
- Recurso de exclusão dentro do app e página externa `/excluir-conta`.
- Link e contato de privacidade integrados à experiência do app.
- Exclusão de backup automático Android por `allowBackup=false`.
- Permissões do manifesto auditadas (tabela abaixo); não há solicitação de `USE_EXACT_ALARM`.
- Build público separado do build oficial, com verificação automatizada de símbolos e textos proibidos.

### Correção aplicada nesta etapa
O app público agora exibe em **Mais → Sobre o GLUXO → Avisos importantes** a declaração de que não é dispositivo médico, não diagnostica/trata/cura/previne condições e não substitui profissionais de saúde. O texto também alerta para não usar estimativas/registros para decidir ou alterar doses.

### Bloqueadores identificados
1. **Recursos clínicos automáticos de hipoglicemia: removidos do build público (ver seções abaixo); faltam a validação em APK real e a confirmação dos itens descritivos.**
2. **Publicação das páginas do Worker não foi validada no ambiente real.** A política e o recurso externo de exclusão existem no código, mas ainda é necessário confirmar que `/privacidade` e `/excluir-conta` estão ativos, acessíveis sem login e funcionam com uma conta Google de teste. Não fazer deploy nesta etapa sem autorização específica.
3. **Data Safety ainda precisa ser preenchido no Play Console.** O formulário deve refletir os dados transmitidos pelo app e seus serviços opcionais, não apenas os dados armazenados no servidor do GLUXO.
4. **Health apps declaration é obrigatória.** O GLUXO deve declarar pelo menos gerenciamento de doenças/condições (diabetes) e gerenciamento de medicamentos/tratamento, se mantidos lembretes. A seleção final é feita no Play Console.
5. **Permissão de alarme exato precisa de justificativa funcional.** `SCHEDULE_EXACT_ALARM` é usada para lembretes escolhidos pelo usuário. Manter somente se o recurso realmente precisar de horário preciso e explicar a finalidade; não migrar para `USE_EXACT_ALARM`, que é restrita.
6. **Testes de exclusão Android e D1 real continuam pendentes**, assim como o teste da página web externa e o fluxo completo de conta Google em aparelho físico.

## Remoção dos recursos clínicos automáticos do build público

**Causa técnica.** O build público apenas escondia partes da interface: o motor automático (`src/hypoepisode.js`, `src/hypoepisode-core.js`, o bloco de hipoglicemia de `src/extras.js`, `hypoClass/hypoEpisode/hypoStamp/hypoEpisodes` de `src/logic.js`, saudação automática de `src/saudacao.js` e alerta ao vivo de `src/glucoform.js`) continuava no bundle e executava por eventos, temporizador (`setInterval`), inicialização (`heBoot`) e a cada glicemia salva.

**O que foi feito (somente build público).** Pelos mecanismos já existentes (`config/build-publico.json`, marcadores `@clinico`/`@publico`):
- excluídos do pacote: `hypoepisode.js`, `hypoepisode-core.js`, `saudacao.js`, `glucoform.js`;
- removidos por marcador: todo o bloco de alerta/protocolo/bolha/cronômetro/som/relógio de hipoglicemia e o `hyperBanner` (`extras.js`); definições `hypoClass/hypoEpisode/hypoStamp/hypoEpisodes` (`logic.js`); chamadas em `app.js`, `init.js`, `alertcenter.js`, `contexto.js`, `histcal.js`, `analise-core.js`, `contexto-core.js`, `inicio-core.js`, `metricas.js`, `relatorios-core.js`, `relatorios.js`; a seção "Alertas de segurança" de `central-alertas.js`;
- removidos os stubs clínicos de `src/publico-neutro.js` (níveis 1/2/3, banner, vigia, folha) e o temporizador de `src/publico-neutro-final.js` (só era acessível pelo protocolo removido);
- faixas passaram a ser descritivas e numéricas ("Abaixo de 54 mg/dL", "Entre 54 e 69 mg/dL"), e as marcações manuais viram "Anotação minha: …" (sem "nível 1/2/3");
- o build oficial não mudou: o bundle oficial, sem marcadores, tem o mesmo hash de antes das alterações.

**Preservado.** Registro manual de glicemia, histórico e visualização passiva, alimentos, lembretes configurados pelo usuário, notificações não clínicas, dados históricos (nenhuma migração/exclusão) e o aviso "não é dispositivo médico" em Sobre.

## Conclusão da Etapa 4: versão descritiva do build público

Vale para o app distribuído (os APKs Oficial e TESTE usam o bundle público). O build de desenvolvimento sem `GLUXO_PUBLICO` não mudou.

### Removido do build público
Módulos fora do pacote ou trechos marcados, sem rota, botão ou função chamável:
- Análise e gráficos interpretativos, Central de Métricas, Relatórios personalizados, Descobertas, Correlação, Recorrência, Comparação de períodos, refeição × glicemia, Padrões e inteligência contextual;
- agrupamento e detecção de episódios, padrões por horário/dia/contexto e acontecimentos automáticos no Início (ficam só os de HbA1c cadastrada);
- conquistas e recompensas ligadas a valores de glicemia;
- leitura, resumo, nota e comparação de exames por IA, perguntas à IA sobre os registros e análise de telas por IA;
- alertas personalizados disparados por valor de glicemia (regras antigas continuam gravadas, sem disparar);
- planilhas "Hipoglicemia"/"Hiperglicemia", faixas horárias no Excel e dia típico, média por horário e tabelas de episódios no PDF;
- nota 0–10, comparação automática e textos gerados no PDF "Resumo para a consulta" (agora só os itens cadastrados do último exame, com a referência do laudo);
- orientação terapêutica nos textos.

A classificação por cores e faixas (glicemia, indicadores e HbA1c) **permanece** na versão pública, sem alteração, por decisão do responsável.

### Preservado
Registro manual de glicemia e insulina, histórico, datas, horários e contextos; resumo descritivo (contagem, dias com registro, média, desvio-padrão, menor, maior e contagem por faixa numérica); HbA1c e exames cadastrados manualmente com a referência informada; esquemas de tratamento; alimentos e refeições (IA só para dados nutricionais); lembretes do usuário; PDF, Excel, CSV, cópia e Drive; conquista "Constância de registro" (dias seguidos com qualquer medição). Dados antigos de recursos removidos continuam no aparelho e entram na cópia e restauração.

### Contagens abaixo de 70 mg/dL: decisão técnica
Permanecem apenas como contagem e percentual sobre os valores registrados, com o limite numérico no rótulo ("Abaixo de 70 mg/dL"). Não agrupam medições, não buscam horários ou causas, não geram cor de julgamento, alerta, mensagem ou recomendação.

## HbA1c: laboratorial e estimada (build público)

| Local | Laboratorial | Estimada |
|---|---|---|
| Início (cartão e detalhes), indicador | valor em destaque e data do exame | identificada, "não é exame" |
| Menu lateral | valor em destaque e data | "HbA1c estimada" |
| Tela Hemoglobina glicada | cartão principal, histórico e gráfico | resumo visível e seção própria |
| PDF, resumo para consulta, Excel, texto compartilhado | "HbA1c laboratorial" | identificada como calculada pelos registros (no Excel, planilha própria) |

O resultado laboratorial é o de data de realização mais recente. Sem exame, o app informa que não há resultado laboratorial disponível. A fórmula e os critérios da estimativa não mudaram. O build sem `GLUXO_PUBLICO` não foi alterado.

## Comparação entre exames

Estrutura visual preservada; dados gravados não são alterados.

- **Dentro/Abaixo/Acima:** comparação matemática do resultado numérico com os limites mínimo e máximo cadastrados naquele resultado (limites incluídos em "Dentro"). Não usa faixas do aplicativo. Sem valor numérico ou sem limite numérico, aparece sem classificação, mesmo que exista referência em texto ou situação antiga preenchida por leitura de IA (essa situação não vem comprovadamente do laboratório).
- **Δ anterior e Δ primeiro:** diferença e percentual entre resultados de mesma unidade, identificados como "variação numérica".
- Os limites podem ter sido digitados pelo usuário ou transcritos do laudo por leitura de IA em versões completas; convém conferir com o laudo.

### Observações de laudos importados (decisão do responsável)
Em todo exame que não é registro manual, as observações dos itens não são exibidas (histórico, comparação, detalhes, formulário de edição, PDF, Excel e compartilhamento), porque podem conter interpretação gerada por IA. O dado continua gravado e entra na cópia de segurança; editar o resultado não o altera. Registros manuais não mudam. A pesquisa interna ainda considera o texto gravado para localizar o exame, sem exibi-lo.

### Limitações conhecidas
- O CSS e algumas chaves de dados do código removido continuam no pacote, sem função que as execute.
- Textos com a palavra "hipoglicemia" ainda existem no código em nomes de marcações do próprio usuário, chaves de busca e trechos não exibidos.
- A verificação de texto visível cobre as rotas principais com seções abertas; não cobre todos os diálogos.
- O PDF foi testado com jsPDF instalado do npm, porque o CDN é bloqueado no ambiente de teste.
- Nada foi testado em aparelho físico.

## Permissões Android (manifesto gerado)

Nenhuma foi removida: todas têm uso no build público.

| Permissão | Finalidade e funcionalidade | Indispensável / removível | Justificativa |
|---|---|---|---|
| INTERNET | login, licença, sincronização, Drive, catálogo, IA, PDF (cdnjs) | indispensável para esses recursos | vem do modelo do Capacitor |
| POST_NOTIFICATIONS | lembretes do usuário | indispensável no Android 13+ | pedida em tempo de execução |
| RECEIVE_BOOT_COMPLETED | reagendar lembretes após reiniciar | necessária | também declarada pelo plugin de notificações |
| SCHEDULE_EXACT_ALARM | lembretes de medição e insulina no horário escolhido | removível só com perda de pontualidade; mantida | negada por padrão no Android 14+; o usuário concede; sem ela o lembrete pode atrasar |
| WAKE_LOCK (do plugin, no manifesto mesclado) | entregar a notificação agendada | necessária | declarada por `@capacitor/local-notifications` |
| USE_BIOMETRIC (e USE_FINGERPRINT, da biblioteca AndroidX) | bloqueio do app por digital ou rosto | removível apenas sem o recurso | a biometria não sai do aparelho |
| VIBRATE | resposta tátil e vibração de avisos | removível com perda do recurso | permissão normal |

Não há permissões de câmera, localização, armazenamento, contatos ou microfone declaradas. O manifesto mesclado final do AAB deve ser conferido no build do CI ou no Play Console.

## Dados: coleta, armazenamento, compartilhamento e exclusão

| Dado | Armazenado | Enviado / compartilhado | Exclusão |
|---|---|---|---|
| Glicemias, insulina, exames, HbA1c, refeições, tratamento, lembretes, observações | aparelho | Drive e arquivos, só por ação/configuração do usuário | apagar no app, limpar dados ou desinstalar |
| Conta (identificador Google, e-mail, nome) | Worker/D1 | Google (login), Cloudflare | Excluir conta |
| Perfil, preferências, biblioteca de alimentos | aparelho e D1 (sincronização automática com conta) | entre aparelhos do usuário | Excluir conta |
| Identificadores de instalação/aparelho, ANDROID_ID (guardado como HMAC), modelo, eventos | D1 | Cloudflare | parte sai na exclusão; marcadores antifraude e de exclusão ficam |
| Pedidos e pagamentos | D1 e Mercado Pago | Mercado Pago | pedidos pagos são mantidos por obrigação legal |
| Endereço IP | limite de abuso (24 h) e registros da Cloudflare | Cloudflare | expira |
| Cópias de segurança | Drive do usuário (`drive.file`) | Google | o usuário apaga no Drive; excluir a conta não apaga |
| Alimento (texto ou foto) para IA | não guardado pelo GLUXO no servidor | provedor escolhido pelo usuário | conforme o provedor |

Não há bibliotecas de anúncios ou rastreamento nas dependências. Detalhes em `PRIVACY.md`.

## Pendências externas
- Publicar o Worker com a política atualizada (`/privacidade`) e validar `/excluir-conta`.
- Preencher e enviar Data Safety, Health apps declaration, declaração de funcionalidades e ficha da loja.
- Testar em aparelho físico: instalação, lembretes com e sem alarme exato, reinício, biometria, login, Drive, exclusão, PDF/Excel.
- Testar exclusão com D1 real.
- Confirmar o preenchimento do Data Safety e a avaliação regulatória (responsável do app).

## Matriz preliminar do Data Safety

Esta matriz é um rascunho baseado na política de privacidade e no fluxo de código. Deve ser conferida contra o APK final e os serviços externos antes de enviar ao Play Console.

| Dados transmitidos | Destino | Finalidade provável a declarar |
|---|---|---|
| Nome, e-mail e identificador Google | Worker GLUXO / Google OAuth | gerenciamento da conta, autenticação e suporte |
| Dados opcionais do perfil (foto, nascimento, sexo, altura, peso e histórico) | Worker GLUXO | sincronização entre aparelhos |
| Preferências e biblioteca pessoal de alimentos | Worker GLUXO | sincronização e funcionalidade do app |
| Identificadores aleatórios de instalação/aparelho, modelo e eventos técnicos | Worker GLUXO | licenciamento, limite de aparelhos, prevenção a fraude e segurança |
| Dados de pedidos, valores e identificadores de pagamento | Worker GLUXO / Mercado Pago | processamento e suporte a compras |
| Endereço IP | Cloudflare / Worker | entrega do serviço, segurança e prevenção a abuso |
| Backup com dados pessoais e de saúde, quando solicitado/ativado | Google Drive do usuário | backup e restauração, iniciado pelo usuário |
| Nome/descrição ou foto de alimento e nomes da biblioteca, quando a IA é configurada | Provedor de IA escolhido pelo usuário | preenchimento de dados nutricionais, sob solicitação |

**Importante:** registros clínicos locais não devem ser marcados como coletados pelo servidor GLUXO quando não saem do aparelho. Porém, cópias enviadas ao Drive e dados enviados a provedores de IA são transmissões para terceiros e precisam ser avaliados no Data Safety, inclusive SDKs/WebViews e processamento opcional.

## Declaração de saúde no Play Console

A classificação esperada, sujeita à confirmação do conteúdo do build final:
- **Diseases and Conditions Management:** gerenciamento/registro de diabetes e glicemias.
- **Medication and Treatment Management:** organização de tratamento e lembretes configurados pelo usuário.
- **Nutrition and Weight Management:** avaliar se os recursos de alimentação e perfil de peso estão presentes na versão distribuída.
- **Medical Device Apps:** não selecionar como dispositivo médico apenas por ser um app de saúde; a classificação depende da finalidade pretendida e da regulamentação aplicável. Não é possível certificar a situação regulatória apenas por inspeção de código.

## Texto obrigatório na descrição da loja

A descrição deve incluir, de forma clara, o aviso de que o GLUXO não é dispositivo médico, não diagnostica/trata/cura/previne condições médicas e que o usuário deve consultar um profissional de saúde para orientações médicas, diagnóstico ou tratamento.

Uma proposta de texto está em `docs/GOOGLE-PLAY-FICHA.md`. Ela só deve ser publicada depois de corrigidos os bloqueadores acima e de conferir o build final.

## Validações automatizadas desta etapa

- `tests/oficial-igual.js`: bundle sem `GLUXO_PUBLICO` idêntico ao da branch-base. Normaliza somente: linhas que contêm apenas marcadores `@clinico`/`@publico`, os próprios marcadores e a data/hora do build.
- `tests/publico-descritivo.js`: registro manual, histórico, ausência de rotas e funções interpretativas, textos visíveis, conquista, Excel, PDF e abertura sem erro.
- `publico-simbolos`, `publico-temporizador`, `publico-ea1c`, `publico-hipo`, `publico-est90`, `publico-alimentos`, `publico-ia-backup`, `publico-exclusao`, `publico-hba1c`, `publico-exames`, `test13`, `test14`, `google-play-conformidade`.
- Não houve regressão completa nem geração de APK nesta etapa.

## Fora do escopo / não executado

- Nenhum deploy do Worker, migração D1 remota, publicação na Play Store ou envio de dados reais.
- Nenhuma alteração na branch `main`.
- Nenhuma afirmação de aprovação pela Google Play ou de classificação regulatória como não dispositivo médico.
- Testes físicos Android e testes reais com Google/D1 continuam necessários.
