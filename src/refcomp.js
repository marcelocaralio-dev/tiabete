/* ================= Refeições compostas (montar, salvar, reutilizar, histórico) =================
   Reaproveita as estruturas que já existem:
   - alimentos: S.bl.foods (nunca são alterados aqui; só lidos);
   - refeições salvas: S.saved (as antigas, só com carboidratos, continuam funcionando; as compostas ganham "items");
   - bolus: a refeição composta é carregada nos alimentos do dia (S.bl.days) e quem calcula é o blSum/blDose de sempre;
   - histórico: todo registro salvo (S.bl.meals) guarda os alimentos usados; quando veio de uma refeição composta, guarda também o nome dela.
   Regras: dado nutricional ausente no cadastro não vira zero (aparece "—" e a lista do que falta); nada aqui calcula dose,
   sugere insulina ou afirma que um alimento causou alteração na glicemia. */
const MC_NUT = [['carb', 'Carboidratos totais', 'g', 1], ['fiber', 'Fibras', 'g', 1], ['net', 'Carboidratos líquidos', 'g', 1], ['prot', 'Proteínas', 'g', 1], ['fat', 'Gorduras', 'g', 1], ['kcal', 'Calorias', 'kcal', 0]];
const MC_LAB = { carb: 'carboidratos', fiber: 'fibras', prot: 'proteínas', fat: 'gorduras', kcal: 'calorias' };
const MC_WIN = [-120, 240];   /* medições de 2 h antes até 4 h depois do horário registrado da refeição */
const MC_INS = [-60, 30];     /* insulina registrada de 1 h antes até 30 min depois */
const MC_MAXQ = 10000;
const mcNum = v => typeof v === 'number' && isFinite(v) ? v : null;
const mcRound = (v, d = 2) => Math.round(v * Math.pow(10, d)) / Math.pow(10, d);
const mcSaved = () => S.saved || (S.saved = []);
const mcIsComp = m => !!(m && Array.isArray(m.items) && m.items.length);
const mcFmt = (v, d = 1) => v == null ? '—' : blN(v, d);
const mcQty = q => String(mcRound(q || 0, 2)).replace('.', ',');
function mcParse(s) { const t = String(s == null ? '' : s).trim().replace(',', '.'); if (!t) return null; const n = Number(t); return isFinite(n) ? n : null; }

/* ---- cálculo proporcional (mesma conta do blCalc, mas sem transformar dado ausente em zero) ---- */
function mcItemCalc(it) {
  const f = blFood(it.f); if (!f) return null;
  const q = mcNum(it.q) || 0, k = f.basis === 'g' ? q / 100 : (it.u === 'g' && f.gpu > 0 ? q / f.gpu : q), v = {};
  ['carb', 'fiber', 'prot', 'fat', 'kcal'].forEach(n => { const b = mcNum(f[n]); v[n] = b == null ? null : b * k; });
  v.net = v.carb === 0 && f.fiber == null ? 0 : v.carb == null || v.fiber == null ? null : Math.max(0, v.carb - v.fiber); /* mesma definição do app: totais − fibras, por item */
  return { f, v };
}
function mcTotals(items) {
  const t = { n: 0, gone: [], est: false, miss: {}, missBy: [], fnd: 0 };
  MC_NUT.forEach(x => { t[x[0]] = 0; t.miss[x[0]] = 0; });
  (items || []).forEach(it => {
    const c = mcItemCalc(it); t.n++;
    if (!c) { t.gone.push(it.n || 'Alimento removido'); return; }
    if (c.f.est) t.est = true; const lack = []; if (c.v.fiber == null && blZeroSemFibra(c.f)) t.fnd++;
    MC_NUT.forEach(x => { const k = x[0]; if (c.v[k] == null) { t.miss[k]++; if (k !== 'net') lack.push(MC_LAB[k]); } else t[k] += c.v[k]; });
    if (lack.length) t.missBy.push(c.f.name + ': ' + lack.join(', '));
  });
  const known = t.n - t.gone.length; /* itens ainda cadastrados; se nenhum tem o dado, o total é "—" */
  MC_NUT.forEach(x => { if (known === 0 || t.miss[x[0]] >= known) t[x[0]] = null; });
  if (t.fnd && !t.fiber) t.fiber = null; /* nunca mostrar 0 g de fibra quando ela não foi informada */
  return t;
}
const mcComplete = t => !t.gone.length && MC_NUT.every(x => !t.miss[x[0]] || (x[0] === 'fiber' && t.miss.fiber === t.fnd));
/* valor mostrado: soma dos itens que têm o dado; "parcial" quando algum item não tem */
const mcVal = (t, k, d) => t[k] == null ? '—' : mcFmt(t[k], d) + (t.miss[k] ? '*' : '');

