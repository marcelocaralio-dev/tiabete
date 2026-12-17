/* ================= Exames: histórico individual por exame (lógica pura) =================
   Não cria base nova: lê os mesmos registros de S.exams (laudos enviados e resultados cadastrados à mão) e agrupa os itens pelo nome do exame.
   Nada aqui converte unidades, preenche referências ou classifica resultados além do que o próprio laboratório informou. */
const EH_CATS = ['Controle glicêmico', 'Perfil lipídico', 'Função renal', 'Tireoide', 'Fígado', 'Hemograma', 'Vitaminas e minerais', 'Outros'];
/* Nomes equivalentes de um mesmo exame (sobre a chave já normalizada por examKey). Só agrupa nomes, nunca valores. */
const EH_GROUPS = [
  [/\b(hemoglobina (glicada|glicosilada)|glico ?hemoglobina|hba ?1 ?c|a1c)\b/, 'hemoglobina glicada', 'Hemoglobina glicada (HbA1c)'],
  [/^(glicemia|glicose)( (de|em))? jejum$|^(glicemia|glicose)$/, 'glicemia de jejum', 'Glicemia de jejum'],
  [/^creatinina( serica| plasmatica| sanguinea)?$/, 'creatinina', 'Creatinina'],
  [/(filtracao glomerular|\begfr\b|\btfg\b|\bvfg\b|ckd epi)/, 'taxa de filtracao glomerular estimada', 'Taxa de filtração glomerular estimada'],
  [/(relacao|razao) albumina|\brac\b|albumina creatinina/, 'relacao albumina creatinina', 'Relação albumina/creatinina (urina)'],
  [/^(micro)?albuminuria|microalbumin/, 'albuminuria', 'Albuminúria']
];
const EH_CAT_RX = [
  ['Controle glicêmico', /glicemia|glicose|hemoglobina glicada|\bhba|insulina|peptideo c|frutosamina|homa/],
  ['Perfil lipídico', /colesterol|\bldl\b|\bhdl\b|\bvldl\b|triglic|lipid/],
  ['Função renal', /creatinina|ureia|filtracao|cistatina|albumin|\brac\b|acido urico/],
  ['Tireoide', /\btsh\b|\bt4\b|\bt3\b|tireo|\btpo\b/],
  ['Fígado', /\btgo\b|\btgp\b|\bast\b|\balt\b|\bggt\b|gama ?gt|gama glutamil|bilirrubin|fosfatase|transaminase/],
  ['Hemograma', /hemoglobina|hemacias|leucocit|plaquet|hematocrit|hemograma|\bvcm\b|\bhcm\b|\brdw\b/],
  ['Vitaminas e minerais', /vitamina|\bb12\b|ferro|ferritina|magnesio|calcio|zinco|folato|acido folico/]
];
const ehKeyOf = it => (it && (it.key || examKey(it.name))) || '';
function ehGroup(it) {
  const k = ehKeyOf(it);
  for (const g of EH_GROUPS) if (g[0].test(k)) return { key: g[1], name: g[2] };
  return { key: k, name: (it && it.name) || k };
}
const ehGroupKey = it => ehGroup(it).key;
/* Categoria só organiza a tela (agrupamento por nome); não é classificação clínica. */
function ehCategory(key) { for (const [c, rx] of EH_CAT_RX) if (rx.test(key)) return c; return 'Outros'; }
/* Unidade só é comparada como texto (maiúsculas, espaços e µ/μ não importam). Não existe conversão. */
const ehUnit = u => String(u == null ? '' : u).toLowerCase().replace(/[µμ]/g, 'u').replace(/\s+/g, '');
const ehBr = d => d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '';
const ehRound = x => Math.round(x * 1e9) / 1e9;

