package org.fromnextworld.dafeiyu.offline;

import android.content.Context;
import android.content.res.AssetManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.SystemClock;
import android.util.Log;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** A closed, local WebView host for the shared character bundle. */
final class Live2DRenderer extends WebView {
    private static final String TAG = "DafeiyuLive2D";
    private static final String HOST = "appassets.androidplatform.net";
    private static final String PREFIX = "/assets/live2d/";
    private static final String ENTRY_URL = "https://" + HOST + PREFIX + "master124-entry.html";
    private static final String CSP = "default-src 'none'; script-src 'self'; "
            + "style-src 'self'; img-src 'self'; connect-src 'self'; "
            + "base-uri 'none'; object-src 'none'; frame-src 'none'; form-action 'none'";
    private static final long STARTUP_TIMEOUT_MS = 8500;
    private static final String CONTACT_TABLE = "(() => {"
            + "const api = window.dafeiyuLive2D;"
            + "const tracks = {scratch:40,giggle:40,peek:40,sleep:0,wake:40,idle:0,watch:0,walk:40,tap:100,push:100,drag:0,greet:0,eat_rice:0,shock:0,existential:0};"
            + "const out = {};"
            + "for (const [state, n] of Object.entries(tracks)) {"
            + " out[state] = [1,-1].map(facing => Array.from({length:n+1}, (_, i) => {"
            + "  const {fingerX,fingerY,footX,footY,bounds:b} = api.getContact(state,n ? i/n : 0,facing);"
            + "  return [fingerX,fingerY,footX,footY,b.left,b.top,b.right,b.bottom];"
            + " }));"
            + "}"
            + "return out;"
            + "})()";

    interface Listener {
        void ready(Map<String, float[][][]> tracks);
        void failed();
    }

    final RiceLayer.Gate gate=new RiceLayer.Gate();
    boolean usable(){return !closed&&!failed&&ready;}
    @Override public boolean dispatchTouchEvent(android.view.MotionEvent e){
        RiceLayer t=gate.target;
        if(t==null)return false;
        if((e.getFlags()&3)!=0||e.getActionMasked()==android.view.MotionEvent.ACTION_OUTSIDE){t.close();return false;}
        return !t.dead&&t.ready&&super.dispatchTouchEvent(e);
    }
    private final AssetManager assets;
    private final Listener listener;
    private final Runnable startupTimeout = this::reportStartupTimeout;
    private boolean started;
    private boolean closed;
    private boolean failed;
    private boolean ready;
    private boolean renderingActive = true;
    private long deadline;

    Live2DRenderer(Context context, Listener listener) {
        super(context);
        this.assets = context.getAssets();
        this.listener = listener;
        setBackgroundColor(Color.TRANSPARENT);
        setLayerType(LAYER_TYPE_HARDWARE, null);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        setFocusable(false);
        setFocusableInTouchMode(false);
        setVerticalScrollBarEnabled(false);
        setHorizontalScrollBarEnabled(false);
        setOverScrollMode(OVER_SCROLL_NEVER);

        WebSettings config = getSettings();
        config.setJavaScriptEnabled(true);
        config.setAllowFileAccess(false);
        config.setAllowContentAccess(false);
        config.setJavaScriptCanOpenWindowsAutomatically(false);
        config.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        config.setOffscreenPreRaster(true);
        addJavascriptInterface(gate,"DinnerPort");
        setFilterTouchesWhenObscured(true);
        setWebViewClient(new BundleClient());
    }

    void prepareMaster124(java.util.function.Consumer<Boolean> callback) {
        if (!ready || closed || failed) { callback.accept(false); return; }
        evaluateJavascript("typeof window.dafeiyuMaster124 === 'object' && "
                + "typeof window.dafeiyuMaster124.pose === 'function'", raw -> callback.accept("true".equals(raw)));
    }

    void start() {
        if (started || closed) return;
        started = true;
        deadline = SystemClock.uptimeMillis() + STARTUP_TIMEOUT_MS;
        postDelayed(startupTimeout, STARTUP_TIMEOUT_MS);
        loadUrl(ENTRY_URL);
    }

    void setRenderingActive(boolean active) {
        renderingActive = active;
        if (!closed && started) {
            evaluateJavascript("window.dafeiyuLive2D && window.dafeiyuLive2D.setRenderingActive(" + active + ")", null);
        }
    }

    void dispose() {
        if (closed) return;
        closed = true;
        removeCallbacks(startupTimeout);
        removeJavascriptInterface("DinnerPort");
        super.destroy();
    }

    private void reportStartupTimeout() {
        if (ready || closed || failed) return;
        fail("startup timeout");
    }

    private void probe() {
        if (closed || failed || ready || SystemClock.uptimeMillis() >= deadline) return;
        evaluateJavascript("window.dafeiyuLive2D ? window.dafeiyuLive2D.probeCapabilities() : null", raw -> {
            if (closed || failed || ready) return;
            try {
                JSONObject caps = raw == null || raw.equals("null") ? null : new JSONObject(raw);
                if (caps == null || !caps.optBoolean("ready") && noProbeErrors(caps)) {
                    postDelayed(this::probe, 125);
                    return;
                }
                Log.i(TAG, "probeCapabilities() " + caps + " viewHardware=" + isHardwareAccelerated());
                if (!caps.optBoolean("ok") || !caps.optBoolean("ready")
                        || !caps.optBoolean("webgl2") || !caps.optBoolean("alpha")
                        || caps.optInt("stencilBits") < 8 || caps.optInt("partsLoaded") != 27
                        || caps.optInt("manifestParts") != 27
                        || caps.optInt("missingTextures", -1) != 0 || caps.optInt("glError", -1) != 0) {
                    fail("capability or asset probe rejected");
                    return;
                }
                receiveContacts();
            } catch (JSONException error) {
                fail("malformed capability result");
            }
        });
    }

