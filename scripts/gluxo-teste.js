#!/usr/bin/env node
/* Infraestrutura do APK de TESTE do GLUXO (só roda no workflow da branch gluxo-testes; nada aqui muda funcionalidades do app).
   Garante que o APK de teste tenha identidade Android própria e possa ser instalado ao lado do GLUXO oficial.
   Todas as alterações acontecem só na cópia de trabalho do runner (capacitor.config.json, www/, android/, assets/); nada é commitado.

   Uso: node scripts/gluxo-teste.js <comando> [argumentos]
     identidade            troca appId/appName no capacitor.config.json (antes de gerar o projeto Android)
     icone                 troca o fundo do ícone por âmbar para o app de teste ser reconhecível na tela inicial
     bundle                isola os retornos por link (OAuth do Google, pagamento) no bundle web em www/
     manifesto             isola o esquema de link do manifesto Android
     versao                versionName do APK de teste (ex.: 0.49.0-teste.12+ab12cd3)
     verificar-projeto     confere Gradle, namespace, manifesto e código Java antes de compilar
     verificar-apk <txt>   confere a saída do "aapt dump badging" do APK compilado
     info <arquivo>        grava o resumo da compilação (commit, branch, versão, identificadores) */
const fs = require('fs'), path = require('path'), cp = require('child_process');
const root = path.join(__dirname, '..');
const P = (...a) => path.join(root, ...a);
const OFICIAL = 'app.tiabete.glicose', TESTE = OFICIAL + '.teste', NOME_TESTE = 'GLUXO TESTE', NOME_OFICIAL = 'GLUXO';
const falha = m => { console.error('::error::' + m); process.exit(1); };
const ok = m => console.log('✔ ' + m);
const ler = f => { if (!fs.existsSync(f)) falha('Arquivo não encontrado: ' + path.relative(root, f)); return fs.readFileSync(f, 'utf8'); };
const sh = c => { try { return cp.execSync(c, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (e) { return ''; } };
const pkg = () => JSON.parse(ler(P('package.json')));
const tag = () => {
  const run = process.env.GITHUB_RUN_NUMBER || '0', sha = (process.env.GITHUB_SHA || sh('git rev-parse HEAD') || 'local').slice(0, 7);
  return { run, sha, versionName: `${pkg().version}-teste.${run}+${sha}`, versionCode: parseInt(run, 10) || 1 };
};
const grade = () => ler(P('android', 'app', 'build.gradle'));
const manifestoF = () => P('android', 'app', 'src', 'main', 'AndroidManifest.xml');

/* Plugin de autorização Google do APK de TESTE (AuthorizationClient). Gravado só aqui: o projeto Android do oficial não o recebe. */
const AUTH_DEPS = ['com.google.android.gms:play-services-auth:22.0.0', 'androidx.credentials:credentials:1.5.0', 'androidx.credentials:credentials-play-services-auth:1.5.0', 'com.google.android.libraries.identity.googleid:googleid:1.1.1'];
const AUTH_JAVA = `package app.tiabete.glicose.teste;

import android.accounts.Account;
import android.app.Activity;
import android.os.CancellationSignal;
import androidx.core.content.ContextCompat;
import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.NoCredentialException;
import com.google.android.libraries.identity.googleid.GetGoogleIdOption;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.ClearTokenRequest;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.auth.api.identity.RevokeAccessRequest;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.Scope;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

@CapacitorPlugin(name = "TbGoogleAuth")
public class TbGoogleAuthPlugin extends Plugin {
    private ActivityResultLauncher<IntentSenderRequest> launcher;
    private PluginCall pending;
    private String lastToken;
    /* Cliente OAuth "Aplicativo da Web" do mesmo projeto: vira o "aud" do ID token que o servidor valida. */
    private static final String WEB_CLIENT_ID = "__WEB_CLIENT_ID__";

    private static List<Scope> scopes() {
        return Arrays.asList(new Scope("https://www.googleapis.com/auth/drive.file"), new Scope("openid"), new Scope("email"), new Scope("profile"));
    }

    @Override
    public void load() {
        launcher = getActivity().registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), result -> {
            PluginCall call = pending;
            pending = null;
            if (call == null) return;
            if (result.getData() == null) { call.reject("Login cancelado.", "cancelled"); return; }
            try { deliver(call, Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(result.getData())); }
            catch (ApiException e) { fail(call, e); }
        });
    }

    @PluginMethod
    public void authorize(final PluginCall call) {
        if (Boolean.TRUE.equals(call.getBoolean("force", false)) && lastToken != null) {
            String old = lastToken;
            lastToken = null;
            Identity.getAuthorizationClient(getActivity()).clearToken(ClearTokenRequest.builder().setToken(old).build())
                .addOnCompleteListener(task -> request(call));
        } else request(call);
    }

    private void request(final PluginCall call) {
        final boolean interactive = Boolean.TRUE.equals(call.getBoolean("interactive", false));
        AuthorizationRequest req = AuthorizationRequest.builder().setRequestedScopes(scopes()).build();
        Identity.getAuthorizationClient(getActivity()).authorize(req)
            .addOnSuccessListener(result -> {
                if (!result.hasResolution()) { deliver(call, result); return; }
                if (!interactive) { call.reject("Autorização necessária.", "needs_reauth"); return; }
                if (pending != null) { call.reject("Login em andamento.", "busy"); return; }
                pending = call;
                try { launcher.launch(new IntentSenderRequest.Builder(result.getPendingIntent().getIntentSender()).build()); }
                catch (Exception e) { pending = null; call.reject("Não foi possível abrir o login do Google.", "drv_auth"); }
            })
            .addOnFailureListener(e -> fail(call, e));
    }

    private void deliver(PluginCall call, AuthorizationResult result) {
        String token = result.getAccessToken();
        if (token == null) { call.reject("O Google não entregou o token.", "drv_auth"); return; }
        lastToken = token;
        JSObject o = new JSObject();
        o.put("accessToken", token);
        JSArray granted = new JSArray();
        for (String s : result.getGrantedScopes()) granted.put(s);
        o.put("scopes", granted);
        call.resolve(o);
    }

    private void fail(PluginCall call, Exception e) {
        int code = e instanceof ApiException ? ((ApiException) e).getStatusCode() : -1;
        String kind = code == 16 ? "cancelled" : code == 7 ? "network" : code == 10 ? "config" : "drv_auth";
        call.reject("código " + code, kind);
    }

    /* Identidade da conta (ID token) pelo Credential Manager. Primeiro a conta já autorizada; se não houver, o seletor "Fazer login com o Google". */
    @PluginMethod
    public void idToken(final PluginCall call) {
        GetGoogleIdOption known = new GetGoogleIdOption.Builder().setFilterByAuthorizedAccounts(true).setServerClientId(WEB_CLIENT_ID).setAutoSelectEnabled(true).setNonce(UUID.randomUUID().toString()).build();
        credential(call, new GetCredentialRequest.Builder().addCredentialOption(known).build(), true);
    }

    private void credential(final PluginCall call, GetCredentialRequest req, final boolean firstTry) {
        CredentialManager.create(getContext()).getCredentialAsync(getActivity(), req, new CancellationSignal(), ContextCompat.getMainExecutor(getContext()),
            new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                @Override
                public void onResult(GetCredentialResponse response) {
                    Credential c = response.getCredential();
                    if (!(c instanceof CustomCredential) || !GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(c.getType())) { call.reject("Credencial inesperada.", "drv_auth"); return; }
                    try {
                        JSObject o = new JSObject();
                        o.put("idToken", GoogleIdTokenCredential.createFrom(((CustomCredential) c).getData()).getIdToken());
                        call.resolve(o);
                    } catch (Exception e) { call.reject("Resposta do Google ilegível.", "drv_auth"); }
                }

                @Override
                public void onError(GetCredentialException e) {
                    if (firstTry && e instanceof NoCredentialException) {
                        GetSignInWithGoogleOption button = new GetSignInWithGoogleOption.Builder(WEB_CLIENT_ID).setNonce(UUID.randomUUID().toString()).build();
                        credential(call, new GetCredentialRequest.Builder().addCredentialOption(button).build(), false);
                        return;
                    }
                    call.reject(e.getType(), e instanceof GetCredentialCancellationException ? "cancelled" : "config");
                }
            });
    }

    @PluginMethod
    public void clearIdentity(final PluginCall call) {
        CredentialManager.create(getContext()).clearCredentialStateAsync(new ClearCredentialStateRequest(), new CancellationSignal(), ContextCompat.getMainExecutor(getContext()),
            new CredentialManagerCallback<Void, ClearCredentialException>() {
                @Override
                public void onResult(Void v) { call.resolve(); }

                @Override
                public void onError(ClearCredentialException e) { call.reject(e.getType(), "drv_auth"); }
            });
    }

    @PluginMethod
    public void revoke(final PluginCall call) {
        String email = call.getString("email");
        if (email == null || email.isEmpty()) { call.reject("Conta não informada.", "drv_auth"); return; }
        lastToken = null;
        RevokeAccessRequest req = RevokeAccessRequest.builder().setAccount(new Account(email, "com.google")).setScopes(scopes()).build();
        Identity.getAuthorizationClient(getActivity()).revokeAccess(req)
            .addOnSuccessListener(v -> call.resolve())
            .addOnFailureListener(e -> fail(call, e));
    }
}
`;

const cmds = {
  autorizacao() {
    const g = P('android', 'app', 'build.gradle'); let t = grade();
    const falta = AUTH_DEPS.filter(d => !t.includes(d));
    if (falta.length) { if (!/dependencies\s*\{/.test(t)) falha('Bloco dependencies não encontrado no Gradle.'); t = t.replace(/dependencies\s*\{/, `dependencies {\n${falta.map(d => `    implementation "${d}"`).join('\n')}`); fs.writeFileSync(g, t); }
    const web = (/^GOOGLE_WEB_CLIENT_ID\s*=\s*"([0-9a-z.-]+\.apps\.googleusercontent\.com)"/m.exec(ler(P('worker', 'wrangler.toml'))) || [])[1];
    if (!web) falha('GOOGLE_WEB_CLIENT_ID não encontrado em worker/wrangler.toml.');
    /* play-services-auth 22 exige Android 7 (API 24). Vale só para o APK de teste; o oficial continua com o mínimo do Capacitor. */
    const v = P('android', 'variables.gradle'), vt = ler(v);
    if (!/minSdkVersion\s*=\s*\d+/.test(vt)) falha('minSdkVersion não encontrado em variables.gradle.');
    fs.writeFileSync(v, vt.replace(/minSdkVersion\s*=\s*(\d+)/, (m, n) => 'minSdkVersion = ' + Math.max(24, +n)));
    const dir = P('android', 'app', 'src', 'main', 'java', ...TESTE.split('.')), main = path.join(dir, 'MainActivity.java');
    let j = ler(main);
    if (!j.includes('registerPlugin(TbGoogleAuthPlugin.class)')) {
      if (!/super\.onCreate\(savedInstanceState\);/.test(j)) falha('onCreate não encontrado no MainActivity.');
      j = j.replace('super.onCreate(savedInstanceState);', 'registerPlugin(TbGoogleAuthPlugin.class);\n        super.onCreate(savedInstanceState);'); fs.writeFileSync(main, j);
    }
    fs.writeFileSync(path.join(dir, 'TbGoogleAuthPlugin.java'), AUTH_JAVA.replace('__WEB_CLIENT_ID__', web));
    if (!ler(P('www', 'index.html')).includes('window.TB_GNATIVE.connect(')) falha('O bundle não chama a autorização nativa.');
    ok('Autorização Google nativa (AuthorizationClient) adicionada ao APK de teste.');
  },
  identidade() {
    const f = P('capacitor.config.json'), c = JSON.parse(ler(f));
    if (c.appId !== OFICIAL) falha(`capacitor.config.json já não tem o identificador oficial (${c.appId}). Interrompido por segurança.`);
    c.appId = TESTE; c.appName = NOME_TESTE;
    fs.writeFileSync(f, JSON.stringify(c, null, 2) + '\n');
    if (c.appId === OFICIAL) falha('Identificador oficial não pode ser usado no APK de teste.');
    ok(`Identidade Android do teste: ${c.appId} / ${c.appName}`);
  },
  icone() {
    let sharp; try { sharp = require('sharp'); } catch (e) { console.warn('::warning::sharp indisponível; ícone de teste não alterado (o nome e o pacote continuam diferentes).'); return; }
    const f = P('assets', 'icon-background.png');
    const tmp = f + '.tmp';
    return sharp({ create: { width: 1024, height: 1024, channels: 3, background: '#F5A623' } }).png().toFile(tmp).then(() => { fs.renameSync(tmp, f); ok('Fundo do ícone trocado para âmbar (reconhecível na tela inicial).'); });
  },
  bundle() {
    const f = P('www', 'index.html'); let h = ler(f);
    const n = h.split(OFICIAL + ':').length - 1;
    if (!n) falha('Nenhum retorno por link do app oficial encontrado no bundle (esperado pelo menos o do OAuth).');
    h = h.split(OFICIAL + ':').join(TESTE + ':');
    if (h.includes(OFICIAL + ':')) falha('O bundle ainda contém retorno por link do app oficial.');
    fs.writeFileSync(f, h); ok(`Bundle web: ${n} referência(s) a ${OFICIAL}: trocadas por ${TESTE}:`);
  },
  manifesto() {
    const f = manifestoF(); let x = ler(f);
    const n = (x.match(/android:scheme="app\.tiabete\.glicose"/g) || []).length;
    x = x.replace(/android:scheme="app\.tiabete\.glicose"/g, `android:scheme="${TESTE}"`);
    if (/android:scheme="app\.tiabete\.glicose"/.test(x)) falha('Manifesto ainda contém o esquema de link do app oficial.');
    fs.writeFileSync(f, x); ok(`Manifesto: ${n} esquema(s) de link isolado(s) (${TESTE}).`);
  },
  versao() {
    const f = P('android', 'app', 'build.gradle'), t = tag(); let g = ler(f);
    g = g.replace(/versionCode\s+\d+/, 'versionCode ' + t.versionCode).replace(/versionName\s+"[^"]*"/, 'versionName "' + t.versionName + '"');
    fs.writeFileSync(f, g); ok(`versionCode ${t.versionCode} · versionName ${t.versionName}`);
  },
  'verificar-projeto'() {
    const g = grade();
    if (!new RegExp(`applicationId\\s+["']${TESTE.replace(/\./g, '\\.')}["']`).test(g)) falha('applicationId de teste não encontrado no Gradle.');
    if (new RegExp(`applicationId\\s+["']${OFICIAL.replace(/\./g, '\\.')}["']`).test(g)) falha('applicationId OFICIAL encontrado no Gradle do teste.');
    ok('Gradle: applicationId = ' + TESTE);
    const ns = /namespace\s*=?\s*["']([^"']+)["']/.exec(g); if (!ns) falha('namespace não encontrado no Gradle.');
    if (ns[1] !== TESTE) falha(`namespace inesperado (${ns[1]}); esperado ${TESTE}.`);
    ok('Gradle: namespace = ' + ns[1]);
    const vc = /versionCode\s+(\d+)/.exec(g), vn = /versionName\s+"([^"]*)"/.exec(g);
    if (!vc || !vn || !/-teste\./.test(vn[1])) falha('versionName/versionCode de teste não aplicados.');
    ok(`Gradle: versionCode ${vc[1]} · versionName ${vn[1]}`);
    const m = ler(manifestoF());
    if (m.includes(`"${OFICIAL}"`)) falha('Manifesto contém referência direta ao identificador oficial.');
    if (!m.includes(`android:scheme="${TESTE}"`)) falha('Manifesto sem o esquema de link do teste (login Google/pagamento ficariam sem destino).');
    ok('Manifesto: esquema de link isolado, sem o do app oficial.');
    const sv = ler(P('android', 'app', 'src', 'main', 'res', 'values', 'strings.xml'));
    if (!sv.includes(`>${NOME_TESTE}<`)) falha('strings.xml sem o nome "' + NOME_TESTE + '".');
    ok('Nome exibido: ' + NOME_TESTE);
    const bad = [];
    (function walk(d) { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (/\.java$/.test(e.name) && new RegExp(`^package\\s+${OFICIAL.replace(/\./g, '\\.')}\\s*;`, 'm').test(fs.readFileSync(f, 'utf8'))) bad.push(path.relative(root, f)); } })(P('android', 'app', 'src', 'main', 'java'));
    if (bad.length) falha('Código Java ainda no pacote oficial: ' + bad.join(', '));
    ok('Código Java gerado no pacote de teste.');
  },
  'verificar-apk'(arq) {
    const t = ler(path.resolve(arq || ''));
    const pk = /package: name='([^']+)' versionCode='(\d+)' versionName='([^']*)'/.exec(t);
    if (!pk) falha('Não consegui ler o pacote do APK (aapt dump badging).');
    if (pk[1] === OFICIAL) falha('O APK de teste tem o identificador OFICIAL. Descartado.');
    if (pk[1] !== TESTE) falha(`Identificador inesperado no APK: ${pk[1]} (esperado ${TESTE}).`);
    ok(`APK: pacote ${pk[1]} · versionCode ${pk[2]} · versionName ${pk[3]}`);
    const lb = /application-label:'([^']*)'/.exec(t);
    if (!lb || lb[1] !== NOME_TESTE) falha(`Nome do app no APK: "${lb ? lb[1] : '?'}" (esperado "${NOME_TESTE}").`);
    ok('APK: nome exibido ' + lb[1]);
    if (t.includes(`scheme: ${OFICIAL}`) || new RegExp(`data android:scheme.*${OFICIAL.replace(/\./g, '\\.')}(?!\\.)`).test(t)) falha('APK registra o esquema de link do app oficial.');
    ok('APK: sem o esquema de link do app oficial (não disputa links com o GLUXO oficial).');
  },
  info(arq) {
    const t = tag(), g = fs.existsSync(P('android', 'app', 'build.gradle')) ? grade() : '';
    const L = [
      'GLUXO TESTE — resumo da compilação', '',
      'Commit: ' + (process.env.GITHUB_SHA || sh('git rev-parse HEAD')),
      'Branch: ' + (process.env.GITHUB_REF_NAME || sh('git rev-parse --abbrev-ref HEAD')),
      'Branch oficial (apk-oficial) no momento da compilação: ' + (process.env.GLUXO_MAIN_SHA || 'não informado'),
      'Execução (run): ' + t.run + (process.env.GITHUB_SERVER_URL ? ' — ' + process.env.GITHUB_SERVER_URL + '/' + process.env.GITHUB_REPOSITORY + '/actions/runs/' + process.env.GITHUB_RUN_ID : ''),
      'Versão do app (package.json): ' + pkg().version,
      'versionName do APK de teste: ' + t.versionName, 'versionCode do APK de teste: ' + t.versionCode,
      'Identificador Android oficial: ' + OFICIAL, 'Identificador Android de teste: ' + TESTE,
      'Nome exibido: ' + NOME_TESTE + ' (oficial: ' + NOME_OFICIAL + ')',
      'applicationId no Gradle: ' + ((/applicationId\s+["']([^"']+)["']/.exec(g) || [])[1] || 'n/d'),
      'Assinatura: chave de depuração do runner (nunca a chave do GLUXO oficial); instala em paralelo, não atualiza o oficial.',
      'Login Google: nativa do Android (pacote de teste + SHA-1); identidade pelo cliente Web do projeto. Retorno de pagamento por link usa o esquema de teste.'
    ];
    fs.writeFileSync(path.resolve(arq || 'build-info.txt'), L.join('\n') + '\n'); ok('Resumo gravado.');
  }
};
const c = process.argv[2];
if (!cmds[c]) { console.error('Comando inválido. Disponíveis: ' + Object.keys(cmds).join(', ')); process.exit(2); }
Promise.resolve(cmds[c](process.argv[3])).catch(e => falha(String(e && e.message || e)));
