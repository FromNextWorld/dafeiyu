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
    final BowlWire wire;
    private final RunJournal journal;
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
    private FishbowlPhone(PhonePort p,PhoneMind m,RunJournal j){
        port=p;mind=m;journal=j;wire=new BowlWire(p,j);
    }
    public static StopSession openForRun(File dir,PhonePort port,boolean firstInstall,
                                         String runId,long generation)throws IOException{
        require(firstInstall&&generation==1);
        return start(dir,port,true,runId,generation,null,null);
    }
    /** Only business generations 2 and 3, with the preceding proof pinned independently. */
    public static StopSession openForRound(File dir,PhonePort port,String runId,long generation,
            byte[] previousProof,String previousSha256)throws IOException{
        require(generation==2||generation==3);
        return start(dir,port,false,runId,generation,previousProof,previousSha256);
    }
    public interface Opening { byte[] open() throws IOException; }
    public static void openStation(StopSession session,Opening station)throws IOException{
        require(session instanceof StopRun);
        ((StopRun)session).openStation(station);
    }
    private static StopSession start(File dir,PhonePort port,boolean firstInstall,String runId,long generation,
            byte[] previousProof,String previousSha256)throws IOException{
        RunJournal.valid(runId,generation);require(dir!=null&&port!=null);
        EffectFence316 fence=port.effects();require(fence!=null);fence.bind(runId,generation,port);
        String device=port.deviceId();RunJournal.device(device);
        SecretKey key=port.deviceKey();
        PhoneMind m=new PhoneMind(dir,key,firstInstall,null,fence);
        try{
            RunJournal j=new RunJournal(dir,key,firstInstall,runId,generation,device,m,previousProof,previousSha256);
            fence.ready();fence.opened();
            return new StopRun(new FishbowlPhone(port,m,j),m,j);
        }catch(IOException|RuntimeException e){
            m.close();throw new IOException("run denied");
        }
    }
    /** Source compatibility only. Untagged authority cannot be issued by this build. */
    @Deprecated public static FishbowlPhone open(File dir,PhonePort p,boolean firstInstall)throws IOException{
        throw new IOException("run identity required");
    }
    public void cancel(){stopped=true;journal.halt();wire.cancel();}
    public void close()throws IOException{cancel();mind.close();}
    private void check()throws IOException{mind.check();journal.available();require(!stopped&&!busy);}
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
        if(f.awake&&f.activity!=null&&mind.awake(t)){
            try{heartbeat();}catch(IOException e){failed=true;}
            if(f.idle&&f.activity==Activity.in_room_free)try{pull();}catch(IOException e){failed=true;}
        }
        if(failed)throw new IOException("tick");
    }
    public void heartbeat()throws IOException{
        check();Frame f=awake(false);require(f.sampled>usedSample);usedSample=f.sampled;
        Map<String,Object> data=map("activity",f.activity.name(),"gameStatus",null,"reportedMood",null);
        require(f.game==null&&f.publicSummary==null&&RoundProof316.publicActivity(f.activity.name()));
        BowlWire.Gate gate=()->same(f,false,false);
        Map<String,Object> r=wire.json(HEART,data,gate);
        require(num(r,"heartbeatTtlMs")==120000&&Boolean.TRUE.equals(r.get("isAwake"))&&f.activity.name().equals(r.get("activity")));
        journal.confirmed(HEART);
    }
    private static final Set<String> KINDS=new HashSet<>(Arrays.asList("gomoku_result","hockey_result",
        "rice_feed","game_tip","game_dare","dance_watch","guestbook_note","suggestion_note"));
    static Map<String,Object> event(Map<String,Object> item)throws IOException{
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
            require(current.add(id));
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
        window=current;require(!conflict);same(f,true,false);journal.confirmed(PULL);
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
    public void prune(String id)throws IOException{throw new IOException("disabled");}
    public void reply(String id)throws IOException{throw new IOException("disabled");}
    public void digest(String id)throws IOException{throw new IOException("disabled");}
    public void nightly()throws IOException{throw new IOException("disabled");}
    public void verifyLatest(String digest)throws IOException{throw new IOException("disabled");}
    /** Cold restore would bypass the local generation fence. No override in this build. */
    @Deprecated public static String restore(File empty,PhonePort p,String digest,long revision)throws IOException{
        throw new IOException("offline migration required");
    }
}
