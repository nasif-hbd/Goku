package online.ylarena.holyglowup;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.Paint;
import android.graphics.drawable.GradientDrawable;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup.LayoutParams;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.nio.charset.StandardCharsets;

/** The window. It shows the site, and what the site can't do by itself in an app it asks of `HolyGlowUp`, see Ways. */
public final class MainActivity extends Activity {
  static final String PATH = "path";
  private static final int ASKED = 1;
  /** Runs in every page. It tells the window which colours the page has at its top and bottom, now and whenever its look changes. */
  private static final String PAGE = "(() => { if (window.tellGrounds) return tellGrounds();"
      + "const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });"
      + "const rgb = (colour) => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = colour; pen.fillRect(0, 0, 1, 1); return pen.getImageData(0, 0, 1, 1).data; };"
      + "const at = (y) => { for (let e = document.elementFromPoint(innerWidth / 2, y); e; e = e.parentElement) {"
      + " const c = rgb(getComputedStyle(e).backgroundColor); if (c[3] === 255) return c; } return null; };"
      + "const meta = document.querySelector('meta[name=theme-color]');"
      + "const number = (c) => (c[0] << 16) | (c[1] << 8) | c[2];"
      + "window.tellGrounds = () => { const top = (meta && rgb(meta.content)) || at(1); if (top) HolyGlowUp.grounds(number(top), number(at(innerHeight - 2) || top)); };"
      + "let later; const soon = () => { clearTimeout(later); later = setTimeout(tellGrounds, 120); };"
      + "const watch = new MutationObserver(soon); watch.observe(document.documentElement, { attributes: true });"
      + "if (meta) watch.observe(meta, { attributes: true });"
      // Some things that a browser does by itself and a window of an app doesn't: keeping the files a page makes, and the screen on.
      + "const files = new Map(); const make = URL.createObjectURL;"
      + "URL.createObjectURL = (file) => { const url = make.call(URL, file); files.set(url, file); return url; };"
      + "window.saveForApp = async (url) => { const file = files.get(url); if (!file) return;"
      + " HolyGlowUp.save(file.name || 'Holy Glow Up', file.type, await file.text()); };"
      + "if (!navigator.wakeLock) Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => {"
      + " HolyGlowUp.awake(true); return { release: async () => HolyGlowUp.awake(false) }; } } });"
      + "addEventListener('resize', soon); addEventListener('load', soon); tellGrounds(); })()";

  private static WeakReference<MainActivity> open = new WeakReference<>(null);

  private SharedPreferences kept;
  private Window window;
  private WebView web;
  private View offline;
  private boolean failed;
  private String last = BuildConfig.SITE + "/today"; // what a new WebView has to open
  private long goneAt;
  private boolean ready;
  private String plan; // of the reminders that wait for the permission
  private boolean waits; // until somebody comes back from the settings
  private ConnectivityManager.NetworkCallback whenOnline;

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    open = new WeakReference<>(this);
    kept = getSharedPreferences("window", MODE_PRIVATE);

    getWindow().setDecorFitsSystemWindows(false);
    getWindow().setStatusBarColor(Color.TRANSPARENT);
    getWindow().setNavigationBarColor(Color.TRANSPARENT);
    getWindow().setNavigationBarContrastEnforced(false);