/* Série por exame: { list (mais recente primeiro), by, undated } */
function ehSeries(exams) {
  const by = {}; let undated = 0;
  (exams || []).forEach(e => {
    if (!e || !Array.isArray(e.items)) return;
    e.items.forEach((it, idx) => {
      if (!it) return;
      if (!e.date) { undated++; return; }
      const g = ehGroup(it); if (!g.key) return;
      const p = {
        id: e.id + '#' + idx, examId: e.id, idx, date: e.date, ts: Date.parse(e.date + 'T12:00:00'), addedAt: e.addedAt || 0, lab: e.lab || '', manual: e.source === 'manual', fileName: e.fileName || '',
        name: it.name || g.name, value: isNum(it.value) ? it.value : null, text: it.text || '', unit: it.unit || '', uk: ehUnit(it.unit),
        refLow: isNum(it.refLow) ? it.refLow : null, refHigh: isNum(it.refHigh) ? it.refHigh : null, refText: it.refText || '', flag: it.flag || 'indeterminado', note: it.note || ''
      };
      (by[g.key] = by[g.key] || { key: g.key, name: g.name, cat: ehCategory(g.key), points: [] }).points.push(p);
    });
  });
  const list = Object.values(by);
  list.forEach(s => {
    s.points.sort((a, b) => a.ts - b.ts || a.addedAt - b.addedAt || a.idx - b.idx);
    const last = s.points[s.points.length - 1]; if (last.name && s.name === last.name) { /* nome já é o do exame */ } else if (!EH_GROUPS.some(g => g[1] === s.key)) s.name = last.name || s.name;
    const us = {};
    s.points.forEach(p => { if (p.value == null) return; const u = us[p.uk] = us[p.uk] || { uk: p.uk, label: p.unit, n: 0, last: 0 }; u.n++; u.last = p.ts; u.label = p.unit; });
    s.units = Object.values(us).sort((a, b) => b.last - a.last);
  });
  list.sort((a, b) => b.points[b.points.length - 1].ts - a.points[a.points.length - 1].ts || a.name.localeCompare(b.name, 'pt'));
  return { list, by, undated };
}
const ehSlice = (points, from) => from ? points.filter(p => p.date >= from) : points;
/* Unidade principal: a do resultado numérico mais recente. */
function ehPrimaryUnit(points) { for (let i = points.length - 1; i >= 0; i--) if (points[i].value != null) return points[i].uk; return null; }
const ehOfUnit = (points, uk) => points.filter(p => p.value != null && p.uk === uk);

/* Diferença entre dois resultados: só quando os dois são numéricos e estão na mesma unidade. */
function ehDelta(a, b) {
  if (!a || !b || a.value == null || b.value == null) return { ok: false, why: 'Pelo menos um dos resultados não é numérico.' };
  if (a.uk !== b.uk) return { ok: false, why: `Unidades diferentes (${a.unit || 'sem unidade'} e ${b.unit || 'sem unidade'}). O app não converte unidades.` };
  const delta = ehRound(b.value - a.value);
  return { ok: true, delta, pct: a.value !== 0 ? ehRound(delta / Math.abs(a.value) * 100) : null, dir: delta > 0 ? 'subiu' : delta < 0 ? 'desceu' : 'igual' };
}
/* Situação frente à referência informada naquele resultado (nada de referência própria do app). */
function ehRef(p) {
  const lo = p.refLow, hi = p.refHigh, has = lo != null || hi != null;
  const text = p.refText || (!has ? '' : lo != null && hi != null ? ehNumTxt(lo) + '–' + ehNumTxt(hi) : hi != null ? 'até ' + ehNumTxt(hi) : 'a partir de ' + ehNumTxt(lo));
  if (p.value != null && has) return { st: p.value < (lo == null ? -Infinity : lo) ? 'abaixo' : p.value > (hi == null ? Infinity : hi) ? 'acima' : 'dentro', text, src: 'numérica' };
  if (p.flag === 'normal') return { st: 'dentro', text, src: 'laudo' };
  if (p.flag === 'baixo') return { st: 'abaixo', text, src: 'laudo' };
  if (p.flag === 'alto') return { st: 'acima', text, src: 'laudo' };
  return { st: 'sem', text, src: '' };
}
const ehNumTxt = v => v == null ? '—' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
/* Faixa única para desenhar no gráfico: só se TODOS os pontos tiverem a mesma referência numérica. */
function ehSharedRef(points) {
  if (!points.length) return null; const f = points[0];
  if (f.refLow == null && f.refHigh == null) return null;
  return points.every(p => p.refLow === f.refLow && p.refHigh === f.refHigh) ? { lo: f.refLow, hi: f.refHigh } : null;
}
/* Tendência numérica entre os dois últimos resultados compatíveis. */
function ehTrend(points) { const n = points.filter(p => p.value != null); if (n.length < 2) return null; const a = n[n.length - 2], b = n[n.length - 1], d = ehDelta(a, b); return { from: a, to: b, ...d }; }
/* Comparação de 2 ou mais resultados do mesmo exame. */
function ehCompare(points) {
  const ps = points.slice().sort((a, b) => a.ts - b.ts || a.addedAt - b.addedAt);
  if (ps.length < 2) return { ok: false, why: 'Escolha pelo menos dois resultados.' };
  if (ps.some(p => p.value == null)) return { ok: false, why: 'Há resultado sem valor numérico na seleção, então não há diferença a calcular.', rows: ps };
  const us = [...new Set(ps.map(p => p.uk))];
  if (us.length > 1) return { ok: false, why: 'Os resultados escolhidos estão em unidades diferentes (' + [...new Set(ps.map(p => p.unit || 'sem unidade'))].join(', ') + '). O app não faz conversão de unidades: compare só resultados na mesma unidade.', rows: ps };
  const labs = [...new Set(ps.map(p => p.lab).filter(Boolean))];
  const rows = ps.map((p, i) => ({ p, prev: i ? ehDelta(ps[i - 1], p) : null, first: i ? ehDelta(ps[0], p) : null }));
  return { ok: true, rows, labsDiffer: labs.length > 1 || (labs.length === 1 && ps.some(p => !p.lab)), refsDiffer: !ehSharedRef(ps) && ps.some(p => p.refLow != null || p.refHigh != null) };
}

