package app.atlet.personal;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.util.concurrent.*;
import java.io.*;
import org.json.*;

public final class Main extends Activity {
    private static final String HOME = "https://atlet.invalid/";
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private WebView web;
    private Vault vault;
    private Garmin api = new Garmin();
    private int generation;
    private boolean busy;
    private long last;
    private ValueCallback<Uri[]> chooser;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        vault = new Vault(this);
        web = new WebView(this);
        setContentView(web);
        web.setOnApplyWindowInsetsListener((v,i)->{
            v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),
                i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());
            return i.consumeSystemWindowInsets();
        });
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = cb;
                try { startActivityForResult(params.createIntent(), 1); }
                catch (ActivityNotFoundException ex) { chooser = null; cb.onReceiveValue(null); }
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) { return true; }
            @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest r) {
                Uri u = r.getUrl();
                String file = u.getPath();
                if (u.toString().startsWith(HOME) && file != null && !file.contains("..")
                        && file.matches("/(index[.]html|(js|css|assets|icons)/.+)")) {
                    String mime = file.endsWith(".js") ? "application/javascript" :
                        file.endsWith(".html") ? "text/html" : file.endsWith(".css") ? "text/css" :
                        file.endsWith(".svg") ? "image/svg+xml" : file.endsWith(".webp") ? "image/webp" : "image/png";
                    try { return new WebResourceResponse(mime,"UTF-8",getAssets().open(file.substring(1))); }
                    catch(IOException ignored) {}
                }
                return new WebResourceResponse("text/plain","UTF-8",null);
            }
        });
        web.addJavascriptInterface(new Bridge(),"AtletPersonal");
        web.loadUrl(HOME+"index.html");
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request,result,data);
        if (chooser != null && request == 1) {
            chooser.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result,data));
            chooser = null;
        }
    }
    public final class Bridge {
        @JavascriptInterface public boolean connected() { return vault.connected(); }
        @JavascriptInterface public void sync(boolean manual) { runOnUiThread(()->fetch(null,manual)); }
        @JavascriptInterface public void keyPage() {
            runOnUiThread(()->{
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW,
                        Uri.parse("https://connect.garmin.com/app/settings/personalApiToken")));
                } catch (ActivityNotFoundException e) { notice("Откройте Garmin Connect в браузере"); }
            });
        }
        @JavascriptInterface public void setup() { runOnUiThread(()->dialog()); }
    }
    private void dialog() {
        EditText field = new EditText(this);
        field.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        field.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        field.setHint("Personal API Key");
        AlertDialog.Builder b = new AlertDialog.Builder(this).setTitle("Личный ключ Garmin")
            .setMessage("Только свой ключ, не пароль. Хранится на этом телефоне. Подключайте только свой аккаунт, чтобы не смешать шаги.")
            .setView(field).setNegativeButton("Отмена",null)
            .setPositiveButton("Проверить",(d,n)->{
                String key = field.getText().toString().trim();
                field.setText("");
                if (!key.matches("[!-~]{8,4096}")) { notice("Проверьте ключ"); return; }
                fetch(key,true);
            });
        if (vault.connected()) b.setNeutralButton("Отключить",(d,n)->{
            generation++;
            busy = false;
            api = new Garmin();
            if (vault.clear()) send("Отключено. Записанные шаги сохранены.",null);
            else notice("Ошибка удаления ключа");
        });
        AlertDialog dialog = b.create();
        dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.show();
    }
    private void notice(String text) { Toast.makeText(this,text,Toast.LENGTH_LONG).show(); }
    private void send(String message, JSONArray days) {
        if (isDestroyed()) return;
        web.evaluateJavascript("window.atletDays?.("+JSONObject.quote(message)+","+days+")",null);
    }
    private void fetch(String candidate, boolean manual) {
        if (isDestroyed() || (candidate == null && !vault.connected())) return;
        long now = android.os.SystemClock.elapsedRealtime();
        if (candidate == null && (busy || (!manual && last != 0 && now-last < 900000))) return;
        busy = true;
        last = now;
        int ticket = ++generation;
        Garmin client = candidate == null ? api : new Garmin();
        send("Проверяем Garmin…",null);
        worker.execute(()->{
            try {
                JSONArray rows = client.days(candidate == null ? vault.read() : candidate);
                runOnUiThread(()->{
                    if (ticket != generation || isDestroyed()) return;
                    busy = false;
                    if (candidate != null) {
                        try { vault.write(candidate); api = client; }
                        catch(Exception e) { send("Не удалось сохранить ключ",null); return; }
                    }
                    send("",rows);
                });
            } catch(Exception e) {
                String error = e instanceof Garmin.Status ? "Ответ Garmin " + ((Garmin.Status)e).code :
                    e instanceof JSONException ? "Неизвестный формат ответа Garmin" :
                    e instanceof IOException ? "Нет соединения с Garmin" : "Проверьте личный ключ";
                runOnUiThread(()->{
                    if (ticket != generation || isDestroyed()) return;
                    busy = false;
                    send(error + (candidate != null ? ". Новый ключ не сохранён." : ". Шаги сохранены без изменений."),null);
                });
            }
        });
    }
    @Override protected void onDestroy() {
        generation++;
        worker.shutdownNow();
        web.destroy();
        super.onDestroy();
    }
}
