// Ajustes no projeto Android gerado pelo Capacitor: permissão de notificações e sem backup automático do Google (dados de saúde).
const fs = require('fs'), path = require('path');
const f = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
if (!fs.existsSync(f)) { console.error('AndroidManifest.xml não encontrado. Rode "npx cap add android" antes.'); process.exit(1); }
let x = fs.readFileSync(f, 'utf8');
const perms = ['android.permission.POST_NOTIFICATIONS', 'android.permission.RECEIVE_BOOT_COMPLETED', 'android.permission.SCHEDULE_EXACT_ALARM', 'android.permission.USE_BIOMETRIC', 'android.permission.VIBRATE'];
for (const p of perms) if (!x.includes(p)) x = x.replace('</manifest>', `    <uses-permission android:name="${p}" />\n</manifest>`);
/* Retorno do login Google (backup no Drive): o app recebe app.tiabete.glicose:/oauth2redirect */
if (!x.includes('app.tiabete.glicose"')) {
  const filt = '\n            <intent-filter>\n                <action android:name="android.intent.action.VIEW" />\n                <category android:name="android.intent.category.DEFAULT" />\n                <category android:name="android.intent.category.BROWSABLE" />\n                <data android:scheme="app.tiabete.glicose" />\n            </intent-filter>\n        ';
  const i = x.indexOf('</activity>'); if (i > 0) x = x.slice(0, i) + filt.replace(/\s+$/, '\n        ') + x.slice(i); else console.warn('Não achei </activity> no manifesto; login Google não configurado.');
}
/* Receptor que apaga a notificação "medir 2 h depois" se ninguém mediu em 10 minutos */
if (!x.includes('.ExpireReceiver')) x = x.replace('</application>', '    <receiver android:name=".ExpireReceiver" android:exported="false" />\n    </application>');
/* Mudança de fuso horário ou de hora: o plugin de notificações só refaz os alarmes no reinício. Este receptor reaproveita a restauração dele (recalcula o próximo disparo no fuso novo). */
if (!x.includes('.PersistentAlarm')) x = x.replace('</application>', '    <receiver android:name=".PersistentAlarm" android:exported="false">\n        <intent-filter>\n            <action android:name="android.intent.action.BOOT_COMPLETED" />\n            <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />\n            <action android:name="android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED" />\n            <action android:name="android.intent.action.TIMEZONE_CHANGED" />\n            <action android:name="android.intent.action.TIME_SET" />\n        </intent-filter>\n    </receiver>\n    </application>');
  if (!x.includes('.TbTimeReceiver')) x = x.replace('</application>', '    <receiver android:name=".TbTimeReceiver" android:exported="false">\n        <intent-filter>\n            <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />\n            <action android:name="android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED" />\n            <action android:name="android.intent.action.TIMEZONE_CHANGED" />\n            <action android:name="android.intent.action.TIME_SET" />\n        </intent-filter>\n    </receiver>\n    </application>');
if (/android:allowBackup="true"/.test(x)) x = x.replace('android:allowBackup="true"', 'android:allowBackup="false"');
fs.writeFileSync(f, x);
console.log('AndroidManifest.xml ajustado.');

// Número de versão que sobe a cada montagem (o Android só aceita atualizar para um versionCode maior).
const g = path.join(__dirname, '..', 'android', 'app', 'build.gradle');
if (fs.existsSync(g)) {
  const pkg = require('../package.json');
  const code = parseInt(process.env.GITHUB_RUN_NUMBER || '1', 10) || 1;
  let t = fs.readFileSync(g, 'utf8');
  t = t.replace(/versionCode\s+\d+/, 'versionCode ' + code).replace(/versionName\s+"[^"]*"/, 'versionName "' + pkg.version + '"');
  fs.writeFileSync(g, t);
  console.log('versionCode', code, 'versionName', pkg.version);
}

/* Abertura sem flash: o tema de lançamento do Android (que aparece antes de o WebView existir) fica PRETO (#000000), sem a imagem padrão do Capacitor,
   para entrar sem emenda no vídeo de abertura do GLUXO (src/splash.html). Só mexe no estilo "AppTheme.NoActionBarLaunch"; é idempotente e usa apenas
   atributos válidos em qualquer tema. O atributo da tela de abertura do Android 12+ só é acrescentado quando o tema pai é o Theme.SplashScreen. */
(function launchTheme() {
  const f = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'res', 'values', 'styles.xml');
  if (!fs.existsSync(f)) { console.warn('styles.xml não encontrado; tema de lançamento não ajustado.'); return; }
  let t = fs.readFileSync(f, 'utf8');
  const m = /<style\s+name="AppTheme\.NoActionBarLaunch"([^>]*)>([\s\S]*?)<\/style>/.exec(t);
  if (!m) { console.warn('Estilo AppTheme.NoActionBarLaunch não encontrado; tema de lançamento não ajustado.'); return; }
  if (m[2].includes('gluxo-launch-black')) { console.log('Tema de lançamento preto já aplicado.'); return; }
  let inner = m[2].replace(/\s*<item\s+name="android:(?:background|windowBackground|colorBackground)">[^<]*<\/item>/g, '');
  const splashParent = /parent="Theme\.SplashScreen"/.test(m[1]);
  const items = ['    <!-- gluxo-launch-black -->', '    <item name="android:background">@android:color/black</item>', '    <item name="android:windowBackground">@android:color/black</item>', '    <item name="android:colorBackground">@android:color/black</item>']
    .concat(splashParent && !/windowSplashScreenBackground/.test(inner) ? ['    <item name="windowSplashScreenBackground">#000000</item>'] : []);
  const blk = '<style name="AppTheme.NoActionBarLaunch"' + m[1] + '>' + inner.replace(/\s+$/, '') + '\n' + items.join('\n') + '\n    </style>';
  t = t.slice(0, m.index) + blk + t.slice(m.index + m[0].length);
  fs.writeFileSync(f, t); console.log('Tema de lançamento do Android ajustado para preto (#000000).');
})();

/* Barra de status integrada ao GLUXO (edge-to-edge): no tema de execução (AppTheme.NoActionBar, aplicado pelo Capacitor depois da abertura) a barra de status fica
   TRANSPARENTE e o fundo da janela passa a ser o do app (#08070A, tema escuro padrão; o tema ativo é sincronizado em tempo de execução por TbSettings.systemBars).
   Sem isso o Android mostra o cinza padrão do AppCompat atrás/sobre a barra. Não mexe na barra de navegação, no tema de lançamento nem em cores de componentes. Idempotente. */
(function statusBarTheme() {
  const f = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'res', 'values', 'styles.xml');
  if (!fs.existsSync(f)) { console.warn('styles.xml não encontrado; barra de status não ajustada.'); return; }
  let t = fs.readFileSync(f, 'utf8');
  const m = /<style\s+name="AppTheme\.NoActionBar"([^>]*)>([\s\S]*?)<\/style>/.exec(t);
  if (!m) { console.warn('Estilo AppTheme.NoActionBar não encontrado; barra de status não ajustada.'); return; }
  if (m[2].includes('gluxo-statusbar')) { console.log('Barra de status transparente já aplicada.'); return; }
  const inner = m[2].replace(/\s*<item\s+name="android:(?:statusBarColor|windowDrawsSystemBarBackgrounds|windowBackground)">[^<]*<\/item>/g, '');
  const items = ['    <!-- gluxo-statusbar -->', '    <item name="android:statusBarColor">@android:color/transparent</item>',
    '    <item name="android:windowDrawsSystemBarBackgrounds">true</item>', '    <item name="android:windowBackground">#FF08070A</item>'];
  const blk = '<style name="AppTheme.NoActionBar"' + m[1] + '>' + inner.replace(/\s+$/, '') + '\n' + items.join('\n') + '\n    </style>';
  t = t.slice(0, m.index) + blk + t.slice(m.index + m[0].length);
  fs.writeFileSync(f, t); console.log('Barra de status transparente aplicada em AppTheme.NoActionBar.');
})();

