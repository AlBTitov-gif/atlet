package app.atlet.sync;

import android.app.*;
import android.app.job.JobScheduler;
import android.content.*;
import android.net.Uri;
import android.os.Bundle;
import android.view.*;
import android.webkit.*;
import java.io.*;
import org.json.JSONObject;

public final class Main extends Activity {
    private WebView web;
    private boolean busy;
    private final SharedPreferences.OnSharedPreferenceChangeListener listener = (p,k)->render();

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        web = new WebView(this);
        web.setBackgroundColor(0xff101214);
        web.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        web.setSaveEnabled(false);
        setContentView(web);
        web.setOnApplyWindowInsetsListener((v,i)->{
            v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),
                i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());
            return i.consumeSystemWindowInsets();
        });
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) { return true; }
            @Override public void onPageFinished(WebView w,String url) { render(); }
        });
        web.addJavascriptInterface(new Controls(),"Steps");
        try (InputStream in=getAssets().open("setup.html"); ByteArrayOutputStream out=new ByteArrayOutputStream()) {
            byte[] buf = new byte[4096];
            for (int n; (n=in.read(buf))!=-1;) out.write(buf,0,n);
            web.loadDataWithBaseURL("https://setup.invalid/",out.toString("UTF-8"),"text/html","UTF-8",null);
        } catch (IOException e) { finish(); }
    }
    private void render() {
        if (isDestroyed() || web == null) return;
        SharedPreferences p=StepsJob.state(this);
        boolean active=new Vault(this).connected();
        boolean scheduled=getSystemService(JobScheduler.class).getPendingJob(StepsJob.ID)!=null;
        String status=p.getString("status","");
        if (active && !scheduled) status="Фоновая задача выключена. Нажмите «Проверить».";
        web.evaluateJavascript("window.showState && showState("+active+","+busy+","+
            JSONObject.quote(status)+","+JSONObject.quote(p.getString("sent",""))+")",null);
    }
    private void runTask(Runnable work) {
        if (busy || isDestroyed()) return;
        busy=true;
        render();
        StepsJob.queue.execute(()->{
            try { work.run(); }
            finally { runOnUiThread(()->{ busy=false; render(); }); }
        });
    }
    public final class Controls {
        @JavascriptInterface public void start(String address,String key) {
            runOnUiThread(()->runTask(()->StepsJob.sync(getApplicationContext(),address,key)));
        }
        @JavascriptInterface public void check() {
            runOnUiThread(()->runTask(()->StepsJob.sync(getApplicationContext(),null,null)));
        }
        @JavascriptInterface public void stop() {
            runOnUiThread(()->runTask(()->StepsJob.stop(getApplicationContext())));
        }
        @JavascriptInterface public void open(boolean garmin) {
            runOnUiThread(()->{
                String url=garmin ? "https://connect.garmin.com/app/settings/personalApiToken" :
                    "https://albtitov-gif.github.io/atlet/";
                try { startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url))); }
                catch(ActivityNotFoundException e) { StepsJob.report(Main.this,"Откройте страницу в браузере."); }
            });
        }
    }
    @Override protected void onResume() {
        super.onResume();
        StepsJob.state(this).registerOnSharedPreferenceChangeListener(listener);
        render();
    }
    @Override protected void onPause() {
        StepsJob.state(this).unregisterOnSharedPreferenceChangeListener(listener);
        super.onPause();
    }
    @Override protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
