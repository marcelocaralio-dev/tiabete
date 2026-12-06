# GLUXO | ETAPA 5.1: Auditoria de armazenamento, integridade e persistência

## Escopo analisado

Auditoria realizada sobre o código-fonte do ZIP `GLUXO-CORRIGIDO-PULO-INSULINA-CODIGO-COMPLETO.zip` (base `tiabete-main`, versão declarada no `package.json`: 0.42.0). A análise cobriu a camada `Store`, inicialização, persistência complementar, biblioteca de alimentos, cofre, restauração de backup e integração com Google Drive.

## Arquitetura confirmada no código

- **Banco principal:** IndexedDB `glicotrack`, versão de esquema 6. Stores: `records`, `hba1c`, `schemes`, `meta`, `exams`, `events`, `inslog` e `foodlib`. A camada central é `Store` em `src/app.js`.
- **Dados clínicos e operacionais:** medições, HbA1c, esquemas, exames, eventos e registros de insulina ficam nos stores próprios. Configurações e coleções auxiliares são guardadas em `meta`.
- **Alimentos pessoais e catálogo:** a biblioteca pessoal integra o estado do Bolus (`S.bl`, persistido em `meta`). O catálogo TACO/USDA é importado em lotes para o store `foodlib`; a importação é retomável e a promoção de um item usa identificador de origem para evitar cópia duplicada.
- **Preferências que usam localStorage:** `src/persist.js` mantém uma cópia `ls-mirror` no store `meta` e restaura apenas chaves ausentes no `localStorage`, respeitando o valor local existente.
- **Cofre separado:** `tb-secure`, em `native/ai-core.js`, guarda segredos e configurações cifrados. Não é o banco de registros clínicos.
- **Recuperação de substituição de backup:** `src/extras.js` usa snapshot e diário de recuperação, com transações IndexedDB para aplicar ou reverter uma substituição.
- **Armazenamento externo:** `native/drive.js` envia cópias de segurança para o Google Drive do usuário. O código analisado não implementa sincronização bidirecional contínua dos registros clínicos entre dispositivos/servidor. O Drive é tratado como destino de backup, não como banco remoto ativo.
- **Notificações:** o agendador nativo guarda alarmes no Android; não é fonte primária dos registros clínicos.

## Problemas encontrados e corrigidos nesta etapa

### 1. Conexão IndexedDB aberta tardiamente após timeout ou bloqueio

**Causa:** `_open()` rejeitava a tentativa após timeout ou `onblocked`, mas a solicitação IndexedDB original continuava ativa. Se ela concluísse depois, o `onsuccess` ainda recebia uma conexão. Como a Promise já estava rejeitada, a conexão podia ficar aberta sem ser adotada pelo `Store`, potencialmente mantendo bloqueios para futuras atualizações/migrações.

**Correção:** `src/app.js` agora controla o estado de conclusão da tentativa. Se a abertura concluir depois de timeout/bloqueio, a conexão tardia é fechada imediatamente. Os caminhos de erro também compartilham a mesma finalização e limpeza do temporizador.

### 2. Junção de backup podia gravar apenas parte das categorias

**Causa:** o modo de junção (`restoreBackup(false)`) gravava registros, HbA1c, esquemas, exames, eventos e insulinas em transações separadas. Uma falha no meio deixava algumas categorias já incorporadas e outras não. A remoção dos registros de demonstração ocorria antes da conclusão das gravações.

**Correção:** quando o banco persistente está disponível, as seis categorias são agora gravadas em uma única transação `Store.atomic`. As correções complementares de registros de insulina e a remoção dos registros de demonstração participam da mesma transação. Assim, essas alterações de dados são confirmadas juntas ou abortadas juntas. A operação de junção só pode ocorrer com IndexedDB persistente disponível; o modo temporário foi eliminado como caminho de armazenamento ativo.

## Itens auditados sem alteração

- Migração do banco: `SCHEMA_VERSION = 6`; a abertura cria apenas stores ausentes. O bloco atual não apaga stores nem registros.
- Gravações comuns: usam transações `readwrite` com `durability: 'strict'`; erros/abortos são propagados.
- Reconexão: `_run()` tenta reabrir o banco uma vez após falha de conexão.
- Proteção de configurações: `metaOk` impede sobrescrever `meta` quando a leitura inicial falha.
- Restauração por substituição: já possui snapshot anterior, diário de operação, verificação e recuperação; não foi reconstruída.
- Catálogo alimentar: importação em lotes, com manifesto gravado apenas ao final e proteção contra regressão de versão.
- Cofre: a criação da chave mestra usa uma Promise compartilhada para evitar chaves concorrentes na primeira abertura.
- Google Drive: o fluxo consulta metadados/idempotência antes de repetir determinados envios incertos; falhas de rede não são tratadas como confirmação de upload.

## Arquivos modificados

