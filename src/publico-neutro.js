/* ================= GLUXO · substitutos neutros do build PÚBLICO =================
   Só entra no pacote com "node scripts/build-web.js --public" (config/build-publico.json). O build oficial nunca inclui este arquivo.
   Aqui ficam as funções que módulos mantidos ainda chamam e cujo original clínico foi retirado do pacote público.
   Fase 1: vazio de propósito (nada foi retirado ainda). */

/* porção de um item de refeição (formatação apenas; vivia em bolusareas.js) */
const blhPortion = i => i.ul ? fn(i.q, 4) + ' ' + i.ul : mcPortion(i);

/* A faixa de referência do app público vem somente da faixa que a própria pessoa configurou em Metas e referências (mtGoals); nenhum limite clínico fixo classifica as medições. */
function mtSyncLim() { try { const g = mtGoals(MT_CFG); if (g && isFinite(g.low) && isFinite(g.high)) { LIM.low = g.low; LIM.high = g.high; } } catch (e) { } }
/* indicadores de estado (normal/atenção/crítico) desligados: nenhuma classificação automática de medições */
const vsFromBand = () => null;
const vsFromTir = () => null;
const vsFromLows = () => null;
const vsFromHighs = () => null;
