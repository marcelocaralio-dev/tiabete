# Política de privacidade do GLUXO

**Resumo: o GLUXO não coleta, não envia e não vende nenhum dado seu.**

## Onde ficam os dados
Medições, insulina, exames, alimentos, preferências e demais informações ficam **apenas no armazenamento local do seu aparelho** (banco de dados do app). Não existe conta, servidor do projeto, análise de uso, rastreadores ou anúncios.

## O que o app não faz
- Não usa a internet para enviar seus dados.
- Não pede nem guarda sua localização.
- Não pede acesso a contatos, câmera ou microfone.
- O backup automático do Android/Google está **desativado** para o app, para que dados de saúde não saiam do aparelho sem você decidir.

## Permissões
- **Notificações:** só para lembretes e avisos que você ativar em Mais → Alertas e notificações.
- **Compartilhar arquivos:** quando você exporta backup, PDF, Excel ou CSV, o Android abre a tela de compartilhamento e **você** escolhe o destino.

## Seus arquivos de backup
Os arquivos que você exporta contêm seus dados de saúde sem criptografia. Guarde-os em local seguro e pense antes de enviá-los a terceiros ou a serviços na nuvem.

## Apagar tudo
Desinstalar o app ou limpar os dados dele nas configurações do Android remove todas as informações do aparelho. Backups exportados por você continuam existindo onde foram salvos.

## Crianças
O app não tem recursos voltados a crianças nem coleta dados. Responsáveis devem acompanhar o uso e o tratamento com a equipe de saúde.

## Mudanças
Alterações nesta política aparecem neste arquivo, com a data da versão. Última atualização: novembro de 2026.


## Recursos opcionais (desligados até você configurar)

**IA com chave própria (Mais → Inteligência artificial).** Quando você usa a análise de exames, as perguntas sobre os registros ou o cálculo de carboidratos, o conteúdo necessário é enviado **direto do aparelho ao provedor que você escolheu** (Anthropic, OpenAI, Google, OpenRouter ou outro). O GLUXO não tem servidor e não recebe esses dados. Nada é enviado antes de você marcar a ciência sobre o envio e testar a conexão.

- **O que pode ser enviado, e só quando você usa o recurso:** a sua pergunta e os registros que a IA consultar para respondê-la (glicemias, insulina anotada, etiquetas, observações); o texto ou a foto do exame; os nomes e as quantidades dos alimentos que você pede para estimar.
- **O que é retirado antes do envio:** do texto de exames saem CPF, e-mail, telefone, CEP e o conteúdo de campos como nome, nascimento, RG, endereço, convênio e prontuário. Nas observações e eventos enviados, saem CPF, e-mail e telefone. Fotos de exame perdem a localização e os dados da câmera (ficam só os pixels e a orientação). O texto digitado em observações e a imagem em si seguem como você os escreveu ou fotografou: não escreva nem fotografe o que não quer enviar.
- **O que não é enviado:** a lista completa dos seus alimentos cadastrados, o perfil (nome, foto, tipo de diabetes), relatórios e cópias de segurança.
- **Política do provedor:** depois do envio, o tratamento dos dados segue a política da empresa escolhida. Cada provedor tem a sua; em planos gratuitos alguns usam o conteúdo para melhorar produtos.
- **A chave:** fica cifrada no aparelho (WebCrypto, chave não exportável), **não entra em cópias de segurança** (arquivo, Google Drive ou relatórios) e nunca aparece em mensagens de erro. A restauração de uma cópia não altera a chave nem a configuração da IA. Só são aceitos endereços https://, sem senha ou parâmetros no endereço.
- **Remover:** Mais → Inteligência artificial → Desconectar IA apaga chave, provedor, modelo e ciência. "Apagar tudo" e "Esqueci o PIN" também apagam a chave e a configuração da IA.

**Backup no Google Drive (Mais → Backup e dados).** Login Google (OAuth com PKCE) com a permissão `drive.file`: o app só acessa os arquivos que criou, na pasta "GLUXO Backups" do **seu** Drive. O token fica cifrado no aparelho. Nada é enviado sem você conectar a conta; o backup automático só roda se você ligar.

## Licença e teste gratuito (0.34.0)
Para conceder o teste de 14 dias uma única vez por aparelho (com ou sem conta Google), o servidor de licença guarda: um identificador aleatório da instalação, o hash de um segredo aleatório, as datas UTC de início e fim do teste e um **identificador pseudonimizado do aparelho**.

- **Como é feito:** o app lê o `ANDROID_ID` pela API oficial do Android e o envia por HTTPS. No servidor ele é transformado em HMAC-SHA256 com um segredo que só o servidor conhece, e o valor original é descartado: não é gravado no banco, em logs, em mensagens de erro nem devolvido ao app. O app também não o guarda nem o mostra.
- **Para que serve:** somente reconhecer que este aparelho já recebeu o teste (prevenção a abuso). Não é senha, não autentica ninguém e não é usado para publicidade, rastreamento ou perfil.
- **Base legal (LGPD, art. 7º, IX):** legítimo interesse do desenvolvedor em evitar o uso repetido do teste gratuito, com coleta mínima e pseudonimização. O texto da política deve ser conferido por quem responde pelo app.
- **O que não é coletado:** MAC, IMEI, número de série, e-mail (sem login), localização e qualquer dado de saúde. Os dados de saúde nunca saem do aparelho, a não ser pelas cópias que você pede.
- **Limites:** o `ANDROID_ID` muda após restauração de fábrica, em outro perfil de usuário no mesmo aparelho e se a chave de assinatura do APK mudar. Quem muda de aparelho recebe um novo identificador.
- **Retenção:** o registro do aparelho é mantido enquanto o serviço existir, porque apagá-lo reabriria o teste. Para pedir a exclusão, fale com o desenvolvedor (Marcelo Gomes Chaves).
Detalhes técnicos em `docs/PROTECAO-TESTE-ANDROID-ID.md`.
