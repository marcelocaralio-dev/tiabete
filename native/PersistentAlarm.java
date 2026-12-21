package __PKG__;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.Build;
import org.json.JSONObject;
import java.util.*;

/* Alarme persistente: repete o aviso até "Concluída" ou "Desativar", sem abrir o app.
   at = próximo disparo · base = horário original da ocorrência · days = bits dom..sáb (0 = aviso único) */
public class PersistentAlarm extends BroadcastReceiver {
    private static final String FIRE = "gluxo.FIRE", DONE = "gluxo.DONE", OFF = "gluxo.OFF", CH = "persist";

    private static SharedPreferences sp(Context c) { return c.getSharedPreferences("gluxo_persist", Context.MODE_PRIVATE); }
    private static SharedPreferences events(Context c) { return c.getSharedPreferences("gluxo_persist_ev", Context.MODE_PRIVATE); }

    /** Recebe a lista completa; o que não mudou continua como está (não duplica nem reinicia). */
    public static void sync(Context c, org.json.JSONArray list) throws Exception {
        Set<String> keep = new HashSet<>();
        long now = System.currentTimeMillis();
        for (int n = 0; n < list.length(); n++) {
            JSONObject w = list.getJSONObject(n);
            int id = w.getInt("id");
            keep.add(String.valueOf(id));
            String sig = w.getString("title") + w.getString("body") + w.getInt("hour") + ":" + w.getInt("minute") + "/" + w.getInt("days") + "/" + w.getInt("min");
            long after = Math.max(now, w.optLong("doneUntil"));
            String raw = sp(c).getString(String.valueOf(id), null);
            JSONObject o = raw == null ? null : new JSONObject(raw);
            if (o == null || !sig.equals(o.optString("sig")) || o.getLong("base") <= w.optLong("doneUntil")) {
                Calendar k = Calendar.getInstance();
                k.set(Calendar.HOUR_OF_DAY, w.getInt("hour"));
                k.set(Calendar.MINUTE, w.getInt("minute"));
                k.set(Calendar.SECOND, 0);
                k.set(Calendar.MILLISECOND, 0);
                long at = k.getTimeInMillis();
                if (at <= after || (w.getInt("days") & (1 << (k.get(Calendar.DAY_OF_WEEK) - 1))) == 0) at = nextDay(at, w.getInt("days"), after);
                /* mudou só o texto ou o intervalo de um alarme que já está tocando: continua tocando */
                boolean ringing = o != null && o.getLong("base") <= now && o.getLong("base") > w.optLong("doneUntil");
                long base = ringing ? o.getLong("base") : at;
                if (ringing) at = now + w.getInt("min") * 60000L;
                cancel(c, id);
                save(c, id, w.put("sig", sig).put("base", base).put("at", at));
                arm(c, id, at);
            } else {
                long snooze = w.optLong("snooze");
                if (snooze > now && o.getLong("base") <= now && o.getLong("at") < snooze) {
                    nm(c).cancel("persist", id);
                    save(c, id, o.put("at", snooze));
                    arm(c, id, snooze);
                } else arm(c, id, Math.max(o.getLong("at"), now + 1000));
            }
        }
        for (String key : new ArrayList<>(sp(c).getAll().keySet())) if (!keep.contains(key)) cancel(c, Integer.parseInt(key));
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
        if (Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) { restore(c); return; }
        int id = i.getData() == null ? -1 : Integer.parseInt(i.getData().getSchemeSpecificPart());
        try {
            String raw = sp(c).getString(String.valueOf(id), null);
            if (raw == null) return; /* já concluído ou desativado */
            JSONObject o = new JSONObject(raw);
            if (FIRE.equals(a)) {
                show(c, id, o);
                long next = System.currentTimeMillis() + o.getInt("min") * 60000L;
                save(c, id, o.put("at", next));
                arm(c, id, next);
            } else if (DONE.equals(a) || OFF.equals(a)) {
                /* fila que o app lê ao abrir para registrar a conclusão ou desligar a opção */
                JSONObject ev = new JSONObject().put("type", DONE.equals(a) ? "done" : "off").put("key", o.getString("key")).put("base", o.getLong("base"));
                events(c).edit().putString(id + ":" + System.currentTimeMillis(), ev.toString()).commit();
                long next = DONE.equals(a) ? nextDay(o.getLong("base"), o.getInt("days"), System.currentTimeMillis()) : 0;
                cancel(c, id);
                if (next > 0) { save(c, id, o.put("at", next).put("base", next)); arm(c, id, next); }
            }
        } catch (Exception e) { android.util.Log.e("GLUXO", "alarme persistente", e); }
    }

    public static void restore(Context c) {
        for (Map.Entry<String, ?> e : sp(c).getAll().entrySet()) {
            try {
                long at = new JSONObject((String) e.getValue()).getLong("at");
                arm(c, Integer.parseInt(e.getKey()), Math.max(at, System.currentTimeMillis() + 5000));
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
            nm(c).createNotificationChannel(new NotificationChannel(CH, "Alarmes persistentes", NotificationManager.IMPORTANCE_HIGH));
            b = new Notification.Builder(c, CH);
        } else b = new Notification.Builder(c).setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        Intent open = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        b.setSmallIcon(c.getApplicationInfo().icon).setContentTitle(o.getString("title")).setContentText(o.getString("body"))
         .setCategory(Notification.CATEGORY_ALARM).setAutoCancel(false)
         .setContentIntent(PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_IMMUTABLE))
         .addAction(new Notification.Action.Builder(null, "Marcar como concluída", pi(c, DONE, id)).build())
         .addAction(new Notification.Action.Builder(null, "Desativar alarme", pi(c, OFF, id)).build());
        nm(c).cancel("persist", id); /* recria para tocar de novo */
        nm(c).notify("persist", id, b.build());
    }
}
