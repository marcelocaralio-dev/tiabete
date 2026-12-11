/* ================= GLUXO · substitutos neutros FINAIS do build PÚBLICO (entram antes de init.js) =================
   Dependem de VIEWS/TITLES (app.js), por isso entram depois dele. O build oficial nunca inclui este arquivo. */

/* Página "Alimentos": a biblioteca de alimentos e refeições salvas que vivia dentro da página do Bolus. Sem razão, dose ou cálculo. */
VIEWS.bolus = () => `<div id="bl" class="bl-pub">${blFoodsView()}</div>`;
TITLES.bolus = 'Alimentos';
