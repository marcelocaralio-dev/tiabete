/* node tests/persist-alarm/run.js <pasta do JSON-java>  (requer JDK com jdk.compiler) */
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const root = path.join(__dirname, '..', '..'), out = fs.mkdtempSync(path.join(os.tmpdir(), 'gxa-')), json = process.argv[2] || process.env.JSON_JAVA;
const patch = fs.readFileSync(path.join(root, 'scripts/patch-android.js'), 'utf8');
const put = (name, body) => { const f = path.join(out, 'src', name + '.java'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
/* o código testado é exatamente o que o patch-android grava no projeto Android */
put('app/test/PersistentAlarm', patch.match(/function writePersist[\s\S]*?const src = `([\s\S]*?)`;\n/)[1].replace('__PKG__', 'app.test'));
put('app/test/GluxoSound', patch.match(/function writeSound[\s\S]*?const src = `([\s\S]*?)`;\n/)[1].replace('__PKG__', 'app.test'));
put('app/test/GxBackground', new Function('pk', 'return `' + patch.match(/'GxBackground\.java'\), `([\s\S]*?)`\);/)[1] + '`')('app.test'));
const S = (p, n, body, imp) => put(p.replace(/\./g, '/') + '/' + n, `package ${p};\n${imp || ''}\n${body}`);
S('android.content', 'Context', `public class Context { public static final String ALARM_SERVICE="a", NOTIFICATION_SERVICE="n"; public static final int MODE_PRIVATE=0;
 static final Map<String,SharedPreferences> P=new HashMap<>(); public SharedPreferences getSharedPreferences(String n,int m){return P.computeIfAbsent(n,k->new SharedPreferences());}
 public void wipe(){P.clear();} public Object getSystemService(String s){return s.equals("a")?new android.app.AlarmManager():new android.app.NotificationManager();}
 public Context getApplicationContext(){return this;} public String getPackageName(){return "app.test";}
 public Pm getPackageManager(){return new Pm();} public Info getApplicationInfo(){return new Info();}
 public android.content.res.AssetManager getAssets(){return new android.content.res.AssetManager();}
 public static class Pm{public Intent getLaunchIntentForPackage(String p){return new Intent();}} public static class Info{public int icon;} }`, 'import java.util.*;');
S('android.content.res', 'AssetManager', `public class AssetManager { public InputStream open(String n){return new ByteArrayInputStream("function gxBgApply(){}".getBytes());} }`, 'import java.io.*;');
S('android.content', 'SharedPreferences', `public class SharedPreferences { final Map<String,String> m=new HashMap<>(); public String getString(String k,String d){return m.getOrDefault(k,d);}
 public Map<String,?> getAll(){return new HashMap<>(m);} public Editor edit(){return new Editor();}
 public class Editor{public Editor putString(String k,String v){m.put(k,v);return this;} public Editor remove(String k){m.remove(k);return this;} public Editor clear(){m.clear();return this;} public boolean commit(){return true;}} }`, 'import java.util.*;');
S('android.content', 'Intent', `public class Intent { public static final String ACTION_BOOT_COMPLETED="boot", ACTION_MY_PACKAGE_REPLACED="replaced", ACTION_TIMEZONE_CHANGED="tz"; String a; android.net.Uri d;
 public Intent(){} public Intent(Context c,Class<?> k){} public Intent setAction(String x){a=x;return this;} public Intent setData(android.net.Uri u){d=u;return this;} public String getAction(){return a;} public android.net.Uri getData(){return d;} }`);
S('android.content', 'BroadcastReceiver', `public abstract class BroadcastReceiver { public static int finished; public abstract void onReceive(Context c,Intent i); public PendingResult goAsync(){return new PendingResult();}
 public static class PendingResult{public void finish(){finished++;}} }`);
S('android.net', 'Uri', `public class Uri { final String s; Uri(String x){s=x;} public static Uri parse(String x){return new Uri(x);} public String getSchemeSpecificPart(){return s.substring(s.indexOf(':')+1);} public String toString(){return s;} }`);
S('android.os', 'Build', `public class Build { public static class VERSION{public static int SDK_INT=34;} }`);
S('android.os', 'Looper', `public class Looper { public static Looper getMainLooper(){return null;} }`);
S('android.os', 'Handler', `public class Handler { public Handler(Looper l){} public void post(Runnable r){r.run();} public void postDelayed(Runnable r,long d){r.run();} }`);
S('android.util', 'Log', `public class Log { public static void e(String t,String m,Throwable x){x.printStackTrace();} }`);
S('android.webkit', 'JavascriptInterface', `public @interface JavascriptInterface {}`);
S('android.webkit', 'WebSettings', `public class WebSettings { public void setJavaScriptEnabled(boolean b){} public void setDomStorageEnabled(boolean b){} }`);
S('android.webkit', 'WebView', `public class WebView { public static String html=""; public WebView(android.content.Context c){} public WebSettings getSettings(){return new WebSettings();}
 public void addJavascriptInterface(Object o,String n){} public void loadDataWithBaseURL(String a,String b,String c,String d,String e){html=b;} public void destroy(){} }`);
S('android.app', 'PendingIntent', `public class PendingIntent { public static final int FLAG_UPDATE_CURRENT=1, FLAG_IMMUTABLE=2, FLAG_NO_CREATE=4; public android.content.Intent intent; public boolean exactUsed; public String key;
 static PendingIntent make(int id,android.content.Intent i){PendingIntent p=new PendingIntent();p.intent=i;p.key=id+"|"+i.getAction()+"|"+i.getData();return p;}
 public static PendingIntent getBroadcast(android.content.Context c,int id,android.content.Intent i,int f){return make(id,i);} public static PendingIntent getActivity(android.content.Context c,int id,android.content.Intent i,int f){return make(id,i);} }`);