// Fontes do app iguais às da versão web: ignora o "tamanho da fonte" do Android dentro do WebView (textZoom 100%).
(function findMain(dir) {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) { findMain(f); continue; }
    if (e.name !== 'MainActivity.java') continue;
    let j = fs.readFileSync(f, 'utf8');
    const pk = (/package\s+([\w.]+)\s*;/.exec(j) || [])[1];
    if (!pk) { console.warn('Pacote do MainActivity não encontrado; plugins nativos não registrados.'); return; }
    writeTimeReceiver(path.dirname(f), pk); writeExpire(path.dirname(f), pk); writeBiometric(path.dirname(f), pk); writeSettings(path.dirname(f), pk); writeDevice(path.dirname(f), pk); writeBackupExport(path.dirname(f), pk); writePersist(path.dirname(f), pk);
    if (!j.includes('setTextZoom') && /extends\s+BridgeActivity\s*\{\s*\}/.test(j)) {
      j = j.replace(/extends\s+BridgeActivity\s*\{\s*\}/, 'extends BridgeActivity {\n    @Override\n    public void onCreate(android.os.Bundle savedInstanceState) {\n        super.onCreate(savedInstanceState);\n        getBridge().getWebView().getSettings().setTextZoom(100);\n        getBridge().getWebView().getSettings().setUseWideViewPort(true);\n        getBridge().getWebView().getSettings().setLoadWithOverviewMode(true);\n    }\n}');
    }
    // Registro explícito do plugin de identificação Android. Além de facilitar a auditoria,
    // mantém o registro verificável pelas proteções estáticas de privacidade do test35.
    if (!j.includes('registerPlugin(TbDevicePlugin.class)')) {
      if (/super\.onCreate\(savedInstanceState\);/.test(j)) j = j.replace('super.onCreate(savedInstanceState);', 'registerPlugin(TbDevicePlugin.class);\n        super.onCreate(savedInstanceState);');
      else console.warn('Não foi possível registrar TbDevicePlugin: onCreate não encontrado.');
    }
    const regs = ['TbExpirePlugin', 'TbBiometricPlugin', 'TbSettingsPlugin', 'BackupExportPlugin', 'GxPersistPlugin'];
    for (const cls of regs) if (!j.includes('registerPlugin(' + cls + '.class)')) {
      if (/super\.onCreate\(savedInstanceState\);/.test(j)) j = j.replace('super.onCreate(savedInstanceState);', 'registerPlugin(' + cls + '.class);\n        super.onCreate(savedInstanceState);');
      else console.warn('Não foi possível registrar ' + cls + ': onCreate não encontrado.');
    }
    /* Reabertura pelo "Recentes" ou recriação da tela devolve o intent antigo: o toque já tratado não pode repetir (ex.: "Já apliquei"). */
    if (!j.includes('GluxoSound.ensure')) j = j.replace('super.onCreate(savedInstanceState);', 'super.onCreate(savedInstanceState);\n        GluxoSound.ensure(this);');
    if (!j.includes('tbIgnoreReplay')) j = j.replace('super.onCreate(savedInstanceState);', 'if (savedInstanceState != null || (getIntent() != null && (getIntent().getFlags() & android.content.Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0)) setIntent(new android.content.Intent(android.content.Intent.ACTION_MAIN)); /* tbIgnoreReplay */\n        super.onCreate(savedInstanceState);');
    fs.writeFileSync(f, j); console.log('Plugins nativos e exportação SAF configurados em', e.name);
  }
})(path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'java'));


function writeTimeReceiver(dir, pk) {
  fs.writeFileSync(path.join(dir, 'TbTimeReceiver.java'), `package ${pk};

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import com.capacitorjs.plugins.localnotifications.LocalNotificationRestoreReceiver;

public class TbTimeReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        try {
            new LocalNotificationRestoreReceiver().onReceive(context, intent);
        } catch (Exception e) {
            android.util.Log.e("GLUXO", "restaurar notificações", e); /* o app arma de novo na próxima abertura */
        }
    }
}
`);
}
/* Repetições (lembretes diários e semanais): depois de cada disparo o plugin reagenda o próximo com alarme que NÃO acorda o aparelho e NÃO atravessa o modo de economia (Doze).
   Aqui o reagendamento passa a usar a mesma forma do primeiro agendamento (acorda e atravessa o Doze). Troca de texto simples e idempotente no código do plugin, antes da compilação. */
function patchLocalNotifications() {
  const f = path.join(__dirname, '..', 'node_modules', '@capacitor', 'local-notifications', 'android', 'src', 'main', 'kotlin', 'com', 'capacitorjs', 'plugins', 'localnotifications', 'TimedNotificationPublisher.kt');
  const fail = m => { throw new Error('Patch obrigatório das notificações não aplicado: ' + m + ' Confira a versão do @capacitor/local-notifications.'); };
  if (!fs.existsSync(f)) fail('TimedNotificationPublisher.kt não encontrado.');
  let k = fs.readFileSync(f, 'utf8'), n = 0;
  const count = t => k.split(t).length - 1;
  const PAIRS = [
    ['alarmManager.setExact(AlarmManager.RTC, trigger, pendingIntent)', 'alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pendingIntent)'],
    ['alarmManager.set(AlarmManager.RTC, trigger, pendingIntent)', 'alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pendingIntent)']
  ];
  for (const [a, b] of PAIRS) {
    if (count(a) === 1 && count(b) === 0) { k = k.replace(a, b); n++; }
    else if (!(count(a) === 0 && count(b) === 1)) fail('código inesperado em "' + a + '".');
  }
  fs.writeFileSync(f, k);
  k = fs.readFileSync(f, 'utf8');
  if (PAIRS.some(([a, b]) => count(a) !== 0 || count(b) !== 1)) fail('o arquivo gravado não contém a alteração.');
  console.log(n ? 'Plugin de notificações: reagendamento das repetições ajustado (' + n + ' troca(s)).' : 'Plugin de notificações: ajuste já presente e conferido.');
}
patchLocalNotifications();
/* Plugin nativo mínimo: agenda e cancela a "expiração" de uma notificação (remove da bandeja após N ms). */
function writeExpire(dir, pk) {
  fs.writeFileSync(path.join(dir, 'ExpireReceiver.java'), `package ${pk};

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class ExpireReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        int id = intent.getIntExtra("nid", -1);
        if (id < 0) return;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(id);
    }
}
`);
  fs.writeFileSync(path.join(dir, 'TbExpirePlugin.java'), `package ${pk};

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "TbExpire")
public class TbExpirePlugin extends Plugin {
    private PendingIntent pending(int id) {
        Intent i = new Intent(getContext(), ExpireReceiver.class);
        i.setAction("${pk}.EXPIRE." + id);
        i.putExtra("nid", id);
        return PendingIntent.getBroadcast(getContext(), id, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    @PluginMethod
    public void schedule(PluginCall call) {
        try {
            int id = Integer.parseInt(call.getString("id"));
            long at = Long.parseLong(call.getString("at"));
            AlarmManager am = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending(id));
            call.resolve();
        } catch (Exception e) {
            call.reject("expire schedule failed");
        }
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        try {
            int id = Integer.parseInt(call.getString("id"));
            AlarmManager am = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
            am.cancel(pending(id));
            call.resolve();
        } catch (Exception e) {
            call.reject("expire cancel failed");
        }
    }
}
`);
  console.log('Plugin TbExpire gravado em', dir);
}

