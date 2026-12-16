package org.fromnextworld.dafeiyu.offline;

import java.io.*;
import java.time.*;
import java.util.*;
import static org.fromnextworld.dafeiyu.offline.BowlJson.*;

/** No Android or transport dependency. Only confirmed outcomes change trust. */
final class Notebook {
    final Map<String,Object> db,people,events,seen;
    final LocalDateTime now;
    final String today;
    static final String LIVE="DSH_COSYVOICE";
    static final String[] sites={"bilibili","douyin","xiaohongshu","weixin_channels"};
    static final String[] labels={"哔哩哔哩","抖音","小红书","视频号"};
    static final Set<String> kinds=new HashSet<>(Arrays.asList("help","miss","rival","lie","own","wait"));
    static final Set<String> results=new HashSet<>(Arrays.asList("赢了","输了","没分胜负","待揭晓"));
    static String id(){return UUID.randomUUID().toString();}
    static Map<String,Object> read(String x)throws IOException{return parse(x.getBytes("UTF-8"));}
    Notebook(String state,LocalDateTime clock)throws IOException{
        now=clock;today=clock.toLocalDate().toString();
        db=state.isEmpty()?map("people",map(),"events",map(),"seen",map(),"next",1):read(state);
        people=obj(db.get("people"));events=obj(db.get("events"));seen=obj(db.get("seen"));
    }
    String save()throws IOException{
        String s=json(db);require(s.length()<3500000);read(s);return s;
    }
    boolean review(){
        boolean changed=false;
        for(Object v:events.values()){
            Map<?,?> e=(Map<?,?>)v;
            if(e.containsKey("night")||"wait".equals(e.get("kind")))continue;
            String d=(String)e.get("day");
            if(d.compareTo(today)<0||d.equals(today)&&now.getHour()>=22){
                mark(v,d);changed=true;
            }
        }
        return changed;
    }
    @SuppressWarnings("unchecked") void mark(Object v,String d){((Map<String,Object>)v).put("night",d);}
    static String clean(Map<String,Object> a,String key,int limit)throws IOException{
        String v=str(a,key).trim();
        require(!v.isEmpty()&&v.length()<=limit&&!v.matches("(?s).*[\\p{Cc}\\p{Cf}].*"));
        return v;
    }
    static boolean trash(String x){
        String s=java.text.Normalizer.normalize(x,java.text.Normalizer.Form.NFKC).toLowerCase(Locale.ROOT).replaceAll("[\\p{P}\\p{Z}\\p{S}]","");
        return s.matches(".*(傻逼|傻比|傻叉|去死|废物|滚开|滚蛋|垃圾|脑残|蠢货|煞笔|白痴|捣乱|纯骂人|死肥猪|妈的|你妈|恶意刷屏|nmsl|fuck|idiot).*|滚+|sb+|哈{6,}");
    }
    static String personKey(Map<String,Object> x)throws IOException{
        String site=str(x,"platform"),hash=str(x,"account");
        require(Arrays.asList(sites).contains(site)&&hash.matches("[0-9a-f]{64}"));
        return site+"."+hash;
    }
    Map<String,Object> add(String key,String name,String site,boolean familiar)throws IOException{
        require(!trash(name));
        long n=num(db,"next");db.put("next",n+1);
        Map<String,Object> p=map("name",name,"site",site,"no",n,"known",familiar,"alias",false);
        people.put(key,p);return p;
    }
    boolean familiar(String key,String exclude)throws IOException{
        if(Boolean.TRUE.equals(obj(people.get(key)).get("known")))return true;
        for(Object v:events.values()){
            Map<String,Object> e=obj(v);
            if(e==events.get(exclude))continue;
            if(key.equals(e.get("who"))&&!e.get("kind").equals("wait"))return true;
        }
        return false;
    }
    String edit(Map<String,Object> a)throws IOException{
        String op=str(a,"op");
        if(op.equals("view"))return "";
        if(op.equals("add")){
            String k=id();add(k,clean(a,"name",32),"身边",Boolean.TRUE.equals(a.get("known")));return k;
        }
        if(op.equals("delete")){require(events.remove(str(a,"id"))!=null);return "";}
        String who=str(a,"who");Map<String,Object> p=obj(people.get(who));
        if(op.equals("forget")){
            people.remove(who);events.values().removeIf(e->who.equals(((Map<?,?>)e).get("who")));return "";
        }
        if(op.equals("rename")){
            String name=clean(a,"name",32);require(!trash(name));p.put("name",name);p.put("alias",true);return who;
        }
        require(op.equals("write")&&Boolean.TRUE.equals(a.get("confirmed")));
        String key=str(a,"id"),kind=str(a,"kind"),result=str(a,"result");
        require(kinds.contains(kind)&&results.contains(result));
        String thought=clean(a,"thought",180),choice=clean(a,"choice",100),why="wait".equals(kind)?"等结果":clean(a,"why",220);
        require(!trash(thought)&&!trash(choice)&&!trash(why));
        boolean followed=Boolean.TRUE.equals(a.get("followed"));
        require(!kind.equals("miss")||followed);
        require(!kind.equals("rival")||result.equals("输了"));
        require(!kind.equals("own")||!followed);
        require(kind.equals("wait")==result.equals("待揭晓"));
        String day=today,started=today;
        Map<String,Object> prior=null;
        if(!key.isEmpty()){
            prior=obj(events.get(key));require(who.equals(prior.get("who"))&&"亲记".equals(prior.get("source")));
            if(!"wait".equals(prior.get("kind")))day=str(prior,"day");else events.remove(key);
            started=str(prior,"started");
        }else key=id();
        if(kind.equals("lie"))require(familiar(who,key)&&Boolean.TRUE.equals(a.get("proof"))&&why.length()>=6);
        Map<String,Object> e=map("who",who,"day",day,"started",started,"kind",kind,"thought",thought,"choice",choice,"result",result,
            "why",why,"followed",followed,"source","亲记");
        if(prior!=null&&prior.containsKey("night")&&!kind.equals("wait"))e.put("night",day);
        events.put(key,e);return who;
    }

