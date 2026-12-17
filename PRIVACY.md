# Política de privacidade do GLUXO

Aplicativo: **GLUXO** (controle de glicemia). Responsável: Marcelo Gomes Chaves. Última atualização: 17 de dezembro de 2026.

**Resumo:** os registros de saúde (glicemias, insulina, exames, refeições e tratamento) ficam no seu aparelho. Existe um servidor do GLUXO, que recebe dados de conta, licença, teste gratuito, perfil, preferências e a sua biblioteca de alimentos, conforme descrito abaixo. Não há anúncios nem rastreadores de publicidade, e não vendemos dados.

## 1. O que fica só no aparelho
Medições de glicemia, aplicações de insulina, exames, HbA1c, refeições, tratamento, razões, lembretes e alertas, eventos e observações, tipo de diabetes, equipe de saúde, PIN e chave de IA. Esses dados não são enviados ao servidor do GLUXO. Eles só saem do aparelho quando você usa o Google Drive ou exporta/compartilha um arquivo (itens 5 e 7). A IA recebe apenas o que o item 6 descreve. O backup automático do Android está desativado para o app.

## 2. O que o servidor do GLUXO recebe
O servidor roda na Cloudflare (Workers e banco D1).

### Ao entrar com Google (opcional)
| Dado | Para que serve |
|---|---|
| Identificador da conta Google, e-mail e nome | criar a conta e autenticar |
| Identificador aleatório do aparelho, modelo do aparelho e datas de uso | limite de 2 aparelhos |
| Início do teste, licença, preço pago, pedidos e identificadores de pagamento | licenciamento |
| Eventos técnicos (aparelho adicionado ou removido, pedido, licença) | segurança e suporte |
| Perfil: nome, foto, data de nascimento, sexo, altura, peso e histórico de peso (só o que você preencher) | sincronizar entre seus aparelhos |
| Preferências de aparência e de organização das telas | sincronizar entre seus aparelhos |
| Biblioteca de alimentos: nomes, valores nutricionais e marcações (favorito, refeição) | sincronizar entre seus aparelhos |
| Chave pública de assinatura de cada aparelho (a privada nunca sai dele) | comprovar que cada envio e cada cópia vêm de um aparelho autorizado da conta |

Com a conta conectada, a sincronização de perfil, preferências e alimentos é **automática**. Para não usar, continue sem conta. O servidor guarda até 8 versões anteriores de cada item do perfil, para não perder edições feitas em dois aparelhos.

### Com ou sem conta (teste gratuito de 14 dias)
Identificador aleatório da instalação, hash de um segredo aleatório, datas do teste e um identificador pseudonimizado do aparelho: o app lê o `ANDROID_ID`, envia por HTTPS, e o servidor o transforma em HMAC-SHA256 e descarta o valor original. Serve somente para não conceder o teste mais de uma vez no mesmo aparelho. Para não conceder de novo à mesma conta Google depois de uma exclusão, veja o marcador de exclusão (item 8).

### Dados técnicos de conexão
Como em qualquer acesso pela internet, o servidor e a Cloudflare recebem o endereço IP. Ele é usado para limitar abusos (registros removidos após 24 horas, nas requisições seguintes) e pode constar nos registros técnicos da Cloudflare. O app também baixa do servidor o catálogo público de alimentos.

## 3. Como funcionam o login, a licença e a sincronização
- **Login:** feito na página do Google. O servidor confere a assinatura do Google e não recebe a sua senha.
- **Licença:** o servidor decide o direito ao Premium e o app guarda um comprovante assinado, que vale por um período sem internet.
- **Sincronização:** depende da conta Google e de conexão.
- **Sair da conta Google:** depois da confirmação, o app encerra a sessão deste aparelho, tenta revogar a sessão do aparelho no servidor (a solicitação depende de conexão e não tem confirmação garantida) e apaga os dados armazenados no app neste aparelho, inclusive a chave privada de assinatura. A chave pública já registrada no servidor não é apagada pelo logout: permanece associada à conta/aparelho até a remoção do aparelho ou a exclusão da conta. **Sair não exclui** a conta nem os dados sincronizados que continuam no servidor. As cópias já salvas no Google Drive também não são apagadas. Para excluir a conta e os dados definidos no item 8, use **Excluir conta**.

