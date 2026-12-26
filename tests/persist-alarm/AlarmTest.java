import app.test.*;
import android.app.*;
import android.content.*;
import org.json.*;

/* Motor PersistentAlarm sobre um Android SIMULADO (stubs gerados por run.js). Não substitui o teste em aparelho. */
public class AlarmTest {
    static int fails = 0;
    static void ok(boolean c, String m) { System.out.println((c ? "OK    " : "FALHA ") + m); if (!c) fails++; }
    static Context ctx = new Context();
    static final int ID = 500001;

    static JSONArray items(int min) {
        return new JSONArray().put(new JSONObject().put("id", ID).put("ref", "plan:a@08:00").put("key", "a@08:00")
            .put("title", "GLUXO").put("body", "Remédio").put("hour", 8).put("minute", 0).put("days", 127).put("min", min));
    }
    static void sync(int min) throws Exception { PersistentAlarm.sync(ctx, "plan", items(min), null, null); }
    /* cada disparo usa um receiver e um contexto novos, como com o app fechado */
    static void send(PendingIntent p) { new PersistentAlarm().onReceive(new Context(), p.intent); }
    static PendingIntent alarm() { return AlarmManager.set.values().iterator().next().op; }
    static long at() { return AlarmManager.set.values().iterator().next().at; }
    static void boot(String action) { new PersistentAlarm().onReceive(new Context(), new Intent().setAction(action)); }
    static void reset() throws Exception { ctx.wipe(); AlarmManager.set.clear(); NotificationManager.shown.clear(); NotificationManager.posts = 0; NotificationManager.allowed = true; AlarmManager.exact = true; }
    static PendingIntent button(String title) {
        for (Notification.Action a : NotificationManager.shown.values().iterator().next().actions) if (a.title.equals(title)) return a.intent;
        return null;
    }