    // This is invoked only on replies from the paired RicePipe. No JS diary command can import a take.
    boolean accept(String source,Map<String,Object> q,Map<String,Object> r)throws IOException{
        require(LIVE.equals(source)&&source.equals(r.get("source"))&&Boolean.TRUE.equals(r.get("ok"))&&"COMMITTED".equals(r.get("state")));
        String path=str(q,"path");Map<String,Object> b=obj(q.get("body"));
        String digest=str(r,"draftDigest"),cid=str(r,"commitId");
        require(digest.matches("[0-9a-f]{64}")&&cid.matches("[a-zA-Z0-9_-]{1,96}")&&num(r,"currentStep")==5&&num(b,"step")==5);
        for(String k:Arrays.asList("runId","epoch","requestId","takeId","commitId","step"))require(b.get(k)!=null&&b.get(k).equals(r.get(k)));
        require(path.equals("/take/status")&&!b.containsKey("reviewDigest")||
            path.equals("/take/commit")&&Boolean.TRUE.equals(b.get("ownerConfirmed"))&&digest.equals(b.get("draftDigest"))&&digest.equals(b.get("confirmedDigest")));
        if(seen.containsKey(cid)){require(digest.equals(seen.get(cid)));return false;}
        if(seen.containsValue(digest))return false;
        Map<String,Object> note=obj(r.get("memory"));
        require(Boolean.TRUE.equals(note.get("confirmed"))&&Boolean.FALSE.equals(note.get("simulation")));
        long ep=num(note,"episode");require(ep>0&&ep<=999999);
        reflect(ep,(List<?>)note.get("turns"),str(note,"outcome"));
        seen.put(cid,digest);return true;
    }

    // Pure in-memory projection. The paired, verified receipt above remains the only
    // Android entry point. Repeating an avoidance plan does not create two contacts.
    void reflect(long ep,List<?> turns,String outcome)throws IOException{
        require(turns.size()==2);
        Set<Long> bowls=new HashSet<>();int losses=0;
        for(Object v:turns){
            Map<String,Object> t=obj(v);long n=num(t,"bowlId");
            require(n>=1&&n<=3&&bowls.add(n));
            if("wasabi".equals(t.get("filling")))losses++;else require("chicken_leg".equals(t.get("filling")));
        }
        require(losses<=1&&(losses==1?"lose_wasabi":"win_double_chicken").equals(outcome));
        Map<String,Map<String,Object>> credited=new HashMap<>();
        long first=num(obj(turns.get(0)),"bowlId"),second=num(obj(turns.get(1)),"bowlId");
        for(Object v:turns){
            Map<String,Object> t=obj(v);long n=num(t,"bowlId");
            String who="",line=clean(t,"thought",4096),quote="";boolean spicy="wasabi".equals(t.get("filling")),avoid=false;
            long target=n;
            if(t.get("heard")!=null){
                Map<String,Object> h=obj(t.get("heard"));target=num(h,"bowlId");
                String d=h.containsKey("direction")?str(h,"direction"):"choose";
                avoid=d.equals("avoid");
                require(ep>1&&target>=1&&target<=3&&num(t,"advice")>0&&num(t,"advice")<=20);
                require(avoid?!bowls.contains(target):d.equals("choose")&&target==n);
                if(h.containsKey("commentQuote"))quote=clean(h,"commentQuote",360);
                require(!avoid||!quote.isEmpty());
                String name=clean(h,"nickname",64);who=personKey(h);
                if(trash(name)||trash(line)||trash(quote))continue;
                if(credited.containsKey(who)){
                    require(avoid&&credited.get(who).equals(h));continue;
                }
                credited.put(who,h);
                if(!people.containsKey(who))add(who,name,labels[Arrays.asList(sites).indexOf(h.get("platform"))],false);
                else if(!Boolean.TRUE.equals(obj(people.get(who)).get("alias")))obj(people.get(who)).put("name",name);
            }else require(num(t,"advice")==0);
            if(trash(line))continue;
            String choice=avoid?"避开 "+target+" 号碗，吃了 "+first+"、"+second+" 号碗":n+" 号碗";
            String why=avoid?"避开了 "+target+" 号碗，"+(losses==0?"两口都是鸡腿":("wasabi".equals(obj(turns.get(0)).get("filling"))?first:second)+" 号碗吃到芥末")
                :n+" 号碗里是"+(spicy?"芥末":"鸡腿")+(losses==1&&!spicy?"，另一口才吃到芥末":"");
            events.put(id(),map("who",who,"day",today,"started",today,"kind",who.isEmpty()?"own":(avoid?losses==1:spicy)?"miss":"help",
                "thought",line,"choice",choice,"result",losses==1?"输了":"赢了","followed",!who.isEmpty(),
                "why",why,"quote",quote,"direction",who.isEmpty()?"own":avoid?"avoid":"choose",
                "source","白饭 · 第 "+ep+" 集"));
        }
    }

