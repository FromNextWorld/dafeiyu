package org.fromnextworld.dafeiyu.offline;

import java.io.*;
import java.security.*;
import java.util.*;
import static org.fromnextworld.dafeiyu.offline.BowlJson.*;

final class Proof316 {
    final String state,digest;
    final long sealVersion;
    Proof316(String state,String digest,long version){
        this.state=state;this.digest=digest;sealVersion=version;
    }
    static byte[] decode(String encoded,int max)throws IOException{
        require(encoded!=null&&encoded.length()<=max*2&&encoded.length()%4==0);
        try{
            byte[] b=Base64.getDecoder().decode(encoded);
            require(b.length>0&&b.length<=max&&Base64.getEncoder().encodeToString(b).equals(encoded));return b;
        }catch(IllegalArgumentException e){throw new IOException("bad encoding");}
    }
    static String challenge()throws IOException{
        byte[] seed=new byte[32];new SecureRandom().nextBytes(seed);return PhoneMind.hash(seed);
    }
    static final String DOMAIN="fishbowl-reconcile-318/v2";
    static byte[] seal(RecoveryReceipt r){
        return bytes(map("schema","fishbowl-seal-318/v2","deviceId",r.deviceId,"run",r.runId,"generation",r.generation));
    }
    static List<Map<String,Object>> expected(Map<String,Object> op,Map<String,Object> state)throws IOException{
        List<Map<String,Object>> result=new ArrayList<>();
        for(Object row:obj(state.get("verified")).values())result.add(obj(obj(row).get("operation")));
        result.add(op);return result;
    }
    static byte[] query(RecoveryReceipt r,Map<String,Object> op,Map<String,Object> state)throws IOException{
        List<Object> operations=new ArrayList<>();
        for(Map<String,Object> item:expected(op,state)){
            operations.add(map("nonce",str(item,"nonce"),"sequence",num(item,"sequence"),"method",str(item,"method"),
                "path",str(item,"path"),"requestSha256",str(item,"sha256")));
        }
        return bytes(map("schema",DOMAIN,"deviceId",r.deviceId,"run",r.runId,"generation",r.generation,
            "challenge",r.challenge,"operations",operations));
    }
    static void signCheck(byte[] message,String header)throws IOException{
        PublicKey key=RunJournal.authority();
        require(key instanceof java.security.interfaces.RSAPublicKey
            &&((java.security.interfaces.RSAPublicKey)key).getModulus().bitLength()>=2048);
        try{
            Signature verifier=Signature.getInstance("SHA256withRSA");
            verifier.initVerify(key);verifier.update(message);require(verifier.verify(decode(header,1024)));
        }catch(GeneralSecurityException bad){throw new IOException("proof rejected");}
    }
    static void business(Map<String,Object> op,Map<String,Object> facts,byte[] raw)throws IOException{
        Map<String,Object> result=BowlWire.success(raw);
        if("heartbeat".equals(op.get("path"))){
            Map<String,Object> req=parse(decode(str(facts,"body"),65536));
            require(num(result,"heartbeatTtlMs")==120000&&Boolean.TRUE.equals(result.get("isAwake"))
                &&str(req,"activity").equals(str(result,"activity")));
        }else if("mailbox/reply".equals(op.get("path"))){
            Map<String,Object> req=parse(decode(str(facts,"body"),65536));
            Map<String,Object> item=obj(result.get("item")),echo=obj(result.get("echo"));
            require(str(req,"id").equals(item.get("id"))&&str(req,"id").equals(echo.get("mailboxId")));
            for(String k:new String[]{"status","replyText"})
                require(str(req,k).equals(item.get(k))&&str(req,k).equals(echo.get(k)));
            // A cached reply does not prove original-thread synchronization or local business settlement.
            throw new IOException("additional effects unverified");
        }else{
            require(str(op,"sha256").equals(result.get("sha256"))&&num(facts,"bytes")==num(result,"bytes"));
            // An acknowledgement cannot replace independently checked latest, GCM and custody receipt.
            throw new IOException("additional effects unverified");
        }
    }
    static Proof316 verify(RecoveryReceipt local,Map<String,Object> op,Map<String,Object> state,
                         Map<String,Object> facts,byte[] raw,String header)throws IOException{
        byte[] prefix=(DOMAIN+"\n").getBytes(java.nio.charset.StandardCharsets.UTF_8);
        byte[] message=Arrays.copyOf(prefix,prefix.length+raw.length);
        System.arraycopy(raw,0,message,prefix.length,raw.length);
        signCheck(message,header); // raw bytes, not a re-serialized response
        Map<String,Object> signed=parse(raw);
        require(Arrays.equals(raw,bytes(signed))&&DOMAIN.equals(signed.get("domain"))
            &&Boolean.TRUE.equals(signed.get("ok"))&&local.deviceId.equals(signed.get("deviceId"))
            &&local.runId.equals(signed.get("run"))&&local.generation==num(signed,"generation")
            &&local.challenge.equals(signed.get("challenge"))&&Boolean.TRUE.equals(signed.get("sealed"))
            &&num(signed,"inFlightCount")==0&&num(signed,"lateRejectedCount")>=0
            &&"SAFE_SEALED".equals(signed.get("verdict"))&&Boolean.TRUE.equals(signed.get("safeToRestoreDesktop")));
        long version=num(signed,"sealVersion"),end=num(signed,"stateRevision");
        require(version>0&&version<=9007199254740991L&&end>=0&&end<=9007199254740991L
            &&end==num(signed,"sealedAtStateRevision")&&!str(signed,"sealedAt").isEmpty());
        List<Map<String,Object>> plan=expected(op,state);
        require(signed.get("results") instanceof List);
        List<?> results=(List<?>)signed.get("results");
        require(!results.isEmpty()&&results.size()==plan.size());
        long last=-1;
        Proof316 answer=null;
        for(int i=0;i<results.size();i++){
            Map<String,Object> row=obj(results.get(i)),want=plan.get(i);
            for(String k:Arrays.asList("nonce","method","path"))require(str(want,k).equals(row.get(k)));
            long rev=num(row,"stateRevisionAtOutcome");
            require(num(row,"sequence")==num(want,"sequence")
                &&str(want,"sha256").equals(row.get("requestSha256"))&&Boolean.TRUE.equals(row.get("clearsPending"))
                &&rev>=0&&rev>=last&&rev<=end);
            byte[] body=decode(str(row,"responseBodyBase64"),1024*1024);
            String hash=PhoneMind.hash(body);require(hash.equals(row.get("responseSha256")));
            Map<String,Object> actual=parse(body);
            boolean target=i==results.size()-1;
            if("committed".equals(row.get("status"))){
                require("DURABLE_COMMITTED_ALL_EFFECTS".equals(row.get("outcome"))&&num(row,"httpStatus")==200
                    &&row.containsKey("reason")&&row.get("reason")==null&&rev>last&&rev>0);
                require(Boolean.TRUE.equals(actual.get("ok"))&&"committed".equals(actual.get("outcome"))
                    &&num(actual,"stateRevision")==rev&&local.deviceId.equals(actual.get("deviceId"))
                    &&local.runId.equals(actual.get("run"))&&local.generation==num(actual,"generation")
                    &&str(want,"nonce").equals(actual.get("nonce"))&&num(actual,"sequence")==num(want,"sequence"));
                if("heartbeat".equals(want.get("path"))){
                    Map<String,Object> live=obj(actual.get("live"));
                    require(str(actual,"activity").equals(live.get("activity"))&&Boolean.TRUE.equals(live.get("isAwake"))
                        &&num(live,"heartbeatTtlMs")==120000&&str(actual,"lastHeartbeatAt").equals(live.get("updatedAt")));
                }
                if(target){
                    business(want,facts,body);
                    require("heartbeat".equals(actual.get("op")));
                    answer=new Proof316("COMMITTED",hash,version);
                }else{
                    Map<String,Object> prior=obj(obj(state.get("verified")).get(str(want,"nonce")));
                    require(hash.equals(prior.get("responseSha256")));
                    if("heartbeat".equals(want.get("path"))){
                        require("heartbeat".equals(actual.get("op"))&&num(actual,"heartbeatTtlMs")==120000
                            &&Boolean.TRUE.equals(actual.get("isAwake"))&&str(prior,"activity").equals(actual.get("activity")));
                    }
                }
            }else{
                // v2 currently proves a pre-business policy rejection. A generic 4xx/5xx is insufficient.
                require(target&&"rejected".equals(row.get("status"))
                    &&"PERMANENT_REJECTED_NO_MUTATION".equals(row.get("outcome"))
                    &&"OP_DISABLED_IN_ROUND".equals(row.get("reason"))&&num(row,"httpStatus")==403
                    &&Boolean.FALSE.equals(actual.get("ok"))&&"rejected".equals(actual.get("outcome"))
                    &&"OP_DISABLED_IN_ROUND".equals(actual.get("reason"))&&actual.get("reason").equals(actual.get("error"))
                    &&local.deviceId.equals(actual.get("deviceId"))&&local.runId.equals(actual.get("run"))
                    &&local.generation==num(actual,"generation")&&local.nonce.equals(actual.get("nonce"))
                    &&num(actual,"stateRevision")==rev&&actual.get("allowedOps") instanceof List);
                String action="heartbeat".equals(local.path)?"heartbeat":"backup".equals(local.path)?"backup_put":"mailbox_reply";
                require(action.equals(actual.get("op"))&&!((List<?>)actual.get("allowedOps")).contains(action));
                answer=new Proof316("REJECTED",hash,version);
            }
            last=rev;
        }
        require(answer!=null);return answer;
    }
}
