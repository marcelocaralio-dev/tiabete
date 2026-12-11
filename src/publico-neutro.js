/* ================= GLUXO · substitutos neutros do build PÚBLICO =================
   Só entra no pacote com "node scripts/build-web.js --public" (config/build-publico.json). O build oficial nunca inclui este arquivo.
   Aqui ficam as funções que módulos mantidos ainda chamam e cujo original clínico foi retirado do pacote público.
   Fase 1: vazio de propósito (nada foi retirado ainda). */

/* porção de um item de refeição (formatação apenas; vivia em bolusareas.js) */
const blhPortion = i => i.ul ? fn(i.q, 4) + ' ' + i.ul : mcPortion(i);


/* Critério da HbA1c estimada (eA1c) no app público, além de 30 medições em 20 dias: as medições precisam cobrir pelo menos 28 dias entre a primeira e a última
   (4 semanas) e pelo menos 3 dos 4 períodos do dia (madrugada, manhã, tarde, noite). Não exige medição todos os dias.
   pubEstAvalia é a única regra; est90().ok, a tela de exames e o cartão do painel usam o mesmo resultado. */
function pubEstAvalia(r) {
  const ds = r.map(x => x.date).filter(Boolean).sort(), n = r.length, days = new Set(ds).size;
  const span = ds.length ? Math.round((new Date(ds[ds.length - 1] + 'T12:00:00') - new Date(ds[0] + 'T12:00:00')) / 86400000) + 1 : 0;
  const per = new Set(r.filter(x => x.time && !x.noTime).map(x => Math.floor(parseInt(String(x.time).slice(0, 2), 10) / 6))).size;
  const falta = [];
  if (n < 30) falta.push('30 medições no mínimo (há ' + n + ')');
  if (days < 20) falta.push('20 dias diferentes com medição (há ' + days + ')');
  if (span < 28) falta.push('medições cobrindo pelo menos 4 semanas (cobrem ' + span + ' dias)');
  if (per < 3) falta.push('medições em pelo menos 3 períodos do dia: madrugada, manhã, tarde, noite (há ' + per + ')');
  return { ok: !falta.length, falta };
}
const pubEstDistrib = r => pubEstAvalia(r).ok;
function pubEstFalta() {
  try { const r = inRange(S.records, startOfDay(addDays(Date.now(), -89)), endOfDay(Date.now())), a = pubEstAvalia(r); return a.ok ? '' : ' <b>O que falta:</b> ' + a.falta.join('; ') + '.'; } catch (e) { return ''; }
}

/* Níveis de hipoglicemia (consenso internacional): nível 1 = 54 a 69 mg/dL; nível 2 = abaixo de 54; nível 3 = evento grave que exigiu a ajuda de outra pessoa,
   qualquer que seja o valor (marcação "hipo3" feita pela pessoa no registro). Só conta e descreve; não recomenda conduta. */
function pubHipoNiveisContagem(cur) {
  const n1 = cur.filter(r => r.glucose >= LIM.vlow && r.glucose < LIM.low).length, n2 = cur.filter(r => r.glucose < LIM.vlow).length;
  /* nível 3 = evento: registros marcados "hipo3" com no máximo 12 h entre um e o seguinte pertencem ao mesmo evento; o valor da glicemia não importa */
  const m = cur.filter(r => (r.marks || []).includes('hipo3')).map(r => r.ts || 0).sort((a, b) => a - b); let n3 = 0, ult = null;
  m.forEach(ts => { if (ult === null || ts - ult > 12 * 3600e3) n3++; ult = ts; });
  return { n1, n2, n3, n3reg: m.length };
}
function pubHipoNiveis(M) {
  const c = pubHipoNiveisContagem((M && M.cur) || []);
  return `<h3 class="an-sub">Níveis de hipoglicemia · ${esc(M.rl)}</h3><div class="an-split"><div class="an-chip ${c.n1 ? 'alert' : ''}">Nível 1 (54–69 mg/dL): <b>${c.n1}</b> medições</div><div class="an-chip ${c.n2 ? 'alert' : ''}">Nível 2 (abaixo de 54): <b>${c.n2}</b> medições</div><div class="an-chip ${c.n3 ? 'alert' : ''}">Nível 3 (grave, com ajuda de outra pessoa): <b>${c.n3}</b> ${c.n3 === 1 ? 'evento' : 'eventos'}</div></div>${anNote('Os níveis 1 e 2 contam medições. O nível 3 é uma marcação feita por você e conta eventos: registros marcados com até 12 horas de diferença valem como um só evento, qualquer que seja a glicemia.')}`;
}

/* Origem da cópia de segurança: o app público grava origem "registro" no arquivo (campo novo e opcional; o formato principal não muda). Cópias antigas ou do app oficial não têm o campo.
   A restauração entre variantes continua permitida: a origem só é mostrada na tela de restauração. */
function pubOrigemTxt(x) {
  const o = x && x.origem, nome = { registro: 'GLUXO Registro (versão pública)', oficial: 'GLUXO oficial', teste: 'GLUXO de testes' }[o];
  return ' <b>Origem da cópia:</b> ' + (nome || 'não identificada (GLUXO oficial ou versão anterior)') + '. Você pode restaurar entre as versões; nada é apagado sem a sua confirmação.';
}