    static int delta(String k){return k.equals("help")?2:k.equals("miss")?-1:k.equals("lie")?-3:0;}
    static String clip(Object s){String x=(String)s;return x.codePointCount(0,x.length())>17?x.substring(0,x.offsetByCodePoints(0,16))+"…":x;}
    static String tone(int score){return score>=2?"愿意听":score>0?"慢慢改观":score<=-2?"先核实":score<0?"有点犹豫":"再看看";}
    static String reaction(Map<String,Object> e,int before,int after){
        String x=clip(e.get("choice")),why=clip(e.get("why")).replaceFirst("[，。！!]+$","");
        switch((String)e.get("kind")){
            case "help":return (before<0?"我改口。":"")+("亲记".equals(e.get("source"))?"上回"+x+"，"+why:"上回"+why)+"。"+(after>0?(before>0?"又被你说中了？下回还找你。":"行吧，下次先听你说。"):"这次算你帮了我，我再看看。");
            case "miss":return ("亲记".equals(e.get("source"))?"我听你的选了"+x+"，"+why:"我听你的，结果"+why)+"。"+(after>0?"之前你也帮过我，再给你一次机会。":"猜错一回嘛，下次我得自己瞄一眼。");
            case "rival":return "上回"+x+"，你赢了我。哼，我可记得，下一局换我来！";
            case "lie":return "那次"+x+"，"+why+"。这回你得先拿证据给我看。";
            default:return "那次"+x+"是我自己选的，"+why+"。这笔算我的。";
        }
    }
    Map<String,Object> view()throws IOException{
        Map<String,Object> cards=read(json(people)),nights=map(),history=read(json(events));
        for(Object v:cards.values()){Map<String,Object> c=obj(v);c.put("score",0);c.put("tone","初见");c.put("line","这回先听听你怎么说。");}
        List<Object> rows=new ArrayList<>(history.values());
        rows.sort(Comparator.comparing(e->(String)((Map<?,?>)e).get("day")));
        for(Object v:rows){
            Map<String,Object> e=obj(v);String key=str(e,"who"),kind=str(e,"kind");
            Map<String,Object> c=key.isEmpty()?null:obj(cards.get(key));
            if(c!=null&&!kind.equals("wait"))c.put("last",e.get("choice"));
            if(!e.containsKey("night"))continue;
            String night=str(e,"night");
            int pre=c==null?0:(int)num(c,"score"),post=Math.min(4,Math.max(-4,pre+delta(kind)));
            String line=reaction(e,pre,post);
            e.put("change",kind.equals("rival")?"想再战 · 不影响信任":kind.equals("own")?"自己选的 · 不牵连别人":tone(pre)+" → "+tone(post));
            e.put("line",line);
            if(c!=null&&!kind.equals("own")){
                c.put("score",post);c.put("tone",kind.equals("rival")?"想再战":tone(post));c.put("line",line);c.put("met",true);
            }
            nights.put(night,((Number)nights.getOrDefault(night,0)).intValue()+1);
        }
        return map("cards",cards,"events",history,"nights",nights,"today",today);
    }
    // Only an index into the current public mailbox is returned to the director.
    // -1 leaves the old decision untouched. 0 means decide without a tip.
    int pick(List<?> items)throws IOException{
        Map<String,Object> cards=obj(view().get("cards"));
        int best=-100,answer=0;boolean changed=false;
        for(Object v:items){
            Map<String,Object> h=obj(v);Object card=cards.get(personKey(h));Map<String,Object> p=card==null?null:obj(card);
            int s=p==null?0:(int)num(p,"score");if(s!=0)changed=true;
            int idx=(int)num(h,"index");require(idx>0&&idx<=20);
            if(s>best){best=s;answer=idx;}else if(s==best)answer=0;
        }
        return !changed?-1:best<0?0:answer;
    }
}