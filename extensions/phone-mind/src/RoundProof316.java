package org.fromnextworld.dafeiyu.offline;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import javax.crypto.SecretKey;
import static org.fromnextworld.dafeiyu.offline.BowlJson.*;
import org.fromnextworld.dafeiyu.offline.CleanDirect316.Anchor;

/** Full local/remote verification, shared by a live check and historical validation.
 * This class cannot issue an identity-bound evidence object or open a business session. */
final class RoundProof316 {
    private static final int DOMAIN=0x58433106;
    static boolean publicActivity(String activity){
        return "in_room_free".equals(activity)||"browsing_social".equals(activity);
    }
    static final class Link {
        final long base,previousSeal,epoch;
        final String pin,priorRun,priorChallenge,priorDigest;
        final Set<String> previousNonces;
        boolean bound;
        String openHash,roundId;
        Link(long base,long previousSeal,long epoch,String pin,String run,String challenge,String priorDigest,Set<String> ids){
            this.base=base;this.previousSeal=previousSeal;this.epoch=epoch;this.pin=pin;
            this.priorDigest=priorDigest;priorRun=run;priorChallenge=challenge;previousNonces=new HashSet<>(ids);
        }
        static Link first(){return new Link(0,0,1,"","","",Seal316.ZERO,Collections.<String>emptySet());}
        void accept(byte[] body,String device,String run,long generation)throws IOException{
            Map<String,Object> ack=BowlWire.success(bounded(body,16384));
            require(!bound&&Boolean.TRUE.equals(ack.get("fenceEnabled"))&&device.equals(ack.get("deviceId"))
                &&"v1_1_run".equals(ack.get("protocolMode"))&&run.equals(ack.get("run"))&&!run.equals(priorRun)
                &&generation==num(ack,"generation")&&epoch==num(ack,"roundEpoch")&&"open".equals(ack.get("status"))
                &&Boolean.FALSE.equals(ack.get("enableTestAllOps"))
                &&Arrays.asList("heartbeat","mailbox_pull").equals(ack.get("allowedOps"))
                &&base==num(ack,"stateRevision")&&base==num(ack,"openedAtStateRevision")
                &&time(str(ack,"openedAt"))>0);
            roundId=str(ack,"roundId");
            require(roundId.equals("rnd_"+epoch+"_"+run.substring(0,8)+"_g"+generation));
            // Exclude the lease and all unrecognized fields, including from the archived proof.
            openHash=PhoneMind.hash(bytes(map("device",device,"run",run,"generation",generation,
                "epoch",epoch,"round",roundId,"base",base,"openedAt",ack.get("openedAt"),"allowed",ack.get("allowedOps"))));
            bound=true;
        }
    }
    static Link previous(Map<String,Object> state,byte[] journal,PhoneMind mind,SecretKey key,
                         byte[] prior,String pin,long generation)throws IOException{
        require(state.size()==9&&num(state,"generation")==generation-1
            &&obj(state.get("seen")).size()==generation-1&&"CLEAN".equals(state.get("phase")));
        require(Boolean.TRUE.equals(obj(state.get("seen")).get(PhoneMind.hash(bytes(str(state,"run"))))));
        if(generation==2){
            require(prior==null&&pin==null&&num(state,"sequence")==0&&obj(state.get("verified")).isEmpty()
                &&mind.events().isEmpty()&&mind.removed().isEmpty());
            return Link.first();
        }
        require(generation==3&&pin!=null&&pin.matches("[0-9a-f]{64}"));
        byte[] enc=bounded(prior,PhoneMind.LIMIT);
        require(pin.equals(PhoneMind.hash(enc)));
        Map<String,Object> saved=parse(PhoneMind.crypt(DOMAIN,false,key,enc));
        String device=str(state,"device"),run=str(state,"run"),lineage=str(state,"lineage");
        require("CLEAN_DIRECT_316/1.6".equals(saved.get("domain"))&&device.equals(saved.get("device"))
            &&run.equals(saved.get("run"))&&num(saved,"generation")==2&&lineage.equals(saved.get("lineage"))
            &&PhoneMind.hash(journal).equals(saved.get("journal"))&&mind.ledgerDigest().equals(saved.get("ledger"))
            &&json(state.get("verified")).equals(json(saved.get("verified")))&&"".equals(saved.get("prior"))
            &&num(saved,"base")==0&&num(saved,"previousSeal")==0&&num(saved,"epoch")==1
            &&str(saved,"openHash").matches("[0-9a-f]{64}"));
        Link first=Link.first();first.roundId="rnd_1_"+run.substring(0,8)+"_g2";
        first.openHash=str(saved,"openHash");first.bound=true;
        Anchor old=new Anchor(null,device,run,2,lineage,num(state,"sequence"),str(saved,"journal"),str(saved,"ledger"),first);
        RoundProof316 verified=new RoundProof316(old,str(saved,"challenge"),state,mind.state);
        verified.seal(Proof316.decode(str(saved,"seal"),Seal316.LIMIT),num(saved,"sealVersion"),str(saved,"sealSignature"));
        verified.verify(Proof316.decode(str(saved,"response"),2*1024*1024),str(saved,"signature"));
        require(verified.revision==num(saved,"end")&&verified.revision>0);
        return new Link(verified.revision,verified.version,first.epoch+1,pin,run,verified.challenge,verified.sealed.digest,
            obj(state.get("verified")).keySet());
    }

