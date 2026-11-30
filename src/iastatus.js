/* ================= Estado da conexão com a IA (central, única fonte para todas as telas) =================
   Mostra se a IA está respondendo de verdade, e não só se existe uma chave cadastrada. Estados:
   none (não configurada) · untested (configurada, ainda não testada) · chk (verificando) · ok (conectada) · auth (falha de autenticação) ·
   limit (sem créditos ou limite de uso) · model (modelo indisponível) · net (falha de internet) · busy (erro temporário do provedor) · off (sem IA neste ambiente).
   Como o estado é conhecido, sem gastar crédito:
   - Configuração: lida do cofre local (sem rede). Chave guardada = "configurada, ainda não testada", nunca "conectada".
   - App Android: consulta gratuita à lista de modelos do provedor (confere internet, serviço, chave e se o modelo existe). Não gera texto.
     Ela NÃO enxerga créditos: por isso "conectada" por consulta quer dizer "chave aceita"; falta de crédito só aparece ao usar ou no teste completo.
   - Qualquer pedido real de IA que der certo ou falhar atualiza o estado na hora (via getSample); o teste completo da tela da IA também (evento tb-ai-config).
   - Trocar/remover a configuração (evento tb-ai-config) zera o estado antigo e descarta respostas que ainda estavam a caminho (gen).
   Para não pesar: "conectada" vale 5 min; falhas 30 s; consultas simultâneas viram uma só; o intervalo mínimo entre consultas forçadas é 10 s.
   Falha de crédito/modelo vinda de uso real só sai com um uso real bem-sucedido, teste completo ou nova configuração (a consulta gratuita não prova isso).
   Limite de uso espera 60 s antes de reconsultar. Todas as telas se atualizam no lugar (etiqueta, cartões, perfil, painel), sem redesenhar nem perder o que se digita. */
