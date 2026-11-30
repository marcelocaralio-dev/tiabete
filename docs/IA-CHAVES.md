# Como ativar a IA no GLUXO (passo a passo)

A IA do GLUXO precisa de uma **chave** (uma senha de acesso) de um provedor de IA. O app guia tudo em etapas, uma de cada vez, em **Mais → Inteligência artificial**: escolher o provedor, criar a chave no site dele, colar a chave, escolher o modelo e testar. O progresso fica salvo, e quem já configurou abre direto no resumo.

## Qual escolher?
- **OpenRouter** – o mais fácil e tem modelos gratuitos (terminam em `:free`). Limite de uso por dia.
- **Claude (Anthropic)** ou **ChatGPT (OpenAI)** – mais estáveis; cobram por uso, com crédito pré-pago (centavos por consulta). A assinatura do Claude ou do ChatGPT não vale: a API é outra conta.
- **Gemini (Google)** – tem plano gratuito, mas pode falhar conforme a conta e a região, e o plano gratuito pode usar o conteúdo para melhorar produtos do Google.

## OpenRouter (gratuito)
1. Abra https://openrouter.ai/keys e entre com a conta Google.
2. Toque em **Create Key**, dê um nome (GLUXO) e **Create**.
3. Copie a chave (começa com `sk-or-`). Ela só aparece uma vez.
4. No app: **Mais → Inteligência artificial** → **Começar** → **Usar OpenRouter** → **Abrir página da chave**. Ao fechar o navegador, toque em **Colar chave copiada**.
5. Na etapa do modelo, deixe um que termine em `:free` (o recomendado já vem marcado).
6. Marque a caixa de ciência e toque em **Testar e ativar**.

## Google Gemini
1. Abra https://aistudio.google.com/apikey e entre com a conta Google.
2. **Criar chave de API**; copie a chave (começa com `AIza`).
3. No app: **Ver outras opções** → **Google Gemini**, cole a chave, mantenha o modelo `flash` recomendado, marque a ciência e toque em **Testar e ativar**.

## Claude (Anthropic)
1. Abra https://console.anthropic.com/settings/keys e crie a conta.
2. Em **Plans & Billing**, adicione crédito.
3. **Create Key** e copie a chave (começa com `sk-ant-`).
4. No app: **Ver outras opções** → **Claude (Anthropic)**, cole a chave, mantenha o modelo recomendado, marque a ciência e toque em **Testar e ativar**.

## ChatGPT (OpenAI)
1. Abra https://platform.openai.com/api-keys e entre.
2. Em **Billing**, adicione crédito.
3. **Create new secret key** e copie (começa com `sk-`).
4. No app: **Ver outras opções** → **ChatGPT (OpenAI)**, cole a chave, escolha um modelo pequeno (`mini`), marque a ciência e toque em **Testar e ativar**.

## Dicas
- A chave fica guardada cifrada **só neste aparelho** e nunca entra em backups. "Desconectar IA", "Apagar tudo" e "Esqueci o PIN" a apagam.
- Ao usar a IA, só o conteúdo necessário vai ao provedor escolhido (a sua pergunta e os registros consultados, o texto ou a foto do exame e nomes de alimentos), e o tratamento depois do envio segue a política dele. Antes do envio, o app retira CPF, e-mail, telefone e dados de identificação do texto de exames e tira localização e dados da câmera das fotos.
- Se der erro de "modelo não encontrado", toque em **Escolher outro modelo** e selecione outro.
- Se der "sobrecarregado", espere uns minutos ou troque de modelo.
- Nunca compartilhe a chave. Se vazar, apague-a no site do provedor e crie outra.
