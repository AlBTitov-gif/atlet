package app.atlet.sync;

import android.app.job.*;
import android.content.*;
import java.util.concurrent.*;
import java.time.*;
import java.time.format.DateTimeFormatter;
import org.json.*;

public final class StepsJob extends JobService {
    static final ExecutorService queue = Executors.newSingleThreadExecutor();
    static final int ID = 731;
    private Future<?> current;
    private JobParameters running;

    static boolean schedule(Context ctx) {
        JobScheduler scheduler = ctx.getSystemService(JobScheduler.class);
        if (scheduler.getPendingJob(ID) != null) return true;
        JobInfo job = new JobInfo.Builder(ID,new ComponentName(ctx,StepsJob.class))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
            .setPeriodic(30L * 60 * 1000)
            .setPersisted(true).build();
        return scheduler.schedule(job) == JobScheduler.RESULT_SUCCESS;
    }
    static SharedPreferences state(Context ctx) {
        return ctx.getSharedPreferences("status",MODE_PRIVATE);
    }
    static String stamp() {
        return LocalDateTime.now().format(DateTimeFormatter.ofPattern("dd.MM HH:mm"));
    }
    static void report(Context ctx, String result) {
        state(ctx).edit().putString("status",stamp()+" · "+result).apply();
    }
    static void stop(Context ctx) {
        ctx.getSystemService(JobScheduler.class).cancel(ID);
        if (new Vault(ctx).clear()) state(ctx).edit().clear().apply();
        else report(ctx,"Не удалось удалить настройки. Очистите данные модуля.");
    }
    // Called only on queue. New credentials are not committed until Garmin accepts them.
    static void sync(Context ctx, String address, String key) {
        Vault vault = new Vault(ctx);
        boolean fresh = address != null;
        if (!fresh && !vault.connected()) return;
        try {
            JSONObject config = fresh ? Garmin.setup(address,key) : new JSONObject(vault.read());
            Garmin client = new Garmin(Garmin::https);
            LocalDate today = LocalDate.now(ZoneId.of("Europe/Moscow"));
            JSONObject days = client.totals(config,today,System.currentTimeMillis());
            if (Thread.currentThread().isInterrupted()) return;
            vault.write(config.toString());
            if (fresh) state(ctx).edit().clear().apply();
            if (!schedule(ctx)) throw new Garmin.Problem("Android не включил фоновую задачу. Нажмите «Проверить».");
            if (days.length() == 0) {
                report(ctx,"Нет шагов за последние 7 дней. Синхронизируйте часы с Garmin Connect.");
                return;
            }
            if (Thread.currentThread().isInterrupted()) return;
            client.publish(config,days);
            String summary = days.has(today.toString()) ? "Сегодня: "+days.getLong(today.toString())+" шагов" :
                "За сегодня пока нет данных";
            String delivered = stamp()+" · "+summary+" · дней: "+days.length();
            state(ctx).edit().putString("sent",delivered).putString("status","").apply();
        } catch (Garmin.Problem e) { report(ctx,e.getMessage()); }
          catch (java.io.IOException e) { report(ctx,"Ошибка сети. Проверьте интернет и доступ к Garmin."); }
          catch (JSONException | java.time.DateTimeException e) { report(ctx,"Не удалось прочитать ответ. Итоги не подтверждены."); }
          catch (Exception e) { report(ctx,"Не удалось выполнить проверку. Попробуйте подключить модуль снова."); }
    }
    @Override public boolean onStartJob(JobParameters args) {
        running = args;
        current = queue.submit(()->{
            sync(getApplicationContext(),null,null);
            getMainExecutorCompat().post(()->{
                if (running == args) {
                    running = null;
                    jobFinished(args,false);
                }
            });
        });
        return true;
    }
    private android.os.Handler getMainExecutorCompat() {
        return new android.os.Handler(getMainLooper());
    }
    @Override public boolean onStopJob(JobParameters args) {
        running = null;
        if (current != null) current.cancel(true);
        return true;
    }
}
