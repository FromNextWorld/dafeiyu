package org.fromnextworld.dafeiyu.offline;

import java.io.*;
import java.util.Objects;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import java.util.function.*;
import javax.crypto.SecretKey;

/** One serialized queue per app process, including across replacement PetServices.
 * UI thread owns sampling. IO owns open, tick, present and close. */
final class SaltRuntime implements PhonePort {
    interface Vault {
        char[] take() throws IOException;
        SecretKey device() throws IOException;
        SecretKey recovery() throws IOException;
    }
    interface Factory { PhoneSession open(PhonePort p,boolean first)throws IOException; }
    static final ExecutorService IO=Executors.newSingleThreadExecutor(r->{
        Thread t=new Thread(r,"salt-317");t.setDaemon(true);return t;
    });
    private final Executor io,ui;
    private final Factory factory;
    private final LongSupplier elapsed;
    private final Vault vault;
    private final AtomicReference<Frame> frame=new AtomicReference<>();
    private final AtomicReference<PhoneSession> handle=new AtomicReference<>();
    private final AtomicBoolean ticking=new AtomicBoolean(),speaking=new AtomicBoolean();
    private volatile long generation;
    private volatile boolean granted,failed;
    private long epoch,due;
    private boolean opening,pendingEdge;
    private final Runnable silence;
    SaltRuntime(Executor io,Executor ui,LongSupplier clock,Vault vault,Factory factory,Runnable silence){
        this.io=io;this.ui=ui;this.elapsed=clock;this.vault=vault;this.factory=factory;this.silence=silence;
    }
    public long elapsed(){return elapsed.getAsLong();}
    public Frame current(){
        Frame f=frame.get();long now=elapsed();
        return granted&&!failed&&f!=null&&now>=f.sampled&&now-f.sampled<=5000?f:null;
    }
    public char[] takeBearer() throws IOException{
        Frame f=current();if(f==null)throw new IOException();
        char[] b;
        long g=generation;
        try{b=vault.take();}catch(IOException unavailable){if(g==generation)fail(g);throw new IOException();}
        if(!same(f)){java.util.Arrays.fill(b,'\0');throw new IOException();}
        return b;
    }
    public SecretKey deviceKey() throws IOException{return vault.device();}
    // Backup and receipt custody have no grant in this build.
    public SecretKey recoveryKey() throws IOException{throw new IOException();}
    public void receipt(long d,String digest,long r)throws IOException{throw new IOException();}
    public boolean approve(String purpose,String id,String text,long expected){return false;}
    public String generate(Mail data){return null;}
    boolean active(){return granted&&!failed;}
    boolean busy(){return opening||active();}
    boolean fault(){return failed;}
    private boolean same(Frame f){Frame x=current();return f!=null&&x!=null&&f.epoch==x.epoch;}
    interface Prepare {void run()throws IOException;}
    void authorize(boolean sole,boolean approved,boolean confirmedEmpty,boolean first,Prepare prepare){
        if(!sole||!approved||first||busy())return;
        final long g=++generation;
        opening=true;failed=false;invalidate();
        io.execute(()->{
            if(g!=generation)return;
            PhoneSession s=null;
            try{
                prepare.run();
                if(g!=generation)return;
                s=factory.open(this,false);
                if(s==null)throw new IOException();
                if(g!=generation){s.cancel();s.close();return;}
                handle.set(s);
                if(g!=generation){if(handle.compareAndSet(s,null)){s.cancel();s.close();}return;}
                ui.execute(()->{if(g==generation){opening=false;granted=true;}});
            }catch(IOException|RuntimeException e){fail(g);}
        });
    }
    private void fail(long g){
        if(g!=generation)return;
        ui.execute(()->{if(g==generation){stop();failed=true;}});
    }
    void stop(){
        ++generation;granted=false;opening=false;invalidate();
        PhoneSession s=handle.getAndSet(null);
        if(s!=null){
            s.cancel();
            io.execute(()->{try{s.close();}catch(IOException|RuntimeException ignored){failed=true;}});
        }
    }
    void contentChanged(){
        Frame f=current();
        if(f!=null)frame.set(new Frame(f.sampled,++epoch,true,true,true,false,f.idle,false,f.activity,null,null,f.leases));
    }
    void invalidate(){
        Frame old=frame.getAndSet(null);
        ++epoch;due=0;pendingEdge=false;
        if(old!=null)silence.run();
    }
    // Only a real recent daily pulse can create a state. No inferred game title or text.
    static Activity resolve(String pulse,boolean home,boolean watching,boolean playing){
        if(home&&playing&&("play".equals(pulse)||"design".equals(pulse)))return Activity.playing_game;
        if(!home&&watching&&"watch".equals(pulse))return Activity.browsing_social;
        if(home&&!playing&&"idle".equals(pulse))return Activity.in_room_free;
        return null;
    }
    void sample(boolean online,boolean awake,boolean owner,Activity activity,boolean idleWindow,String leases){
        if(!active()||!online||!awake||owner||activity==null){if(frame.get()!=null)invalidate();return;}
        long t=elapsed();
        Frame old=current();
        boolean idle=idleWindow&&activity==Activity.in_room_free;
        boolean changed=old==null||activity!=old.activity||idle!=old.idle||!Objects.equals(leases,old.leases);
        if(changed)++epoch;
        Frame f=new Frame(t,epoch,true,true,true,false,idle,false,activity,null,null,leases);
        frame.set(f);
        if(old==null||idle&&!old.idle)pendingEdge=true;
        if((pendingEdge||t>=due)&&ticking.compareAndSet(false,true)){
            pendingEdge=false;due=t+40000;
            long g=generation;
            io.execute(()->{
                try{
                    PhoneSession s=handle.get();
                    if(g==generation&&s!=null&&same(f))s.tick();
                }catch(IOException e){
                    // The core reports a combined transport failure as "tick".
                    // Do not retry inline. Never retain/log exception details.
                    if(!"tick".equals(e.getMessage()))fail(g);
                    else verifyStore(g);
                }catch(RuntimeException e){fail(g);}
                finally{ticking.set(false);}
            });
        }
    }
    private void verifyStore(long g){
        PhoneSession s=handle.get();
        if(generation!=g||s==null)return;
        try{s.energy();}catch(IOException|RuntimeException badStore){fail(g);}
    }
    void present(Runnable validateOnUi, Runnable draw){
        Frame f=current();long g=generation;
        if(f==null||!speaking.compareAndSet(false,true))return;
        io.execute(()->{
            try{
                PhoneSession s=handle.get();
                if(g==generation&&s!=null&&same(f)&&elapsed()-f.sampled<=5000&&s.presentLocal(f.epoch)){
                    ui.execute(()->{
                        if(g!=generation||!same(f)||elapsed()-f.sampled>5000)return;
                        validateOnUi.run();
                        if(g==generation&&same(f)&&elapsed()-f.sampled<=5000)draw.run();
                    });
                }
            }catch(IOException ignored){verifyStore(g);}
            catch(RuntimeException failure){fail(g);}
            finally{speaking.set(false);}
        });
    }
}