    window = new Window(this);
    offline = offlinePage();
    setContentView(window);
    window.setGrounds(kept.getInt("top", 0xff0a0a0b), kept.getInt("bottom", 0xff0a0a0b));
    makeWeb();
    window.addView(offline, new FrameLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT));
    // The picture of the start stays until there is a page to see, or none comes.
    window.getViewTreeObserver().addOnPreDrawListener(() -> ready);
    window.postDelayed(() -> ready = true, 6000);

    String path = pathIn(getIntent());
    if (state == null || path != null || web.restoreState(state) == null) web.loadUrl(BuildConfig.SITE + (path == null ? "/today" : path));
    Reminders.plan(this);

    whenOnline = new ConnectivityManager.NetworkCallback() {
      @Override
      public void onAvailable(Network network) {
        runOnUiThread(() -> { if (failed) again(); });
      }
    };
    getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(whenOnline);
  }

  private void makeWeb() {
    web = new WebView(this);
    web.setBackgroundColor(Color.TRANSPARENT);
    web.setOverScrollMode(View.OVER_SCROLL_NEVER);
    WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
    WebSettings settings = web.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setUseWideViewPort(true);
    settings.setLoadWithOverviewMode(true);
    settings.setTextZoom(100); // as in Chrome. Two fingers make it larger
    settings.setBuiltInZoomControls(true);
    settings.setDisplayZoomControls(false);
    settings.setAllowFileAccess(false);
    settings.setAllowContentAccess(false);
    settings.setGeolocationEnabled(false);
    web.addJavascriptInterface(new Ways(), "HolyGlowUp");
    web.setWebChromeClient(new WebChromeClient());
    web.setWebViewClient(new Pages());
    web.setDownloadListener((url, browser, disposition, type, length) -> {
      if (url.startsWith("blob:" + BuildConfig.SITE + "/")) web.evaluateJavascript("saveForApp('" + url.replaceAll("[^\\w:/.-]", "") + "')", null);
    });
    window.addView(web, 0, new FrameLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT));
  }

  private final class Pages extends WebViewClient {
    /** Only the site is ever shown in here. Everything else opens where the device opens it. */
    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
      Uri to = request.getUrl();
      Uri site = Uri.parse(BuildConfig.SITE);
      if (site.getScheme().equals(to.getScheme()) && site.getAuthority().equals(to.getAuthority())) return false;
      try {
        startActivity(new Intent(Intent.ACTION_VIEW, to).addCategory(Intent.CATEGORY_BROWSABLE));
      } catch (ActivityNotFoundException nothingOpensIt) {
        // Then it stays as it is.
      }
      return true;
    }

    @Override
    public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
      if (!request.isForMainFrame() || String.valueOf(error.getDescription()).contains("ERR_ABORTED")) return;
      showTrouble(R.string.offline, R.string.offline_more);
    }

    /** Somebody stands between this device and the site, or its clock is wrong. Nothing is sent then. */
    @Override
    public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
      handler.cancel();
      showTrouble(R.string.unsafe, R.string.unsafe_more);
    }

    @Override
    public void onPageCommitVisible(WebView view, String url) {
      if (failed) return;
      offline.setVisibility(View.GONE);
      ready = true;
      view.evaluateJavascript(PAGE, null);
    }

    @Override
    public void onPageFinished(WebView view, String url) {
      CookieManager.getInstance().flush(); // the login is kept even if the device goes off now
    }

    /**
     * Android has taken the page's memory back. What was typed is kept by the site, so the page only has to load again. If
     * that happens twice within a minute, something else is wrong, and it waits for a tap.
     */
    @Override
    public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
      String url = view.getUrl();
      window.removeView(view);
      view.destroy();
      makeWeb();
      last = url == null ? BuildConfig.SITE + "/today" : url;
      long now = SystemClock.elapsedRealtime();
      if (goneAt != 0 && now - goneAt < 60_000) showTrouble(R.string.broken, R.string.broken_more);
      else web.loadUrl(last);
      goneAt = now;
      return true;
    }
  }

  private void showTrouble(int title, int more) {
    failed = true;
    ((TextView) offline.findViewById(android.R.id.title)).setText(title);
    ((TextView) offline.findViewById(android.R.id.summary)).setText(more);
    offline.setVisibility(View.VISIBLE);
    ready = true;
  }

  private void again() {
    failed = false;
    if (web.getUrl() == null) web.loadUrl(last);
    else web.reload();
  }

  /** What the site can ask for. Its pages are the only ones in here, and they hold nothing of anybody else. */
  private final class Ways {
    @JavascriptInterface
    public void grounds(int top, int bottom) {
      runOnUiThread(() -> {
        window.setGrounds(top | 0xff000000, bottom | 0xff000000);
        kept.edit().putInt("top", top | 0xff000000).putInt("bottom", bottom | 0xff000000).apply();
      });
    }

    /** "on", "off", or "blocked" if the device shows nothing of this app. */
    @JavascriptInterface
    public String reminders(String who) {
      return Reminders.stand(MainActivity.this, who);
    }

    /** Turns them on, after asking for the permission. The page hears how that ended as the event "app-reminders". */
    @JavascriptInterface
    public void remind(String newPlan) {
      runOnUiThread(() -> {
        plan = newPlan;
        boolean may = checkPermission();
        if (may && Reminders.allowed(MainActivity.this)) asked();
        else if (!may && !kept.getBoolean("refused", false)) requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, ASKED);
        else {
          waits = true;
          startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
          tell("app-reminders", "settings");
        }
      });
    }

    /** What is planned has changed: other times, a pause, or nobody is logged in, and then it's empty. */
    @JavascriptInterface
    public void plan(String newPlan) {
      Reminders.change(MainActivity.this, newPlan);
    }

    @JavascriptInterface
    public void stopReminders() {
      Reminders.stop(MainActivity.this);
    }

    /** Puts a file into the folder Downloads. */
    @JavascriptInterface
    public void save(String name, String type, String text) {
      boolean saved = write(name, type, text);
      runOnUiThread(() -> Toast.makeText(MainActivity.this, saved ? R.string.saved : R.string.not_saved, Toast.LENGTH_LONG).show());
    }

    private boolean write(String name, String type, String text) {
      ContentValues about = new ContentValues();
      about.put(MediaStore.Downloads.DISPLAY_NAME, name);
      about.put(MediaStore.Downloads.MIME_TYPE, type);
      Uri file = null;
      try {
        file = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, about);
        try (OutputStream out = getContentResolver().openOutputStream(file)) {
          out.write(text.getBytes(StandardCharsets.UTF_8));
        }
        return true;
      } catch (Exception noRoom) {
        if (file != null) getContentResolver().delete(file, null, null);
        return false;
      }
    }

    /** Whether the screen stays on, while a timer runs. */
    @JavascriptInterface
    public void awake(boolean on) {
      runOnUiThread(() -> {
        if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
      });
    }
  }

  private boolean checkPermission() {
    return Build.VERSION.SDK_INT < 33 || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
  }

  @Override
  public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
    if (code != ASKED || results.length == 0) { // closed without an answer
      if (code == ASKED) tell("app-reminders", "off");
      return;
    }
    if (checkPermission()) asked();
    else {
      // Android asks a second time at most. After that only its settings can change it.
      kept.edit().putBoolean("refused", !shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)).apply();
      tell("app-reminders", "off");
    }
  }

  private void asked() {
    kept.edit().remove("refused").apply();
    Reminders.start(this, plan);
    tell("app-reminders", "on");
  }

  /** Lets the page that is open know of something. Both words come from this app. */
  private void tell(String event, String detail) {
    web.evaluateJavascript("dispatchEvent(new CustomEvent('" + event + "', { detail: '" + detail + "' }))", null);
  }

  /** A glass was written down from a reminder. */
  static void drunk() {
    MainActivity activity = open.get();
    if (activity != null) activity.runOnUiThread(() -> activity.tell("app-drunk", ""));
  }

  // The window itself

  /** Keeps the page clear of the clock, the camera, the buttons and the keyboard, and carries its colours on behind them. */
  private static final class Window extends FrameLayout {
    private final Paint paint = new Paint();
    private int top;
    private int bottom;

    Window(Context context) {
      super(context);
      setWillNotDraw(false);
    }

    void setGrounds(int top, int bottom) {
      this.top = top;
      this.bottom = bottom;
      invalidate();
      WindowInsetsController bars = getWindowInsetsController();
      if (bars == null) return;
      int both = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
      bars.setSystemBarsAppearance((Color.luminance(top) > 0.4 ? WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS : 0)
          | (Color.luminance(bottom) > 0.4 ? WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS : 0), both);
    }

    @Override
    protected void onAttachedToWindow() {
      super.onAttachedToWindow();
      setGrounds(top, bottom);
    }

    @Override
    public WindowInsets onApplyWindowInsets(WindowInsets insets) {
      Insets taken = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
      setPadding(taken.left, taken.top, taken.right, taken.bottom);
      return WindowInsets.CONSUMED;
    }

    @Override
    protected void onDraw(Canvas canvas) {
      paint.setColor(top);
      canvas.drawRect(0, 0, getWidth(), getHeight() / 2f, paint);
      paint.setColor(bottom);
      canvas.drawRect(0, getHeight() / 2f, getWidth(), getHeight(), paint);
    }
  }

  private View offlinePage() {
    float dp = getResources().getDisplayMetrics().density;
    LinearLayout page = new LinearLayout(this);
    page.setOrientation(LinearLayout.VERTICAL);
    page.setGravity(Gravity.CENTER);
    page.setBackgroundColor(Color.BLACK);
    page.setClickable(true); // nothing behind it can be tapped
    page.setPadding((int) (32 * dp), 0, (int) (32 * dp), 0);
    page.setVisibility(View.GONE);

    TextView title = new TextView(this);
    title.setId(android.R.id.title);
    title.setTextColor(Color.WHITE);
    title.setTextSize(24);
    title.setGravity(Gravity.CENTER);
    title.setAccessibilityHeading(true);
    TextView more = new TextView(this);
    more.setId(android.R.id.summary);
    more.setTextColor(0xffc8d0e0);
    more.setTextSize(16);
    more.setGravity(Gravity.CENTER);
    more.setPadding(0, (int) (12 * dp), 0, (int) (28 * dp));
    more.setMaxWidth((int) (420 * dp));
    Button again = new Button(this);
    again.setText(R.string.again);
    again.setAllCaps(false);
    again.setTextColor(0xff06122b);
    again.setTextSize(16);
    GradientDrawable round = new GradientDrawable();
    round.setColor(0xff9cc8ff);
    round.setCornerRadius(28 * dp);
    again.setBackground(round);
    again.setOnClickListener((tapped) -> again());
    page.addView(title, new LinearLayout.LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT));
    page.addView(more, new LinearLayout.LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT));
    page.addView(again, new LinearLayout.LayoutParams((int) (180 * dp), (int) (56 * dp)));
    return page;
  }

  // Coming and going

  /** The page that a reminder leads to. Nobody else may choose one. */
  private static String pathIn(Intent intent) {
    return "/water".equals(intent.getStringExtra(PATH)) ? "/water" : null;
  }

  @Override
  protected void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    String path = pathIn(intent);
    if (path != null && !(BuildConfig.SITE + path).equals(web.getUrl())) web.loadUrl(BuildConfig.SITE + path);
  }

  @Override
  public void onBackPressed() {
    if (!failed && web.canGoBack()) web.goBack();
    else moveTaskToBack(true);
  }

  @Override
  public void onConfigurationChanged(Configuration now) {
    super.onConfigurationChanged(now);
    web.evaluateJavascript("window.tellGrounds && setTimeout(tellGrounds, 300)", null);
  }

  @Override
  protected void onSaveInstanceState(Bundle state) {
    super.onSaveInstanceState(state);
    web.saveState(state);
  }

  @Override
  protected void onPause() {
    super.onPause();
    web.onPause();
    CookieManager.getInstance().flush();
  }

  @Override
  protected void onResume() {
    super.onResume();
    web.onResume();
    if (waits && checkPermission() && Reminders.allowed(this)) asked();
    waits = false;
  }

  @Override
  protected void onDestroy() {
    getSystemService(ConnectivityManager.class).unregisterNetworkCallback(whenOnline);
    window.removeAllViews();
    web.destroy();
    super.onDestroy();
  }
}
