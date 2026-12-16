package org.fromnextworld.dafeiyu.offline;

import java.io.IOException;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import static org.fromnextworld.dafeiyu.offline.BowlJson.require;

/**
 * Per-run rendezvous. UI never waits on the IO worker. A failed collision is
 * NOT a completed revocation and cannot yield a positive handover receipt.
 */
public final class EffectFence316 {
    private static final int IDLE=0, EXECUTING=1, CLOSING=2, CLOSED=3, DISPUTED=4;
    private static final class Cell {
        final int phase;
        final long epoch;
        Cell(int phase,long epoch){this.phase=phase;this.epoch=epoch;}
    }
    private final AtomicReference<Cell> cell=new AtomicReference<>(new Cell(IDLE,-1));
    private final AtomicBoolean bound=new AtomicBoolean();
    private final String run;
    private final long generation;
    private PhonePort port;
    private Execution316 authority;
    boolean unverified(){return authority==null||authority.failed();}
    // Local stop has already closed the UI gate. Acquire only the external
    // exclusion interval for the final marker. No new business is admitted.
    void finalMarker(Primitive marker)throws IOException{
        require(drained()&&!overlapped()&&!unverified());
        authority.enter("CLEAN_MARKER");
        try{marker.perform();}finally{authority.leave("CLEAN_MARKER");}
    }
    void returned()throws IOException{authority.check("RETURN");}
    void ready()throws IOException{authority.check("OPENED");}
    private long ticket=-1; // opening thread only, -1 is exclusively for initialization
    private boolean initializing=true;
    public EffectFence316(String runId,long generation){
        if(runId==null||!runId.matches("[0-9a-f]{32}")||generation<=0)throw new IllegalArgumentException();
        this.run=runId;this.generation=generation;
    }
    /** Invoke BEFORE publishing the new epoch, including temporary invalidation. Single publisher. */
    public boolean advance(long epoch){
        Cell c=cell.get();
        if(c.phase==IDLE&&epoch>=0&&epoch>c.epoch&&cell.compareAndSet(c,new Cell(IDLE,epoch)))return true;
        for(;;){
            c=cell.get();
            if(c.phase!=IDLE&&c.phase!=EXECUTING)return false;
            if(cell.compareAndSet(c,new Cell(c.phase==IDLE?DISPUTED:CLOSING,c.epoch)))return false;
        }
    }
    /** A successful idle->closed transition excludes all future effect invocations.
     * If a primitive owns this interval, close it permanently as disputed. */
    public boolean revoke(){
        for(;;){
            Cell c=cell.get();
            if(c.phase==CLOSED)return true;
            if(c.phase!=IDLE&&c.phase!=EXECUTING)return false;
            boolean free=c.phase==IDLE;
            if(cell.compareAndSet(c,new Cell(free?CLOSED:CLOSING,c.epoch)))return free;
        }
    }
    public boolean drained(){int p=cell.get().phase;return p==CLOSED||p==DISPUTED;}
    public boolean overlapped(){int p=cell.get().phase;return p==CLOSING||p==DISPUTED;}
    void bind(String id,long gen,PhonePort p)throws IOException{
        require(run.equals(id)&&generation==gen&&p.effects()==this&&bound.compareAndSet(false,true));
        port=p;
        require(cell.get().phase==IDLE);
        authority=new Execution316(id,gen,p);
        require(cell.get().phase==IDLE);
    }
    void opened()throws IOException{
        initializing=false;require(cell.get().phase==IDLE);
    }
    void begin()throws IOException{
        Cell c=cell.get();
        ticket=c.epoch;
        if(initializing||c.phase!=IDLE||!valid())throw new Denied();
        authority.check("CALL");
        if(!currentTicket())throw new Denied();
    }
    private boolean valid(){
        if(port.effects()!=this)return false;
        if(initializing)return true;
        PhonePort.Frame f=port.current();
        long now=port.elapsed();
        return f!=null&&ticket>=0&&f.epoch==ticket&&f.sole&&f.authorized&&!f.owner
            &&f.sampled>=0&&now>=f.sampled&&now-f.sampled<=5000;
    }
    boolean currentTicket(){
        Cell c=cell.get();
        return c.phase==IDLE&&c.epoch==ticket&&valid();
    }
    interface Primitive {void perform()throws IOException;}
    static final class Denied extends IOException {
        private static final long serialVersionUID=1;
        private Denied(){super("effect denied");}
    }
    // One interval per primitive. No lease is carried over from a preceding primitive.
    void execute(String kind,Primitive operation)throws IOException{
        Cell free=cell.get();
        if(free.phase!=IDLE||(!initializing&&free.epoch!=ticket)||!valid())throw new Denied();
        Cell held=new Cell(EXECUTING,free.epoch);
        if(!cell.compareAndSet(free,held))throw new Denied();
        try{
            // The external arbiter retains this unique interval across the actual
            // primitive. OFF during this interval is permanently disputed.
            try{authority.enter(kind);}catch(IOException beforeInvocation){throw new Denied();}
            try{
                if(cell.get()!=held||!valid())throw new Denied();
                operation.perform();
            }finally{
                // A lost LEAVE is not a pre-connect veto, even on an exception.
                authority.leave(kind);
            }
        }finally{
            try{
                if(!valid())revoke();
            }catch(RuntimeException|Error bad){revoke();throw bad;}
            finally{
                if(!cell.compareAndSet(held,new Cell(IDLE,free.epoch)))
                    cell.set(new Cell(DISPUTED,free.epoch));
            }
        }
    }
}
