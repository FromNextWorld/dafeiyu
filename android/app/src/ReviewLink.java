package org.fromnextworld.dafeiyu.offline;

import android.os.Handler;
import android.os.SystemClock;
import android.net.LocalServerSocket;
import android.net.LocalSocket;
import java.util.Arrays;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;

// All public operations run on the Android main thread. No use of CompanionLink's session.
final class ReviewLink {
    private volatile Grant grant;
    private String state="未授权";
    String status(){
        if(grant!=null && !active())return "已过期";
        if(active() && grant.pending!=null)return "等待本片回复";
        if(active() && grant.ready && state.equals("等待电脑验证"))return "验证曾通过，等待可识别的作品";
        return state;
    }
    void missingId(){if(active())state="作品标识不明，已跳过";}
    private static long now(){return SystemClock.elapsedRealtime();}
    private static final class Request {
        final String mark,title,author; final long watched,deadline=now()+26000;
        final Consumer<ReviewWire.Answer> callback;
        Request(String mark,String title,String author,long watched,Consumer<ReviewWire.Answer> callback){
            this.mark=mark;this.title=title;this.author=author;this.watched=watched;this.callback=callback;
        }
    }
    String begin(Handler main,String auth){
        close();
        byte[] seed=ReviewWire.random();
        try{
            Grant g=new Grant(main,ReviewWire.key(seed,auth));
            grant=g;
            state="等待电脑验证";
            main.postDelayed(g.expire,180000);
            new Thread(g,"pet-bili-review").start();
            return UsbFrames.hex(seed);
        }catch(Exception error){close();return null;}
        finally{Arrays.fill(seed,(byte)0);}
    }
    boolean active(){return grant!=null && grant.valid();}
    boolean ready(){return active() && grant.ready && grant.pending==null && grant.used<2;}
    void invalidatePending(){if(grant!=null && grant.pending!=null)close();}
    boolean submit(String mark,String title,String author,long watched,Consumer<ReviewWire.Answer> callback){
        if(!ready() || mark==null || !mark.matches("[0-9a-f]{32}"))return false;
        Grant g=grant;
        Request q=new Request(mark,title,author,watched,callback);
        g.pending=q;g.used++;
        g.main.postDelayed(g.timeout,26000);
        if(!g.jobs.offer(q)){close();return false;}
        return true;
    }
    void close(){
        Grant g=grant;
        grant=null;
        if(g==null)return;
        state="已结束";
        g.main.removeCallbacks(g.expire);g.main.removeCallbacks(g.timeout);
        g.pending=null;g.jobs.clear();
        try{android.system.Os.shutdown(g.server.getFileDescriptor(),android.system.OsConstants.SHUT_RDWR);}catch(Exception ignored){}
        try{g.server.close();}catch(Exception ignored){}
        LocalSocket socket=g.socket;
        if(socket!=null)try{socket.close();}catch(Exception ignored){}
        if(g.worker!=null)g.worker.interrupt();
        Arrays.fill(g.key,(byte)0);
    }
    private final class Grant implements Runnable {
        final Handler main;
        final byte[] key;
        final LocalServerSocket server;
        final ArrayBlockingQueue<Request> jobs=new ArrayBlockingQueue<>(1);
        final long expires=now()+180000;
        volatile LocalSocket socket;
        volatile Thread worker;
        volatile boolean ready;
        volatile Request pending;
        int used;
        final Runnable expire=()->{if(grant==this)fail();};
        final Runnable timeout=()->{if(grant==this && pending!=null)fail();};
        Grant(Handler main,byte[] key)throws Exception{
            this.main=main;this.key=key;
            server=new LocalServerSocket(ReviewWire.address(key));
        }
        boolean valid(){return grant==this && now()<expires;}
        void fail(){
            if(grant!=this)return;
            Request q=pending;
            close();
            state="已断开、被拒绝或超时";
            if(q!=null)q.callback.accept(null);
        }
        void deliver(Request q,ReviewWire.Answer answer){
            if(grant!=this || pending!=q)return;
            if(!valid() || now()>=q.deadline){fail();return;}
            pending=null;main.removeCallbacks(timeout);
            // Keep the final *display* guard alive for one bubble, never beyond the
            // original deadline. A closed grant would make the final re-sample fail.
            if(used==2){
                ready=false;
                Arrays.fill(key,(byte)0);
                main.postDelayed(()->{if(grant==this)close();},9000);
            }
            state=used==2?"两次已完成":"收到回复，等待下一条";
            q.callback.accept(answer);
        }
        public void run(){
            worker=Thread.currentThread();
            try{
                socket=server.accept();
                if(!valid() || socket.getPeerCredentials().getUid()!=2000)throw new java.io.IOException();
                socket.setSoTimeout(4000);
                long start=now();
                ReviewWire wire=new ReviewWire(socket.getInputStream(),socket.getOutputStream(),key);
                if(!valid() || now()-start>=5000)throw new java.io.IOException();
                socket.setSoTimeout(25500);
                ready=true;
                for(int i=0;i<2;i++){
                    Request q=null;
                    while(valid() && q==null){
                        q=jobs.poll(Math.min(1000,Math.max(0,expires-now())),TimeUnit.MILLISECONDS);
                        if(q==null){
                            android.system.StructPollfd fd=new android.system.StructPollfd();
                            fd.fd=socket.getFileDescriptor();
                            fd.events=(short)android.system.OsConstants.POLLIN;
                            if(android.system.Os.poll(new android.system.StructPollfd[]{fd},0)!=0)throw new java.io.IOException();
                        }
                    }
                    if(!valid() || q==null || pending!=q || now()>=q.deadline)throw new java.io.IOException();
                    ReviewWire.Answer r=wire.request(q.mark,q.title,q.author,q.watched);
                    final Request answered=q;
                    main.post(()->deliver(answered,r));
                }
            }catch(Exception unavailable){main.post(this::fail);}
            finally{if(socket!=null)try{socket.close();}catch(Exception ignored){}}
        }
    }
}
