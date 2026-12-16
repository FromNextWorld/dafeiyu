package org.fromnextworld.dafeiyu.offline;

import java.nio.file.*;
import java.util.*;
import static org.fromnextworld.dafeiyu.offline.BowlJson.*;
import static org.fromnextworld.dafeiyu.offline.CoreTest.*;

public final class ContinuousTest {
    private static Map<String,Object> take(DmCore c)throws Exception{return obj(ask(c,"take").get("job"));}
    private static Map<String,Object> state(DmCore c)throws Exception{return obj(ask(c,"consent").get("continuous"));}
    private static void runAll()throws Exception{
        DmCore c=open("continuous");
        connect(c);
        String pc=c.bindingLabel();
        ok(pc.matches("[0-9a-f]{12}")&&Boolean.FALSE.equals(state(c).get("active")),"bound PC label and opt-in default off");
        ok(err(ask(c,"consent","active",true),"INVALID")&&err(ask(c,"allow"),"UNSUPPORTED"),"no remote opt-in");
        c.answer(c.epoch(),send("before-A","旧窗不引用"));int before=c.size();
        ok(ask(c,"take").get("job")==null,"manual messages not sent to DSH");
        denied("mismatched PC authorization blocked",()->c.allow(c.epoch(),String.join("",java.util.Collections.nCopies(12,"0")),"",""));
        denied("wrong epoch authorization blocked",()->c.allow(c.epoch()-1,pc,"",""));
        denied("custom private payload blocked",()->c.allow(c.epoch(),pc,"","秘密"));
        c.allow(c.epoch(),pc,"","");
        ok(c.continuous()&&num(state(c),"ttlMs")==600000&&json(state(c).get("scope")).equals("[]"),"10 minutes, no default references");
        ok(ask(c,"take").get("job")==null,"old inputs not queued");
        denied("cannot silently switch to per-turn",()->c.prompt(before,"",""));
        c.answer(c.epoch(),send("first-A1","虚构提问一"));
        Map<String,Object> first=take(c);String one=str(first,"id");
        ok(num(first,"ttlMs")==90000&&json(first).contains("虚构提问一")&&!json(first).contains("旧窗不引用"),"only after grant, max 90 seconds");
        ok(err(ask(c,"receipt","id",one),"NOT_FOUND"),"no receipt before adoption");
        ok(err(reply(c,one,"密钥"),"DENIED")&&err(ask(c,"result","id",one,"model","wrong","text","bad"),"DENIED"),"reject credentials and false model before adoption");
        ok(result(c.phone("second-A","接着呢",null))&&ask(c,"take").get("job")==null,"phone-originated followup queued");
        ok(result(reply(c,one,"虚构回答一"))&&c.draft()==null&&"xixi".equals(c.row(4).get("from")),"phone auto-confirms verified result");
        String mac=str(ask(c,"receipt","id",one),"mac");
        ok(DmWire.raw(mac).length==32&&err(ask(c,"receipt","id","second-A"),"NOT_FOUND"),"receipt only for accepted assistant row");
        Map<String,Object> second=take(c);
        ok(num(second,"replyTo")==3&&json(second).contains("虚构提问一")&&json(second).contains("虚构回答一")&&json(second).contains("接着呢"),"queued question sees adopted preceding answer");
        ok(err(reply(c,one,"重放"),"EXPIRED"),"stale job id cannot replace current");
        String two=str(second,"id");
        ok(result(reply(c,two,"虚构第二答"))&&c.size()==5,"two completed rounds after a single local opt-in");
        ok(Boolean.TRUE.equals(c.answer(c.epoch(),send("first-A1","虚构提问一")).get("duplicate"))&&ask(c,"take").get("job")==null,"send retry cannot spend another turn");
        for(int i=0;i<5;i++){
            c.phone("phone-loop"+i,"第"+i+"次",null);Map<String,Object> job=take(c);
            if(((List<?>)job.get("messages")).size()>7)throw new AssertionError();
            reply(c,str(job,"id"),"回答"+i);
        }
        results.add("bounded continuous context");
        c.phone("picture-1","图片",map("mime","image/png","data",DmWire.b64(Files.readAllBytes(Paths.get("contract/test.png")))));
        ok(ask(c,"take").get("job")==null&&"system".equals(c.row(c.size()).get("from")),"picture explicit status, not delegated");
        c.phone("pending-A","未完成",null);String stop=str(take(c),"id");c.phone("queue-AA","排队",null);
        c.stopContinuous();
        ok("stopped".equals(state(c).get("reason"))&&ask(c,"take").get("job")==null&&err(ask(c,"alive","id",stop),"EXPIRED")&&err(reply(c,stop,"迟到"),"EXPIRED"),"manual stop rejects late answer and purges queue");
        String status=DmCore.schedule(0,3600000,0,0,120000);
        String note="小本本最近一条已知结果：自己做的决定，赢了。";
        c.allow(c.epoch(),pc,status,"");
        c.phone("status-A","状态呢",null);Map<String,Object> js=take(c);
        ok(json(js).contains(status)&&!json(js).contains(note)&&!json(js).contains("排队")&&json(state(c).get("scope")).equals("[\"status\"]"),"status only, never requeue previous inputs");
        tick+=90000;
        ok(err(reply(c,str(js,"id"),"超时"),"EXPIRED")&&c.continuous()&&c.remaining()==510000,"per-turn expiration cannot extend grant");
        c.stopContinuous();c.allow(c.epoch(),pc,"",note);
        tick+=599900;c.phone("memory-A","记得吗",null);Map<String,Object> jn=take(c);
        ok(num(jn,"ttlMs")==100&&json(jn).contains(note)&&!json(jn).contains(status),"memory only and round clipped to remaining grant");
        tick+=100;
        ok(err(reply(c,str(jn,"id"),"太晚"),"EXPIRED")&&!c.continuous()&&"expired".equals(state(c).get("reason"))&&json(state(c).get("scope")).equals("[]"),"hard cutoff exactly at 600 seconds");
        c.allow(c.epoch(),pc,status,note);c.phone("lost--AA","断线前",null);String dropped=str(take(c),"id");
        long past=c.epoch();c.lost(past);connect(c);
        ok(!c.continuous()&&pc.equals(c.bindingLabel())&&"disconnected".equals(state(c).get("reason"))&&err(reply(c,dropped,"已断"),"EXPIRED"),"same device reconnect requires new grant");
        denied("stale UI after reconnect cannot authorize",()->c.allow(past,pc,"",""));
        c.allow(c.epoch(),pc,status,note);
        c.phone("revoked1","撤销前",null);String old=str(take(c),"id");c.revoke();
        byte[] other=new byte[32];Arrays.fill(other,(byte)37);
        c.begin(c.epoch(),other);ask(c,"history","afterSeq",0);
        ok(!pc.equals(c.bindingLabel())&&!c.continuous()&&err(reply(c,old,"不能收"),"EXPIRED"),"re-pair different PC resets authority");
        denied("old PC label does not grant re-paired device",()->c.allow(c.epoch(),pc,"",""));
        ok(!str(ask(c,"receipt","id",one),"mac").equals(mac),"old xixi rows re-attested under new binding");
        c.allow(c.epoch(),c.bindingLabel(),status,note);c.phone("crash-AA","重启前",null);String crash=str(take(c),"id");
        DmCore after=open("continuous");connect(after);
        ok(!after.continuous()&&ask(after,"take").get("job")==null&&err(reply(after,crash,"太迟"),"EXPIRED"),"restart never resumes continuous grant");
        int last=after.latestInput();String manual=authorize(after,last,"","");
        ask(after,"take");reply(after,manual,"单轮测试");
        ok(after.draft()!=null&&err(ask(after,"receipt","id",manual),"NOT_FOUND"),"single-turn fallback remains explicit confirmation");
        after.decide(manual,true);
        ok(result(ask(after,"receipt","id",manual)),"manual confirmed receipt");
    }
    public static void main(String[] args)throws Exception{
        root=Files.createTempDirectory(Paths.get("tmp"),"continuous-");runAll();
        System.out.println(json(map("fixtureOnly",true,"model",false,"device",false,"count",results.size(),"tests",results)));
    }
}
