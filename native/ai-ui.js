/* GLUXO (APK) · tela "Inteligência artificial" (Mais): jornada guiada de configuração, uma etapa por vez.
   Fluxo: intro → 1 Provedor → 2 Conta e chave → 3 Colar chave → 4 Testar e ativar → pronto (tela de resumo). O modelo é escolhido sozinho a partir da lista real do provedor; a tela "Modelo" é opcional.
   Testar e salvar é um processo só (TB_AI.connect): nada é gravado antes de o teste passar, e uma falha nunca apaga a configuração anterior que funcionava.
   Duas experiências separadas: sem IA configurada aparece o assistente; com IA configurada aparece o painel de gerenciamento
   (estado, provedor, modelo, testar, alterar, desconectar). "Alterar configuração" volta às etapas do mesmo assistente.
   O estado da conexão mostrado no painel é o estado central (src/iastatus.js), o mesmo da etiqueta e dos cartões das outras telas; não é mais deduzido de um teste antigo.
   Desconectar apaga de verdade chave, rascunho, provedor/modelo/endereço, consentimento e progresso do assistente (TB_AI.disconnect, numa transação só).
   A chave é guardada cifrada no aparelho (ver ai-core.js) e nunca entra em backups, relatórios ou mensagens de erro.
   O progresso (etapa, provedor, modelo) é salvo sozinho; a chave em rascunho também, mas cifrada no cofre.
   Só a interface mudou: provedores, cofre, teste, lista de modelos e navegador continuam sendo os de ai-core.js. */
