/* GLUXO · Painel da bolha de alertas (#acp): ele não tem fundo próprio e se recolhe no "pointerdown", então o "click" do mesmo toque cairia
   no que está atrás. Aqui esse toque é consumido (fase de captura) até terminar.
   Cards com fundo (folhas, detalhe, protocolo, conquista, relógio, menu) não passam por aqui: fecham no próprio "click" (outsideClose, app.js). */
(function () {
  const G = { on: false, fail: 0, rel: 0 };
  const SWALLOW = ['click', 'dblclick', 'auxclick', 'mousedown', 'mouseup'];
  const disarm = () => { G.on = false; clearTimeout(G.fail); clearTimeout(G.rel); };
  const arm = () => { disarm(); G.on = true; G.fail = setTimeout(disarm, 10000); };
  /* Toque fora do painel aberto, sem nenhum card por cima? */
  const outsidePanel = t => !!(t && t.closest) && typeof AC !== 'undefined' && AC.open && !t.closest('#acp, #acb, .sheet-bg, #rw-bg, #dr-bg, #dr, #ck-bg');
  document.addEventListener('pointerdown', e => { if (!(e.button > 0) && outsidePanel(e.target)) arm(); }, true);
  const end = () => { if (G.on) { clearTimeout(G.rel); G.rel = setTimeout(disarm, 450); } };
  document.addEventListener('pointerup', end, true); document.addEventListener('pointercancel', disarm, true);
  SWALLOW.forEach(n => document.addEventListener(n, e => {
    if (!G.on) return; e.preventDefault(); e.stopImmediatePropagation();
    if (n === 'click') disarm();
  }, true));
  window.TB_OVG = { armed: () => G.on };
})();
