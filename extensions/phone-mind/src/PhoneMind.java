package org.fromnextworld.dafeiyu.offline;

import java.io.*;
import java.nio.*;
import java.nio.channels.*;
import java.nio.file.*;
import java.security.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import static org.fromnextworld.dafeiyu.offline.BowlJson.*;

/** Single-writer state. No remote grants or fallback model. Use only on the owner IO thread. */
final class PhoneMind implements Closeable {
    static final int LIMIT=4*1024*1024;
    static final AtomicBoolean active=new AtomicBoolean();
    private final Thread thread=Thread.currentThread();
    private final RandomAccessFile lockFile;
    private final FileLock lock;
    private final File db,stage;
    private final SecretKey device;
    private String storedLedger;
    String ledgerDigest(){return storedLedger;}
    final EffectFence316 effects;
    private boolean broken,closed;
    Map<String,Object> state;
    private long previous=-1,mono=-1;
    private static final int LOCAL=0x584C3101, VAULT=0x58563101;
    static String hash(byte[] b)throws IOException{
        try{
            StringBuilder h=new StringBuilder();
            for(byte v:MessageDigest.getInstance("SHA-256").digest(b))
                h.append(Character.forDigit((v&255)>>4,16)).append(Character.forDigit(v&15,16));
            return h.toString();
        }catch(GeneralSecurityException e){throw new IOException("digest");}
    }
    static byte[] crypt(int type,boolean seal,SecretKey key,byte[] input)throws IOException{
        require(key!=null&&input.length<=LIMIT);
        try{
            Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
            byte[] aad=ByteBuffer.allocate(4).putInt(type).array();
            if(seal){
                c.init(Cipher.ENCRYPT_MODE,key);
                byte[] iv=c.getIV(); require(iv.length==12&&input.length<=LIMIT-32);
                c.updateAAD(aad);byte[] body=c.doFinal(input);
                return ByteBuffer.allocate(16+body.length).put(aad).put(iv).put(body).array();
            }
            require(input.length>32&&ByteBuffer.wrap(input).getInt()==type);
            c.init(Cipher.DECRYPT_MODE,key,new GCMParameterSpec(128,input,4,12));
            c.updateAAD(aad);return c.doFinal(input,16,input.length-16);
        }catch(GeneralSecurityException|RuntimeException e){throw new IOException("sealed");}
    }
    static Map<String,Object> decode(byte[] encrypted,SecretKey recovery)throws IOException{
        Map<String,Object> snapshot=parse(crypt(VAULT,false,recovery,encrypted));
        require(num(snapshot,"format")==1);validate(obj(snapshot.get("mind")));
        return snapshot;
    }
    static void validate(Map<String,Object> s)throws IOException{
        require(num(s,"schema")==1&&num(s,"energy")>=0&&num(s,"energy")<=12&&num(s,"revision")>=0
            &&num(s,"high")>=0&&num(s,"credit")>=0&&num(s,"credit")<180000
            &&s.get("forced") instanceof Boolean&&s.get("depleted") instanceof Boolean);
        obj(s.get("events"));obj(s.get("removed"));str(s,"latest");num(s,"night");
    }
    PhoneMind(File folder,SecretKey key,boolean first,Map<String,Object> restore,EffectFence316 fence)throws IOException{
        effects=fence;
        require(key!=null&&active.compareAndSet(false,true));
        RandomAccessFile opened=null;
        try{
            if(!folder.isDirectory())effects.execute("MKDIR",()->require(folder.mkdirs()));
            db=new File(folder,"ledger.gcm");stage=new File(folder,"night.gcm");device=key;
            File marker=new File(folder,"writer.lock");
            if(first&&!marker.exists())effects.execute("LOCK_INIT",()->require(marker.createNewFile()));
            require(marker.isFile());
            opened=new RandomAccessFile(marker,"rw");
            lockFile=opened;lock=opened.getChannel().tryLock();require(lock!=null);
            if(first){
                require(!db.exists()&&!stage.exists()&&!new File(folder,"ledger.gcm.new").exists());
                effects.execute("INITIALIZE",()->require(new File(folder,"initialized").createNewFile()));
                state=restore==null?map("lineage316",UUID.randomUUID().toString(),"schema",1,"revision",0,"energy",12,"credit",0,"depleted",false,
                    "forced",false,"high",0L,"events",map(),"removed",map(),"night",-1,"latest","",
                    "stage","","stageDay",-1,"receipt",false):restore;
                validate(state);save();
            }else{
                require(restore==null&&new File(folder,"initialized").isFile());
                byte[] initial=read(db);
                state=parse(crypt(LOCAL,false,key,initial));validate(state);storedLedger=hash(initial);
            }
        }catch(Exception bad){
            try{if(opened!=null)opened.close();}finally{active.set(false);}
            throw new IOException("ledger-open");
        }
    }
    void check()throws IOException{require(thread==Thread.currentThread()&&!closed&&!broken&&lock.isValid());}
    void verifyDisk()throws IOException{
        check();
        require(new File(db.getParentFile(),"initialized").isFile()&&!new File(db.getPath()+".new").exists());
        byte[] current=read(db);require(hash(current).equals(storedLedger));
        Map<String,Object> saved=parse(crypt(LOCAL,false,device,current));validate(saved);
        // high may advance in memory between minute checkpoints; durable revisions must match.
        require(num(saved,"revision")==num(state,"revision"));
    }
    boolean healthy(){return !broken&&!closed&&lock.isValid();}
    boolean released(){return closed&&!lock.isValid()&&!lockFile.getChannel().isOpen();}
    public void close()throws IOException{
        require(thread==Thread.currentThread());if(closed)return;
        closed=true;state=null;
        try{lockFile.close();}finally{active.set(false);}
    }
    static byte[] read(File f)throws IOException{
        require(f.isFile()&&f.length()>0&&f.length()<=LIMIT);return Files.readAllBytes(f.toPath());
    }
    static void replace(File f,byte[] data)throws IOException{
        replace(f,data,null);
    }
    static void replace(File f,byte[] data,EffectFence316 guard)throws IOException{
        File temp=new File(f.getPath()+".new");
        require(!temp.exists());
        EffectFence316.Primitive stage=()->{
            try(FileOutputStream out=new FileOutputStream(temp)){
                out.write(data);out.getFD().sync();
            }
        };
        EffectFence316.Primitive move=()->{
            Files.move(temp.toPath(),f.toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
        };
        if(guard==null){stage.perform();move.perform();}
        else{
            guard.execute("STAGE/"+f.getName(),stage);
            try{guard.execute("MOVE/"+f.getName(),move);}
            catch(EffectFence316.Denied veto){
                Files.delete(temp.toPath());
                Sync318.directory(f.getAbsoluteFile().getParentFile());
                throw veto;
            }
        }
        Sync318.directory(f.getAbsoluteFile().getParentFile());
    }
    void discard()throws IOException{
        broken=true;
        byte[] current=read(db);require(hash(current).equals(storedLedger));
        Map<String,Object> saved=parse(crypt(LOCAL,false,device,current));
        validate(saved);state=saved;broken=false;
    }
    // Only a previously committed, unsent settle may return to received.
    // Rebuild from disk so no unrelated in-memory business changes can ride along.
    void restoreReceived(String id)throws IOException{
        check();discard();
        Map<String,Object> row=obj(events().get(id));
        require("uncertain".equals(row.get("status"))&&row.containsKey("intent")&&row.containsKey("lineHash"));
        row.put("status","received");row.remove("intent");row.remove("lineHash");
        broken=true;state.put("revision",num(state,"revision")+1);
        byte[] snapshot=crypt(LOCAL,true,device,bytes(state));
        replace(db,snapshot);storedLedger=hash(snapshot);broken=false;
    }
    void save()throws IOException{
        check();broken=true;
        state.put("revision",num(state,"revision")+1);
        try{
            byte[] snapshot=crypt(LOCAL,true,device,bytes(state));
            replace(db,snapshot,effects);storedLedger=hash(snapshot);broken=false;
        }
        catch(EffectFence316.Denied veto){discard();throw veto;}
    }
    static long tod(long wall){return (wall+28800000L)%86400000L;}
    static boolean daytime(long wall){
        long t=tod(wall);return t>=25200000&&t<82800000&&(t<46800000||t>=47700000);
    }
    private static long restAt(long wall){
        long t=tod(wall);
        return PlayClock.dayOf(wall)*29700000L+Math.min(t,25200000)+Math.max(0,Math.min(t-46800000,900000))+Math.max(0,t-82800000);
    }
    boolean flag(String key){return Boolean.TRUE.equals(state.get(key));}
    int energy()throws IOException{return (int)num(state,"energy");}
    boolean awake(long now)throws IOException{
        return daytime(now)&&!flag("forced")&&!flag("depleted")&&energy()>0;
    }
    void advance(long now,long elapsed)throws IOException{
        check();long high=num(state,"high");
        if(now<high||elapsed<0||(mono>=0&&(elapsed<mono||now<previous||Math.abs((now-previous)-(elapsed-mono))>30000))){
            broken=true;throw new IOException("clock");
        }
        previous=now;mono=elapsed;
        long delta=flag("depleted")||flag("forced")?now-high:restAt(now)-restAt(high);
        if(now==high)return;
        int e=energy();boolean changed=e<12&&delta>0;
        if(changed){
            long units=num(state,"credit")+delta;
            e=(int)Math.min(12,e+units/180000);
            state.put("credit",e==12?0:units%180000);
            state.put("energy",e);if(e>=3)state.put("depleted",false);
        }
        state.put("high",now);
        if(changed||high==0||!Objects.equals(state.get("savedMinute"),now/60000)){
            state.put("savedMinute",now/60000);save();
        }
    }
    void charge()throws IOException{
        int e=energy();require(e>0&&!flag("depleted"));
        effects.execute("DEBIT",()->{state.put("energy",e-1);state.put("depleted",e==1);});
        save();
    }
    Map<String,Object> events()throws IOException{return obj(state.get("events"));}
    Map<String,Object> removed()throws IOException{return obj(state.get("removed"));}
    void prune(String id)throws IOException{
        check();require(events().containsKey(id));
        events().remove(id);removed().put(hash(bytes(id)),true);
        // A PUT may have committed before a lost acknowledgement. Keep only its digest,
        // never its content or a restore grant. It may be replaced but never restored locally.
        if(!str(state,"stage").isEmpty()) {
            state.put("abandoned",str(state,"stage"));state.put("abandonedDay",num(state,"stageDay"));
        }
        state.put("stage","");state.put("receipt",false);state.put("invalidated",true);
        save();effects.execute("DELETE_STAGE",()->Files.deleteIfExists(stage.toPath()));
    }
    byte[] stage(SecretKey recovery,long day,String leases)throws IOException{
        check();require(recovery!=null&&!device.equals(recovery));
        String digest=str(state,"stage");
        if(!digest.isEmpty()){
            byte[] b=read(stage);require(hash(b).equals(digest));decode(b,recovery);return b;
        }
        Map<String,Object> snap=map("format",1,"night",day,"leases",leases,"mind",state);
        byte[] b=crypt(VAULT,true,recovery,bytes(snap));
        decode(b,recovery); replace(stage,b,effects);
        state.put("stage",hash(b));state.put("stageDay",day);save();return b;
    }
    void accepted(String digest,long revision)throws IOException{
        require(digest.equals(str(state,"stage")));
        state.put("latest",digest);state.put("night",num(state,"stageDay"));state.put("stage","");
        state.remove("abandoned");state.remove("abandonedDay");
        state.put("invalidated",false);state.put("receipt",true);state.put("snapRev",revision);
        save();effects.execute("DELETE_STAGE",()->Files.deleteIfExists(stage.toPath()));
    }
}
