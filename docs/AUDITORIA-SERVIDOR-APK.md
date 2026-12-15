# Auditoria do servidor, migrações e preparo do APK/PWA (15/12/2026)

Base auditada: `ebd4ec72d68148fb4c567378b84bad2612ed8b84` (branch `etapa1-privacidade-exclusao`). Nada foi implantado, nenhuma migração foi aplicada no D1 remoto, nenhuma conta real foi tocada.

## Resultado por item

**APROVADO (executado e comprovado localmente, Worker real sobre SQLite com todas as migrações)**
- Autenticação: token do Google validado (assinatura, `aud`, idade); token adulterado, de outro app ou antigo é recusado (`publico-exclusao`, 46 verificações).
- Conta ↔ aparelhos ↔ dados: cada aparelho é ligado a um único `sub`; B não assume aparelho ativo de A; dados de A nunca aparecem para B (`servidor-auditoria` S3, S6, S9, S17).
- Exclusão definitiva e atômica: um único lote; falha no meio reverte tudo e a sessão continua valendo; reenvio conclui (S10, S11).
- Idempotência: repetir a exclusão devolve `already` com a mesma geração, sem novo marcador (S12).
- Revogação: logout revoga só o aparelho, repetir é seguro; segredo antigo deixa de valer após novo login (rotação) e após exclusão (S5, S7, S8, S13).
- Sem ressurreição: login automático não recria conta excluída (410); recriar exige login novo; conta recriada nasce vazia, em nova geração; aparelho com geração antiga recebe 409 (S14–S18).
- Marcadores: só hash, sem e-mail/nome; teste gratuito já usado não reinicia (`publico-exclusao`).
- Proveniência (chaves ECDSA): exigida em toda sincronização; repetição, outra conta e chave revogada são recusadas (`publico-exclusao-etapa2`, 46).
- Integração app↔Worker no cliente (PWA/bundle público): os 13 endpoints `/v1/*` chamados pelo app existem no Worker; 410 do servidor leva ao tratamento de conta excluída; `/v1/logout`, `/v1/account/delete`, `/v1/user/sync` com `gen` e `prov` conferidos.
- Outros: `publico-exclusao-e2e` 41, `publico-contasync` 82, `test23` 48, `test24` 12, `test34` 114.

**Observações (sem correção, por serem escolha de desenho, não falha)**
- O logout não apaga as linhas de `prov_keys` do aparelho. Elas só somem na exclusão da conta ou na remoção do aparelho, e são limitadas por conta (`PV_KEYS`). Sem segredo de aparelho válido, não servem para nada. Mudar isso exigiria decidir o comportamento ao reentrar no mesmo aparelho.
- O logout no servidor é "melhor esforço" (já documentado na página e na auditoria). Se o aparelho estiver sem rede, o segredo continua válido no servidor até o próximo contato.

Nenhum defeito real foi encontrado no Worker nesta rodada; nenhuma alteração funcional foi feita.

## Migrações (D1 `tiabete-licenses`)
Ordem obrigatória: 0001 → 0012. As que o Worker atual exige a mais que o D1 antigo: **0010, 0011, 0012**, nesta ordem, **antes** de publicar o Worker (0011 exige a 0010; o Worker exige as três).
Todas são aditivas (nenhuma apaga ou reescreve dados). Verificado localmente:
- banco limpo: 0001–0012 aplicam sem erro;
- banco em 0009 com dados → 0010–0012 aplicam sem erro e preservam os dados;
- reaplicar tudo à mão: 0003, 0004, 0009 e 0011 falham com "duplicate column" (têm `ALTER TABLE ADD COLUMN`); 0010 e 0012 são idempotentes. Por isso, use sempre o controle do wrangler (`d1_migrations`), nunca rode o `.sql` de novo à mão. Se uma execução parcial acontecer, confira o estado com `PRAGMA table_info(deleted_accounts)` / `prov_keys` antes de repetir.

Comandos (NÃO executados; só pela pessoa dona do Cloudflare, em horário combinado):
```
cd worker
npx wrangler d1 migrations list tiabete-licenses --remote        # ver o que falta
npx wrangler d1 export tiabete-licenses --remote --output=backup-antes.sql   # cópia de segurança
npx wrangler d1 migrations apply tiabete-licenses --remote       # aplica 0010, 0011, 0012
# só depois: npx wrangler deploy
```

## Ambiente alvo do app
O bundle aponta para **um só** Worker: `https://tiabete-license-api.marcelocaralio.workers.dev` (`config/license-api.txt`), que é o de **produção**. Não existe ambiente de teste separado. Consequências:
- Um APK/PWA com este código só funciona de ponta a ponta depois de migrações + deploy do Worker novo (o app novo exige `/v1/user/key` e `gen`/`prov`; o Worker antigo não os conhece).
- Qualquer teste manual de "Excluir conta" com este app apaga a conta Google usada no teste **de verdade**. Use somente uma conta Google descartável criada para isso.

## APK
**PENDENTE — bloqueio de regra do repositório.** O único workflow permitido (`APK Android`, `android.yml`) tem o passo "Conferir que a origem é a main" e falha para qualquer commit fora da `main` (este está 41 commits à frente). Contornar exigiria merge na `main`, alterar essa trava ou usar o workflow de APK de teste, o que `CLAUDE.md` e a tarefa proíbem. Nenhum APK foi gerado e nenhum artefato antigo foi usado.

## PWA
Gerada localmente com o mesmo comando do workflow (`GLUXO_PUBLICO=1 npm run build:pwa`), modo público confirmado (`window.GLUXO_VERSAO = "publica"`), versão de cache `e08c4ca25b`. Sem deploy. Não é artefato do CI.

## Pendências que exigem Android real ou D1 remoto
1. Decidir a via do APK (ver acima) e rodar o workflow.
2. Aplicar 0010–0012 no D1 remoto e só então publicar o Worker.
3. Android real: login Google nativo, logout, exclusão com conta descartável, restauração de backup, chave de assinatura no aparelho (proteção por Keystore não comprovada).
4. D1 real: comportamento de `batch` na exclusão, limites de tamanho e de tempo.