const IA_ROUTES = ['perguntas', 'exames', 'exame', 'comparar', 'bolus', 'ia'];
const IA_DEP = ['exames', 'exame', 'bolus']; /* telas cujo conteúdo muda quando a IA passa a estar (ou deixa de estar) configurada */
const IAS = { st: null, code: '', what: '', why: '', fix: '', detail: '', via: '', at: 0, okAt: 0, checkedAt: 0, until: 0, sticky: false, gen: 0, cfg: undefined, fp: '', busy: null, tok: null, syncing: null };
/* código → [estado, título, o que aconteceu / provável origem, o que fazer] */
const IA_INFO = {
  ai_not_configured: ['none', 'IA não configurada', 'Você ainda não informou o provedor e a chave da IA.', 'Toque em Configurar IA e siga os passos.'],
  ai_check_na: ['untested', 'IA configurada, ainda não testada', 'O provedor não permite conferir a conexão sem fazer uma consulta de verdade.', 'Use “Testar conexão” na tela da IA (faz um pedido curto ao provedor).'],
  ai_auth: ['auth', 'Falha de autenticação', 'O provedor não aceitou a chave (incompleta, apagada ou de outro provedor).', 'Cole a chave de novo, inteira, em Mais → Inteligência artificial.'],
  ai_billing: ['limit', 'Sem créditos no provedor', 'A conta no provedor está sem crédito ou sem cobrança ativa.', 'Adicione crédito no site do provedor ou troque de provedor.'],
  rate_limited: ['limit', 'Limite de uso atingido', 'O provedor limitou o uso da IA por agora.', 'Espere alguns minutos e tente de novo.'],
  ai_model: ['model', 'Modelo indisponível', 'O modelo escolhido não existe ou não está liberado para a sua chave.', 'Escolha outro modelo em Mais → Inteligência artificial.'],
  ai_network: ['net', 'Falha de internet', 'O aparelho não conseguiu falar com o provedor.', 'Confira o Wi-Fi ou os dados móveis e tente de novo.'],
  ai_timeout: ['net', 'Falha de internet', 'O provedor demorou demais para responder.', 'Confira a conexão e tente de novo.'],
  ai_busy: ['busy', 'Erro temporário do provedor', 'O serviço do provedor está sobrecarregado ou fora do ar.', 'Tente de novo em alguns minutos. Se continuar, troque de modelo.'],
  ai_unknown: ['busy', 'A IA não respondeu direito', 'A última consulta à IA não funcionou e não deu para saber o motivo.', 'Tente de novo. Se continuar, abra a configuração da IA e use “Testar conexão”.'],
  not_granted: ['off', 'IA não liberada', 'Este app não recebeu permissão para usar a IA.', 'Permita o acesso quando o aplicativo pedir a autorização.'],
  none: ['off', 'IA indisponível aqui', 'Este recurso só funciona dentro do Claude ou no aplicativo para Android.', '']
};
const IA_TITLE = { chk: 'Verificando conexão...', ok: 'IA conectada', untested: 'IA configurada, ainda não testada', none: 'IA não configurada' };
const IA_OKTX = { check: 'A chave foi aceita pelo provedor. Créditos só são conferidos quando a IA é usada ou no teste completo.', test: 'O teste completo com o provedor deu certo.', use: 'A IA respondeu normalmente na última vez em que foi usada.' };
const IA_GRANT = ['not_declared', 'sampling_disabled', 'capability_disabled', 'capability_removed', 'not_granted'];
/* falhas que não dizem nada sobre a conexão (pedido grande, resposta fora do formato, plano, formulário): não mexem no indicador */
const IA_IGNORE = ['aborted', 'invalid_json', 'prompt_too_large', 'empty_completion', 'ai_incomplete', 'ai_http', 'ai_insecure', 'ai_key_shape', 'ai_store', 'ai_base', 'ai_consent', 'premium_required', 'refused', 'image_rejected', 'images_unavailable', 'ai_capability', 'ai_truncated'];
const iaIsRoute = r => IA_ROUTES.includes(r);
const iaScrub = t => window.TB_AI && window.TB_AI.scrub ? window.TB_AI.scrub(t) : String(t || '').replace(/\b(?:sk-|gsk_|AIza)[A-Za-z0-9_\-.*•]{4,}/g, '•••').replace(/[A-Za-z0-9_\-.]{24,}/g, '•••'); /* nunca mostrar pedaços de chave */
const iaInfoObj = (c, e) => { const i = IA_INFO[c] || IA_INFO.ai_unknown; return { code: c, what: i[1], why: i[2], fix: i[3], detail: iaScrub([c, e && (e.detail || '')].filter(Boolean).join(' · ')), st: i[0] }; };
function iaCodeOf(e) {
  const c = (e && e.code) || '';
  if (IA_GRANT.includes(c)) return 'not_granted';
  if (c === 'ai_http' && /api key|invalid.*key|unauthori|permission/i.test(String((e && (e.detail || e.aiMsg || e.message)) || ''))) return 'ai_auth';
  return c;
}
function iaSet(st, o, via) {
  o = o || {}; const nx = { st, code: o.code || '', what: o.what || '', why: o.why || '', fix: o.fix || '', detail: o.detail || '' };
  const ch = IAS.st !== nx.st || IAS.code !== nx.code || IAS.via !== (via || '');
  Object.assign(IAS, nx, { via: via || '', at: Date.now() }); if (st === 'ok') IAS.okAt = IAS.at;
  if (ch) iaPaint();
}
const iaNone = () => { const o = iaInfoObj('ai_not_configured'); iaSet('none', o, ''); };
const iaUntested = () => { iaSet('untested', { code: '', what: IA_TITLE.untested, why: 'Há uma chave guardada, mas a conexão ainda não foi conferida.', fix: 'Toque em Verificar agora, ou use “Testar conexão” na tela da IA.' }, ''); };
/* Falha reconhecida. g = geração em que o pedido começou (resposta de configuração antiga é descartada); via = 'use' (pedido real), 'test' (teste completo) ou 'check' (consulta gratuita). */
function iaFail(e, g, via) {
  if (g != null && g !== IAS.gen) return;
  const c = iaCodeOf(e); if (IA_IGNORE.includes(c)) return;
  const o = iaInfoObj(IA_INFO[c] ? c : 'ai_unknown', e), real = via === 'use' || via === 'test';
  if (!real && IAS.sticky) return; /* falha de crédito/modelo vista no uso real continua valendo até haver prova de que passou */
  IAS.sticky = real && (c === 'ai_billing' || c === 'ai_model'); IAS.until = c === 'rate_limited' ? Date.now() + 60000 : 0;
  iaSet(o.st, o, via || '');
}
function iaOk(via, g) {
  if (g != null && g !== IAS.gen) return;
  const real = via === 'use' || via === 'test';
  if (!real && IAS.sticky) return; /* a consulta gratuita não prova que crédito/modelo voltaram */
  IAS.checkedAt = Date.now();
  if (IAS.st === 'ok' && IAS.via === via) { IAS.okAt = IAS.checkedAt; return; }
  if (IAS.st === 'ok' && !real && IAS.via !== 'check') { IAS.okAt = IAS.checkedAt; return; } /* já havia prova mais forte (uso real/teste): não rebaixa */
  if (real) { IAS.sticky = false; IAS.until = 0; }
  iaSet('ok', {}, via);
}
const iaFpOf = c => c ? [c.provider, c.model, c.base, c.rev || 0].join('|') : '';
/* Lê a configuração do cofre local (sem rede) e acerta o estado. */
async function iaSync() {
  if (!(window.TB_AI && window.TB_AI.peek)) return;
  if (IAS.syncing) return IAS.syncing;
  const g = IAS.gen;
  IAS.syncing = (async () => {
    let p = null; try { p = await window.TB_AI.peek(); } catch (e) { }
    if (g !== IAS.gen) return;
    const had = IAS.cfg, fp = iaFpOf(p);
    IAS.cfg = !!p;
    if (!p) { if (IAS.st !== 'none') iaNone(); }
    else if (IAS.fp && IAS.fp !== fp) { IAS.gen++; IAS.busy = null; IAS.tok = null; IAS.sticky = false; IAS.until = 0; IAS.checkedAt = 0; iaUntested(); } /* mudou sem aviso: o que se sabia não vale mais */
    else if (IAS.st === null || IAS.st === 'none') iaUntested();
    IAS.fp = fp;
    if (had === undefined && !IAS.cfg && typeof S !== 'undefined' && IA_DEP.includes(S.route)) { try { render(); } catch (e) { } }
  })().finally(() => { IAS.syncing = null; });
  return IAS.syncing;
}
/* true/false depois de lida a configuração; undefined enquanto ainda não foi lida */
function iaConfigured() { if (IAS.cfg === undefined) iaSync(); return IAS.cfg; }
const iaTtl = () => IAS.st === 'ok' ? 300000 : IAS.st === 'untested' ? 600000 : 30000;
async function iaCheck(force) {
  if (IAS.busy) return IAS.busy;
  const now = Date.now();
  if (IAS.sticky || (IAS.until && now < IAS.until)) return;
  if (IAS.checkedAt && now - IAS.checkedAt < (force ? 10000 : iaTtl())) return;
  const g = IAS.gen, tok = {}; IAS.tok = tok;
  IAS.busy = (async () => {
    try {
      if (!HAS_CLAUDE) return iaSet('off', iaInfoObj('none'), '');
      if (window.TB_AI && window.TB_AI.config) {
        const c = await window.TB_AI.peek().catch(() => null); /* só dados não secretos: a chave não sai do cofre da IA */
        if (g !== IAS.gen) return;
        IAS.cfg = !!c; IAS.fp = iaFpOf(c);
        if (!c) return iaNone();
        if (navigator.onLine === false) return iaFail({ code: 'ai_network' }, g, 'check');
        if (!IAS.st || (IAS.st === 'untested' && !IAS.checkedAt) || (force && IAS.st !== 'ok')) iaSet('chk', {}, '');
        try {
          const r = await window.TB_AI.verify();
          if (g !== IAS.gen) return;
          if (!r) return iaNone();
          if (r.model === false) iaFail({ code: 'ai_model' }, g, 'check'); else iaOk('check', g);
        } catch (e) {
          if (g !== IAS.gen) return; const k = e && e.code;
          if (k === 'ai_model' || k === 'ai_http' || k === 'ai_incomplete') { if (IAS.st !== 'ok') iaSet('untested', iaInfoObj('ai_check_na'), 'check'); } /* a lista não existe nesse endereço: não dá para afirmar falha nem sucesso */
          else iaFail(k ? e : { code: 'ai_network' }, g, 'check');
        }
      } else {
        let s = null; try { s = await window.claude.use('sample'); } catch (e) { s = null; }
        if (g !== IAS.gen) return;
        if (!s) return iaFail({ code: 'not_granted' }, g, 'check');
        try { await s.limits(); iaOk('check', g); } catch (e) { iaFail(e, g, 'check'); }
      }
    } catch (e) { iaFail(e, g, 'check'); }
    finally {
      if (IAS.tok === tok) {
        IAS.busy = null; IAS.tok = null;
        if (g === IAS.gen) { IAS.checkedAt = Date.now(); if (IAS.st === 'chk') iaSet('untested', iaInfoObj('ai_check_na'), 'check'); } /* nunca fica preso em "verificando" */
      }
    }
  })();
  return IAS.busy;
}
/* Envolve o objeto de IA usado pelas telas: cada pedido real atualiza o estado conforme o resultado. */
function iaWrap(s) {
  if (!s) { if (HAS_CLAUDE) iaFail({ code: 'not_granted' }, undefined, 'use'); return s; }
  if (s.__ia) return s;
  const w = (i, o) => { const g = IAS.gen; return s(i, o).then(r => { iaOk('use', g); return r; }, e => { iaFail(e, g, 'use'); throw e; }); };
  w.json = (i, o) => { const g = IAS.gen; return s.json(i, o).then(r => { iaOk('use', g); return r; }, e => { iaFail(e, g, 'use'); throw e; }); };
  w.limits = s.limits ? (...a) => s.limits(...a) : undefined; w.__ia = true;
  return w;
}
/* Configuração trocada, removida ou testada de verdade (ai-core.js): o que se sabia da configuração anterior deixa de valer. */
window.addEventListener('tb-ai-config', ev => {
  const d = (ev && ev.detail) || {};
  if (d.kind === 'failed') { iaFail({ code: d.code, aiMsg: d.aiMsg, detail: d.detail }, undefined, 'test'); return; }
  IAS.gen++; IAS.busy = null; IAS.tok = null; IAS.sticky = false; IAS.until = 0; IAS.fp = '';
  if (d.kind === 'removed') { IAS.cfg = false; IAS.checkedAt = 0; iaNone(); }
  else { IAS.cfg = true; IAS.checkedAt = Date.now(); iaSet('ok', {}, 'test'); iaSync(); }
});
/* ---- visual ---- */
const IA_TONE = { ok: 'ok', chk: 'wait', untested: 'wait', busy: 'wait', none: 'none', auth: 'bad', limit: 'bad', model: 'bad', net: 'bad', off: 'bad' };
/* Resumo pronto para qualquer tela: { st, tone, title, why, fix, detail, okNote } */
function iaView() {
  const st = IAS.st || 'chk', quiet = st === 'ok' || st === 'chk';
  return { st, tone: st === 'off' && IAS.code === 'none' ? 'none' : IA_TONE[st] || 'wait', title: IA_TITLE[st] || IAS.what || 'IA', why: quiet ? '' : IAS.why, fix: quiet ? '' : IAS.fix, detail: IAS.detail, okNote: st === 'ok' ? IA_OKTX[IAS.via] || '' : '' };
}
const iaTime = t => t ? new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
/* texto curto para listas (perfil) */
function iaLabel() {
  const v = iaView();
  return v.st === 'ok' ? (window.TB_AI ? 'Conectada' : 'Ativa (Claude)') : v.st === 'none' ? 'Não configurada' : v.st === 'untested' ? 'Configurada, ainda não testada' : v.st === 'chk' ? 'Verificando…' : v.st === 'off' && IAS.code === 'none' ? 'Indisponível aqui' : v.title;
}
const IA_SVG = {
  ok: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 7V3M15 7V3M7 7h10v4a5 5 0 0 1-10 0zM12 16v5"/></svg>',
  bad: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l10 18H2zM12 10v5M12 18h.01"/></svg>',
  wait: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
  chk: '<span class="ia-spin" aria-hidden="true"></span>'
};
function iaActions(route) {
  const v = iaView(), cfgable = !!(typeof VIEWS !== 'undefined' && VIEWS.ia) && route !== 'ia';
  const go = t => cfgable ? `<button class="btn sm pri" data-act="go" data-r="ia">${t}</button>` : '';
  const re = t => `<button class="ia-re" data-ia="retest">${t}</button>`;
  if (v.st === 'none') return go('Configurar IA');
  if (v.st === 'untested') return IAS.code === 'ai_check_na' ? go('Testar na configuração') : re('Verificar agora') + go('Abrir configuração');
  if (v.st === 'auth' || v.st === 'model') return go('Corrigir na configuração') + (IAS.sticky ? '' : re('Testar de novo'));
  if (v.st === 'limit') return IAS.code === 'ai_billing' ? go('Abrir configuração') : '';
  if (v.st === 'net' || v.st === 'busy') return re('Testar de novo');
  return '';
}
function iaTagHtml(route) {
  const v = iaView(), cls = { ok: 'ok', bad: 'off', wait: 'chk', none: 'none' }[v.tone], icon = v.st === 'chk' ? IA_SVG.chk : v.tone === 'ok' ? IA_SVG.ok : v.tone === 'bad' ? IA_SVG.bad : IA_SVG.wait;
  const sub = [v.why, v.fix].filter(Boolean).join(' ');
  const tech = v.detail && v.tone !== 'ok' ? `<details class="ia-more"><summary>Detalhes técnicos</summary><code>${esc(v.detail)}</code></details>` : '';
  return `<div id="ia-tag" class="ia-tag ia-${cls}" role="status" aria-live="polite"><span class="ia-ic">${icon}</span><span class="ia-tx"><b>${esc(v.title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}${tech}</span><span class="ia-bt">${iaActions(route)}</span></div>`;
}
/* Cartão de estado das telas que dependem da IA (exames, bolus): mesmo estado da etiqueta, atualizado no lugar. */
const IA_CTX = { exames: 'A análise dos exames depende da IA.', bolus: 'O cálculo inteligente depende da IA. Sem ela, cadastre os alimentos à mão.' };
function iaCardInner(ctx) {
  const v = iaView(), nat = !!(window.TB_AI && window.TB_AI.config), can = !!(typeof VIEWS !== 'undefined' && VIEWS.ia);
  const msg = v.tone === 'ok' || v.st === 'chk' ? (IA_CTX[ctx] || '') : [v.why, v.fix].filter(Boolean).join(' ');
  return `<span class="ai-dot" aria-hidden="true"></span><span class="ai-tx"><b>${esc(v.title)}</b>${msg ? ' · ' + esc(msg) : ''}</span>${nat && can ? `<button class="ai-lk" data-act="go" data-r="ia">${v.tone === 'bad' ? 'Corrigir' : 'Ajustar'}</button>` : ''}`;
}
function iaCardHtml(ctx) { return `<div class="ai-ok ai-${iaView().tone}" data-ia-card="${ctx}" role="status">${iaCardInner(ctx)}</div>`; }
const IA_SUBS = [];
function iaOnChange(f) { IA_SUBS.push(f); }
/* ---- Altura real do cabeçalho fixo (.top é sticky e a altura varia: aparelho, entalhe, paisagem, fonte). Medida em um só lugar e
   publicada em --top-h; o CSS usa essa variável em scroll-padding-top/scroll-margin-top, então qualquer rolagem (âncora, scrollIntoView,
   histórico) deixa o banner abaixo do cabeçalho em todas as telas, sem margem fixa por página. ---- */
