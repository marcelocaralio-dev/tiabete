/* ================= Cadastro estruturado de insulina (Meu Tratamento) =================
   Campos encadeados com busca, sugestões e digitação livre; os dados e as regras ficam em insulin-catalog.js. */
const INSC_FIELDS = [['ingredient', 'Princípio ativo'], ['brand', 'Nome comercial'], ['pres', 'Apresentação'], ['conc', 'Concentração'], ['maker', 'Fabricante']];
function insCadOptsHTML(field, it) {
  const l = insCadOptions(field, it);
  if (!l.length) return '<p class="hint" style="margin:0">Sem sugestão para este produto. Digite acima.</p>';
  return l.map(o => `<button type="button" class="btn full insc-opt" data-act="insc-pick" data-v="${esc(o.v)}" data-q="${esc(insCadNorm(o.v + ' ' + o.s))}" aria-pressed="${insCadNorm(o.v) === insCadNorm(it[field])}"><span>${esc(o.v)}</span>${o.s ? `<small>${esc(o.s)}</small>` : ''}</button>`).join('');
}
function insCadFormHTML(it) {
  const extra = it.role && !INSC_ING[it.role] ? [[it.role, it.role === 'mista' ? 'Pré-misturada' : 'Outra']] : [];
  const types = [['', 'Selecione'], ['basal', 'Basal'], ['rapida', 'Rápida'], ...(extra.length ? extra : [['mista', 'Pré-misturada'], ['outra', 'Outra']])];
  const old = !it.brand && !it.ingredient && !INSC_GENERIC.includes(insCadNorm(it.name));
  return `<div class="field full insc-box">${old ? `<p class="hint" style="margin:0 0 8px">Cadastro anterior: <b>${esc(it.name)}</b>. O app não adivinha a insulina pelo nome: confirme abaixo o que você usa.</p>` : ''}
    <label class="fl" for="in-t-${it.id}">Tipo de insulina</label><select class="in" id="in-t-${it.id}" data-insc="role">${types.map(([v, l]) => `<option value="${v}" ${it.role === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
    ${INSC_FIELDS.map(([k, l]) => `<details class="insc-sel" data-f="${k}"><summary><span class="fl">${l}</span><b class="${it[k] ? '' : 'insc-vazio'}">${esc(it[k] || 'Selecionar')}</b></summary><div class="insc-pop"><input class="in" type="search" data-insc-q maxlength="80" autocomplete="off" aria-label="Buscar ${l}" placeholder="Buscar ou digitar"><div class="insc-opts">${insCadOptsHTML(k, it)}</div><button type="button" class="btn full insc-man" data-act="insc-pick" data-v="" hidden></button>${it[k] ? '<button type="button" class="btn full" data-act="insc-pick" data-v="">Limpar campo</button>' : ''}</div></details>`).join('')}</div>`;
}
async function insCadSave(id, field, value) {
  const it = (S.plan.insulin || []).find(x => x.id === id); if (!it) return;
  const before = it.name; if (!insCadApply(it, field, value)) return;
  it.identAt = Date.now(); /* registros anteriores a este momento não recebem a identificação nova */
  plLog(before !== it.name ? 'Renomeou: ' + (before || 'item') + ' → ' + it.name : 'Atualizou a identificação de: ' + (it.name || 'item'));
  S.planOpen[it.id] = true; await plSave(); render();
}
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act="insc-pick"]'); if (!el) return;
  const box = el.closest('.pl-it[data-id]'), sel = el.closest('.insc-sel'); if (!box || !sel) return;
  await insCadSave(box.dataset.id, sel.dataset.f, el.dataset.v);
});
document.addEventListener('change', async e => {
  const t = e.target; if (!t.dataset || t.dataset.insc !== 'role') return;
  const box = t.closest('.pl-it[data-id]'); if (box) await insCadSave(box.dataset.id, 'role', t.value);
});
document.addEventListener('input', e => {
  const t = e.target; if (!t.dataset || t.dataset.inscQ === undefined) return;
  const pop = t.closest('.insc-pop'), q = insCadNorm(t.value); let exact = false;
  pop.querySelectorAll('.insc-opt').forEach(b => { b.hidden = !!q && !b.dataset.q.includes(q); if (insCadNorm(b.dataset.v) === q) exact = true; });
  const man = pop.querySelector('.insc-man'); man.hidden = !q || exact; man.dataset.v = t.value.trim(); man.textContent = 'Usar “' + t.value.trim() + '”';
});
