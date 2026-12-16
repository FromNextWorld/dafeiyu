package org.fromnextworld.dafeiyu.offline;

import android.app.*;
import android.content.*;
import android.graphics.Color;

import android.media.AudioManager;
import android.os.*;
import android.view.*;
import android.widget.*;
import java.io.*;
import java.util.concurrent.*;

/** An explicit, non-exported foreground session. No device discovery before a tap.
 * The app studio never obtains the foreground content of another application. */
public final class RiceStudio extends Activity {
    private final Handler ui=new Handler(Looper.getMainLooper());
    private final ExecutorService io=Executors.newSingleThreadExecutor();
    private FrameLayout page;
    private TextView status;
    private RiceLayer stage;
    private PetSeat seat;
    private PetScene local;
    private PetService service;
    private RicePipe pipe;
    static final String REPLAY="org.fromnextworld.dafeiyu.offline.REPLAY";
    private boolean entered,replay;
    private boolean active,resumed,granted;
    private int generation;
    private long expires,nextPing,due;
    private boolean pendingPing;
    private int dp(int v){return Math.round(getResources().getDisplayMetrics().density*v);}
    private TextView text(String s,int size,int fg){
        TextView v=new TextView(this);v.setText(s);v.setTextSize(size);v.setTextColor(fg);
        v.setLineSpacing(dp(3),1);v.setPadding(dp(12),dp(6),dp(12),dp(6));return v;
    }
    private Button button(String s,Runnable action){
        Button v=new Button(this);v.setAllCaps(false);v.setTextSize(17);v.setText(s);
        v.setFilterTouchesWhenObscured(true);v.setTextColor(Color.WHITE);v.setBackgroundColor(0xff166574);
        v.setOnClickListener(x->{if(resumed&&hasWindowFocus())action.run();});
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);lp.setMargins(dp(14),dp(7),dp(14),dp(7));v.setLayoutParams(lp);return v;
    }
    private LinearLayout top(String title,String detail){
        page.removeAllViews();
        ScrollView scroll=new ScrollView(this);
        LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(box);page.addView(scroll);
        box.addView(text("希希  /  三碗白饭",16,0xff876349));
        box.addView(text(title,25,0xff164e62));
        status=text(detail,16,0xff394761);box.addView(status);
        return box;
    }
    private void menu(String message){
        top("📬 希希的评论纸条箱",message).addView(button("返回首页",this::finish));
    }
    private boolean safe(){
        if(replay)return resumed&&!isFinishing()&&!isDestroyed()&&!isInMultiWindowMode()&&!isInPictureInPictureMode();
        SharedPreferences prefs=getSharedPreferences("pet",MODE_PRIVATE);

        AudioManager am=getSystemService(AudioManager.class);
        KeyguardManager k=getSystemService(KeyguardManager.class);
        return resumed&&!isFinishing()&&!isDestroyed()&&!isInMultiWindowMode()&&!isInPictureInPictureMode()&&
            k!=null&&!k.isKeyguardLocked()&&!k.isDeviceLocked()&&getSystemService(PowerManager.class).isInteractive()&&
            am!=null&&am.getRingerMode()==AudioManager.RINGER_MODE_NORMAL&&
            am.getStreamVolume(AudioManager.STREAM_MUSIC)>0&&!prefs.getBoolean("quiet",false)&&
            service!=null&&service==PetService.connected()&&service.studioReady();
    }
    private boolean begin(){
        if(active)return false;
        if(replay){active=safe();return active;}
        service=PetService.connected();
        if(service==null||!service.studioReady()){
            service=null;menu("请先在桌面唤起日常希希。需要原来的桌宠、音量和空闲状态才能入席。");return false;
        }
        if(!safe()||!service.beginStudio()){service=null;menu("当前不能开拍，请检查音量、静音、接手或日常服务。");return false;}
        active=true;expires=SystemClock.elapsedRealtime()+1800000;ui.post(watch);return true;
    }
    private final Runnable watch=new Runnable(){
        public void run(){
            if(!active)return;
            if(!safe()||(pipe==null&&SystemClock.elapsedRealtime()>=expires)||(pipe!=null&&(!pipe.valid()||UsbBoundary.read(RiceStudio.this)!=0))){
                reset("已暂停并收回本次授权。");return;
            }
            if(pipe==null&&!replay)connect();
            if(pipe!=null&&granted&&stage!=null){
                long t=SystemClock.elapsedRealtime();
                if(pendingPing&&t>=due){reset("连接无响应，已停播。");return;}
                if(!pendingPing&&t>=nextPing){
                    RicePipe p=pipe;int g=generation;pendingPing=true;due=t+4500;
                    io.execute(()->{
                        try{
                            if(!"\"ready\"".equals(p.exchange("{\"path\":\"keep\",\"body\":null}")))throw new IOException();
                            ui.post(()->{if(g==generation){pendingPing=false;nextPing=SystemClock.elapsedRealtime()+1600;}});
                        }catch(Exception e){ui.post(()->{if(g==generation)reset("连接已关闭。");});}
                    });
                }
            }
            ui.postDelayed(this,400);
        }
    };
    private void connect(){
        if(!RiceInvite.offered()||UsbBoundary.read(this)!=0||(pipe=RiceInvite.take())==null)return;
        final int g=generation;
        RicePipe p=pipe;
        menu("正在收信……");
        io.execute(()->{
            try{
                if(!("\""+p.source+"\"").equals(p.exchange("{\"path\":\"bind\",\"body\":null}")))throw new IOException();
                ui.post(()->{
                    if(g!=generation)return;
                    if(!safe()||!p.valid()||UsbBoundary.read(this)!=0){reset("当前连接已失效");return;}
                    granted=true;showStage();
                });
            }catch(Exception denied){ui.post(()->{if(g==generation)reset("电脑未确认本次来源，请重新开启。");});}
        });
    }
    private void showStage(){
        if(!safe()||(!replay&&(!granted||pipe==null||!pipe.valid()||UsbBoundary.read(this)!=0))){reset("连接失效，请重新打开信箱。");return;}
        int g=generation;
        page.post(()->{
            if(g!=generation)return;
            if(page.getWidth()<=0||page.getHeight()<page.getWidth()*1.42){reset("请竖屏打开信箱。");return;}
            try{
                page.removeAllViews();
                seat=new PetSeat(page,PetSeat.TABLE,()->{if(g==generation)reset("日常桌宠离开了，已停拍。");});
                if(replay){
                local=OfflineSeat.create(this,page,PetSeat.TABLE,actor->{
                    if(g!=generation||!active)return;
                    stage=new RiceLayer(actor.diningView(),null,()->{if(g==generation){reset("");finish();}});
                    stage.start();
                },()->reset("WebGL2 无法加载"));
                return;
            }
            PetScene actor=service.lend(seat);
                if(actor==null){reset("原桌宠暂时无法入席，请先回桌面查看。");return;}
                stage=new RiceLayer(actor.diningView(),pipe,()->{if(g==generation){reset("");finish();}});
                stage.start();
            }catch(RuntimeException bad){reset("本机无法打开舞台。");}
        });
    }
    private void reset(String msg){
        generation++;active=false;pendingPing=false;nextPing=0;granted=false;ui.removeCallbacks(watch);
        if(stage!=null){stage.dispose();stage=null;}
        if(local!=null){OfflineSeat.release(local);local=null;}
        if(service!=null&&seat!=null)service.returnSeat(seat);
        seat=null;
        if(pipe!=null){pipe.close();pipe=null;}
        if(service!=null){service.endStudio();service=null;}
        if(!isFinishing()&&!isDestroyed())menu(msg);
    }
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        getWindow().setStatusBarColor(0xff165568);
        getWindow().setNavigationBarColor(0xff165568);
        page=new FrameLayout(this);page.setBackgroundColor(0xfffff8ea);setContentView(page);
        replay=true;
        menu("正在准备本地合成音演示…");
    }
    @Override protected void onResume(){super.onResume();resumed=true;}
    @Override public void onWindowFocusChanged(boolean focus){
        super.onWindowFocusChanged(focus);
        if(!focus&&active)reset("失去前台焦点，已停拍。");
        if(focus&&resumed&&!entered){
            entered=true;
            page.post(()->{if(resumed&&hasWindowFocus()&&begin()&&replay)showStage();});
        }
    }
    @Override protected void onPause(){resumed=false;if(active)reset("离开应用，已停拍。");super.onPause();}
    @Override protected void onDestroy(){if(active)reset("");io.shutdownNow();super.onDestroy();}
}
