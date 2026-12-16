package org.fromnextworld.dafeiyu.offline;

import android.app.AlertDialog;
import android.app.KeyguardManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.os.PowerManager;
import android.os.SystemClock;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

// Only reachable from the four home controls. The ordinary launch has no consent side effects.
final class XhsHome {
    private final PetActivity host;
    private final XhsVisit trip=XhsVisit.last;
    private final TextView receipt;
    private final Button stop;
    private String notice="";
    private long previous=-1;
    private boolean launched;
    private static final String PKG=PublicPlayback.XHS;
    XhsHome(PetActivity activity,LinearLayout page){
        host=activity;
        Button open=host.button("打开小红书",0xff9a3255,0xffffffff);
        open.setFilterTouchesWhenObscured(true);
        open.setOnClickListener(v->launch(false));
        LinearLayout.LayoutParams primary=host.row(50);
        primary.topMargin=host.dp(10);
        page.addView(open,primary);
        receipt=host.text("",14,0xff414c69);
        receipt.setPadding(0,host.dp(6),0,host.dp(4));page.addView(receipt);
        LinearLayout bar=new LinearLayout(host);bar.setOrientation(LinearLayout.HORIZONTAL);
        Button start=action(bar,"发起自检",0);
        Button show=action(bar,"查看结果",6);
        stop=action(bar,"停止自检",6);
        start.setOnClickListener(v->confirm());
        show.setOnClickListener(v->read());
        stop.setOnClickListener(v->stopProbe());
        page.addView(bar,new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.WRAP_CONTENT));
        update();
    }
    private Button action(LinearLayout bar,String label,int gap){
        Button b=host.button(label,0xffe6ecfc,0xff354b78);
        b.setFilterTouchesWhenObscured(true);b.setTextSize(14);b.setPadding(host.dp(2),0,host.dp(2),0);
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(0,ViewGroup.LayoutParams.WRAP_CONTENT,1f);
        p.leftMargin=host.dp(gap);bar.addView(b,p);return b;
    }
    void returned(){
        // A recreated home must also close the previous observation.
        trip.finish("已返回大肥鱼");launched=false;notice="";
        update();
    }
    void left(){if(launched)trip.departed(SystemClock.uptimeMillis());}
    void update(){
        PetService service=PetService.connected();
        boolean busy=service!=null && service.xhsProbe();
        if(stop.isEnabled()!=busy)stop.setEnabled(busy);
        String info=trip.message(SystemClock.uptimeMillis());
        String line=notice.isEmpty()?info:notice+"\n上次记录 · "+info;
        if(!line.equals(lastLine)){receipt.setText(line);lastLine=line;}
    }
    private String lastLine;
    private void say(String s){notice=s;update();}
    private void confirm(){
        new AlertDialog.Builder(host).setTitle("发起小红书本机自检")
            .setMessage("将打开小红书。仅在本人核定的公开视频详情页，按住蓝条约 1 秒再松开确认。静置 5 秒，只检查播放器结构和进度。触碰、离页或遮挡即停，不读取正文、录屏或代滑。结果留在本机内存，新自检会替换上次结果。")
            .setNegativeButton("取消",null)
            .setPositiveButton("发起并打开",(d,k)->launch(true)).show()
            .getButton(AlertDialog.BUTTON_POSITIVE).setFilterTouchesWhenObscured(true);
    }
    private void read(){
        PetService p=PetService.connected();
        String summary=p==null?"服务未连接，无法查看内存摘要。":p.xhsProbe()?"本次自检尚未结束。":p.localReport();
        new AlertDialog.Builder(host).setTitle("打开记录与最近一次本机自检")
            .setMessage(trip.message(SystemClock.uptimeMillis())+"\n\n"+summary)
            .setPositiveButton("好",null).show();
    }
    private void stopProbe(){
        PetService p=PetService.connected();
        if(p==null || !p.xhsProbe()){say("没有进行中的小红书自检。");return;}
        p.stopXhsProbe();trip.finish("自检已停止");say("已停止本次小红书自检。");
    }
    private static boolean eligible(PackageManager pm,ActivityInfo item,int uid){
        if(item==null || !item.exported || item.name==null || item.name.isEmpty() ||
                !PKG.equals(item.packageName) || item.applicationInfo==null ||
                !item.applicationInfo.enabled || item.applicationInfo.uid!=uid ||
                !PKG.equals(item.applicationInfo.packageName))return false;
        int setting=pm.getComponentEnabledSetting(new ComponentName(PKG,item.name));
        return setting==PackageManager.COMPONENT_ENABLED_STATE_ENABLED ||
            (setting==PackageManager.COMPONENT_ENABLED_STATE_DEFAULT && item.enabled);
    }
    private static String destination(ActivityInfo item){
        return item.targetActivity==null?item.name:item.targetActivity;
    }
    private Intent desktopEntry(PackageManager pm,int uid){
        Intent only=new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setPackage(PKG);
        java.util.List<ResolveInfo> entries=pm.queryIntentActivities(only,0);
        ActivityInfo selected=null;
        if(entries!=null)for(ResolveInfo candidate:entries){
            ActivityInfo item=candidate==null?null:candidate.activityInfo;
            if(!eligible(pm,item,uid) || destination(item).isEmpty())continue;
            if(selected!=null && !destination(selected).equals(destination(item))){
                fail("小红书有多个不同桌面入口，未自动选择。");return null;
            }
            // Prefer the visible direct component. When only aliases are exported,
            // launch one of those aliases, never its potentially private target.
            if(selected==null || (selected.targetActivity!=null &&
                (item.targetActivity==null || item.name.compareTo(selected.name)<0)))selected=item;
        }
        if(selected==null){fail("未找到可用的小红书桌面入口。");return null;}
        ComponentName key=new ComponentName(PKG,selected.name);
        try{
            ActivityInfo live=pm.getActivityInfo(key,0);
            if(eligible(pm,live,uid) && selected.name.equals(live.name) &&
                    destination(selected).equals(destination(live)))
                return Intent.makeMainActivity(key).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        }catch(PackageManager.NameNotFoundException gone){/* icon removed between checks */}
        fail("小红书入口发生变化，未打开。");return null;
    }
    private void launch(boolean probe){
        long now=SystemClock.uptimeMillis();
        if(!host.canLaunchXhs() || (previous>=0 && now-previous<900))return;
        if(trip.waiting(now)){update();return;}
        PetService p=PetService.connected();
        if(p!=null && p.xhsBusy()){say("已有任务进行中，已保留原任务，没有打开。");return;}
        if(probe && (p==null || !p.xhsEnabled())){say("日常服务未就绪，未发起自检。");return;}
        previous=now;
        boolean armed=false;
        notice="";
        try{
            if(!host.getSystemService(PowerManager.class).isInteractive() ||
                 host.getSystemService(KeyguardManager.class).isKeyguardLocked()){
                fail("设备未解锁，没有发出请求。");return;
            }
            PackageManager pm=host.getPackageManager();
            android.content.pm.ApplicationInfo app=pm.getApplicationInfo(PKG,0);
            if(!app.enabled || !PKG.equals(app.packageName)){fail("小红书已停用或不可用。");return;}
            Intent target=desktopEntry(pm,app.uid);
            if(target==null)return;
            if(probe){
                if(p!=PetService.connected() || !p.prepareLocal(PKG)){say("无法准备自检，原任务未切换。");return;}
                armed=true;
            }
            trip.begin(SystemClock.uptimeMillis(),probe,p!=null && p.xhsEnabled());
            host.startActivity(target);
            launched=true;update();
        }catch(PackageManager.NameNotFoundException missing){
            fail("未找到小红书，可能未安装或当前用户不可见。");
        }catch(RuntimeException blocked){
            if(armed && p==PetService.connected() && p.xhsProbe())p.stopXhsProbe();
            fail(blocked instanceof SecurityException?"系统拒绝打开小红书。":
                blocked instanceof android.content.ActivityNotFoundException?"小红书桌面入口已失效。":"系统未能打开小红书。");
        }
    }
    private void fail(String why){trip.rejected(why);update();}
}
