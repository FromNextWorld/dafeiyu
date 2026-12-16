package org.fromnextworld.dafeiyu.offline;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.nio.file.attribute.BasicFileAttributes;
import java.time.Instant;
import java.util.*;
import static org.fromnextworld.dafeiyu.offline.BowlJson.*;
import static java.nio.file.StandardWatchEventKinds.*;

/** One exchange on the original IO owner. The application supplies transport, never trust. */
public final class CleanDirect316 implements Closeable {
    static final class Anchor {
        final File dir;
        final RoundProof316.Link link;
        final String device,run,lineage,journal,ledger;
        final long generation,count;
        Anchor(File dir,String device,String run,long gen,String lineage,long n,String j,String l,RoundProof316.Link link){
            this.link=link;
            this.dir=dir;this.device=device;this.run=run;generation=gen;this.lineage=lineage;
            count=n;journal=j;ledger=l;
        }
    }
    private static final int OPEN=0,SEAL_REQUESTED=1,SEALED=2,QUERIED=3,VERIFIED=4,ABORTED=5;
    private final Thread owner=Thread.currentThread();
    private final StopSession source;
    private final StopReceipt terminal;
    private final PhonePort port;
    private final Anchor anchor;
    private final Existing316 files;
    private final WatchService watch;
    private final WatchKey watched;
    private final String challenge,stamp,issuer;
    private final RoundProof316 proof;
    private byte[] capsule;
    private int phase=OPEN;
    private volatile boolean closed,cancelled;
    private volatile CleanEvidence316 result;

