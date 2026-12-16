package org.fromnextworld.dafeiyu.offline;

import java.io.*;
import java.nio.file.*;
import java.security.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import static org.fromnextworld.dafeiyu.offline.BowlJson.*;

/** Post-crash verification of an existing intent. Does not own a transport, business session or timer. */
public final class Recovery316 implements Closeable {
    private static final int RUN=0x58523101,PIN=0x58503102;
    private static final int OPEN=0,VERIFYING=1,ABORTED=2,COMMITTING=3,RESOLVED=4;
    private final AtomicInteger phase=new AtomicInteger(OPEN);
    private final Thread owner=Thread.currentThread();
    private final Existing316 files;
    private final File journal,pin;
    private final String device,run,source,ledgerSource,challenge;
    private final long generation;
    private final Map<String,Object> state,op,ledger,facts;
    private volatile RecoveryReceipt view;
    private boolean closed,issued;
    private long expectedSeal=-1;
    /** Optional additional binding to the version independently observed by the host during seal. */
    public void expectSealVersion(long version)throws IOException{
        ready();require(!issued&&expectedSeal<0&&version>0);expectedSeal=version;
    }
    private volatile boolean cancelled;
    private volatile RecoveryEvidence evidence;
    private String committedHash;
    public static Recovery316 open(File dir,PhonePort port,String deviceId,String runId,long generation)throws IOException{
        RunJournal.valid(runId,generation);RunJournal.device(deviceId);
        require(port!=null&&deviceId.equals(port.deviceId()));
        Existing316 existing=new Existing316(dir,port.deviceKey());
        try{return new Recovery316(existing,deviceId,runId,generation);}
        catch(IOException|RuntimeException bad){existing.close();throw new IOException("recovery denied");}
    }
    private Recovery316(Existing316 f,String device,String run,long gen)throws IOException{
        this.files=f;this.device=device;this.run=run;generation=gen;
        journal=f.regular("run.gcm");pin=new File(f.folder,"resolution.pin");
        byte[] encoded=PhoneMind.read(journal);
        source=PhoneMind.hash(encoded);
        ledgerSource=PhoneMind.hash(PhoneMind.read(f.regular("ledger.gcm")));
        state=parse(PhoneMind.crypt(RUN,false,f.key,encoded));ledger=f.ledger();
        require(num(state,"format")==2&&device.equals(state.get("device"))&&run.equals(state.get("run"))
            &&num(state,"generation")==gen&&str(ledger,"lineage316").equals(state.get("lineage"))
            &&Boolean.TRUE.equals(obj(state.get("seen")).get(PhoneMind.hash(bytes(run)))));
        boolean settled="RECONCILED".equals(state.get("phase"));
        if(settled){
            require(!state.containsKey("intent")&&!state.containsKey("facts"));
            Map<String,Object> done=obj(state.get("terminal"));
            op=obj(done.get("operation"));facts=null;validateOperation();
            challenge=str(done,"challenge");
            require(ledgerSource.equals(done.get("ledger"))&&issuer().equals(done.get("issuer")));
            Map<String,Object> pinned=parse(PhoneMind.crypt(PIN,false,f.key,PhoneMind.read(f.regular("resolution.pin"))));
            require(source.equals(pinned.get("journal"))&&ledgerSource.equals(pinned.get("ledger")));
            String result=str(done,"state");
            require(result.equals("COMMITTED")||result.equals("REJECTED"));
            view=snapshot(result,str(done,"responseSha256"),num(done,"sealVersion"),false);
            committedHash=source;phase.set(RESOLVED);
        }else{
            require("ACTIVE".equals(state.get("phase"))&&Files.notExists(pin.toPath(),LinkOption.NOFOLLOW_LINKS)
                &&!state.containsKey("terminal"));
            op=obj(state.get("intent"));facts=obj(state.get("facts"));validateOperation();
            require(num(facts,"revision")<=num(ledger,"revision")&&num(facts,"revision")>0);
            verifyRequest();
            challenge=Proof316.challenge();
            view=snapshot("PENDING","",-1,false);
        }
        unchanged();
    }
    public RecoveryEvidence evidence()throws IOException{
        RecoveryEvidence ev=evidence;
        require(!cancelled&&ev!=null);
        return ev;
    }
    private void validateOperation()throws IOException{
        require(op.size()==7&&run.equals(op.get("run"))&&generation==num(op,"generation")
            &&num(op,"sequence")==num(state,"sequence")&&num(op,"sequence")>0
            &&str(op,"nonce").matches("[a-f0-9]{32}")&&str(op,"sha256").matches("[a-f0-9]{64}")
            &&!obj(state.get("verified")).containsKey(str(op,"nonce")));
        String method=str(op,"method"),path=str(op,"path");
        require(("POST".equals(method)&&("heartbeat".equals(path)||"mailbox/reply".equals(path)))
            ||("PUT".equals(method)&&"backup".equals(path)));
    }
    private void verifyRequest()throws IOException{
        byte[] raw;
        if("backup".equals(op.get("path"))){
            raw=PhoneMind.read(files.regular("night.gcm"));
            require(str(facts,"body").isEmpty()&&str(ledger,"stage").equals(op.get("sha256")));
        }else{
            raw=Proof316.decode(str(facts,"body"),65536);
            Map<String,Object> m=parse(raw);
            if("heartbeat".equals(op.get("path")))require(Arrays.asList(PhonePort.Activity.values()).contains(PhonePort.Activity.valueOf(str(m,"activity"))));
            else{
                Map<String,Object> event=obj(obj(ledger.get("events")).get(str(m,"id")));
                require("uncertain".equals(event.get("status"))&&str(m,"status").equals(event.get("intent"))
                    &&PhoneMind.hash(bytes(str(m,"replyText"))).equals(event.get("lineHash")));
            }
        }
        require(raw.length==num(facts,"bytes")&&PhoneMind.hash(raw).equals(op.get("sha256")));
    }
    private static String issuer()throws IOException{
        PublicKey key=RunJournal.authority();require(key!=null);return PhoneMind.hash(key.getEncoded());
    }
    private void unchanged()throws IOException{
        files.intact();require(source.equals(PhoneMind.hash(PhoneMind.read(journal)))
            &&ledgerSource.equals(PhoneMind.hash(PhoneMind.read(files.regular("ledger.gcm")))));
    }
    private RecoveryReceipt snapshot(String result,String digest,long seal,boolean released)throws IOException{
        return new RecoveryReceipt(device,run,generation,str(op,"nonce"),num(op,"sequence"),str(op,"method"),
            str(op,"path"),str(op,"sha256"),digest,challenge,seal,result,released);
    }
    private void ready()throws IOException{
        require(Thread.currentThread()==owner&&!closed&&!owner.isInterrupted()&&phase.get()==OPEN);
        unchanged();
    }
    public RecoveryReceipt receipt(){return view;}
    public byte[] sealBody()throws IOException{ready();return Proof316.seal(view);}
    public byte[] reconcileBody()throws IOException{
        ready();issued=true;return Proof316.query(view,op,state);
    }
    public void cancel(){
        cancelled=true;
        phase.compareAndSet(OPEN,ABORTED);phase.compareAndSet(VERIFYING,ABORTED);
    }
    public RecoveryReceipt apply(byte[] rawResponse,String signatureHeader)throws IOException{
        ready();require(issued&&phase.compareAndSet(OPEN,VERIFYING));
        try{
            require(rawResponse!=null&&rawResponse.length>0&&rawResponse.length<=2*1024*1024);
            byte[] response=rawResponse.clone();
            RecoveryEvidence.prior(state,op);
            Proof316 result=Proof316.verify(view,op,state,facts,response,signatureHeader);
            require(expectedSeal<0||expectedSeal==result.sealVersion);
            verifyRequest();unchanged();
            require(Files.notExists(pin.toPath(),LinkOption.NOFOLLOW_LINKS));
            Map<String,Object> next=new LinkedHashMap<>(state);
            next.remove("intent");next.remove("facts");next.put("phase","RECONCILED");
            next.put("terminal",map("operation",op,"challenge",challenge,"state",result.state,
                "issuer",issuer(),"origin",source,"ledger",ledgerSource,"sealVersion",result.sealVersion,
                "responseSha256",result.digest,"evidenceSha256",PhoneMind.hash(response)));
            byte[] sealed=PhoneMind.crypt(RUN,true,files.key,bytes(next));
            byte[] guard=PhoneMind.crypt(PIN,true,files.key,bytes(map("journal",PhoneMind.hash(sealed),"ledger",ledgerSource)));
            require(!owner.isInterrupted()&&phase.compareAndSet(VERIFYING,COMMITTING));
            // The pin prevents an earlier journal being substituted after resolution. A torn pair blocks reuse.
            PhoneMind.replace(pin,guard);unchanged();
            require(!owner.isInterrupted());
            PhoneMind.replace(journal,sealed);
            require(Arrays.equals(PhoneMind.read(journal),sealed)&&Arrays.equals(PhoneMind.read(pin),guard));
            view=snapshot(result.state,result.digest,result.sealVersion,false);
            committedHash=PhoneMind.hash(sealed);
            phase.set(RESOLVED);return view;
        }catch(IOException|RuntimeException bad){
            phase.set(ABORTED);throw new IOException("unresolved");
        }
    }
    public void close()throws IOException{
        require(Thread.currentThread()==owner);
        if(closed)return;
        closed=true;
        Map<String,Object> record=null;
        try{
            if(phase.get()==RESOLVED&&!cancelled&&!owner.isInterrupted()){
                files.intact();
                byte[] enc=PhoneMind.read(journal);
                require(committedHash.equals(PhoneMind.hash(enc))
                    &&ledgerSource.equals(PhoneMind.hash(PhoneMind.read(files.regular("ledger.gcm")))));
                Map<String,Object> guard=parse(PhoneMind.crypt(PIN,false,files.key,PhoneMind.read(files.regular("resolution.pin"))));
                require(committedHash.equals(guard.get("journal"))&&ledgerSource.equals(guard.get("ledger")));
                record=parse(PhoneMind.crypt(RUN,false,files.key,enc));
            }
        }finally{files.close();}
        view=snapshot(view.state,view.responseSha256,view.sealVersion,true);
        if(record!=null)evidence=new RecoveryEvidence(record,committedHash,view);
    }
}