    private void receiveContacts() {
        evaluateJavascript(CONTACT_TABLE, raw -> {
            if (closed || failed) return;
            try {
                Map<String, float[][][]> tracks = parseTracks(new JSONObject(raw));
                ready = true;
                removeCallbacks(startupTimeout);
                Log.i(TAG, "calibrated getContact() tracks on square viewport");
                listener.ready(tracks);
            } catch (JSONException | RuntimeException error) {
                fail("malformed contact table");
            }
        });
    }

    private static boolean noProbeErrors(JSONObject caps) {
        JSONArray errors = caps.optJSONArray("errors");
        return errors == null || errors.length() == 0;
    }

    private static Map<String, float[][][]> parseTracks(JSONObject allTracks) throws JSONException {
        Map<String, float[][][]> table = new HashMap<>();
        for (String state : new String[] {"scratch","giggle","peek","sleep", "wake", "idle", "watch", "walk", "tap", "push", "drag", "greet", "eat_rice", "shock", "existential"}) {
            JSONArray facings = allTracks.getJSONArray(state);
            int count = state.equals("tap") || state.equals("push") ? 101
                    : state.equals("walk") || state.equals("wake") || state.equals("scratch") || state.equals("giggle") || state.equals("peek") ? 41 : 1;
            float[][][] values = new float[2][count][8];
            if (facings.length() != 2) throw new JSONException("facing count");
            for (int d = 0; d < 2; d++) {
                JSONArray track = facings.getJSONArray(d);
                if (track.length() != count) throw new JSONException("phase count");
                for (int i = 0; i < count; i++) {
                    JSONArray point = track.getJSONArray(i);
                    if (point.length() != 8) throw new JSONException("coordinate count");
                    float[] row = values[d][i];
                    for (int n = 0; n < row.length; n++) {
                        double coordinate = point.getDouble(n);
                        if (!(coordinate >= 0 && coordinate <= 1)) throw new JSONException("range");
                        row[n] = (float) coordinate;
                    }
                    if (row[4] >= row[6] || row[5] >= row[7]) throw new JSONException("bounds");
                }
            }
            table.put(state, values);
        }
        return table;
    }

    private void fail(String reason) {
        if (closed || failed) return;
        failed = true;
        removeCallbacks(startupTimeout);
        Log.w(TAG, "Live2D renderer unavailable: " + reason);
        listener.failed();
    }

    private final class BundleClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return true; // The app always sets the initial URL itself.
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            String path = uri.getPath();
            if (!"GET".equals(request.getMethod()) || !"https".equals(uri.getScheme())
                    || !HOST.equals(uri.getHost()) || (uri.getPort() != -1 && uri.getPort() != 443)
                    || path == null || !(path.startsWith(PREFIX) || "/assets/master124/motion.js".equals(path)
                    || "/assets/master124/capture.css".equals(path)
                    || path.matches("/assets/rice320/(?:index[.]html|(?:stage|mail)[.]css|(?:seat|meal|sleeve|stage|sound|bowl|mail|record|foley)[.]js|(?:clink|scoop|bite|chew|gulp|wasabi|chicken_leg|serve|brush|settle|clear|paper|pencil|letter|track[012])[.]wav)"))) {
                return rejected(403, "Forbidden");
            }
            if(path.endsWith("/record.js")||path.matches(".*/track[012][.]wav")){
                RiceLayer t=gate.target;
                if(t==null||t.dead||t.pipe!=null)return rejected(403,"Forbidden");
            }
            String asset = (PREFIX + "master124-entry.html").equals(path)
                    ? "master124/entry.html" : path.substring("/assets/".length());
            if (asset.startsWith("master124/")) Log.i(TAG, "124 local resource " + asset);
            if (!asset.matches("[A-Za-z0-9_./-]+") || asset.startsWith("/")
                    || asset.contains("..")) {
                return rejected(403, "Forbidden");
            }
            String mime = mimeType(asset);
            if (mime == null) return rejected(404, "Not Found");
            try {
                Map<String, String> headers = new HashMap<>();
                headers.put("Cache-Control", "no-store");
                headers.put("Content-Security-Policy", CSP);
                headers.put("X-Content-Type-Options", "nosniff");
                return new WebResourceResponse(mime, (mime.equals("image/png")||mime.equals("audio/wav")) ? null : "UTF-8",
                        200, "OK", headers, assets.open(asset));
            } catch (IOException missing) {
                return rejected(404, "Not Found");
            }
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (ENTRY_URL.equals(url)) {
                setRenderingActive(renderingActive);
                evaluateJavascript("typeof window.dafeiyuMaster124", raw -> Log.i(TAG, "124 static module type=" + raw));
                probe();
            }
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) fail("page load error " + error.getErrorCode());
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            fail("WebView process exited");
            return true;
        }
    }

    private static WebResourceResponse rejected(int status, String reason) {
        return new WebResourceResponse("text/plain", "UTF-8", status, reason, Collections.emptyMap(),
                new ByteArrayInputStream(reason.getBytes(StandardCharsets.UTF_8)));
    }

    private static String mimeType(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".js")) return "text/javascript";
        if (path.endsWith(".json")) return "application/json";
        if (path.endsWith(".wav")) return "audio/wav";
        if (path.endsWith(".png")) return "image/png";
        return null;
    }
}
