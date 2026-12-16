package org.fromnextworld.dafeiyu.offline;

import android.os.*;
import android.webkit.JavascriptInterface;
import java.util.UUID;
import java.util.concurrent.*;

/** Session controller only. Never loads a page or creates or destroys a WebView.
 * Installed before the original page loads, the inert gate routes only the current grant. */
final class RiceLayer {
    final Live2DRenderer view;
    final Runnable dismiss;
    final Handler main=new Handler(Looper.getMainLooper());
    final RicePipe pipe;
    final ExecutorService queue=Executors.newFixedThreadPool(3);
    final String nonce=UUID.randomUUID().toString();
    volatile boolean dead,ready;
    final RiceAudio audio=new RiceAudio();
    RiceLayer(Live2DRenderer view,RicePipe pipe,Runnable exit){
        this.view=view;this.pipe=pipe;this.dismiss=exit;
        if(view.gate.target!=null)throw new IllegalStateException();
        view.gate.target=this;
    }
    private boolean current(){return !dead&&view.gate.target==this;}
    void start(){
        main.postDelayed(()->{if(!ready)close();},25000);
        view.postOnAnimation(()->{
            if(!current())return;
            if(!view.isAttachedToWindow()){close();return;}
            view.evaluateJavascript("window.seat305.open('"+nonce+"').catch(()=>DinnerPort.close('"+nonce+"'))",null);
        });
    }
    void close(){if(current())main.post(()->{if(current())dismiss.run();});}
    void dispose(){
        if(dead)return;
        dead=true;audio.release();main.removeCallbacksAndMessages(null);queue.shutdownNow();
        if(pipe!=null)pipe.close();
        if(view.gate.target==this){
            view.gate.target=null;
            if(view.usable()){
                view.setAlpha(0f);
                view.evaluateJavascript("window.seat305?.leave()",null);
            }
        }
    }
    void send(String id,String request){
        if(!current()||pipe==null||id==null||!id.matches("[0-9a-f-]{36}")||request==null||request.length()>8192)return;
        try{queue.execute(()->{
            String r;
            try{r=BookStore.receipt(view.getContext(),pipe.source,request,pipe.exchange(request));}
            catch(Exception unavailable){r="null";}
            for(int i=0;i<r.length()&&current();i+=48000){
                int end=Math.min(r.length(),i+48000);
                String chunk=org.json.JSONObject.quote(r.substring(i,end));
                String js="window.riceChunk?.('"+id+"',"+chunk+","+(end==r.length())+")";
                main.post(()->{if(current()&&view.usable())view.evaluateJavascript(js,null);});
            }
        });}catch(RejectedExecutionException ignored){}
    }
    static final class Gate {
        volatile RiceLayer target;
        private RiceLayer get(String k){
            RiceLayer r=target;
            return r!=null&&!r.dead&&r.nonce.equals(k)?r:null;
        }
        @JavascriptInterface public int pick(String k,String options){
            RiceLayer r=get(k);
            return r!=null&&r.pipe!=null&&Notebook.LIVE.equals(r.pipe.source)&&r.pipe.valid()
                 ?BookStore.pick(r.view.getContext(),options):-1;
        }
        @JavascriptInterface public boolean hasPipe(String k){
            RiceLayer r=get(k);return r!=null&&r.pipe!=null&&r.pipe.valid();
        }
        @JavascriptInterface public boolean localReplay(String k){RiceLayer r=get(k);return r!=null&&r.pipe==null;}
        @JavascriptInterface public String source(String k){
            RiceLayer r=get(k);return r==null?"":r.pipe==null?"REPLAY_305":r.pipe.source;
        }
        @JavascriptInterface public void ready(String k){
            RiceLayer r=get(k);if(r==null)return;
            r.main.post(()->{
                if(!r.current())return;
                if(!r.view.isAttachedToWindow()||r.view.getHeight()<r.view.getWidth()*1.40f){r.close();return;}
                r.ready=true;r.view.setAlpha(1f);
            });
        }
        @JavascriptInterface public void close(String k){RiceLayer r=get(k);if(r!=null)r.close();}
        @JavascriptInterface public void stop(String k){RiceLayer r=get(k);if(r!=null)r.audio.stopSound();}
        @JavascriptInterface public boolean play(String k,String data,int offset,int length,int channels){
            RiceLayer r=get(k);
            return r!=null&&r.ready&&(r.pipe==null||r.pipe.valid())&&r.audio.playSound(data,offset,length,channels);
        }
        @JavascriptInterface public double position(String k){RiceLayer r=get(k);return r!=null?r.audio.position():-1;}
        @JavascriptInterface public void send(String k,String id,String request){
            RiceLayer r=get(k);if(r!=null)r.send(id,request);
        }
    }
}