/* Ícone das notificações: a gota oficial do GLUXO (máscara branca sobre transparente, como o Android exige).
   Os PNGs saem de assets/notification/ e a cor de destaque vem de capacitor.config.json (iconColor). */
(function notifIcon() {
  const res = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'res'), src = path.join(__dirname, '..', 'assets', 'notification');
  if (!fs.existsSync(res) || !fs.existsSync(src)) { console.warn('Pasta res ou assets/notification não encontrada; ícone de notificação não instalado.'); return; }
  let n = 0;
  for (const d of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
    const from = path.join(src, 'ic_stat_gluxo-' + d + '.png'); if (!fs.existsSync(from)) continue;
    const dir = path.join(res, 'drawable-' + d); fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(from, path.join(dir, 'ic_stat_gluxo.png')); n++;
  }
  console.log('Ícone de notificação (gota) instalado em', n, 'densidades.');
})();


/* Biometria nativa: AndroidX Biometric (BiometricPrompt). Digital e rosto pelo sistema; o WebView não oferece WebAuthn. */
(function bioGradle() {
  const g = path.join(__dirname, '..', 'android', 'app', 'build.gradle');
  if (!fs.existsSync(g)) return;
  let t = fs.readFileSync(g, 'utf8');
  if (t.includes('androidx.biometric:biometric')) { console.log('Dependência biometric já presente.'); return; }
  if (!/dependencies\s*\{/.test(t)) { console.warn('Bloco dependencies não achado no build.gradle; biometria nativa sem dependência!'); return; }
  t = t.replace(/dependencies\s*\{/, 'dependencies {\n    implementation "androidx.biometric:biometric:1.1.0"');
  fs.writeFileSync(g, t); console.log('Dependência androidx.biometric:biometric:1.1.0 adicionada.');
})();
function writeBiometric(dir, pk) {
  fs.writeFileSync(path.join(dir, 'TbBiometricPlugin.java'), `package ${pk};

import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.provider.Settings;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "TbBiometric")
public class TbBiometricPlugin extends Plugin {
    private static final int WEAK = BiometricManager.Authenticators.BIOMETRIC_WEAK;
    private static final int STRONG = BiometricManager.Authenticators.BIOMETRIC_STRONG;
    private BiometricPrompt prompt;

    private String codeOf(int r) {
        switch (r) {
            case 0: return "ok";
            case 12: return "none_hardware";
            case 1: return "hw_unavailable";
            case 11: return "none_enrolled";
            case 15: return "security_update";
            case -2: return "unsupported";
            default: return "unknown";
        }
    }

    @PluginMethod
    public void status(PluginCall call) {
        try {
            Context c = getContext();
            BiometricManager bm = BiometricManager.from(c);
            int rw = bm.canAuthenticate(WEAK), rs = bm.canAuthenticate(STRONG);
            boolean ok = rw == 0 || rs == 0;
            PackageManager pm = c.getPackageManager();
            KeyguardManager km = (KeyguardManager) c.getSystemService(Context.KEYGUARD_SERVICE);
            JSObject o = new JSObject();
            o.put("available", ok);
            o.put("strong", rs == 0);
            o.put("code", ok ? "ok" : codeOf(rw != 0 ? rw : rs));
            o.put("fingerprint", pm.hasSystemFeature(PackageManager.FEATURE_FINGERPRINT));
            o.put("face", pm.hasSystemFeature("android.hardware.biometrics.face"));
            o.put("iris", pm.hasSystemFeature("android.hardware.biometrics.iris"));
            o.put("deviceSecure", km != null && km.isDeviceSecure());
            call.resolve(o);
        } catch (Exception e) {
            call.reject("status failed", "unknown");
        }
    }

    @PluginMethod
    public void authenticate(final PluginCall call) {
        if (getActivity() == null || !(getActivity() instanceof FragmentActivity)) { call.reject("Sem atividade", "unavailable"); return; }
        final FragmentActivity act = (FragmentActivity) getActivity();
        final String title = call.getString("title", "GLUXO");
        final String sub = call.getString("subtitle", "");
        final String neg = call.getString("negative", "Usar PIN");
        act.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    BiometricManager bm = BiometricManager.from(act);
                    int rw = bm.canAuthenticate(WEAK);
                    if (rw != 0 && bm.canAuthenticate(STRONG) != 0) { call.reject("Biometria indisponível", codeOf(rw)); return; }
                    BiometricPrompt.PromptInfo.Builder b = new BiometricPrompt.PromptInfo.Builder()
                        .setTitle(title).setNegativeButtonText(neg).setAllowedAuthenticators(WEAK).setConfirmationRequired(false);
                    if (sub != null && sub.length() > 0) b.setSubtitle(sub);
                    prompt = new BiometricPrompt(act, ContextCompat.getMainExecutor(act), new BiometricPrompt.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                            JSObject o = new JSObject(); o.put("ok", true); call.resolve(o);
                        }
                        @Override
                        public void onAuthenticationError(int code, CharSequence msg) {
                            String k;
                            switch (code) {
                                case 10: case 13: case 5: k = "user_cancel"; break;
                                case 7: k = "lockout"; break;
                                case 9: k = "lockout_permanent"; break;
                                case 3: k = "timeout"; break;
                                case 11: k = "none_enrolled"; break;
                                case 12: k = "none_hardware"; break;
                                case 1: k = "hw_unavailable"; break;
                                default: k = "unavailable";
                            }
                            call.reject(String.valueOf(msg), k);
                        }
                        @Override
                        public void onAuthenticationFailed() { /* digital ou rosto não reconhecidos: o Android mantém o diálogo aberto */ }
                    });
                    prompt.authenticate(b.build());
                } catch (Exception e) {
                    call.reject("Falha ao abrir a biometria", "unavailable");
                }
            }
        });
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        try {
            Intent i;
            if (Build.VERSION.SDK_INT >= 30) { i = new Intent(Settings.ACTION_BIOMETRIC_ENROLL); i.putExtra(Settings.EXTRA_BIOMETRIC_AUTHENTICATORS_ALLOWED, WEAK); }
            else if (Build.VERSION.SDK_INT >= 28) i = new Intent(Settings.ACTION_FINGERPRINT_ENROLL);
            else i = new Intent(Settings.ACTION_SECURITY_SETTINGS);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try { getContext().startActivity(i); }
            catch (Exception e) { Intent j = new Intent(Settings.ACTION_SECURITY_SETTINGS); j.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); getContext().startActivity(j); }
            call.resolve();
        } catch (Exception e) {
            call.reject("Não foi possível abrir as configurações", "unavailable");
        }
    }
}
`);
  console.log('Plugin TbBiometric gravado em', dir);
}

/* Plugin nativo mínimo para os lembretes de insulina: abre as configurações do sistema (notificações, alarmes exatos, bateria)
   e informa se as notificações estão liberadas. Não agenda nada: o agendamento é do LocalNotifications. */
function writeSettings(dir, pk) {
  fs.writeFileSync(path.join(dir, 'TbSettingsPlugin.java'), `package ${pk};

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.ColorFilter;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.RadialGradient;
import android.graphics.Rect;
import android.graphics.Shader;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.view.WindowCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.capacitorjs.plugins.localnotifications.TimedNotificationPublisher;

@CapacitorPlugin(name = "TbSettings")
public class TbSettingsPlugin extends Plugin {
    private boolean launch(Intent i) {
        try {
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private boolean openDetails() {
        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
        i.setData(Uri.parse("package:" + getContext().getPackageName()));
        return launch(i);
    }

    /* Fundo da janela: cor do app + o mesmo brilho dos cantos do topo (neon.css, .top). Aparece atrás da barra de status quando o Android encaixa o WebView
       abaixo dela (padding do topo da janela); o centro do brilho fica na borda de cima do WebView, igual ao de .top, então a luz continua sem emenda. */
    private static class GlowBg extends Drawable {
        private final View host;
        private final View web;
        private final int bg, glow;
        private final float ry;
        private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);

        GlowBg(View host, View web, int bg, int glow, float ry) {
            this.host = host;
            this.web = web;
            this.bg = bg;
            this.glow = glow;
            this.ry = ry;
        }

        @Override
        public void draw(Canvas cv) {
            Rect r = getBounds();
            p.setShader(null);
            p.setColor(bg);
            cv.drawRect(r, p);
            /* Altura da faixa = onde o WebView realmente começa na janela. No Android 14 o app é encaixado abaixo da barra sem padding na janela (padding 0), então medir o padding não serve. */
            int pad = host.getPaddingTop();
            if (web != null) {
                int[] loc = new int[2];
                web.getLocationInWindow(loc);
                if (loc[1] > pad) pad = loc[1];
            }
            int a = Color.alpha(glow);
            if (pad <= 0 || a == 0) return;
            float rx = 0.62f * r.width();
            int cr = Color.red(glow), cg = Color.green(glow), cb = Color.blue(glow);
            int mid = Color.argb(Math.round(a * 0.38f), cr, cg, cb);
            int end = Color.argb(0, cr, cg, cb);
            for (int i = 0; i < 2; i++) {
                RadialGradient rg = new RadialGradient(0f, 0f, rx, new int[] { glow, mid, end }, new float[] { 0f, 0.42f, 1f }, Shader.TileMode.CLAMP);
                Matrix m = new Matrix();
                m.setScale(1f, ry / rx);
                m.postTranslate(i == 0 ? r.left : r.right, pad);
                rg.setLocalMatrix(m);
                p.setShader(rg);
                cv.drawRect(r.left, 0f, r.right, pad + 2f, p);
            }
            p.setShader(null);
        }

        @Override
        public void setAlpha(int alpha) { }

        @Override
        public void setColorFilter(ColorFilter cf) { }

        @Override
        public int getOpacity() { return PixelFormat.OPAQUE; }
    }

    /* Barra de status integrada ao app: fundo da janela na cor do cabeçalho (bg), barra transparente, ícones brancos no tema escuro (light=false) e escuros no claro (light=true),
       e conteúdo liberado para a área do recorte de câmera nas bordas curtas. Não mexe na barra de navegação nem nos insets (continuam com o Capacitor). */
    private String lastBarsKey = "";

    @PluginMethod
    public void systemBars(final PluginCall call) {
        final String bg = call.getString("bg", "#08070A");
        final boolean light = Boolean.TRUE.equals(call.getBoolean("light", false));
        final String glowS = call.getString("glow", "");
        try {
            getActivity().runOnUiThread(new Runnable() {
                @SuppressWarnings("deprecation")
                @Override
                public void run() {
                    try {
                        Window w = getActivity().getWindow();
                        int c;
                        try { c = Color.parseColor(bg); } catch (Exception e) { c = Color.parseColor("#08070A"); }
                        int gc = 0;
                        if (glowS != null && glowS.length() > 0) { try { gc = Color.parseColor(glowS); } catch (Exception e) { gc = 0; } }
                        View decor = w.getDecorView();
                        float ry = 217f * getActivity().getResources().getDisplayMetrics().density;
                        /* Idempotente: só toca na janela quando algo mudou (repetir estas chamadas refaz os insets e faz a tela tremer com o teclado aberto). */
                        String key = bg + "|" + glowS;
                        if (!(decor.getBackground() instanceof GlowBg) || !key.equals(lastBarsKey)) {
                            decor.setBackground(new GlowBg(decor, getBridge().getWebView(), c, gc, ry));
                            lastBarsKey = key;
                        }
                        if (w.getStatusBarColor() != Color.TRANSPARENT) w.setStatusBarColor(Color.TRANSPARENT);
                        androidx.core.view.WindowInsetsControllerCompat ic = WindowCompat.getInsetsController(w, w.getDecorView());
                        if (ic.isAppearanceLightStatusBars() != light) ic.setAppearanceLightStatusBars(light);
                        if (Build.VERSION.SDK_INT >= 28) {
                            WindowManager.LayoutParams lp = w.getAttributes();
                            if (lp.layoutInDisplayCutoutMode != WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES) {
                                lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                                w.setAttributes(lp);
                            }
                        }
                        call.resolve();
                    } catch (Exception e) {
                        call.reject("systemBars failed");
                    }
                }
            });
        } catch (Exception e) {
            call.reject("systemBars failed");
        }
    }

    @PluginMethod
    public void status(PluginCall call) {
        try {
            Context c = getContext();
            JSObject o = new JSObject();
            o.put("notifications", NotificationManagerCompat.from(c).areNotificationsEnabled());
            boolean exact = true;
            if (Build.VERSION.SDK_INT >= 31) {
                AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
                exact = am != null && am.canScheduleExactAlarms();
            }
            o.put("exact", exact);
            PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
            o.put("battery", pm != null && pm.isIgnoringBatteryOptimizations(c.getPackageName()));
            call.resolve(o);
        } catch (Exception e) {
            call.reject("status failed");
        }
    }

    @PluginMethod
    public void openNotifications(PluginCall call) {
        Intent i;
        if (Build.VERSION.SDK_INT >= 26) {
            i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
            i.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
        } else {
            i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            i.setData(Uri.parse("package:" + getContext().getPackageName()));
        }
        if (launch(i) || openDetails()) call.resolve(); else call.reject("Não foi possível abrir as configurações");
    }

    /* Quais destes ids têm MESMO um alarme no Android? A lista "pendentes" do plugin de notificações vem do que ele gravou, não do AlarmManager: depois de "forçar parada" ou se o reagendamento falhar, ela ainda lista o alarme que não existe mais. */
    @PluginMethod
    public void alarmsExist(PluginCall call) {
        try {
            JSArray ids = call.getArray("ids");
            JSArray out = new JSArray();
            Context c = getContext();
            int fl = PendingIntent.FLAG_NO_CREATE;
            if (Build.VERSION.SDK_INT >= 31) fl |= PendingIntent.FLAG_MUTABLE;
            for (int i = 0; ids != null && i < ids.length(); i++) {
                int id = ids.getInt(i);
                PendingIntent pi = PendingIntent.getBroadcast(c, id, new Intent(c, TimedNotificationPublisher.class), fl);
                if (pi != null) out.put(id);
            }
            JSObject o = new JSObject();
            o.put("ids", out);
            call.resolve(o);
        } catch (Exception e) {
            call.reject("alarmsExist: " + e.getMessage());
        }
    }

    @PluginMethod
    public void openExactAlarms(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 31) {
            Intent i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
            i.setData(Uri.parse("package:" + getContext().getPackageName()));
            if (launch(i)) { call.resolve(); return; }
        }
        if (openDetails()) call.resolve(); else call.reject("Não foi possível abrir as configurações");
    }

    @PluginMethod
    public void openBattery(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
        if (launch(i) || openDetails()) call.resolve(); else call.reject("Não foi possível abrir as configurações");
    }
}
`);
  console.log('Plugin TbSettings gravado em', dir);
}


/* Plugin nativo mínimo do teste gratuito: devolve Settings.Secure.ANDROID_ID (API oficial; sem MAC, IMEI ou número de série e sem permissões novas).
   O app só repassa o valor ao servidor por HTTPS, onde ele vira um HMAC com segredo do backend; o app não o guarda nem o mostra.
   Limites: muda após restauração de fábrica, em outro perfil de usuário e se a chave de assinatura do APK mudar. Não é senha nem prova de identidade. */
function writeDevice(dir, pk) {
  fs.writeFileSync(path.join(dir, 'TbDevicePlugin.java'), `package ${pk};

import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "TbDevice")
public class TbDevicePlugin extends Plugin {
    @PluginMethod
    public void androidId(PluginCall call) {
        try {
            String id = Settings.Secure.getString(getContext().getContentResolver(), Settings.Secure.ANDROID_ID);
            JSObject o = new JSObject();
            o.put("id", id == null ? "" : id);
            call.resolve(o);
        } catch (Exception e) {
            call.reject("device id unavailable");
        }
    }
}
`);
  console.log('Plugin TbDevice gravado em', dir);
}


/* Exportação confirmada pelo Storage Access Framework (ACTION_CREATE_DOCUMENT).
   Só resolve depois que o usuário escolhe o destino e todos os bytes são gravados/fechados. */
function writeBackupExport(dir, pk) {
  fs.writeFileSync(path.join(dir, 'BackupExportPlugin.java'), `package ${pk};

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "BackupExport")
public class BackupExportPlugin extends Plugin {
    /* Os bytes são decodificados e guardados AQUI, antes de abrir o seletor de arquivos.
       Assim a gravação não depende de reler os dados da chamada depois que o Android devolve o resultado. */
    private final Map<String, byte[]> pending = new HashMap<>();

    @PluginMethod
    public void saveDocument(PluginCall call) {
        String filename = call.getString("filename");
        String mime = call.getString("mimeType", "application/octet-stream");
        String data = call.getString("data");
        Integer expected = call.getInt("size");
        if (filename == null || filename.isEmpty() || data == null || data.isEmpty()) { call.reject("Arquivo inválido ou vazio.", "SAVE_EMPTY"); return; }
        byte[] bytes;
        try { bytes = Base64.decode(data, Base64.DEFAULT); }
        catch (Exception e) { call.reject("Não foi possível ler o conteúdo do arquivo.", "SAVE_DECODE", e); return; }
        if (bytes.length == 0) { call.reject("O conteúdo do arquivo está vazio.", "SAVE_EMPTY"); return; }
        if (expected != null && expected.intValue() != bytes.length) { call.reject("O conteúdo chegou incompleto ao Android (" + bytes.length + " de " + expected + " bytes).", "SAVE_SIZE"); return; }
        synchronized (pending) { pending.put(call.getCallbackId(), bytes); }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mime);
        intent.putExtra(Intent.EXTRA_TITLE, filename);
        startActivityForResult(call, intent, "documentResult");
    }

    /* Grava direto em Downloads/GLUXO pelo MediaStore (Android 10 ou mais novo): sem seletor, sem permissão extra.
       Relê o arquivo criado e só confirma se o tamanho bater; se não bater, apaga o arquivo e rejeita. */
    @PluginMethod
    public void saveToDownloads(PluginCall call) {
        String filename = call.getString("filename");
        String mime = call.getString("mimeType", "application/octet-stream");
        String data = call.getString("data");
        Integer expected = call.getInt("size");
        if (filename == null || filename.isEmpty() || data == null || data.isEmpty()) { call.reject("Arquivo inválido ou vazio.", "SAVE_EMPTY"); return; }
        if (Build.VERSION.SDK_INT < 29) { call.reject("Este Android grava só pelo seletor de arquivos.", "SAVE_UNSUPPORTED"); return; }
        byte[] bytes;
        try { bytes = Base64.decode(data, Base64.DEFAULT); }
        catch (Exception e) { call.reject("Não foi possível ler o conteúdo do arquivo.", "SAVE_DECODE", e); return; }
        if (bytes.length == 0) { call.reject("O conteúdo do arquivo está vazio.", "SAVE_EMPTY"); return; }
        if (expected != null && expected.intValue() != bytes.length) { call.reject("O conteúdo chegou incompleto ao Android (" + bytes.length + " de " + expected + " bytes).", "SAVE_SIZE"); return; }
        ContentResolver cr = getContext().getContentResolver();
        Uri uri = null;
        try {
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
            values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
            values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/GLUXO");
            values.put(MediaStore.MediaColumns.IS_PENDING, 1);
            uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (uri == null) throw new IllegalStateException("O Android não criou o arquivo.");
            try (OutputStream out = cr.openOutputStream(uri, "wt")) {
                if (out == null) throw new IllegalStateException("Destino indisponível.");
                out.write(bytes);
                out.flush();
            }
            ContentValues done = new ContentValues();
            done.put(MediaStore.MediaColumns.IS_PENDING, 0);
            cr.update(uri, done, null, null);
            long written = 0;
            try (InputStream in = cr.openInputStream(uri)) {
                if (in != null) {
                    byte[] buf = new byte[65536]; int n;
                    while ((n = in.read(buf)) > 0) written += n;
                }
            }
            if (written != bytes.length) {
                try { cr.delete(uri, null, null); } catch (Exception ignored) { }
                call.reject("O arquivo gravado não tem o tamanho esperado (" + written + " de " + bytes.length + " bytes).", "SAVE_SIZE");
                return;
            }
            String shown = filename;
            try (Cursor c = cr.query(uri, new String[] { MediaStore.MediaColumns.DISPLAY_NAME }, null, null, null)) {
                if (c != null && c.moveToFirst() && !c.isNull(0)) shown = c.getString(0);
            } catch (Exception ignored) { }
            JSObject ret = new JSObject();
            ret.put("uri", uri.toString());
            ret.put("size", written);
            ret.put("name", shown);
            call.resolve(ret);
        } catch (Exception e) {
            if (uri != null) { try { cr.delete(uri, null, null); } catch (Exception ignored) { } }
            call.reject("Não foi possível gravar em Downloads.", "SAVE_FAILED", e);
        }
    }

    @ActivityCallback
    private void documentResult(PluginCall call, androidx.activity.result.ActivityResult result) {
        if (call == null) return;
        byte[] bytes;
        synchronized (pending) { bytes = pending.remove(call.getCallbackId()); }
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("Exportação cancelada.", "USER_CANCELLED"); return;
        }
        if (bytes == null || bytes.length == 0) { call.reject("Os dados da cópia não estavam mais disponíveis. Tente exportar de novo.", "SAVE_LOST"); return; }
        Uri uri = result.getData().getData();
        try {
            ContentResolver cr = getContext().getContentResolver();
            /* "wt": abre para escrita e zera o conteúdo anterior (só "w" não garante isso no Android 10 ou mais novo) */
            try (ParcelFileDescriptor pfd = cr.openFileDescriptor(uri, "wt")) {
                if (pfd == null) throw new IllegalStateException("Destino indisponível.");
                try (FileOutputStream out = new FileOutputStream(pfd.getFileDescriptor())) {
                    out.write(bytes);
                    out.flush();
                    try { out.getFD().sync(); } catch (Exception ignored) { }
                }
            }
            /* Confere o que ficou gravado: relê o arquivo e conta os bytes. Arquivo vazio ou truncado nunca é dado como salvo. */
            long written = 0;
            try (InputStream in = cr.openInputStream(uri)) {
                if (in != null) {
                    byte[] buf = new byte[65536]; int n;
                    while ((n = in.read(buf)) > 0) written += n;
                }
            }
            if (written != bytes.length) {
                long reported = -1;
                try (Cursor c = cr.query(uri, new String[] { OpenableColumns.SIZE }, null, null, null)) {
                    if (c != null && c.moveToFirst() && !c.isNull(0)) reported = c.getLong(0);
                } catch (Exception ignored) { }
                call.reject("O arquivo gravado não tem o tamanho esperado (" + written + " de " + bytes.length + " bytes; o destino informou " + reported + ").", "SAVE_SIZE");
                return;
            }
            JSObject ret = new JSObject();
            ret.put("uri", uri.toString());
            ret.put("size", written);
            call.resolve(ret);
        } catch (Exception e) { call.reject("Não foi possível gravar o arquivo escolhido.", "SAVE_FAILED", e); }
    }
}
`);
  console.log('Plugin BackupExport gravado em', dir);
}

/* Alarme persistente: motor (receiver) + ponte para o app. */
/* Som das notificações (Playful Blip). O Android não deixa trocar o som de um canal já criado, por isso cada canal de insulina/medição ganha um id novo (sufixo _som),
   herdando as escolhas feitas no canal antigo. O canal antigo não é apagado: alarmes já agendados continuam tocando por ele até o app reagendar. */
function writeSound(dir, pk) {
  const raw = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'res', 'raw');
  fs.mkdirSync(raw, { recursive: true });
  fs.copyFileSync(path.join(__dirname, '..', 'src', 'sounds', 'gluxo_notification.wav'), path.join(raw, 'gluxo_notification.wav'));
  const src = `package __PKG__;

import android.app.*;
import android.content.Context;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

public final class GluxoSound {
    /* id antigo, nome, descrição, importância e vibração de uma instalação nova (os mesmos de antes) */
    private static final String[][] CHANNELS = {
        { "insrem", "Lembretes de insulina", "Avisos de aplicação de insulina basal e rápida", "4", "1" },
        { "persist", "Alarmes persistentes", "", "4", "0" },
        { "tratamento", "Meu tratamento", "Horários de insulina, remédios, medições e troca do cateter", "4", "1" },
        { "lembretes", "Lembretes", "Horários de medir a glicemia e da insulina", "4", "1" },
        { "pos", "Medir 2 horas depois", "Lembrete para medir a glicemia 2 horas após a insulina rápida pré-prandial", "4", "1" },
        { "hipo", "Reavaliação de hipoglicemia", "Aviso para medir de novo depois de uma glicemia baixa", "5", "1" },
        { "alertasp", "Alertas personalizados", "Avisos que você configurou no GLUXO", "4", "1" },
        { "teste", "Teste de notificações", "Aviso de teste do GLUXO", "4", "1" }
    };

    public static synchronized void ensure(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        Uri blip = Uri.parse("android.resource://" + c.getPackageName() + "/raw/gluxo_notification");
        AudioAttributes attrs = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        for (String[] d : CHANNELS) {
            String id = d[0] + "_som";
            if (nm.getNotificationChannel(id) != null) continue; /* depois de criado, quem manda é a pessoa */
            NotificationChannel old = nm.getNotificationChannel(d[0]);
            NotificationChannel n = new NotificationChannel(id, d[1], old != null ? old.getImportance() : Integer.parseInt(d[3]));
            if (!d[2].isEmpty()) n.setDescription(d[2]);
            if (old == null) {
                n.setSound(blip, attrs);
                n.enableVibration("1".equals(d[4]));
                if ("insrem".equals(d[0])) n.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            } else {
                Uri s = old.getSound();
                if (s == null) n.setSound(null, null); /* a pessoa silenciou */
                else if (s.equals(Settings.System.DEFAULT_NOTIFICATION_URI)) n.setSound(blip, attrs);
                else n.setSound(s, old.getAudioAttributes()); /* a pessoa escolheu outro toque */
                n.setVibrationPattern(old.getVibrationPattern());
                n.enableVibration(old.shouldVibrate());
                n.enableLights(old.shouldShowLights());
                n.setLightColor(old.getLightColor());
                n.setShowBadge(old.canShowBadge());
                n.setLockscreenVisibility(old.getLockscreenVisibility());
            }
            nm.createNotificationChannel(n);
            if (old != null) { old.setName(d[1] + " (antigo)"); nm.createNotificationChannel(old); }
        }
    }
}
`;
  fs.writeFileSync(path.join(dir, 'GluxoSound.java'), src.replace('__PKG__', pk));
}

function writePersist(dir, pk) {
  const src = `package __PKG__;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.Build;
import org.json.JSONObject;
import java.util.*;

/* Alarme persistente: repete o aviso até "Concluída" ou "Desativar", sem abrir o app.
   at = próximo disparo · base = horário original da ocorrência · days = bits dom..sáb (0 = aviso único) */
public class PersistentAlarm extends BroadcastReceiver {
    private static final String FIRE = "gluxo.FIRE", DONE = "gluxo.DONE", OFF = "gluxo.OFF", CH = "persist_som";

    private static SharedPreferences sp(Context c) { return c.getSharedPreferences("gluxo_persist", Context.MODE_PRIVATE); }
    private static SharedPreferences events(Context c) { return c.getSharedPreferences("gluxo_persist_ev", Context.MODE_PRIVATE); }

    /** Lista completa de UMA categoria. on = refs ainda ligadas; stop = ids que já não devem tocar. */
    public static void sync(Context c, String cat, org.json.JSONArray list, org.json.JSONArray on, org.json.JSONArray stop) throws Exception {
        Set<String> keep = new HashSet<>(), refs = new HashSet<>(), halt = new HashSet<>();
        for (int n = 0; on != null && n < on.length(); n++) refs.add(on.getString(n));
        for (int n = 0; stop != null && n < stop.length(); n++) halt.add(String.valueOf(stop.getInt(n)));
        long now = System.currentTimeMillis();
        for (int n = 0; n < list.length(); n++) {
            JSONObject w = list.getJSONObject(n);
            int id = w.getInt("id");
            keep.add(String.valueOf(id));
            boolean once = w.has("once");
            long done = w.optLong("doneUntil");
            String sig = w.getString("title") + w.getString("body") + (once ? "" + w.getLong("once") : w.getInt("hour") + ":" + w.getInt("minute") + "/" + w.getInt("days")) + "/" + w.getInt("min") + TimeZone.getDefault().getID();
            String raw = sp(c).getString(String.valueOf(id), null);
            JSONObject o = raw == null ? null : new JSONObject(raw);
            if (o != null && once && o.optBoolean("dead") && o.optLong("once") == w.getLong("once")) continue;
            if (o == null || !sig.equals(o.optString("sig")) || o.optLong("base") <= done || (done == 0 && o.optLong("doneUntil") > now)) {
                boolean ringing = o != null && !o.optBoolean("dead") && o.optLong("base") <= now && o.optLong("base") > done && (!once || o.optLong("once") == w.getLong("once"));
                long base = ringing ? o.getLong("base") : once ? w.getLong("once") : first(w, Math.max(now, done));
                long at = ringing ? now + w.getInt("min") * 60000L : Math.max(base, now + 1000);
                cancel(c, id);
                if (once && base <= done) continue;
                save(c, id, w.put("cat", cat).put("sig", sig).put("base", base).put("at", at));
                arm(c, id, at);
            } else {
                save(c, id, o.put("rec", w.opt("rec")).put("nav", w.optString("nav")));
                long snooze = w.optLong("snooze");
                if (snooze > now && o.getLong("base") <= now && o.getLong("at") < snooze) {
                    nm(c).cancel("persist", id);
                    save(c, id, o.put("at", snooze));
                    arm(c, id, snooze);
                } else arm(c, id, Math.max(o.getLong("at"), now + 1000));
            }
        }
        for (Map.Entry<String, ?> e : new ArrayList<>(sp(c).getAll().entrySet())) {
            JSONObject o = new JSONObject((String) e.getValue());
            if (!cat.equals(o.optString("cat")) || keep.contains(e.getKey())) continue;
            /* aviso único que já está tocando continua, mesmo fora da lista de futuros */
            if (o.has("once") && !o.optBoolean("dead") && o.getLong("base") <= now && refs.contains(o.optString("ref")) && !halt.contains(e.getKey())) continue;
            cancel(c, Integer.parseInt(e.getKey()));
        }
    }

    private static long first(JSONObject w, long after) throws Exception {
        Calendar k = Calendar.getInstance();
        k.set(Calendar.HOUR_OF_DAY, w.getInt("hour"));
        k.set(Calendar.MINUTE, w.getInt("minute"));
        k.set(Calendar.SECOND, 0);
        k.set(Calendar.MILLISECOND, 0);
        long at = k.getTimeInMillis();
        if (at > after && (w.getInt("days") & (1 << (k.get(Calendar.DAY_OF_WEEK) - 1))) != 0) return at;
        return nextDay(at, w.getInt("days"), after);
    }

    /** Dos ids pedidos: quais têm MESMO um alarme armado (armed) e quais avisos únicos já foram concluídos (done). Só consulta. */
    public static JSONObject status(Context c, org.json.JSONArray ids) throws Exception {
        org.json.JSONArray armed = new org.json.JSONArray(), done = new org.json.JSONArray();
        for (int n = 0; ids != null && n < ids.length(); n++) {
            int id = ids.getInt(n);
            String raw = sp(c).getString(String.valueOf(id), null);
            if (raw == null) continue;
            JSONObject o = new JSONObject(raw);
            if (o.optBoolean("dead")) { done.put(id); continue; }
            /* o disparo sempre grava o próximo horário: horário vencido há mais de 15 min = o alarme não tocou */
            if (o.optLong("at") < System.currentTimeMillis() - 15 * 60000L) continue;
            Intent i = new Intent(c, PersistentAlarm.class).setAction(FIRE).setData(Uri.parse("persist:" + id));
            if (PendingIntent.getBroadcast(c, id, i, PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE) != null) armed.put(id);
        }
        return new JSONObject().put("armed", armed).put("done", done);
    }

    /** Ações feitas na notificação, entregues ao app uma única vez. */
    public static org.json.JSONArray drain(Context c) throws Exception {
        org.json.JSONArray out = new org.json.JSONArray();
        for (Object v : events(c).getAll().values()) out.put(new JSONObject((String) v));
        events(c).edit().clear().commit();
        return out;
    }

    public static void cancel(Context c, int id) {
        am(c).cancel(pi(c, FIRE, id));
        nm(c).cancel("persist", id);
        sp(c).edit().remove(String.valueOf(id)).commit();
    }

    @Override
    public void onReceive(Context c, Intent i) {
        String a = i.getAction();
        GluxoSound.ensure(c); /* também após reiniciar ou atualizar, sem abrir o app */
        if (i.getData() == null) { restore(c, Intent.ACTION_TIMEZONE_CHANGED.equals(a) || "android.intent.action.TIME_SET".equals(a)); return; }
        int id = i.getData() == null ? -1 : Integer.parseInt(i.getData().getSchemeSpecificPart());
        try {
            String raw = sp(c).getString(String.valueOf(id), null);
            if (raw == null) return; /* já concluído ou desativado */
            JSONObject o = new JSONObject(raw);
            if (o.optBoolean("dead")) return;
            int min = o.getInt("min");
            if (FIRE.equals(a)) {
                show(c, id, o);
                /* min 0 = repetição desativada na notificação: só o horário normal do dia seguinte */
                long next = min > 0 ? System.currentTimeMillis() + min * 60000L : nextDay(o.getLong("base"), o.getInt("days"), System.currentTimeMillis());
                if (min == 0) o.put("base", next);
                save(c, id, o.put("at", next));
                arm(c, id, next);
            } else if (DONE.equals(a) || OFF.equals(a)) {
                long t = System.currentTimeMillis();
                JSONObject ev = new JSONObject().put("type", DONE.equals(a) ? "done" : "off").put("ref", o.getString("ref")).put("key", o.optString("key")).put("base", o.getLong("base")).put("t", t).put("label", o.getString("body"));
                ev.put("rec", o.opt("rec"));
                events(c).edit().putString(id + ":" + t, ev.toString()).commit();
                cancel(c, id);
                if (o.has("once")) save(c, id, o.put("dead", true));
                else {
                    long next = nextDay(o.getLong("base"), o.getInt("days"), t);
                    if (next > 0) { o.put("resolved", o.getLong("base")); save(c, id, o.put("at", next).put("base", next).put("min", OFF.equals(a) ? 0 : min)); arm(c, id, next); }
                }
                if (DONE.equals(a)) GxBackground.run(c, new org.json.JSONArray().put(ev).toString(), goAsync());
            }
        } catch (Exception e) { android.util.Log.e("GLUXO", "alarme persistente", e); }
    }

    public static void restore(Context c, boolean clockChanged) {
        for (Map.Entry<String, ?> e : sp(c).getAll().entrySet()) {
            try {
                JSONObject o = new JSONObject((String) e.getValue());
                if (o.optBoolean("dead")) continue;
                int id = Integer.parseInt(e.getKey());
                long now = System.currentTimeMillis();
                /* mudança de hora ou fuso: o que ainda não tocou volta ao horário do relógio */
                if (clockChanged && !o.has("once") && o.getLong("base") > now) { long b = first(o, Math.max(now, o.optLong("resolved") + 43200000L)); save(c, id, o.put("base", b).put("at", b)); }
                arm(c, id, Math.max(o.getLong("at"), now + 5000));
            } catch (Exception x) { android.util.Log.e("GLUXO", "restaurar alarme", x); }
        }
    }

    private static long nextDay(long base, int days, long after) {
        if (days == 0) return 0;
        Calendar k = Calendar.getInstance();
        k.setTimeInMillis(base);
        for (int n = 0; n < 400; n++) {
            k.add(Calendar.DAY_OF_YEAR, 1);
            if (k.getTimeInMillis() > after && (days & (1 << (k.get(Calendar.DAY_OF_WEEK) - 1))) != 0)
                return k.getTimeInMillis();
        }
        return 0;
    }

    private static void save(Context c, int id, JSONObject o) { sp(c).edit().putString(String.valueOf(id), o.toString()).commit(); }
    private static AlarmManager am(Context c) { return (AlarmManager) c.getSystemService(Context.ALARM_SERVICE); }
    private static NotificationManager nm(Context c) { return (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE); }

    private static PendingIntent pi(Context c, String action, int id) {
        Intent i = new Intent(c, PersistentAlarm.class).setAction(action).setData(Uri.parse("persist:" + id));
        return PendingIntent.getBroadcast(c, id, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void arm(Context c, int id, long at) {
        if (Build.VERSION.SDK_INT < 31 || am(c).canScheduleExactAlarms())
            am(c).setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi(c, FIRE, id));
        else am(c).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi(c, FIRE, id));
    }

    private static void show(Context c, int id, JSONObject o) throws Exception {
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            GluxoSound.ensure(c);
            b = new Notification.Builder(c, CH);
        } else b = new Notification.Builder(c).setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        Intent open = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        String nav = o.optString("nav");
        if (!nav.isEmpty()) open.setAction("gluxo.NAV").setData(Uri.parse(nav));
        /* insulina: rótulos curtos, porque o Android corta o texto quando há três botões; os demais avisos mantêm os textos */
        boolean ins = nav.contains("d=i");
        b.setSmallIcon(c.getApplicationInfo().icon).setContentTitle(o.getString("title")).setContentText(o.getString("body"))
         .setCategory(Notification.CATEGORY_ALARM).setAutoCancel(false)
         .setContentIntent(PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE))
         .addAction(new Notification.Action.Builder(null, !ins ? "Marcar como concluída" : o.optJSONObject("rec") != null ? "Apliquei" : "Concluir", pi(c, DONE, id)).build())
         ;
        if (!nav.isEmpty()) b.addAction(new Notification.Action.Builder(null, ins ? "Registrar" : "Registrar glicemia", PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)).build());
        if (o.getInt("min") > 0) b.addAction(new Notification.Action.Builder(null, ins ? "Desativar" : "Desativar alarme", pi(c, OFF, id)).build());
        nm(c).cancel("persist", id); /* recria para tocar de novo */
        nm(c).notify("persist", id, b.build());
    }
}
`;
  fs.writeFileSync(path.join(dir, 'PersistentAlarm.java'), src.replace('__PKG__', pk));
  writeSound(dir, pk);
  const assets = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'assets');
  fs.mkdirSync(assets, { recursive: true }); fs.copyFileSync(path.join(__dirname, '..', 'src', 'gx-bg.js'), path.join(assets, 'gx-bg.js'));
  fs.writeFileSync(path.join(dir, 'GxBackground.java'), `package ${pk};

import android.content.BroadcastReceiver;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.io.InputStream;
import java.util.Scanner;

/* Abre uma WebView invisível só para gravar a conclusão no banco do app; a fila continua como garantia. */
public class GxBackground {
    public static void run(final Context context, final String events, final BroadcastReceiver.PendingResult pending) {
        final Handler main = new Handler(Looper.getMainLooper());
        main.post(new Runnable() { public void run() {
            final WebView[] web = new WebView[1];
            final boolean[] over = new boolean[1];
            final Runnable finish = new Runnable() { public void run() {
                if (over[0]) return;
                over[0] = true;
                if (web[0] != null) web[0].destroy();
                if (pending != null) pending.finish();
            } };
            try (InputStream in = context.getAssets().open("gx-bg.js")) {
                String js = new Scanner(in, "UTF-8").useDelimiter("$^").next();
                web[0] = new WebView(context.getApplicationContext());
                web[0].getSettings().setJavaScriptEnabled(true);
                web[0].getSettings().setDomStorageEnabled(true);
                web[0].addJavascriptInterface(new Object() {
                    @JavascriptInterface public void done() { main.post(finish); }
                }, "GxBg");
                String html = "<script>" + js + ";gxBgApply(indexedDB," + events.replace("<", "\\u003c") + ").then(function(){GxBg.done()},function(){GxBg.done()})</script>";
                web[0].loadDataWithBaseURL("https://localhost/", html, "text/html", "UTF-8", null);
                main.postDelayed(finish, 8000);
            } catch (Exception e) {
                android.util.Log.e("GLUXO", "conclusao em segundo plano", e);
                finish.run();
            }
        } });
    }
}
`);
  fs.writeFileSync(path.join(dir, 'GxPersistPlugin.java'), `package ${pk};

import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "GxPersist")
public class GxPersistPlugin extends Plugin {
    /* Entrega tanto o Intent de abertura a frio quanto os novos toques com a Activity já viva.
       O evento fica retido no Capacitor até o listener JavaScript ser registrado. */
    private void dispatchNav(Intent intent) {
        Uri u = intent == null ? null : intent.getData();
        if (u == null || !"gluxo".equals(u.getScheme()) || !"nav".equals(u.getHost())) return;
        /* Limpa o Intent consumido antes de notificar: voltar por Recentes não repete a ação. */
        getActivity().setIntent(new Intent(Intent.ACTION_MAIN));
        JSObject d = new JSObject(); d.put("url", u.toString());
        notifyListeners("nav", d, true);
    }

    @Override
    public void load() {
        super.load();
        /* No encerramento completo, Android entrega o toque pelo Intent inicial de onCreate,
           não por handleOnNewIntent. O plugin já está ligado à Bridge neste ponto. */
        Intent launch = getActivity() == null ? null : getActivity().getIntent();
        dispatchNav(launch);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        dispatchNav(intent);
    }
    @PluginMethod
    public void sync(PluginCall call) {
        try { PersistentAlarm.sync(getContext(), call.getString("cat"), call.getArray("items"), call.getArray("on"), call.getArray("stop")); call.resolve(); }
        catch (Exception e) { call.reject("persist sync: " + e.getMessage()); }
    }
    @PluginMethod
    public void status(PluginCall call) {
        try { call.resolve(JSObject.fromJSONObject(PersistentAlarm.status(getContext(), call.getArray("ids")))); }
        catch (Exception e) { call.reject("persist status: " + e.getMessage()); }
    }
    @PluginMethod
    public void drain(PluginCall call) {
        try { JSObject o = new JSObject(); o.put("events", PersistentAlarm.drain(getContext())); call.resolve(o); }
        catch (Exception e) { call.reject("persist drain: " + e.getMessage()); }
    }
}
`);
}
