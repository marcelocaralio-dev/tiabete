/* ================= GLUXO · substitutos neutros FINAIS do build PÚBLICO (entram antes de init.js) =================
   Dependem de VIEWS/TITLES (app.js), por isso entram depois dele. O build oficial nunca inclui este arquivo. */

/* Página "Alimentos": a biblioteca de alimentos e refeições salvas que vivia dentro da página do Bolus. Sem razão, dose ou cálculo. */
TITLES.bolus = 'Alimentos';

/* Divulgação de saúde exigida na experiência pública. A descrição da loja também precisa conter o mesmo aviso. */
const pubViewSobreOriginal = viewSobre;
viewSobre = function () {
  const html = pubViewSobreOriginal();
  return html.replace(
    /<h2 class="sec">Avisos<\/h2><div class="card">[\s\S]*?<\/div>/,
    '<h2 class="sec">Avisos importantes</h2><div class="card"><p class="hint" style="margin:0"><b>O GLUXO Registro não é um dispositivo médico e não diagnostica, trata, cura ou previne qualquer condição médica.</b> É uma ferramenta de registro e acompanhamento pessoal. Não substitui orientação, diagnóstico ou tratamento por profissional de saúde. Não use estimativas ou registros do aplicativo para decidir ou alterar doses de medicamentos ou insulina. Para decisões sobre sua saúde, consulte sua equipe de saúde.</p></div>'
  );
};