/* ---------- cadastro manual ---------- */
function ehParse(s) { s = String(s == null ? '' : s).trim(); if (!s) return { empty: true }; if (!/^-?\d+([.,]\d+)?$/.test(s.replace(/\s/g, ''))) return { bad: true }; /* sem separador de milhar: evita ler "5,,3" como 53 */
  const n = parseNum(s); return isNum(n) ? { n } : { bad: true }; }
/* Valida os campos do formulário. Devolve { err } ou { item, date, lab }. Nada é preenchido por conta própria. */
function ehCheck(f, today, opt = {}) {
  const name = String(f.name || '').trim().slice(0, 90); if (!opt.keepName && !name) return { err: 'Informe o nome do exame.' };
  const date = f.date ? parseDate(f.date) : ''; if (!opt.noDate) { if (!date) return { err: 'Informe uma data de realização válida.' }; if (date > today) return { err: 'A data não pode ser futura.' }; if (date < '1990-01-01') return { err: 'Data anterior a 1990 não é aceita.' }; }
  const raw = String(f.result || '').trim(); if (!raw) return { err: 'Informe o resultado.' };
  const rv = ehParse(raw); let value = null, text = '';
  if (rv.n != null) value = rv.n; else if (/\d/.test(raw)) return { err: 'Não entendi o resultado numérico. Use só o número (ex.: 5,8). Para resultado em texto, escreva sem números (ex.: Negativo).' }; else text = raw.slice(0, 80);
  const lo = ehParse(f.refLow), hi = ehParse(f.refHigh); if (lo.bad || hi.bad) return { err: 'Os limites da referência precisam ser números.' };
  if (lo.n != null && hi.n != null && lo.n > hi.n) return { err: 'O limite inferior da referência é maior que o superior.' };
  const it = { value, text, unit: String(f.unit || '').trim().slice(0, 24), refLow: lo.n != null ? lo.n : null, refHigh: hi.n != null ? hi.n : null, refText: String(f.refText || '').trim().slice(0, 90), note: String(f.note || '').trim().slice(0, 600) };
  if (!opt.keepName) { it.name = name; it.key = examKey(name); }
  return { item: it, date, lab: String(f.lab || '').trim().slice(0, 80), name };
}
/* Registro novo no mesmo formato dos laudos: um exame com um item. */
function ehManualRecord(f, today, id, now) {
  const c = ehCheck(f, today); if (c.err) return c;
  const it = { ...c.item, flagModel: '' }; it.flag = examFlag(it);
  return { rec: { id, addedAt: now, hash: 'manual-' + id, fileName: 'Registro manual', source: 'manual', date: c.date, lab: c.lab, title: c.name, items: [it], summary: '', attention: [], questions: [] } };
}
/* Edição de um resultado: no registro manual muda também data e laboratório; no laudo enviado, só o item (data e laboratório são do laudo). */
function ehApplyEdit(rec, idx, f, today) {
  const manual = rec.source === 'manual', old = rec.items[idx]; if (!old) return { err: 'Resultado não encontrado.' };
  const c = ehCheck({ ...f, name: f.name || old.name }, today, { keepName: !manual, noDate: !manual });
  if (c.err) return c;
  const it = { ...old, ...c.item }; it.flag = examFlag({ ...it, flagModel: it.value === old.value && it.text === old.text ? old.flagModel : '' });
  const items = rec.items.slice(); items[idx] = it;
  return { rec: manual ? { ...rec, items, date: c.date, lab: c.lab, title: c.name } : { ...rec, items } };
}
/* Excluir um resultado: registro manual sai inteiro; num laudo, só o item (e o laudo se era o último). Outros resultados nunca são tocados. */
function ehRemove(rec, idx) {
  if (rec.source === 'manual' || rec.items.length <= 1) return { del: true };
  return { rec: { ...rec, items: rec.items.filter((_, i) => i !== idx) } };
}

