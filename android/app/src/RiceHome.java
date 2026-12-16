package org.fromnextworld.dafeiyu.offline;

import android.graphics.Color;
import android.media.*;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.net.Uri;
import android.util.Base64;
import java.util.*;
import java.util.concurrent.*;
import java.io.*;

final class RiceHome extends WebView {
    private static final String ORIGIN="https://appassets.androidplatform.net";
    private volatile boolean dead;
    RiceHome(PetActivity host,java.util.function.Consumer<String> action){
        super(host);
        setBackgroundColor(Color.TRANSPARENT);setLayerType(LAYER_TYPE_HARDWARE,null);
        setFilterTouchesWhenObscured(true);
        
        
        setVerticalScrollBarEnabled(false);setHorizontalScrollBarEnabled(false);
        setOverScrollMode(OVER_SCROLL_NEVER);
        WebSettings s=getSettings();
        s.setAllowContentAccess(false);s.setAllowFileAccess(false);s.setDomStorageEnabled(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);s.setJavaScriptEnabled(true);
        setWebViewClient(new WebViewClient(){
            public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest req){return true;}
            public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest req){
                Uri u=req.getUrl();String path=u.getPath();
                if("GET".equals(req.getMethod()) && path!=null && u.toString().equals(ORIGIN+path)
                    && path.matches("/assets/rice320/home[.](?:html|css|js)")){
                    String type=path.endsWith(".wav")?"audio/wav":path.endsWith(".js")?"text/javascript":path.endsWith(".css")?"text/css":
                        path.endsWith(".png")?"image/png":path.endsWith(".json")?"application/json":"text/html";
                    Map<String,String> h=new HashMap<>();
                    h.put("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'");
                    h.put("Cache-Control","no-store");h.put("X-Content-Type-Options","nosniff");
                    try{return new WebResourceResponse(type,(type.equals("image/png")||type.equals("audio/wav"))?null:"UTF-8",200,"OK",h,
                        host.getAssets().open(path.substring(8)));}catch(IOException ignored){}
                }
                return new WebResourceResponse("text/plain","UTF-8",403,"Forbidden",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
            }
            public boolean onRenderProcessGone(WebView w,RenderProcessGoneDetail d){post(host::finish);return true;}
        });
        addJavascriptInterface(new Object(){
            @JavascriptInterface public void place(boolean show,double y,double height){
                post(()->{if(!dead)host.placeVisitor(show,y,height);});
            }
            @JavascriptInterface public String diary(String req){
                return dead?"{}":BookStore.home(getContext(),req);
            }
            @JavascriptInterface public void choose(String key){
                post(()->{if(!dead&&isShown()&&hasWindowFocus())action.accept(key);});
            }
        },"HomeNative");
        loadUrl(ORIGIN+"/assets/rice320/home.html");
    }
    public boolean dispatchTouchEvent(MotionEvent e){
        return !dead&&(e.getFlags()&3)==0&&super.dispatchTouchEvent(e);
    }
    void pauseHome(){evaluateJavascript("window.restHome?.()",null);onPause();}
    void resumeHome(){onResume();evaluateJavascript("window.resumeHome?.()",null);}
    void dispose(){dead=true;removeJavascriptInterface("HomeNative");stopLoading();destroy();}
}
