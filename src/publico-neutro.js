/* ================= GLUXO · substitutos neutros do build PÚBLICO =================
   Só entra no pacote com "node scripts/build-web.js --public" (config/build-publico.json). O build oficial nunca inclui este arquivo.
   Aqui ficam as funções que módulos mantidos ainda chamam e cujo original clínico foi retirado do pacote público.
   Fase 1: vazio de propósito (nada foi retirado ainda). */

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

/* ---- Motor único da eA1c: janela, elegibilidade, média e índice de confiabilidade. Todas as telas usam est90(), que chama só esta função.
   Critérios OPERACIONAIS do app (não são limites clínicos nem foram validados clinicamente):
   - janela: os 90 dias que terminam hoje (datas futuras ficam de fora);
   - os de pubEstAvalia: 30 medições, 20 dias, 28 dias de cobertura, 3 períodos do dia;
   - atualidade: última medição há no máximo 14 dias;
   - continuidade: nenhum intervalo maior que 30 dias (um terço da janela) entre dias medidos;
   - período recente: pelo menos 7 dias medidos nos últimos 30 (mesma proporção de 20 em 90);
   - concentração: nenhum dia com mais de 20% das medições.
   O índice (0 a 100) mede quanto os dados se aproximam de uma cobertura de referência; não altera o valor e não é probabilidade de acerto. */
const PUB_EST = { janela: 90, idade: 14, lacuna: 30, recentes: 7, pico: 0.2, alta: 75, moderada: 50,
  pesos: { quantidade: 10, dias: 20, semanas: 20, intervalos: 10, atualidade: 15, periodos: 20, concentracao: 5 } };
function pubEstCalc(records, hoje) {
  const num = d => Math.round(Date.parse(d + 'T12:00:00Z') / 86400000), H = num(hoje), br = d => d.split('-').reverse().join('/');
  const v = pubEstValidos(records).filter(x => { const i = H - num(x.date); return i >= 0 && i < PUB_EST.janela; });
  const amostra = v.map(x => x.rec), a = pubEstAvalia(amostra), falta = a.falta.slice(), n = v.length;
  const porDia = new Map(); v.forEach(x => porDia.set(x.date, (porDia.get(x.date) || 0) + 1));
  const datas = [...porDia.keys()].sort(), first = datas[0] || null, last = datas[datas.length - 1] || null, age = last ? H - num(last) : null;
  let gap = 0; for (let i = 1; i < datas.length; i++) gap = Math.max(gap, num(datas[i]) - num(datas[i - 1]));
  const recentes = datas.filter(d => H - num(d) < 30).length, pico = n ? Math.max(...porDia.values()) / n : 0;
  if (n) {
    if (age > PUB_EST.idade) falta.push('dados atualizados: a última medição foi em ' + br(last) + ', há ' + age + ' dias (máximo ' + PUB_EST.idade + ')');
    if (gap > PUB_EST.lacuna) falta.push('sem intervalos maiores que ' + PUB_EST.lacuna + ' dias (há um de ' + gap + ' dias)');
    if (recentes < PUB_EST.recentes) falta.push(PUB_EST.recentes + ' dias com medição nos últimos 30 (há ' + recentes + ')');
    if (pico > PUB_EST.pico) falta.push('medições menos concentradas: um único dia reúne ' + Math.round(pico * 100) + '% delas (máximo ' + PUB_EST.pico * 100 + '%)');
  }
  const media = n ? amostra.reduce((t, r) => t + r.glucose, 0) / n : null;
  let conf = null;
  if (n && !falta.length) {
    const lim = x => Math.max(0, Math.min(1, x)), sem = Array.from({ length: 13 }, () => 0), per = [0, 0, 0, 0];
    datas.forEach(d => sem[Math.floor((H - num(d)) / 7)]++);
    v.forEach(x => { if (x.hora) per[Math.floor(parseInt(x.time, 10) / 6)]++; });
    const comHora = per.reduce((s, x) => s + x, 0) || 1;
    const c = { quantidade: lim(n / 180), dias: lim(datas.length / 90), semanas: sem.filter(x => x >= 3).length / 13,
      intervalos: lim((30 - gap) / 23), atualidade: lim((15 - age) / 13),
      periodos: per.reduce((s, x) => s + lim(x / comHora / 0.15), 0) / 4, concentracao: lim((0.2 - pico) / 0.15) };
    let score = Math.round(Object.keys(c).reduce((s, k) => s + c[k] * PUB_EST.pesos[k], 0));
    /* dias, semanas ou períodos abaixo de metade da referência: nunca "alta", por mais medições que existam */
    if (Math.min(c.dias, c.semanas, c.periodos) < 0.5) score = Math.min(score, PUB_EST.alta - 1);
    const lv = score >= PUB_EST.alta ? 3 : score >= PUB_EST.moderada ? 2 : 1;
    conf = { score, lv, txt: ['Baixa', 'Moderada', 'Alta'][lv - 1], partes: c };
  }
  return { amostra, ok: !!conf, falta, n, days: datas.length, first, last, age, gap, mean: media, conf };
}
function pubEstFalta() {
  try { const e = est90(); return e.ok ? '' : ' <b>O que falta:</b> ' + e.falta.join('; ') + '.'; } catch (e) { return ''; }
}

