/* ================= GLUXO · substitutos neutros do build PÚBLICO =================
   Só entra no pacote com "node scripts/build-web.js --public" (config/build-publico.json). O build oficial nunca inclui este arquivo.
   Aqui ficam as funções que módulos mantidos ainda chamam e cujo original clínico foi retirado do pacote público.
   Fase 1: vazio de propósito (nada foi retirado ainda). */

/* porção de um item de refeição (formatação apenas; vivia em bolusareas.js) */
const blhPortion = i => i.ul ? fn(i.q, 4) + ' ' + i.ul : mcPortion(i);


/* Critério de distribuição da HbA1c estimada (eA1c) no app público, além de 30 medições em 20 dias: as medições precisam cobrir pelo menos
   28 dias entre a primeira e a última e pelo menos 3 dos 4 períodos do dia (madrugada, manhã, tarde, noite). Não exige medição todos os dias. */
function pubEstDistrib(r) {
  const ds = r.map(x => x.date).filter(Boolean).sort(); if (!ds.length) return false;
  const span = (new Date(ds[ds.length - 1] + 'T12:00:00') - new Date(ds[0] + 'T12:00:00')) / 86400000;
  const per = new Set(r.filter(x => x.time && !x.noTime).map(x => Math.floor(parseInt(String(x.time).slice(0, 2), 10) / 6)));
  return span >= 27 && per.size >= 3;
}

/* Níveis de hipoglicemia (consenso internacional): nível 1 = 54 a 69 mg/dL; nível 2 = abaixo de 54; nível 3 = evento grave que exigiu a ajuda de outra pessoa,
   qualquer que seja o valor (marcação "hipo3" feita pela pessoa no registro). Só conta e descreve; não recomenda conduta. */
function pubHipoNiveis(M) {
  const cur = (M && M.cur) || [], n1 = cur.filter(r => r.glucose >= LIM.vlow && r.glucose < LIM.low).length, n2 = cur.filter(r => r.glucose < LIM.vlow).length,
    n3 = cur.filter(r => (r.marks || []).includes('hipo3')).length;
  return `<h3 class="an-sub">Níveis de hipoglicemia · ${esc(M.rl)}</h3><div class="an-split"><div class="an-chip ${n1 ? 'alert' : ''}">Nível 1 (54–69 mg/dL): <b>${n1}</b></div><div class="an-chip ${n2 ? 'alert' : ''}">Nível 2 (abaixo de 54): <b>${n2}</b></div><div class="an-chip ${n3 ? 'alert' : ''}">Nível 3 (grave, com ajuda de outra pessoa): <b>${n3}</b></div></div>`;
}
