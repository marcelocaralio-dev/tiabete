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
- Permissões `POST_NOTIFICATIONS` e `SCHEDULE_EXACT_ALARM`; não há solicitação de `USE_EXACT_ALARM`.
- Build público separado do build oficial, com verificação automatizada de símbolos e textos proibidos.

### Correção aplicada nesta etapa
O app público agora exibe em **Mais → Sobre o GLUXO → Avisos importantes** a declaração de que não é dispositivo médico, não diagnostica/trata/cura/previne condições e não substitui profissionais de saúde. O texto também alerta para não usar estimativas/registros para decidir ou alterar doses.

### Bloqueadores identificados
1. **Recursos automáticos de hipoglicemia ainda aparecem no código público.** `src/publico-neutro.js` contém classificação por níveis, banner automático, estado de episódio e tela de orientação/emergência; `src/hypoepisode.js` mantém bolha e acompanhamento automático. Isso conflita com o escopo público previamente definido (sem identificação/alertas clínicos automáticos). A etapa não pode ser considerada pronta para publicação até remover ou neutralizar esses caminhos e provar no APK/PWA que não são acessíveis.
2. **Publicação das páginas do Worker não foi validada no ambiente real.** A política e o recurso externo de exclusão existem no código, mas ainda é necessário confirmar que `/privacidade` e `/excluir-conta` estão ativos, acessíveis sem login e funcionam com uma conta Google de teste. Não fazer deploy nesta etapa sem autorização específica.
3. **Data Safety ainda precisa ser preenchido no Play Console.** O formulário deve refletir os dados transmitidos pelo app e seus serviços opcionais, não apenas os dados armazenados no servidor do GLUXO.
4. **Health apps declaration é obrigatória.** O GLUXO deve declarar pelo menos gerenciamento de doenças/condições (diabetes) e gerenciamento de medicamentos/tratamento, se mantidos lembretes. A seleção final é feita no Play Console.
5. **Permissão de alarme exato precisa de justificativa funcional.** `SCHEDULE_EXACT_ALARM` é usada para lembretes escolhidos pelo usuário. Manter somente se o recurso realmente precisar de horário preciso e explicar a finalidade; não migrar para `USE_EXACT_ALARM`, que é restrita.
6. **Testes de exclusão Android e D1 real continuam pendentes**, assim como o teste da página web externa e o fluxo completo de conta Google em aparelho físico.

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
| Perguntas, registros consultados e exames enviados à IA, quando configurada | Provedor de IA escolhido pelo usuário | funcionalidade de IA, processamento sob solicitação |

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

- `tests/google-play-conformidade.js`: verifica presença do aviso na experiência pública, política de privacidade, contato e permissões Android.
- Workflow `.github/workflows/etapa4-google-play.yml`: instala dependências, executa testes mínimos de privacidade/exclusão, gera o bundle público e executa verificações direcionadas. Não roda regressão completa nem publica artefatos.

## Fora do escopo / não executado

- Nenhum deploy do Worker, migração D1 remota, publicação na Play Store ou envio de dados reais.
- Nenhuma alteração na branch `main`.
- Nenhuma afirmação de aprovação pela Google Play ou de classificação regulatória como não dispositivo médico.
- Testes físicos Android e testes reais com Google/D1 continuam necessários.
