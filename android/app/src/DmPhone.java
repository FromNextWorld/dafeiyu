package org.fromnextworld.dafeiyu.offline;

import android.app.KeyguardManager;
import android.content.Context;
import android.net.LocalServerSocket;
import android.net.LocalSocket;
import android.os.*;
import android.security.keystore.*;
import android.system.*;
import java.io.*;
import java.security.*;
import java.util.concurrent.*;
import javax.crypto.*;
import static org.fromnextworld.dafeiyu.offline.BowlJson.*;

/** Owned by the visible private page, never by the life reader or the filming bridge. */
final class DmPhone implements Runnable {
    private static final String SLOT="dafeiyu.offline.dm363.storage.v1",KS="AndroidKeyStore";
    private static DmCore owner;
    private final DmActivity host;
    private final DmCore core;
    private final LocalServerSocket listener;
    private volatile LocalSocket active;
    private volatile boolean stopped;
    private volatile long until;
    private volatile Vote question;
    static long now(){return SystemClock.elapsedRealtime();}
    static synchronized DmCore open(Context ctx)throws Exception{
        if(owner!=null)return owner;
        File folder=new File(ctx.getNoBackupFilesDir(),"dm363-v1");
        KeyStore store=KeyStore.getInstance(KS);store.load(null);
        if(!store.containsAlias(SLOT)){
            require(!folder.exists());
            KeyGenerator gen=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,KS);
            gen.init(new KeyGenParameterSpec.Builder(SLOT,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
                .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setRandomizedEncryptionRequired(true).build());
            gen.generateKey();
        }
        Key key=store.getKey(SLOT,null);
        require(key instanceof SecretKey&&key.getEncoded()==null);
        DmStore db=new DmStore(folder,(SecretKey)key,dir->{
            require(dir.isDirectory());
            FileDescriptor fd=Os.open(dir.getAbsolutePath(),OsConstants.O_RDONLY,0);
            try{Os.fsync(fd);}finally{Os.close(fd);}
        });
        owner=new DmCore(db,DmImages::valid,DmPhone::now);return owner;
    }
    static boolean unlocked(Context c){
        KeyguardManager km=c.getSystemService(KeyguardManager.class);
        return km!=null&&!km.isKeyguardLocked()&&!km.isDeviceLocked()&&c.getSystemService(PowerManager.class).isInteractive();
    }
    DmPhone(DmActivity activity,DmCore c)throws IOException{
        host=activity;core=c;listener=new LocalServerSocket(DmWire.SERVICE);
    }
    void start(){new Thread(this,"private-chat-363").start();}
    void arm(){until=now()+90000;}
    int left(){return (int)Math.max(0,(until-now()+999)/1000);}
    boolean live(){return !stopped&&host.present&&unlocked(host)&&UsbBoundary.read(host)==0;}
    static final class Vote {
        private final CountDownLatch waiting=new CountDownLatch(1);
        private boolean yes;
        synchronized void decide(boolean choice){
            if(waiting.getCount()==0)return;
            yes=choice;waiting.countDown();
        }
        boolean answer(long milli)throws InterruptedException{
            return waiting.await(Math.max(0,milli),TimeUnit.MILLISECONDS)&&yes;
        }
        boolean pending(){return waiting.getCount()!=0;}
    }
    void stop(){
        stopped=true;until=0;
        Vote v=question;if(v!=null)v.decide(false);
        try{Os.shutdown(listener.getFileDescriptor(),OsConstants.SHUT_RDWR);}catch(Exception ignored){}
        try{listener.close();}catch(Exception ignored){}
        LocalSocket s=active;
        if(s!=null){
            try{s.shutdownInput();}catch(Exception ignored){}
            try{s.shutdownOutput();}catch(Exception ignored){}
            try{s.close();}catch(Exception ignored){}
        }
        try{core.lost(core.epoch());}catch(Exception e){host.problem();}
    }
    public void run(){
        try{
            while(!stopped){
                LocalSocket s=listener.accept();active=s;
                try{
                    if(!live()||!UsbFrames.allowed(s.getPeerCredentials().getUid()))continue;
                    s.setSoTimeout(6500);
                    new DmWire(s.getInputStream(),s.getOutputStream(),core,new DmWire.Gate(){
                        public boolean alive(){return active==s&&live();}
                        public boolean armed(){return left()>0&&question==null;}
                        public boolean confirm(String digits)throws Exception{
                            long end=until;until=0;
                            if(end<=now()||!alive())return false;
                            Vote vote=new Vote();question=vote;
                            host.runOnUiThread(()->host.askPair(DmPhone.this,vote,digits));
                            try{return vote.answer(end-now())&&end>now()&&alive();}
                            finally{
                                vote.decide(false);question=null;
                                host.runOnUiThread(()->host.dismissVote(vote));
                            }
                        }
                        public void connected()throws Exception{require(alive());s.setSoTimeout(120000);}
                        public void changed(){host.refreshLater();}
                    }).serve();
                }catch(EOFException ignored){}
                catch(Exception closed){if(!stopped)host.wireProblem();}
                finally{
                    active=null;try{s.close();}catch(Exception ignored){}
                }
            }
        }catch(Exception failed){/* do not log transport data */}
        finally{if(!stopped)host.runOnUiThread(()->host.ended(this));}
    }
}