if (window.TB_PUBLIC && window.TB_AI) {
  TITLES.ia = 'Inteligência artificial';
  const CHECKED = '11/11/2026'; // data da última conferência das condições dos provedores (ver PV)
  const TIER = { unk: ['Preço não informado', 'unk'], free: ['Gratuito', 'free'], lim: ['Gratuito com limites', 'lim'], paid: ['Pago', 'paid'], cred: ['Requer créditos', 'cred'] };
  const ORDER = ['intro', 'choose', 'account', 'key', 'test'];
  const NUM = { choose: 1, account: 2, key: 3, model: 4, test: 4 }, TOTAL = 4;
  const LBL = { choose: 'Provedor', account: 'Conta e chave', key: 'Colar a chave', model: 'Modelo', test: 'Testar e ativar' };
  /* rate: critérios objetivos da recomendação (0 a 3): ease = facilidade de ativar; avail = disponibilidade (conta/região/estabilidade);
     cost = custo para o usuário (3 = gratuito); compat = recursos do GLUXO (texto, ferramentas e imagem) com modelos conferidos.
     grp: onde aparece em "Ver outras opções". */
  const PV = {
    gemini: { name: 'Google Gemini', ini: 'G', col: '#3b6fd8', tier: 'lim', grp: 'free', rate: { ease: 3, avail: 1, cost: 3, compat: 3 }, short: 'Gratuito, sem cartão de crédito.', lim1: 'No plano gratuito, o Google pode usar o que você enviar para melhorar produtos dele.', sum: 'Modelos do Google. Tem plano gratuito, sem cartão de crédito.', site: 'https://aistudio.google.com', siteTx: 'aistudio.google.com', keys: 'https://aistudio.google.com/apikey', pre: 'AIza',
      steps: [['Entre com sua conta Google', 'Abra o Google AI Studio e entre com a sua conta do Google.'], ['Abra a página de chaves', 'No menu, toque em “Get API key” (obter chave de API).'], ['Crie a chave', 'Toque em “Create API key”. Se pedir um projeto, escolha um que já existe ou crie um novo.'], ['Copie a chave', 'Ela começa com AIza. Toque no ícone de copiar ao lado dela.']],
      limits: 'Plano gratuito com limites de pedidos por minuto, por dia e de texto por minuto. Os números exatos aparecem no seu AI Studio e mudam por modelo. Os limites valem por projeto, e a cota do dia reinicia à meia-noite (horário do Pacífico).', cost: 'Sem cobrança no plano gratuito. Para limites maiores é preciso ativar a cobrança no Google.', warn: 'No plano gratuito o Google informa que o conteúdo enviado pode ser usado para melhorar os produtos dele. Como o GLUXO envia dados de saúde, pense bem antes de usar.' },
    openrouter: { name: 'OpenRouter', ini: 'OR', col: '#6d4fd6', tier: 'lim', grp: 'free', rate: { ease: 3, avail: 2, cost: 3, compat: 3 }, short: 'Um cadastro, vários modelos gratuitos.', lim1: 'Limite diário de pedidos; os gratuitos às vezes ficam lentos.', sum: 'Um só cadastro dá acesso a vários modelos, incluindo gratuitos (os que terminam em “:free”).', site: 'https://openrouter.ai', siteTx: 'openrouter.ai', keys: 'https://openrouter.ai/keys', pre: 'sk-or-',
      steps: [['Crie a conta', 'Toque em “Sign in” e entre com Google, GitHub ou e-mail.'], ['Abra a página de chaves', 'Se o site não abrir em “Keys”, toque em “Keys” no menu.'], ['Crie a chave', 'Toque em “Create Key”, dê um nome (por exemplo GLUXO) e confirme.'], ['Copie a chave', 'Ela começa com sk-or- e só aparece uma vez. Copie na hora.']],
      limits: 'Modelos “:free”: 20 pedidos por minuto e, por dia, 50 pedidos (contas com menos de US$ 10 em créditos comprados) ou 1.000 pedidos (US$ 10 ou mais). Os gratuitos às vezes ficam lentos ou indisponíveis, e a lista muda com frequência.', cost: 'Modelos “:free” não cobram. Os outros descontam do crédito da conta.', warn: 'Cada modelo gratuito é operado por um fornecedor diferente, com regras próprias sobre o uso dos dados. Confira na página do modelo no site.' },
    groq: { name: 'Groq', ini: 'Gq', col: '#d4572b', tier: 'lim', grp: 'free', rate: { ease: 2, avail: 2, cost: 2, compat: 1 }, short: 'Respostas muito rápidas. Gratuito com limites.', lim1: 'Os limites mudam por modelo; confira na sua conta.', sum: 'Respostas muito rápidas com modelos abertos. Tem plano gratuito com limites.', site: 'https://groq.com', siteTx: 'groq.com', keys: 'https://console.groq.com/keys', pre: 'gsk_',
      steps: [['Crie a conta', 'Abra o console da Groq e entre (Google, GitHub ou e-mail).'], ['Abra “API Keys”', 'No menu, toque em “API Keys”.'], ['Crie a chave', 'Toque em “Create API Key”, dê um nome e confirme.'], ['Copie a chave', 'Ela só aparece uma vez. Copie na hora.']],
      limits: 'Os limites mudam por modelo e aparecem na sua conta, em Settings → Limits (console.groq.com/settings/limits). Eu não consegui confirmar números oficiais do plano gratuito, então confira lá.', cost: 'Confira na sua conta se há cobrança ativa antes de usar muito.', warn: 'Veja nos termos da Groq como ela trata o conteúdo enviado.' },
    mistral: { name: 'Mistral AI', ini: 'M', col: '#e08a1e', tier: 'lim', grp: 'free', rate: { ease: 1, avail: 2, cost: 3, compat: 1 }, short: 'Gratuito, mas pede confirmação de telefone.', lim1: 'No plano gratuito os pedidos podem ser usados para treinar modelos: evite dados de saúde.', sum: 'Empresa europeia de IA. O plano gratuito “Experiment” não pede cartão, mas pede telefone.', site: 'https://mistral.ai', siteTx: 'mistral.ai', keys: 'https://console.mistral.ai/api-keys', pre: '',
      steps: [['Crie a conta', 'Abra o console da Mistral e crie a conta.'], ['Ative o plano gratuito', 'Em Admin → Subscription → Compare plans, toque em “Experiment for free”, aceite os termos e confirme o telefone.'], ['Crie a chave', 'Abra “API Keys” e toque em “New key”. Dê um nome e crie.'], ['Copie a chave', 'A chave completa só aparece uma vez. Copie na hora.']],
      limits: 'O plano Experiment tem limites de pedidos por segundo, texto por minuto e por mês. Os números exatos aparecem na sua conta, em Admin → Limits. Cada telefone vale para um plano.', cost: 'Sem cobrança no Experiment. Planos pagos dão mais limites.', warn: 'No plano Experiment a Mistral avisa que os pedidos podem ser usados para treinar os modelos dela. Evite enviar dados de saúde por ele.' },
    anthropic: { name: 'Claude (Anthropic)', ini: 'C', col: '#c4683b', tier: 'cred', grp: 'paid', rate: { ease: 2, avail: 3, cost: 1, compat: 3 }, short: 'Muito estável. Paga por uso, com crédito.', lim1: 'Não tem plano gratuito. A assinatura do Claude não vale para isso.', sum: 'Modelos Claude. Não tem plano gratuito de API: paga por uso com crédito pré-pago.', site: 'https://www.anthropic.com', siteTx: 'anthropic.com', keys: 'https://console.anthropic.com/settings/keys', pre: 'sk-ant-',
      steps: [['Crie a conta', 'Abra o console da Anthropic e crie a conta (ou entre).'], ['Adicione crédito', 'Em “Plans & Billing”, adicione um valor pequeno de crédito.'], ['Crie a chave', 'Em “API keys”, toque em “Create Key” e dê um nome.'], ['Copie a chave', 'Ela começa com sk-ant-. Copie na hora.']],
      limits: 'Limites de uso crescem conforme o crédito e o histórico da conta.', cost: 'Cobrança por uso (por consulta, em centavos), descontada do crédito. A assinatura Claude Pro ou Max não vale para a API.', warn: '' },
    openai: { name: 'ChatGPT (OpenAI)', ini: 'O', col: '#2a8f78', tier: 'cred', grp: 'paid', rate: { ease: 2, avail: 3, cost: 1, compat: 2 }, short: 'Estável. Paga por uso, com crédito.', lim1: 'A API é separada da assinatura do ChatGPT.', sum: 'Modelos GPT. A API é paga por uso com crédito, separada da assinatura do ChatGPT.', site: 'https://openai.com', siteTx: 'openai.com', keys: 'https://platform.openai.com/api-keys', pre: 'sk-',
      steps: [['Crie a conta', 'Abra a plataforma da OpenAI e entre.'], ['Adicione crédito', 'Em “Billing”, adicione crédito.'], ['Crie a chave', 'Em “API keys”, toque em “Create new secret key”.'], ['Copie a chave', 'Ela começa com sk-. Copie na hora.']],
      limits: 'Os limites dependem do crédito e do histórico da conta.', cost: 'Cobrança por uso, descontada do crédito.', warn: '' },
    custom: { name: 'Outro (compatível com OpenAI)', ini: '+', col: '#6b7280', tier: 'paid', grp: 'adv', rate: { ease: 0, avail: 1, cost: 1, compat: 1 }, short: 'Para serviços próprios, no formato da OpenAI.', lim1: 'Exige o endereço https:// do serviço e o nome do modelo.', sum: 'Para serviços próprios ou de terceiros que usam o mesmo formato da OpenAI, com endereço https://.', site: '', siteTx: '', keys: '', pre: '', steps: [], limits: 'Dependem do serviço escolhido.', cost: 'Dependem do serviço escolhido.', warn: '' },
  };
  const COMPAT = { ok: ['Compatível com tudo', 'ok'], part: ['Compatível em parte', 'part'], unk: ['Não confirmado', 'unk'] };
  /* Recomendação principal: maior soma dos critérios objetivos (facilidade, disponibilidade, custo, compatibilidade); empate fica com o primeiro da lista. */
  const score = k => { const r = PV[k].rate; return r.ease + r.avail + r.cost + r.compat; };
  const RECO = Object.keys(PV).reduce((b, k) => (score(k) > score(b) ? k : b), 'openrouter');
  const why = k => { const r = PV[k].rate, o = []; if (r.ease >= 3) o.push('Fácil de ativar'); if (r.cost >= 3) o.push('Dá para usar de graça'); if (r.compat >= 3) o.push('Lê fotos e usa todos os recursos do GLUXO'); if (r.avail >= 3) o.push('Costuma estar disponível'); return o; };

  S.ai = { loaded: false, provider: RECO, base: '', model: '', pick: '', auto: false, alts: [], info: null, suggest: '', keyForce: false, hasKey: false, saved: false, cfg: null, models: [], busy: '', msg: '', ok: false, consent: false, keyBuf: '', lastUrl: '', errCode: '',
    step: 'intro', hist: [], anim: '', edit: '', showAll: false, resume: false, justDone: false, delAsk: false, cfgOpen: false, advOpen: false, advDraft: null, msgAt: '', tested: null, w: { prov: false, keyp: false, model: false } };
  const A = () => S.ai;
  const SEC = () => window.TB_SECURE;
  const scrub = m => TB_AI.scrub(m); // nunca mostrar pedaços de chave em mensagens
  const fpOf = a => a.provider + '|' + a.model;
  /* quem recebe os dados: o nome do provedor; no serviço próprio, o endereço dele */
  const provName = () => { const a = A(); if (a.provider === 'custom' && a.base) { try { return new URL(a.base).host; } catch (e) { } } return PV[a.provider].name; };
  const consentText = () => `Entendo que, ao usar a IA, dados de saúde (como glicemias, exames e alimentos) podem ser enviados a <b>${esc(provName())}</b>, e que o tratamento deles também segue a política dessa empresa.`;
  const keyKept = () => { const a = A(); return a.hasKey && (!a.cfg || a.cfg.provider === a.provider); }; // a chave guardada vale para o provedor atual?
  const maskKey = k => k ? (k.length > 10 ? k.slice(0, 4) + '••••' + k.slice(-4) : '••••••••') : '';
  const saveWiz = async () => { const a = A(); try { await SEC().setCfg('ai-wiz', { provider: a.provider, base: a.base, model: a.model, step: a.step, w: Object.assign({}, a.w, { tested: a.tested }), ts: Date.now() }); } catch (e) { } };
  const defModel = p => (TB_PROVIDERS[p] && TB_PROVIDERS[p].model) || ''; /* só como reserva quando a lista do provedor não pôde ser lida */
  /* progresso salvo por versões anteriores (sem "step"): deduz a etapa pelo que já estava marcado */
  function deriveStep(wz) {
    const a = A(), w = wz.w || {};
    if (ORDER.includes(wz.step) && wz.step !== 'done') return wz.step;
    if (!w.prov) return 'intro';
    if (!(w.keyp || w.copied || w.acct) && !a.hasKey && !a.keyBuf) return PV[a.provider].keys ? 'account' : 'key';
    if (!a.hasKey && !a.keyBuf) return 'key';
    return w.model ? 'test' : 'model';
  }
  async function aiLoad() {
    const a = A(); a.loaded = true;
    try {
      const c = await SEC().getCfg('ai'), wz = await SEC().getCfg('ai-wiz'), live = await TB_AI.peek(); a.hasKey = !!live; /* só conta como configurada com chave legível e modelo */
      /* sobra de configuração sem chave utilizável (ex.: desconexão feita por versões antigas): não vale como configurada, e o consentimento antigo não passa para uma nova */
      if (c && !live) { try { await SEC().delCfg('ai'); } catch (e) { } }
      if (wz) { a.provider = PV[wz.provider] ? wz.provider : a.provider; a.base = wz.base || ''; a.model = wz.model || ''; Object.assign(a.w, { prov: !!(wz.w && wz.w.prov), keyp: !!(wz.w && wz.w.keyp), model: !!(wz.w && wz.w.model) }); a.tested = (wz.w && wz.w.tested) || null; }
      if (c && live) { a.cfg = c; a.provider = PV[c.provider] ? c.provider : a.provider; a.base = c.base || ''; a.model = c.model || ''; a.consent = !!c.consent; a.saved = true; }
      else { a.cfg = null; a.consent = false; a.saved = false; }
      if (a.saved) { a.keyBuf = ''; TB_AI.draft.del().catch(() => { }); a.step = 'done'; } /* rascunho de chave antigo não interfere numa configuração que já funciona */
      else { const dk = await TB_AI.draft.get(); if (dk && !a.keyBuf) a.keyBuf = dk; a.step = wz ? deriveStep(wz) : 'intro'; a.resume = a.step !== 'intro'; }
      a.hist = [];
    } catch (e) { a.msg = 'Não foi possível ler as configurações guardadas.'; }
    if (S.route === 'ia') render();
  }

  /* ---- ícones e peças de interface ---- */
  const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const I = {
    back: '<path d="M15 5l-7 7 7 7"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', ck: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', chev: '<path d="M9 5l7 7-7 7"/>',
    spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
    ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>', paste: '<rect x="6" y="5" width="12" height="16" rx="2"/><path d="M9 5V4h6v1M9 11h6M9 15h4"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    chip: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>', server: '<rect x="3" y="4" width="18" height="6" rx="1.5"/><rect x="3" y="14" width="18" height="6" rx="1.5"/><path d="M7 7h.01M7 17h.01"/>',
    pulse: '<path d="M3 12h4l3-8 4 16 3-8h4"/>', trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>'
  };
  const tier = k => `<span class="iaf-t ${TIER[k][1]}">${TIER[k][0]}</span>`;
  const logo = p => `<span class="iaf-logo" style="background:${PV[p].col}" aria-hidden="true">${esc(PV[p].ini)}</span>`;
  const bt = (act, label, extra, cls) => `<button type="button" class="btn ${cls || ''}" data-act="${act}" ${extra || ''} ${A().busy ? 'disabled' : ''}>${label}</button>`;
  const spin = '<span class="ia-spin" aria-hidden="true"></span>';
  const go1 = (act, label, extra) => bt(act, label, extra, 'pri iaf-go');
  const lk = (act, label, extra, cls) => `<button type="button" class="iaf-lk ${cls || ''}" data-act="${act}" ${extra || ''} ${A().busy ? 'disabled' : ''}>${label}</button>`;
  const HELP = { ai_auth: 'Copie a chave inteira de novo no site do provedor, sem espaços.', rate_limited: 'Espere alguns minutos ou escolha outro modelo.', ai_billing: 'Confira o saldo ou a cobrança na conta do provedor.', ai_model: 'Escolha outro modelo.', ai_network: 'Confira a internet e tente de novo.', ai_busy: 'Tente de novo em alguns minutos ou troque de modelo.', ai_insecure: 'O endereço precisa começar com https://.' };
  const msgBox = () => {
    const a = A(); if (!a.msg) return ''; const i = a.info, fix = a.ok ? '' : ((i && i.fix) || HELP[a.errCode] || '');
    return `<p class="iaf-msg ${a.ok ? 'ok' : 'bad'}" role="${a.ok ? 'status' : 'alert'}">${esc(scrub(a.msg))}</p>${!a.ok && i && i.where ? `<p class="iaf-hint"><b>Onde está o problema:</b> ${esc(i.where)}</p>` : ''}${fix ? `<p class="iaf-hint"><b>O que fazer:</b> ${esc(fix)}</p>` : ''}${!a.ok && a.suggest && PV[a.suggest] ? `<div class="iaf-two">${lk('ai-swp', 'Usar ' + esc(PV[a.suggest].name), `data-p="${a.suggest}"`)}${lk('ai-keyforce', 'É essa mesma, continuar')}</div>` : ''}${!a.ok && i && i.detail ? `<details class="iaf-more"><summary>Detalhes técnicos</summary><p class="iaf-hint">${esc(scrub(i.detail))}</p></details>` : ''}`;
  };
  /* moldura de uma etapa numerada: cabeçalho (voltar, progresso, sair), título, explicação curta, conteúdo e ação principal fixa na base */
  function frame(step, title, lead, body, cta) {
    const a = A(), n = NUM[step], an = a.anim; a.anim = '';
    return `<div class="iaf iaf-focus"><div class="iaf-scr ${an === 'bk' ? 'bk' : an === 'fw' ? 'fw' : ''}">
      <div class="iaf-hd"><button type="button" class="iaf-ic" data-act="ai-back" aria-label="Voltar">${svg(I.back)}</button>
        <div class="iaf-pg" role="progressbar" aria-valuemin="0" aria-valuemax="${TOTAL}" aria-valuenow="${n}" aria-label="Etapa ${n} de ${TOTAL}"><i style="width:${Math.round(n / TOTAL * 100)}%"></i></div>
        <button type="button" class="iaf-ic" data-act="ai-exit" aria-label="Sair e continuar depois">${svg(I.x)}</button></div>
      <div class="iaf-st"><b>Etapa ${n} de ${TOTAL}</b><span>${esc(LBL[step])}</span></div>
      <h2 class="iaf-t1">${title}</h2>${lead ? `<p class="iaf-p">${lead}</p>` : ''}${body}
      <div class="iaf-cta">${cta || ''}</div></div></div>`;
  }
  const resumeNote = () => { const a = A(); if (!a.resume) return ''; a.resume = false; return '<div class="iaf-resume" role="status">Continuando de onde você parou.</div>'; };

  /* ---- Entrada ---- */
  function viewIntro() {
    const a = A(), an = a.anim; a.anim = '';
    return `<div class="iaf iaf-focus"><div class="iaf-scr ${an === 'bk' ? 'bk' : an === 'fw' ? 'fw' : ''}">
      <div class="iaf-hd"><button type="button" class="iaf-ic" data-act="ai-back" aria-label="Voltar">${svg(I.back)}</button></div>
      <div class="iaf-hero"><div class="iaf-mark">${svg(I.spark)}</div><h2 class="iaf-h">Ative a IA do GLUXO</h2>
        <p class="iaf-p">Com a IA você lê exames, pergunta sobre os seus registros e estima os carboidratos dos alimentos.</p>
        <p class="iaf-p">Ela <b>não calcula doses</b> e não substitui a sua equipe de saúde.</p>
        <p class="iaf-p">Para ligar, você vai criar uma <b>chave</b>: uma senha que o provedor da IA gera para você. Eu guio cada passo.</p></div>
      ${msgBox()}
      <details class="iaf-more"><summary>O que é uma chave de API?</summary><p class="iaf-hint">É uma senha longa e pessoal, gerada no site do provedor. Ela mostra que o pedido é seu e define a cobrança (ou o limite gratuito). <b>Não compartilhe a sua chave.</b></p></details>
      <div class="iaf-cta">${go1('ai-start', 'Começar')}<p class="iaf-hint iaf-c">Sua chave fica guardada cifrada, só neste aparelho, e não entra nas cópias de segurança.</p></div></div></div>`;
  }

  /* ---- 1. Provedor ---- */
  const optRow = k => { const P = PV[k]; return `<button type="button" class="iaf-opt" data-act="ai-pick" data-p="${k}">${logo(k)}<span class="iaf-ot"><b>${esc(P.name)}</b> ${tier(P.tier)}<small>${esc(P.short)}</small><small class="iaf-lim">${esc(P.lim1)}</small></span>${svg(I.chev)}</button>`; };
  function viewChoose() {
    const a = A(), R = PV[RECO], keys = Object.keys(PV).filter(k => k !== RECO), g = n => keys.filter(k => PV[k].grp === n);
    const grp = (t, d, l) => l.length ? `<div class="iaf-cap">${t}</div><p class="iaf-hint iaf-gd">${d}</p><div class="iaf-list">${l.map(optRow).join('')}</div>` : '';
    const body = `<div class="iaf-reco"><div class="iaf-rh">${logo(RECO)}<div><b>${esc(R.name)}</b><div>${tier(R.tier)} <span class="iaf-rec">Recomendado</span></div></div></div>
        <p class="iaf-rp">${esc(R.sum)}</p>
        <ul class="iaf-ck">${why(RECO).map(x => `<li>${svg(I.ck)}${esc(x)}</li>`).join('')}</ul>
        <p class="iaf-lim">${esc(R.lim1)}</p></div>
      ${a.showAll ? `<div class="iaf-more-o">${grp('Gratuitos, com limites', 'Sem pagar, mas com limite de uso por dia ou por minuto.', g('free'))}${grp('Exigem crédito', 'Você coloca um valor pequeno na conta do provedor e paga só pelo que usar.', g('paid'))}${grp('Avançado', 'Só se você já tem um serviço próprio.', g('adv'))}</div>` : ''}
      <div class="iaf-c">${lk('ai-all', a.showAll ? 'Mostrar menos' : 'Ver outras opções')}</div>`;
    return frame('choose', 'Qual IA você quer usar?', 'Indico a opção mais fácil de ativar. Você pode trocar depois.', resumeNote() + body, go1('ai-pick', 'Usar ' + esc(R.name), `data-p="${RECO}"`));
  }

  /* ---- 2. Conta e chave ---- */
  function viewAccount() {
    const a = A(), P = PV[a.provider], note = P.tier === 'cred' ? P.cost : P.warn;
    const body = `${resumeNote()}<ol class="iaf-ol">${P.steps.map((s, i) => `<li><i>${i + 1}</i><span>${esc(s[0])}</span></li>`).join('')}</ol>
      <details class="iaf-more"><summary>Detalhes de cada passo</summary><ul class="iaf-ul">${P.steps.map(s => `<li><b>${esc(s[0])}.</b> ${esc(s[1])}</li>`).join('')}</ul></details>
      ${note ? `<p class="iaf-note">${esc(note)}</p>` : ''}
      <details class="iaf-more"><summary>Limites e cobrança</summary><div class="iaf-stack"><p class="iaf-hint"><b>Limites:</b> ${esc(P.limits)}</p><p class="iaf-hint"><b>Cobrança:</b> ${esc(P.cost)}</p><p class="iaf-hint">Conferido em ${CHECKED}. As condições mudam: confirme no site antes de usar.</p></div></details>
      <p class="iaf-hint">O site abre numa aba do navegador. Ao fechar, você volta aqui sozinho.</p>
      <div class="iaf-two">${lk('ai-copy', svg(I.copy) + 'Copiar endereço', `data-t="${P.keys}"`)}${lk('ai-skip-acct', 'Já tenho a chave')}</div>`;
    return frame('account', 'Crie a sua chave no ' + esc(P.name), 'Vou abrir o site oficial. Entre ou crie a conta e gere uma chave: é ela que libera o GLUXO a usar a IA.', body, go1('ai-open', svg(I.ext) + 'Abrir página da chave', `data-url="${P.keys}" data-k="keyp"`));
  }

  /* ---- 3. Colar a chave ---- */
  const keyHint = () => { const a = A(), pre = PV[a.provider].pre, k = a.keyBuf || ''; return k && pre && !k.startsWith(pre) ? 'Atenção: chaves deste provedor costumam começar com ' + pre + '. Confira se copiou a chave certa.' : /\s/.test(k) ? 'A chave tem espaço no meio: confira se copiou inteira.' : ''; };
  function viewKey() {
    const a = A(), P = PV[a.provider], kept = keyKept() && !a.keyBuf && a.edit !== 'key', has = !!a.keyBuf, pre = P.pre;
    const baseF = a.provider === 'custom' ? `<div class="field"><label class="fl" for="ai-base2">Endereço da API</label><input class="in" id="ai-base2" type="url" inputmode="url" autocomplete="off" placeholder="https://api.exemplo.com/v1" value="${esc(a.base)}"><p class="iaf-hint">Precisa começar com https://.</p></div>` : '';
    let body;
    if (a.busy === 'verify') body = `${baseF}<div class="iaf-wait" role="status">${spin}<span>Verificando a chave…</span></div>`;
    else if (has || kept) body = `${baseF}<div class="iaf-keyc"><span class="iaf-kic">${svg(I.key)}</span><div><b>${has ? 'Chave colada' : 'Chave salva neste aparelho'}</b><code>${has ? esc(maskKey(a.keyBuf)) : '••••••••'}</code></div></div>${keyHint() ? `<p class="iaf-note">${esc(keyHint())}</p>` : ''}${msgBox()}<div class="iaf-two">${lk('ai-paste', 'Colar outra chave')}${lk('ai-open', 'Abrir a página da chave', `data-url="${P.keys}"`)}</div>`;
    else body = `${baseF}${msgBox()}<details class="iaf-more"${a.keyOpen ? ' open' : ''}><summary>Colar manualmente</summary><div class="iaf-stack"><div class="iaf-keyrow"><input class="in" id="ai-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${pre ? 'começa com ' + esc(pre) : 'cole a chave aqui'}" value=""><button type="button" class="btn" data-act="ai-eye" aria-label="Mostrar ou ocultar chave">${svg(I.eye)}</button></div><p class="iaf-hint" id="ai-keyhint">Sem espaços antes ou depois.</p>${bt('ai-keygo', 'Continuar', '', 'pri')}</div></details>
      ${P.keys ? `<div class="iaf-c">${lk('ai-open', 'Ainda não copiei: abrir a página da chave', `data-url="${P.keys}"`)}</div>` : ''}`;
    const cta = a.busy === 'verify' ? go1('ai-noop', spin + 'Verificando…') : has || kept ? go1('ai-keygo', 'Continuar', `data-kept="${kept ? 1 : 0}"`) : go1('ai-paste', svg(I.paste) + 'Colar chave copiada');
    return frame('key', 'Cole a chave aqui', `Copie a chave no site${pre ? ' (ela começa com <b>' + esc(pre) + '</b>)' : ''} e toque no botão. ${a.provider === 'custom' ? 'Informe também o endereço do serviço.' : ''}`, resumeNote() + body, cta);
  }

  /* ---- 4. Modelo (opcional: o GLUXO já escolhe sozinho) ---- */
  const priceTag = m => m.free === true ? (A().provider === 'openrouter' ? TIER.lim : TIER.free) : m.free === false ? TIER.paid : (PV[A().provider].tier === 'cred' ? TIER.cred : TIER.unk);
  const mname = m => (m.name && m.name !== m.id ? m.name : m.id);
  const mnote = m => (m.compat === 'ok' ? 'Usa ferramentas e lê fotos.' : m.compat === 'part' ? (m.image === false ? 'Usa ferramentas, mas não lê fotos (estimar alimentos por foto não funciona).' : 'Usa ferramentas; leitura de fotos não confirmada.') : 'Não consegui confirmar se usa ferramentas: pode falhar em algumas telas.') + (m.stable ? '' : ' Versão de teste do provedor.');
  const tg = t => `<span class="iaf-t ${t[1]}">${t[0]}</span>`;
  const mCard = (m, first) => `<button type="button" class="iaf-m ${A().model === m.id ? 'on' : ''}" data-act="ai-mpick" data-m="${esc(m.id)}" aria-pressed="${A().model === m.id}"><span class="iaf-mh"><b>${esc(mname(m))}</b>${first ? '<span class="iaf-rec">Recomendado</span>' : ''}</span><span class="iaf-mi">${tg(priceTag(m))}<span class="iaf-c2 ${COMPAT[m.compat][1]}">${COMPAT[m.compat][0]}</span></span><small>${esc(mnote(m))}</small></button>`;
  const oRow = m => `<button type="button" class="iaf-m sm ${A().model === m.id ? 'on' : ''}" data-act="ai-mpick" data-m="${esc(m.id)}"><b>${esc(mname(m))}</b>${tg(priceTag(m))}</button>`;
  function viewModel() {
    const a = A(), ms = a.models || [], recs = ms.filter(m => m.rec).slice(0, 3), main = recs.length ? recs : ms.filter(m => m.fb).slice(0, 3), shown = new Set(main.map(m => m.id));
    const others = ms.filter(m => !shown.has(m.id) && m.compat !== 'bad').slice(0, 40), hidden = ms.filter(m => m.compat === 'bad').length, cur = ms.find(m => m.id === a.model);
    const list = main.length ? `${!recs.length ? '<p class="iaf-hint">Nenhum modelo completo foi encontrado; estes funcionam, mas com limitações.</p>' : ''}<div class="iaf-list">${main.map((m, i) => mCard(m, i === 0 && m.id === a.pick)).join('')}</div>` : (a.loadM ? `<div class="iaf-wait">${spin}<span>Buscando os modelos da sua conta…</span></div>` : `<p class="iaf-hint">Não consegui listar os modelos agora.</p><div>${bt('ai-models', 'Tentar carregar a lista')}</div>`);
    const curOther = a.model && !shown.has(a.model) && !cur ? `<div class="iaf-list"><button type="button" class="iaf-m sm on" data-act="ai-mpick" data-m="${esc(a.model)}"><b>${esc(a.model)}</b>${tg(TIER.unk)}</button></div>` : '';
    const body = `${resumeNote()}${list}${curOther}
      <details class="iaf-more"><summary>Outros modelos</summary><div class="iaf-stack">${others.length ? `<div class="iaf-list">${others.map(oRow).join('')}</div>` : '<p class="iaf-hint">Não há outros modelos compatíveis na lista.</p>'}${hidden ? `<p class="iaf-hint">${hidden} modelo(s) ficaram de fora por não usarem ferramentas, que o GLUXO precisa.</p>` : ''}
        <div class="field"><label class="fl" for="ai-mname">Avançado: digitar o nome do modelo</label><div class="iaf-keyrow"><input class="in" id="ai-mname" autocomplete="off" placeholder="${esc(defModel(a.provider) || 'nome-do-modelo')}" value=""><button type="button" class="btn" data-act="ai-muse">Usar</button></div><p class="iaf-hint">Só use se souber o nome exato. O teste dirá se funciona.</p></div></div></details>
      <p class="iaf-hint">Preço e recursos vêm da lista do próprio provedor. Quando ele não informa, aparece “não informado”.</p>`;
    const nm = cur ? mname(cur) : a.model;
    return frame('model', 'Escolha o modelo', 'O modelo é o “cérebro” da IA. Mostro só os que funcionam com o GLUXO; o mais indicado vem marcado.', body, a.model ? go1('ai-mgo', 'Continuar com ' + esc(nm)) : go1('ai-mgo', 'Continuar', 'disabled'));
  }

  /* ---- 4. Testar e ativar ---- */
  function viewTest() {
    const a = A(), P = PV[a.provider], m = (a.models || []).find(x => x.id === a.model), nm = m ? mname(m) : a.model || 'sem modelo', failed = !!a.errCode && !a.ok && !!a.msg, st = a.info && a.info.state;
    const cost = P.tier === 'cred' ? 'O teste é um único pedido curto e consome uma fração mínima do seu crédito.' : 'O teste é um único pedido curto e conta no seu limite do provedor.';
    const alts = failed && st === 'model' ? (a.alts || []).filter(x => x.id !== a.model) : [];
    const body = `${resumeNote()}<div class="iaf-sum"><div class="iaf-sr">${logo(a.provider)}<div><b>${esc(P.name)}</b><small>${esc(nm)}${a.auto ? ' · escolhido automaticamente' : ''}</small>${m ? tg(priceTag(m)) : ''}</div></div></div>
      <div class="iaf-c">${lk('ai-fix', 'Trocar o modelo', 'data-s="model"')}</div>
      <label class="iaf-chk"><input type="checkbox" id="ai-consent" ${a.consent ? 'checked' : ''}><span>${consentText()}</span></label>
      ${a.busy === 'test' ? `<div class="iaf-wait" role="status">${spin}<span>Testando a conexão de verdade…</span></div>` : msgBox()}
      ${failed && st === 'auth' ? `<div class="iaf-c">${lk('ai-fix', 'Trocar a chave', 'data-s="key"')}</div>` : ''}${failed && st === 'billing' ? `<div class="iaf-c">${lk('ai-fix', 'Escolher outro provedor', 'data-s="choose"')}</div>` : ''}
      ${alts.length ? `<div class="iaf-cap">Alternativas compatíveis</div><div class="iaf-list">${alts.map(x => `<button type="button" class="iaf-m sm" data-act="ai-alt" data-m="${esc(x.id)}"><b>${esc(mname(x))}</b>${tg(priceTag(x))}</button>`).join('')}</div>` : ''}${failed && st === 'model' ? `<div class="iaf-c">${lk('ai-fix', 'Ver outros modelos', 'data-s="model"')}</div>` : ''}
      ${!failed && a.busy !== 'test' ? '<p class="iaf-hint">Situação: chave informada, ainda não testada.</p>' : ''}
      <p class="iaf-hint">${cost} Só salvo depois que funcionar, e nada do que já estava configurado é perdido se falhar.</p>`;
    return frame('test', 'Testar e ativar', 'Vou confirmar que tudo funciona antes de ligar a IA.', body, a.busy === 'test' ? go1('ai-noop', spin + 'Testando…') : go1('ai-test', failed ? 'Tentar de novo' : 'Testar e ativar'));
  }

  /* ---- Painel de gerenciamento: o que aparece quando a IA já está configurada ---- */
  const FAILS = { ai_auth: 'Problema de autenticação', ai_billing: 'Falta de créditos', rate_limited: 'Limite de utilização atingido', ai_model: 'Modelo indisponível', ai_network: 'Falha de internet', ai_timeout: 'Falha de internet', ai_busy: 'Provedor sobrecarregado' };
  /* Estado mostrado no painel: o MESMO estado central da etiqueta e dos cartões (src/iastatus.js), e não o resultado de um teste antigo guardado. */
  function connState() {
    if (A().busy === 'retest') return ['chk', 'Testando a conexão…'];
    const v = iaView();
    return [v.tone === 'ok' ? 'ok' : v.tone === 'bad' ? 'bad' : v.st === 'chk' ? 'chk' : 'wait', v.title];
  }
  function connNote() {
    const a = A(), v = iaView(), t = a.tested;
    const full = t && t.ok && t.ts && (!t.fp || t.fp === fpOf(a)) ? 'Último teste completo em ' + new Date(t.ts).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) + '.' : '';
    if (a.busy === 'retest') return 'Aguarde a resposta do provedor.';
    if (v.st === 'chk') return 'Conferindo com o provedor…';
    if (v.st === 'ok') return [v.okNote, full || (iaView().okNote.startsWith('O teste completo') ? '' : 'Toque em “Testar conexão” para um teste completo.')].filter(Boolean).join(' ');
    return [v.why, v.fix].filter(Boolean).join(' ');
  }
  const connBlock = () => {
    const [k, tx] = connState(), v = iaView(), tech = v.detail && v.tone === 'bad' && A().busy !== 'retest' ? `<details class="iaf-more"><summary>Detalhes técnicos</summary><p class="iaf-hint">${esc(scrub(v.detail))}</p></details>` : '';
    return `<div class="iaf-conn ${k}" role="status"><i aria-hidden="true"></i><div><b>${esc(tx)}</b><small>${esc(connNote())}</small>${tech}</div></div>`;
  };
  /* o estado mudou (consulta, uso real em outra tela, internet): troca só o cartão de conexão, sem redesenhar a tela nem perder o que está sendo digitado */
  const paintConn = () => { if (S.route !== 'ia') return; const a = A(); if (!a.loaded || a.step !== 'done') return; const el = document.querySelector('.iaf-conn'); if (el) el.outerHTML = connBlock(); };
  if (typeof iaOnChange === 'function') iaOnChange(paintConn);
  /* Nome legível do modelo: o informado pelo provedor; sem ele (configurações antigas), é deduzido do identificador, que fica só na área avançada. */
  const listName = m => (m && m.name && m.name !== m.id ? m.name : '');
  function niceModel(id) {
    const s = String(id || ''), free = /:free$/.test(s);
    const t = s.replace(/^.*\//, '').replace(/:free$/, '').replace(/-(\d{8}|\d{4}-\d{2}-\d{2}|latest)$/, '').replace(/(^|-)(\d{1,2})-(\d{1,2})(?=-|$)/g, '$1$2.$3')
      .split(/[-_]+/).filter(Boolean).map(w => /^(gpt|oss|ai)$/i.test(w) || /^\d+[bkm]$/i.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)).join(' ').replace(/^GPT /, 'GPT-');
    return t ? t + (free ? ' (gratuito)' : '') : 'Não informado';
  }
  const modelLabel = () => { const a = A(), t = a.tested; return listName((a.models || []).find(x => x.id === a.model)) || (t && t.fp === fpOf(a) && t.name) || niceModel(a.model); };
  /* resultado de um teste bem-sucedido; guarda o nome legível do modelo junto */
  const passed = ms => { const a = A(), t = a.tested, name = listName((a.models || []).find(x => x.id === a.model)) || (t && t.fp === fpOf(a) && t.name) || ''; return { ok: true, ts: Date.now(), ms, fp: fpOf(a), code: '', name }; };

  function viewDone() {
    const a = A(), P = PV[a.provider], [k] = connState(), TP = TB_PROVIDERS[a.provider] || {}, testing = a.busy === 'retest', off = a.busy ? 'disabled' : '';
    const result = testing ? '' : msgBox(), inAdv = a.msgAt === 'adv';
    const draft = a.advDraft || { base: a.base, model: a.model };
    const baseEx = TP.base || 'https://api.exemplo.com/v1';
    const sw = (step, label, small) => `<button type="button" class="iaf-row" data-act="ai-edit" data-s="${step}" ${off}><span><b>${label}</b><small>${small}</small></span>${svg(I.chev)}</button>`;
    const danger = !a.hasKey ? '' : a.delAsk
      ? `<div class="iaf-confirm" role="alertdialog" aria-labelledby="iaf-cf-t" aria-describedby="iaf-cf-d"><b id="iaf-cf-t">Desconectar a IA?</b><p id="iaf-cf-d">A chave e as configurações da IA (provedor, modelo e autorização) serão apagadas deste aparelho. Seus registros continuam como estão. Para usar a IA de novo, será preciso configurar tudo outra vez.</p>
          <div class="iaf-two"><button type="button" class="btn" data-act="ai-del-no" ${off}>Cancelar</button><button type="button" class="btn danger" data-act="ai-del" ${off}>Desconectar</button></div></div>`
      : `<button type="button" class="btn danger iaf-off" data-act="ai-del-ask" ${off}>Desconectar IA</button>`;
    return banners() + `<div class="iaf iaf-panel"><div class="iaf-scr">
      <div class="iaf-hd"><button type="button" class="iaf-ic" data-act="ai-back" aria-label="Voltar">${svg(I.back)}</button><h2 class="iaf-t0">Inteligência artificial</h2></div>
      ${a.justDone ? '<div class="iaf-resume ok" role="status">Tudo pronto! A IA está configurada e funcionando.</div>' : ''}
      <section class="iaf-card" aria-label="Conexão com a IA">
        ${connBlock()}
        <dl class="iaf-dl"><div><dt>Provedor</dt><dd>${esc(P.name)}</dd></div><div><dt>Modelo</dt><dd>${esc(modelLabel())}</dd></div></dl>
        <div class="iaf-act">${a.cfg && a.cfg.consent !== true ? `<label class="iaf-chk"><input type="checkbox" id="ai-consent" ${a.consent ? 'checked' : ''}><span>${consentText()} Sem esta ciência a IA fica pausada.</span></label>` : ''}${bt('ai-retest', testing ? spin + 'Testando…' : svg(I.pulse) + 'Testar conexão', '', k === 'ok' || testing ? 'full' : 'pri full')}${testing ? '' : '<p class="iaf-hint">O teste completo faz um pedido curto ao provedor e pode usar uma fração mínima do seu crédito ou limite. Ele só roda quando você toca aqui.</p>'}${inAdv ? '' : result}</div>
      </section>
      <div class="iaf-menu">
        <button type="button" class="iaf-row" data-act="ai-cfg" aria-expanded="${a.cfgOpen}" aria-controls="iaf-sw" ${off}><span><b>Alterar configuração</b><small>Modelo, chave ou provedor</small></span>${svg(I.chev)}</button>
        <div class="iaf-sw" id="iaf-sw" ${a.cfgOpen ? '' : 'hidden'}>${sw('model', 'Trocar o modelo', 'Mantém o provedor e a chave')}${sw('key', 'Trocar a chave', 'Colar uma chave nova')}${sw('choose', 'Trocar de provedor', 'Começa pela escolha da IA')}<p class="iaf-hint">A conexão atual só muda depois que a nova passar no teste.</p></div>
        <details class="iaf-adv"${a.advOpen ? ' open' : ''}><summary class="iaf-row"><span><b>Configurações avançadas</b><small>Conexão manual, limites e privacidade</small></span>${svg(I.chev)}</summary><div class="iaf-stack">
          <h3 class="iaf-h3">Conexão manual</h3>
          <div class="field"><label class="fl" for="ai-base">Endereço da API (opcional)</label><input class="in" id="ai-base" type="url" inputmode="url" autocomplete="off" placeholder="${esc(baseEx)}" value="${esc(draft.base)}"><p class="iaf-hint">Deixe vazio para usar o padrão do provedor. Precisa começar com https://.</p></div>
          <div class="field"><label class="fl" for="ai-model">Identificador do modelo</label><input class="in" id="ai-model" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${esc(defModel(a.provider) || 'nome-do-modelo')}" value="${esc(draft.model)}"></div>
          <div>${bt('ai-adv-save', 'Salvar e testar')}${inAdv ? result : ''}</div>
          <h3 class="iaf-h3">Navegador</h3>
          <div class="field"><label class="fl" for="ai-url">Abrir um endereço</label><input class="in" id="ai-url" type="url" inputmode="url" autocomplete="off" placeholder="https://aistudio.google.com" value="${esc(a.lastUrl)}"><div class="iaf-two" style="margin-top:8px">${bt('ai-browse', svg(I.ext) + 'Abrir')}${bt('ai-copy', svg(I.copy) + 'Copiar endereço', 'data-from="ai-url"')}</div><p class="iaf-hint">Abre numa aba do navegador do Android, por cima do GLUXO. O GLUXO não vê as páginas, senhas nem a chave: quem copia e cola é você.</p></div>
          <h3 class="iaf-h3">Limites, cobrança e privacidade</h3>
          <p class="iaf-hint"><b>Limites:</b> ${esc(P.limits)}</p><p class="iaf-hint"><b>Cobrança:</b> ${esc(P.cost)}</p>${P.warn ? `<p class="iaf-hint"><b>Atenção:</b> ${esc(P.warn)}</p>` : ''}<p class="iaf-hint">Conferido em ${CHECKED}; as condições mudam.</p>
          <ul class="iaf-ul"><li>A chave fica <b>cifrada</b> neste aparelho e <b>não entra</b> em cópias, relatórios, Google Drive nem mensagens de erro.</li><li>Os pedidos vão <b>direto do seu celular ao provedor</b>, só por https. O GLUXO não tem servidor.</li><li>Ao usar a IA, só o conteúdo necessário é enviado a <b>${esc(provName())}</b>: a sua pergunta e os registros que a IA consultar para responder (glicemias, insulina, etiquetas e observações), o texto ou a foto do exame e os nomes de alimentos. Do texto do exame saem CPF, e-mail, telefone, endereço e nome do paciente; as fotos seguem sem localização e sem dados da câmera. Depois do envio, o tratamento segue a política do provedor.</li><li>Se achar que a chave vazou, apague-a no site do provedor e use “Desconectar IA”.</li></ul></div></details>
      </div>
      ${danger}
      <p class="iaf-hint iaf-c">As respostas da IA podem conter erros. Não use para decidir doses nem mudar o tratamento: siga sempre o plano da sua equipe de saúde. Em emergência, ligue 192 (SAMU).</p></div></div>`;
  }

  VIEWS.ia = function () {
    const a = A(); ensureStyle(); if (!a.loaded) { aiLoad(); return `<div class="iaf"><div class="iaf-scr"><div class="iaf-wait" role="status">${spin}<span>Carregando…</span></div></div></div>`; }
    const s = a.step;
    return s === 'done' ? viewDone() : s === 'choose' ? viewChoose() : s === 'account' ? viewAccount() : s === 'key' ? viewKey() : s === 'model' ? viewModel() : s === 'test' ? viewTest() : viewIntro();
  };

  /* ---- navegação da jornada ---- */
  /* nada da configuração antiga (provedor, modelo, endereço, ciência, testes, rascunho) pode sobrar para a próxima */
  const clearAll = () => Object.assign(A(), { busy: '', hasKey: false, saved: false, cfg: null, keyBuf: '', tested: null, models: [], pick: '', alts: [], hist: [], msg: '', ok: false, errCode: '', info: null, justDone: false, model: '', base: '', consent: false, auto: false, suggest: '', keyForce: false, keyOpen: false, loadM: false, provider: RECO, edit: '', showAll: false, resume: false, lastUrl: '', w: { prov: false, keyp: false, model: false } });
  const resetPanel = () => Object.assign(A(), { delAsk: false, cfgOpen: false, advOpen: false, advDraft: null, msgAt: '' });
  const restoreCfg = () => { const a = A(), c = a.cfg; a.edit = ''; a.keyBuf = ''; a.models = []; a.msg = ''; a.errCode = ''; resetPanel(); if (c && a.saved) { a.provider = PV[c.provider] ? c.provider : a.provider; a.base = c.base || ''; a.model = c.model || ''; } TB_AI.draft.del().catch(() => { }); };
  function nav(step, dir, noPush) {
    const a = A(); if (step === a.step) { render(); return; }
    if (dir !== 'bk' && !noPush && a.step) a.hist.push(a.step);
    if (step === 'done' && a.saved) restoreCfg();
    a.step = step; a.anim = dir === 'bk' ? 'bk' : 'fw'; a.msg = ''; a.errCode = ''; a.info = null; a.suggest = ''; resetPanel(); a.justDone = false; if (step !== 'done') a.ok = false;
    saveWiz(); render(); window.scrollTo(0, 0);
    if (step === 'model') loadModelsBg();
  }
  function back() {
    const a = A(), s = a.step;
    if (s === 'intro' || s === 'done') { go('mais'); return; }
    const prev = a.hist.pop(); if (prev) { nav(prev, 'bk', true); return; }
    let p = s === 'model' ? 'test' : ORDER[Math.max(0, ORDER.indexOf(s) - 1)]; if (p === 'account' && !PV[a.provider].keys) p = 'choose';
    nav(a.saved ? 'done' : p, 'bk', true);
  }
  function leave() { const a = A(); if (a.saved) { restoreCfg(); a.step = 'done'; } else a.resume = a.step !== 'intro'; a.hist = []; saveWiz(); go('mais'); }
  window.addEventListener('hashchange', () => {
    const a = A(); if (S.route === 'ia' || !a.loaded || !a.saved) return;
    if (a.step !== 'done') { restoreCfg(); a.step = 'done'; a.hist = []; }
    else if (!a.busy) { resetPanel(); a.msg = ''; a.errCode = ''; a.info = null; a.justDone = false; }
  });
  /* configuração removida por outro caminho (ex.: Apagar tudo, Esqueci o PIN): a tela não pode continuar mostrando chave, rascunho ou ciência antigos */
  window.addEventListener('tb-ai-config', ev => { const d = (ev && ev.detail) || {}, a = A(); if (d.kind !== 'removed' || a.busy || !a.loaded) return; clearAll(); resetPanel(); a.step = 'intro'; a.hist = []; if (S.route === 'ia') render(); });
  document.addEventListener('toggle', e => { if (e.target.classList && e.target.classList.contains('iaf-adv')) A().advOpen = e.target.open; }, true);

  /* ---- ações ---- */
  const done = (ok, msg, code, info) => { const a = A(); a.busy = ''; a.ok = ok; a.msg = msg; a.errCode = ok ? '' : (code || ''); a.info = ok ? null : (info || null); render(); };
  const keepNote = () => A().saved ? ' A configuração anterior foi mantida.' : '';
  const check = (base, provider) => { const be = TB_AI.baseErr(base); return be ? be.msg : (provider === 'custom' && !base) ? 'Informe o endereço da API.' : ''; };
  const copy = async t => { try { await navigator.clipboard.writeText(t); toast('Endereço copiado.'); } catch (e) { toast('Não foi possível copiar. Selecione o endereço e copie.'); } };
  const B = () => window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.Browser;
  let browserHooked = false;
  async function openUrl(url) {
    if (!/^https:\/\//i.test(url)) { toast('Só abro endereços que começam com https://.'); return; }
    A().lastUrl = url; const b = B();
    if (b) {
      if (!browserHooked && b.addListener) { browserHooked = true; b.addListener('browserFinished', () => { if (S.route !== 'ia') return; const a = A(); if (a.step === 'account') { toast('Agora cole a chave que você copiou.'); nav('key'); } else render(); }); }
      await b.open({ url });
    } else window.open(url, '_blank');
  }
  function setProvider(p) {
    const a = A();
    if (a.provider !== p) { a.provider = p; a.models = []; a.pick = ''; a.alts = []; a.base = ''; a.model = ''; a.auto = false; a.msg = ''; a.errCode = ''; a.info = null; a.suggest = ''; if (!a.saved) a.tested = null; a.keyBuf = ''; a.w.keyp = false; a.w.model = false; TB_AI.draft.del().catch(() => { }); }
    a.w.prov = true;
  }
  const takeList = l => { const a = A(); a.models = l.models; a.pick = l.pick; if (!a.model && l.pick) { a.model = l.pick; a.auto = true; } };
  async function loadModelsBg(force) {
    const a = A(); if (a.models.length && !force) return; if (!(a.keyBuf || keyKept()) || check(a.base, a.provider)) return;
    const p = a.provider; a.loadM = true; if (S.route === 'ia') render();
    try { const l = await TB_AI.discover(p, a.base, a.keyBuf || null); if (A().provider === p) takeList(l); } catch (e) { }
    a.loadM = false; if (S.route === 'ia' && a.step === 'model') render();
  }
  /* Valida o formato da chave, confere com o provedor (consulta de modelos: não gera texto nem gasta crédito) e já escolhe o modelo. */
  async function verifyKey(useKept) {
    const a = A(), err = check(a.base, a.provider); if (err) return done(false, err);
    const k = useKept ? null : a.keyBuf, kc = useKept ? { ok: true } : TB_AI.keyCheck(a.provider, k); /* chave guardada: já foi conferida ao salvar e não sai do cofre */
    if (!kc.ok && !(kc.level === 'other' && a.keyForce)) { a.suggest = kc.suggest || ''; return done(false, kc.msg); }
    a.keyForce = false; a.suggest = ''; a.busy = 'verify'; a.msg = ''; a.errCode = ''; a.info = null; render();
    let list = null;
    try { list = await TB_AI.discover(a.provider, a.base, k); }
    catch (x) { const i = TB_AI.explain(x); if (['auth', 'billing', 'net', 'cfg'].includes(i.state)) return done(false, i.what, i.code, i); }
    a.busy = ''; a.w.keyp = true;
    if (list) {
      a.models = list.models; a.pick = list.pick;
      if (!(a.model && list.models.some(m => m.id === a.model && m.compat !== 'bad'))) { if (a.model && a.saved) toast('O modelo anterior não está mais disponível. Escolhi outro.'); a.model = list.pick || ''; a.auto = !!a.model; }
    } else if (!a.model) { a.model = defModel(a.provider); a.auto = !!a.model; }
    nav(a.model ? 'test' : 'model');
  }
  /* depois que o TB_AI.connect gravou com sucesso: só atualiza o estado da tela */
  async function afterSaved() {
    const a = A(); a.hasKey = true; a.cfg = { provider: a.provider, base: a.base, model: a.model, consent: true }; a.saved = true; a.w.model = true; a.edit = ''; a.keyBuf = ''; a.alts = []; a.suggest = '';
    try { await TB_AI.draft.del(); } catch (e) { }
  }
  const grab = () => {
    const a = A(), v = id => { const e = document.getElementById(id); return e ? e.value.trim() : null; };
    const c = document.getElementById('ai-consent'); if (c) a.consent = c.checked;
    const b2 = v('ai-base2'); if (b2 !== null) a.base = b2;
  };
  let dt = null;
  document.addEventListener('input', e => {
    const a = A(), id = e.target.id; if (S.route !== 'ia') return;
    if (id === 'ai-key') { const k = e.target.value.trim(); a.keyBuf = k; const h = document.getElementById('ai-keyhint'); if (h) h.textContent = keyHint() || 'Sem espaços antes ou depois.'; clearTimeout(dt); dt = setTimeout(async () => { try { if (k) await TB_AI.draft.set(k); else await TB_AI.draft.del(); } catch (x) { } }, 500); }
    else if (id === 'ai-base2') { a.base = e.target.value.trim(); clearTimeout(dt); dt = setTimeout(saveWiz, 500); }
  });
  document.addEventListener('change', e => { if (e.target.id === 'ai-consent' && S.route === 'ia') A().consent = e.target.checked; });
  document.addEventListener('click', async e => {
    const el = e.target.closest('[data-act^="ai-"]'); if (!el) return;
    const act = el.dataset.act, a = A(), d = el.dataset;
    if (act === 'ai-noop') return;
    if (a.busy && act !== 'ai-back' && act !== 'ai-exit') return;
    try {
      grab();
      if (act === 'ai-back') { back(); return; }
      if (act === 'ai-exit') { leave(); return; }
      if (act === 'ai-start') { nav('choose'); return; }
      if (act === 'ai-all') { a.showAll = !a.showAll; render(); return; }
      if (act === 'ai-pick') { setProvider(d.p); nav(PV[d.p].keys ? 'account' : 'key'); return; }
      if (act === 'ai-open') { if (d.k) { a.w[d.k] = true; saveWiz(); } await openUrl(d.url); return; }
      if (act === 'ai-skip-acct') { a.w.keyp = true; nav('key'); return; }
      if (act === 'ai-copy') { const t = d.t || (document.getElementById(d.from) || {}).value || ''; if (!t) { toast('Não há endereço para copiar.'); return; } await copy(t); return; }
      if (act === 'ai-browse') { let u = (document.getElementById('ai-url').value || '').trim(); if (u && !/^[a-z]+:\/\//i.test(u)) u = 'https://' + u; await openUrl(u); return; }
      if (act === 'ai-eye') { const i = document.getElementById('ai-key'); if (i) i.type = i.type === 'password' ? 'text' : 'password'; return; }
      if (act === 'ai-paste') {
        let t = ''; try { t = ((await navigator.clipboard.readText()) || '').trim(); } catch (x) { a.keyOpen = true; a.keyBuf = ''; a.msg = 'Não consegui ler a área de transferência. Cole a chave manualmente.'; a.ok = false; a.errCode = ''; render(); setTimeout(() => { const i = document.getElementById('ai-key'); if (i) i.focus(); }, 80); return; }
        if (!t) { toast('A área de transferência está vazia. Copie a chave primeiro.'); return; }
        a.keyBuf = t; a.msg = ''; a.errCode = ''; try { await TB_AI.draft.set(t); } catch (x) { }
        await verifyKey(false); return;
      }
      if (act === 'ai-keygo') {
        if (d.kept === '1') { await verifyKey(true); return; }
        const i = document.getElementById('ai-key'); if (i && i.value.trim()) { a.keyBuf = i.value.trim(); try { await TB_AI.draft.set(a.keyBuf); } catch (x) { } }
        if (!a.keyBuf) { a.keyOpen = true; return done(false, 'Cole a chave para continuar.'); }
        await verifyKey(false); return;
      }
      if (act === 'ai-swp') { const k = a.keyBuf || (document.getElementById('ai-key') || {}).value || ''; setProvider(d.p); a.keyBuf = String(k).trim(); try { if (a.keyBuf) await TB_AI.draft.set(a.keyBuf); } catch (x) { } await verifyKey(false); return; }
      if (act === 'ai-keyforce') { a.keyForce = true; a.suggest = ''; await verifyKey(false); return; }
      if (act === 'ai-mpick') { a.model = d.m; a.auto = false; a.w.model = true; if (!a.saved) a.tested = null; saveWiz(); render(); return; }
      if (act === 'ai-alt') { a.model = d.m; a.auto = false; if (!a.saved) a.tested = null; a.alts = []; a.msg = ''; a.errCode = ''; a.info = null; saveWiz(); render(); return; }
      if (act === 'ai-muse') { const v = (document.getElementById('ai-mname') || {}).value; if (!v || !v.trim()) { toast('Digite o nome do modelo.'); return; } a.model = v.trim(); a.auto = false; a.w.model = true; if (!a.saved) a.tested = null; saveWiz(); render(); return; }
      if (act === 'ai-mgo') { if (!a.model) { toast('Escolha um modelo.'); return; } a.w.model = true; nav('test'); return; }
      if (act === 'ai-models') {
        const err = check(a.base, a.provider); if (err) return done(false, err); if (!(a.keyBuf || keyKept())) return done(false, 'Cole a chave antes de carregar a lista de modelos.');
        a.loadM = true; render(); try { takeList(await TB_AI.discover(a.provider, a.base, a.keyBuf || null)); } catch (x) { a.loadM = false; const i = TB_AI.explain(x); return done(false, i.what, i.code, i); }
        a.loadM = false; render(); return;
      }
      if (act === 'ai-fix') { if (d.s === 'key') { a.edit = 'key'; a.keyBuf = ''; TB_AI.draft.del().catch(() => { }); } nav(d.s); return; }
      if (act === 'ai-edit') { /* da tela de resumo para a etapa escolhida; a configuração em uso só muda quando o teste passar */
        a.edit = d.s === 'key' ? 'key' : d.s === 'model' ? 'model' : 'provider'; a.hist = ['done']; a.keyBuf = ''; a.anim = 'fw';
        if (d.s === 'choose') { a.showAll = false; }
        nav(d.s, 'fw', true); return;
      }
      if (act === 'ai-test') {
        if (!a.consent) return done(false, 'Marque a caixa de ciência sobre o envio de dados para continuar.');
        const err = check(a.base, a.provider); if (err) return done(false, err);
        const useStored = !a.keyBuf && keyKept(); if (!(a.keyBuf || useStored) || !a.model) return done(false, 'Faltam a chave ou o modelo. Volte e confira.');
        a.busy = 'test'; a.msg = ''; a.errCode = ''; a.info = null; render();
        const r = await TB_AI.connect({ provider: a.provider, base: a.base, key: a.keyBuf, useStored, model: a.model, consent: true });
        if (!r.ok) { a.alts = r.alternatives || []; if (!a.saved) a.tested = { ok: false, ts: Date.now(), ms: r.ms, fp: fpOf(a), code: r.err.code }; await saveWiz(); return done(false, r.err.what + keepNote(), r.err.code, r.err); }
        a.tested = passed(r.ms); await afterSaved(); a.busy = ''; a.hist = []; nav('done', 'fw', true); a.justDone = true; render(); return;
      }
      if (act === 'ai-retest' || act === 'ai-adv-save') {
        let nb = a.base, nm = a.model;
        a.msgAt = act === 'ai-adv-save' ? 'adv' : ''; a.delAsk = false; a.justDone = false;
        if (act === 'ai-adv-save') {
          const bs = (document.getElementById('ai-base') || {}).value, ms = (document.getElementById('ai-model') || {}).value;
          nb = (bs || '').trim(); nm = (ms || '').trim(); a.advOpen = true; a.advDraft = { base: nb, model: nm }; const err = check(nb, a.provider); if (err) return done(false, err); if (!nm) return done(false, 'Informe o nome do modelo.'); if (!a.hasKey) return done(false, 'Falta a chave. Use “Alterar configuração” e troque a chave.');
        }
        if (!a.hasKey || !nm) return done(false, 'Falta a chave ou o modelo.');
        if (a.cfg && a.cfg.consent !== true && !a.consent) return done(false, 'Marque a caixa de ciência sobre o envio de dados para continuar.');
        const same = !a.cfg || (a.cfg.model === nm && (a.cfg.base || '') === nb);
        a.busy = 'retest'; a.msg = ''; a.errCode = ''; a.info = null; render();
        const r = await TB_AI.connect({ provider: a.provider, base: nb, useStored: true, model: nm, consent: true });
        if (!r.ok) { if (same) a.tested = { ok: false, ts: Date.now(), ms: r.ms, fp: a.provider + '|' + nm, code: r.err.code }; await saveWiz(); return done(false, r.err.what + (same ? '' : keepNote()), r.err.code, r.err); }
        a.base = nb; a.model = nm; a.cfg = { provider: a.provider, base: nb, model: nm, consent: true }; a.saved = true; a.consent = true; a.tested = passed(r.ms); a.advDraft = null;
        await saveWiz(); return done(true, act === 'ai-adv-save' ? 'Alterações salvas e conexão testada.' : 'A IA respondeu ao teste.');
      }
      if (act === 'ai-cfg') { a.cfgOpen = !a.cfgOpen; a.delAsk = false; render(); return; }
      if (act === 'ai-del-ask') { a.delAsk = true; render(); const c = document.querySelector('[data-act="ai-del-no"]'); if (c) c.focus(); return; }
      if (act === 'ai-del-no') { a.delAsk = false; render(); return; }
      if (act === 'ai-del') {
        if (!a.delAsk) return;
        a.busy = 'del'; render();
        try { await TB_AI.disconnect(); }
        catch (x) { a.delAsk = false; return done(false, (x && x.aiMsg) || 'Não consegui apagar a configuração da IA. Tente de novo.', x && x.code); } /* nada é dado como desconectado se a remoção falhou */
        /* Remoção efetiva: nada da configuração antiga (provedor, modelo, endereço, consentimento, testes, rascunho) pode sobrar para a próxima. */
        clearAll();
        resetPanel(); a.step = 'intro'; a.anim = 'bk'; toast('IA desconectada. A chave e a configuração foram apagadas deste aparelho.'); render(); window.scrollTo(0, 0); return;
      }
    } catch (x) { console.error(x && x.code ? x.code : 'erro'); done(false, 'Algo deu errado. Tente de novo.'); }
  });

  /* ---- estilo (só desta tela). Mesma linguagem do assistente de bolus (src/bolusflow.css), sobre os tokens do GLUXO ---- */
  function ensureStyle() {
    if (document.getElementById('iaf-css')) return; const s = document.createElement('style'); s.id = 'iaf-css';
    s.textContent = `
.iaf{max-width:560px;margin:0 auto}
#view:has(.iaf)>h1.pg{display:none}
#view:has(.iaf) #ia-tag{display:none}
body:has(.iaf-focus) #nav{display:none}
body:has(.iaf-focus){padding-bottom:8px}
.iaf svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:none}
.iaf-scr{display:flex;flex-direction:column;min-height:72vh}
.iaf-scr.fw{animation:iafIn .2s ease both}.iaf-scr.bk{animation:iafBk .2s ease both}
@keyframes iafIn{from{opacity:0;transform:translateX(14px)}to{opacity:1;transform:none}}
@keyframes iafBk{from{opacity:0;transform:translateX(-14px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.iaf-scr.fw,.iaf-scr.bk{animation:none}}
.iaf-hd{display:flex;align-items:center;gap:12px;padding:4px 0 10px}
.iaf-ic{width:44px;height:44px;border-radius:14px;border:1px solid var(--line);background:var(--s1);color:var(--fg);display:grid;place-items:center;flex:none;cursor:pointer}
.iaf-pg{flex:1;height:4px;border-radius:4px;background:var(--line);overflow:hidden}.iaf-pg i{display:block;height:100%;background:var(--brand);border-radius:4px;transition:width .2s ease}
.iaf-st{display:flex;justify-content:space-between;gap:10px;margin:0 2px 16px;font-size:12.5px;color:var(--mut)}.iaf-st b{font-weight:650;color:var(--fg)}
.iaf-t0{margin:0;font:500 20px var(--f-display);letter-spacing:-.02em}
.iaf-t1{font-family:var(--f-display);font-weight:500;font-size:24px;line-height:1.2;letter-spacing:-.02em;margin:0 2px 8px}
.iaf-p{margin:0 2px 14px;color:var(--mut);font-size:15px}
.iaf-hint{margin:10px 2px 0;font-size:12.5px;line-height:1.45;color:var(--mut2)}
.iaf-c{text-align:center}.iaf-stack{display:flex;flex-direction:column;gap:12px;padding-bottom:12px}
.iaf-cap{margin:18px 4px 2px;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--mut2)}.iaf-gd{margin:0 4px 8px}
.iaf-lk{background:none;border:0;padding:10px 6px;min-height:44px;font:inherit;font-size:14px;font-weight:650;color:var(--brand-t);display:inline-flex;align-items:center;gap:6px;cursor:pointer}.iaf-lk.warn{color:var(--red-l,var(--red-t))}.iaf-lk:disabled{opacity:.5}
.iaf-two{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 8px}.iaf-two .btn{flex:1 1 auto;display:inline-flex;align-items:center;justify-content:center;gap:6px}
.iaf-cta{position:sticky;bottom:0;margin-top:auto;padding:14px 0 calc(12px + env(safe-area-inset-bottom,0px));background:linear-gradient(to top,var(--bg) 72%,transparent);z-index:2}
.iaf-cta:empty{display:none}
.iaf-go{width:100%;min-height:54px;font-size:16px;border-radius:16px;display:inline-flex;align-items:center;justify-content:center;gap:8px}
.iaf-hero{padding:18px 2px 8px}.iaf-mark{width:52px;height:52px;border-radius:18px;display:grid;place-items:center;background:color-mix(in srgb,var(--brand) 14%,var(--s1));color:var(--brand);margin-bottom:18px}.iaf-mark svg{width:26px;height:26px}
.iaf-h{font-family:var(--f-display);font-weight:500;font-size:28px;line-height:1.15;letter-spacing:-.025em;margin:0 0 12px}
.iaf-resume{margin:0 0 14px;border:1px solid var(--brand);border-radius:12px;padding:10px 12px;font-size:13.5px;background:var(--low-bg)}.iaf-resume.ok{border-color:var(--good-bd);background:var(--good-bg);color:var(--good)}
.iaf-logo{width:40px;height:40px;border-radius:12px;color:#fff;font:700 13px var(--f-display);display:inline-flex;align-items:center;justify-content:center;flex:none}
.iaf-t{display:inline-block;font:600 11.5px var(--f-mono);padding:2px 8px;border-radius:99px;border:1px solid var(--line);white-space:nowrap}
.iaf-t.free,.iaf-t.lim{color:var(--good);border-color:var(--good-bd)}.iaf-t.free{background:var(--good-bg)}.iaf-t.paid,.iaf-t.unk{color:var(--mut)}.iaf-t.cred{color:var(--red-t);border-color:var(--low-bd);background:var(--low-bg)}
.iaf-rec{display:inline-block;font:600 11px var(--f-mono);color:#fff;background:var(--brand);padding:2px 8px;border-radius:99px}
.iaf-reco{border:1px solid color-mix(in srgb,var(--brand) 55%,var(--line));border-radius:18px;background:var(--s1);padding:16px}
.iaf-rh{display:flex;align-items:center;gap:12px}.iaf-rh b{font-size:17px}.iaf-rh div div{display:flex;gap:6px;flex-wrap:wrap;margin-top:4px}
.iaf-rp{margin:12px 0 8px;font-size:14.5px;color:var(--mut)}
.iaf-ck{list-style:none;margin:0 0 10px;padding:0;display:flex;flex-direction:column;gap:6px;font-size:14px}.iaf-ck li{display:flex;align-items:center;gap:8px}.iaf-ck svg{width:18px;height:18px;color:var(--good)}
.iaf-lim{margin:0;font-size:12.5px;line-height:1.4;color:var(--mut2)}
.iaf-list{display:flex;flex-direction:column;gap:10px}
.iaf-opt{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:16px;border:1px solid var(--line);background:var(--s1);color:var(--fg);text-align:left;cursor:pointer;font:inherit}.iaf-opt:active,.iaf-row:active{transform:scale(.985)}
.iaf-ot{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}.iaf-ot b{font-size:15.5px;margin-right:6px}.iaf-ot small{font-size:12.5px;color:var(--mut)}.iaf-ot .iaf-lim{color:var(--mut2)}
.iaf-opt>svg,.iaf-row>svg{color:var(--mut2)}
.iaf-ol{list-style:none;margin:0 0 6px;padding:0;display:flex;flex-direction:column;gap:10px}.iaf-ol li{display:flex;align-items:center;gap:12px;font-size:15px}
.iaf-ol i{width:26px;height:26px;border-radius:50%;border:1px solid var(--brand);color:var(--brand-t);display:inline-flex;align-items:center;justify-content:center;font:700 12px var(--f-mono);font-style:normal;flex:none}
.iaf-ul{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:8px;font-size:13.5px;color:var(--mut)}
.iaf-more{margin-top:10px}.iaf-more summary{min-height:44px;display:flex;align-items:center;font-weight:650;font-size:14px;color:var(--brand-t);cursor:pointer}
.iaf-note{margin:12px 0 0;padding:10px 12px;border:1px solid var(--warn-bd);border-radius:12px;background:var(--warn-bg);font-size:13px}
.iaf-keyc{display:flex;align-items:center;gap:12px;padding:14px;border:1px solid var(--good-bd);border-radius:16px;background:var(--s1)}.iaf-kic{width:40px;height:40px;border-radius:12px;background:var(--good-bg);color:var(--good);display:grid;place-items:center;flex:none}
.iaf-keyc b{display:block;font-size:15px}.iaf-keyc code{font:500 13px var(--f-mono);color:var(--mut)}
.iaf-keyrow{display:flex;gap:8px}.iaf-keyrow .in{flex:1;min-width:0}
.iaf-wait{display:flex;align-items:center;gap:12px;padding:14px;border:1px solid var(--line);border-radius:14px;background:var(--s1);font-size:14px;color:var(--mut)}
.iaf-msg{margin:12px 2px 0;font-size:13.5px}.iaf-msg.bad{color:var(--red-t)}.iaf-msg.ok{color:var(--good)}
.iaf-m{width:100%;text-align:left;border:1px solid var(--line);border-radius:16px;background:var(--s1);color:var(--fg);padding:12px 14px;cursor:pointer;font:inherit;display:flex;flex-direction:column;gap:4px}.iaf-m.on{border-color:var(--brand);box-shadow:0 0 0 1px var(--brand) inset}.iaf-m small{color:var(--mut);font-size:12.5px}
.iaf-m.sm{flex-direction:row;align-items:center;justify-content:space-between;gap:8px;padding:9px 12px;font-size:13px;overflow-wrap:anywhere}
.iaf-mh,.iaf-mi{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.iaf-c2{font:600 11.5px var(--f-mono);color:var(--mut)}.iaf-c2.ok{color:var(--good)}
.iaf-sum{border:1px solid var(--line);border-radius:16px;background:var(--s1);padding:14px}.iaf-sr{display:flex;align-items:center;gap:12px}.iaf-sr small{display:block;color:var(--mut);font-size:13px;overflow-wrap:anywhere}
.iaf-chk{display:flex;gap:12px;align-items:flex-start;margin:16px 2px 0;font-size:14px}.iaf-chk input{width:22px;height:22px;margin-top:1px;flex:none}
.iaf-panel .iaf-scr{min-height:0}
.iaf-card{border:1px solid var(--line);border-radius:20px;background:var(--s1);overflow:hidden}
.iaf-conn{--st:var(--mut);display:flex;align-items:center;gap:16px;padding:18px 16px;background:linear-gradient(135deg,color-mix(in srgb,var(--st) 13%,transparent),transparent 70%)}
.iaf-conn.ok{--st:var(--good-fill)}.iaf-conn.bad{--st:var(--red)}.iaf-conn.wait{--st:#e0a21e}
.iaf-conn i{width:18px;height:18px;margin:4px 4px 0;align-self:flex-start;flex:none;background:var(--st);border-radius:0 50% 50% 50%;transform:rotate(45deg);box-shadow:0 0 0 5px color-mix(in srgb,var(--st) 18%,transparent)}
.iaf-conn.chk i{animation:iafPulse 1s ease-in-out infinite alternate}
@keyframes iafPulse{to{opacity:.35}}
@media (prefers-reduced-motion:reduce){.iaf-conn.chk i{animation:none}}
.iaf-conn b{display:block;font:500 17px/1.3 var(--f-display);letter-spacing:-.015em}.iaf-conn small{display:block;color:var(--mut);font-size:12.5px;margin-top:3px}
.iaf-dl{margin:0;padding:0 16px;border-top:1px solid var(--line)}.iaf-dl div{display:flex;justify-content:space-between;align-items:baseline;gap:16px;padding:12px 0}.iaf-dl div+div{border-top:1px solid var(--line)}
.iaf-dl dt{color:var(--mut);font-size:13.5px}.iaf-dl dd{margin:0;min-width:0;text-align:right;font-weight:700;font-size:14.5px;overflow-wrap:anywhere}
.iaf-act{padding:4px 16px 16px}.iaf-act .btn{min-height:50px;border-radius:16px}
.iaf-menu{margin-top:14px;border-top:1px solid var(--line)}
.iaf-row{display:flex;width:100%;align-items:center;justify-content:space-between;gap:10px;min-height:58px;background:none;border:0;border-bottom:1px solid var(--line);color:var(--fg);font:inherit;padding:8px 4px;text-align:left;cursor:pointer}.iaf-row span{display:flex;flex-direction:column;min-width:0}.iaf-row b{font-size:15px}.iaf-row small{color:var(--mut);font-size:12.5px}.iaf-row:disabled{opacity:.5;cursor:default}
.iaf-row>svg{transition:transform .15s ease}.iaf-row[aria-expanded="true"]>svg,.iaf-adv[open]>summary>svg{transform:rotate(90deg)}
.iaf-sw{padding:0 0 10px 14px;border-bottom:1px solid var(--line)}.iaf-sw[hidden]{display:none}.iaf-sw .iaf-row{min-height:52px}
.iaf-adv>summary{list-style:none}.iaf-adv>summary::-webkit-details-marker{display:none}.iaf-adv>.iaf-stack{padding:4px 4px 14px;border-bottom:1px solid var(--line)}
.iaf-h3{margin:12px 0 0;font-size:14px;font-weight:700}
.iaf-off{width:100%;margin-top:18px;background:transparent}
.iaf-confirm{margin-top:18px;padding:14px;border:1px solid var(--low-bd);border-radius:16px;background:var(--low-bg)}.iaf-confirm p{margin:6px 0 12px;font-size:13.5px;color:var(--mut)}`;
    document.head.appendChild(s);
  }
}
