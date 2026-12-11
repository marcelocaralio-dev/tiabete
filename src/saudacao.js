/* ================= Saudação animada ao registrar uma glicemia (Prompt 57; redesenho vertical) =================
   Depois que uma NOVA medição é salva com sucesso, aparece por 3 s (igual nos quatro cards) um cartão vertical (280 × 358 px, mesma medida
   nos quatro) no CENTRO da tela, em uma camada temporária sobre a interface: sem botão, sem capturar toque e sem mexer no layout.
   · Composição (de cima para baixo): selo de status · medidor em arco (270°) com o valor no centro, ícone de situação e a posição do valor
     dentro da faixa (agulha + preenchimento) · frase. A recuperação ainda traz a explicação curta. A antiga gota foi retirada.
   · Quatro cards, mesma estrutura, identidade própria: abaixo (atenção: batimento calmo e pontos que sobem) · dentro (equilíbrio: traço ✓, brilho e
     confete verde contido) · acima (alerta: onda que parte da agulha) · recuperação (o arco sai da zona baixa, em rosa, e chega à posição atual, em verde).
   · Classificação: a faixa que a pessoa configurou em Metas e referências (mtGoals(MT_CFG), padrão 70–180). Nenhum limite novo é criado.
     abaixo = menor que o limite inferior · dentro = do inferior ao superior (inclusive) · acima = maior que o superior.
     A posição da agulha é só visual (usa os mesmos limites); não classifica nada.
   · Recuperação de hipoglicemia: mensagem e animação próprias no lugar da saudação comum, só na primeira medição >= 70 depois de uma baixa.
   · Frases: sorteadas só do grupo da própria classificação; nunca repete a mesma frase do registro anterior (também entre grupos).
   · Registros em sequência: só existe uma saudação por vez; a nova substitui a anterior na hora (os dois temporizadores da anterior são cancelados).
   · Só visual: não grava dado de saúde, não altera cálculo, alerta, notificação ou protocolo. Uma falha aqui nunca atrapalha o salvamento. */
