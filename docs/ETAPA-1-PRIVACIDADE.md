# Etapa 1: privacidade, transparência e exclusão de conta

**Situação: PARCIALMENTE CONCLUÍDA.** Código e testes prontos para revisão; nada foi implantado.

## A. Diagnóstico inicial
- Base: `main`, commit `eec1573`. Branch de trabalho: `etapa1-privacidade-exclusao`. Estado inicial limpo.
- `main` e `gluxo-testes` divergiam (3 commits só na main, 12 só na gluxo-testes); nenhuma foi alterada.
- Política: `PRIVACY.md`, `README.md` e telas diziam não haver conta, servidor ou envio de dados. Falso.
- Exclusão de conta: não existia (só logout e remoção de aparelho).

### Fluxos de dados
| Fluxo | Dados | Armazenamento / destino | Obrigatório? | Como excluir |
|---|---|---|---|---|
| Login Google | sub, e-mail, nome | D1 `accounts` (Cloudflare); Google | opcional | exclusão de conta |
| Aparelhos | id aleatório, modelo, datas, hash do segredo | `devices` | com conta | exclusão / remover aparelho |
| Teste gratuito | id de instalação, HMAC do ANDROID_ID, datas | `installs`, `trial_devices` | para o teste | retido sem vínculo |
| Licença e pagamento | preço, pedidos, ids de pagamento | `licenses`, `orders`; Mercado Pago | na compra | licença apagada; pedidos pagos retidos |
| Perfil e preferências | nome, foto, nascimento, sexo, altura, peso, histórico de peso, preferências | `user_sync`, `user_sync_hist` | automático com conta | exclusão de conta |
| Biblioteca de alimentos | nomes, nutrientes, marcações | `food_sync` | automático com conta | exclusão de conta |
| Catálogo oficial | só IP | download de `food_catalog` | automático | não há dado pessoal gravado |
| Logs e antiabuso | IP, conta/aparelho, eventos | `rate_limits`, `events`, logs da Cloudflare | automático | 24 h / exclusão de conta / retenção da Cloudflare |
| Drive | cópia com dados de saúde | Drive do usuário | opcional | pelo usuário |
| IA com chave própria | pergunta, registros, exame (com remoção de identificadores em texto) | provedor escolhido, direto do aparelho | opcional | conforme o provedor |
| PDF (cdnjs) | IP | cdnjs | ao usar | não se aplica |
| Local | glicemias, insulina, exames, tratamento etc. | aparelho | sempre | Apagar dados / desinstalar |

## B. Alterações
- **Rotas novas:** `POST /v1/account/delete`, `GET /excluir-conta`, `GET /privacidade`.
- **Rotas alteradas:** `/v1/session` e `/v1/refresh` (410 `account_deleted`); `/v1/foods/sync` (base sem registro não gera erro 500); `/v1/foods/sync` e `/v1/user/sync` (corrida com exclusão); webhook (não cria licença para conta excluída); limpeza global de `rate_limits` após 24 h.
- **Banco:** migração aditiva `0010_account_deletion.sql` (tabela `deleted_accounts`).
- **App:** `src/contaexclui-pub.js` (botão, confirmação, desvínculo), `src/license.js`, link da política na entrada e em Privacidade, textos corrigidos.
- **Textos:** `PRIVACY.md` (fonte única; `scripts/gerar-paginas.js` gera a página), `README.md`, `src/app.js`, `src/extras.js`, `native/login.js`, `native/ai-ui.js`, `config/build-publico.json`, `scripts/build-web.js`, `scripts/build-pwa.js`.
- **Config:** em `worker/wrangler.toml`, `PRIVACY_CONTACT = gluxoapp@gmail.com`; `GOOGLE_WEB_CLIENT_ID` vazio.
- **Contato oficial:** política, página externa, telas do app (entrada, Sobre, Privacidade, confirmação e falha da exclusão) e `README.md`.
- **Página externa:** mostra a conta que será excluída, permite trocar de conta, trata cancelamento, token recusado e servidor sem resposta (20 s).
- **Pedidos por e-mail:** `scripts/excluir-conta-manual.js` (só imprime o SQL) e procedimento em `docs/CONFIGURACAO-EXCLUSAO-DE-CONTA.md`.
- **Testes atualizados de propósito:** hashes travados (test23/24), lista de migrações e tabelas (test13/23/34), lista de arquivos permitidos (oficial-android-integridade).