    public static void main(String[] args) throws Exception {
        /* já cumprido pelo histórico: pula só hoje; excluir o registro devolve a ocorrência */
        {
            reset(); java.util.Calendar k = java.util.Calendar.getInstance(); k.add(java.util.Calendar.MINUTE, 90);
            JSONArray l = items(0); l.getJSONObject(0).put("hour", k.get(java.util.Calendar.HOUR_OF_DAY)).put("minute", k.get(java.util.Calendar.MINUTE)).put("days", 127);
            java.util.Calendar e = java.util.Calendar.getInstance(); e.set(java.util.Calendar.HOUR_OF_DAY, 23); e.set(java.util.Calendar.MINUTE, 59); e.set(java.util.Calendar.SECOND, 59);
            JSONArray d = new JSONArray(l.toString()); d.getJSONObject(0).put("doneUntil", e.getTimeInMillis()); l.getJSONObject(0).put("doneUntil", 0);
            for (int min : new int[] { 0, 5 }) {
                reset(); l.getJSONObject(0).put("min", min); d.getJSONObject(0).put("min", min);
                PersistentAlarm.sync(ctx, "plan", new JSONArray(d.toString()), null, null);
                ok(at() > e.getTimeInMillis(), "cumprido: não toca mais hoje (repetição " + min + ")");
                boot(Intent.ACTION_BOOT_COMPLETED); ok(at() > e.getTimeInMillis(), "cumprido: segue assim após reiniciar");
                PersistentAlarm.sync(ctx, "plan", new JSONArray(l.toString()), null, null);
                ok(at() <= k.getTimeInMillis(), "registro excluído: a ocorrência de hoje volta (repetição " + min + ")");
            }
            reset();
        }
        reset(); sync(5);
        ok(AlarmManager.set.size() == 1 && at() > System.currentTimeMillis() && NotificationManager.posts == 0, "agenda o horário original sem avisar antes");
        sync(5); sync(5);
        ok(AlarmManager.set.size() == 1, "sincronizar de novo não duplica alarmes");
        for (int i = 0; i < 3; i++) {
            long before = System.currentTimeMillis(); send(alarm());
            ok(Math.abs(at() - before - 300000) < 2000, "repetição " + (i + 1) + " em 5 min, com o app fechado");
        }
        ok(NotificationManager.shown.size() == 1 && NotificationManager.posts == 3, "uma única notificação na tela após 3 avisos");
        sync(10); long t = System.currentTimeMillis(); send(alarm());
        ok(Math.abs(at() - t - 600000) < 2000 && AlarmManager.set.size() == 1, "mudança de intervalo passa a valer (10 min)");

        PendingIntent old = alarm(); send(button("Marcar como concluída"));
        ok(NotificationManager.shown.isEmpty() && at() > System.currentTimeMillis() + 600000, "concluir: tira o aviso e só resta o próximo dia");
        ok(android.webkit.WebView.html.contains("\"type\":\"done\"") && BroadcastReceiver.finished > 0, "concluir: dispara a gravação em segundo plano e encerra o receiver");
        JSONArray ev = PersistentAlarm.drain(ctx);
        ok(ev.length() == 1 && ev.getJSONObject(0).getString("type").equals("done") && PersistentAlarm.drain(ctx).length() == 0, "concluir: fica um evento na fila, entregue uma vez");

        reset(); sync(5); send(alarm()); send(button("Desativar alarme"));
        ok(NotificationManager.shown.isEmpty() && at() > System.currentTimeMillis() + 600000, "desativar: para as repetições imediatamente");
        ok(PersistentAlarm.drain(ctx).getJSONObject(0).getString("type").equals("off"), "desativar: registra o evento");
        send(alarm()); long next = at();
        ok(next - System.currentTimeMillis() > 600000 && button("Desativar alarme") == null, "desativar: horário normal continua, sem repetir");

        for (String[] b : new String[][] { { Intent.ACTION_BOOT_COMPLETED, "reinicialização" }, { Intent.ACTION_MY_PACKAGE_REPLACED, "atualização do app" }, { "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED", "nova permissão de alarme exato" } }) {
            reset(); sync(5); send(alarm()); AlarmManager.set.clear(); boot(b[0]);
            ok(AlarmManager.set.size() == 1, "restaura o alarme após " + b[1]);
            boot(b[0]); ok(AlarmManager.set.size() == 1, "não duplica após " + b[1]);
        }
        reset(); sync(5); send(alarm()); send(button("Marcar como concluída")); long kept = at(); AlarmManager.set.clear(); boot(Intent.ACTION_BOOT_COMPLETED);
        ok(at() == kept, "reiniciar depois de concluir não ressuscita a repetição");
        boot(Intent.ACTION_TIMEZONE_CHANGED);
        ok(at() == kept, "mudança de fuso depois de concluir não antecipa o próximo");

        /* insulina: três botões curtos, cada um com a sua ação; medição (acima) segue com os textos de sempre */
        for (String label : new String[] { "Apliquei", "Registrar", "Desativar" }) {
            reset(); JSONArray l = items(5);
            l.getJSONObject(0).put("nav", "gluxo://nav?d=i").put("rec", new org.json.JSONObject().put("occ", "x|{day}"));
            PersistentAlarm.sync(ctx, "plan", l, null, null); send(alarm());
            PendingIntent p = button(label);
            ok(p != null && NotificationManager.shown.values().iterator().next().actions.size() == 3, "insulina: botão " + label);
            if (label.equals("Registrar")) ok("gluxo.NAV".equals(p.intent.getAction()), "insulina: Registrar abre o app");
            else { send(p); ok(PersistentAlarm.drain(ctx).getJSONObject(0).getString("type").equals(label.equals("Apliquei") ? "done" : "off"), "insulina: ação de " + label); }
        }

        /* som: canais novos com o Playful Blip, herdando as escolhas do canal antigo */
        {
            java.util.Map<String, android.app.NotificationChannel> ch = NotificationManager.channels;
            ch.clear(); GluxoSound.ensure(ctx);
            ok(ch.size() == 8 && ch.values().stream().allMatch(x -> x.getSound().toString().endsWith("/raw/gluxo_notification")), "som: instalação nova cria os 8 canais com o Playful Blip");
            ok(ch.get("insrem_som").shouldVibrate() && !ch.get("persist_som").shouldVibrate(), "som: vibração de instalação nova igual à de antes");
            ch.clear();
            android.app.NotificationChannel mudo = new android.app.NotificationChannel("insrem", "x", 0); mudo.setSound(null, null); ch.put("insrem", mudo);
            android.app.NotificationChannel meu = new android.app.NotificationChannel("pos", "x", 2); meu.setSound(android.net.Uri.parse("content://meu"), null); ch.put("pos", meu);
            ch.put("persist", new android.app.NotificationChannel("persist", "x", 4));
            GluxoSound.ensure(ctx);
            ok(ch.get("insrem_som").getImportance() == 0 && ch.get("insrem_som").getSound() == null, "som: canal bloqueado/silenciado continua assim");
            ok(ch.get("pos_som").getImportance() == 2 && ch.get("pos_som").getSound().toString().equals("content://meu"), "som: toque e importância escolhidos são mantidos");
            ok(ch.get("persist_som").getSound().toString().endsWith("gluxo_notification"), "som: canal no toque padrão passa a usar o Playful Blip");
            ok(ch.containsKey("insrem") && ch.get("insrem").getName().endsWith("(antigo)"), "som: canal antigo é mantido e identificado");
            ch.get("persist_som").setSound(null, null); GluxoSound.ensure(ctx);
            ok(ch.get("persist_som").getSound() == null, "som: rodar de novo não desfaz a escolha");
        }

        reset(); PersistentAlarm.sync(ctx, "plan", new JSONArray(), null, null);
        sync(5); PersistentAlarm.sync(ctx, "plan", new JSONArray(), null, null);
        ok(AlarmManager.set.isEmpty(), "desligar a opção no app cancela o agendamento");

        reset(); AlarmManager.exact = false; sync(5);
        ok(AlarmManager.set.size() == 1 && !alarm().exactUsed, "alarme exato negado: agenda aproximado, sem erro");
        reset(); sync(5); ok(alarm().exactUsed, "alarme exato concedido: agenda exato");
        reset(); NotificationManager.allowed = false; sync(5); send(alarm());
        ok(NotificationManager.shown.isEmpty() && AlarmManager.set.size() == 1, "notificações negadas: nada aparece e a repetição segue agendada");
        NotificationManager.allowed = true; send(alarm());
        ok(NotificationManager.shown.size() == 1, "notificações concedidas depois: volta a avisar");

        reset(); sync(5);
        {
            int id = items(5).getJSONObject(0).getInt("id");
            org.json.JSONObject st = PersistentAlarm.status(ctx, new JSONArray().put(id).put(id + 999));
            ok(st.getJSONArray("armed").length() == 1 && st.getJSONArray("armed").getInt(0) == id && st.getJSONArray("done").length() == 0, "status: informa só o alarme que existe");
        }

        /* véspera tocando e dose registrada no app: doneUntil = horário de ontem encerra a repetição */
        {
            reset(); java.util.Calendar k = java.util.Calendar.getInstance(); k.add(java.util.Calendar.MINUTE, 90);
            JSONArray l = items(5); l.getJSONObject(0).put("hour", k.get(java.util.Calendar.HOUR_OF_DAY)).put("minute", k.get(java.util.Calendar.MINUTE));
            PersistentAlarm.sync(ctx, "plan", new JSONArray(l.toString()), null, null);
            SharedPreferences p = ctx.getSharedPreferences("gluxo_persist", 0); JSONObject o = new JSONObject(p.getString(String.valueOf(ID), null));
            long today = o.getLong("base"), yest = today - 86400000L; p.edit().putString(String.valueOf(ID), o.put("base", yest).put("at", System.currentTimeMillis()).toString()).commit();
            send(alarm()); ok(NotificationManager.shown.size() == 1, "alarme da véspera segue tocando enquanto pendente");
            l.getJSONObject(0).put("doneUntil", yest); PersistentAlarm.sync(ctx, "plan", new JSONArray(l.toString()), null, null);
            ok(NotificationManager.shown.isEmpty() && at() > System.currentTimeMillis() + 600000, "registrada no app: para de tocar e fica só o próximo horário");
        }

        System.out.println(fails == 0 ? "TODOS OS TESTES DO MOTOR PASSARAM" : fails + " falha(s)");
        System.exit(fails == 0 ? 0 : 1);
    }
}
