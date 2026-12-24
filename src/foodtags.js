/* ================= Etiquetas de identificação de alimentos: tela (camada complementar à busca por texto) =================
   Cada resultado é um registro que existe (biblioteca da pessoa ou catálogo), com o id e os valores dele; as etiquetas só filtram.
   As características do catálogo vêm prontas de foodlib/tags.json (gerado por scripts/foodtags-build.js), funcionam sem internet. */
const FTU = { q: null, a: null, sel: {}, max: 6, tags: null, loading: false, mem: new Map() };
function ftLoad() {
  if (FTU.tags || FTU.loading) return;
  FTU.loading = true;
  fetch('foodlib/tags.json').then(r => r.ok ? r.json() : null).catch(() => null).then(j => { FTU.tags = j && j.v === FT_VER ? j.tags : {}; FTU.loading = false; FTU.mem.clear(); flRefreshUi(); });
}
/* registro do catálogo: usa o que foi preparado; só interpreta o que não estiver no arquivo (ex.: registro novo vindo da nuvem), uma vez */
function ftOfRec(r) {
  let p = FTU.mem.get(r.id); if (p) return p;
  const t = FTU.tags && FTU.tags[r.id];
  p = t === 0 ? { a: null, c: {} } : t ? { a: t[0], c: t[1], st: t[2] } : ftParse(r);
  FTU.mem.set(r.id, p); return p;
}
function ftOfFood(f) {
  const r = f.cid && FL.byId && FL.byId.get(f.cid); if (r) return ftOfRec(r);
  const k = 'f:' + f.id + ':' + f.name; let p = FTU.mem.get(k); if (!p) { p = ftParse({ name: f.name }); FTU.mem.set(k, p); } return p;
}
function ftCands(a) {
  const out = [], mine = flMine(S.bl.foods, flKey);
  (S.bl.foods || []).forEach(f => { const p = ftOfFood(f); if (p.a === a) out.push({ p, id: f.id, f, mine: true }); });
  (FL.idx || []).forEach(e => { const r = e.r; if (mine(r) || !flUsable(r)) return; const p = ftOfRec(r); if (p.a === a) out.push({ p, id: 'cat:' + r.id, f: r }); });
  return out;
}
const ftNum = v => v == null ? '—' : String(Math.round(v * 10) / 10).replace('.', ',');
/* o título é o nome do registro em português (completo e fiel, inclusive nos pratos mistos); as etiquetas servem para filtrar */
function ftRow(x) {
  const f = x.f, per = f.basis === 'un' ? f.unit : '100 g', tag = x.mine ? flTag(f, S.bl.foods) : (S.bl.foods || []).some(y => y.cid === f.id && flModified(y)) ? 'Original' : '', src = [tag, x.mine ? (tag === 'Sua versão' ? '' : 'Sua biblioteca') : (f.src && f.src.ref) || ''].filter(Boolean).join(' · ');
  const sub = [`${ftNum(f.carb)} g carb em ${per}`, x.p.st === 'composto' ? 'Prato composto' : '', src].filter(Boolean).join(' · ');
  return `<button type="button" class="blf-fr" data-bf="fopen" data-food="${esc(x.id)}"><span class="blf-rn"><b>${esc(ftShow(f.name))}</b><small>${esc(sub)}</small></span><span class="blf-add" aria-hidden="true">${typeof BLF_I !== 'undefined' ? BLF_I.plus : '+'}</span></button>`;
}
function ftPanelHTML(q, skip) {
  const query = ftQuery(q);
  if (!query) { FTU.q = null; return ''; }
  if (!FL.idx && FL.st !== 'absent' && FL.st !== 'mem') flEnsure().then(flRefreshUi);
  ftLoad(); if (FTU.loading) return '';
  if (FTU.q !== q) { FTU.q = q; FTU.a = query.a; FTU.sel = { ...query.c }; FTU.max = 6; }
  const all = ftCands(FTU.a), sel = FTU.sel;
  if (!all.length || (all.length < 2 && !Object.keys(sel).length)) return '';
  const hit = all.filter(x => ftMatch(x.p, FTU.a, sel) && !(skip && skip.includes(x.id))), facets = ftFacets(all.map(x => x.p), FTU.a, sel);
  hit.sort((x, y) => (y.mine ? 1 : 0) - (x.mine ? 1 : 0) || (x.p.st === 'composto' ? 1 : 0) - (y.p.st === 'composto' ? 1 : 0) || Object.keys(x.p.c).length - Object.keys(y.p.c).length || x.f.name.localeCompare(y.f.name, 'pt-BR'));
  const head = ftTitle({ a: FTU.a, c: sel.corte && sel.corte !== '?' ? { corte: sel.corte } : {} });
  const chips = facets.map(g => `<p class="ft-q">${esc(g.q)}</p><div class="ft-chips" role="group" aria-label="${esc(g.q)}">${g.opts.map(o => `<button type="button" class="blf-pill ft-chip${o.on ? ' on' : ''}" data-ft="${g.d}:${esc(o.v)}" aria-pressed="${o.on}">${o.on ? '✓ ' : ''}${esc(o.label)}</button>`).join('')}</div>`).join('');
  const list = hit.length
    ? `<p class="blf-cap">${hit.length} ${hit.length === 1 ? 'registro compatível' : 'registros compatíveis'}</p><div class="blf-fl2">${hit.slice(0, FTU.max).map(x => ftRow(x)).join('')}</div>${hit.length > FTU.max ? '<button type="button" class="blf-pill ft-more" data-ft="more:1">Mostrar mais</button>' : ''}`
    : skip && all.some(x => skip.includes(x.id) && ftMatch(x.p, FTU.a, sel)) ? '' : '<p class="ft-none" role="status">Nenhum registro compatível com essas escolhas. Toque numa etiqueta marcada para desfazer.</p>';
  return `<section class="ft" aria-label="Identificar o alimento"><p class="ft-head">${esc(head)}</p>${chips}${list}</section><p class="blf-cap blf-cap2">Busca por texto</p>`;
}
document.addEventListener('click', ev => {
  const b = ev.target.closest && ev.target.closest('[data-ft]'); if (!b) return;
  const i = b.dataset.ft.indexOf(':'), d = b.dataset.ft.slice(0, i), v = b.dataset.ft.slice(i + 1);
  if (d === 'more') FTU.max += 10; else { if (FTU.sel[d] === v) delete FTU.sel[d]; else FTU.sel[d] = v; FTU.max = 6; }
  const xs = [...document.querySelectorAll('.ft-chips')].map(e => [e.getAttribute('aria-label'), e.scrollLeft]);
  blfZoneRefresh(); /* mantém a rolagem lateral de cada fileira */
  xs.forEach(([l, x]) => { const e = document.querySelector('.ft-chips[aria-label="' + l + '"]'); if (e) e.scrollLeft = x; });
});
