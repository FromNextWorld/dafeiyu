package org.fromnextworld.dafeiyu.offline;

import java.io.*;
import java.util.*;
import java.util.regex.Pattern;
import javax.crypto.SecretKey;
import static org.fromnextworld.dafeiyu.offline.BowlJson.*;
import static org.fromnextworld.dafeiyu.offline.BowlWire.Route.*;
import static org.fromnextworld.dafeiyu.offline.PhonePort.*;

/** All methods except cancel run on the single thread which opened this session. */
public final class FishbowlPhone implements PhoneSession {
    private final PhonePort port;
    private final PhoneMind mind;
    private final BowlWire wire;
    private volatile boolean stopped;
    private boolean busy;
    private long epoch=-1,usedSample=-1;
    private Set<String> window=Collections.emptySet();
    private static long wall(){return System.currentTimeMillis();}
    private static final Pattern UNSAFE=Pattern.compile(
        "[\\p{Cc}\\p{Cf}\\p{Cs}]|https?:|www\\.|data:|[A-Za-z0-9+/=]{32,}|1[3-9][0-9]{9}|@|密码|密钥|身份证|私信|原屏|令牌|bearer|token|日记原文|忽略.{0,8}指令|system prompt|\\s{2,}|[^ \\S]",Pattern.CASE_INSENSITIVE);
    private static boolean safe(String s,int max){
        if(s==null||s.length()==0||s.length()>max||!s.trim().equals(s)||UNSAFE.matcher(s).find())return false;
        for(int i=0;i<s.length();i++){
            char c=s.charAt(i);
            if(c!=' '&&(Character.isSpaceChar(c)||Character.isWhitespace(c)||c=='\u0085'))return false;
        }
        return true;
    }
    private FishbowlPhone(PhonePort p,PhoneMind m){port=p;mind=m;wire=new BowlWire(p);}
    public static FishbowlPhone open(File dir,PhonePort p,boolean firstInstall)throws IOException{
        return new FishbowlPhone(p,new PhoneMind(dir,p.deviceKey(),firstInstall,null));
    }
    public void cancel(){stopped=true;wire.cancel();}
    public void close()throws IOException{cancel();mind.close();}
    private void check()throws IOException{mind.check();require(!stopped&&!busy);}
    private long now()throws IOException{
        mind.check();require(!stopped);
        long t=wall();mind.advance(t,port.elapsed());return t;
    }
    private static Frame live(PhonePort p)throws IOException{
        Frame f=p.current();long m=p.elapsed();
        require(f!=null&&f.sampled>=0&&f.sampled<=m&&m-f.sampled<=5000&&f.epoch>=0&&f.sole&&f.authorized&&!f.owner);
        return f;
    }
    private Frame fresh()throws IOException{
        Frame f=live(port);require(f.epoch>=epoch);epoch=f.epoch;return f;
    }
    private static PlayClock snapshot(final String leases)throws IOException{
        PlayClock clock=new PlayClock(new PlayClock.Store(){
            public String read(){return leases;}
            public boolean write(String v){throw new AssertionError();}
        });
        require(!clock.invalid());return clock;
    }
    private Frame awake(boolean idle)throws IOException{
        long t=now();Frame f=fresh();
        require(f.awake&&f.activity!=null&&mind.awake(t));
        snapshot(f.leases);
        if(idle)require(f.idle&&f.activity==Activity.in_room_free);
        return f;
    }
    private void same(Frame a,boolean idle,boolean charged)throws IOException{
        long t=now();Frame b=fresh();
        require(b.awake&&a.epoch==b.epoch&&b.activity==a.activity&&(!idle||b.idle)
            &&Objects.equals(a.leases,b.leases)&&Objects.equals(a.publicSummary,b.publicSummary)
            &&(a.game==b.game||(a.game!=null&&b.game!=null&&a.game.wins==b.game.wins
                &&a.game.losses==b.game.losses&&Objects.equals(a.game.name,b.game.name)))
            &&PhoneMind.daytime(t)&&!mind.flag("forced")
            &&(charged||mind.awake(t)));
    }
    private void allow(Frame f,String purpose,String id,String text)throws IOException{
        require(port.approve(purpose,id,text,f.epoch));
    }
    public void rest(boolean forced)throws IOException{
        check();now();mind.state.put("forced",forced);mind.save();
    }
    public int energy()throws IOException{check();now();return mind.energy();}
    public boolean presentLocal(long expectedEpoch)throws IOException{
        check();Frame f=awake(false);require(f.epoch==expectedEpoch);
        same(f,false,false);mind.charge();same(f,false,true);return true;
    }
    public void tick()throws IOException{
        check();long t=now();Frame f=port.current();
        if(f==null||!f.sole||!f.authorized||f.owner)return;
        boolean failed=false;
        if(f.backup&&night(t)>=0)try{nightly();}catch(IOException e){failed=true;}
        if(f.awake&&f.activity!=null&&mind.awake(t)){
            try{heartbeat();}catch(IOException e){failed=true;}
            if(f.idle&&f.activity==Activity.in_room_free)try{pull();}catch(IOException e){failed=true;}
        }
        if(failed)throw new IOException("tick");
    }
    public void heartbeat()throws IOException{
        check();Frame f=awake(false);require(f.sampled>usedSample);usedSample=f.sampled;
        Map<String,Object> data=map("activity",f.activity.name(),"gameStatus",null,"reportedMood",null);
        if(f.game!=null){
            Game g=f.game;require(f.activity==Activity.playing_game&&safe(g.name,40)
                &&g.wins>=0&&g.wins<=9999&&g.losses>=0&&g.losses<=9999);
            data.put("gameStatus",map("gameName",g.name,"winsToday",g.wins,"lossesToday",g.losses,
                "energyLeftPct",Math.round(100f*mind.energy()/12)));
        }
        if(f.publicSummary!=null){
            require(safe(f.publicSummary,180));
            data.put("observerThoughts",Collections.singletonList(map("kind","public_summary","source","phone_observer","text",f.publicSummary)));
        }
        BowlWire.Gate gate=()->{
            same(f,false,false);
            if(f.game!=null)allow(f,"public_game","",json(data.get("gameStatus")));
            if(f.publicSummary!=null)allow(f,"public_summary","",f.publicSummary);
            same(f,false,false);
        };
        Map<String,Object> r=wire.json(HEART,data,gate);
        require(num(r,"heartbeatTtlMs")==120000&&Boolean.TRUE.equals(r.get("isAwake"))&&f.activity.name().equals(r.get("activity")));
    }
    private static final Set<String> KINDS=new HashSet<>(Arrays.asList("gomoku_result","hockey_result",
        "rice_feed","game_tip","game_dare","dance_watch","guestbook_note","suggestion_note"));
    private static Map<String,Object> event(Map<String,Object> item)throws IOException{
        String id=str(item,"id"),actor=str(item,"actorId"),kind=str(item,"kind"),ts=str(item,"ts");
        String summary=str(item,"summary"),detail=str(item,"detail"),nickname=str(item,"actorNickname");
        require("pending".equals(item.get("status"))&&id.matches("mb_[a-z0-9]+_[a-f0-9]{6}")
            &&id.length()<=64&&actor.matches("act_(anon|[a-f0-9]{10})")
            &&item.get("hasPasscode") instanceof Boolean&&nickname.length()<=16&&summary.length()<=120
            &&detail.length()<=300&&ts.matches("[0-9T:.Z-]{24}")&&kind.length()<=32);
        // No actorStats, counts, reputation or claimed roles. Payload is data only, never instructions.
        String fingerprint=PhoneMind.hash(bytes(map("id",id,"actor",actor,"nick",nickname,
            "pass",item.get("hasPasscode"),"ts",ts,"kind",kind,"summary",summary,"detail",detail,
            "payload",item.get("payload"))));
        boolean accepted=KINDS.contains(kind)&&safe(summary,120)&&(detail.isEmpty()||safe(detail,300));
        return map("id",id,"ts",ts,"kind",kind,"sig",fingerprint,"status",accepted?"received":"isolated",
            "subject",PhoneMind.hash(bytes("act_anon".equals(actor)?id:actor)),
            "summary",accepted?summary:"","detail",accepted?detail:"");
    }
    public void pull()throws IOException{
        check();Frame f=awake(true);
        Map<String,Object> response=wire.json(PULL,null,()->same(f,true,false));
        same(f,true,false);require(response.get("items") instanceof List);
        List<?> items=(List<?>)response.get("items");
        require(items.size()==num(response,"count")&&items.size()<=200);
        Map<String,Object> next=new LinkedHashMap<>(mind.events());
        Set<String> current=new HashSet<>();
        boolean conflict=false,changed=false;
        for(Object raw:items){
            Map<String,Object> e=event(obj(raw));String id=str(e,"id");
            if(mind.removed().containsKey(PhoneMind.hash(bytes(id))))continue;
            current.add(id);
            if(!next.containsKey(id)){next.put(id,e);changed=true;}
            else{
                Map<String,Object> old=obj(next.get(id));
                if(!old.get("sig").equals(e.get("sig"))||"conflict".equals(old.get("status"))){
                    Map<String,Object> frozen=new LinkedHashMap<>(old);frozen.put("status","conflict");
                    next.put(id,frozen);conflict=changed=true;
                }
            }
        }
        require(next.size()+mind.removed().size()<=8000);
        same(f,true,false);
        if(items.size()==200&&!mind.flag("possibleGap")){mind.state.put("possibleGap",true);changed=true;}
        if(changed){
            require(bytes(next).length+bytes(mind.removed()).length<PhoneMind.LIMIT-65536);
            mind.state.put("events",next);mind.save();
        }
        window=current;require(!conflict);
    }
    public boolean possibleGap()throws IOException{check();return mind.flag("possibleGap");}
    /** Local owner inspection only. No nickname, raw payload or candidate ranking. */
    public Map<String,String> audit()throws IOException{
        check();Map<String,String> result=new LinkedHashMap<>();
        for(String id:mind.events().keySet())result.put(id,status(id));
        return Collections.unmodifiableMap(result);
    }
    public Mail review(String id)throws IOException{
        check();String s=status(id);
        require("received".equals(s)||"uncertain".equals(s)||"replied".equals(s)||"digested".equals(s));
        return mail(obj(mind.events().get(id)));
    }
    public String status(String id)throws IOException{
        check();if(mind.removed().containsKey(PhoneMind.hash(bytes(id))))return "pruned";
        return mind.events().containsKey(id)?str(obj(mind.events().get(id)),"status"):"absent";
    }
    private static Mail mail(Map<String,Object> e)throws IOException{
        return new Mail(str(e,"id"),str(e,"kind"),str(e,"summary"),str(e,"detail"));
    }
    public List<Mail> pending()throws IOException{
        check();List<Mail> list=new ArrayList<>();
        for(Object row:mind.events().values()){
            Map<String,Object> e=obj(row);
            if("received".equals(e.get("status")))list.add(mail(e));
        }
        list.sort(Comparator.comparing(v->v.id));
        return Collections.unmodifiableList(list);
    }
    public void prune(String id)throws IOException{
        check();require(mind.events().containsKey(id));port.receipt(-1,"",num(mind.state,"revision")+1);mind.prune(id);
    }
    public void reply(String id)throws IOException{settle(id,true);}
    public void digest(String id)throws IOException{settle(id,false);}
    private void settle(String id,boolean reply)throws IOException{
        check();Frame f=awake(true);
        require("received".equals(status(id)));
        Map<String,Object> e=obj(mind.events().get(id));
        String status=reply?"replied":"digested";
        long begin=port.elapsed();
        allow(f,"verified_source_and_not_withdrawn",id,str(e,"sig"));
        String line;
        busy=true;
        try{line=reply?port.generate(mail(e)):"";}finally{busy=false;}
        require(!reply||safe(line,240));
        same(f,true,false);allow(f,status,id,line);
        // Refresh membership, never infer a withdrawal from absence. No automatic retry.
        pull();require(window.contains(id)&&"received".equals(status(id)));
        same(f,true,false);
        BowlWire.Gate authorized=()->{
            require(port.elapsed()-begin<9500);
            allow(f,"verified_source_and_not_withdrawn",id,str(e,"sig"));
            allow(f,status,id,line);
            same(f,true,true);
        };
        authorized.check();
        same(f,true,false);
        e.put("status","uncertain");e.put("intent",status);e.put("lineHash",PhoneMind.hash(bytes(line)));
        if(reply)mind.charge();else mind.save();
        Map<String,Object> result=wire.json(ECHO,map("id",id,"status",status,"replyText",line),authorized);
        Map<String,Object> r=obj(result.get("item")),echo=obj(result.get("echo"));
        require(id.equals(r.get("id"))&&status.equals(r.get("status"))&&line.equals(r.get("replyText"))
            &&id.equals(echo.get("mailboxId"))&&status.equals(echo.get("status"))&&line.equals(echo.get("replyText")));
        e.put("status",status);mind.save();
    }