/* ---------- pedido à IA (usa só o que está cadastrado) ---------- */
const EH_AI_RULES = `Regras:
- Use SOMENTE os resultados listados abaixo. Não invente valores, datas, referências nem resultados ausentes.
- Não faça diagnóstico, não classifique a pessoa, não indique medicamentos, doses nem mudanças de tratamento. Linguagem prudente.
- Referências laboratoriais variam conforme método, laboratório, idade, sexo e contexto: trate a referência informada como a de cada laudo, não como regra geral.
- Não converta unidades. Só compare resultados na mesma unidade; se houver unidades diferentes, diga que não são comparáveis diretamente.
- Texto em português do Brasil, simples, sem markdown, sem listas com símbolos; parágrafos curtos.`;
const EH_AI_TASK = {
  sobre: 'Explique em linguagem simples o que cada exame abaixo mede e os termos laboratoriais que aparecem, em termos gerais. Não interprete os valores desta pessoa como diagnóstico.',
  mudancas: 'Descreva as mudanças numéricas entre os resultados compatíveis (mesma unidade), citando datas e números. Aponte quando referências ou laboratórios diferem entre as datas. Não diga se a mudança é boa ou ruim em termos clínicos.',
  consulta: 'Escreva de 5 a 8 perguntas úteis para a pessoa levar à consulta com um profissional de saúde, baseadas nos resultados cadastrados. Uma pergunta por linha.',
  compartilhar: 'Organize os resultados abaixo num resumo objetivo para compartilhar com um profissional de saúde: para cada exame, datas, valores, unidades e referências informadas, mais a variação numérica entre resultados compatíveis. Sem opinião clínica.'
};
function ehLines(series, from) {
  return series.slice(0, 40).map(s => {
    const pts = ehSlice(s.points, from), byU = {}; pts.forEach(p => { (byU[p.uk] = byU[p.uk] || []).push(p); });
    const groups = Object.values(byU), multi = groups.length > 1;
    return groups.map(g => `- ${s.name}${multi ? ' [unidade ' + (g[0].unit || 'sem unidade') + ']' : ''}: ` + g.slice(-30).map(p => `${ehBr(p.date)} = ${p.value != null ? ehNumTxt(p.value) : p.text}${p.unit ? ' ' + p.unit : ''}${ehRef(p).text ? ' [ref. informada ' + ehRef(p).text + ']' : ''}${p.lab ? ' [' + p.lab + ']' : ''}${p.note ? ' (obs.: ' + p.note.slice(0, 120) + ')' : ''}`).join(' → ')).join('\n');
  }).join('\n');
}
/* @clinico:inicio */
function ehAiPrompt(kind, series, from, scope) {
  return `Você ajuda uma pessoa adulta que acompanha o diabetes a organizar e entender resultados de exames laboratoriais, no app GLUXO.\nTarefa: ${EH_AI_TASK[kind] || EH_AI_TASK.sobre}\n${EH_AI_RULES}\nEscopo: ${scope || 'exames selecionados'}.\nRESULTADOS CADASTRADOS:\n${ehLines(series, from)}`;
}
/* @clinico:fim */

if (typeof module !== 'undefined' && module.exports) module.exports = { ehSeries, ehSlice, ehGroup, ehGroupKey, ehCategory, ehUnit, ehDelta, ehRef, ehSharedRef, ehTrend, ehCompare, ehCheck, ehManualRecord, ehApplyEdit, ehRemove, ehPrimaryUnit, ehOfUnit, /* @clinico:inicio */ehAiPrompt, /* @clinico:fim */EH_CATS };