- `src/app.js`
  - fechamento de conexões IndexedDB que concluam depois de timeout/bloqueio;
  - junção de backup com transação única para as seis categorias e exclusão dos exemplos;
  - leituras, gravações e exclusões agora falham explicitamente quando não há banco persistente, sem recorrer a cópias voláteis em memória.
- `src/init.js`
  - interrupção segura da inicialização quando IndexedDB não abre; tela clara de indisponibilidade e botão para tentar novamente; impede carregamento de listas vazias, criação de dados de demonstração e uso normal sem persistência.
- `tests/test76.js` e `tests/test77.js`
  - verificações estáticas de regressão para transações de backup e bloqueio de modo não persistente.
- `package.json`
  - inclusão de `tests/test76.js` e `tests/test77.js` no comando `npm test`.
- `www/index.html`
  - artefato web recompilado a partir dos fontes atualizados.
- `AUDITORIA-ETAPA-5.1.md`
  - este relatório.

## Verificações executadas

| Verificação | Resultado |
|---|---|
| `npm test` (suite definida no projeto, incluindo test76 e test77) | **Aprovado**, código de saída 0 |
| Novas verificações test76 | **5/5 aprovadas** |
| Novas verificações test77 | **5/5 aprovadas** |
| `npm run build:web` | **Aprovado**, gerou `www/index.html` |
| Aviso de fontes durante build | 9 arquivos de fonte não encontrados porque `npm install` não foi executado; o build informa fallback para fontes do sistema |
| Testes Playwright de persistência/notificações | **Não executados com sucesso**: o Chromium disponível no ambiente foi bloqueado pelo ambiente de execução (`ERR_BLOCKED_BY_ADMINISTRATOR`); não contam como aprovados |
| Build Android/GitHub Actions real | **Não executado** neste ambiente |

## Riscos e limites remanescentes

1. **Disponibilidade do IndexedDB:** se o IndexedDB não abrir após as tentativas, o app agora interrompe a inicialização e não permite criar/editar registros nessa sessão. A recuperação depende de corrigir a disponibilidade do armazenamento no ambiente e tocar em “Tentar novamente”. O teste automatizado confirma a proteção por inspeção estática; ainda é recomendável validar o cenário em um Android físico/WebView real.
2. **LocalStorage e encerramento abrupto:** o espelho é agendado com debounce e também solicitado em `visibilitychange`/`pagehide`; o navegador/Android não garante que uma operação assíncrona iniciada durante o encerramento termine sempre. O banco principal continua sendo a fonte durável para os dados centrais.
3. **Google Drive:** é backup externo, não sincronização transacional em tempo real entre aparelhos. A cópia externa depende de conexão, autorização e confirmação do Google.
4. **Android real:** não foi possível comprovar reinicialização física, encerramento forçado pelo sistema, atualização de APK sobre instalação com dados reais, comportamento de fabricantes/economia de bateria ou migração no aparelho.
5. **Migrações futuras:** o esquema atual é aditivo e não destrutivo; cada alteração futura precisa continuar com migração versionada e testes de upgrade a partir de bancos anteriores.

## Conclusão

Foram corrigidos três pontos concretos de integridade: conexões IndexedDB que poderiam ficar abertas após timeout/bloqueio, gravação parcial de categorias durante a junção de backup e aceitação de alterações em armazenamento volátil quando o banco persistente falha. A suíte Node e a compilação web passaram. A validação real de navegador/Android permanece limitada pelo ambiente; não foi executado teste físico de indisponibilidade do IndexedDB.


## Correção complementar: indisponibilidade do armazenamento persistente

A revisão complementar da Etapa 5.1 confirmou que a implementação anterior mantinha um fallback em `Store.mem`: `all()` devolvia listas vazias, enquanto `putMany()` e `delMany()` concluíam operações apenas em memória. A inicialização também prosseguia, podendo carregar uma tela aparentemente vazia e criar dados de demonstração. Isso poderia levar o usuário a acreditar que seus registros estavam salvos.

**Correção aplicada:**
- `Store.init()` informa explicitamente se o IndexedDB foi aberto e registra a causa da falha.
- `Store.all()`, `get()`, `putMany()` e `delMany()` rejeitam operações quando não existe persistência, em vez de ler/gravar no array volátil.
- `Store._db()` nunca retorna `null` como se fosse uma conexão válida.
- `src/init.js` interrompe o boot antes de carregar dados, executar migrações auxiliares, semear exemplos ou renderizar as telas normais. Mostra uma tela de proteção com explicação e botão “Tentar novamente”.
- Nenhum banco novo foi criado e os dados IndexedDB existentes não são apagados por essa proteção.

**Validação complementar:** `tests/test77.js` passou em 5/5 verificações; `npm test` terminou com código 0; `npm run build:web` gerou `www/index.html` com sucesso. Os testes Playwright continuam ignorados quando a dependência/navegador não está disponível.
