package kw.edu.mirasedu.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.BridgeActivity;
import java.util.Collections;
import kw.edu.glancekit.GlanceKit;
import kw.edu.glancekit.GlancePlugin;

public class MainActivity extends BridgeActivity {
    /** The page's own origin (capacitor.config.json server.url): the hint below is given to it only. */
    static final String OWN_ORIGIN = "https://mirasedu.web.app";

    /** Android App Links: the host verified by https://mirasedu.web.app/.well-known/assetlinks.json */
    static final String APP_LINK_HOST = "mirasedu.web.app";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Capacitor reads the plugin list during super.onCreate, so a local plugin is registered before it.
        registerPlugin(MirasLivePlugin.class);
        registerPlugin(NavShortcutsPlugin.class);
        registerPlugin(GlancePlugin.class);
        super.onCreate(savedInstanceState);
        // The page appears over the ground of the opening frame (day and night), never over a flash of another colour.
        if (getBridge() != null) getBridge().getWebView().setBackgroundColor(getColor(R.color.splash_background));
        installBiometryHint();
        if (savedInstanceState == null) openAppLink(getIntent());
    }

    /** The widgets read once on the way in; the key is given by the signed-in page (src/native-glance.ts). */
    @Override
    public void onResume() {
        super.onResume();
        GlanceKit.requestRefresh(getApplicationContext());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        openAppLink(intent);
    }

    /**
     * The same hint the iOS app gives (window.__mirasBiometry, html[data-biometry];
     * src/shared/biometry-words.ts), so the sign-in on Android reads «افتح ببصمتك» on a phone with a
     * fingerprint reader instead of the neutral line. Only the hardware kind is passed, never anything else.
     */
    private void installBiometryHint() {
        try {
            if (getBridge() == null) return;
            WebView web = getBridge().getWebView();
            if (web == null) return;
            String js = biometryScript(biometryKind(getPackageManager()));
            if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
                WebViewCompat.addDocumentStartJavaScript(web, js, Collections.singleton(OWN_ORIGIN));
            }
            // The first document may already be loading: run once now as well (guarded by origin, idempotent).
            web.post(() -> web.evaluateJavascript(js, null));
        } catch (Throwable ignored) {
            // No hint: the page keeps its neutral wording.
        }
    }

    static String biometryKind(PackageManager pm) {
        if (pm.hasSystemFeature(PackageManager.FEATURE_FINGERPRINT)) return "touch";
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && pm.hasSystemFeature(PackageManager.FEATURE_FACE)) return "face";
        return "none";
    }

    static String biometryScript(String kind) {
        String k = "touch".equals(kind) || "face".equals(kind) ? kind : "none";
        return "try{if(location.origin==='" + OWN_ORIGIN + "'){window.__mirasBiometry='" + k + "';"
            + "document.documentElement.setAttribute('data-biometry','" + k + "');}}catch(e){}";
    }

    /**
     * Mirrors the exclusions in apple-app-site-association for Android versions before 15,
     * which ignore the manifest's uri-relative-filter-group: such links go back to the browser.
     */
    static boolean staysInBrowser(Uri uri) {
        for (String name : new String[] {"seb", "miras_seb", "seb_token", "seb_pass"}) {
            if (uri.getQueryParameter(name) != null) return true;
        }
        return false;
    }

    /** Loads a verified link (https://mirasedu.web.app/...) inside the app, like a universal link on iOS. */
    private void openAppLink(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return;
        Uri uri = intent.getData();
        if (uri == null || !"https".equals(uri.getScheme()) || !APP_LINK_HOST.equalsIgnoreCase(uri.getHost())) return;
        // MainActivity is exported, so another app can send an explicit ACTION_VIEW for any URL on this
        // host (explicit intents skip the intent filter). Only the paths the manifest's App Links filter
        // claims open in the signed-in WebView; anything else goes to the browser.
        if (!AppLinkPaths.allows(uri.getPath(), uri.getPort()) || staysInBrowser(uri)) {
            openInBrowser(uri);
            return;
        }
        WebView webView = getBridge() == null ? null : getBridge().getWebView();
        if (webView != null) webView.post(() -> webView.loadUrl(uri.toString()));
    }

    private void openInBrowser(Uri uri) {
        Intent browser = new Intent(Intent.ACTION_VIEW, uri);
        browser.addCategory(Intent.CATEGORY_BROWSABLE);
        browser.setSelector(Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_BROWSER));
        try {
            startActivity(browser);
        } catch (ActivityNotFoundException ignored) {
            // No browser installed: the app stays on its current page.
        }
    }
}