function mcSumHTML(t) {
  const cell = (k, l, u, d) => `<div><dt>${l}</dt><dd class="num">${mcVal(t, k, d)}<small>${u}</small></dd></div>`;
  const warn = t.missBy.length || t.gone.length ? `<p class="mc-warn" role="note">* Valor parcial: ${t.missBy.length ? 'dado não cadastrado em ' + esc(t.missBy.join('; ')) + '. ' : ''}${t.gone.length ? 'Alimento removido do cadastro: ' + esc(t.gone.join(', ')) + '. ' : ''}Complete em Alimentos; ausência não é tratada como zero.</p>` : '';
  return `<div class="mc-sum"><div class="mc-net"><span><b>Carboidratos líquidos</b><small>carboidratos totais − fibras</small></span><span class="num">${mcVal(t, 'net', 1)}<small>g</small></span></div>
    <dl class="mc-g">${cell('carb', 'Carboidratos', 'g', 1)}${cell('fiber', 'Fibras', 'g', 1)}${cell('prot', 'Proteínas', 'g', 1)}${cell('fat', 'Gorduras', 'g', 1)}${cell('kcal', 'Calorias', 'kcal', 0)}<div><dt>Alimentos</dt><dd class="num">${t.n}<small>${t.n === 1 ? 'item' : 'itens'}</small></dd></div></dl>
    ${t.est ? '<p class="hint" style="margin:8px 0 0">Itens estimados vêm de tabelas médias: confira pelo rótulo em Alimentos.</p>' : ''}${warn}</div>`;
}
function mcItemDetail(it) {
  const c = mcItemCalc(it); if (!c) return '<p class="hint" style="margin:0">Alimento removido do cadastro.</p>';
  const x = k => c.v[k] == null ? '<i class="mc-na">não cadastrado</i>' : mcFmt(c.v[k], k === 'kcal' ? 0 : 1) + (k === 'kcal' ? ' kcal' : ' g');
  return `<dl class="mc-dl"><div><dt>Carboidratos totais</dt><dd>${x('carb')}</dd></div><div><dt>Fibras</dt><dd>${x('fiber')}</dd></div><div><dt>Carb. líquidos</dt><dd>${c.v.net == null ? '<i class="mc-na">indisponível</i>' : mcFmt(c.v.net) + ' g'}</dd></div><div><dt>Proteínas</dt><dd>${x('prot')}</dd></div><div><dt>Gorduras</dt><dd>${x('fat')}</dd></div><div><dt>Calorias</dt><dd>${x('kcal')}</dd></div></dl>`;
}
function mcPortion(it) { const f = blFood(it.f); if (!f) return mcQty(it.q); return f.basis === 'g' || it.u === 'g' ? mcQty(it.q) + ' g' : mcQty(it.q) + ' ' + blUnit(f) + (f.gpu > 0 ? ' (≈ ' + mcQty(it.q * f.gpu) + ' g)' : ''); }
const mcNames = items => (items || []).map(it => { const f = blFood(it.f); return f ? f.name : (it.n || 'Alimento'); });

