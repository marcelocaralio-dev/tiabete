# Correções do protocolo de hipoglicemia

## Regras alinhadas
- Toda medição abaixo de `LIM.low` é classificada como hipoglicemia e inicia o protocolo; não existe mais a divisão obsoleta de 61–69 mg/dL como mero registro.
- O cronômetro, os textos, os alertas dentro do app e a notificação nativa usam o mesmo `S.alerts.hypoMin` (5 a 60 minutos; padrão 15).
- Ao registrar uma medição de recuperação (igual ou acima do limite), o episódio continua salvo aguardando confirmação, mas o cronômetro, o som, a vibração e a notificação de reavaliação são pausados. Uma nova medição baixa reativa o acompanhamento.
- A notificação nativa não descarta o episódio só por ter passado uma hora. Ela é cancelada quando a medição mais recente indica recuperação ou quando o episódio é encerrado.
- O histórico agrupa medições baixas até a primeira medição de recuperação, incluindo essa recuperação no episódio; o agrupamento histórico usa janela de 90 minutos entre medições. O episódio persistente, por sua vez, continua aberto até confirmação explícita da pessoa. São conceitos relacionados, mas não equivalentes: o histórico não consegue inferir uma confirmação que não foi registrada.
- Limites de glicemia exibidos na classificação do glicosímetro, análise e resumo contextual são derivados de `LIM`.
- Dispensações do banner são limitadas a 50 entradas e 30 dias.

## Validação
- Foram adicionados casos ao `tests/test55.js` para a primeira medição de recuperação, início de novo episódio após recuperação, limiar de 70 mg/dL e separação após 90 minutos.
- É necessário executar `npm test` e `npm run build:web` no CI antes de integrar a branch.
