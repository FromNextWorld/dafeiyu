package org.fromnextworld.dafeiyu.offline;

import java.io.IOException;
import java.util.List;
import static org.fromnextworld.dafeiyu.offline.BowlJson.require;

/** No monitor shared with blocking IO. The owner thread is also the only drain/finalization writer. */
final class StopRun implements StopSession {
    private final Thread owner=Thread.currentThread();
    private final FishbowlPhone core;
    private final PhoneMind mind;
    private final RunJournal journal;
    private volatile boolean inside, finishing;
    private volatile StopReceipt terminal;
    private CleanDirect316.Anchor anchor;
    private boolean claimed;
    CleanDirect316.Anchor claim(StopReceipt receipt)throws IOException{
        require(Thread.currentThread()==owner&&!claimed&&anchor!=null&&receipt!=null&&receipt==terminal
            &&"STOPPED".equals(receipt.state)&&receipt.callsDrained&&receipt.writesDrained
            &&receipt.lockReleased&&receipt.unresolvedCount==0&&mind.released()
            &&mind.effects.drained()&&!mind.effects.overlapped()&&!journal.blocked());
        claimed=true;
        return anchor;
    }

    StopRun(FishbowlPhone core,PhoneMind mind,RunJournal journal){
        this.core=core;this.mind=mind;this.journal=journal;
    }
    private boolean openingAttempted;
    void openStation(FishbowlPhone.Opening station)throws IOException{
        require(Thread.currentThread()==owner&&!inside&&!finishing&&!journal.halted()&&terminal==null
            &&station!=null&&!openingAttempted&&journal.generation>1);
        openingAttempted=true;inside=true;
        try{
            mind.effects.begin();
            final byte[][] response=new byte[1][];
            mind.effects.execute("OPEN_STATION",()->response[0]=station.open());
            require(!journal.halted()&&mind.effects.currentTicket());
            journal.acceptOpen(response[0]);
            mind.effects.returned();
        }catch(IOException|RuntimeException e){journal.fault();throw new IOException("station opening denied");}
        finally{inside=false;}
    }
    private interface Job<T>{T run()throws IOException;}
    private <T> T call(Job<T> job)throws IOException{
        require(Thread.currentThread()==owner&&!inside&&!finishing&&!journal.halted());
        inside=true;
        try{
            require(!journal.halted());journal.available();mind.effects.begin();
            T value=job.run();
            mind.effects.returned();
            require(!journal.halted()&&!journal.blocked()&&mind.effects.currentTicket());return value;
        }catch(EffectFence316.Denied rejected){
            mind.discard();throw rejected;
        }catch(RuntimeException e){
            journal.fault();throw new IOException("local failure");
        }catch(Error fatal){
            journal.fault();throw fatal;
        }finally{
            if(!mind.healthy())journal.fault();
            inside=false;
        }
    }
    public StopReceipt requestStop(){
        mind.effects.revoke();
        if(journal.halt())core.cancel();
        return stopStatus();
    }
    public StopReceipt stopStatus(){
        StopReceipt last=terminal;if(last!=null)return last;
        boolean drained=journal.halted()&&!inside&&core.wire.quiet()&&mind.effects.drained();
        return new StopReceipt(journal.id,journal.generation,drained,false,false,journal.blocked()?1:0);
    }
    public StopReceipt finishStop(){
        if(Thread.currentThread()!=owner||terminal!=null||finishing||inside||!journal.halted()||!core.wire.quiet()||!mind.effects.drained())
            return stopStatus();
        finishing=true;
        boolean released=false,clean=false;
        try{
            if(!mind.healthy())journal.fault();
            if(!journal.blocked()){
                try{journal.verifyFence();mind.verifyDisk();}
                catch(IOException|RuntimeException bad){journal.fault();}
            }
            mind.close();released=mind.released();
            if(released&&!journal.blocked()){
                mind.effects.finalMarker(()->anchor=journal.cleanAfterRelease());
                clean=true;
            }
        }catch(IOException|RuntimeException bad){journal.fault();}
        // Every error leaves the durable ACTIVE marker or fault fence. Never mint a positive receipt on error.
        terminal=new StopReceipt(journal.id,journal.generation,true,clean,released,clean?0:1);
        return terminal;
    }
    public void cancel(){
        if(terminal==null&&!finishing)journal.fault();
        requestStop();
    }
    public void close()throws IOException{
        if(terminal!=null)return;
        cancel();
        require(Thread.currentThread()==owner&&finishStop().lockReleased);
    }
    public void tick()throws IOException{call(()->{core.tick();return null;});}
    public void heartbeat()throws IOException{call(()->{core.heartbeat();return null;});}
    public void pull()throws IOException{call(()->{core.pull();return null;});}
    public List<PhonePort.Mail> pending()throws IOException{return call(core::pending);}
    public void reply(String id)throws IOException{call(()->{core.reply(id);return null;});}
    public void digest(String id)throws IOException{call(()->{core.digest(id);return null;});}
    public void nightly()throws IOException{call(()->{core.nightly();return null;});}
    public void verifyLatest(String expected)throws IOException{call(()->{core.verifyLatest(expected);return null;});}
    public void prune(String id)throws IOException{call(()->{core.prune(id);return null;});}
    public void rest(boolean forced)throws IOException{call(()->{core.rest(forced);return null;});}
    public int energy()throws IOException{return call(core::energy);}
    public boolean presentLocal(long epoch)throws IOException{return call(()->core.presentLocal(epoch));}
}
