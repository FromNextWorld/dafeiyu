package org.fromnextworld.dafeiyu.offline;

import java.io.IOException;
import java.security.*;
import java.security.interfaces.RSAPublicKey;
import java.util.*;
import static org.fromnextworld.dafeiyu.offline.BowlJson.*;

/**
 * One process-bound execution grant, never a ledger receipt. A trusted external
 * service owns the monotone counter, the clock, caller identity and exclusion.
 * The adapter transports bytes only and cannot supply a success boolean.
 */
public final class Execution316 {
    public interface Transport {
        /** Single IO owner. A failed call must never be retried or reconnected. */
        byte[] exchange(byte[] canonicalRequest) throws IOException;
    }
    private static PublicKey trustedIssuer(){return null;} // no production issuer
    private static final String DOMAIN="316-execution/1";
    private final PublicKey issuer;
    private final Transport link;
    private final PhonePort port;
    private final String device,run,instance;
    private final long generation;
    private long epoch,ordinal;
    private volatile boolean failed;
    private boolean finished;
    private String held;
    private final Thread owner=Thread.currentThread();

    Execution316(String run,long generation,PhonePort port)throws IOException{
        this.port=port;this.device=port.deviceId();RunJournal.device(device);
        this.run=run;this.generation=generation;
        instance=Proof316.challenge();
        issuer=trustedIssuer();link=port.execution();
        require(link!=null&&issuer instanceof RSAPublicKey&&((RSAPublicKey)issuer).getModulus().bitLength()>=2048);
        request("CLAIM","",0);
    }
    boolean failed(){return failed;}
    void check(String action)throws IOException{request("CHECK",action,0);}
    void enter(String action)throws IOException{
        request("ENTER",action,0);
        held=action;
    }
    void leave(String action)throws IOException{
        if(!action.equals(held)){failed=true;throw new IOException("execution unverified");}
        request("LEAVE",action,ordinal);
        held=null;
        if("CLEAN_MARKER".equals(action))finished=true;
    }
    private void request(String command,String action,long interval)throws IOException{
        try{
            require(device.equals(port.deviceId())&&owner==Thread.currentThread()&&!failed&&!finished&&!owner.isInterrupted()
                &&("LEAVE".equals(command)?held!=null:held==null));
            long seq=++ordinal;require(seq>0);
            Map<String,Object> body=map("domain",DOMAIN,"device",device,"run",run,"generation",generation,
                "instance",instance,"epoch",epoch,"sequence",seq,"command",command,"action",action,
                "interval",interval,"challenge",Proof316.challenge());
            byte[] raw=bytes(body);String digest=PhoneMind.hash(raw);
            long start=System.nanoTime();
            byte[] result=link.exchange(raw);
            require(result!=null&&result.length>0&&result.length<=4096);
            Map<String,Object> packet=parse(result.clone()),proof=obj(packet.get("proof"));
            require(packet.size()==2&&proof.size()==5);
            Signature validator=Signature.getInstance("SHA256withRSA");
            validator.initVerify(issuer);validator.update(bytes(proof));
            require(validator.verify(Proof316.decode(str(packet,"signature"),1024)));
            long next=num(proof,"epoch"),ttl=num(proof,"remainingMs"),elapsed=System.nanoTime()-start;
            require(DOMAIN.equals(proof.get("domain"))&&digest.equals(proof.get("request"))
                &&"GRANTED".equals(proof.get("result"))&&next>0&&(epoch==0||next==epoch)
                &&elapsed>=0&&ttl>0&&ttl<=300000&&elapsed<ttl*1000000L&&!owner.isInterrupted());
            epoch=next;
        }catch(GeneralSecurityException|IOException|RuntimeException e){
            failed=true;throw new IOException("execution unverified");
        }
    }
}