function hdMeasure() {
  const t = document.querySelector('.top'); if (!t) return 0;
  const inset = parseFloat(getComputedStyle(t).top) || 0, h = Math.ceil(t.offsetHeight + inset);
  if (h && document.documentElement.style.getPropertyValue('--top-h') !== h + 'px') document.documentElement.style.setProperty('--top-h', h + 'px');
  return h;
}
(function hdInit() {
  const t = document.querySelector('.top'); hdMeasure();
  if (t && window.ResizeObserver) new ResizeObserver(hdMeasure).observe(t);
  window.addEventListener('resize', hdMeasure); window.addEventListener('orientationchange', () => setTimeout(hdMeasure, 120)); window.addEventListener('load', hdMeasure);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(hdMeasure).catch(() => { });
})();
/* Se o banner ficou parcialmente atrás do cabeçalho (ex.: rolagem restaurada ao voltar), sobe só o necessário para ele aparecer inteiro. */
function iaReveal() {
  const el = document.getElementById('ia-tag'); if (!el) return;
  const hb = hdMeasure(), r = el.getBoundingClientRect();
  if (r.height && hb && r.top < hb - 0.5 && r.bottom > hb + 0.5) window.scrollBy(0, r.top - hb - 8);
}
function iaPaint() {
  if (typeof document === 'undefined') return;
  const el = document.getElementById('ia-tag'); if (el && typeof S !== 'undefined' && iaIsRoute(S.route)) { el.outerHTML = iaTagHtml(S.route); requestAnimationFrame(iaReveal); }
  document.querySelectorAll('[data-ia-card]').forEach(c => { c.className = 'ai-ok ai-' + iaView().tone; c.innerHTML = iaCardInner(c.dataset.iaCard); });
  document.querySelectorAll('[data-ia-label]').forEach(n => { n.textContent = iaLabel(); });
  IA_SUBS.forEach(f => { try { f(); } catch (e) { } });
}
/* Chamado a cada render: coloca a etiqueta no topo da tela de IA e confere o estado quando está velho (a regra de intervalo evita consultas repetidas). */
function iaMount(view, route) {
  if (!iaIsRoute(route) || !view) return;
  const h = view.querySelector('h1.pg');
  if (h && !view.querySelector('#ia-tag')) { h.insertAdjacentHTML('afterend', iaTagHtml(route)); hdMeasure(); requestAnimationFrame(iaReveal); }
  if (IAS.cfg === undefined) iaSync();
  iaCheck(false);
}
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-ia="retest"]'); if (!b) return; e.preventDefault(); iaCheck(true); });
/* sem internet: marca na hora; ao voltar, reconsulta já (é assim que a recuperação é percebida) */
window.addEventListener('offline', () => { if (IAS.cfg !== false && IAS.st && IAS.st !== 'none' && IAS.st !== 'off') { IAS.checkedAt = 0; IAS.until = 0; iaFail({ code: 'ai_network' }, undefined, 'check'); } });
window.addEventListener('online', () => { if (IAS.st === 'net') { IAS.checkedAt = 0; iaCheck(false); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden && typeof S !== 'undefined' && iaIsRoute(S.route)) iaCheck(false); });
try { iaSync(); } catch (e) { }
