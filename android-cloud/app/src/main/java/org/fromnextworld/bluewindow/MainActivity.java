package org.fromnextworld.bluewindow;

import android.app.Activity;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.TextView;
import java.io.ByteArrayInputStream;

/** Isolated display for a same-device synthetic timeline. No native JS bridge. */
public final class MainActivity extends Activity {
    private WebView view;

    private boolean allowed(Uri uri) {
        String path = uri.getEncodedPath();
        return ("http://" + uri.getEncodedAuthority()).equals(BuildConfig.ORIGIN)
            && "http".equals(uri.getScheme()) && path != null
            && (path.startsWith("/xixi/") || path.startsWith("/api/xixi/v1/"));
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        String origin = BuildConfig.ORIGIN;
        int port = Uri.parse(origin).getPort();
        if (port < 1 || port > 65535 || !origin.equals("http://127.0.0.1:" + port)) {
            TextView empty = new TextView(this);
            empty.setText("本机演示尚未配置");
            empty.setGravity(android.view.Gravity.CENTER);
            setContentView(empty);
            return;
        }
        view = new WebView(this);
        WebSettings settings = view.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setJavaScriptEnabled(true);
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                if (allowed(r.getUrl())) return null;
                return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
            }
        });
        setContentView(view);
        view.loadUrl(origin + "/xixi/");
    }

    @Override protected void onPause() {
        if (view != null) view.onPause();
        super.onPause();
    }
    @Override protected void onResume() {
        super.onResume();
        if (view != null) view.onResume();
    }
    @Override protected void onDestroy() {
        if (view != null) {
            view.stopLoading();
            ((android.view.ViewGroup) view.getParent()).removeView(view);
            view.destroy();
        }
        super.onDestroy();
    }
}
