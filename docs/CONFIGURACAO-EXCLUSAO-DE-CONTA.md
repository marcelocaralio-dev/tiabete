# Exclusão de conta: configuração e atendimento

Nada deste documento foi executado. Implantação e publicação dependem de autorização do responsável.

## 1. Como a página `/excluir-conta` usa o Google

- Usa o Google Identity Services (botão "Entrar com o Google"), que devolve um **ID token** à própria página. Não há redirecionamento, troca de código, `client_secret` nem cookie de sessão do GLUXO.
- A página mostra o e-mail lido do token apenas para a pessoa conferir a conta. Quem decide a conta é o Worker: confere assinatura, emissor, destinatário (`aud`) e validade, exige token emitido há no máximo 10 minutos e usa só o `sub` do token. Nada digitado ou enviado pelo navegador escolhe a conta.
- Cancelar ou falhar o login não envia nada. Erro, servidor fora do ar ou mais de 20 segundos sem resposta aparecem como "NÃO foi confirmada". "Conta excluída" só aparece com `deleted: true` do servidor.
- Sem `GOOGLE_WEB_CLIENT_ID`, a página não mostra o botão e oferece apenas o pedido por e-mail.

## Efeito no aparelho

A exclusão pela página, por e-mail ou por outro aparelho chega ao app como 410 `account_deleted` na próxima consulta. O app então apaga as cópias do que era sincronizado (perfil, preferências, alimentos pessoais sem uso em registros), mantém os registros clínicos e marca o que ficou para nunca ser reenviado sozinho (`conta-excl`, no cofre do app; `src/contaexclui-pub.js`). Se o app for fechado no meio, a limpeza recomeça na abertura e nada sincroniza antes disso.

O marcador no servidor (`deleted_accounts`, migrações 0010 e 0011) guarda a "geração" da identidade: sincronização sem a geração atual recebe 409 e nada é gravado. Também guarda o início do teste já usado, que a conta nova herda. A migração 0012 cria `prov_keys`, que registra as chaves públicas usadas para verificar a origem dos envios e dos manifestos de backup.

Cada aparelho gera uma chave ECDSA P-256 por conta. A chave privada fica no banco local do app; somente a chave pública é registrada no servidor. Envios de perfil, preferências e alimentos precisam de assinatura válida e contador crescente. Um backup só pode liberar itens para sincronização quando seu manifesto assinado corresponder à conta autenticada, à geração atual e a uma chave registrada. A exclusão apaga as chaves da conta, invalidando os comprovantes anteriores.

Backups antigos, editados, sem manifesto, de outra conta, criados sem conta ou anteriores à exclusão podem ser restaurados apenas localmente: seus dados ficam no aparelho e nunca são enviados ao servidor, mesmo após confirmação do usuário. Não há transferência manual entre contas.

**Ordem obrigatória de publicação:** aplicar as migrações pendentes na ordem, garantindo 0010, depois 0011 e depois 0012; em seguida publicar o Worker e só então distribuir o app e a PWA novos. A 0011 é necessária para a linhagem da exclusão e a 0012 para a verificação de origem. Não publicar o Worker antes dessas migrações. Versões antigas do app não conseguem usar a nova comprovação de origem.

## 2. Configuração no Google Cloud

Tipo de credencial: **ID do cliente OAuth → Aplicativo da Web**. O cliente que o app já usa (`GOOGLE_CLIENT_ID`) não serve para a página.

| Campo | Valor |
|---|---|
| Origens JavaScript autorizadas | `https://tiabete-license-api.marcelocaralio.workers.dev` (sem caminho e sem barra no fim) |
| URIs de redirecionamento autorizados | nenhum |
| Escopos | só os padrão (`openid`, `email`, `profile`) |
| Segredo do cliente | não usado; não colocar no repositório |

Passos:
1. No Google Cloud Console, abra o projeto do cliente OAuth que o app já usa (recomendado, para manter uma só tela de consentimento).
2. Em **Google Auth Platform → Branding** (tela de consentimento), confira: nome do app, e-mail de suporte, e-mail do desenvolvedor, link da política `https://tiabete-license-api.marcelocaralio.workers.dev/privacidade` e domínio autorizado `marcelocaralio.workers.dev`.
3. Em **Público**, confira se o status é "Em produção". Em "Teste", só os usuários de teste conseguem entrar.
4. Em **Clientes → Criar cliente**, escolha "Aplicativo da Web" e informe a origem da tabela.
5. Copie o ID do cliente para `GOOGLE_WEB_CLIENT_ID` em `worker/wrangler.toml`.

