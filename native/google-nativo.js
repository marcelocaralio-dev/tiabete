/* Autorização Google NATIVA do Android (AuthorizationClient do Google Play services). Só ativa quando o APK traz o plugin TbGoogleAuth,
   que hoje existe apenas no GLUXO TESTE (scripts/gluxo-teste.js autorizacao). No APK oficial o plugin não existe e nada aqui é definido.
   Não há Client ID, redirect URI nem refresh token no app: o Google reconhece o app pelo pacote + SHA-1 da assinatura
   e entrega um token de acesso curto, renovado em silêncio pelo próprio Android. native/drive.js chama estas funções. */
if (window.TB_PUBLIC && window.TB_HTTP && window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.TbGoogleAuth) {
  window.TB_GNATIVE = (() => {
    const plugin = Capacitor.Plugins.TbGoogleAuth;
    const MARCA = 'android-native';   /* guardado em 'g-refresh' só para o app saber que há uma conta conectada; não é um token */
    const DRIVE = 'https://www.googleapis.com/auth/drive.file';
    const E = (code, aiMsg) => ({ code, aiMsg });
    const ERROS = {
      needs_reauth: 'A autorização do Google precisa ser renovada. Toque em “Conectar conta Google”.',
      cancelled: 'Login cancelado.',
      network: 'Sem conexão com o Google. Tente de novo com a internet ligada.',
      config: 'O Google não reconheceu este app (pacote ou assinatura SHA-1 diferentes do cadastrado).',
      busy: 'Já há um login do Google em andamento.',
    };
    const traduz = e => e && e.aiMsg ? e : E((e && ERROS[e.code]) ? e.code : 'drv_auth', (e && ERROS[e.code]) || 'Não foi possível autorizar a conta Google' + (e && e.message ? ' (' + e.message + ')' : '') + '.');
    let flight = null;
    async function pedir(interactive, force) {
      try {
        const r = await plugin.authorize({ interactive, force });
        if (!r || !r.accessToken) throw E('drv_auth', 'O Google não entregou o acesso. Tente de novo.');
        if (!(r.scopes || []).includes(DRIVE)) throw E('drv_auth', 'Permita o acesso ao Google Drive para usar a cópia de segurança.');
        return r.accessToken;
      } catch (e) { throw traduz(e); }
    }
    const guardar = (G, t) => { G.access = t; G.exp = Date.now() + 5 * 60000; };   /* reconsulta o Android a cada 5 min (resposta local) */
    return {
      /* ID token para o servidor (licença, sincronização, exclusão). A identidade precisa ser a MESMA conta que liberou o Drive:
         sem essa conferência, escolher outra conta aqui faria o app agir (inclusive excluir) sobre a conta errada. */
      async idToken(G, SEC) {
        if (G.idToken && Date.now() - (G.idAt || 0) < 45 * 60000) return G.idToken;
        if (!(await SEC.has('g-refresh'))) { G.conn = false; G.idErr = { code: 'not_connected', msg: 'Entre com a sua conta Google.' }; return null; }
        try {
          const ler = t => JSON.parse(atob(String(t).split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
          let r = await plugin.idToken(), pl = ler(r.idToken);
          /* A exclusão de conta exige identidade emitida há menos de 10 min. Se o Android devolver uma guardada, limpa e pede outra. */
          if (Date.now() / 1000 - (+pl.iat || 0) > 300) { try { await plugin.clearIdentity(); } catch (e) { } r = await plugin.idToken(); pl = ler(r.idToken); }
          const conta = String((G.profile && G.profile.email) || '').toLowerCase();
          if (!conta || String(pl.email || '').toLowerCase() !== conta) {
            try { await plugin.clearIdentity(); } catch (e) { }
            G.idErr = { code: 'wrong_account', msg: 'Escolha a mesma conta Google conectada ao Drive.' }; return null;
          }
          G.idToken = r.idToken; G.idAt = Date.now(); G.idErr = null; return G.idToken;
        } catch (e) { const t = traduz(e); G.idErr = { code: t.code, msg: t.aiMsg }; return null; }
      },
      token(G, SEC, force) {
        if (!force && G.access && Date.now() < G.exp) return Promise.resolve(G.access);
        return flight || (flight = (async () => {
          if (!(await SEC.has('g-refresh'))) { G.conn = false; throw E('drv_not_connected', 'Conecte sua conta Google em Mais → Cópia de segurança.'); }
          try { const t = await pedir(false, !!force); guardar(G, t); G.conn = true; return t; }
          catch (e) { if (e.code === 'needs_reauth') { G.conn = false; G.access = null; } throw e; }
        })().finally(() => { flight = null; }));
      },
      async connect(G, SEC, notify) {
        if (G.busy) return;
        G.busy = true; G.msg = ''; render(); notify('changed');
        try {
          const t = await pedir(true, false);
          const r = await window.TB_HTTP('https://www.googleapis.com/oauth2/v3/userinfo', { method: 'GET', headers: { authorization: 'Bearer ' + t }, timeout: 15000 });
          if (!r || r.status >= 300 || !r.data || !r.data.email) throw E('drv_auth', 'Não foi possível identificar a conta Google. Tente de novo.');
          G.profile = { email: String(r.data.email), name: String(r.data.name || '') };
          await SEC.set('g-refresh', MARCA); await SEC.setCfg('g-profile', G.profile);
          guardar(G, t); G.conn = true; toast('Conta Google conectada.');
        } catch (e) { G.msg = e.aiMsg || 'Falha ao conectar.'; }
        G.busy = false; render(); notify(G.conn ? 'connected' : 'changed');
      },
      /* Retira a permissão no Google para este app; o próximo login volta a perguntar a conta. Melhor esforço, com limite de tempo. */
      async revoke(G) {
        try { await plugin.clearIdentity(); } catch (e) { }
        const email = G.profile && G.profile.email; if (!email) return;
        try { await Promise.race([plugin.revoke({ email }), new Promise(ok => setTimeout(ok, 6000))]); } catch (e) { }
      },
    };
  })();
}
