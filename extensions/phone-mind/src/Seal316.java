package org.fromnextworld.dafeiyu.offline;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.*;
import static org.fromnextworld.dafeiyu.offline.BowlJson.*;

/** A signed, canonical R2 seal. No authority or local receipt is conferred by this value. */
final class Seal316 {
    static final String DOMAIN="fishbowl-seal-318/v2.1";
    static final String ZERO="0000000000000000000000000000000000000000000000000000000000000000";
    static final int LIMIT=2*1024*1024;
    final long start,end,version,previous,committed,rejected,count;
    final String digest,manifestHash,priorDigest,at,device,run;
    final long generation;
    private final List<Object> table;
    static void authenticate(String domain,byte[] raw,String signature)throws IOException{
        require(raw!=null&&raw.length>0&&raw.length<=LIMIT);
        byte[] prefix=(domain+"\n").getBytes(StandardCharsets.UTF_8);
        byte[] data=Arrays.copyOf(prefix,prefix.length+raw.length);
        System.arraycopy(raw,0,data,prefix.length,raw.length);
        Proof316.signCheck(data,signature);
    }
    static Map<String,Object> row(long seq,String nonce,String method,String path,String status,long code,
            String request,String response,long revision){
        return map("sequence",seq,"nonce",nonce,"method",method,"path",path,"status",status,
            "httpStatus",code,"requestSha256",request,"responseSha256",response,"stateRevisionAtOutcome",revision);
    }
    private static Map<String,Object> project(Map<String,Object> x)throws IOException{
        return row(num(x,"sequence"),str(x,"nonce"),str(x,"method"),str(x,"path"),str(x,"status"),
            num(x,"httpStatus"),str(x,"requestSha256"),str(x,"responseSha256"),num(x,"stateRevisionAtOutcome"));
    }
    Seal316(byte[] raw,String signature,List<?> expected,String device,String run,long generation,long epoch,
            long base,long prior,String priorDigest,long expectedVersion)throws IOException{
        authenticate(DOMAIN,raw,signature);
        this.device=device;this.run=run;this.generation=generation;
        start=base;previous=prior;this.priorDigest=priorDigest;
        require(prior>=0&&prior<9007199254740991L&&expectedVersion==prior+1&&priorDigest.matches("[0-9a-f]{64}")
            &&(prior==0?ZERO.equals(priorDigest)&&base==0:!ZERO.equals(priorDigest)));
        version=expectedVersion;
        Map<String,Object> m=parse(raw);
        at=str(m,"sealedAt");
        require(expected.size()>0&&expected.size()<=3000&&m.get("manifest") instanceof List);
        List<?> supplied=(List<?>)m.get("manifest");
        require(supplied.size()==expected.size());
        // The local journal is consecutive in sequence order. Unique sequence makes the
        // secondary nonce sort immaterial. Do not sort away an out-of-order station table.
        table=new ArrayList<>();Set<String> seen=new HashSet<>();
        long yes=0,no=0,rev=base;
        for(int i=0;i<expected.size();i++){
            Map<String,Object> op=project(obj(expected.get(i)));
            String nonce=str(op,"nonce");
            require(num(op,"sequence")==i+1&&nonce.matches("[0-9a-f]{32}")&&seen.add(nonce)
                &&str(op,"requestSha256").matches("[0-9a-f]{64}")&&str(op,"responseSha256").matches("[0-9a-f]{64}"));
            if("committed".equals(op.get("status"))){
                require(num(op,"httpStatus")==200);yes++;
                if("POST".equals(op.get("method"))&&"heartbeat".equals(op.get("path")))rev++;
                else require("GET".equals(op.get("method"))&&"mailbox/pending".equals(op.get("path"))
                    &&PhoneMind.hash(new byte[0]).equals(op.get("requestSha256")));
            }else{
                // Only static protocol vectors can include a terminal rejection. CLEAN_DIRECT
                // constructs expected entries solely from verified local 200 responses.
                require("rejected".equals(op.get("status"))&&num(op,"httpStatus")==403);no++;
            }
            require(rev==num(op,"stateRevisionAtOutcome")&&json(op).equals(json(supplied.get(i))));
            table.add(op);
        }
        end=rev;count=table.size();committed=yes;rejected=no;
        require(yes+no==count);
        manifestHash=PhoneMind.hash(bytes(table));
        Map<String,Object> proof=map("domain",DOMAIN,"deviceId",device,"run",run,"generation",generation,
            "sealVersion",version,"sealedAt",at,"startStateRevision",base,"endStateRevision",end,
            "operationCount",count,"committedCount",yes,"rejectedCount",no,"manifestSha256",manifestHash,
            "prevSealVersion",prior,"prevSealDigestSha256",priorDigest);
        digest=PhoneMind.hash(bytes(proof));
        Map<String,Object> exact=map("ok",true,"schema",DOMAIN,"deviceId",device,
            "roundId","rnd_"+epoch+"_"+run.substring(0,8)+"_g"+generation,"roundEpoch",epoch,
            "run",run,"generation",generation,"status","sealed","sealed",true,"sealVersion",version,
            "sealedAt",at,"sealedAtStateRevision",end,"stateRevision",end,"idempotent",false,
            "startStateRevision",base,"endStateRevision",end,"operationCount",count,
            "committedCount",yes,"rejectedCount",no,"manifestSha256",manifestHash,"prevSealVersion",prior,
            "prevSealDigestSha256",priorDigest,"sealDigestSha256",digest,"sealProof",proof,"manifest",table);
        require(Arrays.equals(raw,bytes(exact)));
    }
    void match(Map<String,Object> r)throws IOException{
        require(device.equals(r.get("deviceId"))&&run.equals(r.get("run"))&&generation==num(r,"generation")
            &&version==num(r,"sealVersion")&&at.equals(r.get("sealedAt"))&&end==num(r,"sealedAtStateRevision")
            &&end==num(r,"stateRevision")&&start==num(r,"startStateRevision")&&end==num(r,"endStateRevision")
            &&count==num(r,"operationCount")&&manifestHash.equals(r.get("manifestSha256"))
            &&previous==num(r,"prevSealVersion")&&priorDigest.equals(r.get("prevSealDigestSha256"))
            &&digest.equals(r.get("sealDigestSha256"))&&r.get("results") instanceof List);
        List<?> rows=(List<?>)r.get("results");require(rows.size()==count);
        for(int i=0;i<rows.size();i++)require(json(table.get(i)).equals(json(project(obj(rows.get(i))))));
    }
}
