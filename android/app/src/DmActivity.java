package org.fromnextworld.dafeiyu.offline;

import android.app.*;
import android.content.*;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.os.*;
import android.view.*;
import android.view.inputmethod.EditorInfo;
import android.widget.*;
import java.util.*;
import java.util.concurrent.*;
import static org.fromnextworld.dafeiyu.offline.BowlJson.*;

/** Native screen. No WebView bridge, exported intents, external editor, notifications or copied chat. */
public final class DmActivity extends Activity {
    private static final int INK=0xff164b60,TEAL=0xff10676f,CREAM=0xfffffaef,MINT=0xffd6f3eb,GOLD=0xffffe6ae;
    private static final int PICK=363;
    private static final ExecutorService IO=Executors.newSingleThreadExecutor(r->new Thread(r,"dm363-files"));
    volatile boolean present;
    private final Handler main=new Handler(Looper.getMainLooper());
    private DmCore core;
    private DmPhone channel;
    private boolean failed,pausedByUser,loading;
    private long shown=-1;
    private int through,paint;
    private String pendingTurn;
    private TextView state,notice;
    private Button pair,revoke,ask,attach,send,continuous;
    private EditText editor;
    private LinearLayout list;
    private ScrollView scroll;
    private ImageView pic;
    private Map<String,Object> attachment;
    private AlertDialog voteDialog,window;
    private DialogInterface physical;
    private long up;
    private DmPhone.Vote vote;
    private String memo="",snapshot="";
    private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private LinearLayout panel(boolean horiz){
        LinearLayout p=new LinearLayout(this);p.setOrientation(horiz?LinearLayout.HORIZONTAL:LinearLayout.VERTICAL);
        if(horiz)p.setGravity(Gravity.CENTER_VERTICAL);return p;
    }
    private LinearLayout.LayoutParams weight(){return new LinearLayout.LayoutParams(0,-2,1);}
    private GradientDrawable tint(int color,int radius){
        GradientDrawable g=new GradientDrawable();g.setColor(color);g.setCornerRadius(dp(radius));return g;
    }
    private TextView text(String s,int size,int color){
        TextView v=new TextView(this);v.setTextSize(size);v.setTextColor(color);v.setText(s);v.setLineSpacing(dp(2),1);
        v.setPadding(dp(7),dp(4),dp(7),dp(4));v.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);return v;
    }
    private Button button(String s,int bg,Runnable run){
        Button b=new Button(this);b.setText(s);b.setTextSize(14);b.setAllCaps(false);
        b.setMinWidth(0);b.setMinimumWidth(0);b.setMinHeight(dp(42));b.setMinimumHeight(dp(42));
        b.setPadding(dp(10),dp(4),dp(10),dp(4));b.setBackground(tint(bg,16));
        b.setTextColor(bg==TEAL?Color.WHITE:INK);b.setFilterTouchesWhenObscured(true);
        b.setOnClickListener(v->{if(present&&hasWindowFocus()&&DmPhone.unlocked(this))run.run();});return b;
    }
    private void protect(Window w){
        w.addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        w.getDecorView().setFilterTouchesWhenObscured(true);
        w.getDecorView().setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        w.getDecorView().setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        if(Build.VERSION.SDK_INT>=29)w.getDecorView().setImportantForContentCapture(View.IMPORTANT_FOR_CONTENT_CAPTURE_NO_EXCLUDE_DESCENDANTS);
    }
    @Override public boolean dispatchTouchEvent(MotionEvent e){
        if((e.getFlags()&3)!=0)return true;
        return super.dispatchTouchEvent(e);
    }
    @Override protected void onCreate(Bundle saved){
        super.onCreate(saved);protect(getWindow());getWindow().setStatusBarColor(TEAL);
        LinearLayout page=panel(false);page.setPadding(dp(10),dp(8),dp(10),dp(8));page.setBackgroundColor(CREAM);
        LinearLayout head=panel(true);
        head.addView(button("‹ 首页",CREAM,this::finish));
        TextView title=text("希希私聊",19,INK);title.setTypeface(Typeface.DEFAULT_BOLD);head.addView(title,weight());
        pair=button("配对",MINT,this::pair);head.addView(pair);
        revoke=button("撤销",GOLD,this::revoke);head.addView(revoke);
        page.addView(head);
        state=text("正在打开本应用的本地笔记…",13,TEAL);page.addView(state);
        scroll=new ScrollView(this);scroll.setFillViewport(true);list=panel(false);scroll.addView(list);
        page.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        notice=text("离线演示 · 仅保存在本应用。没有收件人，也不会自动回复。",12,INK);page.addView(notice);
        LinearLayout actions=panel(true);
        ask=button("单轮委托",MINT,this::turn);
        continuous=button("允许本次连续聊天",GOLD,this::continuousChoice);
        actions.addView(ask,new LinearLayout.LayoutParams(0,-2,2));
        actions.addView(continuous,new LinearLayout.LayoutParams(0,-2,3));page.addView(actions);
        LinearLayout compose=panel(true);compose.setPadding(0,dp(6),0,0);
        attach=button("图片",GOLD,this::pick);compose.addView(attach);
        pic=new ImageView(this);pic.setVisibility(View.GONE);compose.addView(pic,dp(46),dp(46));
        editor=new EditText(this);editor.setTextSize(16);editor.setMaxLines(4);editor.setTextColor(INK);editor.setHintTextColor(0xff607e82);
        editor.setHint("写一句本地笔记…");editor.setSaveEnabled(false);editor.setFilterTouchesWhenObscured(true);
        editor.setImeOptions(EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING|EditorInfo.IME_FLAG_NO_EXTRACT_UI);
        compose.addView(editor,weight());
        send=button("保存",TEAL,this::send);compose.addView(send);page.addView(compose);
        setContentView(page);buttons(false);
        IO.execute(()->{
            try{
                DmCore ready=DmPhone.open(getApplicationContext());
                main.post(()->{if(!isDestroyed()){core=ready;buttons(true);refreshLater();}});
            }catch(Exception e){problem();}
        });
    }
    private void buttons(boolean enabled){
        send.setEnabled(enabled);attach.setEnabled(false);pair.setEnabled(false);revoke.setEnabled(false);
        ask.setEnabled(false);continuous.setEnabled(false);
    }
    private void say(String s){notice.setText(s);}
    void problem(){
        main.post(()->{
            if(isDestroyed()||failed)return;
            failed=true;stopWire();buttons(false);
            state.setText("私聊已停用");say("无法核验私聊存储。请保留原数据，勿卸载或清除。");
        });
    }
    void wireProblem(){main.post(()->{if(present&&!failed)say("连接或验证失败。请在电脑核对绑定，重连后查记录。");});}
    void ended(DmPhone d){if(channel==d){stopWire();pausedByUser=true;say("有线私聊已断开。点连接重试。");}}
    private void stopWire(){
        DmPhone old=channel;channel=null;
        if(old!=null)old.stop();
        if(vote!=null)dismissVote(vote);
    }
    @Override protected void onResume(){super.onResume();present=true;shown=-1;refreshLater();}
    @Override protected void onPause(){
        present=false;main.removeCallbacks(pulse);main.removeCallbacks(pulseAgain);stopWire();
        if(window!=null){window.dismiss();window=null;}
        super.onPause();
    }
    @Override protected void onDestroy(){paint++;main.removeCallbacksAndMessages(null);super.onDestroy();}
    private final Runnable pulse=()->{
        if(!present||failed)return;
        if(!DmPhone.unlocked(this)){stopWire();finish();return;}
        if(core!=null)try{update();}catch(Exception e){problem();return;}
        main.postDelayed(this.pulseAgain,850);
    };
    private final Runnable pulseAgain=()->{main.removeCallbacks(pulse);pulse.run();};
    void refreshLater(){if(present)main.post(()->{
        if(present){main.removeCallbacks(pulse);main.removeCallbacks(pulseAgain);main.post(pulse);}
    });}
    private boolean busy(){
        PetService s=PetService.connected();return RiceInvite.offered()||(s!=null&&s.dmBusy());
    }
    private void update()throws Exception{
        int gate=-1; // Public build has no transport.
        boolean filming=busy();
        if(filming){stopWire();finish();return;}
        if(gate!=0||pausedByUser)stopWire();
        else if(channel==null){
            try{channel=new DmPhone(this,core);channel.start();}
            catch(Exception e){pausedByUser=true;say("私聊通道不可用，点连接重试。");}
        }
        core.tick();
        boolean running=core.continuous();
        if(core.revision()!=shown||!core.online()||running){
            boolean paired=core.paired();
            String label=gate==-1?"本地私聊演示":gate==1?"未接有线 USB":gate==3?"请先关闭无线调试":gate!=0?"无法确认唯一有线环境":
                pausedByUser?"已暂停":core.online()?"电脑已验证":paired?"已绑定，等待电脑重连":"尚未配对";
            int left=channel==null?0:channel.left();
            if(left>0)label="请在电脑点配对 · "+left+" 秒";
            String peer=core.online()?"  "+core.bindingLabel():"";
            long sec=(core.remaining()+999)/1000;
            String limit=running?"\n本次 "+String.format(Locale.ROOT,"%02d:%02d",sec/60,sec%60)+
                " · 仅新文字"+core.scopeLabel()+"\n这台电脑的外部账号 · "+DmCore.MODEL:"";
            state.setText(label+peer+"  ·  "+core.size()+" 条"+limit);
            pair.setText(pausedByUser?"连接":paired?"暂停":left>0?"取消":"配对");
            pair.setEnabled(gate==0);revoke.setEnabled(paired);
        }
        if(core.revision()!=shown){
            shown=core.revision();
            pendingTurn=core.turn();
            ask.setText(running?(pendingTurn==null?"连续已开":"等待回复"):pendingTurn==null?"单轮委托":
                core.draft()==null?"收回本轮":"确认回复");
            ask.setEnabled(core.online()&&!running);
            continuous.setText(running?"停止连续聊天":"允许本次连续聊天");
            continuous.setBackground(tint(running?0xffffbd99:GOLD,16));
            continuous.setEnabled(core.online()&&(running||pendingTurn==null));
            if(through==0||through>=core.size())render(0);
            else say("有新记录，点「回最新」查看。");
        }
    }
    private AlertDialog secure(AlertDialog.Builder b){
        AlertDialog d=b.create();protect(d.getWindow());d.show();
        for(int i=-1;i>=-3;i--)if(d.getButton(i)!=null)d.getButton(i).setFilterTouchesWhenObscured(true);
        // Shell input and accessibility clicks cannot grant a pairing or approve a model turn.
        Button yes=d.getButton(DialogInterface.BUTTON_POSITIVE);
        if(yes!=null)yes.setOnTouchListener(new View.OnTouchListener(){
            private boolean finger;
            public boolean onTouch(View v,MotionEvent event){
                int action=event.getActionMasked();
                if(action==MotionEvent.ACTION_DOWN){physical=null;finger=true;}
                if(action==MotionEvent.ACTION_CANCEL||(event.getFlags()&3)!=0||event.getPointerCount()!=1||
                    !event.isFromSource(InputDevice.SOURCE_TOUCHSCREEN)||event.getDevice()==null||
                    event.getDevice().isVirtual()||event.getToolType(0)!=MotionEvent.TOOL_TYPE_FINGER)finger=false;
                if(action==MotionEvent.ACTION_UP&&finger&&v.hasWindowFocus()){physical=d;up=SystemClock.uptimeMillis();finger=false;}
                return false;
            }
        });
        return d;
    }
    private boolean tapped(DialogInterface d){
        boolean yes=physical==d&&SystemClock.uptimeMillis()-up<900;
        physical=null;if(!yes)say("请在手机屏幕上亲手点确认。");return yes;
    }
    private boolean here(){return present&&!failed&&DmPhone.unlocked(this)&&!busy();}
    private void pair(){
        if(pausedByUser){pausedByUser=false;refreshLater();return;}
        if(channel==null)return;
        try{
            if(core.paired()){pausedByUser=true;stopWire();say("暂停互通，保留绑定和历史。");}
            else if(channel.left()>0){stopWire();say("已取消配对。");}
            else{channel.arm();say("电脑点配对，核对两边六位数字。无需输入密码。");}
            refreshLater();
        }catch(Exception e){problem();}
    }
    void askPair(DmPhone d,DmPhone.Vote v,String digits){
        if(!here()||!hasWindowFocus()||channel!=d||!v.pending()){v.decide(false);return;}
        vote=v;
        voteDialog=secure(new AlertDialog.Builder(this).setTitle("两边数字相同吗？  "+digits)
            .setMessage("只有电脑原唠嗑窗也显示这组数字时才允许。绑定后可在本页打开时读取私聊历史和互发图文。推理与引用另行按次确认。")
            .setNegativeButton("拒绝",(a,i)->v.decide(false))
            .setPositiveButton("相同，允许绑定",(a,i)->v.decide(tapped(a)&&here()&&channel==d&&d.live()))
            .setOnCancelListener(a->v.decide(false)));
    }
    void dismissVote(DmPhone.Vote v){
        if(vote==v){v.decide(false);vote=null;if(voteDialog!=null)voteDialog.dismiss();voteDialog=null;}
    }
    private void revoke(){
        window=secure(new AlertDialog.Builder(this).setTitle("撤销这台电脑？")
            .setMessage("立即断开并收回本轮授权。手机保留聊天记录。电脑已收到的内容无法远程抹除，下次连接要重新配对。")
            .setNegativeButton("返回",null).setPositiveButton("撤销绑定",(d,i)->{
                if(!here())return;
                try{
                    stopWire();core.revoke();pausedByUser=false;
                    say("已撤销。原电脑不能再续接。");refreshLater();
                }catch(Exception e){problem();}
            }));
    }

    private void render(int end){
        through=end;final int hi=end==0?core.size():end;
        int lo=Math.max(1,hi-11);final int ticket=++paint;
        if(hi==0){
            list.removeAllViews();
            TextView empty=text("手机和电脑，共用这一段私聊。\n\n接上数据线，在这里点配对。\n核对两边的数字，只需确认一次。\n\n聊天不会自动写进小本本。\n可以互发文字、表情和图片。\n电脑推理只读你本轮确认的文字。",16,INK);
            empty.setPadding(dp(18),dp(28),dp(18),dp(28));empty.setBackground(tint(MINT,22));list.addView(empty);return;
        }
        IO.execute(()->{
            try{
                List<Map<String,Object>> rows=new ArrayList<>();
                List<Bitmap> images=new ArrayList<>();
                for(int i=lo;i<=hi;i++){
                    Map<String,Object> r=core.row(i);
                    rows.add(r);images.add(r.containsKey("image")?DmImages.thumb(obj(r.get("image")),320):null);
                }
                main.post(()->{
                    if(!present||ticket!=paint)return;
                    list.removeAllViews();
                    if(lo>1)list.addView(button("查看更早记录",MINT,()->render(lo-1)));
                    for(int i=0;i<rows.size();i++)bubble(rows.get(i),images.get(i));
                    if(end>0){
                        list.addView(button("下一页",GOLD,()->render(hi+12>=core.size()?0:hi+12)));
                        list.addView(button("回最新",MINT,()->render(0)));
                    }
                    scroll.post(()->{if(ticket==paint)scroll.fullScroll(end==0?View.FOCUS_DOWN:View.FOCUS_UP);});
                });
            }catch(Exception e){problem();}
        });
    }
    private void bubble(Map<String,Object> m,Bitmap image){
        String from=(String)m.get("from");
        boolean mine="phone".equals(from),error="system".equals(from);
        String who=mine?"手机手发":"pc".equals(from)?"电脑手发":error?"本轮未采用":"希希 · 电脑报告 "+DmCore.MODEL;
        String time=new java.text.SimpleDateFormat("MM-dd HH:mm",Locale.CHINA).format(new Date(((Number)m.get("at")).longValue()));
        LinearLayout row=panel(false);row.setBackground(tint(mine?MINT:error?GOLD:Color.WHITE,15));
        row.setPadding(dp(6),dp(5),dp(6),dp(6));
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);
        lp.setMargins(dp(mine?36:3),dp(5),dp(mine?3:36),dp(5));list.addView(row,lp);
        row.addView(text(who+"  ·  "+time+"  #"+m.get("seq")+(m.containsKey("replyTo")?"  ↩ "+m.get("replyTo"):""),12,TEAL));
        String body=(String)m.get("text");
        if(!body.isEmpty())row.addView(text(body,17,INK));
        if(image!=null){
            ImageView preview=new ImageView(this);preview.setImageBitmap(image);preview.setAdjustViewBounds(true);preview.setMaxHeight(dp(210));
            preview.setFilterTouchesWhenObscured(true);row.addView(preview);
            preview.setOnClickListener(v->{
                if(!here())return;
                try{
                    ImageView full=new ImageView(this);full.setImageBitmap(DmImages.thumb(obj(m.get("image")),1280));
                    full.setAdjustViewBounds(true);
                    window=secure(new AlertDialog.Builder(this).setView(full).setPositiveButton("关闭",null));
                }catch(Exception bad){say("图片暂时无法显示。");}
            });
        }
    }
    private void pick(){
        if(attachment!=null){clearPic();return;}
        if(loading)return;
        try{
            Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE)
                .putExtra(Intent.EXTRA_LOCAL_ONLY,true).putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"image/jpeg","image/png"});
            startActivityForResult(i,PICK);
        }catch(Exception e){say("无法打开本机图片选择器。");}
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request!=PICK||result!=RESULT_OK||data==null||data.getData()==null)return;
        loading=true;send.setEnabled(false);say("在手机本地压缩图片并移除附带信息…");
        IO.execute(()->{
            try{
                Map<String,Object> p=DmImages.input(getContentResolver(),data.getData());Bitmap preview=DmImages.thumb(p,120);
                main.post(()->{
                    if(isDestroyed())return;
                    loading=false;attachment=p;pic.setImageBitmap(preview);pic.setVisibility(View.VISIBLE);
                    attach.setText("移除");send.setEnabled(!failed);say("图片只发给已绑定的电脑，模型不看图。请先检查画面隐私。");
                });
            }catch(Exception e){main.post(()->{loading=false;send.setEnabled(!failed);say("仅支持可读取的本机 JPEG 或 PNG，原图不超过 16 MB。");});}
        });
    }
    private void clearPic(){attachment=null;pic.setImageDrawable(null);pic.setVisibility(View.GONE);attach.setText("图片");}
    private void send(){
        String t=editor.getText().toString();Map<String,Object> p=attachment;
        if(!here()||core==null||loading)return;
        if(t.trim().isEmpty()&&p==null){say("请写一句话或选一张图片。");return;}
        if(t.length()>2000){say("单条不能超过 2000 个字符。");return;}
        if(!DmCore.allowedText(t)){say("请去掉凭据、敏感长串或整本记录请求。");return;}
        try{
            core.phone(UUID.randomUUID().toString(),t,p);editor.setText("");clearPic();
            say(core.online()?"已存手机，等待电脑同步。":"已保存在本应用的私有存储内。");
            through=0;refreshLater();
        }catch(DmCore.Bad invalid){say("未发送。请核对图文格式和长度。");}
        catch(Exception e){problem();}
    }
    private String status(){
        PetService s=PetService.connected();return s==null?"":s.dmSnapshot();
    }
    private String memory(){
        try{synchronized(BookStore.class){return DmCore.memory(BookStore.load(this));}}
        catch(Exception e){return "";}
    }
    private CheckBox option(String s,String unavailable,LinearLayout box){
        CheckBox c=new CheckBox(this);c.setText(s.isEmpty()?unavailable:s);c.setTextColor(INK);
        c.setFilterTouchesWhenObscured(true);c.setEnabled(!s.isEmpty());box.addView(c);return c;
    }
    private void continuousChoice(){
        if(core==null)return;
        try{
            if(core.continuous()){
                core.stopContinuous();say("已停止，未完成的消息不会补答。");refreshLater();return;
            }
            if(!here()||channel==null||!core.online()||core.turn()!=null)return;
            long e=core.epoch();String pc=core.bindingLabel(),s=status(),m=memory();
            ScrollView pane=new ScrollView(this);LinearLayout box=panel(false);pane.addView(box);
            box.setPadding(dp(17),dp(4),dp(17),dp(6));
            box.addView(text("配对电脑  "+pc+"\n使用这台电脑账号的外部推理服务\n"+DmCore.MODEL+" · 无工具",15,TEAL));
            box.addView(text("仅本次私聊，确认起 10 分钟。双方新发的文字与表情会逐轮交给该服务。手机核对后自动收进聊天，无需逐句确认。",16,INK));
            box.addView(text("每轮最多 90 秒。仅本次对话最近 6 条、最多 4400 个字符。图片不送模型。可随时停止，离页、断线或重启即失效，不补发。",14,INK));
            box.addView(text("可选参考 · 仅限下面勾选的快照",14,TEAL));
            CheckBox stateChoice=option(s,"日常状态不可用",box),noteChoice=option(m,"暂无已知结果",box);
            stateChoice.setSaveEnabled(false);noteChoice.setSaveEnabled(false);
            window=secure(new AlertDialog.Builder(this).setTitle("确认本次范围").setView(pane)
                .setNegativeButton("取消",null).setPositiveButton("允许本次连续聊天",(dialog,i)->{
                    if(!tapped(dialog))return;
                    boolean useState=stateChoice.isChecked(),useNote=noteChoice.isChecked();
                    if(!same(e)||useState&&!s.equals(status())||useNote&&!m.equals(memory())){
                        say("连接或参考已变，本次没有授权。");return;
                    }
                    try{
                        core.allow(e,pc,useState?s:"",useNote?m:"");through=0;
                        say("连续聊天已开启。只委托现在开始的新文字。");refreshLater();
                    }catch(DmCore.Bad denied){say("授权未生效，请核对当前电脑和待答消息。");}
                    catch(Exception failed){problem();}
                }));
        }catch(Exception bad){problem();}
    }
    private void turn(){
        if(!here()||channel==null||!core.online()||core.continuous()){say("单轮委托需要已配对电脑，且未开启连续聊天。");return;}
        try{
            core.tick();
            if(pendingTurn!=null){review(pendingTurn);return;}
            int seq=core.latestInput();
            if(seq==0){say("请先从任一端发来一条新消息。");return;}
            if(core.row(seq).containsKey("image")){say("本版仅支持文字推理。图片可互发，请另发文字描述。");return;}
            snapshot=status();memo=memory();
            LinearLayout box=panel(false);box.setPadding(dp(18),dp(4),dp(18),dp(4));
            box.addView(text("只委托这一次文字回复。可勾选一条状态和一条去名摘要，下一步预览实际内容。",15,INK));
            CheckBox s=option(snapshot,"日常状态不可用",box),m=option(memo,"没有可引用的已知结果",box);
            long e=core.epoch();
            window=secure(new AlertDialog.Builder(this).setTitle("回复第 "+seq+" 条 · 选择参考").setView(box)
                .setNegativeButton("取消",null).setPositiveButton("预览内容",(d,i)->preview(e,seq,s.isChecked()?snapshot:"",m.isChecked()?memo:"")));
        }catch(Exception ex){say("本轮暂不可用，请检查连接和最新一条消息。");}
    }
    private boolean same(long e){return here()&&channel!=null&&channel.live()&&core.online()&&e==core.epoch();}
    private void preview(long e,int seq,String s,String m){
        if(!same(e))return;
        try{
            List<Object> messages=core.prompt(seq,s,m);String exact=json(messages);
            StringBuilder body=new StringBuilder("由电脑调用 "+DmCore.MODEL+"，无工具。仅传下列文字，90 秒内有效。收到后由你确认，离开本页自动取消。\n");
            for(Object item:messages){
                Map<String,Object> row=obj(item);
                body.append("\n").append("system".equals(row.get("role"))?"指令":"assistant".equals(row.get("role"))?"希希":"来信").append("  ·  ").append(row.get("content")).append("\n");
            }
            window=secure(new AlertDialog.Builder(this).setTitle("仅授权本轮").setMessage(body.toString())
                .setNegativeButton("取消",null).setPositiveButton("本轮允许",(d,i)->{
                    if(!tapped(d))return;
                    if(!same(e)||!s.isEmpty()&&!s.equals(status())||!m.isEmpty()&&!m.equals(memory())){say("连接或参考已变，请重新选择。");return;}
                    try{core.approve(seq,s,m,exact);say("等待电脑回复，可随时收回。");refreshLater();}
                    catch(DmCore.Bad ex){say("消息或连接已变，请重新预览。");}
                    catch(Exception ex){problem();}
                }));
        }catch(Exception ex){say("无法准备本轮，请核对授权、连接和最新消息。");}
    }
    private void review(String id){
        if(!id.equals(core.turn())){refreshLater();return;}
        String draft=core.draft();long e=core.epoch();
        AlertDialog.Builder b=new AlertDialog.Builder(this).setTitle(draft==null?"收回本轮授权？":"确认这条回复？")
            .setMessage(draft==null?"已发出的内容无法撤回。收回后手机会拒收本轮结果。":DmCore.MODEL+" · 电脑返回\n\n"+draft)
            .setNegativeButton("返回",null).setNeutralButton(draft==null?"收回":"放弃",(d,i)->decide(e,id,false));
        if(draft!=null)b.setPositiveButton("确认入聊",(d,i)->{if(tapped(d))decide(e,id,true);});
        window=secure(b);
    }
    private void decide(long e,String id,boolean accept){
        if(!same(e)){say("连接已变，本轮未采用。");return;}
        try{core.decide(id,accept);through=0;say(accept?"已由手机确认入聊。":"已收回本轮授权。");refreshLater();}
        catch(DmCore.Bad ex){say("本轮已失效。");}
        catch(Exception ex){problem();}
    }
}
