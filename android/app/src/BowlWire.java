package org.fromnextworld.dafeiyu.offline;

import java.io.*;
import java.net.*;
import java.util.*;
import static org.fromnextworld.dafeiyu.offline.BowlJson.*;

/** No user-supplied endpoint, cookies, diagnostics or redirect handling. */
final class BowlWire {
    private static final String BASE="https://example.invalid/";
    enum Route{
        HEART("POST","heartbeat"),PULL("GET","mailbox/pending"),ECHO("POST","mailbox/reply"),
        PUT("PUT","backup"),LATEST("GET","backup/latest");
        final String method,path;
        Route(String method,String path){this.method=method;this.path=path;}
    }
    interface Gate{void check()throws IOException;}
    private final PhonePort port;
    private volatile boolean stopped;
    private volatile HttpURLConnection active;
    BowlWire(PhonePort p){port=p;}
    void cancel(){
        stopped=true;
        HttpURLConnection c=active;
        if(c!=null)new Thread(c::disconnect,"317-stop").start();
    }
    Map<String,Object> json(Route route,Map<String,Object> data,Gate gate)throws IOException{
        return success(call(route,data==null?null:bytes(data),gate));
    }
    static Map<String,Object> success(byte[] b)throws IOException{
        Map<String,Object> m=parse(b);require(Boolean.TRUE.equals(m.get("ok")));return m;
    }
    byte[] call(Route route,byte[] body,Gate gate)throws IOException{
        require(!stopped);gate.check();
        HttpURLConnection c=(HttpURLConnection)new URL(BASE+route.path).openConnection(Proxy.NO_PROXY);
        active=c;
        try{
            c.setInstanceFollowRedirects(false);c.setUseCaches(false);
            c.setConnectTimeout(4500);c.setReadTimeout(5500);c.setRequestMethod(route.method);
            c.setRequestProperty("Cache-Control","no-store");c.setRequestProperty("Accept-Encoding","identity");
            if(body!=null){
                c.setDoOutput(true);c.setFixedLengthStreamingMode(body.length);
                c.setRequestProperty("Content-Type",route==Route.PUT?"application/octet-stream":"application/json; charset=utf-8");
                if(route==Route.PUT)c.setRequestProperty("X-Backup-Sha256",PhoneMind.hash(body));
            }
            char[] cap=port.takeBearer();
            try{
                require(cap!=null&&cap.length>=16&&cap.length<=1024);
                for(char ch:cap)require(ch>32&&ch<127);
                c.setRequestProperty("Authorization","Bearer "+new String(cap));
            }finally{if(cap!=null)Arrays.fill(cap,'\0');}
            gate.check();require(!stopped);c.connect();
            if(body!=null){
                try(OutputStream out=c.getOutputStream()){
                    gate.check();require(!stopped);out.write(body);
                }
            }
            int code=c.getResponseCode();
            require(!stopped);
            if(route==Route.LATEST&&code==404)return null;
            require(code==200);
            String content=c.getContentType();boolean vault=route==Route.LATEST;
            require(content!=null&&content.split(";",2)[0].equals(vault?"application/octet-stream":"application/json"));
            int limit=vault?PhoneMind.LIMIT:2*1024*1024;
            require(c.getContentLength()<=limit);
            ByteArrayOutputStream b=new ByteArrayOutputStream();
            try(InputStream in=c.getInputStream()){
                int n;byte[] block=new byte[8192];
                while((n=in.read(block))!=-1){require(!stopped&&b.size()+n<=limit);b.write(block,0,n);}
            }
            byte[] response=b.toByteArray();
            require(response.length>0&&(c.getContentLength()<0||c.getContentLength()==response.length));
            if(vault)require(PhoneMind.hash(response).equals(c.getHeaderField("X-Backup-Sha256")));
            return response;
        }catch(IOException|RuntimeException bad){throw new IOException("transport");}
        finally{active=null;c.disconnect();}
    }
}