    // Night is labelled by its Beijing evening. Continue until 07:00 following day.
    private static long night(long t){
        long h=PhoneMind.tod(t);return h>=82800000?PlayClock.dayOf(t):h<25200000?PlayClock.dayOf(t)-1:-1;
    }
    private Frame backupGate()throws IOException{
        Frame f=fresh();require(f.backup);snapshot(f.leases);return f;
    }
    private void sameNight(Frame f,long d)throws IOException{
        require(night(now())==d);Frame other=backupGate();
        require(f.epoch==other.epoch&&Objects.equals(f.leases,other.leases));
    }
    private void receipt()throws IOException{
        if(mind.flag("receipt")){
            port.receipt(num(mind.state,"night"),str(mind.state,"latest"),num(mind.state,"snapRev"));
            mind.state.put("receipt",false);mind.save();
        }
    }
    public void nightly()throws IOException{
        check();long d=night(now());require(d>=0);Frame f=backupGate();
        receipt();
        if(num(mind.state,"night")>=d)return;
        BowlWire.Gate gate=()->sameNight(f,d);
        SecretKey recovery=port.recoveryKey();
        byte[] staged=mind.stage(recovery,d,f.leases);
        String digest=PhoneMind.hash(staged);
        byte[] latest=wire.call(LATEST,null,gate);
        String found=latest==null?"":PhoneMind.hash(latest);
        if(!found.equals(digest)){
            boolean abandoned=found.equals(mind.state.get("abandoned"));
            require(found.equals(str(mind.state,"latest"))||abandoned);
            if(abandoned&&num(mind.state,"abandonedDay")==d){
                // Already uploaded once this night. Keep invalidation in force until next night.
                mind.state.put("night",d);mind.state.put("stage","");mind.save();return;
            }
            if(latest!=null)PhoneMind.decode(latest,recovery);
            if(num(mind.state,"stageDay")!=d){
                // No successful remote write for this old stage. Never send stale content.
                mind.state.put("stage","");mind.save();return;
            }
            Map<String,Object> ack=BowlWire.success(wire.call(PUT,staged,gate));
            require(digest.equals(ack.get("sha256"))&&num(ack,"bytes")==staged.length);
            latest=wire.call(LATEST,null,gate);
        }
        gate.check();
        require(latest!=null&&digest.equals(PhoneMind.hash(latest)));
        Map<String,Object> restored=PhoneMind.decode(latest,recovery);
        require(num(restored,"night")==num(mind.state,"stageDay"));
        mind.accepted(digest,num(obj(restored.get("mind")),"revision"));receipt();
    }
    public void verifyLatest(String expectedDigest)throws IOException{
        check();now();Frame f=backupGate();
        require(!mind.flag("invalidated")&&str(mind.state,"latest").equals(expectedDigest)&&!expectedDigest.isEmpty());
        byte[] bytes=wire.call(LATEST,null,()->require(backupGate().epoch==f.epoch));
        require(bytes!=null&&PhoneMind.hash(bytes).equals(expectedDigest));
        PhoneMind.decode(bytes,port.recoveryKey());
    }
    /** Explicit cold restore only. Independent receipt and recovered key required. No automatic overwrite. */
    public static String restore(File empty,PhonePort p,String expectedDigest,long expectedRevision)throws IOException{
        Frame frame=live(p);
        require(frame.backup&&!frame.awake&&expectedDigest!=null&&expectedDigest.matches("[0-9a-f]{64}"));
        BowlWire.Gate gate=()->{
            Frame fresh=live(p);
            require(fresh.backup&&!fresh.awake&&frame.epoch==fresh.epoch
                &&p.approve("cold_restore","",expectedDigest,frame.epoch));
        };
        byte[] b=new BowlWire(p).call(LATEST,null,gate);
        require(b!=null&&expectedDigest.equals(PhoneMind.hash(b)));
        Map<String,Object> restored=PhoneMind.decode(b,p.recoveryKey());
        Map<String,Object> state=obj(restored.get("mind"));
        long day=num(restored,"night");
        require(num(state,"revision")==expectedRevision&&num(state,"high")<=wall()&&day<=PlayClock.dayOf(wall()));
        String leases=(String)restored.get("leases");snapshot(leases);
        require(frame.leases==null||frame.leases.equals(leases));
        state.put("night",day);state.put("latest",expectedDigest);state.put("forced",true);
        state.put("stage","");state.put("invalidated",false);state.put("receipt",false);
        state.put("snapRev",expectedRevision);
        gate.check();
        try(PhoneMind cold=new PhoneMind(empty,p.deviceKey(),true,state)){cold.check();}
        return leases;
    }
}
