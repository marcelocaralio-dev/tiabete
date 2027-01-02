/* ================= Voltar: um controlador só =================
   O botão ←, o gesto/botão do Android (APK) e o voltar do navegador (PWA) passam todos por tbBack().
   Ordem: 1) fecha o que está aberto por cima · 2) volta uma etapa interna · 3) tela de origem real · 4) Início · 5) no Início, minimiza (APK).
   A origem das telas é guardada aqui (S.navStack); o histórico do navegador nunca decide o destino. */
const NAV_TABS = ['painel', 'historico', 'analise', 'mais'];
S.navStack = [];
let navExt = 0;   /* até quando a próxima navegação veio de uma notificação (não tem origem) */

const navCur = () => VIEWS[S.route] ? S.route : 'painel';
const navValid = r => !!VIEWS[r] && (r !== 'exame' || S.exams.some(x => x.id === S.ex.id)) && (r !== 'exameh' || typeof ehHasKey !== 'function' || ehHasKey());
function navPush(from, to) {
  if (from === to) return;
  if (NAV_TABS.includes(to) || navExt > Date.now()) { navExt = 0; S.navStack = []; return; }
  const i = S.navStack.indexOf(to);
  if (i >= 0) S.navStack.length = i;               /* "subiu" para uma tela que já estava no caminho: não cria volta em círculo */
  else if (VIEWS[from]) S.navStack.push(from);
  if (S.navStack.length > 20) S.navStack.shift();
}
const navGo0 = go;
go = function (r) { r = ROUTE_ALIAS[r] || r; if (!S.navBack) navPush(S.route, r); navGo0(r); navSync(); };

/* sai da tela atual (sem olhar janelas nem etapas internas) */
function navUp() {
  const cur = navCur();
  if (cur === 'painel') { navMinimize(); return false; }
  let to = 'painel';
  if (!NAV_TABS.includes(cur)) while (S.navStack.length) { const r = S.navStack.pop(); if (r !== cur && navValid(r)) { to = r; break; } }
  if (NAV_TABS.includes(to)) S.navStack = [];
  S.navBack = true; try { go(to); } finally { S.navBack = false; }
  return true;
}

/* ---------- 1) janelas abertas (a de cima primeiro) ---------- */
const navEl = id => document.getElementById(id);
const navLocked = () => !!(navEl('lk') || navEl('tb-gate'));   /* PIN e tela de entrada: o voltar nunca os fecha */
const navSheets = () => [...document.querySelectorAll('.sheet-bg')].filter(e => !e.classList.contains('gxv-ghost'))
  .map((el, i) => ({ el, i, z: parseInt(getComputedStyle(el).zIndex, 10) || 0 })).sort((a, b) => b.z - a.z || b.i - a.i).map(x => x.el);
function navCloseSheet(el) {
  if (el.id === 'sheet-bg') { if (typeof recMayClose !== 'function' || recMayClose()) closeSheet(); }
  else if (el.id === 'pm-bg') pmClose();
  else if (el.id === 'gl-over') glOverClose();
  else if (el._back) el._back();                   /* diálogos da hipoglicemia: "voltar" = o mesmo que tocar fora */
  else el.remove();
}
function navTop() {
  if (navEl('rw-bg')) return () => closeRw();
  if (typeof ckSt !== 'undefined' && ckSt) return () => ckClose(true);
  const s = navSheets()[0]; if (s) return () => navCloseSheet(s);
  if (typeof DR !== 'undefined' && DR.open) return () => drClose();
  if (typeof AC !== 'undefined' && AC.open) return () => acCollapse();
  if (typeof inDrag !== 'undefined' && inDrag.on) return () => inDragEnd(true);
  if (typeof inEditing === 'function' && inEditing()) return () => inEditOn(false);
  return null;
}
/* ---------- 2) etapa interna da tela: usa o mesmo botão que está na tela ---------- */
function navStep() {
  const v = navEl('view'); if (!v) return null;
  const q = sel => v.querySelector(sel), click = el => el ? () => el.click() : null, r = navCur();
  if (q('.blf-searching') && typeof blfSearchEnd === 'function') return () => blfSearchEnd();
  if (r === 'ia') { const no = q('[data-act="ai-del-no"]'); if (no) return click(no); return click(q('[data-act="ai-back"]')); }
  if (r === 'bolus') return click(q('.blf-ic[data-bf="up"], .blf-ic[data-bf="back"], .blr-back[data-bf="back"]'));
  if (r === 'importar') return S.imp && !S.imp.done ? click(q('[data-act="imp-reset"]')) : null;
  return click(q('[data-act="rp-back"], [data-hc="sclear"], [data-sec="cancel"], [data-act="cw-cancel"]'));
}

