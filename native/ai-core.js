/* GLUXO (APK) · camada de IA com chave própria do usuário.
   Define `window.claude` com a mesma interface usada pelo app web (capacidade "sample"), mas falando direto com o provedor
   escolhido (Claude/Anthropic, OpenAI, Google Gemini, OpenRouter ou outro compatível com OpenAI). Nada passa por servidor do projeto.
   Segurança: a chave fica cifrada (AES-GCM, chave não exportável do WebCrypto) num banco separado do aparelho, fora de backups.
   Só HTTPS. Este arquivo roda ANTES do app (precisa existir quando o app calcula HAS_CLAUDE). */
(function () {
  if (!window.TB_PUBLIC) return;

  /* ---------- cofre local (cifrado) ---------- */
  const SEC = (() => {
    let dbp = null;
    const open = () => dbp || (dbp = new Promise((ok, no) => {
      const r = indexedDB.open('tb-secure', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('k');
      r.onsuccess = () => { const d = r.result; d.onclose = () => { dbp = null; }; d.onversionchange = () => { try { d.close(); } catch (e) { } dbp = null; }; ok(d); }; r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked'));
    }).catch(e => { dbp = null; throw e; }));
    const tx = async (mode, f) => { const db = await open(); return new Promise((ok, no) => { const t = db.transaction('k', mode), q = f(t.objectStore('k')); t.oncomplete = () => ok(q && q.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error('abort')); }); };
    const raw = { get: k => tx('readonly', s => s.get(k)), set: (k, v) => tx('readwrite', s => s.put(v, k)), del: k => tx('readwrite', s => s.delete(k)) };
    /* Uma única chave mestra por vez: chamadas simultâneas na primeira abertura não geram chaves diferentes (a última apagaria a anterior e os itens
       já cifrados, como o login do Google, ficariam ilegíveis). Falha de leitura nunca gera chave nova por cima da existente. */
    let masterP = null;
    function master() {
      return masterP || (masterP = (async () => {
        let k = await raw.get('master');
        if (!k) { k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); k = (await raw.get('master')) || (await raw.set('master', k), k); }
        return k;
      })().catch(e => { masterP = null; throw e; }));
    }
    return {
      async set(name, text) {
        const k = await master(), iv = crypto.getRandomValues(new Uint8Array(12));
        const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(text));
        await raw.set('s:' + name, { iv, ct });
      },
      async get(name) {
        const v = await raw.get('s:' + name); if (!v) return null;
        try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: v.iv }, await master(), v.ct)); } catch (e) { return null; }
      },
      async has(name) { return !!(await raw.get('s:' + name)); },
      async del(name) { await raw.del('s:' + name); },
      /* configurações que não são segredo (provedor, modelo, ID de cliente) */
      async getCfg(name) { try { return (await raw.get('c:' + name)) || null; } catch (e) { return null; } },
      async setCfg(name, v) { await raw.set('c:' + name, v); },
      async delCfg(name) { await raw.del('c:' + name); },
      /* Várias gravações/remoções numa só transação do banco: ou tudo vale, ou nada muda (nunca fica chave de um provedor com modelo de outro). */
      async batch(o) {
        o = o || {}; const enc = {}, names = Object.keys(o.secrets || {}), mk = names.length ? await master() : null;
        for (const n of names) { const iv = crypto.getRandomValues(new Uint8Array(12)); enc[n] = { iv, ct: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, mk, new TextEncoder().encode(o.secrets[n])) }; }
        const db = await open();
        return new Promise((ok, no) => {
          const t = db.transaction('k', 'readwrite'), st = t.objectStore('k');
          names.forEach(n => st.put(enc[n], 's:' + n));
          Object.keys(o.cfgs || {}).forEach(n => st.put(o.cfgs[n], 'c:' + n));
          (o.delSecrets || []).forEach(n => st.delete('s:' + n));
          (o.delCfgs || []).forEach(n => st.delete('c:' + n));
          t.oncomplete = () => ok(true); t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error('abort'));
        });
      },
    };
  })();
  /* Os segredos da IA ("ai-key" e o rascunho "ai-key-draft") só são lidos e gravados aqui dentro. Os demais módulos (Drive, licença, telas) recebem o cofre
     sem acesso a eles: nenhuma tela precisa ler a chave, e nenhuma consegue por esse caminho. */
  const PROT = /^ai-key/, prot = n => PROT.test(String(n)), denied = () => Promise.reject(new Error('protected'));
  window.TB_SECURE = Object.freeze({
    get: n => prot(n) ? Promise.resolve(null) : SEC.get(n),
    has: n => prot(n) ? Promise.resolve(false) : SEC.has(n),
    set: (n, v) => prot(n) ? denied() : SEC.set(n, v),
    del: n => prot(n) ? denied() : SEC.del(n),
    getCfg: n => SEC.getCfg(n), setCfg: (n, v) => SEC.setCfg(n, v), delCfg: n => SEC.delCfg(n),
    batch: o => o && [].concat(Object.keys(o.secrets || {}), o.delSecrets || []).some(prot) ? denied() : SEC.batch(o),
  });

  /* ---------- HTTP (nativo quando possível, para não esbarrar em CORS) ---------- */
  const isHttps = u => /^https:\/\//i.test(u);
  async function http(url, o) {
    o = o || {};
    if (!isHttps(url)) throw { code: 'ai_insecure', aiMsg: 'Por segurança, só são aceitos endereços que começam com https://.' };
    const method = o.method || 'POST', headers = Object.assign({}, o.headers), P = window.Capacitor && window.Capacitor.Plugins, CH = P && P.CapacitorHttp;
    const abort = o.signal ? new Promise((_, no) => { if (o.signal.aborted) no({ code: 'aborted' }); o.signal.addEventListener('abort', () => no({ code: 'aborted' })); }) : null;
    /* limite de tempo opcional (o.timeout, em ms): sem ele a chamada pode ficar pendurada para sempre */
    let tmoId = null, ac = null; const tmo = o.timeout ? new Promise((_, no) => { tmoId = setTimeout(() => { try { ac && ac.abort(); } catch (e) { } no({ code: 'ai_timeout', timeout: true, aiMsg: 'O provedor demorou demais para responder. Tente de novo.' }); }, o.timeout); }) : null;
    const run = (async () => {
      if (CH && CH.request && !o.noNative) {
        const r = await CH.request({ url, method, headers, data: o.body, responseType: o.text ? 'text' : 'json', connectTimeout: Math.min(30000, o.timeout || 30000), readTimeout: o.timeout || 180000 });
        let d = r.data;
        if (!o.text && typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { } }
        if (o.text && d && typeof d === 'object') d = JSON.stringify(d);
        return { status: r.status, data: d };
      }
      const form = /x-www-form-urlencoded/i.test(headers['content-type'] || headers['Content-Type'] || '');
      const fb = o.body == null ? undefined : typeof o.body === 'string' ? o.body : form ? new URLSearchParams(o.body).toString() : JSON.stringify(o.body);
      if (o.timeout && typeof AbortController !== 'undefined') ac = new AbortController(); const r = await fetch(url, { method, headers, body: fb, signal: ac ? ac.signal : o.signal });
      const t = await r.text(); let d = t; if (!o.text) { try { d = JSON.parse(t); } catch (e) { } }
      return { status: r.status, data: d };
    })();
    run.catch(() => { });
    try { return await Promise.race([run].concat(abort ? [abort] : [], tmo ? [tmo] : [])); }
    catch (e) { if (e && (e.code === 'aborted' || e.code === 'ai_timeout' || e.aiMsg)) throw e; throw { code: 'ai_network', net: true, aiMsg: 'Não consegui falar com o provedor de IA. Confira a internet do aparelho e tente de novo.', detail: String(e && (e.message || e.errorMessage) || '').slice(0, 120) }; }
    finally { clearTimeout(tmoId); }
  }
  window.TB_HTTP = http;

  /* ---------- provedores ---------- */
  const PROVIDERS = {
    anthropic: { name: 'Claude (Anthropic)', kind: 'anthropic', base: 'https://api.anthropic.com/v1', model: 'claude-haiku-5-5', hint: 'Chave em console.anthropic.com → API keys. Exige crédito pré-pago.' },
    openai: { name: 'ChatGPT (OpenAI)', kind: 'openai', base: 'https://api.openai.com/v1', model: '', hint: 'Chave em platform.openai.com → API keys. Exige crédito pré-pago.' },
    gemini: { name: 'Google Gemini', kind: 'gemini', base: 'https://generativelanguage.googleapis.com/v1beta', model: '', hint: 'Chave em aistudio.google.com. Cuidado: o plano gratuito pode usar o conteúdo para melhorar produtos do Google; para dados de saúde, prefira o plano pago.' },
    groq: { name: 'Groq', kind: 'openai', base: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b', hint: 'Chave em console.groq.com/keys. Tem plano gratuito com limites (veja os seus em console.groq.com/settings/limits).' },
    mistral: { name: 'Mistral AI', kind: 'openai', base: 'https://api.mistral.ai/v1', model: '', hint: 'Chave em console.mistral.ai/api-keys. O plano gratuito “Experiment” pode usar seus pedidos para treinar modelos da Mistral.' },
    openrouter: { name: 'OpenRouter', kind: 'openai', base: 'https://openrouter.ai/api/v1', model: '', hint: 'Chave em openrouter.ai/keys. Dá acesso a modelos de vários fabricantes.' },
    custom: { name: 'Outro (compatível com OpenAI)', kind: 'openai', base: '', model: '', hint: 'Informe o endereço https:// do serviço e o modelo. Serve para servidores próprios com HTTPS.' },
  };
  window.TB_PROVIDERS = PROVIDERS;

  const scrub = t => String(t || '').replace(/\b(?:sk-|gsk_|AIza)[A-Za-z0-9_\-.*•]{4,}/g, '•••').replace(/[A-Za-z0-9_\-.]{24,}/g, '•••'); // nunca deixar pedaços de chave em mensagens (inclusive chaves mascaradas que o provedor devolve)
  const ERR = {
    notcfg: { code: 'ai_not_configured', aiMsg: 'A IA ainda não está configurada. Abra Mais → Inteligência artificial para ativar.' },
    auth: { code: 'ai_auth', aiMsg: 'O provedor não aceitou a sua chave. Ela pode estar incompleta, ter sido apagada ou ser de outro provedor. Cole a chave de novo em Mais → Inteligência artificial.' },
    rate: { code: 'rate_limited', aiMsg: 'Você atingiu o limite de uso do provedor por agora. Aguarde um pouco e tente de novo.' },
    bill: { code: 'ai_billing', aiMsg: 'A conta no provedor está sem crédito ou sem cobrança ativa. Adicione crédito no site dele ou troque de provedor em Mais → Inteligência artificial.' },
    model: { code: 'ai_model', aiMsg: 'O modelo escolhido não está disponível para a sua chave. Escolha outro em Mais → Inteligência artificial.' },
    busy: { code: 'ai_busy', aiMsg: 'O provedor está sobrecarregado neste momento. Tente de novo em alguns minutos ou troque de modelo.' },
    big: { code: 'prompt_too_large', aiMsg: 'O conteúdo é grande demais para uma única consulta.' },
    capTools: { code: 'ai_capability', aiMsg: 'O modelo escolhido não executa ferramentas, que são necessárias para perguntar sobre os seus registros. Escolha um modelo compatível em Mais → Inteligência artificial.' },
    capImage: { code: 'ai_capability', aiMsg: 'O modelo escolhido não lê imagens. Envie o PDF ou cole o texto do exame, ou escolha um modelo que leia fotos em Mais → Inteligência artificial.' },
    cut: { code: 'ai_truncated', aiMsg: 'A resposta da IA veio cortada por ser longa demais. Tente de novo com menos conteúdo (por exemplo, menos páginas) ou escolha outro modelo.' },
    consent: { code: 'ai_consent', aiMsg: 'Falta a sua ciência sobre o envio de dados ao provedor. Abra Mais → Inteligência artificial, marque a caixa de ciência e toque em “Testar conexão”.' },
    refused: { code: 'refused', aiMsg: 'A IA não quis responder a este pedido. Tente descrever de outro jeito.' },
  };
  /* Erro HTTP do provedor → erro com mensagem simples (aiMsg). Código HTTP e texto do provedor ficam só em "detail" (área técnica). */
  function httpErr(r) {
    const st = r.status, d = r.data, m = d && (d.error && (d.error.message || d.error) || d.message) || '';
    const txt = scrub((typeof m === 'string' ? m : JSON.stringify(m)).slice(0, 200));
    const E = (b, x) => Object.assign({}, b, { detail: (txt ? txt + ' ' : '') + '(HTTP ' + st + ')', status: st }, x || {});
    if (st === 401 || st === 403 || (st === 400 && /api[ _-]?key|invalid.*key|credential|unauthori/i.test(txt))) return E(ERR.auth);
    if (st === 402 || /credit|billing|quota|insufficient|balance/i.test(txt)) return st === 429 && !/credit|billing|insufficient|balance/i.test(txt) ? E(ERR.rate) : E(ERR.bill);
    if (st === 429) return E(ERR.rate);
    if (st >= 500 || /high demand|overloaded|unavailable|try again later/i.test(txt)) return E(ERR.busy);
    if (st === 404 || (st === 400 && /model/i.test(txt) && /not found|does not exist|not supported|unknown|invalid|no access/i.test(txt))) return E(ERR.model);
    if (st === 413) return E(ERR.big);
    return E({ code: 'ai_http', aiMsg: 'O provedor não conseguiu atender este pedido. Tente de novo; se continuar, veja os detalhes técnicos.' });
  }
  /* Explica qualquer erro da camada de IA: o que houve, onde está o problema e o que fazer. `state` agrupa os casos que a tela diferencia. */
  const EXPL = {
    ai_not_configured: ['none', 'No GLUXO', 'Abra Mais → Inteligência artificial e siga os passos.'],
    ai_auth: ['auth', 'Na chave informada', 'Copie a chave inteira de novo no site do provedor, sem espaços, ou crie uma nova.'],
    ai_billing: ['billing', 'No provedor da IA', 'Adicione crédito ou ative a cobrança na conta do provedor. Se preferir, escolha um provedor com plano gratuito.'],
    rate_limited: ['rate', 'No provedor da IA', 'Espere alguns minutos e tente de novo, ou escolha outro modelo.'],
    ai_model: ['model', 'No provedor da IA', 'Escolha outro modelo da lista de recomendados.'],
    ai_busy: ['busy', 'No provedor da IA', 'Tente de novo em alguns minutos ou troque de modelo.'],
    ai_network: ['net', 'Na sua internet', 'Confira a conexão do aparelho e tente de novo.'],
    ai_timeout: ['net', 'Na sua internet ou no provedor', 'Confira a conexão e tente de novo.'],
    ai_insecure: ['cfg', 'Na configuração', 'O endereço precisa começar com https://.'],
    ai_base: ['cfg', 'Na configuração', 'Use só o endereço do serviço. A chave vai no campo da chave.'],
    ai_consent: ['cfg', 'No GLUXO', 'Marque a caixa de ciência em Mais → Inteligência artificial e toque em “Testar conexão”.'],
    ai_incomplete: ['cfg', 'Na configuração', 'Preencha o que falta e tente de novo.'],
    ai_key_shape: ['cfg', 'Na chave informada', 'Copie a chave de novo, inteira.'],
    ai_store: ['gluxo', 'No GLUXO', 'Tente de novo. Se continuar, reinicie o aplicativo.'],
    empty_completion: ['busy', 'No provedor da IA', 'Tente de novo ou troque de modelo.'],
    prompt_too_large: ['other', 'No GLUXO', 'Use menos conteúdo por consulta.'],
    ai_capability: ['model', 'No modelo escolhido', 'Escolha um modelo marcado como compatível com ferramentas e imagens.'],
    ai_truncated: ['other', 'No provedor da IA', 'Use menos conteúdo por consulta ou troque de modelo.'],
    refused: ['other', 'No provedor da IA', 'Descreva o pedido de outro jeito.'],
  };
  function explain(e) {
    const c = (e && e.code) || 'ai_http', x = EXPL[c] || ['other', 'No provedor da IA', 'Tente de novo. Se continuar, abra os detalhes técnicos.'];
    return { code: c, state: x[0], where: x[1], fix: x[2], what: (e && e.aiMsg) || 'Algo deu errado ao falar com a IA.', detail: scrub([c, e && e.detail].filter(Boolean).join(' · ')) };
  }

  /* Endereço efetivo do serviço: o informado ou o padrão do provedor, sem barra no fim (um só lugar para todos os caminhos). */
  const baseOf = (P, base) => String(base || (P && P.base) || '').replace(/\/+$/, '');
  const b64 = blob => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result).split(',')[1]); f.onerror = () => no(f.error); f.readAsDataURL(blob); });
  /* Endereço do serviço: só https e SEM senha, chave ou parâmetros. O endereço fica guardado sem cifra (não é segredo), então uma credencial colocada nele ficaria exposta. */
  function baseErr(base) {
    if (!base) return null;
    if (!isHttps(base)) return { code: 'ai_insecure', msg: 'O endereço precisa começar com https://.' };
    let u; try { u = new URL(base); } catch (e) { return { code: 'ai_base', msg: 'Endereço inválido. Confira e tente de novo.' }; }
    if (u.username || u.password || u.search || u.hash) return { code: 'ai_base', msg: 'O endereço não pode ter senha, chave nem parâmetros (? ou #). Informe só o endereço do serviço; a chave vai no campo próprio.' };
    return null;
  }
  /* Uso interno (inclui a chave). Nada fora deste arquivo recebe este objeto: ver TB_AI.config, que não leva a chave. */
  async function config() {
    const c = await SEC.getCfg('ai'), key = await SEC.get('ai-key');
    if (!c || !key || !c.model) return null;
    const P = PROVIDERS[c.provider]; if (!P) return null;
    const base = baseOf(P, c.base); if (baseErr(base)) return null; /* configuração antiga com credencial no endereço: não é usada */
    return { provider: c.provider, kind: P.kind, base, model: c.model, key, rev: c.rev || 0, caps: c.caps || null, consent: c.consent === true };
  }
  /* Avisa as telas (estado da IA) de que a configuração mudou ou de que o teste real da configuração em uso falhou. */
  function notify(kind, err) { try { window.dispatchEvent(new CustomEvent('tb-ai-config', { detail: { kind, code: err && err.code, aiMsg: err && err.what, detail: err && err.detail } })); } catch (e) { } }

  /* ---------- um turno de conversa, por família de API ---------- */
  const adapters = {
    async anthropic(cfg, st, tools, signal) {
      const body = { model: cfg.model, max_tokens: 8192, messages: st.msgs };
      if (tools.length) body.tools = tools.map(t => ({ name: t.name, description: t.description || '', input_schema: t.inputSchema || { type: 'object', properties: {} } }));
      const r = await http(cfg.base + '/messages', { headers: { 'content-type': 'application/json', 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, body, signal, timeout: cfg.timeout });
      if (r.status >= 300) throw httpErr(r);
      const parts = (r.data && r.data.content) || [], text = parts.filter(p => p.type === 'text').map(p => p.text).join('');
      const calls = parts.filter(p => p.type === 'tool_use'), sr = r.data && r.data.stop_reason;
      st.msgs.push({ role: 'assistant', content: parts });
      return { text, calls: calls.map(c => ({ id: c.id, name: c.name, args: c.input || {} })), done: !calls.length, cut: sr === 'max_tokens', refused: sr === 'refusal' };
    },
    async openai(cfg, st, tools, signal) {
      const body = { model: cfg.model, messages: st.msgs };
      if (tools.length) body.tools = tools.map(t => ({ type: 'function', function: { name: t.name, description: t.description || '', parameters: t.inputSchema || { type: 'object', properties: {} } } }));
      const r = await http(cfg.base + '/chat/completions', { headers: { 'content-type': 'application/json', authorization: 'Bearer ' + cfg.key }, body, signal, timeout: cfg.timeout });
      if (r.status >= 300) throw httpErr(r);
      const ch0 = r.data && r.data.choices && r.data.choices[0], m = ch0 && ch0.message; if (!m) throw { code: 'empty_completion', aiMsg: 'O provedor não devolveu resposta.' };
      st.msgs.push(m);
      const calls = (m.tool_calls || []).map(c => { let a = {}; try { a = JSON.parse(c.function.arguments || '{}'); } catch (e) { } return { id: c.id, name: c.function.name, args: a }; });
      return { text: typeof m.content === 'string' ? m.content : (m.content || []).map(p => p.text || '').join(''), calls, done: !calls.length, cut: ch0.finish_reason === 'length', refused: ch0.finish_reason === 'content_filter' };
    },
    async gemini(cfg, st, tools, signal) {
      const body = { contents: st.msgs };
      /* A API do Gemini recusa o pedido inteiro (400) quando uma função declara parâmetros do tipo objeto com "properties" vazio, e não aceita additionalProperties/$schema: ferramentas sem parâmetros vão sem "parameters". */
      const gs = v => Array.isArray(v) ? v.map(gs) : v && typeof v === 'object' ? Object.keys(v).reduce((o, k) => { if (k !== 'additionalProperties' && k !== '$schema') o[k] = gs(v[k]); return o; }, {}) : v;
      if (tools.length) body.tools = [{ functionDeclarations: tools.map(t => { const s = gs(t.inputSchema || {}), d = { name: t.name, description: t.description || '' }; if (s.properties && Object.keys(s.properties).length) d.parameters = s; return d; }) }];
      const r = await http(cfg.base + '/models/' + encodeURIComponent(cfg.model.replace(/^models\//, '')) + ':generateContent', { headers: { 'content-type': 'application/json', 'x-goog-api-key': cfg.key }, body, signal, timeout: cfg.timeout });
      if (r.status >= 300) throw httpErr(r);
      const cand = r.data && r.data.candidates && r.data.candidates[0], parts = cand && cand.content && cand.content.parts;
      if (!parts) throw { code: 'empty_completion', aiMsg: 'O provedor não devolveu resposta (pode ter bloqueado o conteúdo).' };
      st.msgs.push(cand.content);
      const calls = parts.filter(p => p.functionCall).map((p, i) => ({ id: 'g' + i, name: p.functionCall.name, args: p.functionCall.args || {} }));
      const text = parts.filter(p => p.text && !p.thought).map(p => p.text).join(''), fr = cand.finishReason;
      return { text, calls, done: !calls.length, cut: fr === 'MAX_TOKENS', refused: !text && !calls.length && /^(SAFETY|PROHIBITED_CONTENT|BLOCKLIST|SPII|RECITATION|IMAGE_SAFETY)$/.test(fr || '') };
    },
  };
  const toolResult = {
    anthropic: (c, out) => ({ type: 'tool_result', tool_use_id: c.id, content: out }),
    openai: (c, out) => ({ role: 'tool', tool_call_id: c.id, content: out }),
    gemini: (c, out) => ({ functionResponse: { name: c.name, response: { result: out } } }),
  };

  /* Fotos de exame: antes de sair do aparelho, JPEG e PNG perdem os metadados (localização GPS, modelo do celular, data e hora da foto, miniatura).
     No JPEG só fica a orientação, para a foto não chegar deitada. Se algo não for reconhecido, a imagem segue como estava (nada é ampliado). */
  function exifOrient(t) {
    try {
      const le = t[0] === 0x49; if (!(le || t[0] === 0x4d)) return 0;
      const dv = new DataView(t.buffer, t.byteOffset, t.byteLength), g16 = o => dv.getUint16(o, le), g32 = o => dv.getUint32(o, le);
      if (g16(2) !== 42) return 0; let o = g32(4); const n = g16(o); o += 2;
      for (let i = 0; i < n; i++, o += 12) if (g16(o) === 0x0112) { const v = g16(o + 8); return v >= 2 && v <= 8 ? v : 0; }
    } catch (e) { }
    return 0;
  }
  function cleanJpeg(u) {
    if (u.length < 4 || u[0] !== 0xFF || u[1] !== 0xD8) return u;
    const keep = []; let i = 2, ori = 0;
    while (i + 4 <= u.length) {
      if (u[i] !== 0xFF) return u;
      const m = u[i + 1];
      if (m === 0xFF) { i++; continue; }
      if (m === 0xDA) break; /* início da imagem: o resto é copiado como está */
      if (m === 0xD9) return u;
      const len = (u[i + 2] << 8) | u[i + 3]; if (len < 2 || i + 2 + len > u.length) return u;
      const seg = u.subarray(i, i + 2 + len);
      if (m === 0xFE || (m >= 0xE1 && m <= 0xEF && m !== 0xE2 && m !== 0xEE)) { if (m === 0xE1 && seg[4] === 0x45 && seg[5] === 0x78 && seg[6] === 0x69 && seg[7] === 0x66) ori = exifOrient(seg.subarray(10)) || ori; }
      else keep.push(seg);
      i += 2 + len;
    }
    if (i >= u.length) return u;
    const head = ori ? [Uint8Array.from([0xFF, 0xE1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, ori, 0, 0, 0, 0, 0, 0])] : [];
    const parts = [u.subarray(0, 2)].concat(head, keep, [u.subarray(i)]), out = new Uint8Array(parts.reduce((a, x) => a + x.length, 0)); let o = 0; parts.forEach(x => { out.set(x, o); o += x.length; });
    return out;
  }
  function cleanPng(u) {
    if (u.length < 16 || u[0] !== 0x89 || u[1] !== 0x50 || u[2] !== 0x4e || u[3] !== 0x47) return u;
    const DROP = ['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME'], parts = [u.subarray(0, 8)]; let i = 8;
    while (i + 12 <= u.length) {
      const len = ((u[i] << 24) | (u[i + 1] << 16) | (u[i + 2] << 8) | u[i + 3]) >>> 0, end = i + 12 + len; if (end > u.length) return u;
      if (!DROP.includes(String.fromCharCode(u[i + 4], u[i + 5], u[i + 6], u[i + 7]))) parts.push(u.subarray(i, end));
      i = end;
    }
    if (i !== u.length) return u;
    const out = new Uint8Array(parts.reduce((a, x) => a + x.length, 0)); let o = 0; parts.forEach(x => { out.set(x, o); o += x.length; }); return out;
  }
  async function cleanImage(b) {
    try {
      const u = new Uint8Array(await b.arrayBuffer()), c = u[0] === 0xFF ? cleanJpeg(u) : u[0] === 0x89 ? cleanPng(u) : u;
      return c === u ? b : new Blob([c], { type: b.type || 'image/jpeg' });
    } catch (e) { return b; }
  }
  async function initialMessages(kind, input, images) {
    const list = typeof input === 'string' ? [{ role: 'user', content: input }] : input.map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content) }));
    const imgs = []; for (const b of images || []) imgs.push({ mime: b.type || 'image/jpeg', data: await b64(await cleanImage(b)) });
    return list.map((m, i) => {
      const last = i === list.length - 1 && m.role === 'user', mine = last ? imgs : [];
      if (kind === 'anthropic') return { role: m.role, content: mine.map(x => ({ type: 'image', source: { type: 'base64', media_type: x.mime, data: x.data } })).concat([{ type: 'text', text: m.content }]) };
      if (kind === 'openai') return { role: m.role, content: mine.length ? [{ type: 'text', text: m.content }].concat(mine.map(x => ({ type: 'image_url', image_url: { url: `data:${x.mime};base64,${x.data}` } }))) : m.content };
      return { role: m.role === 'assistant' ? 'model' : 'user', parts: mine.map(x => ({ inlineData: { mimeType: x.mime, data: x.data } })).concat([{ text: m.content }]) };
    });
  }

  /* Pedido com ferramentas/imagens recusado pelo modelo: o provedor responde 400/404/422 com texto próprio; sem isso viraria "modelo indisponível". */
  function capErr(e, nTools, nImg) {
    if (!e || ![400, 404, 422].includes(e.status) || !['ai_model', 'ai_http'].includes(e.code)) return e;
    const t = String(e.detail || '');
    if (nTools && /tool|function[ _-]?call/i.test(t) && /not support|unsupported|no endpoints|does not support|support tool/i.test(t)) return Object.assign({}, ERR.capTools, { detail: e.detail, status: e.status });
    if (nImg && /image|vision|multimodal|modalit/i.test(t) && /not support|unsupported|no endpoints|does not support|only (accept|support)/i.test(t)) return Object.assign({}, ERR.capImage, { detail: e.detail, status: e.status });
    return e;
  }
  async function run(input, opts, extra) {
    opts = opts || {};
    if (typeof window.TB_GATE === 'function' && !window.TB_GATE('ia')) throw { code: 'premium_required', aiMsg: 'Os recursos de IA fazem parte do plano premium. Seus registros, histórico e exportação continuam gratuitos (Mais → Perfil e configurações → Licença).' };
    const cfg = await config(); if (!cfg) throw ERR.notcfg;
    if (!cfg.consent) throw ERR.consent; /* nada com dados do usuário sai sem a ciência registrada */
    const tools = opts.tools || [], nImg = (opts.images || []).length;
    /* recurso que o provedor informou que o modelo NÃO tem: avisa antes de gastar um pedido (desconhecido nunca bloqueia) */
    if (tools.length && cfg.caps && cfg.caps.tools === false) throw ERR.capTools;
    if (nImg && cfg.caps && cfg.caps.image === false) throw ERR.capImage;
    const st = { msgs: await initialMessages(cfg.kind, extra && extra.json ? (typeof input === 'string' ? input + '\n\nResponda SOMENTE com JSON válido, sem comentários nem texto fora do JSON.' : input) : input, opts.images) };
    let acc = '';
    for (let round = 0; round < 8; round++) {
      if (opts.signal && opts.signal.aborted) throw { code: 'aborted' };
      /* sem nova tentativa automática: repetir um pedido pode gerar nova cobrança; quem decide tentar de novo é o usuário */
      let r; const keep = st.msgs.length;
      try { r = await adapters[cfg.kind](cfg, st, tools, opts.signal); } catch (e) { st.msgs.length = keep; throw capErr(e, tools.length, nImg); }
      if (r.text) { acc = r.text; if (opts.onText) { try { opts.onText({ text: acc, delta: r.text }); } catch (e) { } } }
      if (r.refused && !acc) throw ERR.refused;
      if (r.cut) { if (extra && extra.json) throw ERR.cut; return { text: acc, truncated: true }; } /* resposta cortada: JSON incompleto não é aproveitado; texto e ferramentas pendentes não são executados */
      if (r.done) return { text: acc, truncated: false };
      const outs = [];
      for (const c of r.calls) {
        const t = tools.find(x => x.name === c.name); let out;
        try { out = JSON.stringify(t ? await t.execute(c.args) : { erro: 'ferramenta desconhecida' }); } catch (e) { out = JSON.stringify({ erro: String(e && e.message || e).slice(0, 200) }); }
        if (out.length > 60000) out = out.slice(0, 60000);
        outs.push(toolResult[cfg.kind](c, out));
      }
      if (cfg.kind === 'anthropic') st.msgs.push({ role: 'user', content: outs });
      else if (cfg.kind === 'openai') outs.forEach(o => st.msgs.push(o));
      else st.msgs.push({ role: 'user', parts: outs });
    }
    return { text: acc || '', truncated: true };
  }
  function parseJson(t) {
    t = String(t || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '');
    try { return JSON.parse(t); } catch (e) { }
    const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { } }
    throw { code: 'invalid_json', aiMsg: 'A IA respondeu em formato inesperado. Tente de novo.' };
  }
  const sample = (input, opts) => run(input, opts);
  sample.json = async (input, opts) => parseJson((await run(input, opts, { json: true })).text);
  /* Limites de imagem do que está configurado. O envio é em base64 (+33%): Anthropic aceita até 5 MB e Groq até 4 MB por pedido já codificados, então o arquivo original precisa ser menor.
     Modelo que o provedor informou não ler imagens: sem "images", e as telas oferecem PDF/texto em vez de enviar o que seria recusado. */
  sample.limits = async () => {
    const c = await SEC.getCfg('ai').catch(() => null);
    if (c && c.caps && c.caps.image === false) return {};
    const enc = { anthropic: 5, groq: 4 }[c && c.provider], raw = enc ? Math.floor(enc * 1024 * 1024 * 3 / 4) : 5 * 1024 * 1024;
    return { images: { mediaTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'], maxInputBytes: raw, maxCount: 4 } };
  };
  /* ---------- descoberta e escolha de modelos ----------
     Só é recomendado o que aparece na lista REAL do provedor para a chave do usuário (assim ids antigos nunca viram recomendação).
     Recursos (ferramentas, imagens) e preço vêm do que o provedor informa; quando ele não informa, só famílias documentadas
     preenchem o recurso, e o preço fica desconhecido (null). Nunca se presume "gratuito" pelo nome. */
  const BAD = /embed|moderat|whisper|tts|audio|speech|transcri|realtime|image|imagen|veo|dall|aqa|guard|safeguard|rerank|ocr|orpheus|playai|robotics|computer-use|search|davinci|babbage|instruct-\d|codex|live/i;
  const FAM = [[/gpt-oss/, { tools: true, image: false }], [/^gpt-[45]/, { tools: true, image: true }], [/^claude-/, { tools: true, image: true }], [/^gemini-/, { tools: true, image: true }], [/llama-4/, { tools: true, image: true }]];
  /* Plano gratuito de Gemini, Groq e Mistral: só o que a documentação oficial do provedor cobre vira "Gratuito com limites" (conferido em 30/11/2026).
     Gemini: tabela de preços (coluna Free Tier) → família Flash e Flash-Lite, Gemini 2.5 Pro e Gemma; os Pro 3.x e os modelos de imagem não têm plano gratuito.
     Groq: modelos de texto com limite listado na página de rate limits (gpt-oss 120b/20b e qwen3.8-27b).
     Mistral: plano Experiment cobre os modelos abertos, Ministral e Small; os de "fronteira" (Medium, Large...) são do plano pago Scale.
     Fora da lista o preço continua desconhecido (null): nunca se presume gratuito. */
  const FREE_PLAN = {
    gemini: id => /^gemini-(?:\d+(?:\.\d+)?-)?flash(?:-lite)?(?:-latest|-preview(?:-[\w.-]+)?|-\d{2}-\d{4})?$/.test(id) || id === 'gemini-2.5-pro' || /^gemma-/.test(id),
    groq: id => ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'].includes(id),
    mistral: id => /^(open-mistral|open-mixtral|ministral|mistral-small|magistral-small)/.test(id)
  };
  const freeCovered = (provider, id) => !!(FREE_PLAN[provider] && FREE_PLAN[provider](String(id || '').replace(/^models\//, '')));
  const KEYSHAPE = [['anthropic', /^sk-ant-/], ['openrouter', /^sk-or-/], ['gemini', /^AIza/], ['groq', /^gsk_/], ['openai', /^sk-(?!ant-|or-)/]];
  const pname = k => (PROVIDERS[k] || {}).name || k;
  function keyCheck(provider, key) {
    const k = String(key || '').trim();
    if (!k) return { ok: false, level: 'empty', msg: 'Cole a chave para continuar.' };
    if (/[^\x21-\x7E]/.test(k)) return { ok: false, level: 'space', msg: 'A chave tem espaço, quebra de linha ou caractere estranho. Copie de novo, inteira, sem espaços.' };
    if (k.length < 16) return { ok: false, level: 'short', msg: 'A chave parece incompleta (curta demais). Copie de novo, inteira.' };
    const own = KEYSHAPE.find(x => x[1].test(k));
    if (own && provider !== 'custom' && own[0] !== provider) return { ok: false, level: 'other', suggest: own[0], msg: 'Esta chave parece ser de outro provedor (' + pname(own[0]) + '), não do ' + pname(provider) + '.' };
    const exp = KEYSHAPE.find(x => x[0] === provider);
    if (exp && !exp[1].test(k)) return { ok: true, level: 'warn', msg: 'O formato não é o habitual deste provedor. Se der erro, confira se copiou a chave certa.' };
    return { ok: true, level: 'ok', msg: '' };
  }
  async function fetchList(provider, base, key) {
    const P = PROVIDERS[provider]; base = baseOf(P, base);
    if (key == null) key = await SEC.get('ai-key'); /* sem chave informada: usa a guardada, que não sai deste arquivo */
    const be = baseErr(base); if (be) throw { code: be.code, aiMsg: be.msg };
    if (!P || !base || !key) throw { code: 'ai_incomplete', aiMsg: 'Faltam o endereço ou a chave para consultar os modelos.' };
    let r;
    if (P.kind === 'anthropic') r = await http(base + '/models?limit=100', { method: 'GET', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, timeout: 30000 });
    else if (P.kind === 'gemini') r = await http(base + '/models?pageSize=200', { method: 'GET', headers: { 'x-goog-api-key': key }, timeout: 30000 });
    else r = await http(base + '/models', { method: 'GET', headers: { authorization: 'Bearer ' + key }, timeout: 30000 });
    if (r.status >= 300) throw httpErr(r);
    return r.data || {};
  }
  /* Consulta gratuita (lista de modelos): confere internet, serviço e chave sem gerar texto nem gastar crédito.
     model: true/false só quando a lista é completa e conclusiva; null quando não dá para afirmar (ex.: serviço próprio, lista paginada). */
  async function check(provider, base, key, model) {
    const d = await fetchList(provider, base, key), P = PROVIDERS[provider], more = !!(d.has_more || d.nextPageToken);
    const ids = (P.kind === 'gemini' ? (d.models || []).map(m => m && m.name) : (d.data || []).map(m => m && m.id)).filter(Boolean).map(x => String(x).replace(/^models\//, ''));
    const want = String(model || '').replace(/^models\//, ''); let m = null;
    if (ids.length && want && provider !== 'custom') { if (ids.includes(want)) m = true; else if (!more && !(provider === 'openrouter' && /:/.test(want))) m = false; }
    return { model: m, count: ids.length };
  }
  function rate(provider, m) {
    const fam = (FAM.find(f => f[0].test(m.id)) || [])[1] || {};
    if (m.tools == null && fam.tools != null) m.tools = fam.tools;
    if (m.image == null && fam.image != null) m.image = fam.image;
    m.stable = !/preview|exp(erimental)?(-|$)|beta|alpha/i.test(m.id);
    const v = m.id.match(/(\d+)(?:[.-](\d{1,2})(?!\d))?/), ver = v ? Number(v[1]) + (v[2] ? Number(v[2]) / 100 : 0) : 0;
    const fast = /haiku|flash-lite|nano/i.test(m.id) ? 7 : /flash|mini|small/i.test(m.id) ? 10 : /opus|ultra|\bpro\b|large|max|\d{3}b/i.test(m.id) ? -8 : 0;
    const freeOk = provider !== 'openrouter' || m.free === true; // nunca recomendar sozinho algo que pode cobrar no OpenRouter
    m.compat = m.tools === false ? 'bad' : m.tools === true && m.image === true ? 'ok' : m.tools === true ? 'part' : 'unk';
    m.rec = m.tools === true && m.image !== false && m.stable && freeOk;
    m.fb = m.tools === true && m.stable && freeOk;
    m.score = (m.tools === true ? 40 : 0) + (m.tools === false ? -100 : 0) + (m.image === true ? 30 : 0) + (m.stable ? 20 : 0) + fast + Math.min(ver, 9) * 2 + (/\d{4}-\d{2}-\d{2}|-\d{8}$/.test(m.id) ? -4 : 0) + (m.free === true ? (FREE_PLAN[provider] ? 100 : 25) : 0) + (m.ctx && m.ctx < 16000 ? -10 : 0);
  }
  let lastDisc = null; /* última lista real de modelos lida: de onde vêm os recursos (ferramentas, imagem) do modelo que for salvo */
  /* Recursos do modelo: o que o provedor informou na lista; sem isso, só famílias documentadas. true/false/null (null = não se sabe e nada é bloqueado). */
  function capsFor(provider, base, model) {
    const d = lastDisc && lastDisc.provider === provider && lastDisc.base === base && lastDisc.meta[model], f = (FAM.find(x => x[0].test(model)) || [])[1] || {};
    const t = d && d.tools != null ? d.tools : f.tools != null ? f.tools : null, i = d && d.image != null ? d.image : f.image != null ? f.image : null;
    return t == null && i == null ? null : { tools: t, image: i };
  }
  async function discover(provider, base, key) {
    const P = PROVIDERS[provider], d = await fetchList(provider, base, key), out = [];
    const add = (id, o) => { if (id) out.push(Object.assign({ id, name: id, free: null, tools: null, image: null, ctx: 0 }, o)); };
    if (P.kind === 'gemini') for (const m of d.models || []) { if ((m.supportedGenerationMethods || []).includes('generateContent')) add(String(m.name).replace(/^models\//, ''), { name: m.displayName || '', ctx: m.inputTokenLimit || 0 }); }
    else for (const m of d.data || []) {
      if (!m || !m.id) continue;
      if (provider === 'openrouter') {
        const pr = m.pricing, sp = m.supported_parameters, ar = m.architecture || {}, om = ar.output_modalities, im = ar.input_modalities;
        if (Array.isArray(om) && om.join() !== 'text') continue;
        add(m.id, { name: m.name || '', ctx: m.context_length || 0, free: pr && pr.prompt != null && pr.completion != null ? Number(pr.prompt) === 0 && Number(pr.completion) === 0 : null, tools: Array.isArray(sp) ? sp.includes('tools') : null, image: Array.isArray(im) ? im.includes('image') : null });
      } else if (provider === 'mistral') {
        const c = m.capabilities || {}; if (c.completion_chat === false) continue;
        add(m.id, { name: m.name || '', ctx: m.max_context_length || 0, tools: c.function_calling == null ? null : !!c.function_calling, image: c.vision == null ? null : !!c.vision });
      } else if (provider === 'groq') { if (m.active !== false) add(m.id, { ctx: m.context_window || 0 }); }
      else if (provider === 'openai') { if (/^gpt-/.test(m.id)) add(m.id); }
      else add(m.id, { name: m.display_name || '' });
    }
    const list = provider === 'openrouter' ? out : out.filter(m => !BAD.test(m.id));
    if (FREE_PLAN[provider]) list.forEach(m => { if (freeCovered(provider, m.id)) m.free = true; });
    list.forEach(m => rate(provider, m));
    list.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
    const meta = {}; list.forEach(m => { meta[m.id] = { free: m.free === true, ctx: m.ctx, tools: m.tools, image: m.image }; });
    lastDisc = { provider, base: baseOf(P, base), meta };
    const pick = (list.find(m => m.rec && m.free === true) || list.find(m => m.rec) || list.find(m => m.fb && m.free === true) || list.find(m => m.fb) || {}).id || '';
    return { models: list, pick };
  }
  /* Teste real: um único pedido curto, sem ferramentas. */
  async function testCall(provider, base, key, model) {
    const P = PROVIDERS[provider], cfg = { kind: P.kind, base: baseOf(P, base), model, key, timeout: 45000 };
    if (!cfg.base) throw { code: 'ai_incomplete', aiMsg: 'Informe o endereço do serviço.' };
    const st = { msgs: await initialMessages(P.kind, 'Responda apenas com a palavra: ok', []) };
    const r = await adapters[P.kind](cfg, st, [], null); return r.text || '(sem texto)';
  }
  /* Valida, testa de verdade e só então salva. Chave e configuração entram juntas, numa transação só: se algo falhar, a configuração anterior continua intacta. */
  async function saveConfig(c) {
    await SEC.batch({ secrets: { 'ai-key': c.key }, cfgs: { ai: { provider: c.provider, base: c.base || '', model: c.model, consent: c.consent === true, rev: Date.now(), caps: c.caps || null } }, delSecrets: ['ai-key-draft'] });
  }
  async function connect(o) {
    const t0 = Date.now(), P = PROVIDERS[o.provider], base = String(o.base || '').trim().replace(/\/+$/, ''), model = String(o.model || '').trim();
    let key = String(o.key || '').trim(); if (!key && o.useStored) { try { key = String(await SEC.get('ai-key') || '').trim(); } catch (x) { } } /* chave guardada: lida aqui, nunca entregue à tela */
    const bad = (code, msg) => ({ ok: false, ms: 0, err: explain({ code, aiMsg: msg }) });
    if (!P) return bad('ai_incomplete', 'Escolha um provedor.');
    if (o.consent !== true) return bad('ai_consent', ERR.consent.aiMsg);
    const be = baseErr(base); if (be) return bad(be.code, be.msg);
    if (o.provider === 'custom' && !base) return bad('ai_incomplete', 'Informe o endereço do serviço.');
    if (!key) return bad('ai_incomplete', 'Falta a chave. Cole a chave para continuar.');
    const kc = keyCheck(o.provider, key); if (!kc.ok) return bad('ai_key_shape', kc.msg);
    if (!model) return bad('ai_incomplete', 'Falta escolher o modelo.');
    let same = false; /* teste da própria configuração em uso: não regrava nada */
    try { const cur = await SEC.getCfg('ai'); same = !!(cur && cur.provider === o.provider && (cur.base || '') === base && cur.model === model && (await SEC.get('ai-key')) === key); } catch (x) { }
    try { await testCall(o.provider, base, key, model); }
    catch (x) {
      const err = explain(x); let alternatives = []; if (same) notify('failed', err);
      if (err.state === 'model') { try { alternatives = (await discover(o.provider, base, key)).models.filter(m => m.rec && m.id !== model).slice(0, 4); } catch (y) { } }
      return { ok: false, ms: Date.now() - t0, err, alternatives };
    }
    if (same) { /* configuração já salva sem os recursos do modelo (versões anteriores): completa só isso, sem mudar mais nada */
      try { const cur = await SEC.getCfg('ai'), cp = capsFor(o.provider, baseOf(P, base), model); if (cur && ((!cur.caps && cp) || cur.consent !== true)) await SEC.batch({ cfgs: { ai: Object.assign({}, cur, !cur.caps && cp ? { caps: cp } : {}, { consent: true }) } }); } catch (x) { }
    } else {
      try { await saveConfig({ provider: o.provider, base, key, model, consent: o.consent, caps: capsFor(o.provider, baseOf(P, base), model) }); }
      catch (x) { return { ok: false, ms: Date.now() - t0, err: explain({ code: 'ai_store', aiMsg: 'Não consegui guardar a configuração neste aparelho.', detail: String(x && x.message || x).slice(0, 80) }) }; }
    }
    notify('applied');
    return { ok: true, ms: Date.now() - t0 };
  }
  /* Desconectar: apaga de verdade chave, rascunho de chave, provedor/modelo/endereço/consentimento e o progresso do assistente. */
  async function disconnect() {
    await SEC.batch({ delSecrets: ['ai-key', 'ai-key-draft'], delCfgs: ['ai', 'ai-wiz'] });
    if ((await SEC.has('ai-key')) || (await SEC.getCfg('ai'))) throw { code: 'ai_store', aiMsg: 'Não consegui apagar a configuração da IA neste aparelho. Tente de novo.' };
    lastDisc = null; notify('removed'); return true;
  }
  /* O que as telas podem ver da configuração: nunca a chave. */
  const pubConfig = async () => { const c = await config(); if (!c) return null; const { key, ...pub } = c; return pub; };
  /* Consulta gratuita (lista de modelos) com a chave guardada, sem entregá-la a quem pede. null = IA não configurada. */
  const verify = async () => { const c = await config(); return c ? check(c.provider, c.base, c.key, c.model) : null; };
  const draft = { get: () => SEC.get('ai-key-draft'), set: v => SEC.set('ai-key-draft', v), del: () => SEC.del('ai-key-draft') };
  /* Interface pública. Só o que as telas usam: config (sem a chave), consulta gratuita, descoberta de modelos, conexão/desconexão e utilitários de texto. */
  window.TB_AI = {
    config: pubConfig, verify, draft, scrub, baseErr, keyCheck, discover, connect, disconnect, explain,
  };

  /* ---------- ponte no formato da plataforma ---------- */
  window.claude = {
    use: async name => name === 'sample' ? sample : null, // 'mcp' e 'downloads' não existem no APK
  };
})();