## C. Exclusão de dados
| Categoria | Local | Tratamento | Motivo de retenção |
|---|---|---|---|
| E-mail, nome, sub | `accounts` | apagado | |
| Aparelhos e sessões | `devices` | apagado | |
| Licença (inclusive vitalícia) | `licenses` | apagada | |
| Perfil, preferências, versões | `user_sync`, `user_sync_hist` | apagado | |
| Alimentos | `food_sync` | apagado | |
| Eventos e antiabuso da conta | `events`, `rate_limits` | apagado | |
| Pedidos falhos ou pendentes há mais de 7 dias, sem pagamento | `orders` | apagado | |
| Pedidos pagos, reembolsados, contestados, em aberto recente | `orders` | sub trocado por `del_<aleatório>` | fiscal/legal e contestações; prazo a definir; sem expurgo automático |
| Instalação | `installs` | desvinculada | evitar novo teste |
| Aparelho pseudonimizado | `trial_devices` | mantido, sem id de instalação | evitar novo teste |
| Marcador de exclusão | `deleted_accounts` | criado (hashes) | impedir recriação |
| Webhooks processados | `webhook_log` | mantido (só ids de pedido) | antirrepetição |
| Preço | `config` | sem dado pessoal | |
| Registros no aparelho e cópias no Drive | aparelho / Drive | **não apagados** | são do usuário |

## D. Testes (13/12/2026)
| Verificação | Resultado | Evidência / limite |
|---|---|---|
| 1. Autenticação | aprovado | `publico-exclusao.js`, test9/13/34/35/36 (token Google simulado) |
| 2. Sincronização | aprovado | `publico-exclusao.js`, `publico-contasync.js` |
| 3. Não excluir outra conta | aprovado | token adulterado, de outro app, antigo, `sub` no corpo |
| 4. Pedido chega ao servidor | aprovado | Worker real e app no Chromium (rede simulada) |
| 5. Dados elimináveis removidos | aprovado | SQLite; falha no meio desfaz tudo |
| 6. Retenção | aprovado | pedidos sem vínculo; controle do teste preservado |
| 7. Conta excluída não sincroniza | aprovado | 401/410; sem recriação automática; dados antigos recusados |
| 8. Página externa | aprovado localmente | 360 px, Google simulado, falha de login, troca de conta, token recusado; **não testada no ar** |
| Contato oficial | aprovado | um só endereço na política, página e app |
| Exclusão por e-mail | aprovado | o SQL gerado produz o mesmo resultado da rota, em SQLite |
| 9. Textos | aprovado | busca automática de frases contraditórias |

Não foram feitos: regressão completa (`npm test` inteiro, que o workflow do APK roda), build de APK/PWA, teste com Google, D1 ou Mercado Pago reais.

## D2. Correção do reenvio após novo login (13/12/2026)

**Defeito:** a exclusão só zerava as bases de sincronização; na conta nova, a "primeira vinculação" reenviava perfil, preferências e alimentos que continuavam no aparelho. Reproduzido no app público contra o Worker real em SQLite.

**Correção:** limpeza local persistente e retomável, marcador que impede o envio de valores antigos (também após restaurar ou desfazer cópia anterior à exclusão) e `recreate` válido só por 10 minutos após o login. Sem mudança de rota ou migração. Teste: `tests/publico-exclusao-e2e.js` (28 verificações).

**Limites conhecidos (D2, em parte superados por D3 e D4):** (1) instalação nova, sem o marcador, que restaure uma cópia antiga e entre com o Google envia os dados restaurados; (2) alimentos usados em registros ou listas continuam no aparelho; (3) no histórico de peso restaurado de cópia antiga, registrar um peso novo envia o histórico inteiro; (4) alimento antigo mantido só volta a sincronizar se a pessoa o marcar de novo como favorito ou de refeição.

