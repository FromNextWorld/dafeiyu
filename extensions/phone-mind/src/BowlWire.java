package org.fromnextworld.dafeiyu.offline;

import java.io.*;
import java.net.*;
import java.util.*;
import static org.fromnextworld.dafeiyu.offline.BowlJson.*;

/** No user-supplied endpoint, cookies, diagnostics or redirect handling. */
final class BowlWire {
    private static final String BASE="https://example.invalid/";
    enum Route{
        HEART("POST","heartbeat"),PULL("GET","mailbox/pending");
        final String method,path;
        Route(String method,String path){this.method=method;this.path=path;}
    }
    interface Gate{void check()throws IOException;}
    private final PhonePort port;
    private volatile boolean stopped;
    private volatile HttpURLConnection active;
    private final RunJournal journal;
    private volatile Thread disconnect;
    private volatile boolean cancelScheduled;
    BowlWire(PhonePort p,RunJournal j){port=p;journal=j;}
    boolean quiet(){
        Thread t=disconnect;
        return stopped&&cancelScheduled&&active==null&&(t==null||!t.isAlive());
    }
    void cancel(){
        stopped=true;
        HttpURLConnection c=active;
        try{
            if(c!=null){
                Thread t=new Thread(()->{
                    try{c.disconnect();}catch(RuntimeException ex){journal.fault();}
                },"318-disconnect");
                disconnect=t;t.start();
            }
        }catch(RuntimeException|OutOfMemoryError e){journal.fault();}
        finally{cancelScheduled=true;}
    }
    Map<String,Object> json(Route route,Map<String,Object> data,Gate gate)throws IOException{
        return success(call(route,data==null?null:bytes(data),gate));
    }
    static Map<String,Object> success(byte[] b)throws IOException{
        Map<String,Object> m=parse(b);require(Boolean.TRUE.equals(m.get("ok")));return m;
    }
    byte[] call(Route route,byte[] body,Gate gate)throws IOException{
        require((route==Route.HEART&&body!=null)||(route==Route.PULL&&body==null));
        require(!stopped&&!journal.halted());gate.check();
        HttpURLConnection c=(HttpURLConnection)new URL(BASE+route.path).openConnection(Proxy.NO_PROXY);
        active=c;
        try{
            require(journal.boundDevice().equals(port.deviceId()));
            c.setRequestProperty("X-Fishbowl-Device-Id",journal.boundDevice());
            c.setInstanceFollowRedirects(false);c.setUseCaches(false);
            c.setConnectTimeout(4500);c.setReadTimeout(5500);c.setRequestMethod(route.method);
            c.setRequestProperty("Cache-Control","no-store");c.setRequestProperty("Accept-Encoding","identity");
            if(body!=null){
                c.setDoOutput(true);c.setFixedLengthStreamingMode(body.length);
                c.setRequestProperty("Content-Type","application/json; charset=utf-8");
            }
            char[] cap=port.takeBearer();
            try{
                require(cap!=null&&cap.length>=16&&cap.length<=1024);
                for(char ch:cap)require(ch>32&&ch<127);
                c.setRequestProperty("Authorization","Bearer "+new String(cap));
            }finally{if(cap!=null)Arrays.fill(cap,'\0');}
            gate.check();require(!stopped&&!journal.halted());
            {
                Map<String,Object> intent=journal.prepare(route,body==null?new byte[0]:body);
                try{
                    c.setRequestProperty("X-Device-Operation",Base64.getEncoder().encodeToString(bytes(intent)));
                    gate.check();require(!stopped&&!journal.halted());
                }catch(IOException|RuntimeException unsent){
                    journal.definitelyUnsent();throw unsent;
                }
            }
            // Only an explicit veto before invoking connect can erase an intent.
            // Never infer non-delivery from an IOException raised by the transport.
            try{
                require(!stopped&&!journal.halted());
            }catch(IOException unsent){
                journal.definitelyUnsent();throw unsent;
            }
            try{journal.effects().execute("CONNECT/"+route.path,()->{c.connect();});}
            catch(EffectFence316.Denied veto){
                journal.definitelyUnsent();throw veto;
            }
            if(body!=null){
                final OutputStream[] sink=new OutputStream[1];
                journal.effects().execute("STREAM/"+route.path,()->sink[0]=c.getOutputStream());
                try(OutputStream out=sink[0]){
                    gate.check();require(!stopped&&!journal.halted());
                    journal.effects().execute("WRITE/"+route.path,()->{out.write(body);});
                }
            }
            final int[] responseCode=new int[1];
            journal.effects().execute("RESPONSE/"+route.path,()->responseCode[0]=c.getResponseCode());
            int code=responseCode[0];
            require(!stopped);
            require(code==200);
            ByteArrayOutputStream b=new ByteArrayOutputStream();
            journal.effects().execute("READ/"+route.path,()->{
                String content=c.getContentType();
                require(content!=null&&content.split(";",2)[0].equals("application/json"));
                int limit=2*1024*1024;
                require(c.getContentLength()<=limit);
                try(InputStream in=c.getInputStream()){
                    int n;byte[] block=new byte[8192];
                    while((n=in.read(block))!=-1){require(!stopped&&b.size()+n<=limit);b.write(block,0,n);}
                }
            });
            byte[] response=b.toByteArray();
            require(response.length>0&&(c.getContentLength()<0||c.getContentLength()==response.length));
            String signature=null;
            for(Map.Entry<String,List<String>> h:c.getHeaderFields().entrySet()){
                if(!"X-Device-Commit".equalsIgnoreCase(h.getKey()))continue;
                require(signature==null&&h.getValue()!=null&&h.getValue().size()==1);
                signature=h.getValue().get(0);require(signature!=null);
            }
            require(signature!=null&&signature.equals(c.getHeaderField("X-Device-Commit")));
            journal.verify(response,signature);
            return response;
        }catch(IOException|RuntimeException bad){throw new IOException("transport");}
        finally{
            try{c.disconnect();}catch(RuntimeException ex){journal.fault();throw new IOException("disconnect");}
            finally{active=null;}
        }
    }
}
