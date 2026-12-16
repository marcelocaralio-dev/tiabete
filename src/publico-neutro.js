/* ================= GLUXO · substitutos neutros do build PÚBLICO =================
   Só entra no pacote com "node scripts/build-web.js --public" (config/build-publico.json). O build oficial nunca inclui este arquivo.
   Aqui ficam as funções que módulos mantidos ainda chamam e cujo original clínico foi retirado do pacote público.
   Apenas utilidades descritivas e neutras (sem detecção, classificação ou acompanhamento clínico automático) (nada foi retirado ainda). */

/* porção de um item de refeição (formatação apenas; vivia em bolusareas.js) */
const blhPortion = i => i.ul ? fn(i.q, 4) + ' ' + i.ul : mcPortion(i);


/* Critério da HbA1c estimada (eA1c) no app público, além de 30 medições em 20 dias: as medições precisam cobrir pelo menos 28 dias entre a primeira e a última
   (4 semanas) e pelo menos 3 dos 4 períodos do dia (madrugada, manhã, tarde, noite). Não exige medição todos os dias.
   pubEstAvalia é a única regra; est90().ok, a tela de exames e o cartão do painel usam o mesmo resultado. */
/* Registro válido para a eA1c: glicemia numérica entre GLU_MIN e GLU_MAX, data real (AAAA-MM-DD), não é exemplo e não é duplicado (mesmo id, ou mesma data + hora + valor). Hora inválida ou ausente
   mantém a medição na contagem e na cobertura de dias, mas ela não entra na distribuição por períodos do dia. Estes critérios são operacionais e não afirmam precisão clínica. */
const pubDataOk = d => { if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false; const t = new Date(d + 'T12:00:00Z'); return !isNaN(t) && t.toISOString().slice(0, 10) === d; };
const pubHoraOk = h => { const m = typeof h === 'string' && h.match(/^(\d{1,2}):(\d{2})$/); return !!m && +m[1] < 24 && +m[2] < 60; };
function pubEstValidos(r) {
  const lo = typeof GLU_MIN === 'number' ? GLU_MIN : 10, hi = typeof GLU_MAX === 'number' ? GLU_MAX : 1000, ids = new Set(), ch = new Set(), out = [];
  (r || []).forEach(x => {
    if (!x || x.source === 'exemplo' || x.example === true || typeof x.glucose !== 'number' || !isFinite(x.glucose) || x.glucose < lo || x.glucose > hi || !pubDataOk(x.date)) return;
    const hora = !x.noTime && pubHoraOk(x.time), k = x.date + '|' + (hora ? x.time : '') + '|' + x.glucose;
    if ((x.id != null && ids.has(x.id)) || (hora && ch.has(k))) return;
    if (x.id != null) ids.add(x.id); if (hora) ch.add(k); out.push({ date: x.date, hora, time: x.time, rec: x });
  });
  return out;
}
/* Amostra única da eA1c: os mesmos registros válidos usados na elegibilidade alimentam a quantidade, a média e a estimativa (excluídos não influenciam o resultado). */
const pubEstAmostra = r => pubEstValidos(r).map(v => v.rec);
function pubEstAvalia(r) {
  const v = pubEstValidos(r), n = v.length, ds = v.map(x => x.date).sort(), days = new Set(ds).size;
  const span = ds.length ? Math.round((new Date(ds[ds.length - 1] + 'T12:00:00Z') - new Date(ds[0] + 'T12:00:00Z')) / 86400000) + 1 : 0;
  const per = new Set(v.filter(x => x.hora).map(x => Math.floor(parseInt(x.time.slice(0, 2), 10) / 6))).size;
  const falta = [];
  if (n < 30) falta.push('30 medições válidas no mínimo (há ' + n + ')');
  if (days < 20) falta.push('20 dias diferentes com medição (há ' + days + ')');
  if (span < 28) falta.push('medições cobrindo pelo menos 4 semanas (cobrem ' + span + ' dias)');
  if (per < 3) falta.push('medições com horário válido em pelo menos 3 períodos do dia: madrugada, manhã, tarde, noite (há ' + per + ')');
  return { ok: !falta.length, falta, n, days, span, per };
}
const pubEstDistrib = r => pubEstAvalia(r).ok;
function pubEstFalta() {
  try { const r = inRange(S.records, startOfDay(addDays(Date.now(), -89)), endOfDay(Date.now())), a = pubEstAvalia(r); return a.ok ? '' : ' <b>O que falta:</b> ' + a.falta.join('; ') + '.'; } catch (e) { return ''; }
}

/* Origem da cópia de segurança: o app público grava origem "registro" no arquivo (campo novo e opcional; o formato principal não muda). Cópias antigas ou do app oficial não têm o campo.
   A restauração entre variantes continua permitida: a origem só é mostrada na tela de restauração. */
function pubOrigemTxt(x) {
  const o = x && x.origem, nome = { registro: 'GLUXO Registro (versão pública)', oficial: 'GLUXO oficial', teste: 'GLUXO de testes' }[o];
  return ' <b>Origem da cópia:</b> ' + (nome || 'não identificada (GLUXO oficial ou versão anterior)') + '. Você pode restaurar entre as versões; nada é apagado sem a sua confirmação.';
}
