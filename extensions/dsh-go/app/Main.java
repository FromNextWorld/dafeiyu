package lab.fish326a;
import android.app.Activity;
import android.os.*;
import android.widget.*;
import android.webkit.*;
import android.view.*;
import android.graphics.Color;
import java.io.*;
import java.util.concurrent.*;
public final class Main extends Activity implements Fish.UI{
 volatile Fish fish;volatile boolean gone,front;
 WebView web;TextView status;Button pair;boolean showing;
 void send(String cmd){Fish f=fish;if(f!=null)f.command(cmd);}
 Button button(String s,LinearLayout row,Runnable action){
  Button b=new Button(this);b.setText(s);b.setTextSize(14);b.setOnClickListener(v->action.run());
  row.addView(b,new LinearLayout.LayoutParams(0,-2,1));return b;
 }
 protected void onCreate(Bundle b){
  super.onCreate(b);

  LinearLayout layout=new LinearLayout(this);layout.setOrientation(LinearLayout.VERTICAL);layout.setPadding(20,24,20,20);
  layout.setBackgroundColor(Color.rgb(242,248,255));
  status=new TextView(this);status.setText("326A  ·  正在加载 27 部件");status.setTextSize(16);status.setTextColor(Color.rgb(22,58,102));layout.addView(status);
  web=new WebView(this);layout.addView(web,new LinearLayout.LayoutParams(-1,0,1));
  LinearLayout row=new LinearLayout(this);layout.addView(row);
  button("问海水",row,()->send("question"));button("慢问",row,()->send("slow"));button("取消",row,()->send("stop"));
  LinearLayout foot=new LinearLayout(this);layout.addView(foot);
  pair=button("显示临时配对",foot,()->{
   if(fish==null)return;
   if(showing){event("ready");return;}
   getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);showing=true;status.setText(fish.pairing());pair.setText("隐藏配对");
   web.postDelayed(()->{if(showing)event("ready");},30000);
  });
  setContentView(layout);
  web.setLayerType(View.LAYER_TYPE_HARDWARE,null);web.setBackgroundColor(0);
  WebSettings s=web.getSettings();s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setJavaScriptEnabled(true);
  web.setWebViewClient(new WebViewClient(){
   public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return true;}
   public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r){
    String path=r.getUrl().getPath();
    if("https".equals(r.getUrl().getScheme())&&"fish.invalid".equals(r.getUrl().getAuthority())&&path.matches("/[a-zA-Z0-9._/-]+")&&!path.contains("..")){
     String mime=path.endsWith(".js")?"text/javascript":path.endsWith(".css")?"text/css":path.endsWith(".png")?"image/png":path.endsWith(".json")?"application/json":"text/html";
     try{return new WebResourceResponse(mime,"UTF-8",getAssets().open(path.substring(1)));}catch(IOException e){}
    }
    return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
   }
   public void onPageFinished(WebView w,String u){check(60);}
  });
  web.loadUrl("https://fish.invalid/index.html?dprCap=1");
 }
 public void event(String state){
  runOnUiThread(()->{
   if(gone)return;
   if(showing)web.postDelayed(()->{if(!showing&&!gone)getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);},400);showing=false;pair.setText("显示临时配对");
   String text;
   switch(state){
    case "bound":text="已连接，两分钟内可发起离线问答";break;
    case "question":case "slow":text="我问了，今天海水是什么颜色？";break;
    case "reply 海水是蓝色的。":text="收到离线回复，"+state.substring(6);break;
    case "drawn":text="已伸手，返回签名回执";break;
    case "cancelled":case "aborted":text="已取消";break;
    case "waiting":text="等待伸手，可从面板取消";break;
    case "foreground":text="已回前台，连接过期时请重新绑定";break;
    case "background":text="后台已暂停动作";break;
    case "stopping":text="已请求取消";break;
    case "busy":text="上一条仍在处理中";break;
    case "ready":text="27 部件已加载，请先在插件面板点连接";break;
    default:text="请检查配对并重新连接";
   }
   status.setText("326A  ·  "+text);
  });
 }
 void check(int left){
  if(gone||fish!=null)return;
  web.evaluateJavascript("(()=>{let c=window.dafeiyuLive2D?.probeCapabilities();return !!(c?.ok&&c.webgl2&&c.partsLoaded===27&&c.stencilBits>=8)})()",v->{
   if("true".equals(v))new Thread(()->{
    try(Fish f=new Fish(this)){fish=f;if(gone)return;f.active=front;event("ready");f.serve();}
    catch(Exception e){event("failed");}
   }).start();
   else if(left>0)web.postDelayed(()->check(left-1),250);
   else status.setText("停止，WebGL2 或 27 部件加载失败");
  });
 }
 public boolean tap()throws Exception{
  CompletableFuture<Boolean> done=new CompletableFuture<>();
  runOnUiThread(()->{
   if(gone||!front||done.isDone()){done.complete(false);return;}
   web.evaluateJavascript("(()=>{let f=dafeiyuLive2D,c=f.probeCapabilities();if(document.hidden||!c.ok||c.partsLoaded!==27)return false;let r=f.setPose({state:'tap',phase:0.64});setTimeout(()=>f.setPose({state:'idle',phase:null}),1300);return r.state==='tap'&&r.phase===0.64})()",v->done.complete("true".equals(v)));
  });
  try{return done.get(1800,TimeUnit.MILLISECONDS);}finally{done.cancel(false);}
 }
 protected void onStart(){super.onStart();front=true;send("resume");web.evaluateJavascript("window.dafeiyuLive2D?.setRenderingActive(true)",null);}
 protected void onStop(){front=false;send("pause");web.evaluateJavascript("window.dafeiyuLive2D?.setRenderingActive(false)",null);super.onStop();}
 protected void onDestroy(){gone=true;try{if(fish!=null)fish.close();}catch(Exception e){}web.destroy();super.onDestroy();}
}