Sem internet e sem conta, o registro e a consulta dos seus dados continuam funcionando.

## 4. Pagamento
A compra da licença é feita no **Mercado Pago**, que coleta os dados de pagamento na própria página. O servidor envia o valor, a descrição e o número do pedido, e guarda a situação e os identificadores do pagamento. O GLUXO não armazena dados de cartão.

## 5. Google Drive (opcional)
O login pede `openid`, `email`, `profile` e `drive.file` (o app só acessa arquivos que ele mesmo criou). As cópias vão do aparelho direto para o **seu** Drive, na pasta "GLUXO Backups", e podem conter dados de saúde. A cópia só é enviada quando você pede ou liga o backup automático.

## 6. Inteligência artificial (opcional, com a sua chave)
Desligada até você configurar. No app distribuído, a IA serve **somente para preencher dados nutricionais de alimentos**: o app não lê nem interpreta exames e não analisa os seus registros de saúde com IA. O nome ou a descrição do alimento, ou a foto que você escolher (do alimento ou do rótulo), vai **direto do aparelho ao provedor que você escolher** (Anthropic, OpenAI, Google, OpenRouter, Mistral, Groq ou outro endereço https), sem passar pelo servidor do GLUXO. Junto podem ir nomes de alimentos da sua biblioteca, para ajudar o reconhecimento. As fotos seguem sem localização e sem dados da câmera. O provedor trata os dados conforme a política dele.

## 7. Outros serviços
- **cdnjs (Cloudflare):** as bibliotecas de PDF são baixadas só quando você gera um PDF.
- **Compartilhamento:** quando você exporta backup, PDF, Excel ou CSV, ou compartilha um relatório ou texto, você escolhe o destino (por exemplo, o WhatsApp).

Cloudflare, Google, Mercado Pago e os provedores de IA podem processar dados fora do Brasil.

## 8. Excluir a conta
- **No app:** Mais → Perfil → Conta Google → **Excluir conta**.
- **Sem o app:** https://tiabete-license-api.marcelocaralio.workers.dev/excluir-conta
- **Por e-mail:** escreva para gluxoapp@gmail.com a partir do endereço da sua conta Google. Confirmamos a titularidade respondendo a esse endereço antes de excluir.

**São excluídos do servidor:** e-mail, nome e identificador da conta; aparelhos vinculados e suas chaves públicas de assinatura; licença; perfil, preferências, histórico de peso e versões anteriores; biblioteca de alimentos; eventos da conta; e pedidos não pagos antigos. A licença, inclusive a vitalícia, é perdida.

**No aparelho em que o GLUXO está instalado**, ao excluir pelo app, ou na próxima vez que o app conectar depois de uma exclusão feita pela internet, por e-mail ou em outro aparelho:
- **saem:** a sessão e o vínculo com a conta e as cópias do que era sincronizado (nome, foto, data de nascimento, sexo, altura, peso, histórico de peso, preferências de aparência e organização e os alimentos pessoais que nenhum registro ou lista usa);
- **ficam, sem alteração:** glicemias, aplicações de insulina, exames, HbA1c, refeições, tratamento, relatórios, observações e os demais registros clínicos, que não são enviados ao servidor do GLUXO, além dos alimentos usados nas refeições e listas. O que fica não é reenviado sozinho a uma conta nova.

Um aparelho que não voltar a abrir o app ou não tiver internet mantém as suas cópias até lá.

**Entrar de novo** com o mesmo Google cria uma conta nova: sem o perfil, as preferências, os alimentos e a licença anteriores. Nada é recuperado, e o teste gratuito já usado não recomeça, em nenhum aparelho.

Depois de uma exclusão, o servidor não aceita sincronização de um aparelho que ainda não a tenha tratado. Ao tratá-la, o app não envia o que já estava no aparelho (inclusive o que vier de uma cópia restaurada): só o que você criar ou alterar depois. Os alimentos antigos que ficaram no aparelho não voltam a sincronizar; para isso, cadastre-os de novo.

