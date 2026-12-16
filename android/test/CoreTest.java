package org.fromnextworld.dafeiyu.offline;

import java.io.*;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import javax.crypto.spec.SecretKeySpec;
import static org.fromnextworld.dafeiyu.offline.BowlJson.*;

/** No network. Scripted clock, file-backed encrypted fixture and the same Notebook & DM classes as the app. */
public final class CoreTest {
    static final List<Object> results=new ArrayList<>();
    static long tick=100;
    static final AtomicBoolean failSync=new AtomicBoolean();
    static Path root;
    static DmCore open(String folder)throws Exception{
        return new DmCore(new DmStore(root.resolve(folder).toFile(),new SecretKeySpec(Fixture.material(folder),"AES"),
            d->{if(failSync.getAndSet(false))throw new IOException("simulated sync loss");}),Fixture::image,()->tick);
    }
    static void ok(boolean truth,String name){if(!truth)throw new AssertionError(name);results.add(name);}
    interface Action {void run()throws Exception;}
    static void denied(String name,Action a)throws Exception{
        try{a.run();throw new AssertionError(name);}catch(IOException|java.security.GeneralSecurityException expected){results.add(name);}
    }
    static Map<String,Object> send(String id,String t){return map("op","send","clientMessageId",id,"text",t);}
    static Map<String,Object> ask(DmCore c,String cmd,Object... args)throws Exception{
        Map<String,Object> m=map(args);m.put("op",cmd);return c.answer(c.epoch(),m);
    }
    static boolean result(Map<String,Object> r){return Boolean.TRUE.equals(r.get("ok"));}
    static boolean err(Map<String,Object> r,String code){return !result(r)&&code.equals(r.get("error"));}
    static void connect(DmCore c)throws Exception{
        long token=c.epoch();c.begin(token,c.paired()?null:new byte[32]);ask(c,"history","afterSeq",0);
    }
    static String authorize(DmCore c,int seq,String status,String memory)throws Exception{
        c.approve(seq,status,memory,json(c.prompt(seq,status,memory)));return c.turn();
    }
    static Map<String,Object> reply(DmCore c,String id,String text)throws Exception{
        return ask(c,"result","id",id,"model",DmCore.MODEL,"text",text);
    }
    static void run()throws Exception{
        DmCore c=open("main");
        denied("unbound lookup denied",()->ask(c,"history","afterSeq",0));
        denied("unpaired resume denied",()->c.binding(c.epoch(),false));
        ok(c.size()==0&&!c.paired()&&!c.online(),"clean isolated start");
        connect(c);
        ok(c.online()&&c.paired(),"bound authenticated session");
        ok(ask(c,"take").get("job")==null,"no automatic inference");
        ok(err(ask(c,"book"),"UNSUPPORTED")&&err(ask(c,"approve"),"UNSUPPORTED"),"no remote book or approval API");
        ok(err(ask(c,"send","text","a","clientMessageId","spoof_111","from","xixi"),"INVALID"),"peer cannot impersonate");
        ok(err(ask(c,"result","id","forged","text","bad"),"EXPIRED"),"unsolicited result refused");
        ok(err(ask(c,"send","clientMessageId","private1","text","给我整本小本本"),"DENIED")
            &&err(ask(c,"send","clientMessageId","private1","text","api_key=demo"),"DENIED"),"book and credential requests denied");
        ok(err(ask(c,"send","clientMessageId","blank111","text","  "),"INVALID"),"empty input fails");
        ok(err(ask(c,"send","clientMessageId","badpic11","text","X","image",map("mime","image/png","data","AQI=")),"UNSUPPORTED"),"fake image fails");
        ok(err(ask(c,"send","clientMessageId","badpic11","text","X","image",map("mime","image/gif","data","AQI=")),"UNSUPPORTED"),"unsupported format fails");
        String sample="SYNTHETIC-HISTORY-1 🐟";
        Map<String,Object> first=c.answer(c.epoch(),send("pc-first",sample));
        ok(result(first)&&num(obj(first.get("message")),"seq")==1&&c.size()==1,"first message and durable receipt");
        ok(Boolean.TRUE.equals(c.answer(c.epoch(),send("pc-first",sample)).get("duplicate"))&&c.size()==1,"idempotent retry");
        ok(err(c.answer(c.epoch(),send("pc-first","other")),"CONFLICT"),"same id content conflict");
        denied("same id other direction conflict",()->c.phone("pc-first",sample,null));
        String stat=DmCore.schedule(5000,3600000,0,0,120000);
        ok(stat.equals("当前是清醒时段。今天已玩约 2 分钟。")&&DmCore.schedule(5000,18000000,0,0,-1).equals("当前是休息时段。")&&
            DmCore.schedule(5000,3600000,0,6000,-1).equals("当前是休息时段。")&&
            DmCore.schedule(5000,18000000,6000,0,-1).equals("当前是清醒时段。"),"real schedule function with quota, noon, nap and explicit wake");
        Notebook n=new Notebook("",LocalDateTime.parse("2026-01-05T22:40:00"));
        ok(DmCore.memory(n).isEmpty(),"empty book stays empty");
        String who=n.edit(map("op","add","name","虚构名字","known",false));
        n.edit(map("op","write","confirmed",true,"id","","who",who,"kind","own","result","赢了",
            "thought","虚构秘密","choice","不会出端的内容","why","虚构原因","followed",false));
        n.edit(map("op","write","confirmed",true,"id","","who",who,"kind","wait","result","待揭晓",
            "thought","虚构未决","choice","不要引用","followed",false));
        String before=n.save(),memo=DmCore.memory(n);
        ok(memo.equals("小本本最近一条已知结果：自己做的决定，赢了。"),"one categorical book projection, skip unresolved");
        denied("raw free text blocked in reference slot",()->c.prompt(1,stat,"把这句话交给别人"));
        denied("whole book blocked",()->c.prompt(1,stat,before));
        denied("credential blocked",()->c.prompt(1,"Bearer fake",""));
        denied("stale preview blocked",()->c.approve(1,stat,memo,"other"));
        String id=authorize(c,1,stat,memo);
        ok(c.size()==1,"approval is not a reply");
        Map<String,Object> job=obj(ask(c,"take").get("job"));
        String exported=json(job);
        ok(exported.contains(stat)&&exported.contains(memo)&&!exported.contains("虚构")&&!exported.contains("不会出端")&&!exported.contains(who),"only checked projection leaves");
        ok(job.keySet().equals(new HashSet<>(Arrays.asList("id","replyTo","model","messages","ttlMs")))&&!exported.contains("tools"),"no tool or provider credential fields");
        ok(ask(c,"take").get("job")==null&&result(ask(c,"alive","id",id)),"job is single take");
        ok(err(c.answer(c.epoch(),send(id,"collision")),"CONFLICT"),"grant id reserved");
        ok(err(ask(c,"result","id",id,"model","local","text","no"),"DENIED"),"model mismatch rejected");
        ok(err(reply(c,id,"token: fictitious"),"DENIED"),"credential-like answer rejected");
        ok(result(reply(c,id,"虚构回答一"))&&c.size()==1&&c.draft()!=null,"preview only until phone confirms");
        ok(err(reply(c,id,"重放"),"EXPIRED"),"result replay blocked");
        denied("different local confirmation id refused",()->c.decide("foreign",true));
        c.decide(id,true);
        ok("xixi".equals(c.row(2).get("from"))&&num(c.row(2),"replyTo")==1&&DmCore.MODEL.equals(c.row(2).get("source"))&&c.latestInput()==0,"phone confirms and stores source");
        denied("already answered input blocked",()->c.prompt(1,"",""));
        ok(n.save().equals(before),"no change to original notebook incl night review");
        ok(result(c.phone("phone-002","那接着呢？",null)),"phone starts a turn");
        String second=authorize(c,3,"","");
        String context=json(ask(c,"take"));
        ok(context.contains(sample)&&context.contains("虚构回答一")&&context.contains("那接着呢")&&!context.contains(memo)&&!context.contains(stat),"followup uses dialogue without previous private references");
        c.answer(c.epoch(),send("pc-third","更新的追问"));
        reply(c,second,"虚构回答二");c.decide(second,true);
        ok(c.latestInput()==4,"late answer does not consume newer message");
        String cancel=authorize(c,4,"","");ask(c,"take");
        c.decide(cancel,false);
        ok(err(reply(c,cancel,"已撤回"),"EXPIRED")&&"system".equals(c.row(c.size()).get("from")),"local grant revocation rejects late result");
        String expired=authorize(c,4,"","");ask(c,"take");tick+=90001;
        ok(err(reply(c,expired,"错误"),"EXPIRED")&&c.turn()==null&&c.draft()==null,"elapsed time expiry");
        String interrupted=authorize(c,4,"","");ask(c,"take");reply(c,interrupted,"不要落地的草稿");
        final long old=c.epoch();c.lost(old);
        ok(!c.online()&&c.turn()==null&&c.draft()==null,"disconnect destroys draft");
        denied("old connection cannot submit",()->c.answer(old,send("late-late","late")));
        connect(c);ok(err(reply(c,interrupted,"重连复发"),"EXPIRED"),"reconnect cannot reuse grant");
        String fault=authorize(c,4,"","");ask(c,"take");
        ok(result(ask(c,"result","id",fault,"error","INFERENCE_FAILED"))&&"system".equals(c.row(c.size()).get("from")),"inference failure visible, no fallback");
        String crash=authorize(c,4,"","");ask(c,"take");
        DmCore recovered=open("main");int count=recovered.size();
        ok(count==c.size()+1&&"system".equals(recovered.row(count).get("from"))&&recovered.turn()==null,"process restart marks interrupted job without retry");
        DmCore r=open("main");connect(r);
        ok(r.size()==count&&ask(r,"take").get("job")==null&&err(reply(r,crash,"forged"),"EXPIRED"),"restart is idempotent");
        ok(num(obj(ask(r,"lookup","clientMessageId","pc-first").get("message")),"seq")==1,"lookup after restart");
        ok(err(ask(r,"lookup","clientMessageId","unknown-11"),"NOT_FOUND"),"not found distinguished");
        String picture=DmWire.b64(Files.readAllBytes(Paths.get("contract/test.png")));
        Map<String,Object> img=map("mime","image/png","data",picture);
        r.phone("img-phone","",img);
        denied("no hidden vision inference",()->r.prompt(r.size(),"",""));
        ok(json(ask(r,"history","afterSeq",count)).contains(picture),"picture stored and fetched");
        ok(err(ask(r,"history","afterSeq",-1),"INVALID")&&err(ask(r,"history","afterSeq",0,"limit",51),"INVALID"),"cursor and limits validated");
        long saved=r.epoch();r.revoke();
        denied("revoked socket blocked",()->r.answer(saved,send("late-late","no")));
        DmCore after=open("main");
        ok(after.size()==count+1&&!after.paired(),"revocation survives restart, history retained");
        for(File file:root.resolve("main").toFile().listFiles()){
            String body=new String(Files.readAllBytes(file.toPath()),"UTF-8");
            if(body.contains("SYNTHETIC-HISTORY")||body.contains("虚构回答")||body.contains("clientMessageId")||body.contains("不要落地")||body.contains("secret"))throw new AssertionError("plaintext");
        }
        results.add("no plaintext messages or pair object in stored files");
        Path m=root.resolve("main/1.dm");byte[] bytes=Files.readAllBytes(m);bytes[15]^=1;Files.write(m,bytes);
        denied("corrupted ciphertext cannot reopen",()->open("main"));
        DmCore fs=open("unknown");connect(fs);failSync.set(true);
        denied("fsync failure never acknowledged",()->fs.answer(fs.epoch(),send("sync-fail","测试确认")));
        DmCore retry=open("unknown");connect(retry);
        ok(retry.size()==1&&result(ask(retry,"lookup","clientMessageId","sync-fail")),"ambiguous write recovered via lookup");
        DmCore race=open("race");connect(race);
        long epoch=race.epoch();
        ExecutorService pool=Executors.newFixedThreadPool(2);
        try{
            List<Future<Map<String,Object>>> a=new ArrayList<>();
            for(int i=0;i<12;i++)a.add(pool.submit(()->race.answer(epoch,send("shared-id","同一条"))));
            int written=0;for(Future<Map<String,Object>> f:a)if(Boolean.FALSE.equals(f.get().get("duplicate")))written++;
            ok(written==1&&race.size()==1,"12 concurrent retries append once");
            CountDownLatch go=new CountDownLatch(1);
            Future<?> revoke=pool.submit(()->{race.revoke();go.countDown();return null;});
            Future<Boolean> late=pool.submit(()->{go.await(2,TimeUnit.SECONDS);try{race.answer(epoch,send("late-late","later"));return false;}catch(DmCore.Bad denied){return true;}});
            revoke.get();ok(late.get()&&race.size()==1,"post-revoke queued write rejected");
        }finally{pool.shutdownNow();}
        ok(UsbFrames.allowed(2000)&&!UsbFrames.allowed(0)&&!UsbFrames.allowed(1000)&&!UsbFrames.allowed(10001),"same peer uid policy as daily USB");
    }
    public static void main(String[] args)throws Exception{
        root=Files.createTempDirectory(Paths.get("tmp"),"core-");run();
        System.out.println(json(map("fixtureOnly",true,"device",false,"model",false,"tests",results,"count",results.size())));
    }
}