/* Níveis de hipoglicemia (consenso internacional): nível 1 = a partir de 54 e abaixo de 70 mg/dL; nível 2 = abaixo de 54; nível 3 = evento grave que exigiu a ajuda de outra pessoa,
   qualquer que seja o valor (marcação "hipo3" feita pela pessoa no registro). Só conta e descreve; não recomenda conduta. */
/* Regra do evento de nível 3 (contagem descritiva, não é diagnóstico nem classificação de gravidade): considera só registros marcados "hipo3" pela pessoa, qualquer que seja a glicemia.
   Ordenados por horário, o primeiro registro abre um evento e os seguintes até 12 h DEPOIS DELE (janela fixa, sem encadeamento) pertencem ao mesmo evento; o próximo registro depois disso abre outro evento.
   Registro sem horário válido não pode ser agrupado: conta como evento isolado e é informado à parte. A janela de 12 h é uma escolha operacional de contagem, a ser revista por profissional. */
const PUB_HIPO3_JANELA = 12 * 3600e3;
function pubHipoNiveisContagem(cur) {
  const n1 = cur.filter(r => r.glucose >= LIM.vlow && r.glucose < LIM.low).length, n2 = cur.filter(r => r.glucose < LIM.vlow).length;
  const marc = cur.filter(r => (r.marks || []).includes('hipo3')), com = marc.map(r => r.ts).filter(t => typeof t === 'number' && isFinite(t) && t > 0).sort((a, b) => a - b), sem = marc.length - com.length;
  let n3 = 0, ini = null;
  com.forEach(ts => { if (ini === null || ts - ini > PUB_HIPO3_JANELA) { n3++; ini = ts; } });
  return { n1, n2, n3: n3 + sem, n3reg: marc.length, n3sem: sem };
}
function pubHipoNiveis(M) {
  const c = pubHipoNiveisContagem((M && M.cur) || []);
  return `<h3 class="an-sub">Níveis de hipoglicemia · ${esc(M.rl)}</h3><div class="an-split"><div class="an-chip ${c.n1 ? 'alert' : ''}">Nível 1 (a partir de 54 e abaixo de 70 mg/dL): <b>${c.n1}</b> medições</div><div class="an-chip ${c.n2 ? 'alert' : ''}">Nível 2 (abaixo de 54): <b>${c.n2}</b> medições</div><div class="an-chip ${c.n3 ? 'alert' : ''}">Nível 3 (marcado por você: precisei de ajuda de outra pessoa): <b>${c.n3}</b> ${c.n3 === 1 ? 'agrupamento' : 'agrupamentos'} de registros</div></div>${anNote(`Os níveis 1 e 2 contam medições. O nível 3 depende de informação fornecida por você e da sua marcação manual (não é diagnóstico nem classificação automática) e a contagem é de agrupamentos de registros marcados manualmente, não uma determinação automática de episódios clínicos: pela janela operacional de contagem, registros marcados dentro de 12 horas a partir do primeiro entram no mesmo agrupamento, qualquer que seja a glicemia.${c.n3sem ? ' ' + c.n3sem + ' registro(s) marcado(s) sem horário válido foram contados isoladamente.' : ''}`)}`;
}

/* Origem da cópia de segurança: o app público grava origem "registro" no arquivo (campo novo e opcional; o formato principal não muda). Cópias antigas ou do app oficial não têm o campo.
   A restauração entre variantes continua permitida: a origem só é mostrada na tela de restauração. */
function pubOrigemTxt(x) {
  const o = x && x.origem, nome = { registro: 'GLUXO Registro (versão pública)', oficial: 'GLUXO oficial', teste: 'GLUXO de testes' }[o];
  return ' <b>Origem da cópia:</b> ' + (nome || 'não identificada (GLUXO oficial ou versão anterior)') + '. Você pode restaurar entre as versões; nada é apagado sem a sua confirmação.';
}

