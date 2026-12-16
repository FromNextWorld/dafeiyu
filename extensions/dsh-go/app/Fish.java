package lab.fish326a;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
public final class Fish implements Closeable{
 public interface UI {boolean tap() throws Exception;void event(String state);}
 static final java.nio.charset.Charset UTF=StandardCharsets.US_ASCII;
 final UI ui;
 final String key=nonce(16);
 final ServerSocket server;
 final Map<String,Long> seen=new HashMap<>();
 volatile String alias="",pending="",kind="";
 volatile boolean active=true,closed;
 volatile int generation;
 final String question=Base64.getUrlEncoder().withoutPadding().encodeToString("今天海水是什么颜色？".getBytes(StandardCharsets.UTF_8));
 long expires;
 public Fish(UI ui)throws Exception{
  this.ui=ui;server=new ServerSocket(0,6,InetAddress.getByName("127.0.0.1"));server.setSoTimeout(1000);
 }
 public String pairing(){return "{\"port\":"+server.getLocalPort()+",\"key\":\""+key+"\"}";}
 static String hex(byte[] bytes){StringBuilder b=new StringBuilder();for(byte x:bytes)b.append(String.format(Locale.ROOT,"%02x",x&255));return b.toString();}
 static String nonce(int n){byte[] a=new byte[n];new SecureRandom().nextBytes(a);return hex(a);}
 String mac(String s)throws Exception{
  Mac m=Mac.getInstance("HmacSHA256");m.init(new SecretKeySpec(key.getBytes(UTF),"HmacSHA256"));return hex(m.doFinal(s.getBytes(UTF)));
 }
 public synchronized void command(String cmd){
  if(cmd.equals("pause")||cmd.equals("resume")){
   generation++;active=cmd.equals("resume");if(!active&&!pending.isEmpty())kind="stop";ui.event(active?"foreground":"background");return;
  }
  if(!active||closed||alias.isEmpty()||System.currentTimeMillis()>expires){ui.event("unbound");return;}
  if(cmd.equals("stop")){
   if(!pending.isEmpty()){kind="stop";ui.event("stopping");}return;
  }
  if(!pending.isEmpty()){ui.event("busy");return;}
  if(!cmd.equals("question")&&!cmd.equals("slow"))return;
  kind=cmd;pending=nonce(8);ui.event(cmd);
 }
 synchronized String dispatch(String[] p){
  if(p[0].equals("bind")){
   if(!active||closed)return "paused";
   alias=p[1];pending="";kind="";expires=System.currentTimeMillis()+120000;ui.event("bound");return "ok";
  }
  if(!p[1].equals(alias)||System.currentTimeMillis()>expires||closed)return "busy";
  if(p[0].equals("poll"))return pending.isEmpty()?"idle":kind+"-"+pending+(kind.equals("stop")?"":":"+question);
  if(!p[2].equals(pending)||pending.isEmpty())return "busy";
  String result=p[0];
  if(result.startsWith("reply:")){
   String body=new String(Base64.getUrlDecoder().decode(result.substring(6)),StandardCharsets.UTF_8);
   if(!body.equals("海水是蓝色的。"))return "busy";
   result="reply "+body;
  }
  if(!active||kind.equals("stop"))result="cancelled";
  pending="";kind="";ui.event(result);return "ok";
 }
 void handle(Socket s)throws Exception{
  s.setSoTimeout(900);
  InputStream in=s.getInputStream();
  StringBuilder b=new StringBuilder();
  while(b.length()<230){int x=in.read();if(x<0)return;if(x==10)break;b.append((char)x);}
  String line=b.toString();
  if(!line.matches("(bind|tap|delay|poll|reply:[A-Za-z0-9_-]{1,80}|failed|cancelled) [0-9a-f]{16} (-|[0-9a-f]{16}) [0-9]{13} [0-9a-f]{24} [0-9a-f]{64}"))return;
  String msg=line.substring(0,line.lastIndexOf(' '));String[] p=line.split(" ");
  if(!MessageDigest.isEqual(mac(msg).getBytes(UTF),p[5].getBytes(UTF)))return;
  long now=System.currentTimeMillis();
  if(Math.abs(now-Long.parseLong(p[3]))>10000)return;
  seen.entrySet().removeIf(x->x.getValue()<now-22000);
  if(seen.size()>200||seen.put(p[4],now)!=null)return;
  String value;
  if(p[0].equals("tap")||p[0].equals("delay")){
   if(!p[1].equals(alias)||now>expires)return;
   int epoch=generation;
   if(p[0].equals("delay")){
    ui.event("waiting");s.setSoTimeout(2500);
    try{in.read();ui.event("aborted");return;}catch(SocketTimeoutException elapsed){}
   }
   if(closed||!active||generation!=epoch||!alias.equals(p[1])||System.currentTimeMillis()>expires)value="paused";
   else {boolean drawn=ui.tap();value=drawn?"ok":"paused";if(drawn)ui.event("drawn");}
  }else value=dispatch(p);
  String ack="ack "+msg+" "+value;
  s.getOutputStream().write((ack+"|"+mac(ack)+"\n").getBytes(UTF));
 }
 public void serve(){
  while(!closed){try(Socket s=server.accept()){handle(s);}catch(SocketTimeoutException e){}catch(Exception e){if(!closed)ui.event("socket-error");}}
 }
 public void close()throws IOException{closed=true;active=false;server.close();}
}