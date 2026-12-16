package org.fromnextworld.dafeiyu.offline;

import android.animation.ValueAnimator;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.PointF;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.Bundle;
import android.provider.Settings;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.animation.LinearInterpolator;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

public final class PetActivity extends Activity {
    private static final String GESTURE_HINT = "轻点叫醒 · 双击休息 · 拖动换位置";
    private static final String RENDERER_UNAVAILABLE = "手机的 WebView 无法加载 Live2D";
    private PetScene preview;
    private PetService owner;
    private PetSeat seat;
    private android.widget.FrameLayout bay,tools;
    private int retries;
    private final Runnable retryHome=()->{if(this.resumed&&this.home!=null&&this.home.isShown())this.home.evaluateJavascript("window.resumeHome?.()",null);};
    private void releaseVisitor(){
        if(bay!=null)bay.removeCallbacks(retryHome);
        if(previewAnimation!=null){previewAnimation.cancel();previewAnimation=null;}
        showingPreview=false;
        if (owner!=null) owner.returnSeat(seat);
        else if (preview!=null) OfflineSeat.release(preview);
        owner=null;seat=null;preview=null;
    }
    private boolean borrow(android.widget.FrameLayout slot,int mode){
        if(seat!=null&&seat.mode==mode&&owner==PetService.connected()&&preview!=null)return true;
        releaseVisitor();
        owner=PetService.connected();
        seat=new PetSeat(slot,mode,()->{
            releaseVisitor();
            if(home!=null&&resumed)home.evaluateJavascript("window.hasVisitor?.(false)",null);
        });
        preview=owner==null ? OfflineSeat.create(this,slot,mode,actor->{
            if(mode==PetSeat.TOOLS && resumed && actor==preview)playPreview();
        },()->status.setText(RENDERER_UNAVAILABLE)) : owner.lend(seat);
        if(preview==null){owner=null;seat=null;return false;}
        return true;
    }
    void placeVisitor(boolean show,double top,double height){
        if(!resumed||home==null||!home.isShown()||!show){
            if(seat!=null&&seat.mode==PetSeat.HOME)releaseVisitor();
            return;
        }
        if(!(top>=-.5&&top<1&&height>0&&height<=.64))return;
        int size=(int)Math.min(home.getWidth(),Math.round(height*home.getHeight()));
        if(size<=0)return;
        android.widget.FrameLayout.LayoutParams lp=new android.widget.FrameLayout.LayoutParams(size,size,Gravity.TOP|Gravity.CENTER_HORIZONTAL);
        lp.topMargin=(int)Math.round(top*home.getHeight());bay.setLayoutParams(lp);
        boolean ok=borrow(bay,PetSeat.HOME);
        home.evaluateJavascript("window.hasVisitor?.("+ok+")",null);
        if(!ok&&retries++<8){bay.removeCallbacks(retryHome);bay.postDelayed(retryHome,325);}
    }
    private void borrowTools(){
        if(resumed&&detail.isShown()&&!borrow(tools,PetSeat.TOOLS))status.setText("请先在桌面唤起日常希希。");
    }
    private TextView status;
    private Button cable;
    private boolean resumed;
    private XhsHome xhsHome;
    boolean canLaunchXhs(){return resumed && !isFinishing() && !isDestroyed();}
    private static final int SALT_AUTH=7317;
    private void checkSalt(){
        if(!resumed||!hasWindowFocus()||isFinishing()||isDestroyed())return;
        AlertDialog ask=new AlertDialog.Builder(this).setTitle("只读预检")
            .setMessage("仅检查本机账本标记、旧库与夜间暂存是否存在。不打开账本，不联网，不改动任何文件。")
            .setNegativeButton("取消",null).setPositiveButton("只查本机",(d,i)->{
                SaltRuntime.IO.execute(()->{
                    SaltPreflight result=SaltInspection.read(getApplicationContext(),true);
                    runOnUiThread(()->{
                        if(!resumed||isFinishing()||isDestroyed())return;
                        android.app.KeyguardManager k=getSystemService(android.app.KeyguardManager.class);
                        if(k==null||k.isKeyguardLocked()||k.isDeviceLocked())return;
                        saltShow(new AlertDialog.Builder(this).setTitle("本机只读预检")
                            .setMessage(result.redacted()).setPositiveButton("关闭",null).create());
                    });
                });
            }).create();
        saltShow(ask);
    }
    private boolean saltFirst,saltPending;
    private PetService saltTarget;
    private void saltPanel(){
        PetService s=PetService.connected();
        if(s==null){status.setText("日常服务未就绪");return;}
        AlertDialog.Builder b=new AlertDialog.Builder(this).setTitle("海盐小屋 · "+s.saltStatus())
            .setMessage("只公开当前活动类别，空闲时取信。回信、消化、摘要、游戏明细和备份均关闭。授权限本次服务。撤销会停用授权并移除本机接入配置，保留原存档和账本。")
            .setNegativeButton("关闭",null)
            .setNeutralButton("撤销接入",(d,i)->{s.stopSalt(true);status.setText("已停止接入，稍后请复核移除结果");});
        if(SaltOwner.configured())b.setPositiveButton("核验唯一写端",(d,i)->{
            AlertDialog choices=new AlertDialog.Builder(this).setTitle("先冻结电脑及其他写端")
                .setMessage("须已核实只有本机可写。已有账本只可续接，丢失或损坏请停用。禁止首次建账。")
                .setPositiveButton("已冻结，续接原账",(x,y)->saltConfirm(s,false))

                .setNegativeButton("取消",null).create();
            saltShow(choices);
        });
        saltShow(b.create());
    }
    private void saltShow(AlertDialog panel){
        panel.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        panel.show();
        for(int i=-3;i<=-1;i++)if(panel.getButton(i)!=null)panel.getButton(i).setFilterTouchesWhenObscured(true);
    }
    private void saltConfirm(PetService service,boolean first){
        if(!resumed||saltPending||service!=PetService.connected()||!SaltOwner.configured())return;
        android.app.KeyguardManager k=getSystemService(android.app.KeyguardManager.class);
        if(k==null||!k.isDeviceSecure())return;
        Intent prompt=k.createConfirmDeviceCredentialIntent("海盐小屋 · 仅本次服务",
            "确认其他写端已冻结，续接本机原账");
        if(prompt==null)return;
        saltTarget=service;saltFirst=first;saltPending=true;
        try{startActivityForResult(prompt,SALT_AUTH);}
        catch(RuntimeException denied){saltPending=false;saltTarget=null;}
    }
    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        if(code!=SALT_AUTH||!saltPending)return;
        saltPending=false;PetService expected=saltTarget;saltTarget=null;
        boolean first=saltFirst;
        if(result==RESULT_OK&&expected!=null){
            long until=android.os.SystemClock.elapsedRealtime()+3000;
            cable.post(new Runnable(){
                public void run(){
                    if(android.os.SystemClock.elapsedRealtime()>until||isFinishing()||isDestroyed()||
                        expected!=PetService.connected())return;
                    if(resumed&&hasWindowFocus())expected.allowSalt(first,true,first);
                    else cable.postDelayed(this,100);
                }
            });
        }
    }

    private void updateCable(){
        PetService p=PetService.connected();
        boolean on=getSharedPreferences("pet",MODE_PRIVATE).getBoolean("sync",true);
        String label=!on?"已暂停 · 恢复":(p==null?"日常服务未启用":p.cableStatus())+" · 暂停";
        cable.setText("USB · "+label);
    }
    private final Runnable refreshUsb=new Runnable(){
        public void run(){
            if(!resumed||isFinishing()||isDestroyed())return;
            updateCable();xhsHome.update();cable.postDelayed(this,950);
        }
    };
    @Override protected void onResume(){
        super.onResume();resumed=true;retries=0;if(detail!=null&&detail.isShown())borrowTools();if(home!=null&&home.isShown())home.resumeHome();
        status.setText("本机演示 · 仅应用内预览，不需要服务权限");
    }
    @Override protected void onPause(){
        if(PetService.connected()!=null)PetService.connected().interruptSaltGrant();
        releaseVisitor();if(home!=null)home.pauseHome();
        resumed=false;cable.removeCallbacks(refreshUsb);
        super.onPause();
    }
    private void toggleCable(){
        android.content.SharedPreferences prefs=getSharedPreferences("pet",MODE_PRIVATE);
        boolean on=!prefs.getBoolean("sync",true);
        prefs.edit().putBoolean("sync",on).apply();
        PetService service=PetService.connected();
        if(service!=null)service.refreshCable();
        updateCable();
        status.setText(on?"仅与系统已授权的 USB 电脑共享作息与摸头":"已暂停 USB 作息与摸头");
    }
    private void displayOnce(){
        PetService service=PetService.connected();
        if(service==null){
            status.setText("日常桌宠尚未连接。");return;
        }
        if(service.drawingPending()){
            if(service.xhsProbe()){status.setText("小红书自检进行中，可在首页点「停止自检」。");return;}
            service.cancelDrawing();status.setText("已撤销本次显示或诊断。");return;
        }
        new AlertDialog.Builder(this).setTitle("仅限本人确认的公开视频")
            .setItems(new String[]{"本机自检 · 小红书","本机自检 · 视频号","查看本机自检结果",
                    "微信 · 视频号","小红书 · 详情页","只读诊断 · 微信视频号","只读诊断 · 小红书"},(d,position)->{
                int index=position<3?position+4:position-3;
                if(index==6){
                    new AlertDialog.Builder(this).setTitle("本机自检 · 最近一次")
                        .setMessage(service.localReport()).setPositiveButton("好",null)
                        .setNegativeButton("清除",(dia,k)->service.eraseLocalReport()).show();
                    return;
                }
                if(index==4 || index==5){
                    String pick=index==4?PublicPlayback.XHS:PublicPlayback.WX;
                    String target=index==4?"小红书详情页":"微信视频号";
                    AlertDialog notice=new AlertDialog.Builder(this).setTitle("本机自检 · "+target)
                        .setMessage("只限本人已核定的公开视频。30 秒内自行进入，核对页面无私密信息、输入或遮挡。进入后 8 秒内按住蓝色确认条 1 秒再松开。未确认只核对窗口边界。\n\n确认后静置 5 秒，只查播放器结构、数值变化与分页能力。触碰或切页即停。不读正文、不录屏、不代划。结果留在本机内存，可稍后在这里查看。再准备会清除旧结果。")
                        .setNegativeButton("取消",null).setPositiveButton("仅准备这一次",(dialog,k)->{
                            if(isFinishing() || isDestroyed() || service!=PetService.connected())return;
                            status.setText(service.prepareLocal(pick)?"请进入"+target+"，本人核定公开后按住确认条。":"无法准备，请检查服务、解锁及空闲状态。");
                        }).show();
                    notice.getButton(AlertDialog.BUTTON_POSITIVE).setFilterTouchesWhenObscured(true);
                    return;
                }
                boolean probe=index>=2;
                String pkg=index%2==0?PublicPlayback.WX:PublicPlayback.XHS;
                String label=index%2==0?"视频号":"小红书详情页";
                new AlertDialog.Builder(this).setTitle((probe?"只读诊断 · ":"")+label+" · 最多 5 秒")
                    .setMessage(probe?"只限本人核定的公开视频。30 秒内自行进入，确认无输入或遮挡，8 秒内按大肥鱼专属无障碍按钮。只核对根窗、进度变化、视频控件与分页能力，不读正文或作品号。触碰即停采样，最多再记 1 秒触摸结束与滚动是否出现。无绘制、无录像、无代划。摘要供本机授权 USB 机位一分钟内读一次。再按可撤销。":"请在 30 秒内自行进入目标页。核对没有私信、输入框或遮挡后，进入该页 8 秒内点系统无障碍按钮「大肥鱼」。再点即撤销。只画角色，不判断公开或播放，不读正文、不控制页面、不录屏。换页、遮挡或无法确认时收起。")
                    .setPositiveButton("仅准备这一次",(confirm,which)->{
                        if(isFinishing() || isDestroyed() || service!=PetService.connected())return;
                        if(probe?service.prepareProbe(pkg):service.prepareDrawing(pkg))status.setText("请手动进入"+label+"，再按系统无障碍按钮。");
                        else status.setText("无法准备。请检查桌宠和专属无障碍按钮是否可用。");
                    }).setNegativeButton("取消",null).show();
            }).setNegativeButton("取消",null).show();
    }

    private ValueAnimator previewAnimation;
    private boolean showingPreview;

    @Override
    public void onCreate(Bundle savedState) {
        super.onCreate(savedState);
        getWindow().setStatusBarColor(0xfff3f5ff);
        getWindow().setNavigationBarColor(0xfff3f5ff);
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);

        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setPadding(dp(24), dp(23), dp(24), dp(15));
        page.setBackgroundColor(0xfff3f5ff);

        Button back=button("‹  返回设置",0xffe6ecfc,0xff435780);
        back.setOnClickListener(v->leaveDetail());page.addView(back,row(44));
        TextView heading = text("更多设置", 30, 0xff283653);
        heading.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        page.addView(heading);
        status = text(GESTURE_HINT, 14, 0xff515e7d);
        status.setPadding(0, dp(3), 0, 0);
        page.addView(status);
        cable=button("公开版已关闭 USB",0xffe6ecfc,0xff435780);
        cable.setEnabled(false);

        tools=new android.widget.FrameLayout(this);
        GradientDrawable card = new GradientDrawable(
                GradientDrawable.Orientation.TL_BR, new int[]{0xffe3ebff, 0xfffaf4ef});
        card.setCornerRadius(dp(24));
        card.setStroke(dp(1), 0xffe4eafb);
        tools.setBackground(card);
        LinearLayout.LayoutParams scene = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(150), 1f);
        scene.topMargin = dp(19);
        scene.bottomMargin = dp(13);
        page.addView(tools, scene);
        int offlineControls=page.getChildCount();
        Button daily = button("显示日常桌宠", 0xff4a63a0, Color.WHITE);
        daily.setOnClickListener(v -> {
            PetService service = PetService.connected();
            if (service == null) {
                getSharedPreferences("pet", MODE_PRIVATE).edit().putBoolean("enabled", true).apply();
                startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));
            } else {
                service.enableDaily();
                startActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME));
            }
        });
        page.addView(daily, row(48));

        Button run = button("潮汐跳格 · 看本鱼写的规则", 0xff4a63a0, Color.WHITE);
        run.setOnClickListener(view -> {
            getSharedPreferences("pet",MODE_PRIVATE).edit().putBoolean("lovesTide",true).apply();
            new TidePanel(this);
        });
        page.addView(run, row(46));
        Button watch=button("试刷一条 · 不录屏",0xffe6ecfc,0xff435780);
        watch.setOnClickListener(v->new AlertDialog.Builder(this).setTitle("把一条公开视频交给我")
            .setMessage("请在一分钟内打开抖音推荐或哔哩哔哩竖屏视频。需要在视频页再次确认，我只尝试向后翻一条。碰屏、切换作品或额度不足就停。")
            .setPositiveButton("准备试刷",(dialog,id)->startDemo()).setNegativeButton("取消",null).show());
        page.addView(watch,row(42));
        Button options = button("本地作息",0xffe6ecfc,0xff435780);
        options.setOnClickListener(v->{
            android.content.SharedPreferences prefs=getSharedPreferences("pet", MODE_PRIVATE);
            PetService linked=PetService.connected();
            status.setText("离线 · "+(linked==null?"服务未就绪":linked.reviewStatus()));
            String[] keys={"sync","quiet","lovesTide"};
            boolean[] checked={false,prefs.getBoolean(keys[1],false),prefs.getBoolean(keys[2],false)};
            TextView summary=text(LifeSummary.read(prefs,System.currentTimeMillis())+
                "\n离线 · "+(linked==null?"服务未就绪":linked.reviewStatus()),15,0xff435780);
            summary.setBackgroundColor(0xfff3f5ff);
            summary.setPadding(dp(20),dp(14),dp(16),dp(14));
            new AlertDialog.Builder(this).setCustomTitle(summary)
                .setMultiChoiceItems(new String[]{"安静陪伴","我喜欢跳格子，多玩一局"},new boolean[]{checked[1],checked[2]},
                    (dialog,index,on)->{
                    int i=index+1;
                    prefs.edit().putBoolean(keys[i],on).apply();
                        if(i==0){if(linked!=null)linked.refreshCable();updateCable();}
                          if(i==1 && on && linked!=null)linked.revokeReview();
                    })
                .setNegativeButton("关闭",null)
                .setPositiveButton("好",null).show();
        });
        page.addView(options,row(44));
        Button rice=button("三碗白饭 · 合成音试拍",0xff166574,Color.WHITE);
        rice.setFilterTouchesWhenObscured(true);
        rice.setOnClickListener(v->{if(resumed&&hasWindowFocus())startActivity(new Intent(this,RiceStudio.class).setAction(RiceStudio.REPLAY));});
        page.addView(rice,row(48));
        Button salt=button("海盐小屋 · 接入与撤销",0xffe6ecfc,0xff435780);
        salt.setFilterTouchesWhenObscured(true);salt.setOnClickListener(v->saltPanel());page.addView(salt,row(44));
        Button check=button("海盐小屋 · 只读预检",0xffe6ecfc,0xff435780);
        check.setFilterTouchesWhenObscured(true);check.setOnClickListener(v->checkSalt());page.addView(check,row(44));
        Button once=button("指定页 · 显示、诊断或撤销",0xffe6ecfc,0xff435780);
        once.setFilterTouchesWhenObscured(true);
        once.setOnClickListener(view->displayOnce());
        page.addView(once,row(42));
        for (int i=offlineControls;i<page.getChildCount();i++){
            View item=page.getChildAt(i);
            if(item!=options && item!=rice && item!=run)item.setVisibility(View.GONE);
        }
        Button motion = button("预览动作", 0xffe6ecfc, 0xff435780);
        motion.setOnClickListener(view -> playPreview());
        LinearLayout.LayoutParams action = row(48);
        action.topMargin = dp(7);
        page.addView(motion, action);

        android.widget.ScrollView scroll=new android.widget.ScrollView(this);
        scroll.setFillViewport(true);
        scroll.addView(page);
        detail=scroll;scroll.setVisibility(View.GONE);
        android.widget.FrameLayout root=new android.widget.FrameLayout(this);
        root.addView(scroll);
        home=new RiceHome(this,key->{
            if(!resumed||!hasWindowFocus())return;
            if("daily".equals(key))key="preview";
            if("mail".equals(key))key="replay";
            if(!java.util.Arrays.asList("dm363","preview","detail","tide","schedule","replay").contains(key))return;
            final boolean previewRequested="preview".equals(key);
            switch(key){
                case "dm363":startActivity(new Intent(this,DmActivity.class));break;
                case "mail":startActivity(new Intent(this,RiceStudio.class));break;
                case "daily":daily.performClick();break;
                case "tide":run.performClick();break;
                case "schedule":options.performClick();break;
                case "check":check.performClick();break;
                case "salt":salt.performClick();break;
                case "once":once.performClick();break;
                case "replay":rice.performClick();break;
                case "detail":case "preview":case "usb":
                    releaseVisitor();home.pauseHome();home.setVisibility(View.GONE);scroll.setVisibility(View.VISIBLE);borrowTools();
                scroll.post(()->{scroll.scrollTo(0,0);if(previewRequested)motion.performClick();});break;
            }
        });
        root.addView(home);bay=new android.widget.FrameLayout(this);root.addView(bay,new android.widget.FrameLayout.LayoutParams(1,1));setContentView(root);
    }
    private RiceHome home;
    private View detail;
    private void leaveDetail(){
        releaseVisitor();detail.setVisibility(View.GONE);home.setVisibility(View.VISIBLE);home.resumeHome();
    }
    @Override public void onBackPressed(){
        if(detail.isShown()){leaveDetail();return;}
        home.evaluateJavascript("window.goHome?.()",x->{if(!"true".equals(x))finish();});
    }

    private void startDemo() {
        if (preview==null || !preview.hasCalibratedContact(PetScene.Stage.TAP)
                || !preview.hasCalibratedContact(PetScene.Stage.SWIPE)) {
            status.setText("触点校准未就绪");
            return;
        }
        PetService service = PetService.connected();
        if (service == null) {
            status.setText("开启大肥鱼的无障碍服务后，回这里点试刷。");
            startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));
            return;
        }
        status.setText(GESTURE_HINT);
        service.startOneDemo();
        startActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME));
    }

    private void playPreview() {
        borrowTools();if(preview==null||!preview.hasRequiredArt())return;
        if (previewAnimation != null) previewAnimation.cancel();
        showingPreview = true;
        status.setText("动作预览");
        previewAnimation = ValueAnimator.ofInt(0, 11_250);
        previewAnimation.setDuration(11_250);
        previewAnimation.setInterpolator(new LinearInterpolator());
        previewAnimation.addUpdateListener(animator -> showMotion((int) animator.getAnimatedValue()));
        previewAnimation.start();
    }

    private void showMotion(int time) {
        float width = preview.getWidth();
        float height = preview.getHeight();
        float left = width * .30f;
        float floor = height * .78f;
        float iconX = width * .78f;
        float iconY = height * .50f;
        float startX = width * .66f;
        float startY = height * .60f;
        float endY = height * .37f;
        preview.clearGestureTrace();
        if(time>=7800 && time<10650){
            boolean laugh=time>=9200;
            frame(laugh?PetScene.Stage.GIGGLE:PetScene.Stage.SCRATCH,width*.5f,floor,true);
            preview.setGestureProgress(laugh?fraction(time,9200,10650):fraction(time,7800,9200));
            return;
        }
        if (time < 1300) {
            frame(PetScene.Stage.SLEEP, left, floor, true);
        } else if (time < 2080) {
            frame(PetScene.Stage.WAKE, left, floor, true);
            preview.setGestureProgress(fraction(time, 1300, 2080));
        } else if (time < 3270) {
            PointF tip = preview.contactOffset(PetScene.Stage.TAP, true, PetService.TAP_CONTACT);
            float fraction = ease(time, 2080, 3270);
            walkFrame(left, floor, iconX - tip.x, iconY - tip.y, fraction, true);
        } else if (time < 3920) {
            float contact = PetService.TAP_CONTACT;
            float progress = time < 3600 ? ease(time, 3270, 3600) * contact
                    : mix(contact, 1, ease(time, 3690, 3920));
            PointF tip = preview.contactOffset(PetScene.Stage.TAP, true, contact);
            frame(PetScene.Stage.TAP, iconX - tip.x, iconY - tip.y, true);
            preview.setGestureProgress(progress);
            if (time >= 3600) preview.setGestureTrace(iconX, iconY, iconX, iconY,
                    fraction(time, 3600, 3920), true);
        } else if (time < 5930) {
            PetScene.Mood mood = time < 4920 ? PetScene.Mood.CURIOUS : PetScene.Mood.HAPPY;
            frame(PetScene.Stage.WATCH, left, floor, true);
            preview.setPreviewMood(mood);
        } else if (time < 6900) {
            PointF tip = preview.contactOffset(PetScene.Stage.SWIPE, true, PetService.SWIPE_CONTACT_START);
            float fraction = ease(time, 5930, 6900);
            walkFrame(left, floor, startX - tip.x, startY - tip.y, fraction, true);
        } else if (time < 7640) {
            float progress = fraction(time, 7030, 7510);
            float phase = fraction(time, 6900, 7030) * PetService.SWIPE_CONTACT_START
                    + progress * (PetService.SWIPE_CONTACT_END - PetService.SWIPE_CONTACT_START)
                    + fraction(time, 7510, 7640) * (1 - PetService.SWIPE_CONTACT_END);
            float contact = Math.max(PetService.SWIPE_CONTACT_START, Math.min(PetService.SWIPE_CONTACT_END, phase));
            PointF tip = preview.contactOffset(PetScene.Stage.SWIPE, true, contact);
            frame(PetScene.Stage.SWIPE, startX - tip.x, mix(startY, endY, progress) - tip.y, true);
            preview.setGestureProgress(phase);
            if (progress > 0) preview.setGestureTrace(startX, startY, startX, endY, progress, false);
        } else if (time < 9550) {
            PetScene.Mood mood = time < 8600 ? PetScene.Mood.DISLIKE : PetScene.Mood.SLEEPY;
            frame(PetScene.Stage.WATCH, width * .69f, floor, true);
            preview.setPreviewMood(mood);
        } else if (time < 10650) {
            walkFrame(width * .69f, floor, left, floor, ease(time, 9550, 10650), false);
        } else {
            frame(PetScene.Stage.SLEEP, left, floor, true);
            if (time == 11250) {
                showingPreview = false;
                status.setText(GESTURE_HINT);
            }
        }
    }

    private void frame(PetScene.Stage stage, float x, float y, boolean right) {
        preview.setStage(stage);
        preview.setFoot(x, y, right);
    }

    private void walkFrame(float x0, float y0, float x1, float y1, float t, boolean right) {
        frame(PetScene.Stage.WALK, mix(x0, x1, t), mix(y0, y1, t), right);
        float distanceDp = (float) Math.hypot(x1 - x0, y1 - y0) / getResources().getDisplayMetrics().density;
        preview.setWalkGait(.25f + t * distanceDp / 42, (float) Math.sin(Math.PI * t));
    }

    private static float fraction(int time, int start, int end) {
        return Math.max(0, Math.min(1, (time - start) / (float) (end - start)));
    }

    private static float ease(int time, int start, int end) {
        float u = fraction(time, start, end);
        return u * u * (3 - 2 * u);
    }

    private static float mix(float from, float to, float progress) {
        return from + (to - from) * progress;
    }

    @Override
    protected void onStop() {

        if (previewAnimation != null) {
            previewAnimation.cancel();
            previewAnimation = null;
        }
        if (showingPreview&&preview!=null) {
            showingPreview = false;
            preview.setStage(PetScene.Stage.WATCH);
            preview.setPreviewMood(null);
            preview.clearGestureTrace();
            status.setText(GESTURE_HINT);
        }
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        if(home!=null)home.dispose();
        releaseVisitor();
        super.onDestroy();
    }

    TextView text(String copy, float size, int color) {
        TextView view = new TextView(this);
        view.setText(copy);
        view.setTextSize(size);
        view.setTextColor(color);
        return view;
    }

    Button button(String copy, int surface, int color) {
        Button button = new Button(this);
        button.setText(copy);
        button.setAllCaps(false);
        button.setGravity(Gravity.CENTER);
        button.setTextColor(color);
        button.setTextSize(15);
        button.setMinHeight(dp(48));
        button.setPadding(dp(12), 0, dp(12), 0);
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(surface);
        shape.setCornerRadius(dp(15));
        button.setBackground(new RippleDrawable(ColorStateList.valueOf(0x336d7fa4), shape, null));
        return button;
    }

    LinearLayout.LayoutParams row(int height) {
        return new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(height));
    }

    int dp(float value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
