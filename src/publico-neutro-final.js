/* ================= GLUXO · substitutos neutros FINAIS do build PÚBLICO (entram antes de init.js) =================
   Dependem de VIEWS/TITLES (app.js), por isso entram depois dele. O build oficial nunca inclui este arquivo. */

/* Página "Alimentos": a biblioteca de alimentos e refeições salvas que vivia dentro da página do Bolus. Sem razão, dose ou cálculo. */
TITLES.bolus = 'Alimentos';

/* ---------- Temporizador opcional e independente (app público). Contagem simples em segundos, desligada por padrão e controlada só por toques do usuário.
   Não lê glicemias, episódios nem configurações; não gera avisos, notificações, sons ou texto clínico; não grava nada (some ao fechar o app). ---------- */
const pubTmr = { on: false, run: false, acc: 0, t0: 0, iv: 0 };
const pubTmrMs = () => pubTmr.acc + (pubTmr.run ? Date.now() - pubTmr.t0 : 0);
function pubTmrClock() { const s = Math.floor(pubTmrMs() / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60, p = n => String(n).padStart(2, '0'); return (h ? h + ':' : '') + p(m) + ':' + p(x); }
function pubTmrHTML() {
  if (!pubTmr.on) return `<div id="pub-tmr" style="margin-top:14px;text-align:center"><button type="button" class="blf-lk" data-tmr="on">Ativar temporizador (opcional)</button></div>`;
  const b = (a, t, pri) => `<button type="button" class="btn${pri ? ' pri' : ''}" data-tmr="${a}">${t}</button>`;
  return `<div id="pub-tmr" style="margin-top:14px;padding:14px;border-radius:16px;background:var(--s2);border:1px solid var(--line);text-align:center"><p class="hint" style="margin:0 0 6px">Temporizador simples e independente. Ele só conta o tempo: não usa suas medições.</p>
    <div class="num" id="pub-tmr-clk" role="timer" aria-live="off" aria-label="Temporizador" style="font-size:34px;font-weight:700;margin:4px 0 10px">${pubTmrClock()}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center">${pubTmr.run ? b('pause', 'Pausar') : b('start', pubTmr.acc > 0 ? 'Retomar' : 'Iniciar', true)}${b('reset', 'Reiniciar')}${b('off', 'Encerrar')}</div></div>`;
}
function pubTmrRefresh() { const o = document.getElementById('pub-tmr'); if (o) o.outerHTML = pubTmrHTML(); }
function pubTmrTick() { const c = document.getElementById('pub-tmr-clk'); if (c) c.textContent = pubTmrClock(); }
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-tmr]'); if (!b) return; const a = b.dataset.tmr;
  if (a === 'on') { pubTmr.on = true; pubTmr.run = false; pubTmr.acc = 0; }
  else if (a === 'start') { if (!pubTmr.run) { pubTmr.run = true; pubTmr.t0 = Date.now(); } }
  else if (a === 'pause') { if (pubTmr.run) { pubTmr.acc += Date.now() - pubTmr.t0; pubTmr.run = false; } }
  else if (a === 'reset') { pubTmr.acc = 0; pubTmr.t0 = Date.now(); pubTmr.run = false; }
  else if (a === 'off') { pubTmr.on = false; pubTmr.run = false; pubTmr.acc = 0; }
  clearInterval(pubTmr.iv); pubTmr.iv = pubTmr.run ? setInterval(pubTmrTick, 1000) : 0;
  pubTmrRefresh();
});

/* Divulgação de saúde exigida na experiência pública. A descrição da loja também precisa conter o mesmo aviso. */
const pubViewSobreOriginal = viewSobre;
viewSobre = function () {
  const html = pubViewSobreOriginal();
  return html.replace(
    /<h2 class="sec">Avisos<\/h2><div class="card">[\s\S]*?<\/div>/,
    '<h2 class="sec">Avisos importantes</h2><div class="card"><p class="hint" style="margin:0"><b>O GLUXO Registro não é um dispositivo médico e não diagnostica, trata, cura ou previne qualquer condição médica.</b> É uma ferramenta de registro e acompanhamento pessoal. Não substitui orientação, diagnóstico ou tratamento por profissional de saúde. Não use estimativas ou registros do aplicativo para decidir ou alterar doses de medicamentos ou insulina. Para decisões sobre sua saúde, consulte sua equipe de saúde.</p></div>'
  );
};