    public static CleanDirect316 open(File dir,PhonePort port,String device,String run,long generation,
                                      StopSession session,StopReceipt stop)throws IOException{
        require(!Thread.currentThread().isInterrupted()&&session instanceof StopRun&&port!=null&&dir!=null);
        RunJournal.valid(run,generation);RunJournal.device(device);
        require(device.equals(port.deviceId())&&stop!=null&&stop==session.stopStatus()
            &&run.equals(stop.runId)&&generation==stop.generation);
        Anchor a=((StopRun)session).claim(stop);
        require(a.dir.equals(dir)&&a.device.equals(device)&&a.run.equals(run)&&a.generation==generation
            &&a.count>0&&a.count<=3000&&generation<=9007199254740991L);
        Existing316 lock=new Existing316(dir,port.deviceKey());
        WatchService observer=null;
        boolean opened=false;
        try{
            observer=dir.toPath().getFileSystem().newWatchService();
            CleanDirect316 verifier=new CleanDirect316(a,port,session,stop,lock,observer);
            opened=true;
            return verifier;
        }catch(IOException|RuntimeException denied){throw new IOException("clean verification denied");}
        finally{
            if(!opened)try{if(observer!=null)observer.close();}finally{lock.close();}
        }
    }
    private CleanDirect316(Anchor a,PhonePort p,StopSession s,StopReceipt stop,Existing316 lock,
                           WatchService observer)throws IOException{
        anchor=a;source=s;terminal=stop;port=p;files=lock;watch=observer;
        watched=a.dir.toPath().register(watch,ENTRY_CREATE,ENTRY_DELETE,ENTRY_MODIFY);
        stamp=metadata();issuer=authority();challenge=Proof316.challenge();
        unchanged();
        byte[] run=PhoneMind.read(files.regular("run.gcm")),book=PhoneMind.read(files.regular("ledger.gcm"));
        require(a.journal.equals(PhoneMind.hash(run))&&a.ledger.equals(PhoneMind.hash(book)));
        Map<String,Object> state=parse(PhoneMind.crypt(0x58523101,false,files.key,run));
        Map<String,Object> ledger=parse(PhoneMind.crypt(0x584C3101,false,files.key,book));
        proof=new RoundProof316(a,challenge,state,ledger);
        unchanged();
    }
    private static String authority()throws IOException{
        java.security.PublicKey k=RunJournal.authority();require(k!=null);
        return PhoneMind.hash(k.getEncoded());
    }
    private String metadata()throws IOException{
        StringBuilder identity=new StringBuilder();
        for(String name:new String[]{"","writer.lock","initialized","ledger.gcm","run.gcm"}){
            File f=name.isEmpty()?anchor.dir:files.regular(name);
            require(f.equals(f.getCanonicalFile()));
            BasicFileAttributes attrs=Files.readAttributes(f.toPath(),BasicFileAttributes.class,LinkOption.NOFOLLOW_LINKS);
            require(name.isEmpty()?attrs.isDirectory():attrs.isRegularFile());
            if(name.equals("writer.lock")||name.equals("initialized"))require(attrs.size()==0);
            identity.append(attrs.fileKey()).append(':').append(attrs.creationTime()).append(':')
                .append(attrs.lastModifiedTime()).append(':').append(attrs.size()).append('\n');
        }
        return identity.toString();
    }
    private void unchanged()throws IOException{
        require(Thread.currentThread()==owner&&!owner.isInterrupted()&&!cancelled
            &&source.stopStatus()==terminal&&anchor.device.equals(port.deviceId())&&issuer.equals(authority()));
        files.intact();
        for(String name:new String[]{"resolution.pin","night.gcm"})
            require(Files.notExists(new File(anchor.dir,name).toPath(),LinkOption.NOFOLLOW_LINKS));
        require(stamp.equals(metadata())&&anchor.journal.equals(PhoneMind.hash(PhoneMind.read(files.regular("run.gcm"))))
            &&anchor.ledger.equals(PhoneMind.hash(PhoneMind.read(files.regular("ledger.gcm"))))
            &&watched.isValid()&&watch.poll()==null&&!cancelled&&!owner.isInterrupted());
    }
    private void step(int expected)throws IOException{
        if(Thread.currentThread()!=owner){cancel();throw new IOException("owner");}
        require(!closed);
        int old=phase;phase=ABORTED;
        require(old==expected);unchanged();
    }
    public byte[] sealBody()throws IOException{
        step(OPEN);
        byte[] body=bytes(map("schema",Seal316.DOMAIN,"deviceId",anchor.device,"run",anchor.run,
            "generation",anchor.generation));
        phase=SEAL_REQUESTED;return body;
    }
    public void acceptSeal(byte[] raw,long version,String signature)throws IOException{
        step(SEAL_REQUESTED);proof.seal(raw,version,signature);unchanged();phase=SEALED;
    }
    public byte[] reconcileBody()throws IOException{
        step(SEALED);
        List<Object> requests=new ArrayList<>();
        for(RecoveryEvidence.Operation row:proof.rows)
            requests.add(map("nonce",row.nonce,"sequence",row.sequence,"method",row.method,"path",row.path,
                "requestSha256",row.requestSha256));
        byte[] body=bytes(map("schema",Proof316.DOMAIN,"deviceId",anchor.device,"run",anchor.run,
            "generation",anchor.generation,"challenge",challenge,"operations",requests));
        phase=QUERIED;return body;
    }
    public void apply(byte[] raw,String header)throws IOException{
        step(QUERIED);proof.verify(raw,header);unchanged();
        capsule=proof.archive(files.key);
        unchanged();phase=VERIFIED;
    }
    public byte[] proofCapsule()throws IOException{
        evidence();return capsule.clone();
    }
    public void cancel(){cancelled=true;}
    @Override public void close()throws IOException{
        if(Thread.currentThread()!=owner){cancel();throw new IOException("owner");}
        if(closed)return;
        closed=true;
        boolean success=phase==VERIFIED&&!cancelled&&!owner.isInterrupted();
        try{
            try{if(success)unchanged();}
            finally{files.close();}
            if(success)require(watched.isValid()&&watch.poll()==null);
        }finally{watch.close();}
        if(success&&!cancelled&&!owner.isInterrupted()&&source.stopStatus()==terminal)
            result=new CleanEvidence316(anchor,challenge,proof,PhoneMind.hash(capsule));
    }
    public CleanEvidence316 evidence()throws IOException{
        CleanEvidence316 e=result;require(owns(e,source,terminal));return e;
    }
    public boolean owns(CleanEvidence316 e,StopSession session,StopReceipt stop){
        return e!=null&&e==result&&closed&&!cancelled&&session==source&&stop==terminal&&source.stopStatus()==terminal;
    }
}