/* ---- uso e histórico (derivados das refeições feitas) ---- */
const mcUses = mid => blMeals().filter(x => x.mid === mid).sort((a, b) => b.ts - a.ts);
const mcLogItem = it => { const f = blFood(it.f); return f ? { f: it.f, n: f.name, q: it.q, ul: f.basis === 'g' || it.u === 'g' ? 'g' : blUnit(f), ...(it.u === 'g' ? { u: 'g' } : {}) } : null; };
/* todo registro novo guarda os alimentos e quantidades usados (cópia: mudar o cadastro depois não altera o registro) */
function mcLogFoods(meal) { const its = (blM()[meal] || []).map(mcLogItem).filter(Boolean); return its.length ? { its } : {}; }
function mcLogExtra(meal) { /* chamado ao salvar um registro: identifica a refeição composta de origem, se houver */
  const src = S.blUi.comp && S.blUi.comp[meal]; if (!src || src.date !== blDate()) return {};
  const its = mcLogFoods(meal).its;
  delete S.blUi.comp[meal]; if (!its) return {};
  return { mid: src.mid, mn: String(src.name || '').slice(0, 40), its };
}
function mcCleanLog(m) {
  const its = Array.isArray(m.its) ? m.its.filter(i => i && typeof i.f === 'string' && mcNum(i.q) != null && i.q >= 0).slice(0, 200).map(i => ({ f: i.f, n: String(i.n || '').slice(0, 60), q: i.q, ...(typeof i.ul === 'string' && i.ul ? { ul: i.ul.slice(0, 20) } : {}), ...(i.u === 'g' ? { u: 'g' } : {}) })) : [];
  return its.length ? { its, ...(typeof m.mid === 'string' ? { mid: m.mid.slice(0, 40), mn: String(m.mn || '').slice(0, 40) } : {}) } : {};
}
function mcGlucose(ts) {
  const a = ts + MC_WIN[0] * 60e3, b = ts + MC_WIN[1] * 60e3;
  return (S.records || []).filter(r => !isEx(r) && typeof r.glucose === 'number' && r.ts >= a && r.ts <= b).sort((x, y) => x.ts - y.ts).map(r => ({ v: r.glucose, off: Math.round((r.ts - ts) / 60e3), t: HM(r.ts) }));
}
function mcInsulin(ts) {
  const a = ts + MC_INS[0] * 60e3, b = ts + MC_INS[1] * 60e3;
  return (S.inslog || []).filter(r => r.kind !== 'basal' && typeof r.units === 'number' && r.ts >= a && r.ts <= b).map(r => ({ n: insName(r), u: r.units, t: HM(r.ts) }));
}
const mcOff = o => { const a = Math.abs(o), t = a >= 60 ? Math.floor(a / 60) + ' h' + (a % 60 ? ' ' + pad(a % 60) : '') : a + ' min'; return o === 0 ? 'no horário' : t + (o < 0 ? ' antes' : ' depois'); };
const mcGlTxt = g => g.length ? g.map(x => `<span class="tag mc-gl"><b class="num">${fn(x.v, 0)}</b> mg/dL · ${x.t} · ${mcOff(x.off)}</span>`).join('') : '<span class="dim">nenhuma medição entre 2 h antes e 4 h depois do horário registrado</span>';
function mcUseHTML(u, open) {
  const g = mcGlucose(u.ts), ins = mcInsulin(u.ts), meal = blMeal(u.meal);
  return `<details class="mc-use"${open ? ' open' : ''}><summary><span><b>${fmtDate(u.date)} · ${esc(u.time)}</b><small>${esc(u.mn || 'Refeição')}${meal ? ' · ' + esc(meal.short) : ''}</small></span><span class="mc-sv num">${mcFmt(u.net, 0)}<small>g líq.</small></span></summary>
    <div class="mc-ub">${u.its ? `<ul class="mc-ul">${u.its.map(i => `<li><span>${esc(flLogName(i))}</span><b class="num">${esc(blhPortion(i))}</b></li>`).join('')}</ul>` : ''}
    <p class="mc-line"><span>Total ${mcFmt(u.carb, 0)} g · fibras ${mcFmt(u.fiber, 0)} g · prot. ${mcFmt(u.prot, 0)} g · gord. ${mcFmt(u.fat, 0)} g · ${mcFmt(u.kcal, 0)} kcal</span></p>
    ${/* @clinico:inicio */''}<div class="mc-sub"><b>Bolus calculado</b>${blLogCalc(u) ? `<span class="tag">${blLogCalc(u).kind === 'exact' ? 'cálculo do app (resultado matemático, não é dose aplicada): ' : 'cálculo anterior, arredondado (não é dose aplicada): '}${blLogShort(u)}</span>` : '<span class="dim">sem bolus calculado neste registro</span>'}</div>${/* @clinico:fim */''}
    <div class="mc-sub"><b>Insulina aplicada</b>${blAppTag(u)}${ins.map(i => `<span class="tag">${esc(i.n)} ${fn(i.u, 1)} Ui · ${i.t} (registro de insulina)</span>`).join('')}</div>
    <div class="mc-sub"><b>Glicemia próxima ao horário</b>${mcGlTxt(g)}</div></div></details>`;
}
function mcCmpHTML(uses) {
  const l = uses.slice(0, 6); if (l.length < 2) return '';
  const near = (g, lo, hi) => { const c = g.filter(x => x.off >= lo && x.off <= hi); return c.length ? c.reduce((a, b) => Math.abs(b.off) < Math.abs(a.off) ? b : a) : null; };
  const rows = l.map(u => { const g = mcGlucose(u.ts), b = near(g, -120, 15), a = g.filter(x => x.off >= 60); return `<tr><td>${fmtDate(u.date).slice(0, 5)}<small>${esc(u.time)}</small></td><td class="num">${mcFmt(u.net, 0)}</td>${/* @clinico:inicio */''}<td class="num">${blLogCalc(u) ? (blLogCalc(u).kind === 'exact' ? blFmtX(u.ex) : u.ui + '<small>arred.</small>') : '—'}</td>${/* @clinico:fim */''}<td class="num">${b ? fn(b.v, 0) + '<small>' + mcOff(b.off) + '</small>' : '—'}</td><td class="num">${a.length ? a.slice(0, 2).map(x => fn(x.v, 0) + '<small>' + mcOff(x.off) + '</small>').join('') : '—'}</td></tr>`; }).join('');
  return `<h3 class="mc-h3">Comparar utilizações</h3><div class="mc-tw"><table class="mc-t"><thead><tr><th>Data</th><th>Líq. (g)</th>${/* @clinico:inicio */''}<th>Ui calc.</th>${/* @clinico:fim */''}<th>Antes (mg/dL)</th><th>Depois (mg/dL)</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function mcHistSheet(mid) {
  const m = mid ? mcSaved().find(x => x.id === mid) : null, uses = mid ? mcUses(mid) : blMeals().filter(x => x.mid).sort((a, b) => b.ts - a.ts);
  const title = m ? m.name : 'Histórico de refeições compostas';
  return `<h2>${esc(title)}</h2><p class="hint" style="margin:0 0 10px">${uses.length ? `${uses.length} utilização${uses.length > 1 ? 'ões' : ''} registrada${uses.length > 1 ? 's' : ''} no histórico. As medições aparecem pelo horário real do registro (de 2 h antes a 4 h depois); medições fora dessa janela não são associadas.` : 'Ainda não há utilizações registradas. Use a refeição no Bolus e salve o cálculo no histórico.'}</p>
    ${mid ? mcCmpHTML(uses) : ''}${uses.length ? `<div class="mc-uses">${uses.slice(0, 40).map((u, i) => mcUseHTML(u, i === 0 && uses.length === 1)).join('')}</div>${uses.length > 40 ? '<p class="hint">Mostrando as 40 mais recentes.</p>' : ''}` : ''}
    <p class="hint mc-caveat">Isto mostra o que foi registrado ao mesmo tempo. Não prova que um alimento causou a variação da glicemia: horário, atividade, insulina e outros fatores também influenciam.</p>
    <button class="btn full" type="button" data-act="close" style="margin-top:10px">Fechar</button>`;
}

/* ---- construtor (folha) ---- */
let mcD = null; /* rascunho: { id, name, meal, notes, items:[{f,q,u,n}], fav, at } */
const mcGuessMeal = () => { const h = new Date().getHours(); return h < 10 ? 'cafe' : h < 15 ? 'almoco' : h < 18 ? 'lanche' : h < 22 ? 'jantar' : 'ceia'; };
function mcItemRow(it, i, n) {
  const f = blFood(it.f), c = mcItemCalc(it), nm = f ? f.name : (it.n || 'Alimento removido');
  const unit = !f ? '' : (f.basis === 'g' || !(f.gpu > 0)) ? `<span class="dim">${esc(blUnit(f))}</span>` : `<select class="in mc-u" data-mcu="${i}" aria-label="Unidade de ${esc(nm)}"><option value="un"${it.u === 'g' ? '' : ' selected'}>${esc(f.unit || 'un')}</option><option value="g"${it.u === 'g' ? ' selected' : ''}>g</option></select>`;
  return `<div class="mc-it${f ? '' : ' gone'}"><div class="mc-ih"><span class="mc-in">${esc(nm)}${f && f.est ? ' <span class="tag">est.</span>' : ''}${f ? '' : ' <span class="tag">removido do cadastro</span>'}</span>
    <span class="mc-ctl"><button type="button" class="mc-ib" data-mc="up" data-i="${i}" aria-label="Subir ${esc(nm)}"${i === 0 ? ' disabled' : ''}>↑</button><button type="button" class="mc-ib" data-mc="down" data-i="${i}" aria-label="Descer ${esc(nm)}"${i === n - 1 ? ' disabled' : ''}>↓</button><button type="button" class="mc-ib mc-rm" data-mc="rm" data-i="${i}" aria-label="Remover ${esc(nm)}">×</button></span></div>
    ${f ? `<div class="row mc-qr" style="flex-wrap:nowrap"><input class="in num mc-q" type="text" inputmode="decimal" data-mcq="${i}" value="${it.q ? mcQty(it.q) : ''}" placeholder="0" aria-label="Quantidade de ${esc(nm)}">${unit}<span class="mc-mini" id="mc-mini-${i}">${c ? mcMini(c) : ''}</span></div>
    <details class="mc-det"><summary>Detalhes nutricionais</summary><div id="mc-d-${i}">${mcItemDetail(it)}</div></details>` : ''}</div>`;
}
const mcMini = c => `líq. ${c.v.net == null ? '—' : mcFmt(c.v.net)} g · ${c.v.kcal == null ? '—' : mcFmt(c.v.kcal, 0)} kcal`;
function mcItemsHTML() { const n = mcD.items.length; return n ? mcD.items.map((it, i) => mcItemRow(it, i, n)).join('') : '<p class="hint" style="margin:0">Nenhum alimento ainda. Busque abaixo e toque para adicionar.</p>'; }
function mcFormHTML() {
  const d = mcD, now = d.id ? 'Editar refeição' : 'Nova refeição composta';
  return `<h2>${now}</h2><form id="mc-form" novalidate>
    <div class="form-grid"><div class="field full"><label class="fl" for="mc-n">Nome</label><input class="in" id="mc-n" maxlength="40" value="${esc(d.name)}" placeholder="Ex.: Almoço padrão" autocomplete="off"></div>
    <div class="field"><label class="fl" for="mc-m">Refeição</label><select class="in" id="mc-m"><option value="">—</option>${BL_MEALS.map(m => `<option value="${m.id}"${d.meal === m.id ? ' selected' : ''}>${m.name}</option>`).join('')}</select></div>
    <div class="field"><label class="fl" for="mc-o">Observação</label><input class="in" id="mc-o" maxlength="120" value="${esc(d.notes || '')}" placeholder="opcional"></div></div>
    <h3 class="mc-h3">Alimentos</h3><div id="mc-items" class="mc-items">${mcItemsHTML()}</div>
    <div class="bl-srch"><label class="fl" for="mc-s">Adicionar alimento</label><input class="in" type="search" id="mc-s" placeholder="Digite o nome do alimento" autocomplete="off" enterkeyhint="search"><div class="bl-sr" id="mc-sr" aria-live="polite"></div></div>
    <h3 class="mc-h3">Total da refeição</h3><div id="mc-tot">${mcSumHTML(mcTotals(d.items))}</div>
    <p class="err" id="mc-err" role="alert"></p><div class="stack" style="margin-top:10px"><button class="btn pri full" type="submit">Salvar refeição</button><button class="btn full" type="button" data-act="close">Cancelar</button></div></form>`;
}
function mcOpen(id, seed) {
  const m = id ? mcSaved().find(x => x.id === id) : null;
  if (id && !m) return;
  mcD = m ? { id: m.id, name: m.name, meal: m.meal || '', notes: m.notes || '', items: blClone(m.items || []), fav: !!m.fav, at: m.at, legacy: !mcIsComp(m), carbs: m.carbs, desc: m.desc }
    : { id: '', name: (seed && seed.name) || '', meal: (seed && seed.meal) || '', notes: '', items: seed && seed.items ? blClone(seed.items) : [], fav: false, at: 0 };
  openSheet(mcFormHTML());
}
function mcOpenFromCalc(meal) { /* "Salvar como refeição salva" na aba do bolus: leva os alimentos e quantidades da refeição atual */
  const m = blMeal(meal), items = (blM()[meal] || []).filter(it => blFood(it.f)).map(it => ({ f: it.f, q: it.q, ...(it.u === 'g' ? { u: 'g' } : {}), n: blFood(it.f).name }));
  if (!items.length) { toast('Adicione alimentos para salvar a refeição.'); return; }
  mcOpen('', { name: '', meal: m ? m.id : '', items });
}
function mcRefreshTot() { const t = $('#mc-tot'); if (t && mcD) t.innerHTML = mcSumHTML(mcTotals(mcD.items)); }
function mcRefreshItems() { const l = $('#mc-items'); if (l && mcD) l.innerHTML = mcItemsHTML(); mcRefreshTot(); }
function mcRefreshOne(i) {
  const it = mcD.items[i], c = it && mcItemCalc(it), mi = $('#mc-mini-' + i), dd = $('#mc-d-' + i);
  if (mi && c) mi.textContent = mcMini(c); if (dd && it) dd.innerHTML = mcItemDetail(it); mcRefreshTot();
}
function mcAddFood(fid) {
  const f = blFood(fid); if (!f || !mcD) return; const q0 = f.ref > 0 ? f.ref : (f.basis === 'g' ? 0 : 1), ex = mcD.items.find(x => x.f === fid);
  if (ex) ex.q = mcRound((ex.q || 0) + (ex.u === 'g' && f.gpu > 0 ? q0 * f.gpu : q0)); else mcD.items.push({ f: fid, q: q0, n: f.name });
  const s = $('#mc-s'); if (s) s.value = ''; const r = $('#mc-sr'); if (r) r.innerHTML = '';
  mcRefreshItems();
}
function mcSearchRes(q) {
  const s = blNm(q); if (!s) return '';
  const hit = S.bl.foods.filter(f => blNm(f.name).includes(s) || faiLocalMatch(f, q)).sort((a, b) => (blNm(b.name).startsWith(s) - blNm(a.name).startsWith(s)) || ((b.fav ? 1 : 0) - (a.fav ? 1 : 0)) || a.name.localeCompare(b.name, 'pt-BR'));
  if (!hit.length) return '<p class="hint" style="margin:8px 0 0">Nada encontrado. Cadastre o alimento em Alimentos.</p>';
  return hit.slice(0, 20).map(f => `<button type="button" class="bl-sri" data-mc="addf" data-food="${esc(f.id)}"><span class="fc-n">${f.fav ? '<i aria-hidden="true">★</i> ' : ''}${esc(f.name)}</span><span class="fc-m">${esc(blPortion(f, blRefOf(f)))}</span></button>`).join('');
}
function mcSaveDraft() {
  const d = mcD, err = m => { const e = $('#mc-err'); if (e) e.textContent = m; return false; };
  d.name = ($('#mc-n').value || '').trim(); d.meal = $('#mc-m').value; d.notes = ($('#mc-o').value || '').trim();
  if (!d.name) return err('Dê um nome à refeição.');
  if (!d.items.length) return err('Adicione pelo menos um alimento.');
  for (const it of d.items) {
    const f = blFood(it.f); if (!f) return err('"' + (it.n || 'Um alimento') + '" foi removido do cadastro. Remova-o da lista.');
    if (!(mcNum(it.q) > 0)) return err('Informe a quantidade de ' + f.name + ' (maior que zero).');
    if (it.q > MC_MAXQ) return err('Quantidade de ' + f.name + ' muito alta (máximo ' + MC_MAXQ + ').');
  }
  const dup = mcSaved().find(x => x.id !== d.id && blNm(x.name) === blNm(d.name)); if (dup) return err('Já existe uma refeição salva com este nome. Edite a existente ou use outro nome.');
  const t = mcTotals(d.items), now = Date.now(), prev = d.id ? mcSaved().find(x => x.id === d.id) : null;
  const m = { ...(prev || {}), id: d.id || uid(), name: d.name.slice(0, 40), meal: d.meal || undefined, notes: d.notes.slice(0, 120) || undefined, desc: mcNames(d.items).join(', ').slice(0, 120),
    items: d.items.map(it => ({ f: it.f, q: mcRound(it.q), ...(it.u === 'g' ? { u: 'g' } : {}), n: blFood(it.f).name })), at: prev && prev.at ? prev.at : now, up: now, fav: !!d.fav || undefined };
  /* valores calculados no momento de salvar (referência); a tela sempre recalcula pelo cadastro atual */
  m.tot = { carb: t.carb, fiber: t.fiber, net: t.net, prot: t.prot, fat: t.fat, kcal: t.kcal, full: mcComplete(t) };
  if (m.tot.full) m.carbs = mcRound(t.net, 1); else delete m.carbs;
  const l = mcSaved(); S.saved = d.id ? l.map(x => x.id === m.id ? m : x) : l.concat(m);
  return m;
}

/* ---- usar no bolus: carrega os alimentos no dia; quem calcula a dose continua sendo o fluxo de sempre ---- */
function mcUseSheet(mid, target) {
  const m = mcSaved().find(x => x.id === mid); if (!m || !mcIsComp(m)) return;
  const t = mcTotals(m.items), tg = BL_MEALS.some(x => x.id === target) ? target : (BL_MEALS.some(x => x.id === m.meal) ? m.meal : mcGuessMeal());
  openSheet(`<h2>${esc(m.name)}</h2><p class="hint" style="margin:0">${mcVal(t, 'net', 1)} g de carboidratos líquidos${t.est ? ' (inclui estimados)' : ''}${t.missBy.length || t.gone.length ? ' · * dados incompletos' : ''}</p>
    <details class="mc-det" style="margin-top:10px"><summary>Alimentos e quantidades (${m.items.length})</summary><ul class="mc-ul">${m.items.map(i => `<li><span>${esc(mcNames([i])[0])}</span><b class="num">${esc(mcPortion(i))}</b></li>`).join('')}</ul></details>
    <div class="field" style="margin-top:12px"><label class="fl" for="mc-tg">Usar em</label><select class="in" id="mc-tg">${BL_MEALS.map(x => `<option value="${x.id}"${x.id === tg ? ' selected' : ''}>${x.name}</option>`).join('')}</select></div>
    <p class="hint" style="margin:8px 0 0">Os alimentos entram na refeição do dia e você ajusta as quantidades lá. A refeição salva não muda. O bolus é calculado pelo fluxo de sempre, com a sua razão.</p>
    <p class="err" id="mc-uerr" role="alert"></p>
    <div class="stack" style="margin-top:10px"><button class="btn pri full" type="button" data-mc="load" data-id="${m.id}" data-mode="add">Adicionar aos alimentos da refeição</button><button class="btn full" type="button" data-mc="load" data-id="${m.id}" data-mode="replace">Substituir os alimentos da refeição</button><button class="btn full" type="button" data-act="close">Cancelar</button></div>`);
}
function mcLoad(mid, target, mode) {
  const m = mcSaved().find(x => x.id === mid), e = $('#mc-uerr'), fail = s => { if (e) e.textContent = s; return false; };
  if (!m || !mcIsComp(m) || !BL_MEALS.some(x => x.id === target)) return fail('Refeição ou destino inválido.');
  const gone = m.items.filter(i => !blFood(i.f)), bad = [];
  m.items.forEach(i => { const f = blFood(i.f); if (f && (mcNum(f.carb) == null || (mcNum(f.fiber) == null && !blZeroSemFibra(f)))) bad.push(f.name); });
  if (gone.length) return fail('Alimento removido do cadastro: ' + gone.map(i => i.n || 'sem nome').join(', ') + '. Edite a refeição antes de usar.');
  if (bad.length) return fail('Faltam carboidratos ou fibras no cadastro de: ' + bad.join(', ') + '. Complete em Alimentos para o bolus receber o total correto.');
  const fl = S.blUi.flow; S.blUi.date = fl && fl.meal === target && fl.date !== blToday() ? fl.date : null; /* hoje, ou o dia da refeição em andamento */
  const mm = blM(true); let list = blL(mm, target);
  if (mode === 'replace') list = mm[target] = [];
  m.items.forEach(i => {
    const u = i.u === 'g' ? 'g' : 'un', ex = list.find(x => x.f === i.f && (x.u === 'g' ? 'g' : 'un') === u);
    if (ex) ex.q = mcRound((ex.q || 0) + i.q); else list.push({ f: i.f, q: i.q, ...(u === 'g' ? { u: 'g' } : {}) });
  });
  S.blUi.comp = S.blUi.comp || {}; S.blUi.comp[target] = { mid: m.id, name: m.name, date: blDate() };
  m.lu = Date.now(); blSave(); savedSave();
  closeSheet(); blfAfterLoad(target); /* segue para a revisão do assistente */
  toast('Refeição carregada: ' + m.name + '. Ajuste as quantidades se precisar.');
  return true;
}
function mcDuplicate(id) {
  const m = mcSaved().find(x => x.id === id); if (!m) return;
  const base = String(m.name).replace(/ \(cópia( \d+)?\)$/, '').slice(0, 30); let n = 1, name;
  do { name = base + ' (cópia' + (n > 1 ? ' ' + n : '') + ')'; n++; } while (mcSaved().some(x => blNm(x.name) === blNm(name)));
  const c = blClone(m); c.id = uid(); c.name = name; c.at = Date.now(); c.up = c.at; delete c.fav; delete c.lu;
  S.saved = mcSaved().concat(c); return c;
}

/* ---- área "Refeições salvas" em Minha alimentação ---- */
function mcSortList(l) {
  const u = {}; blMeals().forEach(x => { if (x.mid) u[x.mid] = (u[x.mid] || 0) + 1; });
  return l.slice().sort((a, b) => ((b.fav ? 1 : 0) - (a.fav ? 1 : 0)) || ((u[b.id] || 0) - (u[a.id] || 0)) || ((b.lu || b.up || b.at || 0) - (a.lu || a.up || a.at || 0)) || a.name.localeCompare(b.name, 'pt-BR'));
}
function mcCardHTML(m) {
  if (!mcIsComp(m)) return `<article class="mc-card legacy" data-n="${esc(blNm(m.name + ' ' + (m.desc || '')))}" data-id="${m.id}"><div class="mc-ch"><div class="mc-ct"><b>${esc(m.name)}</b><small>${esc([m.meal ? MEALS[m.meal] : '', m.carbs != null ? fn(m.carbs, 0) + ' g de carboidratos' : '', m.desc || ''].filter(Boolean).join(' · ') || 'Atalho sem detalhes')}</small></div></div><div class="mc-ca"><button class="btn sm" type="button" data-act="meal-edit" data-id="${m.id}">Editar</button></div></article>`;
  const t = mcTotals(m.items), meal = blMeal(m.meal);
  return `<article class="mc-card${m.fav ? ' fav' : ''}" data-n="${esc(blNm(m.name + ' ' + mcNames(m.items).join(' ')))}" data-id="${m.id}">
    <div class="mc-ch"><button type="button" class="mc-fav" data-mc="fav" data-id="${m.id}" aria-pressed="${!!m.fav}" aria-label="${m.fav ? 'Remover dos favoritos' : 'Marcar como favorita'}">★</button><div class="mc-ct"><b>${esc(m.name)}</b><small>${[meal ? esc(meal.short) : '', t.n + (t.n === 1 ? ' alimento' : ' alimentos')].filter(Boolean).join(' · ')}</small></div><div class="mc-cv num">${mcVal(t, 'net', 1)}<small>g líq.</small></div></div>
    ${t.missBy.length || t.gone.length ? '<p class="mc-warn">Dados nutricionais incompletos (* parcial). Abra a refeição para ver o que falta.</p>' : ''}
    <details class="mc-ing"><summary>Ingredientes (${m.items.length})</summary><ul class="mc-ul">${m.items.map(i => `<li><span>${esc(mcNames([i])[0])}</span><b class="num">${esc(mcPortion(i))}</b></li>`).join('')}</ul></details>
    <div class="mc-ca"><button class="btn sm pri" type="button" data-mc="use" data-id="${m.id}">Usar no bolus</button><button class="btn sm" type="button" data-mc="edit" data-id="${m.id}">Editar</button><button class="btn sm" type="button" data-mc="dup" data-id="${m.id}">Duplicar</button><button class="btn sm" type="button" data-mc="del" data-id="${m.id}">Excluir</button></div></article>`;
}
function mcListHTML() { const l = mcSortList(mcSaved()); return l.length ? l.map(mcCardHTML).join('') : '<p class="hint" style="margin:0">Nenhuma refeição salva ainda. Crie uma aqui ou use "Salvar como refeição" na revisão da montagem.</p>'; }
function mcAreaHTML() {
  const l = mcSaved(), open = blGoOpen('__sv');
  return `<details class="bl-grp bl-svg" data-gk="__sv"${open ? ' open' : ''}><summary class="bl-gs"><span class="bl-gn">Refeições salvas</span><span class="bl-gc" id="mc-count">${l.length}</span></summary><div class="bl-sbody">
    <p class="hint" style="margin:0 0 10px">Monte refeições com vários alimentos, salve e reutilize no bolus ou nos registros. Os totais vêm do cadastro de alimentos, que nunca é alterado por aqui.</p>
    <div class="row"><button class="btn pri grow" type="button" data-mc="new">Nova refeição salva</button></div>
    ${l.length > 3 ? '<input class="in" type="search" id="mc-q" placeholder="Buscar refeição pelo nome" aria-label="Buscar refeição salva" autocomplete="off" enterkeyhint="search" style="margin-top:10px">' : ''}
    <div class="mc-list" id="mc-list">${mcListHTML()}</div><p class="hint" id="mc-none" style="margin:8px 0 0" hidden>Nenhuma refeição encontrada.</p></div></details>`;
}
function mcBolusRow(meal) {
  const n = mcSaved().filter(mcIsComp).length;
  return `<div class="mc-brow"><button type="button" class="btn full" data-mc="pick" data-meal="${meal}"${n ? '' : ' disabled'}>Usar refeição salva${n ? ' (' + n + ')' : ''}</button>${n ? '' : '<p class="hint" style="margin:6px 0 0">Nenhuma refeição composta salva. Monte uma na aba Alimentos.</p>'}</div>`;
}
function mcPickSheet(meal) {
  const l = mcSortList(mcSaved().filter(mcIsComp));
  openSheet(`<h2>Usar refeição salva</h2><input class="in" type="search" id="mc-pq" placeholder="Buscar pelo nome" autocomplete="off" enterkeyhint="search" autofocus><div class="mc-list" id="mc-pl" data-meal="${meal}" style="margin-top:12px">${l.map(m => { const t = mcTotals(m.items); return `<button type="button" class="mc-pk" data-mc="use" data-id="${m.id}" data-meal="${meal}" data-n="${esc(blNm(m.name + ' ' + mcNames(m.items).join(' ')))}"><span><b>${m.fav ? '★ ' : ''}${esc(m.name)}</b><small>${t.n} ${t.n === 1 ? 'alimento' : 'alimentos'} · tot. ${mcVal(t, 'carb', 0)} g · fibras ${mcVal(t, 'fiber', 0)} g · ${mcVal(t, 'kcal', 0)} kcal</small></span><span class="num mc-pv">${mcVal(t, 'net', 1)}<small>g líq.</small></span></button>`; }).join('')}</div><p class="hint" id="mc-pn" hidden>Nenhuma refeição encontrada.</p><button class="btn full" type="button" data-act="close" style="margin-top:10px">Fechar</button>`);
}
function mcListRefresh() {
  const l = $('#mc-list'); if (l) { l.innerHTML = mcListHTML(); mcFilter(); } const c = $('#mc-count'); if (c) c.textContent = mcSaved().length;
  const q = $('#bl-quick'); if (q && typeof blQuick === 'function') q.innerHTML = blQuick();
}
function mcFilter() {
  const inp = $('#mc-q'), s = inp ? blNm(inp.value) : '', cards = document.querySelectorAll('#mc-list .mc-card'); let n = 0;
  cards.forEach(c => { const v = !s || (c.dataset.n || '').includes(s); c.hidden = !v; if (v) n++; });
  const e = $('#mc-none'); if (e) e.hidden = n > 0 || !cards.length;
}
const mcDel = {}; /* confirmação em dois toques */

/* ---- eventos ---- */
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-mc]'); if (!b) return; const a = b.dataset.mc, id = b.dataset.id;
  try {
    if (a === 'new') mcOpen('');
    else if (a === 'edit') mcOpen(id);
    else if (a === 'hist') { openSheet(mcHistSheet(id || '')); }
    else if (a === 'pick') mcPickSheet(b.dataset.meal);
    else if (a === 'use') mcUseSheet(id, b.dataset.meal || '');
    else if (a === 'load') mcLoad(id, ($('#mc-tg') || {}).value, b.dataset.mode);
    else if (a === 'fav') { const m = mcSaved().find(x => x.id === id); if (m) { m.fav = !m.fav || undefined; if (!m.fav) delete m.fav; await savedSave(); mcListRefresh(); } }
    else if (a === 'dup') { const c = mcDuplicate(id); if (c) { await savedSave(); mcListRefresh(); toast('Refeição duplicada: ' + c.name + '.'); } }
    else if (a === 'del') { if (mcDel[id]) { delete mcDel[id]; S.saved = mcSaved().filter(x => x.id !== id); await savedSave(); mcListRefresh(); toast('Refeição excluída. O histórico já registrado foi mantido.'); } else { mcDel[id] = 1; b.textContent = 'Toque de novo'; b.classList.add('pri'); setTimeout(() => { delete mcDel[id]; if (b.isConnected) { b.textContent = 'Excluir'; b.classList.remove('pri'); } }, 4000); } }
    else if (!mcD) return;
    else if (a === 'addf') mcAddFood(b.dataset.food);
    else if (a === 'rm') { mcD.items.splice(+b.dataset.i, 1); mcRefreshItems(); }
    else if (a === 'up' || a === 'down') { const i = +b.dataset.i, j = a === 'up' ? i - 1 : i + 1; if (j >= 0 && j < mcD.items.length) { const t = mcD.items[i]; mcD.items[i] = mcD.items[j]; mcD.items[j] = t; mcRefreshItems(); } }
  } catch (err) { console.error(err); toast('Algo deu errado: ' + (err && err.message || err)); }
});
document.addEventListener('input', e => {
  const t = e.target; if (!t) return;
  if (t.id === 'mc-q') { mcFilter(); return; }
  if (t.id === 'mc-pq') { const s = blNm(t.value); let n = 0; document.querySelectorAll('#mc-pl .mc-pk').forEach(c => { const v = !s || c.dataset.n.includes(s); c.hidden = !v; if (v) n++; }); const e2 = $('#mc-pn'); if (e2) e2.hidden = n > 0; return; }
  if (!mcD) return;
  if (t.id === 'mc-s') { const r = $('#mc-sr'); if (r) r.innerHTML = mcSearchRes(t.value); return; }
  if (t.dataset && t.dataset.mcq !== undefined) { const i = +t.dataset.mcq, it = mcD.items[i]; if (!it) return; const n = mcParse(t.value); it.q = n != null && n >= 0 ? n : 0; t.classList.toggle('bad', n == null && String(t.value).trim() !== '' || n > MC_MAXQ); mcRefreshOne(i); }
});
document.addEventListener('change', e => {
  const t = e.target; if (!mcD || !t.dataset || t.dataset.mcu === undefined) return;
  const i = +t.dataset.mcu, it = mcD.items[i], f = it && blFood(it.f); if (!f || !(f.gpu > 0)) return;
  const toG = t.value === 'g', fromG = it.u === 'g';
  if (toG && !fromG) it.q = mcRound(it.q * f.gpu); else if (!toG && fromG) it.q = mcRound(it.q / f.gpu);
  if (toG) it.u = 'g'; else delete it.u; mcRefreshItems();
});
document.addEventListener('submit', async e => {
  if (e.target.id !== 'mc-form') return; e.preventDefault();
  try { const m = mcSaveDraft(); if (!m) return; await savedSave(); const was = mcD && mcD.id; mcD = null; closeSheet(); render(); toast(was ? 'Refeição atualizada.' : 'Refeição salva.'); }
  catch (err) { console.error(err); toast('Não foi possível salvar: ' + (err && err.message || err)); }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT' && e.target.closest && e.target.closest('#mc-form')) e.preventDefault(); });

/* ================= Edição retroativa dos alimentos de uma refeição já registrada =================
   Só a composição alimentar do registro muda (its, net, carb, fiber, prot, fat, kcal, fed). O id, a data, o horário, a aplicação de insulina,
   o bolus calculado (ex, adj, rnd, ratio, calcTs) e a ligação com glicemias e insulinas ficam exatamente como estavam. Não calcula nem sugere dose.
   Reusa o cadastro de alimentos (S.bl.foods) e os mesmos componentes do construtor de refeições (busca, linha do alimento, total). */
function mfCard(m) {
  const n = m.its ? m.its.length : 0;
  return `<div class="mc-sub" style="margin-top:12px"><b>Alimentos da refeição</b>${n ? `<span class="tag">${n} ${n === 1 ? 'alimento' : 'alimentos'}</span>` : '<span class="dim">não guardados neste registro, só os totais</span>'}${m.fed ? '<span class="tag">composição corrigida</span>' : ''}</div>
    <button type="button" class="btn full" data-mc="mfedit" data-id="${esc(m.id)}" style="margin-top:6px">Editar alimentos</button>`;
}
function mfFavs() {
  const have = new Set((mcD ? mcD.items : []).map(i => i.f)), fav = S.bl.foods.filter(f => f.fav), st = typeof blFoodStats === 'function' ? blFoodStats() : null;
  const top = st ? S.bl.foods.filter(f => !f.fav && st.cnt[f.id] > 0).sort((a, b) => (st.cnt[b.id] || 0) - (st.cnt[a.id] || 0)).slice(0, 6) : [];
  const l = fav.slice(0, 8).concat(top).filter(f => !have.has(f.id));
  return l.length ? `<div class="chips" style="margin-top:8px">${l.map(f => `<button type="button" class="tag" data-mc="addf" data-food="${esc(f.id)}">${f.fav ? '★ ' : '+ '}${esc(f.name)}</button>`).join('')}</div>` : '';
}
function mfFormHTML(m) {
  const meal = blMeal(m.meal) || { name: 'Refeição' }, before = `líq. ${mcFmt(m.net, 1)} g · carb. ${mcFmt(m.carb, 1)} g · fibras ${mcFmt(m.fiber, 1)} g · prot. ${mcFmt(m.prot, 1)} g · gord. ${mcFmt(m.fat, 1)} g · ${mcFmt(m.kcal, 0)} kcal`;
  return `<h2>Editar alimentos</h2><p class="hint" style="margin:0 0 6px">${esc(meal.name)} · <b>${fmtDate(m.date)} às ${esc(m.time)}</b>${m.mn ? ' · ' + esc(m.mn) : ''}</p>
    <p class="hint" style="margin:0 0 10px">Só a composição alimentar muda. Data, horário, glicemia, insulina e o bolus calculado ficam como foram registrados; nada é recalculado nem aplicado.</p>
    ${mcD.legacy ? '<p class="mc-warn" role="note">Este registro guardou só os totais, sem a lista de alimentos. Monte a composição abaixo: ao salvar, os totais passam a vir dela.</p>' : ''}
    <form id="mf-form" data-id="${esc(m.id)}" novalidate>
    <h3 class="mc-h3">Alimentos</h3><div id="mc-items" class="mc-items">${mcItemsHTML()}</div>
    <div class="bl-srch"><label class="fl" for="mc-s">Adicionar alimento</label><input class="in" type="search" id="mc-s" placeholder="Digite o nome do alimento" autocomplete="off" enterkeyhint="search"><div class="bl-sr" id="mc-sr" aria-live="polite"></div>${mfFavs()}</div>
    <h3 class="mc-h3">Total da refeição</h3><div id="mc-tot">${mcSumHTML(mcTotals(mcD.items))}</div>
    <p class="hint" style="margin:8px 0 0">Registrado antes: ${before}.</p>
    <p class="err" id="mf-err" role="alert"></p><div class="stack" style="margin-top:10px"><button class="btn pri full" type="submit">Salvar alimentos</button><button class="btn full" type="button" data-mc="mfcancel">Cancelar</button></div></form>`;
}
function mfOpen(id) {
  const m = blMeals().find(x => x.id === id); if (!m) return;
  const its = Array.isArray(m.its) ? m.its : [];
  mcD = { log: m.id, legacy: !its.length, items: its.map(i => ({ f: i.f, q: i.q, n: i.n, ...(i.u === 'g' ? { u: 'g' } : {}) })) };
  openSheet(mfFormHTML(m));
}
function mfSave() {
  const e = $('#mf-err'), err = s => { if (e) e.textContent = s; return false; };
  const m = mcD && mcD.log ? blMeals().find(x => x.id === mcD.log) : null; if (!m) { closeSheet(); return false; }
  const items = mcD.items;
  if (!items.length) return err('Adicione pelo menos um alimento. Para apagar a refeição, use "Excluir registro".');
  for (const it of items) {
    const f = blFood(it.f); if (!f) return err('"' + (it.n || 'Um alimento') + '" foi removido do cadastro. Remova-o da lista para salvar.');
    if (!(mcNum(it.q) > 0)) return err('Informe a quantidade de ' + f.name + ' (maior que zero).');
    if (it.q > MC_MAXQ) return err('Quantidade de ' + f.name + ' muito alta (máximo ' + MC_MAXQ + ').');
  }
  const list = items.map(it => ({ f: it.f, q: mcRound(it.q), ...(it.u === 'g' ? { u: 'g' } : {}) })), t = blSum('_', { _: list });
  if (t.inv) return err('Há alimento com quantidade inválida ou sem carboidrato/fibra no cadastro. Corrija em Alimentos ou remova o item.');
  if (m.ex != null && m.onet == null) m.onet = m.net; /* carboidratos que o bolus original usou: guardados na primeira correção */
  m.its = list.map(mcLogItem).filter(Boolean);
  m.net = t.net; m.carb = t.carb; delete m.fpar; Object.assign(m, blRecFib(t)); m.prot = t.prot; m.fat = t.fat; m.kcal = t.kcal; m.fed = Date.now();
  return true;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-mc]'); if (!b) return;
  if (b.dataset.mc === 'mfedit') { e.stopPropagation(); mfOpen(b.dataset.id); }
  else if (b.dataset.mc === 'mfcancel') { mcD = null; closeSheet(); }
}, true);
document.addEventListener('submit', e => {
  if (e.target.id !== 'mf-form') return; e.preventDefault();
  try { if (!mfSave()) return; mcD = null; blSave(); closeSheet(); render(); toast('Alimentos da refeição atualizados.'); }
  catch (err) { console.error(err); toast('Não foi possível salvar: ' + (err && err.message || err)); }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT' && e.target.closest && e.target.closest('#mf-form')) e.preventDefault(); });
