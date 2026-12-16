package app.atlet.personal;

import java.net.URL;
import javax.net.ssl.HttpsURLConnection;
import java.io.*;
import java.time.LocalDate;
import org.json.*;
import static java.nio.charset.StandardCharsets.UTF_8;

final class Garmin {
    private static final String HOST = "https://personal.connectapi.garmin.com";
    private String bearer;
    private long issued;

    static final class Status extends IOException {
        final int code;
        Status(int code) { this.code = code; }
    }
    private JSONObject request(String path, String auth, boolean post) throws Exception {
        HttpsURLConnection c = (HttpsURLConnection) new URL(HOST + path).openConnection();
        try {
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(12000);
            c.setReadTimeout(15000);
            c.setUseCaches(false);
            c.setRequestMethod(post ? "POST" : "GET");
            c.setRequestProperty("Authorization", auth);
            c.setRequestProperty("Accept", "application/json");
            if (post) {
                c.setDoOutput(true);
                c.setFixedLengthStreamingMode(0);
                c.getOutputStream().close();
            }
            int status = c.getResponseCode();
            if (status != 200) throw new Status(status);
            try (InputStream in = c.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buf = new byte[8192];
                for (int n; (n = in.read(buf)) != -1;) {
                    if (out.size() + n > 4000000) throw new IOException();
                    out.write(buf, 0, n);
                }
                return new JSONObject(new String(out.toByteArray(), UTF_8));
            }
        } finally { c.disconnect(); }
    }
    private void authorize(String key) throws Exception {
        JSONObject response = request("/personalapitoken-service/personal-api/personal-api-key/token",
            "ApiKey " + key, true);
        String token = response.optString("access_token", response.optString("accessToken", ""));
        if (token.isEmpty() || token.equals("null")) throw new JSONException("token");
        bearer = token;
        issued = android.os.SystemClock.elapsedRealtime();
    }
    JSONArray days(String key) throws Exception {
        if (bearer == null || android.os.SystemClock.elapsedRealtime() - issued >= 23L*3600000)
            authorize(key);
        LocalDate today = LocalDate.now();
        String path = "/usersummary-service/v2/dailysummaries?startDate=" + today.minusDays(6) + "&endDate=" + today;
        JSONObject data;
        try { data = request(path, "Bearer " + bearer, false); }
        catch (Status e) {
            if (e.code != 401) throw e;
            authorize(key);
            data = request(path, "Bearer " + bearer, false);
        }
        JSONArray rows = data.getJSONArray("data"), result = new JSONArray();
        for (int i=0; i<rows.length(); i++) {
            JSONObject row = rows.getJSONObject(i);
            if (row.isNull("totalSteps") || !"garmin".equalsIgnoreCase(row.optString("source","garmin"))) continue;
            result.put(new JSONObject().put("calendarDate",row.getString("calendarDate"))
                .put("totalSteps",row.get("totalSteps")));
        }
        return result;
    }
}
