/* Linha do tempo terapêutica: núcleo (diff do tratamento, esquemas, log antigo, filtros, janela glicêmica) */
const T = require('../src/timeline-core.js');
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok    ' : 'FALHOU ') + m); if (!c) fail++; };
const mk = (d, t) => new Date(d + 'T' + (t || '12:00') + ':00').getTime();
const base = () => ({ types: ['insulina', 'remedios'], insulin: [{ id: 'a', name: 'Glargina', role: 'basal', dose: '20 U', times: ['22:00'], days: [] }, { id: 's', name: 'Modelo', role: 'rapida', sug: true, times: [] }], meds: [{ id: 'm', name: 'Metformina', role: 'oral', dose: '500 mg', times: ['08:00'], days: [] }], others: [], pump: { model: '', lastChange: '' } });
const P0 = base(), S0 = T.thSnap(P0), t0 = mk('2026-11-01', '10:00');
ok(T.thDiff(S0, T.thSnap(base()), t0).length === 0, 'sem mudança → nenhum evento (base não vira histórico retroativo)');
let P = base(); P.insulin[0].dose = '22 U';
let ev = T.thDiff(S0, T.thSnap(P), t0); ok(ev.length === 1 && ev[0].cat === 'dose' && ev[0].from === '20 U' && ev[0].to === '22 U', 'alteração de dose: de → para');
P = base(); P.insulin[0].times = ['21:00']; ev = T.thDiff(S0, T.thSnap(P), t0); ok(ev.length === 1 && ev[0].cat === 'schedule' && ev[0].from === '22:00' && ev[0].to === '21:00', 'alteração de horário');
P = base(); P.insulin[0].role = 'mista'; ev = T.thDiff(S0, T.thSnap(P), t0); ok(ev.length === 1 && ev[0].cat === 'type', 'mudança de tipo de insulina');
P = base(); P.insulin[0].name = 'Degludeca'; ev = T.thDiff(S0, T.thSnap(P), t0); ok(ev.length === 1 && ev[0].cat === 'swap' && ev[0].from === 'Glargina', 'substituição (nome)');
P = base(); P.meds[0].paused = true; ev = T.thDiff(S0, T.thSnap(P), t0); ok(ev.length === 1 && ev[0].cat === 'pause' && ev[0].groups[0] === 'med', 'suspensão de medicamento');
const Sp = T.thSnap(P); P = base(); ev = T.thDiff(Sp, T.thSnap(P), t0); ok(ev.length === 1 && ev[0].cat === 'resume', 'retomada');
P = base(); P.insulin[1].sug = false; ev = T.thDiff(S0, T.thSnap(P), t0); ok(ev.length === 1 && ev[0].cat === 'start' && ev[0].flags.includes('confirmado'), 'item de modelo só vira início ao ser confirmado');
P = base(); P.insulin.push({ id: 'n', name: 'Lispro', role: 'rapida', dose: '', times: [], days: [] }); P.insulin.push({ id: 'z', name: 'Sugestão2', sug: true, times: [] }); ev = T.thDiff(S0, T.thSnap(P), t0); ok(ev.length === 1 && ev[0].cat === 'start' && ev[0].name === 'Lispro', 'novo item = início; sugestão nova não conta');
P = base(); P.insulin = P.insulin.filter(x => x.id !== 'a'); ev = T.thDiff(S0, T.thSnap(P), t0); ok(ev.length === 1 && ev[0].cat === 'end', 'remoção = encerramento (evento fica)');
P = base(); P.insulin[1].sug = true; P.insulin = P.insulin.filter(x => x.id !== 's'); ok(T.thDiff(S0, T.thSnap(P), t0).length === 0, 'remover sugestão não vira evento');
P = base(); P.types = ['insulina']; ev = T.thDiff(S0, T.thSnap(P), t0); ok(ev.length === 1 && ev[0].cat === 'scheme' && /medicamentos/.test(ev[0].from), 'mudança de tipos de tratamento');
P = base(); P.insulin[0].times = ['22:00', '06:00']; P.insulin[0].guess = ['06:00']; ok(T.thDiff(S0, T.thSnap(P), t0).length === 0, 'horário "a confirmar" não é horário registrado');
/* correções seguidas viram um evento; voltar ao valor original some */
let L = []; P = base(); P.insulin[0].dose = '2 U'; L = T.thAppend(L, T.thDiff(S0, T.thSnap(P), t0));
const S1 = T.thSnap(P); P.insulin[0].dose = '22 U'; L = T.thAppend(L, T.thDiff(S1, T.thSnap(P), t0 + 120000));
ok(L.length === 1 && L[0].from === '20 U' && L[0].to === '22 U', 'correção em poucos minutos funde: 20 U → 22 U');
const S2 = T.thSnap(P); P.insulin[0].dose = '20 U'; L = T.thAppend(L, T.thDiff(S2, T.thSnap(P), t0 + 240000)); ok(L.length === 0, 'voltou ao valor original dentro da janela: sem evento');
P = base(); P.insulin[0].dose = '22 U'; L = T.thAppend([], T.thDiff(S0, T.thSnap(P), t0)); const S3 = T.thSnap(P); P.insulin[0].dose = '24 U'; L = T.thAppend(L, T.thDiff(S3, T.thSnap(P), t0 + 86400000));
ok(L.length === 2, 'alterações em dias diferentes ficam separadas');
/* log antigo */
const lg = T.thFromLog([{ ts: mk('2026-09-01'), txt: 'Adicionou: Glargina' }, { ts: mk('2026-09-02'), txt: 'Ligou o lembrete de: Glargina' }, { ts: mk('2026-09-03'), txt: 'Suspendeu: Metformina' }, { ts: mk('2026-09-04'), txt: 'Renomeou: A → B' }, { ts: mk('2026-09-05'), txt: 'Adicionou sugestões do modelo MODY (2 itens a confirmar)' }], P0);
ok(lg.length === 3 && lg[0].cat === 'start' && lg[0].groups[0] === 'insulin' && lg[1].cat === 'pause' && lg[1].groups[0] === 'med' && lg.every(e => e.flags.includes('parcial')), 'log antigo: só eventos terapêuticos, marcados como parciais');
/* esquemas */
const sch = [{ id: '1', name: 'A', start: '2026-01-10', end: '2026-03-01', basalInsulin: 'Glargina', basalDose: '16 U' }, { id: '2', name: 'B', start: '2026-03-02', end: '', basalInsulin: 'Glargina', basalDose: '18 U' }, { id: '3', name: 'Ex', example: true, start: '2026-01-01' }, { id: '4', name: 'Sem data', start: '' }];
const se = T.thSchemeEvents(sch, '2026-11-28', x => x.example === true);
ok(se.some(e => e.id === 'sch:1:s') && se.some(e => e.id === 'sch:1:e') && se.some(e => e.id === 'sch:2:s') && !se.some(e => e.id === 'sch:2:e') && !se.some(e => /3/.test(e.id)), 'esquemas: início/fim; exemplo excluído; esquema em uso sem fim');
const b = se.find(e => e.id === 'sch:2:s'); ok(b.prevName === 'A' && b.changes.length === 1 && b.changes[0].from === '16 U' && b.flags.includes('dose'), 'mudança de esquema traz dose anterior e nova');
const un = se.find(e => e.ts === null); ok(un && un.flags.includes('sem-data'), 'esquema sem data válida fica sinalizado (sem data)');
/* lista e filtros */
const all = T.thTimeline(L.concat(lg), sch, '2026-11-28', x => x.example === true);
const tss = all.filter(e => e.ts != null).map(e => e.ts); ok(tss.every((x, i) => i === 0 || tss[i - 1] >= x), 'ordenação cronológica (mais recente primeiro)'); ok(all[all.length - 1].ts === null, 'evento sem data vai para o fim');
ok(T.thFilter(all, { kind: 'dose' }).every(e => T.thKinds(e).has('dose')) && T.thFilter(all, { kind: 'dose' }).length >= 3, 'filtro de doses (inclui esquema com dose alterada)');
ok(T.thFilter(all, { kind: 'suspend' }).some(e => e.cat === 'pause') && T.thFilter(all, { kind: 'suspend' }).some(e => e.id === 'sch:1:e'), 'filtro de suspensões');
ok(T.thFilter(all, { from: '2026-09-01', to: '2026-09-30' }).length === 3 && !T.thFilter(all, { from: '2026-09-01' }).some(e => e.ts === null), 'período personalizado; sem data fora do filtro de período');
ok(T.thFilter(all, { kind: 'insulin' }).every(e => e.groups.includes('insulin')), 'filtro de insulinas');
ok(/20 U → 22 U/.test(T.thDesc(L[0])) && /Mudança de esquema: A → B/.test(T.thDesc(b)), 'descrição objetiva');
/* glicemia */
const evg = { id: 'x', ts: mk('2026-11-10', '08:00'), dateOnly: false, cat: 'dose' };
const R = []; for (let d = 1; d <= 20; d++) { const dd = '2026-11-' + String(d).padStart(2, '0'); R.push({ ts: mk(dd, '07:00'), date: dd, glucose: d < 10 ? 150 : 120, context: 'jejum' }, { ts: mk(dd, '13:00'), date: dd, glucose: d < 10 ? 200 : 110 }); }
R.push({ ts: mk('2026-11-10', '09:00'), date: '2026-11-10', glucose: 60 }, { ts: mk('2026-11-10', '12:00'), date: '2026-11-10', glucose: 100, noTime: true });
const o = { days: 14, now: mk('2026-11-28', '12:00'), low: 70, high: r => r.context === 'jejum' ? 130 : 180 };
const g = T.thGlyc(evg, R, [{ id: 'y', ts: mk('2026-11-12'), name: 'Outra', cat: 'dose' }], o);
ok(g.before.n === 19 && g.after.n === 22, 'janela: 19 registros antes e 22 depois');
ok(g.ambig === 1, 'medição sem horário no dia do evento não é classificada');
ok(Math.abs(g.before.span - 9.04) < 0.05 && g.before.span < 14, 'período anterior limitado ao que existe (primeira medição em 01/11)');
ok(g.after.hypo === 1 && g.before.hypo === 0, 'contagem de hipoglicemia');
ok(g.others.length === 1 && g.others[0].id === 'y', 'outras alterações no mesmo período são apontadas');
ok(g.enough && g.delta < 0, 'diferença descritiva só com dados suficientes');
const g2 = T.thGlyc({ id: 'z', ts: mk('2026-11-27', '08:00'), dateOnly: false }, R, [], o); ok(g2.after.n <= 1 && !g2.enough && g2.delta === null && g2.partialAfter, 'poucos dados depois: sem diferença e janela parcial sinalizada');
const g3 = T.thGlyc({ id: 'd', ts: mk('2026-11-10', '00:00'), dateOnly: true }, R, [], o); ok(g3.ambig >= 3 && g3.before.n === 18 && g3.after.n >= 20, 'evento só com data: o dia do evento fica de fora');
ok(T.thGlyc({ id: 'n', ts: null }, R, [], o) === null, 'evento sem data não tem janela');
ok(T.thClean({ cat: 'xx', origin: 'zz', groups: ['insulin', 'foo'], ts: 'abc' }).cat === 'other' && T.thClean({ ts: 'abc' }).ts === null, 'limpeza de dados salvos inválidos');
console.log(fail ? '\n' + fail + ' falha(s)' : '\ntudo certo'); process.exit(fail ? 1 : 0);