S('android.app', 'AlarmManager', `public class AlarmManager { public static final int RTC_WAKEUP=0; public static boolean exact=true; public static final Map<String,A> set=new HashMap<>();
 public static class A{public long at; public PendingIntent op; A(long t,PendingIntent p){at=t;op=p;}}
 public boolean canScheduleExactAlarms(){return exact;} public void setExactAndAllowWhileIdle(int t,long at,PendingIntent p){p.exactUsed=true;set.put(p.key,new A(at,p));}
 public void setAndAllowWhileIdle(int t,long at,PendingIntent p){set.put(p.key,new A(at,p));} public void cancel(PendingIntent p){set.remove(p.key);} }`, 'import java.util.*;');
S('android.app', 'NotificationChannel', `public class NotificationChannel { public String id,name,desc; int imp,light,lock; boolean vib,lights,badge=true; long[] pat; android.net.Uri sound=android.provider.Settings.System.DEFAULT_NOTIFICATION_URI; android.media.AudioAttributes attrs;
 public NotificationChannel(String i,String n,int p){id=i;name=n;imp=p;} public void setName(String x){name=x;} public String getName(){return name;} public void setDescription(String x){desc=x;} public int getImportance(){return imp;}
 public void setSound(android.net.Uri u,android.media.AudioAttributes a){sound=u;attrs=a;} public android.net.Uri getSound(){return sound;} public android.media.AudioAttributes getAudioAttributes(){return attrs;}
 public void enableVibration(boolean b){vib=b;} public boolean shouldVibrate(){return vib;} public void setVibrationPattern(long[] p){pat=p;vib=p!=null;} public long[] getVibrationPattern(){return pat;}
 public void enableLights(boolean b){lights=b;} public boolean shouldShowLights(){return lights;} public void setLightColor(int x){light=x;} public int getLightColor(){return light;}
 public void setShowBadge(boolean b){badge=b;} public boolean canShowBadge(){return badge;} public void setLockscreenVisibility(int x){lock=x;} public int getLockscreenVisibility(){return lock;} }`);
S('android.media', 'AudioAttributes', `public class AudioAttributes { public static final int USAGE_NOTIFICATION=5, CONTENT_TYPE_SONIFICATION=4; public static class Builder{public Builder setUsage(int x){return this;} public Builder setContentType(int x){return this;} public AudioAttributes build(){return new AudioAttributes();}} }`);
S('android.provider', 'Settings', `public class Settings { public static class System{public static final android.net.Uri DEFAULT_NOTIFICATION_URI=android.net.Uri.parse("content://settings/system/notification_sound");} }`);
S('android.app', 'NotificationManager', `public class NotificationManager { public static final int IMPORTANCE_HIGH=4; public static boolean allowed=true; public static int posts; public static final Map<String,Notification> shown=new HashMap<>();
 public static final Map<String,NotificationChannel> channels=new HashMap<>(); public void createNotificationChannel(NotificationChannel c){channels.put(c.id,c);} public NotificationChannel getNotificationChannel(String i){return channels.get(i);} public void notify(String t,int id,Notification n){if(allowed){posts++;shown.put(t+id,n);}} public void cancel(String t,int id){shown.remove(t+id);} }`, 'import java.util.*;');
S('android.app', 'Notification', `public class Notification { public static final int VISIBILITY_PUBLIC=1; public static final String CATEGORY_ALARM="alarm"; public static final int PRIORITY_HIGH=1, DEFAULT_ALL=-1; public List<Action> actions=new ArrayList<>();
 public static class Action{public String title; public PendingIntent intent; public static class Builder{final Action a=new Action(); public Builder(Object i,CharSequence t,PendingIntent p){a.title=t.toString();a.intent=p;} public Action build(){return a;}}}
 public static class Builder{final Notification n=new Notification(); public Builder(android.content.Context c){} public Builder(android.content.Context c,String ch){}
 public Builder setPriority(int x){return this;} public Builder setDefaults(int x){return this;} public Builder setSmallIcon(int x){return this;} public Builder setContentTitle(String s){return this;} public Builder setContentText(String s){return this;}
 public Builder setCategory(String s){return this;} public Builder setAutoCancel(boolean b){return this;} public Builder setContentIntent(PendingIntent p){return this;} public Builder addAction(Action a){n.actions.add(a);return this;} public Notification build(){return n;}}}`, 'import java.util.*;');
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.java') ? [path.join(d, e.name)] : []);
const files = walk(path.join(out, 'src')).concat(walk(path.join(json, 'src/main/java/org/json')), path.join(__dirname, 'AlarmTest.java')), cls = path.join(out, 'cls');
fs.writeFileSync(path.join(out, 'Run.java'), `import javax.tools.*; public class Run { public static void main(String[] a) { System.exit(ToolProvider.getSystemJavaCompiler().run(null,null,null,a)); } }`);
cp.execFileSync('java', [path.join(out, 'Run.java'), '-encoding', 'UTF-8', '-nowarn', '-d', cls, ...files], { stdio: 'inherit' });
cp.execFileSync('java', ['-Dstdout.encoding=UTF-8', '-cp', cls, 'AlarmTest'], { stdio: 'inherit' });
