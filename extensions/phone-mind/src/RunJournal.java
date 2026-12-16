package org.fromnextworld.dafeiyu.offline;

import java.io.*;
import java.security.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.crypto.SecretKey;
import static org.fromnextworld.dafeiyu.offline.BowlJson.*;

/** Under PhoneMind's single writer lock. A prior open run never becomes clean on restart.
 * Only the final sealed, credential-free CLEAN marker follows verified writer lock release.
 */
final class RunJournal {
    private static final int DOMAIN=0x58523101;
    final String id;
    final long generation;
    private final File file;
    private final PhoneMind mind;
    private String proofDigest,commit;
    private String storedJournal;
    private final RoundProof316.Link link;
    private long expectedRevision;
    static PublicKey authority(){return receiptKey();}
    static void device(String device)throws IOException{
        require(device!=null&&device.matches("[a-zA-Z0-9_.-]{1,128}"));
    }
    private final SecretKey key;
    private final Map<String,Object> state;
    private final AtomicBoolean stop=new AtomicBoolean();
    private volatile boolean pending,failed;
    private boolean proof;
    private static PublicKey receiptKey(){return null;} // No production receipt authority installed.
    private static String hex(byte[] data){
        StringBuilder s=new StringBuilder();
        for(byte b:data)s.append(Character.forDigit((b&255)>>4,16)).append(Character.forDigit(b&15,16));
        return s.toString();
    }
    static void valid(String id,long gen)throws IOException{
        require(id!=null&&id.matches("[0-9a-f]{32}")&&gen>0);
    }
    RunJournal(File dir,SecretKey key,boolean first,String id,long generation,String device,PhoneMind mind,byte[] previous,String pinned)throws IOException{
        device(device);this.mind=mind;
        String lineage=str(mind.state,"lineage316");
        require(java.nio.file.Files.notExists(new File(dir,"resolution.pin").toPath(),java.nio.file.LinkOption.NOFOLLOW_LINKS)
            &&java.nio.file.Files.notExists(new File(dir,"resolution.pin.new").toPath(),java.nio.file.LinkOption.NOFOLLOW_LINKS));
        valid(id,generation);this.id=id;this.generation=generation;this.key=key;
        file=new File(dir,"run.gcm");
        require(!new File(dir,"run.gcm.new").exists()&&!new File(dir,"run.fault").exists());
        if(first){
            link=null;require(!file.exists());state=map("format",2,"seen",map(),"device",device,"lineage",lineage);
            Sync318.directory(dir.getAbsoluteFile().getParentFile());
        }else{
            PublicKey issuer=authority();
            require(issuer instanceof java.security.interfaces.RSAPublicKey
                &&((java.security.interfaces.RSAPublicKey)issuer).getModulus().bitLength()>=2048);
            byte[] prior=PhoneMind.read(file);
            state=parse(PhoneMind.crypt(DOMAIN,false,key,prior));
            require(num(state,"format")==2&&device.equals(state.get("device"))&&lineage.equals(state.get("lineage"))&&"CLEAN".equals(state.get("phase"))&&!state.containsKey("intent")
                &&num(state,"generation")+1==generation&&!state.containsKey("facts")&&!state.containsKey("terminal"));
            link=RoundProof316.previous(state,prior,mind,key,previous,pinned,generation);
            expectedRevision=link.base;
            mind.verifyDisk();
            require(Arrays.equals(prior,PhoneMind.read(file)));
        }
        Map<String,Object> seen=obj(state.get("seen"));
        String hash=PhoneMind.hash(bytes(id));
        require(!seen.containsKey(hash)&&seen.size()<40000);
        seen.put(hash,true);
        state.put("run",id);state.put("generation",generation);
        state.put("phase","ACTIVE");state.put("sequence",0);state.put("verified",map());persist(mind.effects);
    }
    private void persist()throws IOException{
        persist(null);
    }
    private void persist(EffectFence316 guard)throws IOException{
        persist(guard,state);
    }
    private void persist(EffectFence316 guard,Map<String,Object> candidate)throws IOException{
        require(!failed);
        try{
            byte[] snapshot=PhoneMind.crypt(DOMAIN,true,key,bytes(candidate));
            PhoneMind.replace(file,snapshot,guard);
            storedJournal=PhoneMind.hash(snapshot);
        }catch(EffectFence316.Denied veto){
            throw veto;
        }catch(IOException|RuntimeException e){
            failed=true;
            try{new File(file.getParentFile(),"run.fault").createNewFile();}catch(Exception ignored){}
            throw new IOException("journal");
        }
    }
    String boundDevice()throws IOException{return str(state,"device");}
    boolean halt(){return stop.compareAndSet(false,true);}
    boolean halted(){return stop.get();}
    boolean blocked(){return pending||failed||mind.effects.overlapped()||mind.effects.unverified();}
    EffectFence316 effects(){return mind.effects;}
    void fault(){failed=true;}
    void acceptOpen(byte[] raw)throws IOException{
        try{require(link!=null&&!blocked()&&!halted());link.accept(raw,boundDevice(),id,generation);}
        catch(IOException|RuntimeException bad){fault();throw new IOException("opening rejected");}
    }
    void available()throws IOException{require(link!=null&&link.bound&&!halted()&&!blocked());}
    /** One fenced operation at most. GET has no request body but does create a station receipt. */
    Map<String,Object> prepare(BowlWire.Route route,byte[] body)throws IOException{
        available();require(body!=null&&((route==BowlWire.Route.PULL&&body.length==0)||route==BowlWire.Route.HEART));
        byte[] nonce=new byte[16];new SecureRandom().nextBytes(nonce);
        long n=num(state,"sequence")+1;require(n>0);
        Map<String,Object> op=map("run",id,"generation",generation,"nonce",hex(nonce),"sequence",n,
            "method",route.method,"path",route.path,"sha256",PhoneMind.hash(body));
        require(n<=3000);
        Map<String,Object> candidate=new LinkedHashMap<>(state);
        candidate.put("facts",map("revision",num(mind.state,"revision"),"bytes",body.length,
            "body",Base64.getEncoder().encodeToString(body)));
        candidate.put("sequence",n);candidate.put("intent",op);
        persist(mind.effects,candidate);
        state.putAll(candidate);
        proof=false;pending=true;proofDigest=null;
        return op;
    }
    // Called only by the opening thread before even attempting connect().
    void definitelyUnsent()throws IOException{
        require(pending&&!proof);state.remove("facts");state.remove("intent");persist();pending=false;
    }
    /** Verify a response on this exact exchange. No public injection or reconciliation method.
     * The pinned authority must attest terminal durable commit of every side effect,
     * including fan-out, and deduplication at the server. Ordinary HTTP success is insufficient.
     */
    void verify(byte[] body,String signature)throws IOException{
        require(pending&&!proof&&!failed&&!halted());
        PublicKey k=receiptKey();require(k!=null&&signature!=null&&signature.length()<=1024);
        byte[] message=bytes(map("domain","fishbowl-device-318/v1","operation",state.get("intent"),
            "responseSha256",PhoneMind.hash(body),"outcome","DURABLE_COMMITTED_ALL_EFFECTS"));
        try{
            Signature v=Signature.getInstance("SHA256withRSA");v.initVerify(k);v.update(message);
            byte[] raw=Base64.getDecoder().decode(signature);
            require(Base64.getEncoder().encodeToString(raw).equals(signature)&&v.verify(raw));
        }catch(GeneralSecurityException|IllegalArgumentException e){throw new IOException("proof");}
        Map<String,Object> op=obj(state.get("intent")),result=BowlWire.success(body);
        boolean read="GET".equals(op.get("method"));
        long expected=expectedRevision+(read?0:1);
        require(id.equals(result.get("run"))&&boundDevice().equals(result.get("deviceId"))
            &&generation==num(result,"generation")&&op.get("nonce").equals(result.get("nonce"))
            &&num(op,"sequence")==num(result,"sequence")&&expected==num(result,"stateRevision")
            &&"committed".equals(result.get("outcome"))&&(read?"mailbox_pull":"heartbeat").equals(result.get("op")));
        if(!read)RoundProof316.heartbeat(result,str(parse(Proof316.decode(str(obj(state.get("facts")),"body"),65536)),"activity"),Long.MAX_VALUE);
        proofDigest=PhoneMind.hash(body);commit=signature;
        proof=true;
    }
    /** Called only after protocol-specific validation and business state commit. */
    void confirmed(BowlWire.Route route)throws IOException{
        require(!failed&&pending&&proof&&route.path.equals(obj(state.get("intent")).get("path")));
        Map<String,Object> op=obj(state.get("intent"));
        obj(state.get("verified")).put(str(op,"nonce"),map("operation",op,"responseSha256",proofDigest,"commit",commit,"businessChecked",true,
            "activity",route==BowlWire.Route.HEART?str(parse(Proof316.decode(str(obj(state.get("facts")),"body"),65536)),"activity"):""));
        state.remove("facts");state.remove("intent");persist(mind.effects);proof=false;pending=false;
        if(route==BowlWire.Route.HEART)expectedRevision++;
    }
    void verifyFence()throws IOException{
        require(!failed&&!pending);
        require(!new File(file.getParentFile(),"run.fault").exists()
            &&!new File(file.getParentFile(),"run.gcm.new").exists());
        byte[] encoded=PhoneMind.read(file);require(PhoneMind.hash(encoded).equals(storedJournal));
        Map<String,Object> disk=parse(PhoneMind.crypt(DOMAIN,false,key,encoded));
        require("ACTIVE".equals(disk.get("phase"))&&json(state).equals(json(disk)));
    }
    CleanDirect316.Anchor cleanAfterRelease()throws IOException{
        require(halted()&&!blocked()&&!state.containsKey("intent")&&!state.containsKey("facts"));
        state.put("phase","CLEAN");persist();
        require(storedJournal.equals(PhoneMind.hash(PhoneMind.read(file))));
        return new CleanDirect316.Anchor(file.getAbsoluteFile().getParentFile(),boundDevice(),id,generation,
            str(state,"lineage"),num(state,"sequence"),storedJournal,mind.ledgerDigest(),link);
    }
}