**São mantidos no servidor:**
- **Pedidos pagos, reembolsados, contestados ou em aberto há menos de 7 dias** (valor, datas, situação e identificadores de pagamento), sem o identificador da conta, por obrigação legal e fiscal e para tratar reembolsos e contestações. A eliminação ao fim do prazo legal não é automática.
- **Registros do teste gratuito** (identificador de instalação e identificador pseudonimizado do aparelho, datas), sem vínculo com a conta, enquanto o serviço existir, para evitar novo teste no mesmo aparelho.
- **Marcador de exclusão da conta:** um hash do identificador da conta Google, a data da exclusão, a data em que você criou uma conta nova (se criou) e a data de início do teste gratuito já usado. Sem e-mail, nome ou outro dado. Serve para um aparelho antigo não recriar a conta nem reenviar dados excluídos e para o teste não recomeçar. É um dado pseudonimizado, mantido enquanto o serviço existir, porque aparelhos e cópias antigas podem reaparecer a qualquer momento.
- **Marcador dos aparelhos excluídos** (hash do identificador, com a data), para que sejam avisados. É removido quando você volta a entrar naquele aparelho; caso contrário, é mantido enquanto o serviço existir.
- O **Mercado Pago** mantém os próprios registros das transações.

**Para apagar também os registros do aparelho:** desinstale o app ou limpe os dados dele nas configurações do Android (na versão web, limpe os dados do site). A opção Cópia de segurança → Apagar dados remove medições, HbA1c, esquemas, exames, eventos, registros de insulina e a chave de IA, mas não as refeições, o tratamento e o perfil.

Excluir a conta **não apaga** as cópias no seu Google Drive (pasta "GLUXO Backups") nem arquivos exportados ou compartilhados: apague-os onde foram salvos (no Drive, a pasta "GLUXO Backups", e esvazie a lixeira). Se você restaurar uma cópia antiga, os dados voltam para o aparelho, mas não são enviados sozinhos à conta nova.

**Cópias de segurança e contas diferentes.** Uma cópia feita com a conta conectada leva um comprovante de origem: um código calculado a partir do identificador da conta Google (sem e-mail) e uma assinatura criada por uma chave deste aparelho, guardada nele. Ao restaurar, o que não tiver comprovante válido (cópias antigas, feitas sem conta, de outra conta ou editadas) permanece **somente no aparelho**: não é enviado a nenhuma conta e a confirmação do usuário não muda isso. O que tiver comprovante só é enviado depois que o servidor confirmar que ele pertence à conta em uso e que a conta não foi excluída desde então. Não existe envio manual desses dados para uma conta. Se outra conta Google entrar no mesmo aparelho, o perfil, as preferências, os alimentos e as pendências da conta anterior não são enviados a ela. Excluir a conta apaga as chaves da conta no servidor e no aparelho, e invalida cópias e envios assinados antes. O comprovante mostra que o envio veio de um aparelho autorizado da conta, não que o conteúdo é verdadeiro. A chave privada fica no armazenamento do app e ainda não há comprovação de proteção pelo Android Keystore.

Excluir a conta também **não apaga** o que você enviou a um provedor de inteligência artificial (item 6): o GLUXO não tem acesso a esses dados depois do envio. Peça a exclusão ao provedor, conforme a política dele.

## 9. Seus direitos (LGPD)
Você pode pedir confirmação de tratamento, acesso, correção, portabilidade, eliminação e informação sobre compartilhamento (art. 18). O tratamento se apoia na execução do contrato (conta, licença e sincronização), no cumprimento de obrigação legal (registros financeiros) e no legítimo interesse (prevenção de abuso do teste e segurança).

## 10. Contato
Canal oficial para dúvidas sobre privacidade, proteção de dados (LGPD) e solicitações relacionadas à conta: **gluxoapp@gmail.com**

## 11. Crianças e mudanças
O app não é direcionado a crianças; responsáveis devem acompanhar o uso. Mudanças nesta política são publicadas neste endereço com nova data.
