package org.fromnextworld.dafeiyu.offline;

import android.net.LocalServerSocket;
import android.net.LocalSocket;
import android.os.Handler;
import android.os.SystemClock;
import java.util.Arrays;
import java.util.function.IntSupplier;

// Only the current wired shell socket. No trust database or persistent session.
final class OneCable {
    private volatile Listener current;
    private volatile Peer peer;
    private volatile int activity=9;
    private volatile long at,ownerUntil,revision;
    private volatile boolean locked;

    private volatile String status="等待 USB";
    private static long now(){return SystemClock.elapsedRealtime();}
    void owner(long until){ownerUntil=until;revision++;}
    boolean screenOff(){return locked;}
    void screen(boolean off){locked=off;revision++;activity=off?1:9;at=now();}
    void pulse(String state){
        int next=UsbFrames.code(state);
        if(next!=activity)revision++;
        activity=next;at=now();
    }
    String status(){
        Peer p=peer;
        if(p==null)return status;
        if(!p.valid())return "连接超时";
        if(p.delivered<0)return "已发现";
        return p.delivered!=9 && now()-p.ackAt<6500 &&
                UsbGate.read(activity,locked,now(),at,ownerUntil)!=9 ? "同步中" : "等待活动";
    }
    boolean active(){Peer p=peer;return p!=null&&p.valid();}
    void close(){
        Listener old=current;
        current=null;revision++;activity=9;at=0;
        if(old!=null)old.stop();
        peer=null;status="同步已暂停";
    }
    void start(Handler handler,IntSupplier boundary){start(handler,boundary,()->{});}
    void start(Handler handler,IntSupplier boundary,Runnable refresh){
        int gate=boundary.getAsInt();
        if(gate!=0){
            if(current!=null)close();
            status=gate==1?"未插 USB":gate==3?"请先关闭无线调试":"无法确认 USB 调试环境";
            return;
        }
        if(current!=null)return;
        try{
            Listener s=new Listener(handler,boundary,refresh);
            current=s;
            status="等待电脑桌宠";
            new Thread(s,"pet-life-cable").start();
        }catch(Exception failure){status="USB 本地通道不可用";}
    }
    private final class Peer implements UsbFrames.State {
        final Listener parent;final LocalSocket socket;volatile int delivered=-1;
        volatile long tick=now(),ackAt;
        Peer(Listener l,LocalSocket p){parent=l;socket=p;}
        public void ack(int index){
            if(!valid())return;
            ackAt=now();delivered=index;
        }
        boolean valid(){return peer==this&&current==parent&&now()-tick<9000;}
        public int sample(boolean requested){
            if(!valid()||parent.boundary.getAsInt()!=0)return -1;
            tick=now();
            long stamp=revision,received=now();
            int code=UsbGate.read(activity,locked,received,at,ownerUntil);
            if(code==9)delivered=9; // Drop any earlier delivery even if the callback refreshes before K.
            if(code==9)parent.handler.post(()->{
                if(valid()&&stamp==revision&&parent.boundary.getAsInt()==0)parent.refresh.run();
            });
            // Read-only 317: ignore legacy wake requests, including a late peer.
            return code;
        }
    }
    private final class Listener implements Runnable {
        final Handler handler;final Runnable refresh;final IntSupplier boundary;
        final LocalServerSocket listener;
        volatile LocalSocket channel;
        Listener(Handler h,IntSupplier b,Runnable r)throws Exception{refresh=r;handler=h;boundary=b;listener=new LocalServerSocket(UsbSession.NAME);}
        void stop(){
            try{android.system.Os.shutdown(listener.getFileDescriptor(),android.system.OsConstants.SHUT_RDWR);}catch(Exception ignored){}
            try{listener.close();}catch(Exception ignored){}
            LocalSocket c=channel;
            if(c!=null)try{c.close();}catch(Exception ignored){}
        }
        public void run(){
            try{
                while(current==this){
                    LocalSocket socket=listener.accept();
                    channel=socket;
                    UsbSession session=null;Peer connected=null;
                    try{
                        if(current!=this||!UsbFrames.allowed(socket.getPeerCredentials().getUid())||boundary.getAsInt()!=0)continue;
                        socket.setSoTimeout(4500);
                        session=new UsbSession(socket.getInputStream(),socket.getOutputStream());
                        if(current!=this||boundary.getAsInt()!=0)continue;
                        socket.setSoTimeout(9000);
                        connected=new Peer(this,socket);
                        peer=connected;
                        UsbFrames.serve(socket.getInputStream(),socket.getOutputStream(),session.key,connected,OneCable::now);
                    }catch(Exception rejected){ /* fail closed, no wire logs */ }
                    finally{
                        if(session!=null)Arrays.fill(session.key,(byte)0);
                        if(current==this){
                            if(peer==connected)peer=null;
                            status=connected==null?"端点未通过验证":"已断开，等待重连";
                        }
                        channel=null;
                        try{socket.close();}catch(Exception ignored){}
                    }
                }
            }catch(Exception stopped){ /* listener closed */ }
            finally{handler.post(()->{if(current==this){close();status="USB 已断开";}});}
        }
    }
}