/* ---------- Hipoglicemia no app público: classificação, alerta visual, episódio, histórico e encaminhamento de emergência. Sem cronômetro, intervalo de reavaliação, aviso automático de nova medição ou orientação de tratamento. ---------- */
function hypoWatch() { }
function hypoTick() { }
function hypoBanner() {
  if (!alCfg().bHypo) return '';
  const st = hypoState(); if (!st || S.hypoOff[st.id]) return '';
  const g = st.last.glucose;
  return `<div class="banner hypo" role="alert"><div><b>${g >= LIM.low ? '⚠ Acompanhamento de hipoglicemia' : '⚠ Hipoglicemia'}:</b> <b class="num">${f0(g)}</b> mg/dL às ${st.last.time}${g < LIM.vlow ? ' · muito baixa' : ''}.<div style="margin-top:4px">${st.protocol ? 'Siga o plano combinado com seu médico.' : 'Aguardando confirmação da recuperação'}</div><div style="margin-top:2px;opacity:.95">${st.protocol ? '' : `A medição já voltou a ${LIM.low} mg/dL ou mais. O episódio permanece salvo até sua confirmação.`}</div></div><div class="hy-btns"><button class="btn sm" data-act="hypo-open">Abrir</button><button class="btn sm ghost" data-act="hypo-off">Dispensar</button></div></div>`;
}
/* Conteúdo educativo do protocolo (sem conduta de tratamento, sem interpretação das medições). */
function hypoEduHTML() {
  return `<div class="hpt-info"><h3>O que é hipoglicemia?</h3><p>É a queda da glicose no sangue, geralmente abaixo de ${LIM.low} mg/dL, podendo causar sintomas como tremor, suor, fome, tontura e confusão.</p></div>
    <div class="hpt-info"><h3>Orientações</h3><p>Siga o plano de hipoglicemia combinado com seu médico.</p><p class="dim">Este conteúdo é educativo e não substitui a orientação médica.</p></div>
    <div class="hc-em" role="note"><span class="hc-emi">${hyIc('alarm', 36)}</span><p><b>Emergência:</b> se houver confusão intensa, convulsão, desmaio ou dificuldade para engolir, peça ajuda agora (SAMU 192).</p></div>`;
}
function hypoCardHTML(st) {
  const g = st.last.glucose, act = !!st.protocol, n = st.ep.length, rec = g >= LIM.low;
  return `<section class="hc${rec ? ' ok' : ''}" aria-label="Protocolo de hipoglicemia">
    <header class="hc-h"><span class="hc-ht">${hyIc('warn', 30)}<b>Hipoglicemia</b></span><span class="hc-pill">${hyIc('pulse', 20)}EPISÓDIO ATIVO</span></header>
    <div class="hc-p">
      <div class="hc-g"><span class="hc-gk">Última medição</span><span class="hc-n num">${f0(g)}<small>mg/dL</small></span><span class="hc-gl">às <span class="num">${esc(st.last.time || '—')}</span></span>${badge(g, st.last.context)}</div>
    </div>
    ${act ? '' : `<div class="hc-wait"><b>Aguardando confirmação</b><span>A glicemia voltou a ${LIM.low} mg/dL ou mais. Confirme a recuperação ou continue registrando.</span></div>`}
    ${htHTML()}
    <div class="hc-ac">
      <button type="button" class="hc-a main" data-he="reg">${hyIc('plus', 34)}<span>Registrar glicemia</span></button>
      <button type="button" class="hc-a" data-he="proto">${hyIc('book', 30)}<span>Ver orientações</span></button>
      <button type="button" class="hc-a" data-he="view-act">${hyIc('list', 30)}<span>Ver episódio</span><small>(${n} ${n === 1 ? 'medição' : 'medições'})</small></button>
      <button type="button" class="hc-a" data-he="discard">${hyIc('ok', 30)}<span>Encerrar episódio</span></button>
    </div></section>`;
}
function hypoSheet(conf) {
  const st = hypoState();
  if (st) { const okm = conf ? `<div class="hy-ok" role="status">✓ Registrado às <b class="num">${conf.time}</b>: <b class="num">${f0(conf.g)}</b> mg/dL (medição ${conf.n}).</div>` : ''; return `<div id="hypo-sheet">${okm}${hypoCardHTML(st)}<button class="btn full" type="button" data-act="close" style="margin-top:12px">Fechar</button></div>`; }
  return `<div id="hypo-sheet"><h2>Protocolo de hipoglicemia</h2><p class="hint" style="margin:0 0 12px">Conteúdo educativo e opcional. Nenhum episódio ativo no momento.</p>
  ${hypoEduHTML()}${htHTML()}
  <h3 class="hpt-h2">Registrar glicemia</h3>
  <form id="hypo-form" class="hy-reg" novalidate>
    <div class="hy-line"><input class="in hy-in" id="hy-g" inputmode="decimal" autocomplete="off" placeholder="mg/dL" aria-label="Resultado da glicemia em mg/dL"><button class="btn pri hy-go" type="submit">Registrar agora</button></div>
    <p class="err" id="hy-err" role="alert" style="min-height:18px;margin:6px 0 0"></p>
  </form>
  <button class="btn full" type="button" data-act="close" style="margin-top:14px">Fechar</button></div>`;
}