    private final Anchor anchor;
    private final String challenge;
    private final Map<String,Object> events,localVerified;
    final List<RecoveryEvidence.Operation> rows=new ArrayList<>();
    final List<Long> revisions=new ArrayList<>();
    private final List<String> activities=new ArrayList<>();
    long version,revision;
    String sealDigest,rawDigest,signatureDigest;
    private String sealTime,header;
    private byte[] sealBytes,responseBytes;
    private final Thread owner=Thread.currentThread();
    RoundProof316(Anchor a,String challenge,Map<String,Object> state,Map<String,Object> ledger)throws IOException{
        anchor=a;this.challenge=challenge;
        require(a.link!=null&&a.link.bound&&challenge.matches("[0-9a-f]{64}")
            &&!challenge.equals(a.link.priorChallenge)&&a.count>0&&a.count<=3000);
        events=obj(ledger.get("events"));localVerified=obj(state.get("verified"));

        PhoneMind.validate(ledger);
        require(num(ledger,"revision")>0&&a.lineage.equals(ledger.get("lineage316"))
            &&UUID.fromString(a.lineage).toString().equals(a.lineage)
            &&"".equals(ledger.get("stage"))&&Boolean.FALSE.equals(ledger.get("receipt")));
        for(Object x:obj(ledger.get("events")).values()){
            Map<String,Object> row=obj(x);
            require(!"conflict".equals(str(row,"status"))&&!"uncertain".equals(str(row,"status"))&&!row.containsKey("intent")&&!row.containsKey("lineHash"));
        }
        require(state.size()==9&&num(state,"format")==2&&a.device.equals(state.get("device"))
            &&a.lineage.equals(state.get("lineage"))&&a.run.equals(state.get("run"))
            &&num(state,"generation")==a.generation&&"CLEAN".equals(state.get("phase"))
            &&!state.containsKey("intent")&&!state.containsKey("facts")&&!state.containsKey("terminal")
            &&num(state,"sequence")==a.count);
        Map<String,Object> seen=obj(state.get("seen"));
        require(Boolean.TRUE.equals(seen.get(PhoneMind.hash(bytes(a.run))))&&seen.size()<=40000);
        for(Map.Entry<String,Object> previous:seen.entrySet())
            require(previous.getKey().matches("[0-9a-f]{64}")&&Boolean.TRUE.equals(previous.getValue()));
        Map<String,Object> confirmed=obj(state.get("verified"));
        require(confirmed.size()==a.count);
        for(Map.Entry<String,Object> item:confirmed.entrySet()){
            Map<String,Object> row=obj(item.getValue()),op=obj(row.get("operation"));
            ordered(op,"run generation nonce sequence method path sha256");
            require(row.size()==5&&Boolean.TRUE.equals(row.get("businessChecked"))
                &&a.run.equals(str(op,"run"))&&num(op,"generation")==a.generation
                &&num(op,"sequence")==rows.size()+1&&item.getKey().equals(str(op,"nonce"))
                &&!a.link.previousNonces.contains(item.getKey()));
            String activity=str(row,"activity");
            boolean pull="GET".equals(op.get("method"))&&"mailbox/pending".equals(op.get("path"));
            require(pull?activity.isEmpty():"POST".equals(op.get("method"))&&"heartbeat".equals(op.get("path"))
                &&publicActivity(activity));
            byte[] request=pull?new byte[0]:bytes(map("activity",activity,"gameStatus",null,"reportedMood",null));
            require(PhoneMind.hash(request).equals(str(op,"sha256")));
            long before=revisions.isEmpty()?a.link.base:revisions.get(revisions.size()-1);
            revisions.add(before+(pull?0:1));
            String hash=str(row,"responseSha256");
            Proof316.signCheck(bytes(map("domain","fishbowl-device-318/v1","operation",op,
                "responseSha256",hash,"outcome","DURABLE_COMMITTED_ALL_EFFECTS")),str(row,"commit"));
            rows.add(new RecoveryEvidence.Operation(op,hash,"COMMITTED"));
            activities.add(activity);
        }
        require(!rows.isEmpty()&&revisions.get(revisions.size()-1)>a.link.base);
    }
    private static void ordered(Map<String,Object> row,String fields)throws IOException{
        require(new ArrayList<>(row.keySet()).equals(Arrays.asList(fields.split(" "))));
    }
    private void identity(Map<String,Object> m)throws IOException{
        require(Boolean.TRUE.equals(m.get("ok"))&&Boolean.TRUE.equals(m.get("sealed"))
            &&anchor.device.equals(m.get("deviceId"))&&anchor.run.equals(m.get("run"))
            &&num(m,"generation")==anchor.generation);
    }
    private static byte[] bounded(byte[] value,int max)throws IOException{
        require(value!=null&&value.length>0&&value.length<=max);return value.clone();
    }
    private static long time(String value)throws IOException{
        require(value.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\\.[0-9]{3}Z"));
        return Instant.parse(value).toEpochMilli();
    }
    Seal316 sealed;
    String sealHeader,sealSignatureHash;
    void seal(byte[] sealRaw,long expectedSealVersion,String signature)throws IOException{
        try{
            byte[] raw=bounded(sealRaw,Seal316.LIMIT);
            List<Object> expected=new ArrayList<>();
            for(int i=0;i<rows.size();i++){
                RecoveryEvidence.Operation op=rows.get(i);
                expected.add(Seal316.row(op.sequence,op.nonce,op.method,op.path,"committed",200,
                    op.requestSha256,op.responseSha256,revisions.get(i)));
            }
            Link link=anchor.link;
            sealed=new Seal316(raw,signature,expected,anchor.device,anchor.run,anchor.generation,link.epoch,
                link.base,link.previousSeal,link.priorDigest,expectedSealVersion);
            require(sealed.rejected==0&&sealed.committed==anchor.count&&sealed.end==revisions.get(revisions.size()-1));
            require(link.roundId.equals("rnd_"+link.epoch+"_"+anchor.run.substring(0,8)+"_g"+anchor.generation));
            revision=sealed.end;sealTime=sealed.at;require(time(sealTime)>0);
            version=sealed.version;sealDigest=PhoneMind.hash(raw);
            sealBytes=raw;sealHeader=signature;sealSignatureHash=PhoneMind.hash(signature.getBytes(StandardCharsets.US_ASCII));
        }catch(RuntimeException e){throw new IOException("seal rejected");}
    }
    private void business(int i,Map<String,Object> row)throws IOException{
        RecoveryEvidence.Operation op=rows.get(i);
        ordered(row,"nonce sequence method path status outcome httpStatus reason requestSha256 responseSha256 responseBodyBase64 stateRevisionAtOutcome clearsPending");
        require(op.nonce.equals(row.get("nonce"))&&op.sequence==num(row,"sequence")
            &&op.method.equals(row.get("method"))&&op.path.equals(row.get("path"))
            &&op.requestSha256.equals(row.get("requestSha256"))&&op.responseSha256.equals(row.get("responseSha256"))
            &&"committed".equals(row.get("status"))&&"DURABLE_COMMITTED_ALL_EFFECTS".equals(row.get("outcome"))
            &&num(row,"httpStatus")==200&&row.get("reason")==null&&Boolean.TRUE.equals(row.get("clearsPending"))
            &&revisions.get(i)==num(row,"stateRevisionAtOutcome"));
        byte[] reply=Proof316.decode(str(row,"responseBodyBase64"),1024*1024);
        require(PhoneMind.hash(reply).equals(op.responseSha256));
        Map<String,Object> body=BowlWire.success(reply);
        require(Arrays.equals(bytes(body),reply)&&"committed".equals(body.get("outcome"))
            &&op.nonce.equals(body.get("nonce"))
            &&op.sequence==num(body,"sequence")&&revisions.get(i)==num(body,"stateRevision")
            &&anchor.device.equals(body.get("deviceId"))&&anchor.run.equals(body.get("run"))
            &&anchor.generation==num(body,"generation"));
        if("GET".equals(op.method)){
            require("mailbox_pull".equals(body.get("op"))&&body.get("items") instanceof List);
            List<?> all=(List<?>)body.get("items");Set<String> ids=new HashSet<>();
            require(num(body,"count")==all.size()&&all.size()<=200);
            for(Object raw:all){
                Map<String,Object> item=FishbowlPhone.event(obj(raw));
                String id=str(item,"id");require(ids.add(id));
                Map<String,Object> stored=obj(events.get(id));
                require(json(item).equals(json(stored)));
            }
        }else heartbeat(body,activities.get(i),time(sealTime));
    }
    static void heartbeat(Map<String,Object> body,String activity,long sealed)throws IOException{
        require("heartbeat".equals(body.get("op"))&&publicActivity(activity));
        Map<String,Object> live=obj(body.get("live"));
        String at=str(body,"lastHeartbeatAt");
        long beat=time(at),now=time(str(body,"serverNow"));
        require(beat>0&&beat<=now&&now<=sealed&&at.equals(live.get("updatedAt"))
            &&str(body,"serverNow").equals(live.get("serverNow")));
        for(Map<String,Object> m:Arrays.asList(body,live)){
            require(Boolean.TRUE.equals(m.get("ok"))&&Boolean.TRUE.equals(m.get("isAwake"))
                &&num(m,"heartbeatTtlMs")==120000&&num(m,"heartbeatAgeMs")==now-beat&&now-beat<120000
                &&activity.equals(str(m,"activity"))&&activity.equals(str(m,"effectiveState"))
                &&at.equals(str(m,"lastHeartbeatAt")));
        }
    }
    void verify(byte[] raw,String signatureHeader)throws IOException{

        try{
            byte[] data=bounded(raw,2*1024*1024);
            Seal316.authenticate(Proof316.DOMAIN,data,signatureHeader);
            Map<String,Object> response=parse(data);
            ordered(response,"domain ok deviceId run generation challenge sealed sealVersion sealedAt sealedAtStateRevision stateRevision inFlightCount lateRejectedCount verdict safeToRestoreDesktop startStateRevision endStateRevision operationCount manifestSha256 prevSealVersion prevSealDigestSha256 sealDigestSha256 results");
            identity(response);sealed.match(response);
            require(Arrays.equals(data,bytes(response))&&Proof316.DOMAIN.equals(response.get("domain"))
                &&challenge.equals(response.get("challenge"))&&version==num(response,"sealVersion")
                &&sealTime.equals(response.get("sealedAt"))&&revision==num(response,"sealedAtStateRevision")
                &&revision==num(response,"stateRevision")&&num(response,"inFlightCount")==0
                &&num(response,"lateRejectedCount")>=0&&"SAFE_SEALED".equals(response.get("verdict"))
                &&Boolean.TRUE.equals(response.get("safeToRestoreDesktop"))&&response.get("results") instanceof List);
            List<?> actual=(List<?>)response.get("results");
            require(actual.size()==rows.size());
            for(int i=0;i<rows.size();i++){
                require(!owner.isInterrupted());business(i,obj(actual.get(i)));
            }
            rawDigest=PhoneMind.hash(data);
            signatureDigest=PhoneMind.hash(signatureHeader.getBytes(StandardCharsets.US_ASCII));
            responseBytes=data;header=signatureHeader;
        }catch(RuntimeException bad){throw new IOException("invalid direct proof");}
    }
    byte[] archive(SecretKey key)throws IOException{
        require(responseBytes!=null&&sealBytes!=null);
        Base64.Encoder enc=Base64.getEncoder();
        return PhoneMind.crypt(DOMAIN,true,key,bytes(map("domain","CLEAN_DIRECT_316/1.6",
            "device",anchor.device,"run",anchor.run,"generation",anchor.generation,"lineage",anchor.lineage,
            "journal",anchor.journal,"ledger",anchor.ledger,"base",anchor.link.base,"previousSeal",anchor.link.previousSeal,
            "prior",anchor.link.pin,"epoch",anchor.link.epoch,"openHash",anchor.link.openHash,
            "challenge",challenge,"verified",localVerified,"sealVersion",version,"end",revision,
            "seal",enc.encodeToString(sealBytes),"sealSignature",sealHeader,"response",enc.encodeToString(responseBytes),"signature",header)));
    }
}
