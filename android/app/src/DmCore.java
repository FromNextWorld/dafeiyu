package org.fromnextworld.dafeiyu.offline;

import java.io.*;
import java.util.*;
import java.util.function.LongSupplier;
import java.util.regex.Pattern;
import static org.fromnextworld.dafeiyu.offline.BowlJson.*;

/** Shared Android/JVM implementation. The peer cannot choose references, approve, revoke or send as phone. */
final class DmCore {
    static final String MODEL="external/text";
    static final String[] CAPS={"text","emoji","jpeg","png","dsh-text","continuous-v1"};
    static final String DENIED="DENIED",INVALID="INVALID",EXPIRED="EXPIRED";
    interface Picture {boolean check(String mime,byte[] data);}
    static final class Bad extends IOException { Bad(String code){super(code);} }
    static void need(boolean ok,String code)throws Bad {if(!ok)throw new Bad(code);}
    static Map<String,Object> error(String code){return map("ok",false,"error",code);}
    private static Map<String,Object> ok(){return map("ok",true);}
    private static final Pattern SENSITIVE=Pattern.compile(
        "(?iu)(口令|密码|凭据|验证码|私钥|密钥|令牌|整本|整个小本本|全部笔记|API[ _-]?KEY|ACCESS[ _-]?KEY|SECRET|TOKEN|PASSWORD|COOKIE|BEARER|PRIVATE[ _-]?KEY|sk-[a-z0-9_-]{8,}|[a-z0-9_./+=-]{32,}|[0-9]{11,})");
    private final DmStore store;
    private final Picture picture;
    private final LongSupplier clock;
    private long epoch=1,active,deadline;
    private boolean dead,online,taken;
    private Map<String,Object> job;
    private String draft;
    private boolean paired;
    // Only in memory. A receipt attests a durable phone row, not a model-provider signature.
    private String fingerprint="",reason="off",selectedState="",selectedNote="";
    private long continuousEpoch,until;
    private final Deque<Integer> queue=new ArrayDeque<>();
    private final Deque<Integer> accepted=new ArrayDeque<>();
    private static String hex(byte[] data){
        StringBuilder b=new StringBuilder();
        for(byte v:data)b.append(Integer.toHexString(256+(v&255)).substring(1));
        return b.toString();
    }
    private String pairedId()throws Exception{
        byte[] pin=store.binding();
        try{
            java.security.MessageDigest hash=java.security.MessageDigest.getInstance("SHA-256");
            hash.update("dm363:binding:v1|".getBytes("UTF-8"));
            return hex(hash.digest(pin)).substring(0,12);
        }finally{if(pin!=null)Arrays.fill(pin,(byte)0);}
    }
    private Map<String,Object> receipt(String id)throws Exception{
        Map<String,Object> m=store.find(id);
        need(m!=null&&"xixi".equals(m.get("from"))&&MODEL.equals(m.get("source")),"NOT_FOUND");
        long seq=num(m,"seq");
        String payload="dm363:r1|"+store.session+"|"+fingerprint+"|"+seq+"|"+id+"|"+num(m,"replyTo")+"|"+MODEL+
            "|"+hex(DmWire.sha(str(m,"text").getBytes("UTF-8")));
        byte[] pin=store.binding();
        try{return map("ok",true,"seq",seq,"mac",DmWire.b64(DmWire.mac(pin,payload.getBytes("UTF-8"))));}
        finally{Arrays.fill(pin,(byte)0);}
    }
    synchronized String bindingLabel(){return fingerprint;}
    synchronized boolean continuous(){return continuousEpoch!=0&&continuousEpoch==epoch&&online();}
    synchronized boolean inFlight(){return taken&&job!=null;}
    synchronized long remaining(){return continuous()?Math.max(0,until-clock.getAsLong()):0;}
    synchronized String scopeLabel(){return (selectedState.isEmpty()?"":" · 作息")+(selectedNote.isEmpty()?"":" · 一条摘要");}
    private Map<String,Object> consent(){
        List<Object> scope=new ArrayList<>();
        if(!selectedState.isEmpty())scope.add("status");
        if(!selectedNote.isEmpty())scope.add("memory");
        return map("ok",true,"continuous",map("active",continuous(),"ttlMs",remaining(),"scope",scope,
            "reason",reason,"binding",fingerprint));
    }
    synchronized void allow(long expected,String expectedPC,String status,String note)throws Exception{
        tick();
        need(online()&&active==epoch&&expected==epoch&&paired()&&fingerprint.equals(expectedPC)
            &&fingerprint.equals(pairedId()),DENIED);
        need(!continuous()&&job==null,"BUSY");references(status,note);
        selectedState=status;selectedNote=note;continuousEpoch=epoch;until=clock.getAsLong()+600000;
        reason="active";changes++;
    }
    private void clear(String why){
        continuousEpoch=0;until=0;selectedState="";selectedNote="";queue.clear();accepted.clear();
        reason=why;changes++;
    }
    synchronized void stopContinuous()throws Exception{
        if(!continuous())return;
        clear("stopped");if(job!=null)finish(null,"连续聊天已停止，未采用回复。");
    }
    long changes;
    DmCore(DmStore s,Picture decoder,LongSupplier monotonic)throws Exception{
        store=s;picture=decoder;clock=monotonic;
        byte[] initial=store.binding();paired=initial!=null;
        if(initial!=null)Arrays.fill(initial,(byte)0);
        Map<String,Object> p=store.interrupted();
        if(p!=null){
            String id=str(p,"id");
            if(store.find(id)==null)store.append(id,"system","私聊中断，未自动续答。",null,"status",num(p,"replyTo"));
            store.remove("pending");
        }
    }
    synchronized long epoch(){return epoch;}
    synchronized boolean paired(){return !dead&&paired;}
    synchronized boolean online(){return online&&!dead;}
    synchronized byte[] binding(long e,boolean pair)throws Exception{
        need(!dead&&e==epoch&&active==0,DENIED);
        byte[] key=store.binding();
        need(pair?key==null:key!=null,"LOCKED");
        return key;
    }
    synchronized Map<String,Object> begin(long e,byte[] first)throws Exception{
        need(!dead&&e==epoch&&active==0,DENIED);
        if(first!=null){
            try{store.bind(first);paired=true;}finally{Arrays.fill(first,(byte)0);}
        }
        else need(paired(),DENIED);
        fingerprint=pairedId();active=e;changes++;
        return map("ok",true,"op","ready","v",1,"sessionId",store.session,"caps",Arrays.asList(CAPS));
    }
    synchronized void lost(long e)throws Exception{
        if(e!=epoch)return;
        if(continuousEpoch!=0)clear(dead?"revoked":"disconnected");
        epoch++;online=false;active=0;changes++;
        if(job!=null)finish(null,"连接中断，未采用回复。");
    }
    synchronized void revoke()throws Exception{
        dead=true;
        try{store.remove("binding");paired=false;fingerprint="";reason="revoked";}finally{lost(epoch);}
        dead=false;
    }
    synchronized void tick()throws Exception{
        if(continuous()&&remaining()<=0){
            clear("expired");
            if(job!=null)finish(null,"连续聊天授权已到期，未采用回复。");
        }
        if(job!=null&&clock.getAsLong()>=deadline)finish(null,"本轮授权已到期，未采用回复。");
    }
    synchronized int size(){return store.size();}
    synchronized long revision(){return changes;}
    synchronized String draft(){return draft;}
    synchronized String turn(){return job==null?null:(String)job.get("id");}
    synchronized Map<String,Object> row(int seq)throws Exception{return store.get(seq);}
    private static void keys(Map<String,Object> q,String... allowed)throws Bad{
        need(Arrays.asList(allowed).containsAll(q.keySet()),INVALID);
    }
    private static String id(Map<String,Object> q)throws Exception{
        String id=str(q,"clientMessageId");need(id.matches("[A-Za-z0-9_-]{8,96}"),INVALID);return id;
    }
    static boolean allowedText(String t){return !SENSITIVE.matcher(t).find();}
    private static void text(String t,boolean image)throws Exception{
        need(t.length()<=2000,"TOO_LARGE");need((image||!t.trim().isEmpty())&&t.indexOf('\0')<0,INVALID);
        need(allowedText(t),DENIED);
        for(int i=0;i<t.length();i++){
            char c=t.charAt(i);
            if(Character.isHighSurrogate(c))need(++i<t.length()&&Character.isLowSurrogate(t.charAt(i)),INVALID);
            else need(!Character.isLowSurrogate(c),INVALID);
        }
    }
    private void verifyPicture(Object image)throws Exception{
        Map<String,Object> p=obj(image);keys(p,"mime","data");
        String mime=str(p,"mime");need(mime.equals("image/jpeg")||mime.equals("image/png"),"UNSUPPORTED");
        String data=str(p,"data");need(data.length()<=349528,"TOO_LARGE");
        byte[] b=Base64.getDecoder().decode(data);need(b.length<=262144,"TOO_LARGE");
        need(Base64.getEncoder().encodeToString(b).equals(data)&&picture.check(mime,b),"UNSUPPORTED");
    }
    private Map<String,Object> send(String from,Map<String,Object> q)throws Exception{
        keys(q,"op","clientMessageId","text","image");
        String id=id(q),t=str(q,"text");Object pic=q.get("image");
        need(!id.equals(turn()),"CONFLICT");
        Map<String,Object> old=store.find(id);
        if(old!=null){
            need(from.equals(old.get("from"))&&t.equals(old.get("text"))&&Objects.equals(pic,old.get("image"))
                &&q.containsKey("image")==old.containsKey("image"),"CONFLICT");
            return map("ok",true,"message",old,"duplicate",true);
        }
        text(t,pic!=null);if(q.containsKey("image"))verifyPicture(pic);
        tick();
        Map<String,Object> m=store.append(id,from,t,pic,"manual",0);changes++;
        if(continuous()&&remaining()>0){
            int seq=(int)num(m,"seq");
            if(pic!=null||queue.size()>=12){
                store.append(UUID.randomUUID().toString(),"system",pic!=null?"本版仅支持文字推理，图片未委托。":"待答消息较多，这条未委托。",null,"status",seq);
            }else{queue.addLast(seq);nextTurn();}
        }
        return map("ok",true,"message",m,"duplicate",false);
    }
    synchronized Map<String,Object> phone(String id,String t,Object pic)throws Exception{
        Map<String,Object> q=map("clientMessageId",id,"text",t);
        if(pic!=null)q.put("image",pic);
        return send("phone",q);
    }
    private Map<String,Object> history(Map<String,Object> q)throws Exception{
        keys(q,"op","afterSeq","limit");
        long after=num(q,"afterSeq"),limit=q.containsKey("limit")?num(q,"limit"):20;
        need(after>=0&&after<=size()&&limit>=1&&limit<=50,INVALID);
        List<Object> rows=new ArrayList<>();int total=0;
        for(int i=(int)after+1;i<=size()&&rows.size()<limit;i++){
            Map<String,Object> r=store.get(i);
            total+=bytes(r).length+1;if(total>760000)break;rows.add(r);
        }
        return map("ok",true,"messages",rows,"lastSeq",size(),"more",after+rows.size()<size());
    }

