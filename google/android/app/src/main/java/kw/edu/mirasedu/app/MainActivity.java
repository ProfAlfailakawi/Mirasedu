package kw.edu.mirasedu.app;

import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.BridgeActivity;
import java.util.Collections;

public class MainActivity extends BridgeActivity {
    /** The page's own origin (capacitor.config.json server.url): the hint below is given to it only. */
    static final String OWN_ORIGIN = "https://mirasedu.web.app";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        installBiometryHint();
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
}
