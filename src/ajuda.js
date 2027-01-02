/* ===== Ajuda Contextual (?) =====
   Componente único: ajBtn(id) desenha o botão; o painel usa a folha padrão do app (openSheet: Voltar do Android, toque fora e rolagem própria).
   Conteúdo em src/ajuda-textos.js: AJ[id] = () => ({ t: título, i: introdução, s: [[subtítulo, texto ou lista]] }). */
const AJ = {};
const ajBtn = (id, cls = '') => AJ[id] ? `<button type="button" class="aj-q ${cls}" data-aj="${id}" aria-label="Ajuda sobre ${AJ[id]().t}" aria-haspopup="dialog"><span aria-hidden="true">?</span></button>` : '';
function ajOpen(id) {
  const c = AJ[id] && AJ[id](); if (!c) return;
  const body = v => Array.isArray(v) ? `<ul>${v.map(x => `<li>${x}</li>`).join('')}</ul>` : /^</.test(v) ? v : `<p>${v}</p>`;
  openSheet(`<div class="aj-top"><h2>${c.t}</h2><button type="button" class="aj-b" data-aj-max aria-pressed="false">Expandir</button><button type="button" class="aj-b" data-act="close" aria-label="Fechar ajuda">✕</button></div><div class="aj-body">${c.i ? `<p>${c.i}</p>` : ''}${c.s.map(([h, v]) => `<h3>${h}</h3>${body(v)}`).join('')}</div>`);
  const sh = document.querySelector('#sheet-bg .sheet'); sh.classList.add('aj'); sh.setAttribute('aria-label', c.t);
  const grab = sh.querySelector('.grab'); let y = null;
  grab.addEventListener('pointerdown', e => { y = e.clientY; grab.setPointerCapture(e.pointerId); });
  grab.addEventListener('pointerup', e => { if (y === null) return; const d = e.clientY - y; y = null; if (d < -40) ajMax(sh, true); else if (d > 60) { if (sh.classList.contains('max')) ajMax(sh, false); else closeSheet(); } });
}
function ajMax(sh, on) { sh.classList.toggle('max', on); const b = sh.querySelector('[data-aj-max]'); b.textContent = on ? 'Reduzir' : 'Expandir'; b.setAttribute('aria-pressed', String(on)); }
document.addEventListener('click', e => {
  const q = e.target.closest && e.target.closest('[data-aj], [data-aj-max]'); if (!q) return;
  if (q.dataset.aj) ajOpen(q.dataset.aj); else { const sh = q.closest('.sheet'); ajMax(sh, !sh.classList.contains('max')); }
});