Ponto não verificado: se o Google exigir verificação de marca, pode ser pedida a comprovação de propriedade do domínio, o que talvez exija um domínio próprio em vez de `workers.dev`.

Referência: https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid

## 3. Variáveis do Worker (`worker/wrangler.toml`, `[vars]`)

| Variável | Situação | Uso |
|---|---|---|
| `GOOGLE_CLIENT_ID` | já preenchida; não alterar | tokens do app |
| `GOOGLE_WEB_CLIENT_ID` | preenchida no arquivo versionado; implantação não validada | tokens e botão da página |
| `PRIVACY_CONTACT` | `gluxoapp@gmail.com` | política e página |
| `PUBLIC_URL` | já preenchida | endereço do Worker |

## 4. Ordem de implantação (quando autorizada)

Em `worker/`:
1. `npx wrangler d1 migrations list tiabete-licenses --remote` — conferir o histórico e as pendências. As migrações necessárias para esta implementação incluem 0010, 0011 e 0012; confira também as anteriores exigidas pelo banco (incluindo 0008 e 0009, quando ainda pendentes).
2. Aplicar as migrações pendentes com `npx wrangler d1 migrations apply tiabete-licenses --remote`. Confirmar no histórico que 0010, 0011 e 0012 foram aplicadas, nessa ordem. **Não executar sem autorização expressa do responsável.**
3. `npx wrangler deploy` para publicar o Worker somente depois de confirmar as migrações.
4. Abrir `/privacidade` e `/excluir-conta` e executar os testes com uma **conta Google de teste**, nunca uma conta real: login, confirmação, mensagem final e, no app, desvínculo. Validar também o registro da chave em `prov_keys`, assinatura de sincronização e rejeição de manifesto de outra conta, de geração antiga ou adulterado.
5. Somente depois das validações, distribuir o app novo e, por último, publicar a PWA atualizada.

**Testes obrigatórios antes da publicação (não executados):** Android real; login com Google real; exclusão e recriação da conta; D1 real; registro e revogação de chaves em `prov_keys` (a exclusão da conta e a remoção de um aparelho apagam as chaves); restauração de backups antigos; tentativas de sincronização com outra conta; falhas de rede durante exclusão e logout.

**Limites que não devem ser prometidos:** a assinatura prova que o envio veio de um aparelho autorizado da conta, não que o conteúdo é verdadeiro; a chave privada fica no banco local do app, sem proteção comprovada pelo Android Keystore.

A página `/excluir-conta` é montada dinamicamente por `worker/src/paginas.js`; não existe um HTML independente para editar. A política `/privacidade` é gerada de `PRIVACY.md` por `scripts/gerar-paginas.js`.

## 5. Pedido de exclusão por e-mail

Só funciona depois dos passos 1 a 3 da seção 4.

**Antes de excluir, confirme a titularidade.** O remetente de um e-mail pode ser falsificado: envie uma mensagem nova para o endereço cadastrado na conta, pedindo que confirme a exclusão e avisando que a licença, inclusive a vitalícia, será perdida. Só prossiga com a resposta vinda desse endereço. Não peça documentos nem dados de saúde.

Em `worker/`:
1. `node ../scripts/excluir-conta-manual.js --email pessoa@dominio` imprime os comandos para achar o `sub` e os aparelhos.
2. `node ../scripts/excluir-conta-manual.js --sub SUB --aparelhos ID1,ID2 > excluir.sql` (sem aparelhos, omita `--aparelhos`). Informe **todos** os aparelhos listados.
3. Revise o arquivo e rode `npx wrangler d1 execute tiabete-licenses --remote --file excluir.sql`.
4. Confira que a consulta por e-mail não devolve mais nada, apague `excluir.sql` e responda à pessoa.

O script não executa nada sozinho. O SQL vem da mesma função usada pela rota (`purgeAccount`), com as mesmas regras de retenção. Se a execução parar no meio, rode o mesmo arquivo de novo.