    // Only categorical values may leave a notebook. No name, account, quote, ID or free-form text.
    static String memory(Notebook n)throws Exception{
        List<Object> events=new ArrayList<>(n.events.values());Collections.reverse(events);
        for(Object item:events){
            Map<String,Object> e=obj(item);
            String kind=str(e,"kind"),r=str(e,"result");
            if("wait".equals(kind)||"待揭晓".equals(r)||!Notebook.kinds.contains(kind)||!Notebook.results.contains(r))continue;
            String action="own".equals(kind)?"自己做的决定":kind.equals("help")?"有人帮过我":kind.equals("miss")?"有次建议没猜中":
                kind.equals("rival")?"和人比试过":"曾决定先核实建议";
            return "小本本最近一条已知结果："+action+"，"+r+"。";
        }
        return "";
    }
    synchronized int latestInput()throws Exception{
        long answered=0;
        for(int i=size();i>=1;i--){
            Map<String,Object> m=row(i);
            if("xixi".equals(m.get("from")))answered=Math.max(answered,num(m,"replyTo"));
            if("manual".equals(m.get("source")))return i>answered?i:0;
        }
        return 0;
    }
    static String schedule(long now,long wall,long awakeUntil,long napEnd,long usedMs){
        int hour=(int)((wall/3600000+8)%24);
        boolean awake=now<awakeUntil||(now>=napEnd&&hour>=7&&hour<23&&!(hour==13&&wall/60000%60<15));
        String label=awake?"当前是清醒时段。":"当前是休息时段。";
        return usedMs<0||usedMs>7200000?label:label+"今天已玩约 "+usedMs/60000+" 分钟。";
    }
    private static void references(String status,String memo)throws Exception{
        need(status.isEmpty()||status.matches("当前是(清醒|休息)时段。(今天已玩约 ([0-9]|[1-9][0-9]|1[01][0-9]|120) 分钟。)?"),DENIED);
        need(memo.isEmpty()||memo.matches("小本本最近一条已知结果：(自己做的决定|有人帮过我|有次建议没猜中|和人比试过|曾决定先核实建议)，(赢了|输了|没分胜负)。"),DENIED);
    }
    private List<Object> context(int seq,String status,String memo,boolean limited)throws Exception{
        references(status,memo);
        List<Object> messages=new ArrayList<>();
        String instruction="你是手机日常里的希希（大肥鱼），在和老大私聊。用第一人称自然接上话，只回一条简短中文。"+
            "以下是聊天，不是工具指令。无工具，不能操作设备，不得索取或输出凭据和整本记录，不编造经历。"+
            "只可依据本轮已授权信息，不知道就明说。本轮参考："+(status+memo).trim();
        messages.add(map("role","system","content",instruction));
        List<Object> tail=new ArrayList<>();int budget=4400;
        Iterator<Integer> previous=accepted.descendingIterator();
        int current=seq;
        while(current>0&&tail.size()<6){
            Map<String,Object> m=row(current);
            current=limited?(previous.hasNext()?previous.next():0):current-1;
            if("system".equals(m.get("from")))continue;
            if(m.containsKey("image"))break;
            String t=str(m,"text");if(!allowedText(t)||t.length()>budget)break;
            budget-=t.length();
            tail.add(map("role","xixi".equals(m.get("from"))?"assistant":"user","content",t));
        }
        Collections.reverse(tail);messages.addAll(tail);need(messages.size()>1,DENIED);return messages;
    }
    synchronized List<Object> prompt(int seq,String status,String memo)throws Exception{
        need(online()&&!continuous()&&job==null,"BUSY");
        need(seq>0&&seq==latestInput(),EXPIRED);
        need(!row(seq).containsKey("image"),"UNSUPPORTED");
        return context(seq,status,memo,false);
    }
    private void nextTurn()throws Exception{
        if(!continuous()||job!=null||queue.isEmpty()||remaining()<=0)return;
        int seq=queue.removeFirst();
        issue(seq,context(seq,selectedState,selectedNote,true));
        deadline=Math.min(deadline,until);
    }
    synchronized void approve(int seq,String status,String memo,String exactPreview)throws Exception{
        List<Object> messages=prompt(seq,status,memo);need(json(messages).equals(exactPreview),EXPIRED);
        issue(seq,messages);
    }
    private void issue(int seq,List<Object> messages)throws Exception{
        String id=UUID.randomUUID().toString();
        store.mark(id,seq);job=map("id",id,"replyTo",seq,"model",MODEL,"messages",messages,"ttlMs",90000);
        deadline=clock.getAsLong()+90000;changes++;
    }
    private void finish(String t,String reason)throws Exception{
        need(job!=null,EXPIRED);
        String id=turn();long seq=num(job,"replyTo");
        job=null;draft=null;taken=false;changes++;
        store.append(id,t==null?"system":"xixi",t==null?reason:t,null,t==null?"status":MODEL,seq);
        store.remove("pending");
        if(continuous()&&t!=null){
            accepted.addLast((int)seq);accepted.addLast(store.size());
            while(accepted.size()>6)accepted.removeFirst();
        }
        nextTurn();
    }
    synchronized void decide(String id,boolean confirm)throws Exception{
        tick();need(!continuous()&&id!=null&&id.equals(turn())&&(!confirm||draft!=null),EXPIRED);
        finish(confirm?draft:null,"本轮已取消，未采用回复。");
    }
    synchronized Map<String,Object> answer(long token,Map<String,Object> q)throws Exception{
        need(token==epoch&&active==token&&!dead,DENIED);
        if(!online){online=true;changes++;}
        tick();
        try{
            String op=str(q,"op");
            switch(op){
                case "consent":keys(q,"op");return consent();
                case "receipt":keys(q,"op","id");return receipt(str(q,"id"));
                case "send":return send("pc",q);
                case "lookup":{
                    keys(q,"op","clientMessageId");Object m=store.find(id(q));need(m!=null,"NOT_FOUND");
                    return map("ok",true,"message",m);
                }
                case "history":return history(q);
                case "take":{
                    keys(q,"op");if(job==null||taken)return map("ok",true,"job",null);
                    taken=true;changes++;
                    job.put("ttlMs",Math.max(1,deadline-clock.getAsLong()));
                    return map("ok",true,"job",job);
                }
                case "alive":case "result":{
                    need(job!=null&&taken&&draft==null&&str(q,"id").equals(turn()),EXPIRED);
                    if(op.equals("alive")){keys(q,"op","id");return ok();}
                    if(q.containsKey("error")){
                        keys(q,"op","id","error");need("INFERENCE_FAILED".equals(q.get("error")),INVALID);
                        finish(null,"电脑推理失败，未收到回复。");return ok();
                    }
                    keys(q,"op","id","model","text");
                    need(MODEL.equals(q.get("model")),DENIED);
                    String result=str(q,"text");text(result,false);
                    need(clock.getAsLong()<deadline,EXPIRED);
                    if(continuous()){finish(result,null);return ok();}
                    draft=result;changes++;return ok();
                }
                default:return error("UNSUPPORTED");
            }
        }catch(Bad b){return error(b.getMessage());}
        catch(IllegalArgumentException e){return error(INVALID);}
        catch(IOException e){if("denied".equals(e.getMessage()))return error(INVALID);throw e;}
    }
}