(function () {
  const POOLS = {
    low: ['Vamos cuidar disso!', 'Atenção à glicemia.', 'Precisamos cuidar disso.', 'Vamos acompanhar de perto.'],
    ok: ['Bom trabalho!', 'Glicemia na faixa!', 'Excelente resultado!', 'Continue assim!', 'Muito bem!'],
    high: ['Vamos melhorar isso!', 'Precisamos cuidar disso.', 'Vamos acompanhar de perto.', 'Atenção à glicemia.', 'Seguimos trabalhando!']
  };
  const LBL = { low: 'Abaixo da faixa', ok: 'Dentro da faixa', high: 'Acima da faixa' };
  /* Recuperação de hipoglicemia (primeira medição >= 70 depois de uma baixa do episódio ativo, ver heFirstRecovery). Texto próprio, fora do sorteio:
     fala em andamento, nunca em glicemia normalizada nem episódio encerrado. A 2ª frase respeita a faixa configurada pela pessoa. */
  /* @clinico:inicio */const REC = { lbl: 'Depois da hipo', title: 'Recuperação em andamento!', lead: 'Sua glicemia voltou a ' + HE_LOW + ' mg/dL ou mais',
    ok: '. Mais um passo para recuperar o equilíbrio. Continue acompanhando sua glicose!',
    low: ', mas ainda está abaixo da sua faixa. Continue acompanhando sua glicose!',
    high: ' e agora está acima da sua faixa. Continue acompanhando sua glicose!' };/* @clinico:fim *//* @publico:const REC = {}; */
  /* Os quatro cards ficam na tela o MESMO tempo (3 s, com entrada e saída suaves dentro desse tempo). */
  const SHOW_MS = 3000, REC_MS = SHOW_MS, OUT_MS = 520, KEY = 'gx-greet-last';
  /* ícones de traço (24×24) dentro do medidor: seta para baixo, traço de confirmação, seta para cima e coração */
  const IC = {
    low: '<path d="M12 4.5v13"/><path d="M6.5 12.5 12 18l5.5-5.5"/>',
    ok: '<path class="gx-chk" pathLength="1" d="M5 12.8l4.4 4.4L19 7.4"/>',
    high: '<path d="M12 19.5v-13"/><path d="M6.5 11.5 12 6l5.5 5.5"/>',
    rec: '<path d="M12 20.2s-7.2-4.5-7.2-10.1A4.1 4.1 0 0 1 12 7.6a4.1 4.1 0 0 1 7.2 2.5c0 5.6-7.2 10.1-7.2 10.1z"/>'
  };
  let cur = null, lastText = '';
  try { lastText = String(localStorage.getItem(KEY) || ''); } catch (e) { }

  /* faixa configurada pelo usuário; sem ela (não deveria acontecer), usa a mesma classificação do restante do app */
  function limits() {
    try { if (typeof mtGoals === 'function' && typeof MT_CFG !== 'undefined') { const g = mtGoals(MT_CFG); if (g && isFinite(g.low) && isFinite(g.high) && g.high > g.low) return { lo: g.low, hi: g.high }; } } catch (e) { }
    /* @clinico:inicio */return { lo: HE_LOW, hi: HE_LOW * 2.5 };/* @clinico:fim *//* @publico:return { lo: 70, hi: 175 }; */   /* só para posicionar a agulha; não classifica */
  }
  function band(v) {
    if (typeof v !== 'number' || !isFinite(v)) return null;
    try {
      if (typeof mtGoals === 'function' && typeof MT_CFG !== 'undefined') { const g = mtGoals(MT_CFG); if (g && isFinite(g.low) && isFinite(g.high)) return v < g.low ? 'low' : v <= g.high ? 'ok' : 'high'; }
    } catch (e) { }
    const k = bandOf(v).k; return k === 'vlow' || k === 'low' ? 'low' : k === 'ok' ? 'ok' : 'high';
  }
  /* Posição VISUAL do valor no medidor (4–96 %): 1/4 do arco = abaixo, 1/2 = dentro, 1/4 = acima. Só desenho; não classifica nada. */
  function pos(v) {
    const { lo, hi } = limits(); let p;
    if (v < lo) p = 4 + 21 * Math.max(0, Math.min(1, (v - lo * .5) / (lo * .5)));
    else if (v <= hi) p = 25 + 50 * (v - lo) / (hi - lo);
    else p = 75 + 21 * Math.min(1, (v - hi) / (hi * .6));
    return Math.round(Math.max(4, Math.min(96, p)) * 10) / 10;
  }
  function pick(k) {
    const pool = POOLS[k]; if (!pool) return '';
    const cand = pool.filter(t => t !== lastText), src = cand.length ? cand : pool;
    const t = src[Math.floor(Math.random() * src.length)];
    lastText = t; try { localStorage.setItem(KEY, t); } catch (e) { }
    return t;
  }
  const rm = el => { try { if (el && el.parentNode) el.parentNode.removeChild(el); } catch (e) { } };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const SOFT = ['#FFB9BF', '#FFA9B0', '#F4C6CB', '#FF9AA3'];
  const GREENS = ['#4ade80', '#22c55e', '#86efac', '#16a34a', '#bbf7d0'];
  /* efeitos contidos na área do medidor: pontos suaves que sobem (abaixo) e confete curto que se dissolve antes de chegar às bordas (dentro) */
  function fx(box, k) {
    if (!box) return;
    const mk = (st) => { const d = document.createElement('i'); d.className = 'gx-p'; d.style.cssText = st; box.appendChild(d); return d; };
    if (k === 'ok') { const cs = (typeof RW_GREENS !== 'undefined' && RW_GREENS && RW_GREENS.length) ? RW_GREENS : GREENS; for (let i = 0; i < 22; i++) { const a = rnd(0, Math.PI * 2), d = rnd(46, 100); mk(`--c:${cs[i % cs.length]};--dx:${(Math.cos(a) * d).toFixed(0)}px;--dy:${(Math.sin(a) * d * .8 - 10).toFixed(0)}px;--r:${rnd(-260, 260).toFixed(0)}deg;--s:${rnd(5, 8).toFixed(0)}px;--dl:${rnd(.25, .55).toFixed(2)}s`).classList.add('gx-burst'); } return; }
    if (k === 'low') for (let i = 0; i < 9; i++) { const d = mk(`--x:${rnd(26, 74).toFixed(0)}%;--c:${SOFT[i % SOFT.length]};--dl:${rnd(.5, 1.7).toFixed(2)}s;--dx:${rnd(-18, 18).toFixed(0)}px;--s:${rnd(5, 8).toFixed(0)}px`); d.classList.add('gx-rise'); }
  }
  const val = g => `<span class="gx-val num"><b class="gx-v">${typeof fn === 'function' ? fn(g, 1) : g}</b><span class="gx-u">mg/dL</span></span>`;
  /* Um único molde para os quatro cards. k = low | ok | high | rec; zone = faixa do valor (só na recuperação). */
  function build(k, glucose, zone) {
    const isRec = k === 'rec', p1 = pos(glucose), p0 = isRec ? 12 : 0;
    const f1 = (75 * p1 / 100).toFixed(2), f0 = (75 * p0 / 100).toFixed(2), a1 = (135 + 2.7 * p1).toFixed(1), a0 = (135 + 2.7 * p0).toFixed(1);
    const label = isRec ? REC.lbl : LBL[k];
    const text = isRec ? REC.title : pick(k);
    const root = document.createElement('div');
    root.id = 'gx-greet'; root.className = 'gx-gr gx-g-' + k; root.setAttribute('role', 'status'); root.setAttribute('aria-live', 'polite');
    const c = 'cx="100" cy="100" r="82" pathLength="100"';
    root.innerHTML = `<div class="gx-glass"><span class="gx-lbl"><i class="gx-dot"></i>${esc(label)}</span>
      <div class="gx-hero"><div class="gx-fx" aria-hidden="true"></div><div class="gx-gw"><span class="gx-halo" aria-hidden="true"></span>
        <svg class="gx-gauge" viewBox="0 0 200 200" aria-hidden="true" focusable="false">${isRec ? '<defs><linearGradient id="gx-rec-grad" gradientUnits="userSpaceOnUse" x1="182" y1="100" x2="100" y2="18"><stop offset="0" class="gx-s0"/><stop offset="1" class="gx-s1"/></linearGradient></defs>' : ''}
          <g transform="rotate(135 100 100)"><circle class="gx-track" ${c}/><circle class="gx-prog" ${c} style="--f0:${f0};--f1:${f1}"/><circle class="gx-tick" ${c} style="stroke-dashoffset:-18.4"/><circle class="gx-tick" ${c} style="stroke-dashoffset:-55.9"/></g>
          ${isRec ? `<g class="gx-ghost" style="--a0:${a0}deg"><circle cx="182" cy="100" r="6"/></g>` : ''}
          <g class="gx-needle" style="--a0:${a0}deg;--a1:${a1}deg"><circle class="gx-dotp" cx="182" cy="100" r="10"/><circle class="gx-nd" cx="182" cy="100" r="9"/></g></svg>
        <div class="gx-read"><svg class="gx-ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${IC[k]}</svg>${val(glucose)}</div></div></div>
      <div class="gx-chip"><b class="gx-t">${esc(text)}</b>${isRec ? `<span class="gx-sub">${REC.lead}${REC[zone] || REC.ok}</span>` : ''}</div></div>`;
    fx(root.querySelector('.gx-fx'), k);
    return { root, text };
  }
  /* Mostra a saudação da classificação k ('rec' = recuperação, com zone = faixa do valor). Substitui na hora qualquer saudação ainda na tela. Devolve { band, text } ou null. */
  function show(k, glucose, zone) {
    const isRec = k === 'rec'; if ((!isRec && !POOLS[k]) || !document.body) return null;
    if (cur) { clearTimeout(cur.t1); clearTimeout(cur.t2); rm(cur.el); cur = null; }
    const { root: el, text } = build(k, glucose, zone), ms = isRec ? REC_MS : SHOW_MS; document.body.appendChild(el);
    const o = { el, t1: setTimeout(() => { try { el.classList.add('gx-out'); } catch (e) { } }, ms - OUT_MS), t2: setTimeout(() => { rm(el); if (cur === o) cur = null; }, ms) };
    cur = o; return { band: k, text };
  }
  /* Ponto de entrada: chamado depois de uma medição NOVA salva com sucesso. */
  function greet(rec) {
    try { if (!rec || rec.source === 'exemplo' || rec.example === true) return null; const k = band(rec.glucose); if (!k) return null; return /* @clinico:inicio */typeof heTakeRecovery === 'function' && heTakeRecovery(rec.id)/* @clinico:fim *//* @publico:false */ ? show('rec', rec.glucose, k) : show(k, rec.glucose); } catch (e) { console.error(e); return null; }
  }
  window.gxGreet = greet;
  window.TB_GREET = { greet, show, band, pick, pos, POOLS, LBL, REC, MS: SHOW_MS, REC_MS, active: () => !!cur };
})();
