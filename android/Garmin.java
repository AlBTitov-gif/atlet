package app.atlet.sync;

import java.io.*;
import java.net.URL;
import java.time.*;
import java.util.regex.*;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;
import static java.nio.charset.StandardCharsets.UTF_8;

final class Garmin {
    static final String RECEIVER = "https://atlet-steps.albtitov.workers.dev/steps";
    private static final String HOST = "https://personal.connectapi.garmin.com";
    private static final Pattern PAIR = Pattern.compile(Pattern.quote(RECEIVER) +
        "\\?token=([A-Za-z0-9_-]{9,128})(?:&date=[^&]*&steps=[^&]*)?");
    interface Transport {
        String call(String url, String auth, String body) throws Exception;
    }
    static class Problem extends Exception {
        Problem(String message) { super(message); }
    }
    static final class Status extends Problem {
        final int code;
        Status(int code, boolean garmin) {
            super((garmin ? "Garmin" : "Приёмник") + " · " + code +
                (garmin && code == 401 ? ". Проверьте срок личного ключа." :
                 code == 429 ? ". Достигнут лимит запросов. Повторим позже." : ""));
            this.code = code;
        }
    }

    // Only the two hard-coded Garmin endpoints receive Authorization.
    static String https(String url, String auth, String body) throws Exception {
        if (Thread.currentThread().isInterrupted()) throw new InterruptedException();
        HttpsURLConnection c = (HttpsURLConnection) new URL(url).openConnection();
        try {
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(12000);
            c.setReadTimeout(15000);
            c.setUseCaches(false);
            if (auth != null) c.setRequestProperty("Authorization", auth);
            c.setRequestProperty("Accept", "*/*");
            if (body != null) {
                c.setRequestMethod("POST");
                c.setDoOutput(true);
                if (!body.isEmpty()) c.setRequestProperty("Content-Type","application/json");
                byte[] bytes = body.getBytes(UTF_8);
                c.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream out = c.getOutputStream()) { out.write(bytes); }
            }
            int status = c.getResponseCode();
            if (status != 200) throw new Status(status, auth != null);
            try (InputStream in = c.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buf = new byte[8192];
                for (int n; (n = in.read(buf)) != -1;) {
                    if (out.size() + n > 4000000) throw new IOException();
                    out.write(buf, 0, n);
                }
                return new String(out.toByteArray(), UTF_8);
            }
        } finally { c.disconnect(); }
    }

    static JSONObject setup(String address, String key) throws Exception {
        Matcher match = PAIR.matcher(address.trim());
        if (!match.matches()) throw new Problem("Скопируйте весь адрес из своего профиля «Атлета».");
        if (!key.matches("[!-~]{8,4096}") || key.contains("://") || key.equals(match.group(1)))
            throw new Problem("Вставьте личный ключ Garmin во второе поле.");
        return new JSONObject().put("receiver",match.group(1)).put("key",key);
    }

    private final Transport wire;
    Garmin(Transport transport) { wire = transport; }

    private void authorize(JSONObject config, long now) throws Exception {
        String jwt = wire.call(HOST + "/personalapitoken-service/personal-api/personal-api-key/token",
            "ApiKey " + config.getString("key"), "").trim();
        if (!jwt.matches("[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+"))
            throw new Problem("Garmin не вернул токен доступа.");
        config.put("bearer",jwt).put("issued",now);
    }

    JSONObject totals(JSONObject config, LocalDate today, long now) throws Exception {
        long age = now - config.optLong("issued",0);
        if (!config.has("bearer") || age < 0 || age >= 23L*3600000) authorize(config,now);
        LocalDate start = today.minusDays(6);
        String url = HOST + "/usersummary-service/v2/dailysummaries?startDate=" + start + "&endDate=" + today;
        String raw;
        try { raw = wire.call(url, "Bearer " + config.getString("bearer"), null); }
        catch (Status e) {
            if (e.code != 401) throw e;
            authorize(config,now);
            raw = wire.call(url, "Bearer " + config.getString("bearer"), null);
        }
        JSONArray rows = new JSONObject(raw).getJSONArray("data");
        JSONObject days = new JSONObject();
        for (int i=0; i<rows.length(); i++) {
            JSONObject row = rows.getJSONObject(i);
            if (row.isNull("totalSteps") || !"garmin".equalsIgnoreCase(row.optString("source","garmin"))) continue;
            String date = row.getString("calendarDate");
            LocalDate d = LocalDate.parse(date);
            Object value = row.get("totalSteps");
            if (!(value instanceof Integer || value instanceof Long) || d.isAfter(today) || d.isBefore(start))
                throw new Problem("Проверьте даты и формат данных Garmin.");
            long steps = ((Number)value).longValue();
            if (steps < 0 || steps > 100000 || (days.has(date) && days.getLong(date) != steps))
                throw new Problem("Проверьте итог шагов за " + date + ".");
            days.put(date, steps);
        }
        return days;
    }

    void publish(JSONObject config, JSONObject days) throws Exception {
        if (days.length() == 0) return;
        String token = config.getString("receiver");
        if (!token.matches("[A-Za-z0-9_-]{9,128}")) throw new Problem("Заново свяжите модуль с «Атлетом».");
        String body = new JSONObject().put("steps",days).toString();
        String reply = wire.call(RECEIVER + "?token=" + token + "&import=history", null, body);
        JSONObject ack = new JSONObject(reply);
        if (!ack.optBoolean("ok") || ack.optInt("days") != days.length())
            throw new Problem("Приёмник не подтвердил запись всех дней.");
    }
}