**Google Play (a decidir pelo responsável):** a política exige excluir os dados do usuário associados à conta e não traz regra específica para dados guardados só no aparelho. O formulário Data safety trata como coleta só o que sai do aparelho. A leitura de que os registros clínicos locais independem da conta é uma interpretação, não uma aprovação do Google. Dados enviados ao Drive ou à IA por iniciativa do usuário precisam ser declarados conforme o formulário.

## D3. Proteção no servidor (14/12/2026) — limites (a) e (b) superados pelo D4

- Migração `0011_deletion_lineage.sql` (aditiva, **não aplicada** no D1 remoto): o marcador da conta deixa de ser apagado na recriação.
- Instalação nova com cópia antiga e aparelho que volta depois de offline não reenviam nada; o teste gratuito não recomeça para o mesmo Google.
- Substitui os limites (1), (3) e (4) de D2. Alimentos antigos que ficam no aparelho não voltam a sincronizar, nem como favoritos.
- Limites: (a) o servidor não distingue dado antigo de novo, a retenção é feita pelo app; (b) cópia antiga restaurada em instalação nova e enviada a **outra** conta Google não é reconhecida; (c) o marcador não tem prazo de expiração: definir com orientação jurídica.

## D4. Origem verificável dos dados (15/12/2026)

**Arquitetura.** Cada aparelho gera, por conta, uma chave ECDSA P-256 **não exportável** (guardada no banco do app) e registra só a parte pública no servidor (`POST /v1/user/key`, tabela `prov_keys`, migração `0012`, **não aplicada** no D1 remoto). Toda sincronização com itens (`/v1/user/sync`, `/v1/foods/sync`) leva uma assinatura sobre: rota, impressão da conta, geração, chave, contador crescente e os itens. O servidor refaz a conta a partir da credencial do aparelho (nunca do corpo), confere a assinatura com a chave daquela conta e aparelho, e recusa contador repetido (`prov_replay`), ausência de assinatura (`prov_required`) ou assinatura inválida (`prov_invalid`) sem gravar nada.

**Cópias.** O arquivo leva um manifesto assinado: impressão da conta, geração, chave, data e o resumo (SHA-256) de cada item da conta. Pode ser criado **sem internet**, pois usa a chave já registrada. Ao restaurar, o app retém o que mudou. Um item só é liberado depois de `POST /v1/user/verify`: o servidor confere que o manifesto é da conta em uso, da geração atual e assinado por uma chave registrada. Item cujo resumo não bate com o manifesto (conteúdo editado), cópia sem manifesto, de outra conta, anterior a uma exclusão ou criada sem conta fica retido para sempre (só no aparelho). Não há mais transferência por confirmação do usuário.

**Exclusão.** Apaga as chaves da conta; manifestos e envios assinados antes dela deixam de valer (a geração muda e a chave some). A conta recriada com o mesmo Google começa sem chave e sem herdar nada.

**Itens liberados de cópia** vão com a data da cópia (`imp`): se a nuvem tem versão mais nova, a nuvem prevalece.

**Garantido pelo servidor:** gravação só na conta do aparelho, com assinatura de chave dessa conta; repetição e envio adulterado recusados; manifesto de outra conta ou de conta excluída recusado; teste gratuito preservado. **Depende do app:** reter o que veio de cópia, isolar contas e filas, calcular o resumo dos itens.

**Testes:** `tests/publico-exclusao-etapa2.js` (46 verificações, app real no Chromium × Worker real em SQLite) e `tests/publico-exclusao.js`. **Não validado em Android nem com Google real.**

**Limites honestos:** (1) um aparelho comprometido (chave extraída do banco do app em aparelho com acesso root) pode assinar dados falsos da própria conta; a chave não sai do aparelho por exportação, mas o servidor não sabe se o conteúdo é verdadeiro, só que veio de um aparelho autorizado da conta; (2) dados de cópias antigas (sem manifesto) nunca são aceitos: quem só tem cópia antiga mantém os dados no aparelho e precisa digitá-los de novo; (3) no navegador a chave não exportável fica no IndexedDB do próprio site, sem proteção de hardware; no Android, a mesma (a proteção por Keystore não foi implementada nem testada); (4) sem internet no primeiro uso, ainda não há chave: nada é enviado até a primeira conexão; (5) alimentos de fábrica editados continuam gerando cópias de conflito entre aparelhos (comportamento anterior, sem vazamento entre contas).

