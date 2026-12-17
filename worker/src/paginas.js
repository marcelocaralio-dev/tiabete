/* Páginas públicas: /privacidade e /excluir-conta (acessíveis sem o app). */
import { PRIVACY_HTML } from './privacidade-texto.js';
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const contact = env => { const v = String(env.PRIVACY_CONTACT || '').trim(); return /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(v) ? v : ''; };
const webClient = env => { const v = String(env.GOOGLE_WEB_CLIENT_ID || '').trim(); return /^[\w.-]+\.apps\.googleusercontent\.com$/.test(v) ? v : ''; };
const CSP = "default-src 'none'; script-src 'unsafe-inline' https://accounts.google.com/gsi/client; style-src 'unsafe-inline' https://accounts.google.com/gsi/style; frame-src https://accounts.google.com/gsi/; connect-src 'self' https://accounts.google.com/gsi/; img-src data: https:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const page = (title, body) => new Response(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>
body{font:16px/1.55 system-ui,sans-serif;background:#08070A;color:#F5F3F4;margin:0 auto;padding:24px 16px 48px;max-width:720px;overflow-wrap:anywhere}
a{color:#FF8E98}h1{font-size:24px;line-height:1.25}h2{font-size:19px;margin-top:28px}h3{font-size:16px}
table{width:100%;border-collapse:collapse;font-size:14px}th,td{border:1px solid #3a353c;padding:8px;text-align:left;vertical-align:top}
.card{border:1px solid #3a353c;border-radius:12px;padding:16px;margin:20px 0}input,button{font:inherit;padding:12px;border-radius:10px;border:1px solid #57515a;background:#141216;color:inherit;width:100%;box-sizing:border-box;margin-top:8px}
button{background:#B3202E;border:0;font-weight:700}#other{background:#141216;border:1px solid #57515a;font-weight:400}button:disabled{opacity:.45}[hidden]{display:none}</style></head><body>${body}</body></html>`,
  { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin' } });
const mail = (c, subject) => `<a href="mailto:${esc(c)}?subject=${encodeURIComponent(subject)}">${esc(c)}</a>`;

export function privacyPage(env) {
  const c = contact(env);
  return page('Privacidade do GLUXO', `${PRIVACY_HTML}<div class="card"><b>Contato de privacidade:</b> ${c ? mail(c, 'GLUXO - privacidade') : 'ainda não publicado.'}</div>`);
}

/* Script da página de exclusão: só mostra "excluída" quando o servidor confirma. */
const FLOW = `
var token = '', email = '', busy = false, $ = function (i) { return document.getElementById(i); };
function say(t) { $('msg').textContent = t; }
function ready() { $('go').disabled = busy || !(token && $('conf').value.trim().toUpperCase() === 'EXCLUIR'); }
/* só para MOSTRAR qual conta foi escolhida; quem valida o token e decide a conta é o servidor */
function emailOf(t) { try { var p = t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); while (p.length % 4) p += '='; return String(JSON.parse(decodeURIComponent(escape(atob(p)))).email || ''); } catch (e) { return ''; } }
function reset() { token = ''; email = ''; $('conf').value = ''; $('confirm').hidden = true; $('gbtn').hidden = false; ready(); }
function signed(r) {
  if (busy) return; reset(); token = (r && r.credential) || ''; email = emailOf(token);
  if (!token || !email) { token = ''; say('Não foi possível identificar a conta no Google. Nada foi excluído. Tente entrar de novo.'); return; }
  $('who').textContent = email; $('confirm').hidden = false; $('gbtn').hidden = true; say('Conta confirmada pelo Google. Nada foi excluído ainda.'); ready();
}
window.addEventListener('load', function () {
  if (!(window.google && google.accounts)) { say('Não foi possível carregar o login do Google. Verifique a conexão ou bloqueadores e recarregue a página.'); return; }
  google.accounts.id.initialize({ client_id: document.body.querySelector('[data-cid]').getAttribute('data-cid'), callback: signed });
  google.accounts.id.renderButton($('gbtn'), { theme: 'filled_black', size: 'large', text: 'signin_with', locale: 'pt-BR' });
});
$('conf').addEventListener('input', ready);
$('other').addEventListener('click', function () { if (busy) return; if (window.google && google.accounts) google.accounts.id.disableAutoSelect(); reset(); say('Entre com a conta que deseja excluir. Nada foi excluído.'); });
$('go').addEventListener('click', function () {
  if (busy || !token) return; busy = true; ready(); $('other').disabled = true; say('Excluindo…');
  var ctl = new AbortController(), timer = setTimeout(function () { ctl.abort(); }, 20000);
  function end(msg) { clearTimeout(timer); busy = false; $('other').disabled = false; ready(); say(msg); }
  fetch('/v1/account/delete', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id_token: token, confirm: 'EXCLUIR' }), signal: ctl.signal })
    .then(function (r) { return r.json().then(function (j) { return { s: r.status, j: j }; }); })
    .then(function (r) {
      if (r.s === 200 && r.j.deleted === true) { var quem = email; reset(); $('gbtn').hidden = true; end('Conta excluída (' + quem + '). O servidor confirmou a exclusão.'); }
      else if (r.s === 200) end('Não há conta do GLUXO para ' + email + '. Nada foi excluído.');
      else if (r.s === 401) { var exp = r.j.error === 'stale_id_token'; reset(); end((exp ? 'A confirmação do Google expirou.' : 'O servidor não aceitou a identificação do Google.') + ' Entre de novo. Nada foi excluído.'); }
      else if (r.s === 429) end('Muitas tentativas. Aguarde alguns minutos. Nada foi confirmado.');
      else end('A exclusão NÃO foi confirmada (erro ' + r.s + '). Tente de novo.');
    })
    .catch(function () { end('Sem resposta do servidor: a exclusão NÃO foi confirmada. Tente de novo.'); });
});`;

export function deletionPage(env) {
  const cid = webClient(env), c = contact(env);
  const manual = c ? `<p>Você também pode solicitar por e-mail: escreva para ${mail(c, 'Excluir minha conta GLUXO')} a partir do endereço da sua conta Google, com o assunto "Excluir minha conta GLUXO". Confirmamos a titularidade respondendo para esse endereço e avisamos quando a exclusão for concluída.</p>` : '';
  const auto = cid ? `<div class="card" data-cid="${esc(cid)}"><h2 style="margin-top:0">Excluir agora</h2><p>1. Entre com a mesma conta Google usada no GLUXO.<br>2. Digite EXCLUIR e confirme.<br>3. A página mostra a confirmação quando o servidor concluir.</p><p>Se fechar a janela do Google sem entrar, nada é excluído.</p><div id="gbtn"></div>
<div id="confirm" hidden><p>Conta a excluir: <b id="who"></b></p><button id="other" type="button">Usar outra conta</button><label for="conf">A exclusão é definitiva e inclui a licença. Digite EXCLUIR</label><input id="conf" autocomplete="off" autocapitalize="characters"><button id="go" type="button" disabled>Excluir minha conta</button></div>
<p id="msg" role="status" aria-live="polite"></p>${manual}</div><script src="https://accounts.google.com/gsi/client"></script><script>${FLOW}</script>`
    : `<div class="card"><h2 style="margin-top:0">Como solicitar</h2>${manual || '<p>A solicitação pela web está <b>indisponível no momento</b>. Use o app: Mais → Perfil → Conta Google → Excluir conta.</p>'}</div>`;
  return page('Excluir conta do GLUXO', `<h1>Excluir a conta do GLUXO</h1><p>Aplicativo <b>GLUXO</b> (controle de glicemia), de Marcelo Gomes Chaves. Esta página funciona sem o app instalado.</p>${auto}
<h2>Contato</h2><p>Privacidade, proteção de dados e solicitações sobre a conta: ${c ? mail(c, 'GLUXO - privacidade') : 'ainda não publicado.'}</p>
<h2>O que é excluído</h2><ul><li>E-mail, nome e identificador da conta.</li><li>Aparelhos vinculados e sessões.</li><li>Licença, inclusive a vitalícia.</li><li>Perfil, preferências, histórico de peso e biblioteca de alimentos sincronizados.</li><li>As chaves públicas de assinatura dos seus aparelhos. Sem elas, cópias e envios assinados antes da exclusão deixam de valer.</li><li>Eventos técnicos da conta e pedidos não pagos antigos.</li></ul>
<h2>O que é mantido</h2><ul><li>Pedidos pagos, reembolsados, contestados ou recentes em aberto, sem o identificador da conta, por obrigação legal e fiscal.</li><li>Registros do teste gratuito, sem vínculo com a conta, para evitar novo teste no mesmo aparelho.</li><li>Um marcador (hash do identificador da conta, com as datas da exclusão, da conta nova e do início do teste já usado), para que aparelhos antigos não recriem a conta nem reenviem dados e para o teste não recomeçar. Mantido enquanto o serviço existir.</li></ul>
<h2>No aparelho</h2><p>Na próxima vez que o app conectar, ele encerra a sessão e apaga as cópias do que era sincronizado (perfil, preferências e alimentos pessoais que nenhum registro usa) e a chave de assinatura daquela conta. Glicemias, insulina, exames, refeições, tratamento, relatórios e os alimentos usados neles <b>continuam no aparelho</b>. Para apagá-los também, desinstale o app ou limpe os dados dele.</p>
<h2>Entrar de novo</h2><p>Você pode usar o mesmo Google: será uma conta nova, sem os dados excluídos e sem a licença anterior. Nada é recuperado, e o teste gratuito já usado não recomeça.</p>
<h2>Cópias de segurança e contas diferentes</h2><p>Depois que a chave do aparelho é registrada no servidor, as cópias feitas com a conta conectada incluem um manifesto assinado por essa chave. O backup pode ser criado sem internet se a chave já tiver sido registrada anteriormente. O servidor só autoriza a sincronização dos itens quando confirma que o manifesto pertence à conta Google em uso, à geração atual da conta e a uma chave registrada. A exclusão apaga as chaves daquela conta e invalida os comprovantes anteriores.</p><p>Cópias antigas, editadas, sem manifesto, feitas sem conta, de outra conta ou anteriores à exclusão podem ser restauradas, mas os dados ficam somente neste aparelho e <b>não são enviados ao servidor</b>. Não existe envio manual desses dados para uma conta, e confirmar na tela não muda isso. O motivo: sem o comprovante, não há como saber de quem eles são, e o GLUXO prefere não enviá-los a arriscar misturar dados de pessoas ou de contas diferentes. Para sincronizar esses dados em uma conta nova, será necessário cadastrá-los novamente. Se duas contas diferentes forem usadas no mesmo aparelho, os dados e as pendências de cada conta não são transferidos entre elas.</p><p>O comprovante mostra que o envio veio de um aparelho autorizado da conta, não que o conteúdo é verdadeiro. A chave de assinatura fica no armazenamento do próprio app; ainda não há comprovação de que ela esteja protegida pelo cofre de chaves do Android (Keystore).</p>
<h2>Sair não é excluir</h2><p>Ao escolher <b>Sair da conta Google</b> no app e confirmar a operação, o GLUXO solicita a revogação da sessão daquele aparelho no servidor, em melhor esforço (sem conexão ou resposta, a revogação não é confirmada), e apaga os dados locais do app, inclusive a chave privada de assinatura. A chave pública registrada no servidor não é apagada pelo logout; ela permanece até a remoção do aparelho ou a exclusão da conta. A conta e os dados sincronizados no servidor continuam existindo, e as cópias já salvas no seu Google Drive não são apagadas. Para apagar os dados da conta no servidor, use o procedimento de <b>Excluir conta</b>.</p>
<p>As cópias no seu Google Drive e os arquivos exportados não são apagados por esta solicitação: apague-os onde foram salvos. O que você enviou a um provedor de inteligência artificial também não: peça a exclusão a ele.</p><p><a href="/privacidade">Política de privacidade</a></p>`);
}
