# GLUXO Registro | Texto preliminar para Google Play

> Rascunho sujeito à validação do APK final. Os recursos clínicos automáticos de hipoglicemia foram removidos da lógica do build público (ver `docs/ETAPA-4-GOOGLE-PLAY.md`); a descrição deve continuar a não prometer alertas, diagnóstico ou orientação clínica.

## Nome
GLUXO Registro

## Descrição curta
Registre glicemias e organize seu histórico pessoal de acompanhamento do diabetes.

## Descrição completa
O GLUXO Registro ajuda você a registrar manualmente medições de glicemia e organizar informações pessoais relacionadas ao acompanhamento do diabetes.

Recursos:
- Registro e consulta do histórico de glicemias.
- Resumo descritivo dos registros (contagem, média, menor e maior valor).
- Organização de exames e informações pessoais, com comparação numérica entre resultados cadastrados.
- Hemoglobina glicada: resultado do último exame laboratorial registrado e, separadamente, uma estimativa calculada a partir dos registros (não é exame).
- Faixas numéricas de glicemia e de HbA1c identificadas por cores, como apoio visual ao registro.
- Registro de refeições e consulta de informações nutricionais.
- Lembretes configurados pelo próprio usuário.
- Exportação e cópia de segurança, quando escolhidas pelo usuário.
- Recursos opcionais de conta e sincronização de perfil, preferências e biblioteca de alimentos.

Os registros clínicos principais são armazenados localmente no aparelho. Recursos opcionais, como backup no Google Drive, sincronização de perfil e preenchimento de dados de alimentos por inteligência artificial com provedor escolhido pelo usuário, podem transmitir os dados necessários a esses serviços. Consulte a Política de Privacidade para conhecer os detalhes.

**Aviso importante:** O GLUXO Registro não é um dispositivo médico e não diagnostica, trata, cura ou previne qualquer condição médica. O aplicativo não substitui orientação, diagnóstico ou tratamento por profissional de saúde. Não use estimativas ou registros do aplicativo para decidir ou alterar doses de medicamentos ou insulina. Para orientações médicas, diagnóstico ou tratamento, consulte um profissional de saúde.

## Observação de publicação
Não publicar esta descrição antes de:
1. Confirmar, no APK/AAB final, que a identificação e os alertas automáticos de hipoglicemia continuam ausentes (removidos do código público nesta etapa; falta validação em aparelho).
2. Conferir que a descrição corresponde exatamente ao APK/AAB submetido.
3. Confirmar as URLs públicas de privacidade e exclusão de conta.
4. Preencher Data Safety e Health apps declaration com base no build final e nos serviços opcionais efetivamente ativos.

## Declaração de funcionalidades (rascunho, não enviado)

- **Finalidade:** diário pessoal para registrar e organizar glicemias, insulina, exames, alimentos, tratamento e lembretes de quem acompanha o diabetes. Exibe faixas por cores, compara a HbA1c com a meta definida pelo usuário e calcula uma HbA1c estimada, identificada como tal. Não diagnostica, não calcula doses e não recomenda tratamento.
- **Categorias de saúde a confirmar:** gerenciamento de doenças (diabetes), medicamentos e tratamento (lembretes), nutrição e peso (alimentos e perfil).
- **Alarme exato:** lembretes escolhidos pelo usuário para medir a glicemia ou aplicar insulina em horário definido por ele.
- **Armazenamento e sincronização:** registros de saúde no aparelho; com conta Google, perfil, preferências e alimentos sincronizam pelo servidor do GLUXO; Drive é opcional e iniciado pelo usuário.

**Depende de confirmação do responsável:** categoria da loja, público-alvo e idade, países de distribuição, classificação de conteúdo, prazos de retenção de registros financeiros, respostas finais do Data Safety (incluindo se o envio à IA e ao Drive conta como compartilhamento) e a situação regulatória.