function tbBack() {
  if (navLocked()) { navMinimize(); return; }
  const f = navTop() || navStep();
  if (f) f(); else navUp();
  navSync();
}
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-act="voltar"]')) tbBack(); });

/* ---------- APK: evento de voltar do Capacitor (ao registrar o ouvinte, o WebView deixa de voltar sozinho) ---------- */
const navApp = () => { const C = window.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.App || null; };
function navMinimize() { const A = navApp(); if (A && A.minimizeApp) A.minimizeApp(); }

/* ---------- PWA / navegador: uma entrada de histórico para cada "voltar" possível ----------
   Assim, no Início sem nada aberto, o voltar do sistema age como no app (sai/minimiza), e nos demais casos chama tbBack() uma única vez. */
let navDepthNow = 0, navSkip = false, navT = 0, navSkipT = 0;
function navDepth() {
  if (navLocked()) return 0;
  let n = document.querySelectorAll('.sheet-bg:not(.gxv-ghost), #rw-bg, #ck-bg').length + (typeof DR !== 'undefined' && DR.open ? 1 : 0) + (typeof AC !== 'undefined' && AC.open ? 1 : 0) + (typeof inEditing === 'function' && inEditing() ? 1 : 0) + (navStep() ? 1 : 0);
  const cur = navCur();
  if (cur !== 'painel') { if (NAV_TABS.includes(cur)) n += 1; else { const s = S.navStack.filter(navValid); n += s.length + (s[0] === 'painel' ? 0 : 1); } }
  return Math.min(n, 8);
}
const navUrl = () => '#' + S.route;
function navFix() { if (location.hash !== navUrl()) try { history.replaceState(history.state, '', navUrl()); } catch (e) { } }
function navSync() {
  if (navApp() || typeof history === 'undefined' || !history.pushState) return;
  clearTimeout(navT);
  navT = setTimeout(() => {
    if (navSkip || !S.route) return;
    try {
      const need = navDepth();
      while (navDepthNow < need) history.pushState({ tb: ++navDepthNow }, '', navUrl());
      if (need < navDepthNow) { navSkip = true; history.go(need - navDepthNow); navDepthNow = need; navSkipT = setTimeout(() => { navSkip = false; }, 600); }
    } catch (e) { }
  }, 0);
}
if (!navApp() && typeof history !== 'undefined' && history.replaceState) {
  try { navDepthNow = (history.state && history.state.tb) || 0; if (!navDepthNow) history.replaceState({ tb: 0 }, ''); } catch (e) { }
  window.addEventListener('popstate', e => {
    if (navSkip) { navSkip = false; clearTimeout(navSkipT); navFix(); navSync(); return; }
    if (!e.state) { try { history.replaceState({ tb: ++navDepthNow }, ''); } catch (x) { } return; }   /* link/endereço novo: o hashchange cuida da tela */
    const n = e.state.tb || 0, voltou = n < navDepthNow; navDepthNow = n;
    if (voltou) tbBack();
    navFix(); navSync();
  });
}

/* notificações abrem a tela sem origem: o voltar leva ao Início */
document.addEventListener('pointerdown', () => { navExt = 0; }, true);
if (typeof tbNotif === 'function') { const n0 = tbNotif; tbNotif = function (a, x) { if (x && S.irLive) { S.navStack = []; navExt = Date.now() + 4000; } return n0.apply(this, arguments); }; }

/* acompanha o que abre e fecha, para o histórico do PWA ficar em dia */
{ const r0 = render; render = function () { const x = r0.apply(this, arguments); navSync(); return x; }; }
if (typeof acCollapse === 'function') { const c0 = acCollapse; acCollapse = function () { const x = c0.apply(this, arguments); navSync(); return x; }; }
['click', 'change', 'keyup', 'touchend'].forEach(n => document.addEventListener(n, () => { navSync(); setTimeout(navSync, 400); }, { passive: true }));
if (typeof MutationObserver === 'function' && document.body) new MutationObserver(() => navSync()).observe(document.body, { childList: true });
{ const A = navApp(); if (A && A.addListener) A.addListener('backButton', () => tbBack()); }