**Logout ("Sair") verificado no código:** `disconnect()` chama `licSignOut()`, que tenta `/v1/logout` com limite de 6 segundos e ignora falhas; quando a requisição chega, a rota revoga o segredo/sessão daquele aparelho (`devices.revoked_at` e `secret_hash`) e registra o evento, sem apagar a conta nem a licença. Portanto, a revogação no servidor é de melhor esforço e não fica confirmada quando há falha de rede ou timeout. Em seguida, `wipeProfile()` limpa todas as object stores locais (`Store.atomic`, incluindo `meta`, onde `src/prov.js` guarda `prov-key`) e apaga as configurações locais. Portanto, a chave privada de assinatura é apagada do aparelho. **Limite importante:** `/v1/logout` não apaga a chave pública correspondente de `prov_keys`; ela permanece no servidor até a remoção do aparelho (`/v1/devices/remove`) ou a exclusão da conta (`purgeAccount`). A verificação foi feita por inspeção do código, não por teste Android ou D1 real.

Substitui o D4 anterior (origem declarada sem assinatura, transferência por confirmação) e os limites de D3.

## E. Pendências

### Configuração externa
1. **Cliente OAuth "Aplicativo da Web"** em `GOOGLE_WEB_CLIENT_ID` (ver `CONFIGURACAO-EXCLUSAO-DE-CONTA.md`). Sem ele a página externa só oferece o pedido por e-mail.
2. **Implantar** (migrações D1 (0010, 0011 e 0012) e depois o Worker, que agora inclui `/v1/user/key` e `/v1/user/verify`) e validar com conta de teste. Só depois distribuir o app novo.
3. **PWA publicada** (`deploy/gluxo-worker/public`) ainda tem os textos antigos; regenerar e publicar por último.

**Ordem de publicação:** migrações 0010, 0011 e 0012, Worker, app, PWA.

**Testes obrigatórios antes de publicar (nada disso foi feito):** Android real; login com Google real; exclusão e recriação da conta; D1 real; registro e revogação de chaves (`prov_keys`); restauração de backups antigos; tentativas de sincronização de outra conta; falhas de rede durante exclusão e logout (só a restauração sem internet foi testada em simulação).
4. **Play Console (manual):** URL da política (`/privacidade`), URL de exclusão (`/excluir-conta`), formulário Data Safety.
5. Confirmar que a caixa `gluxoapp@gmail.com` existe e é acompanhada.

### Comportamentos a conhecer
- Versões antigas do app não conseguem recriar uma conta excluída (erro 410): é preciso a versão nova.
- Um aparelho sem internet pode manter o Premium vitalício por até 30 dias após a exclusão (tolerância já existente).
- Pedido pendente há mais de 7 dias é apagado; se o Mercado Pago o aprovar depois, o webhook não o encontra e o caso precisa ser tratado à mão.

### Decisões do responsável
- Prazo de retenção e expurgo dos pedidos (inclusive pendentes); hoje não há expurgo automático.
- Bases legais (LGPD) e revisão jurídica da política.
- Perda da licença vitalícia na exclusão (implementada assim) e eventual reembolso.
- Retenção do identificador pseudonimizado do aparelho para o teste gratuito.
- Tolerância de 30 dias sem internet após exclusão.
- Transferência internacional e retenção de logs da Cloudflare.

## Fora do escopo (só registrado)
- A licença é vendida por Mercado Pago. A política do Google Play exige, em regra, o Google Play Billing para recursos digitais, salvo programas de faturamento alternativo em países elegíveis. Precisa ser resolvido antes de enviar à loja.
- Declaração de app de saúde, target SDK e permissões (ex.: alarme exato): não avaliados.

Fontes: https://support.google.com/googleplay/android-developer/answer/13327111 e https://support.google.com/googleplay/android-developer/answer/9858738
