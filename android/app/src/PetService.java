package org.fromnextworld.dafeiyu.offline;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.AccessibilityButtonController;
import android.view.accessibility.AccessibilityWindowInfo;
import android.accessibilityservice.GestureDescription;
import android.app.KeyguardManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ResolveInfo;
import android.graphics.Color;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.PointF;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.DisplayMetrics;
import android.util.Log;
import android.view.Choreographer;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.TextView;
import java.util.HashSet;
import java.util.Set;
import java.util.function.BooleanSupplier;
import java.util.function.Predicate;

public final class PetService extends AccessibilityService {
    private static final String TAG = "DafeiyuPet";
    private static final String DOUYIN = "com.ss.android.ugc.aweme";
    private static final String XIAOMI_SEARCH = "com.android.quicksearchbox";
    private static final long GESTURE_LEAD_MS = 40;
    private static final int MAX_PAGE_TURNS = 24;
    static final float TAP_CONTACT = .64f;
    static final float SWIPE_CONTACT_START = .25f;
    static final float SWIPE_CONTACT_END = .75f;
    private static volatile PetService instance;

    private enum State { IDLE, SEEK_HOME, SEARCH, OPENING, WATCH, RETURNING, DRAGGING, CAPTURE }
    private enum Rest { SLEEP, AWAKE, LANDED, OPEN_PENDING }

    private final Handler timer = new Handler(Looper.getMainLooper());
    private final Set<Long> scannedPages = new HashSet<>();
    private final Rect display = new Rect();
    private final int[] artOrigin = new int[2];
    private WindowManager windows;
    private PetScene pet;
    private View hit;
    private TextView exitMenu;
    private WindowManager.LayoutParams hitParams;
    private VideoThoughts thoughts;
    private VideoThoughts.Result lastThought;
    private String episode;
    private String watchingFingerprint;
    private long watchingSince;
    private long episodeEndsAt;
    private Choreographer.FrameCallback motion;
    private String launcher = "";
    private String foreground = "";
    private String lastVideo = DOUYIN, roundTarget = DOUYIN;
    private final StoryProgress progress = new StoryProgress();
    private final StoryProgress dailyProgress = new StoryProgress();
    private String publicWitness = "unavailable";
    private final Handler observer = new Handler(Looper.getMainLooper());
    private final java.util.LinkedHashSet<String> seen = new java.util.LinkedHashSet<>();
    private String passiveCandidate = "", passiveRequest = "", passiveDrawn = "";
    private long candidateSince;
    private final DailyRequests dailyRequests = new DailyRequests();
    private boolean dailyBiliAwake;
    private int detailWindow=-1;
    private long dailyTickAt;
    private String dailyDetailReason="not-sampled", dailyRoleTrace="no-confirmed-detail";
    private boolean sampledDetail;
    private String localDetailKey="";
    private final DetailProgress detailProgress=new DetailProgress();
    private String lastReactedClip = "";
    private long dailySampledAt;
    private final BiliMedia dailyMedia = new BiliMedia();
    private String dailyTitleHash = "";
    private String dailyWitness = "unavailable";
    private boolean storyTreeFull;
    private final PublicPlayback publicPage=new PublicPlayback();
    private boolean displayOnly;
    private final Probe157 diagnostic=new Probe157();
    private boolean endOnly, blockUntilLeave;
    private final Runnable stopSignal=()->endProbe("input");
    private void endProbe(String why){
        diagnostic.finish(why,elapsed());
        cancelDrawing();
    }
    String readProbe(){return diagnostic.consume(elapsed());}
    String readExtendedProbe(){return diagnostic.consume(elapsed(),true);}
    private String probeEntry(String pkg,int id){
        AccessibilityNodeInfo root=null;
        try{
            root=getRootInActiveWindow();
            if(root==null){diagnostic.rootCode(true,1);return "";}
            CharSequence name=root.getPackageName();
            if(name==null || name.length()==0){diagnostic.rootCode(true,3);return "";}
            diagnostic.rootCode(true,!pkg.contentEquals(name)?4:root.getWindowId()!=id?5:6);
            return name.toString();
        }catch(RuntimeException unavailable){diagnostic.rootCode(true,7);return "";}
        finally{if(root!=null)root.recycle();}
    }
    // The same checks as rootFor, with disjoint failure categories. No extra root scan.
    private AccessibilityNodeInfo probeFrame(){
        AccessibilityNodeInfo root=null;
        try{
            if(Build.VERSION.SDK_INT>=34)clearCache();
            root=getRootInActiveWindow();
            if(root==null){diagnostic.rootCode(false,1);return null;}
            if(!root.refresh()){diagnostic.rootCode(false,2);return null;}
            CharSequence name=root.getPackageName();
            if(name==null||name.length()==0){diagnostic.rootCode(false,3);return null;}
            if(!foreground.contentEquals(name)){diagnostic.rootCode(false,4);return null;}
            diagnostic.rootCode(false,publicPage.matches(foreground,root.getWindowId())?6:5);
            AccessibilityNodeInfo ready=root;root=null;return ready;
        }catch(RuntimeException unavailable){diagnostic.rootCode(false,7);return null;}
        finally{if(root!=null)root.recycle();}
    }
    private boolean localRun;
    private String localTarget="";
    private int hostId=-1,removedId=-1;
    private LocalPrompt question;
    private final Runnable checkQuestion=this::guardQuestion;
    String localReport(){return diagnostic.localReport();}
    void eraseLocalReport(){diagnostic.eraseLocal();}
    boolean prepareLocal(String pkg){
        if(studio||instance!=this || publicPage.pending() || !enabled || Build.VERSION.SDK_INT<30 || !unlocked()
            || trial || armed || master!=null || shoot!=null || state!=State.IDLE || pet==null)return false;
        try{
            if(!getPackageName().equals(currentPackage()) || !publicPage.choose(pkg,elapsed()))return false;
            diagnostic.beginLocal(pkg);localRun=true;localTarget=pkg;
            setStoryTreeMode(false);scheduleExpiry();return true;
        }catch(RuntimeException bad){cancelDrawing();return false;}
    }
    private int questionId(){return question==null?-1:question.ownId();}
    private void closeQuestion(){
        LocalPrompt old=question;question=null;
        if(old!=null)old.close();
        observer.removeCallbacks(checkQuestion);
    }
    // Until the owner releases the confirmation button, inspect only the same
    // top-level window, root origin, lock and insets. No descendant reads.
    private boolean questionSafe(boolean attached){
        long start=elapsed();
        if(!localRun || publicPage.checking() || !diagnostic.active || !canDisplayPublic()
            || instance!=this || hostId<0 || !publicPage.matches(foreground,hostId)
            || publicPage.expired(start) || (attached && (questionId()<0 || questionId()==hostId)))return false;
        AccessibilityNodeInfo r=probeFrame();
        try{
            boolean ok=r!=null && publicPage.matches(foreground,r.getWindowId());
            diagnostic.checkRoot(r!=null,ok);
            if(!ok || !safeWindows(hostId))return false;
            android.view.WindowInsets insets=windows.getCurrentWindowMetrics().getWindowInsets();
            boolean clear=insets!=null && !insets.isVisible(android.view.WindowInsets.Type.ime());
            diagnostic.ime(clear);
            return clear && elapsed()-start<=160 && unlocked() && !publicPage.expired(elapsed());
        }finally{if(r!=null)r.recycle();}
    }
    private void guardQuestion(){
        if(!localRun || publicPage.checking())return;
        try{
            if(!questionSafe(question!=null)){endProbe("window");return;}
            if(question==null){
                question=new LocalPrompt(this,windows,this::answerLocal);
                question.show();diagnostic.promptShown=true;
            }
            observer.postDelayed(checkQuestion,PublicPlayback.STEP);
        }catch(RuntimeException unavailable){endProbe("prompt");}
    }
    private void answerLocal(LocalPrompt from,boolean yes){
        if(!localRun || from!=question || question==null || publicPage.checking())return;
        try{
            if(!yes){endProbe("input");return;}
            if(!questionSafe(true)){endProbe("window");return;}
            removedId=questionId();
            if(removedId<0 || !publicPage.confirm(foreground,elapsed())){endProbe("boundary");return;}
            closeQuestion();diagnostic.pressed();
            setStoryTreeMode(false);scheduleExpiry();
            observer.postDelayed(refreshPublic,120);
        }catch(RuntimeException blocked){endProbe("prompt");}
    }
    private boolean localEvent(AccessibilityEvent e,int kind){
        if(!localRun)return false;
        int id=e.getWindowId();
        if(kind==AccessibilityEvent.TYPE_WINDOWS_CHANGED){
            try{
                int delta=e.getWindowChanges();
                if(!publicPage.checking() && id>=0 && id!=hostId && id==questionId()
                        && delta==AccessibilityEvent.WINDOWS_CHANGE_ADDED)return true;
                if(publicPage.checking() && removedId>=0 && id==removedId &&
                        delta==AccessibilityEvent.WINDOWS_CHANGE_REMOVED){removedId=-1;return true;}
            }catch(RuntimeException ignored){}
            endProbe("boundary");return true;
        }
        if(!publicPage.checking() && question!=null && kind==AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED){
            try{
                if(id>=0 && id!=hostId && e.getPackageName()!=null && getPackageName().contentEquals(e.getPackageName())
                        && id==questionId())return true;
            }catch(RuntimeException ignored){}
            endProbe("boundary");return true;
        }
        // No unscoped exemption for touch events. On systems that also report
        // the confirmation as an external interaction this safely aborts.
        if(kind==AccessibilityEvent.TYPE_TOUCH_INTERACTION_START || kind==AccessibilityEvent.TYPE_TOUCH_INTERACTION_END){
            diagnostic.signal(kind==AccessibilityEvent.TYPE_TOUCH_INTERACTION_START,false,
                    kind==AccessibilityEvent.TYPE_TOUCH_INTERACTION_END,false);
            link.owner(elapsed()+5000);endProbe("input");return true;
        }
        return false;
    }

    boolean prepareProbe(String pkg){
        diagnostic.discard();
        if(!prepareDrawing(pkg))return false;
        diagnostic.begin(pkg);
        return true;
    }
    private void inspectBoundary(int id,boolean hasRoot){
        diagnostic.entry(id,hasRoot);
        try {
            setStoryTreeMode(false);
            safeWindows(id);
        }catch(RuntimeException ignored){}
    }
    private boolean inputBoundary(AccessibilityEvent event,int kind){
        if(!diagnostic.active || !publicPage.checking())return false;
        boolean touch=kind==AccessibilityEvent.TYPE_TOUCH_INTERACTION_START;
        boolean done=kind==AccessibilityEvent.TYPE_TOUCH_INTERACTION_END;
        boolean scroll=kind==AccessibilityEvent.TYPE_VIEW_SCROLLED;
        boolean changed=kind==AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED;
        if(!touch && !done && !scroll && !changed)return false;
        if((scroll||changed) && (!publicPage.matches(foreground,event.getWindowId()) ||
            !foreground.contentEquals(event.getPackageName()==null?"":event.getPackageName()))){
            endProbe("boundary");return true;
        }
        diagnostic.signal(touch,scroll,done,changed);
        if(touch && !endOnly){
            // Stop structure reads immediately. Only presence bits until END or 1s.
            endOnly=true;
            observer.removeCallbacks(refreshPublic);
            observer.postDelayed(stopSignal,Math.min(1000,publicPage.remaining(elapsed())));
            link.owner(elapsed()+5000);
        }else if(!endOnly || done || touch)endProbe(done||touch?"input":"boundary");
        return true;
    }
    private final Runnable refreshPublic=this::samplePublic;
    private final Runnable expirePublic=()->endProbe(!publicPage.bound()?"unbound":"expired");
    private AccessibilityButtonController displayButton;
    private AccessibilityButtonController.AccessibilityButtonCallback pageButton;
    private AccessibilityButtonController.AccessibilityButtonCallback newPageButton(){
        return new AccessibilityButtonController.AccessibilityButtonCallback(){
            @Override public void onClicked(AccessibilityButtonController controller){
                if(this!=pageButton || controller!=displayButton || !publicPage.pending())return;
                if(diagnostic.active && publicPage.checking()){diagnostic.discard();cancelDrawing();return;}
                if(!controller.isAccessibilityButtonAvailable() || !canDisplayPublic() ||
                        !publicPage.confirm(foreground,elapsed())){cancelDrawing();return;}
                try{
                    setStoryTreeMode(false);
                    scheduleExpiry();
                    if(diagnostic.active)diagnostic.pressed();
                    observer.postDelayed(refreshPublic,120);
                }catch(RuntimeException unavailable){cancelDrawing();}
            }
            @Override public void onAvailabilityChanged(AccessibilityButtonController controller,boolean available){
                if(this==pageButton && controller==displayButton && !available)cancelDrawing();
            }
        };
    }

    boolean drawingPending(){return publicPage.pending();}
    boolean prepareDrawing(String pkg){
        if(studio)return false;
        cancelDrawing();
        if(instance!=this || !enabled || Build.VERSION.SDK_INT<30 || !unlocked() || trial || armed ||
                master!=null || shoot!=null || state!=State.IDLE || !getPackageName().equals(currentPackage()))return false;
        try{
            AccessibilityButtonController controller=getAccessibilityButtonController();
            if(controller==null || !controller.isAccessibilityButtonAvailable() ||
                    !publicPage.choose(pkg,elapsed()))return false;
            displayButton=controller;
            pageButton=newPageButton();
            controller.registerAccessibilityButtonCallback(pageButton,observer);
            scheduleExpiry();
            return true;
        }catch(RuntimeException unavailable){cancelDrawing();return false;}
    }
    private void scheduleExpiry(){
        observer.removeCallbacks(expirePublic);
        observer.postDelayed(expirePublic,publicPage.remaining(elapsed()));
    }
    private boolean canDisplayPublic(){
        return enabled && unlocked() && Build.VERSION.SDK_INT>=30 && !trial && !armed && master==null && shoot==null &&
            state==State.IDLE && rest==Rest.SLEEP && publicPage.armed(foreground);
    }
    void cancelDrawing(){
        diagnostic.finish("stop",elapsed());
        if(localRun){
            if(PublicPlayback.XHS.equals(localTarget))XhsVisit.last.probeEnded();
            localRun=false;localTarget="";hostId=removedId=-1;
            closeQuestion();publicPage.clear();
            try{setStoryTreeMode(storyTreeFull);}catch(RuntimeException ignored){}
        }
        endOnly=false;
        observer.removeCallbacks(stopSignal);
        observer.removeCallbacks(refreshPublic);
        observer.removeCallbacks(expirePublic);
        boolean registered=displayButton!=null;
        publicPage.clear();
        if(displayOnly)syncVisibility();
        if(registered){
            AccessibilityButtonController old=displayButton;displayButton=null;
            AccessibilityButtonController.AccessibilityButtonCallback oldButton=pageButton;pageButton=null;
            try{old.unregisterAccessibilityButtonCallback(oldButton);}catch(RuntimeException ignored){}
            try{setStoryTreeMode(storyTreeFull);}catch(RuntimeException ignored){}
        }
    }
    private int paintWindowId(){
        if(!displayOnly || pet==null || !pet.isAttachedToWindow())return -1;
        AccessibilityNodeInfo local=pet.createAccessibilityNodeInfo();
        try{return local==null?-1:local.getWindowId();}
        finally{if(local!=null)local.recycle();}
    }
    private boolean safeWindows(int target){
        java.util.List<AccessibilityWindowInfo> list=getWindows();
        try{
            boolean ok=PageWindows.safe(list,target,localRun?questionId():displayOnly?paintWindowId():-1,
                    display.width(),display.height());
            if(diagnostic.active)diagnostic.window(list,target,ok);
            return ok;
        }finally{
            if(list!=null)for(AccessibilityWindowInfo win:list)if(win!=null)win.recycle();
        }
    }
    private void samplePublic(){
        if(endOnly)return;
        if(localRun && publicPage.expired(elapsed())){endProbe("expired");return;}
        if(instance!=this || pet==null || !canDisplayPublic() || !publicPage.checking()){cancelDrawing();return;}
        long now=elapsed();
        AccessibilityNodeInfo root=null;
        try{
            root=diagnostic.active?probeFrame():rootFor(pkg->foreground.equals(pkg));
            boolean matches=root!=null && publicPage.matches(foreground,root.getWindowId());
            if(diagnostic.active)diagnostic.checkRoot(root!=null,matches);
            if(!matches || !safeWindows(root.getWindowId())){endProbe("window");return;}
            android.view.WindowInsets insets=windows.getCurrentWindowMetrics().getWindowInsets();
            if(insets==null || insets.isVisible(android.view.WindowInsets.Type.ime())){if(localRun)diagnostic.ime(false);endProbe("ime");return;}
            if(diagnostic.active)diagnostic.ime(true);
            if(displayOnly){
                android.view.WindowInsets attached=pet.getRootWindowInsets();
                if(attached==null || attached.isVisible(android.view.WindowInsets.Type.ime())){cancelDrawing();return;}
            }
            Probe157.Counters counts=diagnostic.active?new Probe157.Counters():null;
            if(counts!=null)counts.local=localRun;
            if(!publicPage.sample(foreground,root,display.width(),display.height(),now,counts)){
                endProbe("structure");return;
            }
            if(localRun && windows.getCurrentWindowMetrics().getWindowInsets().isVisible(android.view.WindowInsets.Type.ime())){
                diagnostic.ime(false);endProbe("ime");return;
            }
            if(!canDisplayPublic() || publicPage.expired(elapsed()) ||
                    !foreground.equals(currentPackage()) || !safeWindows(root.getWindowId())){
                endProbe("boundary");return;
            }
            if(elapsed()-now>160){endProbe("slow");return;}
            if(counts!=null){
                diagnostic.observed(counts);
                if(localRun && diagnostic.videoShape())XhsVisit.last.nativeVideo(SystemClock.uptimeMillis());
            }
        }catch(RuntimeException unavailable){cancelDrawing();return;}
        finally{if(root!=null)root.recycle();}
        if(!diagnostic.active && displayOnly!=publicPage.visible(foreground,elapsed()))syncVisibility();
        observer.postDelayed(refreshPublic,PublicPlayback.STEP);
    }
    private long riceNapOwner=-1;
    boolean riceAllowed(){
        android.media.AudioManager am=getSystemService(android.media.AudioManager.class);
        if(am==null||am.getStreamVolume(android.media.AudioManager.STREAM_MUSIC)<=0||
            getSystemService(KeyguardManager.class).isDeviceLocked())return false;
        // A manual director session never checks out or advances a daily play lease.
        return instance==this&&enabled&&unlocked()&&Build.VERSION.SDK_INT>=30&&!muted()&&
            !contact&&(elapsed()>=ownerUntil||ownerUntil==riceNapOwner)&&rest==Rest.SLEEP&&!xhsBusy()&&!diagnostic.active&&
            !displayOnly&&!localRun&&exitMenu==null&&salt!=null&&!salt.runtime.active()&&
            allowance!=null&&!allowance.invalid();
    }
    private SeatLease<PetScene> visitors;
    PetScene lend(PetSeat seat){
        if(instance!=this||visitors==null||visitors.held()||pet==null||!pet.hasRequiredArt()||
           !enabled||!unlocked()||state!=State.IDLE||rest!=Rest.SLEEP||trial||armed||shoot!=null||master!=null||
           (seat.mode==PetSeat.TABLE)!=studio||!getPackageName().equals(currentPackage()))return null;
        if(!studio&&!getPackageName().equals(foreground))setForeground(getPackageName());
        if(visible||hitParams!=null||pet.isAttachedToWindow()||pet.getParent()!=null)return null;
        return visitors.acquire(seat);
    }
    void returnSeat(PetSeat seat){if(visitors!=null)visitors.release(seat);}
    private void reclaim(){if(visitors!=null)visitors.revoke();}
    private boolean studio,studioRevoked;
    boolean studioReady(){return (!studio||!studioRevoked)&&pet!=null&&pet.hasRequiredArt()&&state==State.IDLE&&!trial&&!armed&&shoot==null&&master==null&&riceAllowed();}
    boolean beginStudio(){
        if(studio||visitors==null||visitors.held()||!studioReady()||!getPackageName().equals(currentPackage()))return false;
        studioRevoked=false;studio=true;dropSalt();link.close();observer.removeCallbacks(observe);syncVisibility();return true;
    }
    void endStudio(){
        if(!studio)return;
        studio=false;
        if(instance==this&&unlocked()){
            observer.removeCallbacks(observe);observer.postDelayed(observe,500);refreshCable();
        }
    }
    private final Runnable observe = new Runnable() {
        @Override public void run() {
            if (studio || instance != PetService.this || pet == null) return;
            if (!unlocked()) {
                setForeground("");
                return;
            }
            String active = currentPackage();
            if(enabled)XhsVisit.last.activeRoot(SystemClock.uptimeMillis(),PublicPlayback.XHS.equals(active));
            if (!active.equals(foreground)) setForeground(active);
            if (enabled && unlocked() && DailySurface.video(active) && visible) {
                if (master == null && shoot == null && !armed && state == State.IDLE && rest == Rest.SLEEP) {
                    if(!muted() && !contact && elapsed()>=ownerUntil && (review==null || !review.isShowing()) &&
                       allowance.available(System.currentTimeMillis(),elapsed())) observeDaily(active);
                    else if(observing || !passiveCandidate.isEmpty())retainOwnerPause();
                } else if (!v2Running() && BiliPlayer.PKG.equals(active) && state == State.WATCH) {
                    readBili(); // Refresh identity and playback while the network request is in flight.
                }
            }
            dailyTickAt=SystemClock.elapsedRealtime();
            live(active);
            // Window-state events still react immediately; this is a fallback poll.
            observer.postDelayed(this, DailySurface.video(active) ? 680 : 5000);
        }
    };
    private State state = State.IDLE;
    private Rest rest = Rest.SLEEP;
    private int headLine;
    private int dragLine;
    private long generation;
    private float footX;
    private float footY;
    private float cornerX;
    private float cornerY;
    private float biliWatchX, biliWatchY;
    private boolean faceRight = true;
    private boolean enabled;
    private boolean visible;
    private boolean hiddenHit;
    private boolean searchMode;
    private boolean searchEntryPressed;
    private int pageDirection;
    private int pageTurns;
    private boolean receiverRegistered;
    private volatile ShootTake shoot;
    private Master124 master;
    private String masterStatus = "idle";
    private ShootSelection selection;
    private boolean v2Armed, v2SleepReady, v2PreparingSleep;
    private int watchGuard;
    private String v2Error = "";
    private final RectF crop = new RectF();
    private boolean v2Running() { return shoot != null && shoot.v2(); }
    private boolean armed;
    private boolean enabledBeforeArm;
    private String shootStatus = "idle";
    // RTC is non-waking. Screen-off and uptime checks catch delayed work.
    private final Handler night=new Handler(Looper.getMainLooper());
    private final android.app.AlarmManager.OnAlarmListener afterTen=()->{
        night.post(this::startQuietReview);
        planReview();
    };
    private void planReview(){
        android.app.AlarmManager a=getSystemService(android.app.AlarmManager.class);
        if(a==null)return;
        java.time.ZonedDateTime n=java.time.ZonedDateTime.now();
        java.time.ZonedDateTime t=n.withHour(22).withMinute(0).withSecond(0).withNano(0);
        if(!t.isAfter(n))t=t.plusDays(1);
        try{a.setWindow(android.app.AlarmManager.RTC,t.toInstant().toEpochMilli(),45*60000L,"pet-book",afterTen,night);}catch(RuntimeException unavailable){ /* Screen-off check remains active. */ }
    }
    private void startQuietReview(){night.removeCallbacks(reviewWhenQuiet);reviewWhenQuiet.run();}
    private final Runnable reviewWhenQuiet=new Runnable(){
        public void run(){
            if(!studio&&!getSystemService(android.os.PowerManager.class).isInteractive()){
                android.content.Context app=getApplicationContext();
                new Thread(()->{android.os.Process.setThreadPriority(10);BookStore.idle(app);},"BookNight").start();
            }
            night.postDelayed(this,15*60*1000L);
        }
    };
    private final BroadcastReceiver screenState = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent event) {
            if(UsbBoundary.ACTION.equals(event.getAction())){
                if(studio&&UsbBoundary.read(context)!=0)studioRevoked=true;
                link.close();refreshCable();return;
            }
            if (Intent.ACTION_SCREEN_OFF.equals(event.getAction())) {
                night.removeCallbacks(reviewWhenQuiet);night.postDelayed(reviewWhenQuiet,1500);
                if(studio)studioRevoked=true;
            dropSalt(); if(salt!=null)salt.interruptGrant();
                XhsVisit.last.finish("设备已锁屏或息屏");
                cancelDrawing();
                giveBack(0); contact=false; reviews.close(); link.screen(true);
                observer.removeCallbacks(observe);
                progress.reset();
                publicWitness = "unavailable";
                sleep();
                setForeground("");
            } else if (Intent.ACTION_USER_PRESENT.equals(event.getAction())) {
                link.screen(false);
                refreshCable();
                setForeground(currentPackage());
                observer.removeCallbacks(observe);
                observer.post(observe);
            }
            syncVisibility();
        }
    };

// Applies only to a bound PetService. Does not refresh the original activity or create a lease.
    private SaltOwner salt;
    private String saltPulse;
    private long saltAt,saltOwnerUntil,saltGameUntil;
    private boolean saltTouch;
    private boolean saltIdleEdge;
    private void bindSalt(){
        if(salt!=null)salt.stop(false);
        salt=new SaltOwner(this,observer,(port,first)->{
            SaltAdmission admission=SaltAdmission.unresolved(SaltInspection.read(this,true));
            admission.requireResume(first);
            return SaltBinding.open(new java.io.File(getApplicationInfo().dataDir,"no_backup/mind317"),port,false,admission);
        },
            ()->{if(pet!=null)pet.clearSalt();});
        saltPulse=null;saltAt=0;saltTouch=false;
        if(pet!=null)pet.saltGate=this::presentSalt;
    }
    private void presentSalt(Runnable show){
        if(salt!=null)salt.runtime.contentChanged();
        sampleSalt();
        if(salt!=null)salt.runtime.present(this::sampleSalt,show);
    }
    void dropSalt(){
        saltPulse=null;saltAt=0;saltIdleEdge=false;
        if(salt!=null)salt.runtime.invalidate();
    }
    void interruptSaltGrant(){if(salt!=null)salt.interruptGrant();}
    void stopSalt(boolean revoke){
        if(studio)studioRevoked=true;
        dropSalt();if(salt!=null)salt.stop(revoke);
    }
    String saltStatus(){return salt==null?"日常服务未就绪":salt.status();}
    void allowSalt(boolean first,boolean sole,boolean confirmedEmpty){
        if(studio||instance!=this||salt==null||!unlocked()||!enabled||xhsBusy()||!getPackageName().equals(currentPackage()))return;
        if(allowance==null||allowance.invalid())return;
        salt.grant(first,sole,confirmedEmpty);
    }
    private void saltEvent(int kind){
        if(kind==AccessibilityEvent.TYPE_TOUCH_INTERACTION_END){
            saltTouch=false;saltOwnerUntil=elapsed()+5000;dropSalt();
        }else if(kind==AccessibilityEvent.TYPE_TOUCH_INTERACTION_START||
            kind==AccessibilityEvent.TYPE_VIEW_CLICKED||kind==AccessibilityEvent.TYPE_VIEW_SCROLLED){
            if(kind==AccessibilityEvent.TYPE_TOUCH_INTERACTION_START)saltTouch=true;
            saltOwnerUntil=elapsed()+5000;dropSalt();
        }else if(kind==AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED)dropSalt();
    }
    private void saltHeartbeat(String activity){
        if(salt==null||!salt.runtime.active())return;
        boolean wasPlaying="play".equals(saltPulse)||"design".equals(saltPulse);
        boolean idle="idle".equals(activity);
        if(!idle)saltIdleEdge=false;
        else if(saltPulse==null||wasPlaying||"sleep".equals(saltPulse))saltIdleEdge=true;
        saltPulse=activity;saltAt=elapsed();sampleSalt();
    }
    void sampleSalt(){
        if(salt==null||!salt.runtime.active())return;
        try{
            long now=elapsed(),minute=(System.currentTimeMillis()/60000+480)%1440;
            boolean daytime=minute>=420&&minute<1380&&(minute<780||minute>=795);
            boolean owner=saltTouch||contact||now<saltOwnerUntil||now<ownerUntil||exitMenu!=null||
                xhsBusy()||diagnostic.active||localRun||displayOnly||inStroke||captureActiveSalt();
            boolean awake=instance==this&&enabled&&visible&&unlocked()&&!muted()&&daytimeAwake&&daytime&&
                now>=napEnd&&rest==Rest.SLEEP&&allowance!=null&&!allowance.invalid()&&saltAt>0&&
                now>=saltAt&&now-saltAt<6500&&dailyTickAt>0&&now-dailyTickAt<6500;
            boolean home=!launcher.isEmpty()&&launcher.equals(foreground);
            PhonePort.Activity activity=SaltRuntime.resolve(saltPulse,home,
                observing&&DailySurface.video(foreground)&&leased(),now<gameUntil||now<saltGameUntil);
            if(!awake||owner||!salt.online()||!foreground.equals(currentPackage())||
                activity==PhonePort.Activity.playing_game&&!leased()){dropSalt();return;}
            salt.runtime.sample(true,true,false,activity,saltIdleEdge&&now>=gameUntil&&now>=motionUntil,
                getPreferences().getString("leases",null));
        }catch(RuntimeException unavailable){dropSalt();}
    }
    private boolean captureActiveSalt(){return state==State.CAPTURE||shoot!=null||master!=null||armed||trial;}

    static PetService connected() {
        return instance;
    }

    // A main-thread, read-only snapshot for a single explicitly previewed private turn.
    // No play reservation, wake, studio checkout, salt access or USB life packet.
    boolean dmBusy(){return studio||armed||master!=null||shoot!=null||trial;}
    String dmSnapshot(){
        if(instance!=this||pet==null||!enabled||!unlocked()||dmBusy())return "";
        long now=elapsed(),wall=System.currentTimeMillis();
        return DmCore.schedule(now,wall,awakeUntil,napEnd,allowance==null||allowance.invalid()?-1:allowance.used(wall));
    }
    boolean xhsEnabled(){return instance==this && pet!=null && enabled;}
    boolean xhsProbe(){return localRun && PublicPlayback.XHS.equals(localTarget);}
    void stopXhsProbe(){if(xhsProbe())cancelDrawing();}
    boolean xhsBusy(){
        return publicPage.pending() || trial || armed || inStroke || master!=null || shoot!=null ||
            state!=State.IDLE || turn.pending() || offerUntil>elapsed() || reviewActive() ||
            (review!=null && review.isShowing());
    }

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        night.removeCallbacks(reviewWhenQuiet);night.postDelayed(reviewWhenQuiet,15000);planReview();
        if(studio)studioRevoked=true;
        cancelDrawing();
        instance = this;
        if (pet != null) {
            bindSalt();
            link.screen(!unlocked());
            setForeground(currentPackage());
            observer.removeCallbacks(observe);
            if(unlocked())observer.post(observe);
            refreshCable();
            return;
        }
        windows = getSystemService(WindowManager.class);
        Intent home = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME);
        ResolveInfo result = getPackageManager().resolveActivity(home, 0);
        launcher = result == null ? "" : result.activityInfo.packageName;
        pet = new PetScene(this);
        visitors=new SeatLease<>(pet);
        bindSalt();
        thoughts = new VideoThoughts(this);
        allowance=new PlayClock(new PlayClock.Store(){
            public String read(){return getPreferences().getString("leases",null);}
            public boolean write(String value){return getPreferences().edit().putString("leases",value).commit();}
        });
        hit = new View(this);
        hit.setContentDescription("大肥鱼");
        hit.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        hit.setOnTouchListener(new PetTouch());
        updateDisplay();
        cornerX = clamp(getPreferences().getFloat("cornerX", .16f) * display.width(),
                dp(45), display.width() - dp(45));
        cornerY = clamp(getPreferences().getFloat("cornerY", .85f) * display.height(),
                dp(102), display.height() - dp(74));
        if (footX == 0) {
            footX = cornerX;
            footY = cornerY;
        }
        IntentFilter events = new IntentFilter(Intent.ACTION_SCREEN_OFF);
        events.addAction(UsbBoundary.ACTION);
        events.addAction(Intent.ACTION_USER_PRESENT);
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(screenState, events, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(screenState, events);
        }
        receiverRegistered = true;
        enabled = getPreferences().getBoolean("enabled", true);
        link.screen(!unlocked());
        refreshCable();
        biliWatchX = getPreferences().getFloat("biliWatchX", .73f);
        biliWatchY = getPreferences().getFloat("biliWatchY", .45f);
        pet.setOnRendererStateChanged(() -> {
            if(!pet.hasRequiredArt()){if(studio)studioRevoked=true;reclaim();}
            if(state==State.CAPTURE && !pet.hasRequiredArt())capture.end();
            setHitEnabled(!hiddenHit);
            moveHit();
            logTouchTarget();
        });
        showPose(PetScene.Stage.SLEEP);
        setForeground(currentPackage());
        if (unlocked()) observer.post(observe);
        Log.i(TAG, "Connected to launcher: " + launcher);
    }

    private android.content.SharedPreferences getPreferences() {
        return getSharedPreferences("pet", MODE_PRIVATE);
    }

    @Override public void onConfigurationChanged(android.content.res.Configuration config) {
        super.onConfigurationChanged(config);
        if(studio)studioRevoked=true;
        reclaim();
        if (windows == null || pet == null) return;
        cancelDrawing();
        int oldW = display.width(), oldH = display.height();
        updateDisplay();
        if(state==State.CAPTURE)capture.end();
        if (oldW == display.width() && oldH == display.height()) return;
        if (state != State.IDLE || armed || master != null || shoot != null) sleep();
        clearPassive();
        progress.reset();
        cornerX = clamp(getPreferences().getFloat("cornerX", .16f) * display.width(), dp(45), display.width()-dp(45));
        cornerY = clamp(getPreferences().getFloat("cornerY", .85f) * display.height(), dp(102), display.height()-dp(74));
        setFoot(cornerX, cornerY, faceRight);
        dismissMenu();
        pet.post(() -> {
            if (visible) { pet.getLocationOnScreen(artOrigin); placeRestingFoot(); }
        });
    }

    private void updateDisplay() {
        DisplayMetrics metrics = new DisplayMetrics();
        windows.getDefaultDisplay().getRealMetrics(metrics);
        display.set(0, 0, metrics.widthPixels, metrics.heightPixels);
    }

    void enableDaily() {
        if(studio)studioRevoked=true;
        blockUntilLeave=false;
        sleep();
        enabled = true;
        getPreferences().edit().putBoolean("enabled", true).apply();
        refreshCable();
        setForeground(currentPackage());
    }

    // Deliberately separate from any trial, autoplay or game. The fixed TAP pose
    // uses the calibrated fingertip, but never invokes tapMotion or dispatchGesture.
    private final CapturePose capture=new CapturePose(new CapturePose.Host(){
        private CapturePose.Placement placement;
        private boolean awake, facing;
        public long now(){return elapsed();}
        public void later(Runnable task,long delay){timer.postDelayed(task,delay);}
        public void cancel(Runnable task){timer.removeCallbacks(task);}
        public String validate(){
            if(pet==null || windows==null || !launcher.equals(foreground) || !unlocked())return "unavailable";
            boolean busy=trial || master!=null || shoot!=null || armed || inStroke || contact
                || exitMenu!=null || (review!=null && review.isShowing()) || turn.pending() || offerUntil>elapsed()
                || (state!=State.CAPTURE && (state!=State.IDLE || rest!=Rest.SLEEP ||
                        motion!=null || gameUntil>elapsed() || motionUntil>elapsed()));
            if(!CapturePose.permitted(enabled,visible,true,launcher,foreground,display.width(),display.height(),
                    busy,pet.isAttachedToWindow() && pet.hasCalibratedContact(PetScene.Stage.TAP)))return "unavailable";
            AccessibilityNodeInfo root=rootFor(launcher::equals);
            if(root==null)return "launcher-unavailable";
            final int row;
            try{
                row=CapturePose.row(root,launcher);
                if(row==0)return "hongguo-icon-not-confirmed";
            }catch(RuntimeException stale){return "launcher-unavailable";}
            finally{root.recycle();}
            PointF offset=pet.contactOffset(PetScene.Stage.TAP,false,TAP_CONTACT);
            RectF zero=pet.viewportAt(PetScene.Stage.TAP,false,TAP_CONTACT,0,0);
            CapturePose.Placement next=CapturePose.place(row,zero.width(),-zero.left,-zero.top,
                    offset.x,offset.y,dp(8));
            if(next==null || (state==State.CAPTURE && (placement==null || placement.row!=row
                    || Math.abs(placement.x-next.x)>1 || Math.abs(placement.y-next.y)>1
                    || placement.scale!=next.scale)))return "pose-out-of-bounds";
            placement=next;
            return null;
        }
        public void show(boolean question,java.util.function.Consumer<Boolean> done){
            if(state!=State.CAPTURE){
                awake=daytimeAwake; facing=faceRight;
                invalidatePending(State.CAPTURE);
                observer.removeCallbacks(endLease);
                turn.cancel();
                setHitEnabled(false);
            }
            final long run=++generation;
            showPose(PetScene.Stage.TAP);
            pet.setThought(null,PetScene.Mood.CURIOUS);
            pet.setGestureProgress(TAP_CONTACT);
            final CapturePose.Placement p=placement;
            pet.setCaptureScale(p.scale);
            setFoot(p.x,p.y,false);
            pet.setCaptureQuestion(question,p.row==5,ok->{
                if(state!=State.CAPTURE || generation!=run)return;
                if(!ok){done.accept(false);return;}
                pet.whenSpeechFrameCommitted(shown->{
                    if(state==State.CAPTURE && generation==run)
                        done.accept(shown && pet.capturePlaced(p.x-artOrigin[0],p.y-artOrigin[1],p.scale));
                });
            });
        }
        public void restore(){
            placement=null;
            pet.setCaptureScale(1);
            pet.setCaptureQuestion(false,false,ignored->{});
            invalidatePending(State.IDLE);
            daytimeAwake=awake;
            setFoot(cornerX,cornerY,facing);
            showPose(awake?PetScene.Stage.IDLE:PetScene.Stage.SLEEP);
            pet.setThought(null,awake?PetScene.Mood.CALM:PetScene.Mood.SLEEPY);
        }
    });

    String captureCommand(String method){return "offline";}

    String masterCommand(String method, String pins) {
        if(salt!=null)return "offline";
        if(state==State.CAPTURE)return "capture-busy";
        if ("daily_diag144".equals(method) || "daily_roles144".equals(method)) {
            if (!unlocked() || !BiliPlayer.PKG.equals(currentPackage())) return "outside-bili";
            if (!enabled || !visible || master!=null || shoot!=null || armed || state!=State.IDLE || rest!=Rest.SLEEP)
                return "daily-inactive";
            long now=SystemClock.elapsedRealtime();
            if (dailyTickAt==0 || now-dailyTickAt>2300) return "observer-stale";
            if (dailySampledAt==0 || now-dailySampledAt>2000) return "sample-stale";
            return "daily_roles144".equals(method) ? dailyRoleTrace : dailyDetailReason;
        }
        if ("proof143".equals(method)) {
            if (!enabled || !visible || !unlocked() || !BiliPlayer.PKG.equals(currentPackage()) || master != null
                    || shoot != null || armed || state != State.IDLE || rest != Rest.SLEEP
                    || dailyTitleHash.isEmpty() || SystemClock.elapsedRealtime()-dailySampledAt > 2000)
                { dailyMedia.clear(); return "outside-public-player"; }
            if (pins == null) return "public-"+dailyTitleHash;
            // A title-only external session cannot establish the identity of a namesake detail.
            if (sampledDetail) { dailyMedia.clear(); return "detail-needs-local-proof"; }
            if (!pins.startsWith(dailyTitleHash+".") || !dailyMedia.pair(pins,SystemClock.elapsedRealtime()))
                { dailyMedia.clear(); return "discarded"; }
            return "observed";
        }
        if ("daily143".equals(method))
            return enabled && unlocked() && BiliPlayer.PKG.equals(currentPackage()) && master == null && shoot == null && !armed
                    && state == State.IDLE && SystemClock.elapsedRealtime()-dailySampledAt <= 2000 ? dailyWitness : "unavailable";
        if ("bounds131".equals(method)) {
            if (!enabled || !visible || !unlocked() || !pet.hasRequiredArt() || !portraitBili(currentPackage())
                    || shoot != null || armed || state == State.DRAGGING || !pet.currentPose().equals("watch"))
                return "unavailable";
            if (readBili() == null || !publicWitness.startsWith("playing-")) return "unavailable";
            try {
                org.json.JSONObject geometry = watchGeometry(publicWitness.substring(8));
                return "bounds-" + android.util.Base64.encodeToString(geometry.toString().getBytes(
                        java.nio.charset.StandardCharsets.UTF_8), android.util.Base64.URL_SAFE
                        | android.util.Base64.NO_WRAP | android.util.Base64.NO_PADDING);
            } catch (org.json.JSONException invalid) { return "unavailable"; }
        }
        if ("public131".equals(method)) {
            if (!enabled || !unlocked() || !BiliPlayer.PKG.equals(currentPackage())) return "unavailable";
            readBili();
            return publicWitness;
        }
        if ("mode".equals(method)) return master != null ? (master.bili ? "master131" : "master124")
                : armed || shoot != null ? "shoot" : "daily";
        if ("status".equals(method)) return masterStatus;
        if ("disarm".equals(method)) {
            if (master != null) { releaseMaster("ABORT", "shell-disarm"); sleep(); syncVisibility(); }
            return "disarmed";
        }
        if (armed || shoot != null) return "legacy-shoot-busy";
        if (muted()) return "quiet";
        if ("begin".equals(method)) {
            if (master == null) return "arm-required";
            if (master.beginMs != 0 || !master.ready) return masterStatus;
            if (state != State.IDLE || rest != Rest.SLEEP || !launcher.equals(currentPackage()) || !unlocked()) {
                fail("begin-requires-sleeping-launcher"); return masterStatus;
            }
            final Master124 take = master;
            masterStatus = "running-" + take.id;
            take.beginMs = SystemClock.elapsedRealtime();
            take.event("BEGIN", "audio", "silent", "clock", "elapsedRealtime", "pose", "sleep",
                    "width", display.width(), "height", display.height());
            take.watchdog.removeCallbacksAndMessages(null);
            take.watchdog.postDelayed(() -> { if (master == take) fail("75s-take-deadline"); }, 75000);
            logTouchTarget();
            return masterStatus;
        }
        if (master != null) return masterStatus;
        if (state != State.IDLE || !unlocked() || launcher.isEmpty() || !launcher.equals(currentPackage()))
            return "requires-idle-unlocked-launcher";
        if (!VideoThoughts.hasPairingCode(this)) return "pairing-required";
        boolean bili = "arm131".equals(method);
        String selected = bili ? BiliPlayer.PKG : DOUYIN;
        if (launcherIcon(selected) == null) return bili ? "visible-bili-icon-required" : "visible-douyin-icon-required";
        sleep();
        roundTarget = selected;
        final Master124 take = new Master124(cornerX, cornerY, enabled, bili, pins);
        master = take;
        masterStatus = "armed-warming";
        dismissMenu();
        updateDisplay();
        // A temporary filming mark, independent of the saved corner and the drop on WeChat.
        cornerX = display.width() * .18f;
        cornerY = display.height() * .82f;
        setFoot(cornerX, cornerY, true);
        enabled = true;
        setForeground(launcher);
        take.watchdog.postDelayed(() -> { if (master == take) fail("arm-expired"); }, 120000);
        prepareMaster(take, 75);
        return masterStatus;
    }

    private void prepareMaster(Master124 take, int attempts) {
        if (master != take) return;
        if (attempts <= 0 || pet.rendererFailed()) { fail("renderer-warmup-failed"); return; }
        pet.prepareMaster124(loaded -> {
            if (master != take) return;
            if (!loaded) {
                take.watchdog.postDelayed(() -> prepareMaster(take, attempts - 1), 150);
                return;
            }
            pet.setMaster124(true);
            pet.whenSpeechFrameCommitted(committed -> {
                if (master != take) return;
                if (!committed) { fail("initial-sleep-not-presented"); return; }
                take.ready = true;
                masterStatus = "armed-ready";
                take.event("ARMED_READY", "pose", "sleep");
                logTouchTarget();
            });
        });
    }

    private void releaseMaster(String outcome, String reason) {
        Master124 take = master;
        if (take == null) return;
        master = null;
        roundTarget = DOUYIN;
        pet.setAlpha(1f);
        take.watchdog.removeCallbacksAndMessages(null);
        take.event(outcome, "reason", reason);
        masterStatus = ("END".equals(outcome) ? "completed-" : "aborted-") + take.id;
        pet.setMaster124(false);
        pet.setMaster124(true);
        pet.lockFirstSpeechFrame(false);
        pet.setSpeechFrame(-1, -1);
        cornerX = take.savedX;
        cornerY = take.savedY;
        enabled = take.savedEnabled;
    }

    String shootCommand(String method) {
        if(salt!=null)return "offline";
        if(state==State.CAPTURE)return "capture-busy";
        if (master != null && ("arm".equals(method) || "shoot".equals(method))) return "master124-busy";
        if ("status".equals(method)) {
            if (armed && v2Armed && shoot == null) return v2ArmStatus();
            if (armed && shoot == null) return pet.hasRequiredArt() ? "armed-ready" : "armed-warming";
            return shootStatus;
        }
        if ("disarm".equals(method)) {
            if (shoot != null) fail("shell-disarm");
            if (armed) releaseArm();
            return "disarmed";
        }
        if (shoot != null) return "busy-" + shoot.id;
        if (v2Armed) return "v2-command-required";
        if (state != State.IDLE || !unlocked() || launcher.isEmpty()
                || !launcher.equals(currentPackage())) return "requires-idle-unlocked-launcher";
        if (!VideoThoughts.hasPairingCode(this)) return "pairing-required";
        if ("arm".equals(method)) {
            if(muted())return "quiet";
            if (armed) return shootCommand("status");
            roundTarget = DOUYIN;
            if (launcherIcon() == null) return "visible-douyin-icon-required";
            sleep();
            armed = true;
            enabledBeforeArm = enabled;
            enabled = true;
            pet.setMaster124(false);
            pet.setAlpha(1);
            setForeground(launcher);
            dismissMenu();
            setHitEnabled(true);
            return shootCommand("status");
        }
        if (!armed) return "arm-required";
        if (!pet.hasRequiredArt()) return pet.rendererFailed() ? "renderer-failed" : "armed-warming";
        Rect icon = launcherIcon();
        if (icon == null) return "visible-douyin-icon-required";
        setHitEnabled(true);
        if (!beginTrial()) { releaseArm(); return "idle-witness-or-budget-required"; }
        long run = invalidatePending(State.SEARCH);
        final ShootTake take = new ShootTake(this, pet);
        shoot = take;
        shootBar.reset();
        shootStatus = "running-" + take.id;
        episode = take.id;
        episodeEndsAt = SystemClock.uptimeMillis() + 12 * 60_000L;
        later(run, 12 * 60_000L, () -> fail("shoot-deadline"));
        watchingFingerprint = null;
        searchMode = false;
        float introX = display.width() * .50f;
        float introY = display.height() * .78f;
        if (Math.hypot(introX - icon.centerX(), introY - icon.centerY()) < dp(136)) {
            introY = display.height() * .49f;
        }
        setFoot(introX, introY, true);
        showPose(PetScene.Stage.SLEEP);
        pet.setThought(null, PetScene.Mood.SLEEPY);
        pet.setAlpha(1);
        take.event("BEGIN", "audioMode", "postmix", "clock", "elapsedRealtime",
                "launcher", launcher, "screenWidth", display.width(), "screenHeight", display.height());
        afterContactReady(run, () -> {
            take.event("ACT1", "state", "sleep");
            later(run, 800, () -> shootWake(run));
        });
        return shootStatus;
    }

    private boolean biliRunning() { return v2Running() && shoot.selection.bili; }

    private boolean onTarget(String name) { return (biliRunning() ? BiliPlayer.PKG : DOUYIN).equals(name); }

    private final BiliMedia storyMedia = new BiliMedia();
    private final StoryProgress shootBar = new StoryProgress();
    private volatile long storySeenAt = -10000;

    private BiliPlayer.Identity biliIdentity(BiliPlayer.Snapshot page) {
        if (BiliStory.one(page.nodes,"story_view_pager") != -1) {
            BiliStory story = BiliStory.read(page);
            storySeenAt = story == null ? -10000 : SystemClock.elapsedRealtime();
            if (story == null) {shootBar.reset();return null;}
            String titleHash = ShootSelection.digest(story.title.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            long at=SystemClock.elapsedRealtime();
            BiliPlayer.Identity media=storyMedia.observe(story,titleHash,at);
            // Only while filming an already rehearsed pair, also follow the native player.
            // Rehearsal itself still requires two system media samples. An actual pause always wins.
            if (biliRunning() && selection.rehearsal.ready()) {
                boolean moving=shootBar.observe(story,at);
                if (story.paused || storyMedia.paused(titleHash,at)) {
                    shootBar.reset();
                    return new BiliPlayer.Identity(story.author,story.title,new BiliPlayer.Match("play-action",story.roles));
                }
                if (moving && media!=null && "unknown".equals(media.evidence.playback))
                    return new BiliPlayer.Identity(story.author,story.title,new BiliPlayer.Match("pause-action",story.roles));
            }
            return media;
        }
        storySeenAt = -10000;
        return BiliPlayer.visible(page);
    }

    private String biliObservation(String method) {
        if (armed || !unlocked() || !BiliPlayer.PKG.equals(currentPackage())) return "requires-bili-player";
        AccessibilityNodeInfo root = rootFor(BiliPlayer.PKG::equals);
        if (root == null) return "no-current-root";
        try {
            BiliPlayer.Snapshot page = ShootBiliCamera.sample(root, display);
            if ("inspect_bili".equals(method)) return "inspect-" + android.util.Base64.encodeToString(ShootBiliCamera.clues(page)
                    .getBytes(java.nio.charset.StandardCharsets.UTF_8), android.util.Base64.URL_SAFE
                    | android.util.Base64.NO_WRAP | android.util.Base64.NO_PADDING);
            if ("peek_bili".equals(method)) {
                BiliPlayer.Identity visible = biliIdentity(page);
                if (visible == null) return "no-readable-public-video";
                org.json.JSONObject found = new org.json.JSONObject().put("author", visible.author)
                        .put("title", visible.title).put("playbackControl", visible.evidence.playback)
                        .put("fingerprint", ShootSelection.fingerprint(visible.author, visible.title))
                        .put("roles", visible.evidence.roles).put("platform", "bilibili")
                        .put("proofSource", visible.evidence.roles.startsWith(BiliPlayer.PREFIX+"story_view_pager|")
                                ? "public-story-and-package-media-session" : "native-controls");
                return "visible-" + android.util.Base64.encodeToString(found.toString().getBytes(
                        java.nio.charset.StandardCharsets.UTF_8), android.util.Base64.URL_SAFE
                        | android.util.Base64.NO_WRAP | android.util.Base64.NO_PADDING);
            }
            if (selection == null || !selection.bili) return "load-bili-plan-first";
            BiliPlayer.Identity observed = biliIdentity(page);
            return "rehearsal-" + selection.rehearsal.advance(matchBili(observed, 0), matchBili(observed, 1));
        } catch (Exception unavailable) { return "unreadable-bili-player"; }
        finally { root.recycle(); }
    }

    private BiliPlayer.Match matchBili(BiliPlayer.Identity identity, int i) {
        ShootSelection.Slot slot = selection.slots[i];
        return identity != null && slot.author.equals(identity.author) && slot.title.equals(identity.title)
                ? identity.evidence : null;
    }

    // Shell-only numeric evidence may arrive while the UI thread is reading a large Story tree.
    String mediaState(String argument) {
        int separator=argument.indexOf('_');
        if (separator>=0) {
            ShootTake take=shoot;
            if (take==null || take.selection==null || !take.selection.bili || !take.id.equals(argument.substring(0,separator)))
                return "episode-over";
            if (SystemClock.elapsedRealtime()-storySeenAt>1700) { storyMedia.clear(); return "outside-bili"; }
            argument=argument.substring(separator+1);
        }
        if (!unlocked() || !BiliPlayer.PKG.equals(currentPackage())) {
            storyMedia.clear();
            return "outside-bili";
        }
        if ("clear".equals(argument)) { storyMedia.clear(); return "cleared"; }
        long now=SystemClock.elapsedRealtime();
        boolean ok=argument.contains("~")?storyMedia.pair(argument,now):storyMedia.receive(argument,now);
        return ok ? "observed" : "stale-media";
    }

    String shootV2Command(String method, String argument) {
        if(salt!=null)return "offline";
        if(state==State.CAPTURE)return "capture-busy";
        if (master != null) return "master-busy";
        if ("media_guard_bili".equals(method)) {
            if (argument != null && (!biliRunning() || !shoot.id.equals(argument))) return "episode-over";
            if (argument == null && (armed || shoot != null)) return "busy";
            if (unlocked() && BiliPlayer.PKG.equals(currentPackage())) {
                if (argument == null) {
                    setStoryTreeMode(true);
                    AccessibilityNodeInfo root = rootFor(BiliPlayer.PKG::equals);
                    if (root == null) return "outside-bili";
                    try {
                        BiliStory story = BiliStory.read(ShootBiliCamera.sample(root,display));
                        storySeenAt = story == null ? -10000 : SystemClock.elapsedRealtime();
                    } finally { root.recycle(); }
                }
                if (SystemClock.elapsedRealtime()-storySeenAt<=1700) return "public-package";
            }
            storyMedia.clear();
            return "outside-bili";
        }
        if ("status_bili".equals(method) || "disarm_bili".equals(method)) {
            if (selection == null || !selection.bili || (armed && !v2Armed) || (shoot != null && !biliRunning()))
                return "no-active-bili-plan";
            return shootCommand("status_bili".equals(method) ? "status" : "disarm");
        }
        if (shoot != null) return "busy-" + shoot.id;
        boolean bili = method.endsWith("_bili");
        if ("peek_bili".equals(method) || "inspect_bili".equals(method) || "rehearse_bili".equals(method))
            return biliObservation(method);
        if ("peek_v2".equals(method) || "inspect_v2".equals(method)) {
            if (armed || !unlocked() || !DOUYIN.equals(currentPackage())) return "public-feed-required";
            if ("inspect_v2".equals(method)) {
                AccessibilityNodeInfo root = rootFor(DOUYIN::equals);
                if (root == null) return "no-current-root";
                try { return "inspect-" + android.util.Base64.encodeToString(VideoThoughts.publicPlayerClues(root)
                        .getBytes(java.nio.charset.StandardCharsets.UTF_8), android.util.Base64.URL_SAFE
                                | android.util.Base64.NO_WRAP | android.util.Base64.NO_PADDING); }
                finally { root.recycle(); }
            }
            VideoThoughts.Feed feed = readSelectedFeed(false);
            if (feed == null) return "no-readable-public-video";
            try {
                org.json.JSONObject found = new org.json.JSONObject().put("author", feed.author)
                        .put("title", feed.caption).put("playbackControl", feed.playback)
                        .put("fingerprint", ShootSelection.fingerprint(feed.author, feed.caption));
                return "visible-" + android.util.Base64.encodeToString(found.toString().getBytes(
                        java.nio.charset.StandardCharsets.UTF_8), android.util.Base64.URL_SAFE
                                | android.util.Base64.NO_WRAP | android.util.Base64.NO_PADDING);
            } catch (org.json.JSONException invalid) { return "no-readable-public-video"; }
        }
        if ("prepare_v2".equals(method) || "prepare_bili".equals(method)) {
            if (armed) return "disarm-first";
            selection = null;
            storyMedia.clear();
            try {
                ShootSelection found = ShootSelection.parse(argument);
                if (found.bili != bili) return "wrong-plan-platform";
                selection = found;
            }
            catch (Exception invalid) { return "invalid-selection"; }
            return "prepared-" + selection.id;
        }
        if (selection == null || selection.bili != bili || !selection.id.equals(argument)) return "selection-id-mismatch";
        if (state != State.IDLE || !unlocked() || launcher.isEmpty()
                || !launcher.equals(currentPackage())) return "requires-idle-unlocked-launcher";
        if (armed && !v2Armed) return "legacy-arm-active";
        if (bili && !selection.rehearsal.ready()) return "rehearsal-" + BiliRehearsal.NEXT[selection.rehearsal.step];
        if (bili && getPackageManager().getLaunchIntentForPackage(BiliPlayer.PKG) == null) return "bili-app-unavailable";
        Rect icon = launcherIcon(bili ? BiliPlayer.PKG : DOUYIN);
        if (icon == null) return bili ? "visible-bili-grid-icon-required" : "visible-douyin-icon-required";
        if ("arm_v2".equals(method) || "arm_bili".equals(method)) {
            if(muted())return "quiet";
            if (armed) return v2ArmStatus();
            updateDisplay();
            float height = display.width() * (1920f/1080);
            if (height > display.height()) return "portrait-9x16-crop-unavailable";
            float top = (display.height() - height)/2;
            crop.set(0, top, display.width(), top+height);
            sleep();
            enabledBeforeArm = enabled;
            roundTarget = bili ? BiliPlayer.PKG : DOUYIN;
            enabled = armed = v2Armed = true;
            pet.setMaster124(false);
            v2Error = "";
            pet.setAlpha(1);
            setForeground(launcher);
            dismissMenu();
            setHitEnabled(true);
            placeV2(0, PetScene.Stage.SLEEP, PetScene.Mood.SLEEPY);
            return v2ArmStatus();
        }
        if (!("shoot_v2".equals(method) || "shoot_bili".equals(method)) || !armed) return "arm-v2-required";
        if (!v2SleepReady) return v2ArmStatus();
        if (!safeTap(icon)) return "real-icon-outside-crop-safe-zone";
        RectF initialFootprint = pet.viewportAt(PetScene.Stage.SLEEP, true, 0, footX, footY);
        if (RectF.intersects(initialFootprint, new RectF(icon))) return "adjust-sleep-anchor";
        setHitEnabled(true);
        if (!beginTrial()) { releaseArm(); return "idle-witness-or-budget-required"; }
        long run = invalidatePending(State.SEARCH);
        final ShootTake take = new ShootTake(this, pet);
        shoot = take;
        take.selection = selection;
        take.origin = ShootTake.now();
        episode = take.id;
        // The raw Bilibili recording can include a launcher ad. Never count it as a watched clip.
        final int rawLimit = bili ? 44000 : 36000;
        episodeEndsAt = SystemClock.uptimeMillis() + rawLimit;
        shootBar.reset();
        shootStatus = "running-" + take.id;
        watchingFingerprint = null;
        searchMode = false;
        take.event("BEGIN", "audioMode", "postmix", "clock", "elapsedRealtime", "launcher", launcher,
                "screenWidth", display.width(), "screenHeight", display.height(),
                "cropTop", crop.top, "cropBottom", crop.bottom);
        if (bili) take.event("PLAYER_PROFILE", "package", BiliPlayer.PKG, "roles",
                selection.rehearsal.signature(), "rehearsed", true,
                "slot1", selection.slots[0].fingerprint, "slot2", selection.slots[1].fingerprint);
        take.event("ACT1", "state", "sleep");
        photoV2("sleep", 0);
        later(run, rawLimit+1, () -> fail("v2-raw-timeout"));
        later(run, 100, () -> introV2(run));
        return shootStatus;
    }

    private String v2ArmStatus() {
        if (!v2Error.isEmpty()) return v2Error;
        if (pet.rendererFailed()) return "renderer-failed";
        if (v2SleepReady) return "armed-v2-ready";
        if (pet.hasRequiredArt() && !v2PreparingSleep) {
            Rect icon = launcherIcon();
            if (icon == null || !safeTap(icon)) return "real-icon-outside-crop-safe-zone";
            RectF bounds = pet.viewportAt(PetScene.Stage.SLEEP, true, 0, footX, footY);
            if (!crop.contains(bounds) || RectF.intersects(bounds, new RectF(icon))) return "adjust-sleep-anchor";
            v2PreparingSleep = true;
            long run = generation;
            pet.lockFirstSpeechFrame(true);
            pet.setSpeechFrame(0, -1);
            pet.whenSpeechFrameCommitted(ok -> {
                if (!armed || !v2Armed || generation != run) return;
                v2PreparingSleep = false;
                if (ok) v2SleepReady = true;
                else v2Error = "sleep-present-failed";
                pet.lockFirstSpeechFrame(false);
            });
        }
        return "armed-v2-warming";
    }

    private boolean safeTap(Rect icon) {
        if (!crop.contains(new RectF(icon))) return false;
        float x = icon.exactCenterX(), y = icon.exactCenterY();
        boolean right = chooseSide(x, y, PetScene.Stage.TAP, TAP_CONTACT);
        PointF off = pet.contactOffset(PetScene.Stage.TAP, right, TAP_CONTACT);
        return crop.contains(pet.viewportAt(PetScene.Stage.TAP, right, TAP_CONTACT, x-off.x, y-off.y));
    }

    private void placeV2(int index, PetScene.Stage pose, PetScene.Mood mood) {
        int[] anchor = selection.feet[index];
        showPose(pose);
        setFoot(crop.left + crop.width()*anchor[0]/1000, crop.top + crop.height()*anchor[1]/1000, true);
        pet.setThought(null, mood);
    }

    private boolean frameBounds(PetScene.Stage pose, boolean facing, float phase, float x, float y, String name) {
        RectF box = pet.viewportAt(pose, facing, phase, x, y);
        if (!crop.contains(box)) { fail("outside-crop-" + name); return false; }
        shoot.event("FRAME_BOUNDS", "pose", name, "left", box.left, "top", box.top,
                "right", box.right, "bottom", box.bottom, "footX", x, "footY", y, "phase", phase);
        return true;
    }

    private void photoV2(String pose, int index) {
        shoot.event("PHOTO_READY", "pose", pose, "anchor", index+1, "footX", footX, "footY", footY,
                "cropTop", crop.top, "cropBottom", crop.bottom);
    }

    private void introV2(long run) {
        if (!isOn(run, launcher::equals)) return;
        Rect icon = launcherIcon();
        if (icon == null || !safeTap(icon)) { fail("real-icon-unavailable"); return; }
        float x = icon.exactCenterX(), y = icon.exactCenterY();
        boolean right = chooseSide(x, y, PetScene.Stage.TAP, TAP_CONTACT);
        PointF offset = pet.contactOffset(PetScene.Stage.TAP, right, TAP_CONTACT);
        if (biliRunning() && !(frameBounds(PetScene.Stage.SLEEP, faceRight, 0, footX, footY, "opening-sleep")
                && frameBounds(PetScene.Stage.WAKE, faceRight, 0, footX, footY, "wake")
                && frameBounds(PetScene.Stage.TAP, right, TAP_CONTACT, x-offset.x, y-offset.y, "icon-tap"))) return;
        shoot.event("ACT2", "state", "wake");
        showPose(PetScene.Stage.WAKE);
        int[] completed = {0};
        Runnable arrived = () -> {
            if (++completed[0] == 2 && current(run)) confirmTap(run, x, y, right, true);
        };
        shoot.onVoiceStart = () -> {
            shoot.event("ACT3", "state", "wake_speaking");
            animate(run, 0, 220, pet::setGestureProgress, () -> {
                shoot.event("ACT4", "state", "walk_speaking", "x", x, "y", y);
                walk(run, x-offset.x, y-offset.y, right, 5050, arrived);
            });
        };
        playPilot(ShootSelection.INTRO, false, arrived);
    }

    private VideoThoughts.Feed readSelectedFeed(boolean bili) {
        AccessibilityNodeInfo root = rootFor((bili ? BiliPlayer.PKG : DOUYIN)::equals);
        if (root == null) return null;
        try {
            if (!bili) return VideoThoughts.readSelected(root);
            BiliPlayer.Identity identity = biliIdentity(ShootBiliCamera.sample(root, display));
            VideoThoughts.Feed found = null;
            for (int i = 0; i < 2; i++) {
                BiliPlayer.Match match = matchBili(identity, i);
                if (!selection.rehearsal.verified(match)) continue;
                if (found != null) return null;
                ShootSelection.Slot slot = selection.slots[i];
                found = new VideoThoughts.Feed(new FeedText.Visible(slot.author, slot.title, "视频", false, match.playback));
            }
            return found;
        }
        finally { root.recycle(); }
    }

    private VideoThoughts.Feed latestWatched;
    private long latestVerifiedAt;

    private void scanV2(long run, int guard, java.util.function.Consumer<VideoThoughts.Feed> result) {
        ShootTake take = shoot;
        if (!current(run) || take == null || guard != watchGuard) return;
        take.network.execute(() -> {
            if (take.closed) return;
            VideoThoughts.Feed feed = null;
            try { feed = readSelectedFeed(take.selection.bili); } catch (RuntimeException disconnected) { /* fail closed */ }
            final VideoThoughts.Feed captured = feed;
            timer.post(() -> {
                if (shoot == take && !take.closed && current(run) && guard == watchGuard) result.accept(captured);
            });
        });
    }

    private void viewV2(long run, int guard, long deadline) {
        scanV2(run, guard, feed -> {
            int i = shoot.slot-1;
            ShootSelection.Slot expected = selection.slots[i];
            if (feed != null && !expected.matches(feed) && !(i == 1 && selection.slots[0].matches(feed))) {
                shoot.event("MISMATCH", "slot", i+1, "expected", expected.fingerprint,
                        "observed", ShootSelection.fingerprint(feed.author, feed.caption));
                fail("preselected-feed-mismatch-slot-" + (i+1));
                return;
            }
            boolean correct = expected.matches(feed);
            if (ShootTake.now() > deadline) {
                fail(correct ? "preselected-playback-not-confirmed" : "preselected-feed-unavailable");
                return;
            }
            if (!correct || !"pause-action".equals(feed.playback)) {
                shoot.event("WAIT_PLAYBACK", "slot", i+1, "sameIdentity", correct,
                        "control", feed == null ? "no-current-tree" : feed.playback);
                later(run, 90, () -> viewV2(run, guard, deadline));
                return;
            }
            latestWatched = feed;
            latestVerifiedAt = ShootTake.now();
            matchedV2(run, guard, i, expected, feed);
        });
    }

    private boolean freshV2() {
        return shoot != null && selection.slots[shoot.slot-1].matches(latestWatched)
                && "pause-action".equals(latestWatched.playback) && ShootTake.now()-latestVerifiedAt <= 1700;
    }

    private void monitorV2(long run, int guard, ShootSelection.Slot expected) {
        scanV2(run, guard, feed -> {
            if (!expected.matches(feed)) { fail("preselected-feed-changed-slot-" + shoot.slot); return; }
            if (!"pause-action".equals(feed.playback)) { fail("preselected-playback-interrupted"); return; }
            latestWatched = feed;
            latestVerifiedAt = ShootTake.now();
            later(run, 240, () -> monitorV2(run, guard, expected));
        });
    }

    private void matchedV2(long run, int guard, int i, ShootSelection.Slot expected, VideoThoughts.Feed actual) {
        ShootTake take = shoot;
        if (!crop.contains(pet.viewportAt(i == 0 ? PetScene.Stage.SHOCK : PetScene.Stage.EXISTENTIAL,
                true, 0, footX, footY))) { fail("adjust-reaction-anchor"); return; }
        if (biliRunning() && !frameBounds(i == 0 ? PetScene.Stage.SHOCK : PetScene.Stage.EXISTENTIAL,
                true, 0, footX, footY, i==0 ? "shock" : "existential")) return;
        take.event(i == 0 ? "ACT5" : "ACT7", "state", "watch", "slot", take.slot,
                "author", actual.author, "title", actual.caption, "fingerprint", expected.fingerprint,
                "playbackControl", actual.playback, "file", expected.clip.optString("file"),
                "sha256", expected.clip.optString("sha256"));
        long matched = ShootTake.now();
        later(run, 120, () -> monitorV2(run, guard, expected));
        later(run, 2400, () -> {
            if (!freshV2()) { fail("feed-not-verified-before-pose"); return; }
            take.event("WATCH_END", "slot", take.slot, "observedMs", ShootTake.now()-matched);
            boolean first = i == 0;
            PetScene.Stage pose = first ? PetScene.Stage.SHOCK : PetScene.Stage.EXISTENTIAL;
            PetScene.Mood mood = first ? PetScene.Mood.SURPRISED : PetScene.Mood.DISLIKE;
            showPose(pose);
            pet.setThought(null, mood);
            pet.lockFirstSpeechFrame(true);
            pet.setSpeechFrame(first ? -1 : 0, -1);
            pet.whenSpeechFrameCommitted(ok -> {
                if (!current(run)) return;
                if (!ok) { fail("reaction-present-failed"); return; }
                photoV2(pose.key, i+1);
                take.event("SFX", "name", first ? "scratch" : "gloom",
                        "file", first ? "sfx_record_scratch_boom.wav" : "sfx_gloom_hit.wav", "audioMode", "postmix");
                pet.lockFirstSpeechFrame(false);
                if (first) later(run, 155, () -> take.event("SFX", "name", "boing",
                        "file", "sfx_question_boing.wav", "audioMode", "postmix"));
                later(run, first ? 500 : 80, () -> {
                    if (!freshV2()) { fail("feed-not-verified-before-voice"); return; }
                    take.prepareAndPlay(expected.clip, mood, false, () -> fail("reaction-voice-frame"), () -> {
                        if (!current(run) || !freshV2()) {
                            if (current(run)) fail("feed-changed-after-voice");
                            return;
                        }
                        if (first) {
                            take.event("ACT6", "state", "push");
                            pushSelected(run, actual.fingerprint);
                        } else {
                            watchGuard++;
                            outroV2(run);
                        }
                    });
                });
            });
        });
    }

    private void outroV2(long run) {
        if (!isOn(run, this::onTarget)) return;
        state = State.RETURNING;
        shoot.returning = true;
        shoot.event("ACT8", "state", "return_home");
        if (!trialHome()) { fail("home-rejected"); return; }
        awaitSurface(run, launcher::equals, 12, () -> {
            shoot.event("HOME", "package", launcher);
            placeV2(3, PetScene.Stage.EAT_RICE, PetScene.Mood.HAPPY);
            if (!crop.contains(pet.viewportAt(PetScene.Stage.EAT_RICE, true, 0, footX, footY))
                    || !crop.contains(pet.viewportAt(PetScene.Stage.SLEEP, true, 0, footX, footY))) {
                fail("adjust-outro-anchor"); return;
            }
            if (biliRunning() && !(frameBounds(PetScene.Stage.EAT_RICE, true, 0, footX, footY, "rice")
                    && frameBounds(PetScene.Stage.SLEEP, true, 0, footX, footY, "tail-sleep"))) return;
            shoot.event("ACT9", "state", "eat_rice", "footX", footX, "footY", footY);
            playPilot(ShootSelection.OUTRO, true, () -> {
                if (!isOn(run, launcher::equals)) return;
                pet.whenSpeechFrameCommitted(empty -> {
                    if (!current(run)) return;
                    if (!empty) { fail("empty-bowl-present-failed"); return; }
                    photoV2("rice_consumed", 3);
                    showPose(PetScene.Stage.SLEEP);
                    pet.setThought(null, PetScene.Mood.SLEEPY);
                    pet.lockFirstSpeechFrame(true);
                    pet.setSpeechFrame(0, -1);
                    pet.whenSpeechFrameCommitted(asleep -> {
                        if (!current(run)) return;
                        if (!asleep) { fail("sleep-present-failed"); return; }
                        photoV2("sleep_zzz", 3);
                        shoot.event("ACT10", "state", "sleep_zzz");
                        pet.lockFirstSpeechFrame(false);
                        later(run, 1400, () -> {
                            if (!isOn(run, launcher::equals)) return;
                            long elapsed = ShootTake.now()-shoot.origin;
                            if (elapsed < 29000 || elapsed > (biliRunning() ? 44000 : 36000)) { fail("raw-duration-outside-limit"); return; }
                            shoot.event("END", "videos", 2, "voiceFiles", 4, "cues", 5, "durationMs", elapsed);
                            shootStatus = "completed-" + shoot.id;
                            shoot.close();
                            shoot = null;
                            releaseArm();
                            sleep();
                        });
                    });
                });
            });
        }, () -> fail("return-home-timeout"));
    }

    private Rect launcherIcon() { return launcherIcon(roundTarget); }

    private Rect launcherIcon(String target) {
        AccessibilityNodeInfo root = rootFor(launcher::equals);
        if (root == null) return null;
        try { return BiliPlayer.PKG.equals(target)
                ? LauncherTargets.biliIcon(root, launcher, display, getResources().getDisplayMetrics().density)
                : LauncherTargets.inspect(root, display, false).icon; }
        finally { root.recycle(); }
    }

    private void releaseArm() {
        restoreArmedState();
        syncVisibility();
    }

    private void restoreArmedState() {
        endTrial();
        if (v2Armed) {
            pet.setSpeechFrame(-1, -1);
            pet.lockFirstSpeechFrame(false);
            setFoot(cornerX, cornerY, true);
            v2Armed = v2SleepReady = v2PreparingSleep = false;
            watchGuard++;
            roundTarget = DOUYIN;
            storyMedia.clear();
        }
        armed = false;
        enabled = enabledBeforeArm;
        pet.setMaster124(true);
        pet.setAlpha(1);
        setHitEnabled(true);
    }

    private void shootWake(long run) {
        if (!isOn(run, launcher::equals)) return;
        shoot.event("ACT2", "state", "wake_stretch");
        showPose(PetScene.Stage.WAKE);
        pet.setThought(null, PetScene.Mood.CURIOUS);
        animate(run, 0, 1000, pet::setGestureProgress, () -> {
            showPose(PetScene.Stage.GREET);
            shoot.event("ACT3", "state", "greet");
            afterContactReady(run, () -> playPilot(ShootTake.INTRO, false, () -> shootWalk(run)));
        });
    }

    private void playPilot(String name, boolean eat, Runnable done) {
        try { shoot.prepareAndPlay(shoot.pilot(name), PetScene.Mood.HAPPY, eat,
                () -> fail("speech-first-frame-unavailable"), done); }
        catch (Exception unavailable) { fail("invalid-pilot-" + name); }
    }

    private void shootWalk(long run) {
        if (!isOn(run, launcher::equals)) return;
        Rect icon = launcherIcon();
        if (icon == null) { fail("launcher-icon-missing"); return; }
        float x = icon.exactCenterX(), y = icon.exactCenterY();
        boolean right = chooseSide(x, y, PetScene.Stage.TAP, TAP_CONTACT);
        PointF offset = pet.contactOffset(PetScene.Stage.TAP, right, TAP_CONTACT);
        shoot.event("ACT4", "state", "walk_to_douyin", "x", x, "y", y, "facing", right ? 1 : -1);
        int[] completed = {0};
        Runnable arrived = () -> {
            if (++completed[0] == 2) confirmTap(run, x, y, right, true);
        };
        try {
            org.json.JSONObject clip = shoot.pilot(ShootTake.WALK);
            walk(run, x - offset.x, y - offset.y, right, clip.getInt("durationMs"), arrived);
            shoot.play(clip, PetScene.Mood.HAPPY, false, arrived);
        } catch (Exception invalid) { fail("invalid-walk-clip"); }
    }

    private void shootReaction(long run, VideoThoughts.Feed feed) {
        final ShootTake take = shoot;
        take.event(take.slot == 1 ? "ACT5" : "ACT7", "state", "watch", "slot", take.slot,
                "author", feed.author, "caption", feed.caption, "fingerprint", feed.fingerprint);
        take.request("decision", feed, 1, reply -> {
            if (!sameShootFeed(run, feed)) return;
            if (reply == null || !"harness".equals(reply.optString("source"))) { fail("harness-decision-failed"); return; }
            String text = reply.optString("text");
            if (!text.startsWith("我") || text.codePointCount(0, text.length()) > 22) { fail("invalid-short-comment"); return; }
            final PetScene.Mood mood;
            try { mood = PetScene.Mood.valueOf(reply.getString("mood")); }
            catch (Exception invalid) { fail("invalid-mood"); return; }
            take.event("DECISION", "source", "harness", "slot", take.slot, "text", text, "mood", mood.name());
            take.request("voice", feed, 1, clip -> {
                if (!sameShootFeed(run, feed)) return;
                if (!ShootTake.validClip(clip) || !"harness".equals(clip.optString("source"))
                        || !clip.optString("file").equals(take.id + "/" + take.slot + "/clip/voice.wav")
                        || !text.equals(clip.optString("text"))) { fail("voice-unavailable"); return; }
                later(run, 350, () -> {
                    if (!sameShootFeed(run, feed)) return;
                    take.prepareAndPlay(clip, mood, false, () -> fail("speech-first-frame-unavailable"), () -> {
                        if (!current(run)) return;
                        if (take.slot == 1) {
                            // pushVideo validates this fingerprint before walking and at contact.
                            take.event("ACT6", "state", "push");
                            pushVideo(run, feed.fingerprint, 4);
                        } else if (sameShootFeed(run, feed)) {
                            shootHome(run);
                        }
                    });
                });
            });
        });
    }

    private boolean sameShootFeed(long run, VideoThoughts.Feed feed) {
        if (!isOn(run, roundTarget::equals)) return false;
        VideoThoughts.Feed visibleFeed = readCurrentFeed();
        if (visibleFeed != null && feed.author.equals(visibleFeed.author)
                && feed.caption.equals(visibleFeed.caption)) return true;
        fail("feed-changed");
        return false;
    }

    private void shootHome(long run) {
        if (!isOn(run, roundTarget::equals) || shoot.returning) return;
        shoot.returning = true;
        state = State.RETURNING;
        shoot.event("ACT8", "state", "return_home");
        if (!trialHome()) { fail("home-rejected"); return; }
        awaitSurface(run, launcher::equals, 20, () -> {
            shoot.event("HOME", "package", launcher);
            walk(run, cornerX, cornerY, true, () -> {
                if (!isOn(run, launcher::equals)) return;
                showPose(PetScene.Stage.EAT_RICE);
                pet.setSpeechFrame(0, 0);
                afterContactReady(run, () -> {
                    shoot.event("ACT9", "state", "eat_rice");
                    playPilot(ShootTake.EAT, true, () -> {
                        if (!isOn(run, launcher::equals)) return;
                        showPose(PetScene.Stage.SLEEP);
                        pet.setSpeechFrame(-1, -1);
                        pet.setThought(null, PetScene.Mood.SLEEPY);
                        afterContactReady(run, () -> {
                            shoot.event("ACT10", "state", "sleep_zzz");
                            later(run, 1830, () -> {
                                if (!isOn(run, launcher::equals)) return;
                                shoot.event("END", "videos", 2);
                                shootStatus = "completed-" + shoot.id;
                                shoot.close();
                                shoot = null;
                                sleep();
                                releaseArm();
                            });
                        });
                    });
                });
            });
        }, () -> fail("return-home-timeout"));
    }

    private void abortShoot(String reason) {
        if (shoot == null) return;
        shoot.event("ABORT", "reason", reason, "slot", shoot.slot);
        shootStatus = "aborted-" + shoot.id;
        shoot.close();
        shoot = null;
        releaseArm();
    }

    private final PlayTurn turn=new PlayTurn();
    private boolean trial, inStroke;
    private final StrokeFence strokeFence=new StrokeFence();
    private void interruptStroke(){
        strokeFence.cancel();
        blockUntilLeave=true;
        inStroke=false;
        cancelDrawing();
        sleep();
        syncVisibility();
    }
    private long offerUntil, lastOwner=-10000;
    private boolean canListen(){
        return visible && hitParams!=null && hit!=null && hit.isAttachedToWindow() &&
                (hitParams.flags & WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH)!=0 &&
                (hitParams.flags & WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE)==0;
    }
    private boolean trialSafe(){
        return turn.witnessed(elapsed()) && !muted() && enabled && unlocked() && visible && !contact && elapsed()>=ownerUntil &&
            ((inStroke && StrokeFence.trustedSource()) || canListen()) && (launcher.equals(foreground) || roundTarget.equals(foreground))
            && elapsed()-lastOwner>=3000;
    }
    private boolean beginTrial(){
        if(!StrokeFence.trustedSource())return false;
        if(trial || !turn.idle(elapsed()) || !trialSafe() || !reserve())return false;
        turn.cancel(); offerUntil=0; clearPassive();
        trial=true;
        return true;
    }
    private void endTrial(){
        if(!trial)return;
        trial=false; inStroke=false;
        giveBack(5000);
    }
    private void takeOver(boolean outside){
        lastOwner=elapsed();
        turn.touch(lastOwner,outside);
        if(trial){endTrial(); sleep();}
        if(armed && shoot==null)releaseArm();
        giveBack(5000);
    }
    private boolean trialAction(long duration){
        return trial && trialSafe() && leased() &&
            allowance.remaining(System.currentTimeMillis(),elapsed())>=duration;
    }
    private boolean trialHome(){
        return trialAction(500) && roundTarget.equals(currentPackage()) && performGlobalAction(GLOBAL_ACTION_HOME);
    }

    // Activity only asks for a later confirmation, in situ, on the public player.
    void startOneDemo() {
        dropSalt();
        enableDaily();
        offerUntil=elapsed()+60000;
    }
    private void offerPage(){
        final VideoThoughts.Feed feed=viewed;
        final String pkg=viewedPackage;
        final int win=viewedWindow;
        if(feed==null || !DailySurface.video(pkg) || !pkg.equals(foreground) || feed.ad ||
                elapsed()-viewedAt>4000 || sampledDetail && BiliPlayer.PKG.equals(pkg) || muted())return;
        offerUntil=0;
        boolean ready=canListen() && turn.witnessed(elapsed());
        android.app.AlertDialog.Builder ask=new android.app.AlertDialog.Builder(this)
            .setTitle("让我试刷一条？")
            .setMessage((DOUYIN.equals(pkg)?"抖音":"哔哩哔哩")+" · "+feed.author+"\n"+feed.caption+
            (ready?"\n我先看至少 15 秒，只翻一次。碰屏幕就停，不开录。":"\n还没确认我能感知你接手。请在视频区轻触，播放后再点我的肚皮。"))
            .setNegativeButton("只陪看",null);
        if(ready)ask.setPositiveButton("这条交给你",(d,i)->{
            if(!trial && !armed && master==null && canListen() && unlocked() && foreground.equals(pkg)
                && turn.confirm(elapsed(),pkg,win,feed.fingerprint)){
                riceNapOwner=-1;ownerUntil=elapsed()+2000;
            }
        });
        dialog(ask);
    }
    private boolean samePublicClip(String pkg,String fingerprint,int window){
        AccessibilityNodeInfo fresh=rootFor(pkg::equals);
        if(fresh==null)return false;
        try{
            if(fresh.getWindowId()!=window)return false;
            if(DOUYIN.equals(pkg)){
                if(!MasterFeedGate.recommendedHome(fresh))return false;
                VideoThoughts.Feed clip=VideoThoughts.read(fresh,true,true);
                return clip!=null && !clip.ad && fingerprint.equals(clip.fingerprint);
            }
            if(!BiliPlayer.PKG.equals(pkg))return false;
            BiliStory clip=BiliStory.daily(BiliCamera.sample(fresh,display));
            return clip!=null && !clip.paused && fingerprint.equals(VideoThoughts.publicFingerprint(clip.author,clip.title));
        }finally{fresh.recycle();}
    }
    private boolean maybePage(String pkg,VideoThoughts.Feed feed){
        if(!turn.pending())return false;
        boolean safe=canListen() && leased() && !muted() && !feed.ad && !trial && !armed &&
            master==null && !contact && state==State.IDLE && rest==Rest.SLEEP &&
            (!BiliPlayer.PKG.equals(pkg)||!sampledDetail) && elapsed()-lastOwner>=2000 &&
            pkg.equals(currentPackage());
        if(!turn.consume(elapsed(),pkg,viewedWindow,feed.fingerprint,safe,
                allowance.remaining(System.currentTimeMillis(),elapsed())))return false;
        AccessibilityNodeInfo root=rootFor(pkg::equals);
        boolean accepted;
        try{
            accepted=new ClipPager().advance(root,pkg,viewedWindow,()->leased() && !muted() && canListen() &&
                samePublicClip(pkg,feed.fingerprint,viewedWindow) && elapsed()-viewedAt<500 &&
                allowance.remaining(System.currentTimeMillis(),elapsed())>=1000);
        }finally{if(root!=null)root.recycle();}
        if(accepted){
            // No claim that the page changed. Only a fresh recognized clip gets a reaction.
            clearPassive();forgetView();observing=false;
            gesture(PetScene.Stage.PUSH,PetScene.Mood.CURIOUS,"我试试下一条。");
        }else giveBack(5000);
        return true;
    }



    private void startDemo(boolean directlyFromPet) {
        if (armed || shoot != null || !unlocked() || state != State.IDLE) return;
        if (master==null || !launcher.equals(currentPackage()) || !beginTrial()){
            fail("idle-witness-or-budget-required");return;
        }
        if (!directlyFromPet || master.beginMs == 0 || !master.allTouches()) {
            fail("desktop-sequence-incomplete"); return;
        }
        updateDisplay();
        enabled = true;
        long run = invalidatePending(State.SEEK_HOME);
        if (directlyFromPet) Log.i(TAG, "PetTouch START_DEMO directlyFromPet=true run=" + run);
        episode = master == null ? java.util.UUID.randomUUID().toString() : master.id;
        watchingFingerprint = null;
        watchingSince = 0;
        long budget = master == null ? 3 * 60_000L
                : Math.max(0, master.beginMs + 75000 - SystemClock.elapsedRealtime());
        episodeEndsAt = SystemClock.uptimeMillis() + budget;
        if (master == null) {
            showPose(PetScene.Stage.SLEEP);
            setFoot(cornerX, cornerY, true);
        }
        String active = currentPackage();
        setForeground(active);
        if (!launcher.equals(active) && !trialHome()) {
            fail("回不了桌面，先睡啦。");
            return;
        }
        awaitSurface(run, launcher::equals, 16, () ->
                later(run, directlyFromPet ? 0 : 720, () -> awaitRenderer(run, 50)),
                () -> fail("没等到桌面，先睡啦。"));
    }

    private void awaitRenderer(long run, int attempts) {
        if (!isOn(run, launcher::equals)) return;
        if (pet.hasRequiredArt() && pet.hasCalibratedContact(PetScene.Stage.TAP)
                && pet.hasCalibratedContact(PetScene.Stage.SWIPE)) {
            if (master == null) wake(run);
            else {
                state = State.SEARCH;
                searchMode = false;
                Rect icon = launcherIcon();
                if (icon == null) { fail("visible-icon-missing"); return; }
                master.event(master.bili ? "WALK_TO_BILI" : "WALK_TO_DOUYIN", "x", icon.centerX(), "y", icon.centerY());
                showIconTap(run, icon, true);
            }
        } else if (attempts > 0) {
            later(run, 200, () -> awaitRenderer(run, attempts - 1));
        } else {
            Log.e(TAG, "Live2D overlay did not become ready");
            sleep();
        }
    }

    private void wake(long run) {
        if (!isOn(run, launcher::equals)) return;
        state = State.SEARCH;
        searchMode = false;
        searchEntryPressed = false;
        pageDirection = 1;
        pageTurns = 0;
        scannedPages.clear();
        later(run, Math.max(0, episodeEndsAt - SystemClock.uptimeMillis()), this::returnToCorner);
        showPose(PetScene.Stage.WAKE);
        pet.setThought(null, PetScene.Mood.CURIOUS);
        pet.setGestureProgress(0);
        animate(run, 0, 825, pet::setGestureProgress, () -> findIcon(run, 3));
    }

    private void findIcon(long run, int noRootRetries) {
        if (!current(run)) return;
        AccessibilityNodeInfo root = rootFor(p -> searchMode ? isSearchSurface(p) : launcher.equals(p));
        if (root == null) {
            if (noRootRetries > 0) {
                later(run, 220, () -> findIcon(run, noRootRetries - 1));
            } else {
                fail("桌面切走了，先等等。");
            }
            return;
        }
        LauncherTargets.Page page;
        try {
            page = new LauncherTargets.Page();
            if (BiliPlayer.PKG.equals(roundTarget)) {
                page.icon = LauncherTargets.biliIcon(root, launcher, display, getResources().getDisplayMetrics().density);
            } else page = LauncherTargets.inspect(root, display, false);
        } finally {
            root.recycle();
        }

        Log.i(TAG, "Scanned visible launcher page, target=" + (page.icon != null));
        if (page.icon != null) {
            showIconTap(run, page.icon, true);
            return;
        }
        if (trial || BiliPlayer.PKG.equals(roundTarget)) {
            fail("请先把哔哩哔哩图标放到当前桌面。");
            return;
        }
        if (searchMode) {
            findSearchResult(run, 0, false);
            return;
        }
        if (++pageTurns > MAX_PAGE_TURNS) {
            openSearch(run, page.search);
            return;
        }
        if (!scannedPages.add(page.signature)) {
            if (pageDirection < 0) {
                openSearch(run, page.search);
                return;
            }
            scannedPages.clear();
            scannedPages.add(page.signature);
            pageDirection = -1;
        }
        turnDesktopPage(run);
    }

    private void turnDesktopPage(long run) {
        if (!isOn(run, launcher::equals)) return;
        boolean right = pageDirection < 0;
        float fromX = display.width() * (right ? .17f : .83f);
        float toX = display.width() * (right ? .80f : .20f);
        float y = display.height() * .56f;
        moveToGestureStart(run, fromX, y, right, () ->
                swipeMotion(run, fromX, y, toX, y, 460, right, launcher::equals, () -> true,
                        () -> later(run, 780, () -> findIcon(run, 3))));
    }

    private void openSearch(long run, Rect search) {
        if (!isOn(run, launcher::equals)) return;
        searchMode = true;
        if (search != null) {
            showIconTap(run, search, false);
            return;
        }
        boolean right = faceRight;
        float x = display.width() * .48f;
        float y = display.height() * .80f;
        moveToGestureStart(run, x, y, right, () ->
                swipeMotion(run, x, y, x, display.height() * .40f, 460, right,
                        launcher::equals, () -> true, () -> later(run, 650,
                                () -> findSearchResult(run, 0, false))));
    }

    private void findSearchResult(long run, int attempts, boolean typed) {
        if (!current(run)) return;
        if (attempts >= 9) {
            fail("没找到抖音图标，先睡啦。");
            return;
        }
        LauncherTargets.Page page = null;
        AccessibilityNodeInfo root = rootFor(this::isSearchSurface);
        if (root != null) {
            try {
                page = LauncherTargets.inspect(root, display, !typed);
            } finally {
                root.recycle();
            }
        }
        if (page != null && page.icon != null) {
            showIconTap(run, page.icon, true);
            return;
        }

        boolean entered = typed || (page != null && page.enteredQuery);
        if (!entered && !searchEntryPressed && page != null && page.search != null) {
            showIconTap(run, page.search, false);
            return;
        }
        later(run, 470, () -> findSearchResult(run, attempts + 1, entered));
    }

    private boolean isSearchSurface(String name) {
        return launcher.equals(name) || ("com.miui.home".equals(launcher) && XIAOMI_SEARCH.equals(name));
    }

    private void showIconTap(long run, Rect target, boolean appIcon) {
        float x = target.exactCenterX();
        float y = target.exactCenterY();
        boolean right = chooseSide(x, y, PetScene.Stage.TAP, TAP_CONTACT);
        PointF offset = pet.contactOffset(PetScene.Stage.TAP, right, TAP_CONTACT);
        walk(run, x - offset.x, y - offset.y, right,
                () -> confirmTap(run, x, y, right, appIcon));
    }

    private void confirmTap(long run, float x, float y, boolean right, boolean appIcon) {
        if (!current(run)) return;
        Predicate<String> allowed = searchMode ? this::isSearchSurface : launcher::equals;
        AccessibilityNodeInfo root = rootFor(allowed);
        if (root == null) {
            fail("图标不在眼前了。");
            return;
        }
        LauncherTargets.Page page;
        try {
            page = new LauncherTargets.Page();
            if (BiliPlayer.PKG.equals(roundTarget)) {
                page.icon = LauncherTargets.biliIcon(root, launcher, display, getResources().getDisplayMetrics().density);
            } else page = LauncherTargets.inspect(root, display, false);
        } finally {
            root.recycle();
        }
        if (appIcon && (page.icon == null || !page.icon.contains((int) x, (int) y))) {
            if (shoot != null || master != null) { fail("launcher-icon-moved"); return; }
            findIcon(run, 2);
            return;
        }
        showPose(PetScene.Stage.TAP);
        pet.setGestureProgress(0);
        animate(run, 0, 210, fraction -> pet.setGestureProgress(ease(fraction) * TAP_CONTACT),
                () -> afterContactReady(run, () -> tapMotion(run, x, y, allowed, appIcon)));
    }

    private void afterContactReady(long run, Runnable action) {
        pet.whenPosePresented(presented -> {
            if (!current(run)) return;
            if (presented) action.run();
            else fail("动作还没准备好，先歇歇。");
        });
    }

    private void tapMotion(long run, float x, float y, Predicate<String> allowed, boolean appIcon) {
        if (!isOn(run, allowed)) return;
        if (!appIcon) {fail("no-search");return;}
        if (appIcon) {
            Rect currentIcon = launcherIcon();
            if (currentIcon == null || Math.abs(currentIcon.exactCenterX()-x) > 1
                    || Math.abs(currentIcon.exactCenterY()-y) > 1) { fail("launcher-icon-moved"); return; }
        }
        if (master != null && (master.tapped || !appIcon)) { fail("unexpected-icon-contact"); return; }
        if (shoot != null && shoot.tapped) { fail("duplicate-tap"); return; }
        if (appIcon && biliRunning()) {
            Rect icon = launcherIcon(BiliPlayer.PKG);
            if (icon == null || icon.exactCenterX() != x || icon.exactCenterY() != y || !safeTap(icon)) {
                fail("launcher-icon-moved"); return;
            }
            shoot.event("LAUNCHER_ICON", "label", "哔哩哔哩", "package", BiliPlayer.PKG, "left", icon.left,
                    "top", icon.top, "right", icon.right, "bottom", icon.bottom, "x", x, "y", y);
        }
        if (appIcon) state = State.OPENING;
        else searchEntryPressed = true;
        Path path = new Path();
        path.moveTo(x, y);
        long contactTime = SystemClock.uptimeMillis() + GESTURE_LEAD_MS;
        if (!dispatch(run, path, contactTime, 72, () -> {
            if (appIcon) {
                Log.i(TAG, "Tapped real launcher icon");
                later(run, 200, () -> awaitSurface(run, roundTarget::equals, 22,
                        () -> watchEdge(run, null),
                        () -> fail("这次没等到选中的应用打开。")));
            } else {
                later(run, 450, () -> findSearchResult(run, 0, false));
            }
        })) return;

        if (master != null) {
            master.tapped = true;
            masterGesture("tap", contactTime, x, y, x, y, 72, TAP_CONTACT);
        }
        if (shoot != null) {
            shoot.tapped = true;
            logContact(run, "tap", contactTime, x, y, x, y, 72, TAP_CONTACT);
        }
        animateAt(run, contactTime, 250, fraction -> {
            float release = clamp((fraction * 250 - 88) / 162, 0, 1);
            pet.setGestureProgress(TAP_CONTACT + (1 - TAP_CONTACT) * ease(release));
            trace(x, y, x, y, fraction, true);
        }, pet::clearGestureTrace);
    }

    private void watchEdge(long run, String previousFingerprint) {
        if (!isOn(run, roundTarget::equals)) return;
        if (shoot == null && state == State.OPENING) Log.i(TAG, "PetTouch VIDEO_FOREGROUND package=" + roundTarget);
        if (biliRunning()) shoot.event("PUBLIC_PLAYER_FOREGROUND", "package", BiliPlayer.PKG, "slot", shoot.slot);
        if (master != null && master.feedStart == 0) {
            master.feedStart = SystemClock.elapsedRealtime();
            master.event(master.bili ? "BILI_FOREGROUND" : "DOUYIN_FOREGROUND", "package", roundTarget);
        }
        state = State.WATCH;
        lastThought = null;
        if (v2Running()) {
            placeV2(shoot.slot, PetScene.Stage.WATCH, PetScene.Mood.CURIOUS);
            latestWatched = null;
            viewV2(run, ++watchGuard, ShootTake.now()+(biliRunning()?(shoot.slot==1?11000:4500):3000));
            return;
        }
        boolean dock = portraitBili(roundTarget);
        float x = dock ? watchX() : clamp(cornerX, dp(55), display.width() - dp(55));
        float y = dock ? watchY() : display.height() * .71f;
        boolean facing = dock ? x < display.width() * .5f : !faceRight;
        if (master != null) {
            Master124 take = master;
            take.watchArrived = false;
            walk(run, x, y, facing, 740, () -> {
                if (!isOn(run, roundTarget::equals)) return;
                showPose(PetScene.Stage.WATCH);
                take.watchArrived = true;
            });
            // Capture only a fresh, eligible public card. Real bridge time overlaps the
            // on-screen walk to the viewing spot; comments wait for arrival and a recheck.
            later(run, 120, () -> readVideo(run, previousFingerprint, 18));
            return;
        }
        walk(run, x, y, facing, () -> {
            showPose(PetScene.Stage.WATCH);
            pet.setThought(null, PetScene.Mood.CURIOUS);
            later(run, 800, () -> readVideo(run, previousFingerprint, 18));
        });
    }

    private void readVideo(long run, String previousFingerprint, int attempts) {
        if (!isOn(run, roundTarget::equals)) return;
        long now = SystemClock.uptimeMillis();
        long remaining = episodeEndsAt - now;
        if (remaining <= 0) {
            returnToCorner();
            return;
        }

        VideoThoughts.Feed observed = readCurrentFeed();
        if (observed == null || observed.fingerprint.equals(previousFingerprint)) {
            if (attempts > 0) {
                later(run, 260, () -> readVideo(run, previousFingerprint, attempts - 1));
            } else {
                if (shoot != null || master != null) fail("no-distinct-public-feed");
                else sleep();
            }
            return;
        }

        if (!observed.fingerprint.equals(watchingFingerprint)) {
            watchingFingerprint = observed.fingerprint;
            watchingSince = now;
            lastThought = null;
            pet.setThought(null, PetScene.Mood.CURIOUS);
            Log.i(TAG, "Read a distinct visible feed entry");
        }
        if (master != null) {
            masterReaction(run, observed, remaining);
            return;
        }
        if (shoot != null) {
            shootReaction(run, observed);
            return;
        }
        thoughts.decide(observed, episode, now - watchingSince, remaining, reply -> {
            if (!isOn(run, roundTarget::equals)) return;
            VideoThoughts.Feed stillVisible = readCurrentFeed();
            if (stillVisible == null || !observed.fingerprint.equals(stillVisible.fingerprint)) {
                if (attempts > 0) later(run, 260,
                        () -> readVideo(run, previousFingerprint, attempts - 1));
                else returnToCorner();
                return;
            }
            if (reply == null) {
                statusThenRest(run, "大肥鱼 Harness 暂时连不上。");
                return;
            }

            lastThought = reply;
            showThought(reply);
            long delay = Math.min(reply.dwellMs, Math.max(0, episodeEndsAt - SystemClock.uptimeMillis()));
            Log.i(TAG, "Displayed Harness reaction; action=" + reply.action + " dwell=" + delay);
            later(run, delay, () -> followDecision(run, observed, reply));
        });
    }

    private void masterGesture(String kind, long contactUptime, float x0, float y0,
                               float x1, float y1, long duration, float phase) {
        Master124 take = master;
        long delay = Math.max(0, contactUptime - SystemClock.uptimeMillis());
        take.event("GESTURE_DISPATCH", "kind", kind, "stage", "tap".equals(kind) ? "TAP" : "PUSH",
                "source", "dispatchGesture-accepted", "contactElapsedMs", SystemClock.elapsedRealtime() + delay,
                "contactUptimeMs", contactUptime, "x0", x0, "y0", y0, "x1", x1, "y1", y1,
                "phase", phase, "facing", faceRight ? 1 : -1, "durationMs", duration);
        later(generation, delay, () -> take.event("GESTURE_CONTACT", "kind", kind,
                "source", "scheduled-stroke-contact", "inputCount", 1, "x", x0, "y", y0));
    }

    private void masterReaction(long run, VideoThoughts.Feed feed, long remaining) {
        Master124 take = master;
        if (take.pins != null && !feed.fingerprint.equals(take.slot == 1
                ? take.pins.substring(0,64) : take.pins.substring(65))) {
            fail("preflight-fingerprint-mismatch"); return;
        }
        take.event("PUBLIC_FEED", "fingerprint", feed.fingerprint, "author", feed.author, "caption", feed.caption);
        take.event("HARNESS_REQUEST", "fingerprint", feed.fingerprint, "endpointPort", 0);
        thoughts.decide(feed, episode, SystemClock.uptimeMillis() - watchingSince, remaining,
                reply -> masterShowReply(run, take, feed, reply));
    }

    private void masterShowReply(long run, Master124 take, VideoThoughts.Feed feed, VideoThoughts.Result reply) {
            if (salt!=null || !current(run) || master != take) return;
            if (reply == null) { fail("real-harness-unavailable"); return; }
            if (!take.watchArrived) { later(run, 60, () -> masterShowReply(run, take, feed, reply)); return; }
            if (!sameShootFeed(run, feed)) return;
            String line = reply.responseText;
            if (line.isEmpty() || line.codePointCount(0, line.length()) > 18
                    || !line.equals(line.trim()) || !FeedText.normalize(line).equals(line)) {
                fail("invalid-live-short-comment"); return;
            }
            take.event("DECISION", "source", "harness", "action", reply.action.name(), "text", line,
                    "dwellMs", reply.dwellMs, "mood", reply.mood.name(), "fingerprint", feed.fingerprint);
            lastThought = reply;
            pet.setInteractionThought(line, PetScene.Mood.valueOf(reply.mood.name()));
            pet.whenSpeechFrameCommitted(committed -> {
                if (!current(run) || master != take) return;
                if (!committed || !pet.drewText(line)) { fail("comment-not-drawn"); return; }
                if (!sameShootFeed(run, feed)) return;
                if (take.bili) {
                    try {
                        org.json.JSONObject geometry = watchGeometry(feed.fingerprint);
                        take.event("WATCH_BOUNDS", "geometry", geometry);
                        if (!geometry.optBoolean("bubbleFits", false)) { fail("comment-outside-watch-reserve"); return; }
                    }
                    catch (org.json.JSONException invalid) { fail("watch-geometry-unavailable"); return; }
                }
                take.event("COMMENT_DRAWN", "source", "harness", "text", line, "action", reply.action.name(),
                        "fingerprint", feed.fingerprint);
                long now = SystemClock.elapsedRealtime();
                long deadline = now + 4400;
                if (take.slot == 2) deadline = Math.max(deadline, Math.max(take.feedStart + 24500, take.beginMs + 46100));
                masterReadHold(run, feed, deadline, () -> {
                    if (take.slot == 1) {
                        if (reply.action == VideoThoughts.Action.STOP) { fail("first-autonomous-stop"); return; }
                        take.event("PUSH_PLAN", "autonomousAction", reply.action.name(), "driver",
                                reply.action == VideoThoughts.Action.NEXT ? "autonomous-next" : "explicit-master-advance",
                                "stage", "PUSH");
                        pushVideo(run, feed.fingerprint, 0);
                    } else masterHome(run);
                });
            });
    }

    private void masterReadHold(long run, VideoThoughts.Feed feed, long deadline, Runnable done) {
        long remaining = deadline - SystemClock.elapsedRealtime();
        if (remaining <= 0) {
            done.run();
            return;
        }
        later(run, Math.min(1100, remaining), () -> {
            if (sameShootFeed(run, feed)) masterReadHold(run, feed, deadline, done);
        });
    }

    private void masterHome(long run) {
        if (!isOn(run, roundTarget::equals)) return;
        Master124 take = master;
        state = State.RETURNING;
        take.event("RETURN_HOME");
        if (!trialHome()) { fail("home-rejected"); return; }
        awaitSurface(run, launcher::equals, 18, () -> {
            take.event("HOME", "package", launcher);
            pet.setThought(null, PetScene.Mood.CALM);
            float x = display.width() * .23f;
            float y = display.height() * .81f;
            walk(run, x, y, true, 1000, () -> masterRice(run, take));
        }, () -> fail("return-home-timeout"));
    }

    private void masterRice(long run, Master124 take) {
        if (!isOn(run, launcher::equals)) return;
        showPose(PetScene.Stage.EAT_RICE);
        pet.lockFirstSpeechFrame(true);
        pet.setSpeechFrame(0, 0);
        pet.setInteractionThought(Master124.RICE_LINE, PetScene.Mood.HAPPY);
        pet.whenSpeechFrameCommitted(committed -> {
            if (!current(run) || master != take) return;
            if (!committed || !pet.drewText(Master124.RICE_LINE)) { fail("full-bowl-not-presented"); return; }
            take.event("RICE_FULL", "mouth", 0, "eaten", 0, "text", Master124.RICE_LINE, "source", "frame-commit");
            later(run, 650, () -> {
                if (!isOn(run, launcher::equals)) return;
                take.event("RICE_START", "durationMs", 3800);
                pet.lockFirstSpeechFrame(false);
                animate(run, 0, 3800, progress -> {
                    float chew = (float) Math.pow(Math.sin(Math.PI * progress * 5), 2);
                    pet.setSpeechFrame(.18f * chew, progress);
                }, () -> {
                    pet.setSpeechFrame(0, 1);
                    pet.whenSpeechFrameCommitted(empty -> {
                        if (!current(run) || master != take) return;
                        if (!empty) { fail("empty-bowl-not-presented"); return; }
                        take.event("RICE_EMPTY", "eaten", 1, "mouth", 0, "source", "frame-commit");
                        later(run, 850, () -> masterSleep(run, take));
                    });
                });
            });
        });
    }

    private void masterSleep(long run, Master124 take) {
        if (!isOn(run, launcher::equals)) return;
        showPose(PetScene.Stage.SLEEP);
        pet.setSpeechFrame(-1, -1);
        pet.setThought(null, PetScene.Mood.SLEEPY);
        pet.whenSpeechFrameCommitted(committed -> {
            if (!current(run) || master != take) return;
            if (!committed) { fail("sleep-not-presented"); return; }
            take.event("SLEEP_ZZZ", "source", "frame-commit");
            long hold = Math.max(2150, take.beginMs + 55500 - SystemClock.elapsedRealtime());
            later(run, hold, () -> {
                if (!isOn(run, launcher::equals)) return;
                releaseMaster("END", "two-real-comments");
                sleep();
                syncVisibility();
            });
        });
    }

    private void followDecision(long run, VideoThoughts.Feed observed, VideoThoughts.Result reply) {
        if (!isOn(run, roundTarget::equals)) return;
        if (SystemClock.uptimeMillis() >= episodeEndsAt) {
            returnToCorner();
            return;
        }
        VideoThoughts.Feed visibleFeed = readCurrentFeed();
        if (visibleFeed == null || !observed.fingerprint.equals(visibleFeed.fingerprint)) {
            readVideo(run, null, 12);
        } else if (reply.action == VideoThoughts.Action.NEXT) {
            pushVideo(run, observed.fingerprint, 10);
        } else if (reply.action == VideoThoughts.Action.STOP) {
            returnToCorner();
        } else {
            rememberSeen(roundTarget + ":" + observed.fingerprint);
            sleep();
        }
    }

    private void statusThenRest(long run, String status) {
        lastThought = null;
        pet.setThought(status, PetScene.Mood.SLEEPY);
        later(run, 2200, this::returnToCorner);
    }

    private VideoThoughts.Feed readCurrentFeed() {
        return BiliPlayer.PKG.equals(roundTarget) ? readBili() : readDouyin();
    }

    private VideoThoughts.Feed readDouyin() {
        AccessibilityNodeInfo root = rootFor(DOUYIN::equals);
        if (root == null) return null;
        try {
            String prefix = DOUYIN + ":id/";
            boolean detail = BiliCamera.hasVisibleId(root, prefix + "qat")
                    && BiliCamera.hasVisibleId(root, prefix + "back_btn")
                    && BiliCamera.hasVisibleId(root, prefix + "user_avatar");
            if (!detail && !MasterFeedGate.recommendedHome(root)) return null;
            return VideoThoughts.read(root, true, master == null && shoot == null);
        } finally {
            root.recycle();
        }
    }

    private VideoThoughts.Feed readBili() {
        AccessibilityNodeInfo root = rootFor(BiliPlayer.PKG::equals);
        long start = SystemClock.elapsedRealtime();
        BiliStory story = null;
        if (root != null) {
            try { story = BiliStory.read(BiliCamera.sample(root, display)); }
            finally { root.recycle(); }
        }
        long now = SystemClock.elapsedRealtime();
        if (now-start > 1800 || !unlocked() || !BiliPlayer.PKG.equals(currentPackage())) story = null;
        boolean playing = progress.observe(story, now);
        if (story == null) { publicWitness = "unavailable"; return null; }
        VideoThoughts.Feed feed = new VideoThoughts.Feed(
                new FeedText.Visible(story.author, story.title, "哔哩哔哩视频", false));
        publicWitness = (playing ? "playing-" : story.paused ? "paused-" : "unconfirmed-") + feed.fingerprint;
        return playing ? feed : null;
    }

    private boolean stillDailyWindow(int id) {
        AccessibilityNodeInfo root=getRootInActiveWindow();
        if(root==null)return false;
        try { return root.getWindowId()==id && BiliPlayer.PKG.equals(String.valueOf(root.getPackageName())); }
        finally { root.recycle(); }
    }

    private String dailyKey(String pkg, VideoThoughts.Feed feed) {
        return pkg+":"+feed.fingerprint+(BiliPlayer.PKG.equals(pkg) && sampledDetail ? ":"+localDetailKey : "")
                +(BiliPlayer.PKG.equals(pkg) && reviewOnly ? ":"+reviewWindow+":"+workMark : "");
    }

    private VideoThoughts.Feed readDailyBili() {
        workMark="";reviewWindow=-1;
        long start = SystemClock.elapsedRealtime();
        AccessibilityNodeInfo root = rootFor(BiliPlayer.PKG::equals);
        BiliStory clip = null;
        BiliDetails detail=null;
        int window=-1;
        dailyDetailReason="no-active-root";
        dailyRoleTrace="no-confirmed-detail";
        if (root != null) {
            try {
                window=root.getWindowId();
                if (window>=0 && (window==detailWindow || BiliDetails.ACTIVITY.contentEquals(
                        root.getClassName()==null ? "" : root.getClassName()))) {
                    detail=BiliDetails.sample(root,display);
                    clip=detail.clip;
                    dailyDetailReason=detail.reason;
                    dailyRoleTrace=detail.trace.toString();
                } else {
                    clip=BiliStory.daily(BiliCamera.sample(root, display));
                    dailyDetailReason=clip!=null ? "story" : BiliCamera.hasVisibleId(root,BiliPlayer.PREFIX+"video_area")
                            ? "detail-window-unconfirmed" : "no-public-player";
                }
                if(clip!=null && reviews.active()){
                    workMark=identity.sample(root,detail!=null);
                    reviewWindow=window;
                }
            } finally { root.recycle(); }
        }
        boolean sameWindow=window>=0 && stillDailyWindow(window);
        boolean screenUnlocked=unlocked();
        long now=SystemClock.elapsedRealtime();
        String invalid=null;
        if(now-start>1800) invalid="sample-over-budget";
        else if(!screenUnlocked) invalid="locked";
        else if(window>=0 && !sameWindow) invalid="active-window-changed";
        if(invalid!=null){clip=null;detail=null;dailyDetailReason=invalid;dailyRoleTrace=invalid;}
        dailySampledAt=now;
        sampledDetail=detail!=null;
        localDetailKey=clip!=null && sampledDetail ? ShootSelection.digest(detail.publication.getBytes(
                java.nio.charset.StandardCharsets.UTF_8)) : "";
        if(reviews.active() && (!lastReviewWork.equals(workMark) || reviewWindow!=lastReviewWindow)){
            dailyProgress.reset();detailProgress.reset();dailyMedia.clear();
            lastReviewWork=workMark;lastReviewWindow=reviewWindow;
        }
        boolean playing=dailyProgress.observe(sampledDetail ? null : clip,now);
        String titleHash = clip == null ? "" : ShootSelection.digest(clip.title.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        if (!titleHash.equals(dailyTitleHash)) dailyMedia.clear();
        dailyTitleHash = titleHash;
        if (clip==null) { detailProgress.reset(); dailyWitness="unavailable"; return null; }
        if (detail==null) detailProgress.reset();
        VideoThoughts.Feed feed = new VideoThoughts.Feed(new FeedText.Visible(clip.author, clip.title, "哔哩哔哩视频", false));
        String publicKey=dailyKey(BiliPlayer.PKG,feed);
        if (!publicKey.equals(lastReactedClip)) {
            dailyMedia.clear();
            lastReactedClip = publicKey;
            dailyWakeMotion(true);
        }
        if (detail!=null) {
            if (detail.reading==null) detailProgress.reset();
            else dailyDetailReason=detailProgress.observe(publicKey+"|"+window,detail.reading,now);
            playing="playing".equals(dailyDetailReason);
            boolean paused="paused".equals(dailyDetailReason);
            dailyWitness=(playing ? "playing-" : paused ? "paused-" : "unconfirmed-")+feed.fingerprint;
            return playing ? feed : null;
        }
        BiliPlayer.Identity auxiliary = dailyMedia.observe(clip, titleHash, now);
        boolean paused = clip.paused || dailyMedia.paused(titleHash, now);
        if (paused) playing = false;
        else if (!reviews.active() && !playing && "pause-action".equals(auxiliary.evidence.playback)) {
            dailyWitness = "assisted-playing-" + feed.fingerprint;
            return feed;
        }
        dailyWitness = (playing ? "playing-" : paused ? "paused-" : "unconfirmed-") + feed.fingerprint;
        return playing ? feed : null;
    }

    private final ReviewLink reviews=new ReviewLink();
    private final ReviewIdentity identity=new ReviewIdentity();
    private String workMark="";
    private String lastReviewWork="";
    private int lastReviewWindow=-1;
    private int reviewWindow=-1;
    private final boolean reviewOnly=true;
    String reviewStatus(){return reviews.status();}
    boolean reviewActive(){return reviews.active();}
    void revokeReview(){
        reviews.close();
        if(BiliPlayer.PKG.equals(viewedPackage))clearPassive();
    }
    private void clearPassive() {
        reviews.invalidatePending();
        if (!passiveDrawn.isEmpty() && pet!=null && DailySurface.video(foreground)){
            if(motion!=null){Choreographer.getInstance().removeFrameCallback(motion);motion=null;}
            pet.setHop(0);
            showPose(PetScene.Stage.WATCH);
        }
        if (!passiveRequest.isEmpty() && thoughts != null) thoughts.cancel();
        if (!passiveDrawn.isEmpty() && pet != null) pet.setThought(null, PetScene.Mood.CALM);
        passiveCandidate = passiveRequest = passiveDrawn = "";
        dailyRequests.select("", SystemClock.uptimeMillis());
    }

    private void rememberSeen(String key) {
        seen.add(key);
        if (seen.size() > 128) seen.remove(seen.iterator().next());
    }

    private PlayClock allowance;
    private final OneCable link=new OneCable();
    private long napEnd,awakeUntil, ownerUntil, nextPlay, lastBubble=-30000, gameUntil;
    private String gameActivity="idle";
    private int rotation;
    private boolean daytimeAwake, observing, contact;
    private final Runnable endLease=()->{
        if (trial) {
            if(!trialSafe() || !reserve()){endTrial();sleep();}
            return;
        }
        if (!leased()) {
            if(observing && enabled && unlocked() && elapsed()-this.viewedAt<1200 && foreground.equals(this.viewedPackage)
                    && foreground.equals(currentPackage()) && reserve())return;
            clearPassive();
            observing=false;
            gameUntil=0;
            if (enabled && visible && rest==Rest.SLEEP && state==State.IDLE && !contact && elapsed()>=ownerUntil) {
                pet.setThought(null,PetScene.Mood.CALM);
                showPose(PetScene.Stage.IDLE);
            }
        }
    };
    private boolean muted(){
        android.media.AudioManager sound=getSystemService(android.media.AudioManager.class);
        return getPreferences().getBoolean("quiet",false) || sound==null ||
            sound.getRingerMode()!=android.media.AudioManager.RINGER_MODE_NORMAL;
    }
    private long elapsed(){return SystemClock.elapsedRealtime();}
    private boolean leased(){
        return allowance!=null && elapsed()>=ownerUntil && !contact && visible && enabled && unlocked()
            && allowance.remaining(System.currentTimeMillis(),elapsed())>0;
    }
    private boolean reserve(){
        if (!visible || !enabled || !unlocked() || contact || elapsed()<ownerUntil || exitMenu!=null || muted()) return false;
        if (!allowance.acquire(System.currentTimeMillis(),elapsed())){dropSalt();return false;}
        sampleSalt();
        observer.removeCallbacks(endLease);
        observer.postDelayed(endLease,allowance.remaining(System.currentTimeMillis(),elapsed()));
        return leased();
    }
    private void retainOwnerPause(){
        boolean onlyNap=ownerUntil==riceNapOwner;
        giveBack(Math.max(0,ownerUntil-elapsed()));
        if(onlyNap)riceNapOwner=ownerUntil;
    }
    private void giveBack(long ms){
        riceNapOwner=-1;
        dropSalt();
        observer.removeCallbacks(endLease);
        if(allowance!=null) allowance.yieldNow();
        if (pet!=null && state==State.IDLE && rest==Rest.SLEEP && motion!=null){
            Choreographer.getInstance().removeFrameCallback(motion);
            motion=null;
            pet.setHop(0);
            showPose(DailySurface.video(foreground)?PetScene.Stage.WATCH:daytimeAwake?PetScene.Stage.IDLE:PetScene.Stage.SLEEP);
        }
        turn.cancel();
        ownerUntil=elapsed()+ms;
        link.owner(ownerUntil);
        observing=false; gameUntil=0;
        clearPassive();
        if(pet!=null && state==State.IDLE && rest==Rest.SLEEP) pet.setThought(null,PetScene.Mood.CALM);
    }
    void refreshCable(){
        if(studio||instance!=this||!enabled||!getPreferences().getBoolean("sync",true)){link.close();return;}
        if(link.screenOff()&&unlocked()){
            link.screen(false);
            observer.removeCallbacks(observe);
            observer.post(observe);
        }
        link.start(observer,()->UsbBoundary.read(this)); // Cached state only.
    }
    String cableStatus(){return link.status();}
    private void heartbeat(String activity){
        if(studio)return;
        saltHeartbeat(activity);
        if(!enabled || !getPreferences().getBoolean("sync",true)) return;
        if(muted() && !"sleep".equals(activity))activity="idle";
        if("sleep".equals(activity) && elapsed()<napEnd)link.owner(napEnd);
        link.pulse(activity); // Read-only USB, no computer wake or generation.
    }
    private String recentMotion="idle";
    private long motionUntil;
    private void gesture(PetScene.Stage pose, PetScene.Mood mood,String line){
        if(muted() || contact || !visible || elapsed()-lastBubble<12000) return;
        lastBubble=elapsed();
        recentMotion=pose==PetScene.Stage.STRETCH?"stretch":"idle";
        motionUntil=elapsed()+2000;
        long run=generation;
        String surface=foreground;
        pet.setThought(line,mood);
        showPose(pose);
        animate(run,0,1350,phase->{
            pet.setGestureProgress(phase);
            if(pose==PetScene.Stage.GREET)pet.setHop(dp(9)*(float)Math.sin(phase*Math.PI));
        },()->{
            pet.setHop(0);
            if(surface.equals(foreground))showPose(DailySurface.video(surface)?PetScene.Stage.WATCH:PetScene.Stage.IDLE);
        });
        later(run,4600,()->{
            if(surface.equals(foreground) && passiveDrawn.isEmpty())pet.setThought(null,PetScene.Mood.CALM);
        });
    }
    private void playTide(){
        if(!launcher.equals(foreground) || !launcher.equals(currentPackage()) || !reserve())return;
        long run=generation;
        String surface=foreground;
        saltGameUntil=elapsed()+1000;
        heartbeat("play");
        showPose(PetScene.Stage.TAP);
        animate(run,0,780,pet::setGestureProgress,()->{
            if(!leased() || muted() || !surface.equals(foreground) || !surface.equals(currentPackage())){
                if(visible)syncVisibility();
                return;
            }
            showPose(PetScene.Stage.IDLE);
            resolveTide();
        });
    }
    private void resolveTide(){
        if(!launcher.equals(foreground) || !launcher.equals(currentPackage()) || !reserve())return;
        android.content.SharedPreferences s=getPreferences();
        int seed=s.getInt("tideSeed",41);
        TideGame sea=new TideGame(seed);
        String saved=s.getString("tideRule","");
        boolean learn=s.getBoolean("tideEnabled",true);
        int mask=learn?sea.verify(saved):0;
        TideGame run=sea.replay(mask);
        String text;
        gameActivity="play";
        PetScene.Stage pose;
        if(run.lost && learn) {
            String rule=sea.learn();
            int checked=sea.verify(rule);
            if(!leased() || checked==0 || !s.edit().putString("tideRule",rule).commit())return;
            TideGame retry=sea.replay(checked);
            if(!retry.won())return;
            text="第"+run.turn+"步撞礁！我改了走法，过啦！";
            pose=PetScene.Stage.GREET; gameActivity="design";
        } else if(run.lost){
            text="呜，我在第"+run.turn+"步撞礁了。";pose=PetScene.Stage.EXISTENTIAL;
        } else {
            text="我绕过暗礁了！六步到岸。";pose=PetScene.Stage.GREET;
        }
        gameUntil=elapsed()+4500;
        heartbeat(gameActivity);
        gesture(pose,run.lost && !learn ? PetScene.Mood.DISLIKE : PetScene.Mood.HAPPY,text);
    }
    private void live(String pkg){
        long now=elapsed();
        if(trial){
            if (!trialSafe() || (!leased() && !reserve())){endTrial();sleep();}
            else heartbeat(DailySurface.video(pkg)?"watch":"idle");
            return;
        }
        if(!enabled || !unlocked() || shoot!=null || armed || master!=null)return;
        if(!visible){heartbeat("rest");return;}
        if(displayOnly){
            // Passive art never starts a play lease. Re-evaluate nap expiry without reading a feed.
            if(publicPage.visible(pkg,now))showPose(now<napEnd?PetScene.Stage.SLEEP:PetScene.Stage.IDLE);
            else syncVisibility();
            heartbeat("rest");return;
        }
        if(state!=State.IDLE || rest!=Rest.SLEEP || contact || exitMenu!=null){ heartbeat("idle");return; }
        if(DailySurface.video(pkg)){
            if(!leased() && observing){clearPassive();observing=false;}
            heartbeat(observing?"watch":"idle"); return;
        }
        if(!launcher.equals(pkg))return;
        long wall=System.currentTimeMillis();
        int hour=(int)((wall/3600000+8)%24);
        boolean awake=now<awakeUntil || (now>=napEnd && hour>=7 && hour<23 && !(hour==13 && wall/60000%60<15));
        if(awake!=daytimeAwake){
            daytimeAwake=awake;
            showPose(awake?PetScene.Stage.IDLE:PetScene.Stage.SLEEP);
            if(!awake)pet.setThought(null,PetScene.Mood.SLEEPY);
        }
        if(!awake){ heartbeat("sleep");return; }
        if(nextPlay==0)nextPlay=now+45000;
        if(now>=nextPlay && now>=ownerUntil && !muted()) {
            nextPlay=now+90000;
            int choice=(rotation++)%3;
            if(choice==0 || (choice==2 && getPreferences().getBoolean("lovesTide",false)))playTide();
            else if(choice==1)gesture(PetScene.Stage.STRETCH,PetScene.Mood.CURIOUS,"我来伸个大懒腰。");
            else gesture(PetScene.Stage.SCRATCH,PetScene.Mood.CURIOUS,"我下一局先走哪边呢？");
        }
        heartbeat(gameUntil>now?gameActivity:motionUntil>now?recentMotion:"idle");
    }


    private void dailyWakeMotion(boolean changedClip) {
        pet.setThought(null, PetScene.Mood.CURIOUS);
        long run = generation;
        animate(run, 0, changedClip ? 420 : 560,
                phase -> pet.setHop(dp(changedClip ? 12 : 18) * (float)Math.sin(Math.PI * phase)),
                () -> pet.setHop(0));
    }

    private VideoThoughts.Feed dailyFeed(String pkg) {
        if(!DailySurface.video(pkg))return null;
        return BiliPlayer.PKG.equals(pkg) ? readDailyBili() : readDouyin();
    }

    private void observeDaily(String pkg) {
        VideoThoughts.Feed feed = dailyFeed(pkg);
        if (feed == null || feed.ad || muted() || !reserve()) { turn.cancel(); viewed=null;clearPassive(); observing=false; return; }
        AccessibilityNodeInfo active=rootFor(pkg::equals);
        if(active==null){turn.cancel();clearPassive();observing=false;return;}
        try{viewedWindow=active.getWindowId();}finally{active.recycle();}
        viewedAt=elapsed(); viewed=feed; viewedPackage=pkg;
        observing=true;
        if(offerUntil>elapsed() && turn.witnessed(elapsed()) && !sampledDetail && !turn.pending()){offerPage();return;}
        if(maybePage(pkg,feed))return;
        String key=dailyKey(pkg,feed);
        // Preserve the original surface and lease. Disable old review and title echo sources.
        if(!key.equals(passiveCandidate)){dropSalt();passiveCandidate=key;}
    }
    private void showThought(VideoThoughts.Result reply) {
        // Discard any legacy callback, including a replay after changing owner.
        pet.setThought(null,PetScene.Mood.CALM);
    }

    private void pushSelected(long run, String previousFingerprint) {
        if (!isOn(run, roundTarget::equals)) return;
        if (!freshV2() || !previousFingerprint.equals(latestWatched.fingerprint)) {
            fail("feed-not-verified-before-swipe"); return;
        }
        float x = display.width() * .70f;
        float fromY = crop.top + crop.height()*.64f;
        float toY = crop.top + crop.height()*.37f;
        boolean right = x >= footX;
        pet.setThought(null, PetScene.Mood.CURIOUS);
        if (biliRunning()) {
            PointF a = pet.contactOffset(PetScene.Stage.SWIPE, right, SWIPE_CONTACT_START);
            PointF b = pet.contactOffset(PetScene.Stage.SWIPE, right, SWIPE_CONTACT_END);
            if (!frameBounds(PetScene.Stage.SWIPE, right, SWIPE_CONTACT_START, x-a.x, fromY-a.y, "push-start")
                    || !frameBounds(PetScene.Stage.SWIPE, right, SWIPE_CONTACT_END, x-b.x, toY-b.y, "push-end")) return;
        }
        moveToGestureStart(run, x, fromY, right, () ->
                swipeMotion(run, x, fromY, x, toY, 600, right, this::onTarget,
                        () -> true,
                        () -> {
                            if (shoot != null) shoot.slot = 2;
                            watchEdge(run, previousFingerprint);
                        }));
    }

    private void pushVideo(long run, String previousFingerprint, int attempts) {
        if (!isOn(run, roundTarget::equals)) return;
        VideoThoughts.Feed visibleFeed = readCurrentFeed();
        if (visibleFeed == null) {
            if (attempts > 0) {
                later(run, 420, () -> pushVideo(run, previousFingerprint, attempts - 1));
            } else {
                if (shoot != null || master != null) { fail("feed-obscured"); return; }
                pet.setThought("画面挡住啦，回去歇歇。", PetScene.Mood.SLEEPY);
                later(run, 950, this::returnToCorner);
            }
            return;
        }
        if (!previousFingerprint.equals(visibleFeed.fingerprint)) {
            if (shoot != null || master != null) { fail("feed-changed-before-swipe"); return; }
            watchEdge(run, previousFingerprint);
            return;
        }
        float x = display.width() * .70f;
        float fromY = display.height() * .72f;
        float toY = display.height() * .40f;
        boolean right = x >= footX;
        pet.setThought(null, PetScene.Mood.CURIOUS);
        moveToGestureStart(run, x, fromY, right, () ->
                swipeMotion(run, x, fromY, x, toY, 600, right, roundTarget::equals,
                        () -> verifySwipeFeed(run, previousFingerprint),
                        () -> {
                            if (master != null) master.slot = 2;
                            if (shoot != null) shoot.slot = 2;
                            watchEdge(run, previousFingerprint);
                        }));
    }

    private boolean verifySwipeFeed(long run, String expectedFingerprint) {
        if (SystemClock.uptimeMillis() >= episodeEndsAt) {
            returnToCorner();
            return false;
        }
        VideoThoughts.Feed visibleFeed = readCurrentFeed();
        if (visibleFeed != null && expectedFingerprint.equals(visibleFeed.fingerprint)) return true;
        if (shoot != null || master != null) fail("feed-changed-at-swipe");
        else watchEdge(run, null);
        return false;
    }

    private void moveToGestureStart(long run, float x, float y, boolean right, Runnable arrived) {
        PointF offset = pet.contactOffset(PetScene.Stage.SWIPE, right, SWIPE_CONTACT_START);
        float targetX = x - offset.x, targetY = y - offset.y;
        // Keep the entire on-screen walk into the push. Only the shoot uses the quicker gait.
        long travelMs = shoot == null ? 0 : Math.round(walkDuration(distanceDp(targetX, targetY)) * .72f);
        if (master != null) travelMs = Math.min(850, walkDuration(distanceDp(targetX, targetY)));
        walk(run, targetX, targetY, right, v2Running() ? 350 : travelMs, arrived);
    }

    private void swipeMotion(long run, float x0, float y0, float x1, float y1, long duration,
                             boolean right, Predicate<String> allowed, BooleanSupplier ready, Runnable done) {
        if (!isOn(run, allowed)) return;
        showPose(shoot != null ? PetScene.Stage.SWIPE : PetScene.Stage.PUSH);
        pet.setThought(null, PetScene.Mood.CURIOUS);
        pet.setGestureProgress(0);
        animate(run, 0, 165, fraction ->
                pet.setGestureProgress(SWIPE_CONTACT_START * fraction),
                () -> afterContactReady(run, () -> {
                    if (!v2Running()) {
                        dispatchSwipe(run, x0, y0, x1, y1, duration, right, allowed, ready, done);
                        return;
                    }
                    scanV2(run, ++watchGuard, feed -> {
                        if (!selection.slots[0].matches(feed) || !"pause-action".equals(feed.playback)) {
                            fail("feed-changed-at-swipe"); return;
                        }
                        dispatchSwipe(run, x0, y0, x1, y1, duration, right, allowed, () -> true, done);
                    });
                }));
    }

    private void dispatchSwipe(long run, float x0, float y0, float x1, float y1, long duration,
                               boolean right, Predicate<String> allowed, BooleanSupplier ready, Runnable done) {
        if (!isOn(run, allowed) || !ready.getAsBoolean()) return;
        if (master != null && (master.pushed || master.slot != 1)) { fail("duplicate-push"); return; }
        if (shoot != null && (shoot.swiped || shoot.slot != 1)) { fail("duplicate-swipe"); return; }
        Path path = new Path();
        path.moveTo(x0, y0);
        path.lineTo(x1, y1);
        long contactTime = SystemClock.uptimeMillis() + GESTURE_LEAD_MS;
        if (!dispatch(run, path, contactTime, duration, () -> later(run, 36,
                () -> animate(run, 0, 180, fraction ->
                        pet.setGestureProgress(lerp(SWIPE_CONTACT_END, 1, fraction)), done)))) return;
        if (master != null) {
            master.pushed = true;
            masterGesture("push", contactTime, x0, y0, x1, y1, duration, SWIPE_CONTACT_START);
        }
        if (shoot != null) {
            shoot.swiped = true;
            logContact(run, "push", contactTime, x0, y0, x1, y1, duration, SWIPE_CONTACT_START);
        }
        Log.i(TAG, "Coupled physical stroke: " + (x0 == x1 ? "vertical" : "desktop page")
                + ", duration=" + duration);
        animateAt(run, contactTime, duration,
                fraction -> positionForSwipe(x0, y0, x1, y1, right, fraction),
                pet::clearGestureTrace);
    }

    private void logContact(long run, String kind, long scheduledUptime, float x0, float y0,
                            float x1, float y1, long duration, float phase) {
        long delay = Math.max(0, scheduledUptime - SystemClock.uptimeMillis());
        shoot.event("GESTURE_DISPATCH", "kind", kind, "scheduledContactMs", ShootTake.now() + delay,
                "durationMs", duration, "x0", x0, "y0", y0, "x1", x1, "y1", y1,
                "phase", phase, "facing", faceRight ? 1 : -1, "source", "getContact");
        later(run, delay, () -> shoot.event("GESTURE_CONTACT", "kind", kind, "x", x0, "y", y0,
                "source", "scheduled-stroke-contact", "phase", phase));
    }

    private void positionForSwipe(float x0, float y0, float x1, float y1, boolean right, float t) {
        float phase = lerp(SWIPE_CONTACT_START, SWIPE_CONTACT_END, t);
        PointF offset = pet.contactOffset(PetScene.Stage.SWIPE, right, phase);
        pet.setGestureProgress(phase);
        setFoot(lerp(x0, x1, t) - offset.x, lerp(y0, y1, t) - offset.y, right);
        trace(x0, y0, x1, y1, t, false);
    }

    private void trace(float x0, float y0, float x1, float y1, float progress, boolean tap) {
        pet.setGestureTrace(x0 - artOrigin[0], y0 - artOrigin[1],
                x1 - artOrigin[0], y1 - artOrigin[1], progress, tap);
    }

    private boolean dispatch(long run, Path path, long contactTime, long length, Runnable done) {
        if(!StrokeFence.trustedSource()){interruptStroke();return false;}
        if (!trialAction(length+Math.max(0,contactTime-SystemClock.uptimeMillis())+400)
                || !(master!=null || shoot!=null) || !foreground.equals(currentPackage()) ||
                (length>100 && !roundTarget.equals(foreground)) ||
                (length<=100 && !launcher.equals(foreground))) {fail("idle-or-budget-lost");return false;}
        final long permit=strokeFence.issue(run);
        if(permit==0){interruptStroke();return false;}
        inStroke=true;
        setHitEnabled(false);
        GestureDescription gesture = new GestureDescription.Builder()
                .addStroke(new GestureDescription.StrokeDescription(path,
                        Math.max(0, contactTime - SystemClock.uptimeMillis()), length))
                .build();
        boolean accepted = dispatchGesture(gesture, new GestureResultCallback() {
            @Override
            public void onCompleted(GestureDescription description) {
                if(!strokeFence.finish(run,permit))return;
                if(!current(run)){interruptStroke();return;}
                inStroke=false;
                setHitEnabled(true);
                if (!trialAction(50)) {fail("yield-after-contact");return;}
                if (master != null) master.event("GESTURE_COMPLETED", "kind", state == State.OPENING ? "tap" : "push",
                        "source", "Android.GestureResultCallback.onCompleted");
                if (shoot != null) shoot.event("GESTURE_COMPLETED", "kind", state == State.OPENING ? "tap" : "push");
                done.run();
            }

            @Override
            public void onCancelled(GestureDescription description) {
                if(strokeFence.finish(run,permit))interruptStroke();
            }
        }, timer);
        if (!accepted && strokeFence.finish(run,permit))interruptStroke();
        return accepted;
    }

    private void returnToCorner() {
        if (master != null) {
            releaseMaster("ABORT", "ordinary-exit");
            if (!enabled) { sleep(); syncVisibility(); return; }
        }
        if (shoot != null) { fail("incomplete-take"); return; }
        if (!unlocked()) return;
        long run = invalidatePending(State.RETURNING);
        lastThought = null;
        pet.setThought(null, PetScene.Mood.SLEEPY);
        String active = currentPackage();
        setForeground(active);
        if (!launcher.equals(active)) {
            if (!(DailySurface.video(active) || isSearchSurface(active)) ||
                    !trialHome()) {
                sleep();
                return;
            }
        }
        awaitSurface(run, launcher::equals, 18, () ->
                walk(run, cornerX, cornerY, cornerX >= footX, () -> {
                    if (DailySurface.video(active)) dailyRice(run); else sleep();
                }), this::sleep);
    }

    private void dailyRice(long run) {
        if (!isOn(run, launcher::equals)) return;
        setFoot(cornerX, cornerY, true);
        showPose(PetScene.Stage.EAT_RICE);
        pet.lockFirstSpeechFrame(true);
        pet.setSpeechFrame(0, 0);
        pet.setInteractionThought(Master124.RICE_LINE, PetScene.Mood.HAPPY);
        pet.whenSpeechFrameCommitted(ready -> {
            if (!current(run) || !isOn(run, launcher::equals)) return;
            if (!ready) { sleep(); return; }
            later(run, 350, () -> {
                pet.lockFirstSpeechFrame(false);
                animate(run, 0, 3800, fraction -> {
                    double chew = Math.sin(Math.PI * fraction * 5);
                    pet.setSpeechFrame((float)(.18f * chew * chew), fraction);
                }, () -> {
                    pet.setSpeechFrame(0, 1);
                    pet.whenSpeechFrameCommitted(done -> {
                        if (current(run)) later(run, 400, this::sleep);
                    });
                });
            });
        });
    }


    private void sleep() {
        dropSalt();
        if(state==State.CAPTURE)capture.end();
        endTrial();
        boolean wasMaster = master != null;
        releaseMaster("ABORT", "interrupted-or-left-surface");
        abortShoot("interrupted-or-left-surface");
        if (armed) releaseArm();
        invalidatePending(State.IDLE);
        showPose(PetScene.Stage.SLEEP);
        pet.setThought(null, PetScene.Mood.SLEEPY);
        setFoot(cornerX, cornerY, true);
        pet.lockFirstSpeechFrame(false);
        pet.resetRice();
        pet.setSpeechFrame(-1, -1);
        if (!armed) pet.setAlpha(1f);
        if (DailySurface.video(foreground)) {
            if (BiliPlayer.PKG.equals(foreground)) pet.setThought(null, PetScene.Mood.CURIOUS);
            if (portraitBili(foreground)) placeRestingFoot();
            showPose(PetScene.Stage.WATCH);
        }
        daytimeAwake=false;
        if (wasMaster) syncVisibility();
    }

    private void fail(String explanation) {
        if(state==State.CAPTURE)capture.end();
        endTrial();
        boolean masterAbort = master != null;
        releaseMaster("ABORT", explanation);
        abortShoot(explanation);
        invalidatePending(State.IDLE);
        showPose(PetScene.Stage.SLEEP);
        pet.lockFirstSpeechFrame(false);
        pet.setSpeechFrame(-1, -1);
        pet.setThought(masterAbort ? null : explanation, PetScene.Mood.SLEEPY);
        setFoot(cornerX, cornerY, true);
        if (masterAbort) syncVisibility();
    }

    private long invalidatePending(State next) {
        dropSalt();
        strokeFence.cancel();
        inStroke=false;
        clearPassive();
        generation++;
        timer.removeCallbacksAndMessages(null);
        if (thoughts != null) thoughts.cancel();
        if (motion != null) {
            Choreographer.getInstance().removeFrameCallback(motion);
            motion = null;
        }
        state = next;
        rest = Rest.SLEEP;
        pet.setHop(0);
        pet.clearGestureTrace();
        setHitEnabled(true);
        return generation;
    }

    private boolean unlocked() {
        return getSystemService(PowerManager.class).isInteractive()
                && !getSystemService(KeyguardManager.class).isKeyguardLocked();
    }

    private boolean current(long run) {
        return generation == run && enabled && unlocked() && (!trial || (trialSafe() && leased()));
    }

    private boolean isOn(long run, Predicate<String> allowed) {
        if (!current(run)) return false;
        String active = currentPackage();
        setForeground(active);
        if (!current(run)) return false;
        if (allowed.test(active)) return true;
        sleep();
        return false;
    }

    private AccessibilityNodeInfo rootFor(Predicate<String> packageAllowed) {
        if (Build.VERSION.SDK_INT >= 34) clearCache();
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) return null;
        if (!root.refresh()) { root.recycle(); return null; }
        CharSequence name = root.getPackageName();
        if (name == null || !packageAllowed.test(name.toString())) {
            root.recycle();
            return null;
        }
        return root;
    }

    private String currentPackage() {
        return packageForEvent(null);
    }

    // Reuse the existing root lookup. Only compare its origin and window, never
    // request the event source, a new window list, text or a descendant.
    private String packageForEvent(AccessibilityEvent event) {
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) return "";
        try {
            CharSequence name = root.getPackageName();
            if(event!=null && enabled && PublicPlayback.XHS.contentEquals(event.getPackageName()) &&
                    XhsVisit.last.waiting(SystemClock.uptimeMillis())){
                boolean match=name!=null && PublicPlayback.XHS.contentEquals(name) &&
                    event.getWindowId()>=0 && root.getWindowId()==event.getWindowId();
                noteXhs(event,match);
            }
            return name == null ? "" : name.toString();
        } finally {
            root.recycle();
        }
    }

    private void noteXhs(AccessibilityEvent event,boolean matchingRoot){
        String notice=XhsVisit.last.event(SystemClock.uptimeMillis(),event.getEventTime(),matchingRoot,
                PublicPlayback.activity(PublicPlayback.XHS,event.getClassName()));
        if(notice!=null){
            try{android.widget.Toast.makeText(this,notice,android.widget.Toast.LENGTH_SHORT).show();}
            catch(RuntimeException ignored){} // The home receipt remains available.
        }
    }

    private void awaitSurface(long run, Predicate<String> allowed, int attempts,
                              Runnable arrived, Runnable failed) {
        if (!current(run)) return;
        String active = currentPackage();
        setForeground(active);
        if (allowed.test(active)) arrived.run();
        else if (attempts > 0) later(run, 230,
                () -> awaitSurface(run, allowed, attempts - 1, arrived, failed));
        else failed.run();
    }

    private void later(long run, long delay, Runnable action) {
        timer.postDelayed(() -> {
            if (current(run)) action.run();
        }, delay);
    }

    @FunctionalInterface
    private interface Frame {
        void draw(float progress);
    }

    private void animate(long run, long delay, long duration, Frame frame, Runnable done) {
        animateAt(run, SystemClock.uptimeMillis() + delay, duration, frame, done);
    }

    private void animateAt(long run, long start, long duration, Frame frame, Runnable done) {
        if (motion != null) Choreographer.getInstance().removeFrameCallback(motion);
        motion = new Choreographer.FrameCallback() {
            @Override
            public void doFrame(long frameTimeNanos) {
                if (!current(run)) {
                    motion = null;
                    return;
                }
                long elapsed = SystemClock.uptimeMillis() - start;
                if (elapsed < 0) {
                    Choreographer.getInstance().postFrameCallback(this);
                    return;
                }
                float progress = clamp(elapsed / (float) duration, 0, 1);
                frame.draw(progress);
                if (progress >= 1) {
                    motion = null;
                    done.run();
                } else {
                    Choreographer.getInstance().postFrameCallback(this);
                }
            }
        };
        Choreographer.getInstance().postFrameCallback(motion);
    }

    private float distanceDp(float x, float y) {
        return (float) Math.hypot(x - footX, y - footY) / getResources().getDisplayMetrics().density;
    }

    private long walkDuration(float distanceDp) {
        return Math.round(clamp(160 + distanceDp * 6.8f, 260, 3100));
    }

    private void walk(long run, float x, float y, boolean arriveFacingRight, Runnable done) {
        walk(run, x, y, arriveFacingRight, 0, done);
    }

    private void walk(long run, float x, float y, boolean arriveFacingRight, long fixedDuration, Runnable done) {
        float fromX = footX;
        float fromY = footY;
        float distanceDp = distanceDp(x, y);
        if (distanceDp < 6) {
            setFoot(x, y, arriveFacingRight);
            done.run();
            return;
        }
        long duration = fixedDuration > 0 ? fixedDuration : walkDuration(distanceDp);
        boolean right = Math.abs(x - fromX) > dp(3) ? x >= fromX : arriveFacingRight;
        float arc = Math.min(dp(8), Math.abs(x - fromX) * .055f);
        showPose(PetScene.Stage.WALK);
        animate(run, 0, duration, t -> {
            float traveled = walkingProgress(t);
            float effort = ease(clamp(t * 6, 0, 1)) * ease(clamp((1 - t) * 6, 0, 1));
            pet.setWalkGait(.25f + traveled * distanceDp / 42, effort);
            setFoot(lerp(fromX, x, traveled),
                    lerp(fromY, y, traveled) - arc * (float) Math.sin(Math.PI * traveled), right);
        }, () -> {
            setFoot(x, y, arriveFacingRight);
            done.run();
        });
    }

    private static float walkingProgress(float t) {
        final float ramp = .18f;
        if (t < ramp) return t * t / (2 * ramp * (1 - ramp));
        if (t > 1 - ramp) {
            float remaining = 1 - t;
            return 1 - remaining * remaining / (2 * ramp * (1 - ramp));
        }
        return (t - ramp * .5f) / (1 - ramp);
    }

    private static float ease(float t) {
        return t * t * (3 - 2 * t);
    }

    private boolean chooseSide(float x, float y, PetScene.Stage pose, float phase) {
        PointF right = pet.contactOffset(pose, true, phase);
        PointF left = pet.contactOffset(pose, false, phase);
        return approachCost(x - right.x, y - right.y) <= approachCost(x - left.x, y - left.y);
    }

    private double approachCost(float x, float y) {
        float edgeCost = Math.max(0, dp(58) - x) + Math.max(0, x - display.width() + dp(58));
        return edgeCost * 4.0 + Math.hypot(x - footX, y - footY);
    }

    private void showPose(PetScene.Stage pose) {
        pet.setStage(pose);
        moveHit();
    }

    private void setFoot(float x, float y, boolean right) {
        footX = x;
        footY = y;
        faceRight = right;
        pet.setFoot(x - artOrigin[0], y - artOrigin[1], right);
        moveHit();
    }

    private boolean portraitBili(String pkg) {
        return BiliPlayer.PKG.equals(pkg) && display.height() > display.width();
    }

    private float watchX() { return clamp(biliWatchX * display.width(), dp(55), display.width() - dp(55)); }
    private float watchY() { return clamp(biliWatchY * display.height(), dp(102), display.height() - dp(74)); }

    private void placeRestingFoot() {
        if (portraitBili(foreground)) {
            float x = watchX();
            setFoot(x, watchY(), x < display.width() * .5f);
        } else setFoot(cornerX, cornerY, faceRight);
    }

    private org.json.JSONObject watchGeometry(String fingerprint) throws org.json.JSONException {
        return pet.watchGeometry(artOrigin).put("fingerprint", fingerprint)
                .put("screen", new org.json.JSONArray().put(display.width()).put(display.height()))
                .put("foot", new org.json.JSONArray().put(Math.round(footX)).put(Math.round(footY)))
                .put("facing", faceRight ? 1 : -1);
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if(studio)return;
        saltEvent(event.getEventType());
        if (pet == null) return;
        int kind=event.getEventType();
        if(reviewOnly && BiliPlayer.PKG.equals(foreground) &&
           (kind==AccessibilityEvent.TYPE_VIEW_SCROLLED || kind==AccessibilityEvent.TYPE_VIEW_CLICKED ||
            kind==AccessibilityEvent.TYPE_TOUCH_INTERACTION_START || kind==AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED)){
            clearPassive();
        }
        if(publicPage.pending() && (!unlocked() || publicPage.expired(elapsed())))cancelDrawing();
        if(publicPage.bound()){
            if(localEvent(event,kind))return;
            if(inputBoundary(event,kind))return;
            // No old grant survives a second activity, an input event or a same-window page change.
            if(kind==AccessibilityEvent.TYPE_WINDOWS_CHANGED){
                // Attaching our own paint layer can itself emit a windows-changed event.
                try{
                    if(!displayOnly || event.getWindowId()<0 || event.getWindowId()!=paintWindowId() ||
                       (event.getWindowChanges() & ~AccessibilityEvent.WINDOWS_CHANGE_ADDED)!=0)cancelDrawing();
                }catch(RuntimeException unavailable){cancelDrawing();}
                return;
            }
            if(displayOnly && kind==AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED &&
               event.getPackageName()!=null && getPackageName().contentEquals(event.getPackageName()) &&
               event.getWindowId()>=0 && event.getWindowId()==paintWindowId())return;
            if(kind==AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED || kind==AccessibilityEvent.TYPE_VIEW_SCROLLED ||
               kind==AccessibilityEvent.TYPE_VIEW_CLICKED || kind==AccessibilityEvent.TYPE_VIEW_FOCUSED ||
               kind==AccessibilityEvent.TYPE_VIEW_SELECTED || kind==AccessibilityEvent.TYPE_TOUCH_INTERACTION_START ||
               (kind==AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED && publicPage.checking())){
                cancelDrawing();
            }else if(kind==AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED){
                // Before confirmation allow the opening layout to settle, but never another window.
                if(event.getPackageName()==null || !foreground.contentEquals(event.getPackageName()) ||
                        !publicPage.matches(foreground,event.getWindowId()))cancelDrawing();
                return;
            }
        }
        if(kind==AccessibilityEvent.TYPE_TOUCH_INTERACTION_START){
            if(inStroke){interruptStroke();return;}
            link.owner(elapsed()+5000);
            if(state==State.CAPTURE)capture.end();
            if(trial || armed || turn.pending())takeOver(false);
            return;
        }
        if(event.getPackageName()==null)return;
        if (!unlocked()) {
            observer.removeCallbacks(observe);
            if (visible) { sleep(); setForeground(""); }
            return;
        }
        // Content and scroll events invalidate Android's view cache. The bounded
        // observer samples their public fields; callbacks do not read event text.
        if(!trial && DailySurface.video(foreground) && (kind==AccessibilityEvent.TYPE_VIEW_CLICKED ||
                kind==AccessibilityEvent.TYPE_VIEW_SCROLLED || kind==AccessibilityEvent.TYPE_TOUCH_INTERACTION_START)) {
            giveBack(5000);forgetView();return;
        }
        if (kind != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return;
        if(link.screenOff()&&unlocked())refreshCable();
        String reported = event.getPackageName().toString();
        CharSequence className = event.getClassName();
        if (getPackageName().equals(reported) && !PetActivity.class.getName().contentEquals(
                className == null ? "" : className)) return;

        if(localRun && PublicPlayback.activity(reported,className) && !localTarget.equals(reported))endProbe("boundary");
        boolean exactProbe=diagnostic.active && publicPage.pending() && PublicPlayback.activity(reported,className);
        String active=exactProbe?probeEntry(reported,event.getWindowId()):packageForEvent(event);
        if(enabled && exactProbe && PublicPlayback.XHS.equals(reported))noteXhs(event,diagnostic.matchedEntry());
        if(!PublicPlayback.XHS.equals(active)){
            if(!active.isEmpty() && !getPackageName().equals(active) && active.equals(reported))
                XhsVisit.last.intervening(SystemClock.uptimeMillis(),event.getEventTime());
            else XhsVisit.last.activeRoot(SystemClock.uptimeMillis(),false);
        }
        setForeground(active);
        if(publicPage.pending() && PublicPlayback.activity(reported,className)){
            if(diagnostic.active)inspectBoundary(event.getWindowId(),!active.isEmpty());
            if(!enabled || !unlocked() || (exactProbe && !diagnostic.matchedEntry()) || !publicPage.enter(active,reported,className,event.getWindowId(),
                    SystemClock.uptimeMillis()-event.getEventTime(),elapsed()))cancelDrawing();
            else {
                setStoryTreeMode(false);scheduleExpiry();
                if(localRun){hostId=event.getWindowId();observer.postDelayed(checkQuestion,350);}
            }
        }
        int nextDetail=BiliPlayer.PKG.equals(reported) && BiliDetails.ACTIVITY.contentEquals(className==null?"":className)
                ? event.getWindowId() : -1;
        if (detailWindow!=nextDetail) {
            detailWindow=nextDetail;
            clearPassive();
            dailyProgress.reset(); detailProgress.reset(); dailyMedia.clear();
            dailySampledAt=0; dailyWitness="unavailable"; dailyTitleHash="";
        }
        if (master != null && !active.isEmpty() && !launcher.equals(active) && !roundTarget.equals(active)) {
            fail("left-permitted-surface"); return;
        }
        if (!unlocked()) { sleep(); return; }
        if (state == State.WATCH && !(active.isEmpty() || roundTarget.equals(active))) sleep();
        if (state == State.RETURNING && !active.isEmpty() && !launcher.equals(active) && !roundTarget.equals(active)) sleep();
        if (state == State.SEARCH && !(active.isEmpty() || isSearchSurface(active))) sleep();
    }

    private void setForeground(String next) {
        if(state==State.CAPTURE && (!launcher.equals(next) || !unlocked()))capture.end();
        boolean returnedFromVideo = DailySurface.video(foreground) && !launcher.isEmpty() && launcher.equals(next);
        if (!foreground.equals(next)) {
            if(publicPage.bound())cancelDrawing();
            if(!next.isEmpty() && !DailySurface.video(next) && !PublicPlayback.platform(next))blockUntilLeave=false;
            if(trial && (!next.equals(launcher) && !next.equals(roundTarget) || next.equals(launcher) && DailySurface.video(foreground) && state!=State.RETURNING)){endTrial();sleep();}
            forgetView();
            if(!trial)retainOwnerPause();
            contact=false;
            if(!((launcher.equals(foreground)&&getPackageName().equals(next))||
                (getPackageName().equals(foreground)&&launcher.equals(next))))daytimeAwake=false;
            dismissMenu();
            dailyBiliAwake = false;
            if (!BiliPlayer.PKG.equals(next)) detailWindow=-1;
            detailProgress.reset();
            sampledDetail=false;
            dailySampledAt=0;
            lastReactedClip = "";
            dailyWitness = "unavailable";
            dailyMedia.clear();
            dailyTitleHash = "";
            clearPassive();
            progress.reset();
            dailyProgress.reset();
            publicWitness = "unavailable";
            if (master == null && !armed && shoot == null && DailySurface.video(next)) lastVideo = next;
        }
        foreground = next;
        if (!armed && master == null && selection != null && selection.bili)
            selection.rehearsal.foreground(next, launcher);
        if (v2Armed && shoot == null && !next.isEmpty() && !launcher.equals(next)) releaseArm();
        setStoryTreeMode(BiliPlayer.PKG.equals(next) && unlocked() && (enabled || selection != null && selection.bili));
        syncVisibility();
        if (returnedFromVideo && !muted() && visible && !armed && shoot == null && master == null
                && (state == State.IDLE || state == State.WATCH)) {
            long run = invalidatePending(State.RETURNING);
            dailyRice(run);
        }
    }


    private void setStoryTreeMode(boolean wanted) {
        android.accessibilityservice.AccessibilityServiceInfo info = getServiceInfo();
        if (info == null) return;
        int bit = android.accessibilityservice.AccessibilityServiceInfo.FLAG_INCLUDE_NOT_IMPORTANT_VIEWS;
        int events = AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED | AccessibilityEvent.TYPE_TOUCH_INTERACTION_START | AccessibilityEvent.TYPE_TOUCH_INTERACTION_END;
        if (enabled && unlocked() && (DailySurface.video(foreground) || publicPage.armed(foreground))) {
            events |= AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED | AccessibilityEvent.TYPE_VIEW_SCROLLED
                | AccessibilityEvent.TYPE_VIEW_CLICKED | AccessibilityEvent.TYPE_TOUCH_INTERACTION_START;
        }
        if(publicPage.bound())events|=AccessibilityEvent.TYPE_VIEW_FOCUSED | AccessibilityEvent.TYPE_VIEW_SELECTED;
        int windowsBit=android.accessibilityservice.AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS;
        boolean inspect=publicPage.checking() || diagnostic.active;
        if(diagnostic.active && publicPage.checking())events|=AccessibilityEvent.TYPE_TOUCH_INTERACTION_END;
        if(inspect)events|=AccessibilityEvent.TYPE_WINDOWS_CHANGED;
        if (storyTreeFull == wanted && info.eventTypes == events && ((info.flags & windowsBit)!=0)==inspect) return;
        info.flags=inspect ? info.flags|windowsBit : info.flags & ~windowsBit;
        info.eventTypes = events;
        info.flags = wanted ? info.flags | bit : info.flags & ~bit;
        setServiceInfo(info);
        storyTreeFull = wanted;
        if (Build.VERSION.SDK_INT >= 34) clearCache();
    }

    private void syncVisibility() {
        if(state==State.CAPTURE && (!enabled || !unlocked() || !launcher.equals(foreground)))capture.end();
        boolean passive=!diagnostic.active && PublicPlayback.platform(foreground) && canDisplayPublic() && publicPage.visible(foreground,elapsed());
        boolean wanted = PublicPlayback.platform(foreground) ? passive :
                DailySurface.visible(enabled, unlocked(), launcher, foreground);
        if(studio||blockUntilLeave)wanted=false;
        if (wanted && state == State.IDLE && rest == Rest.SLEEP && master == null && !armed && shoot == null) {
            if (portraitBili(foreground)) placeRestingFoot();
            if(passive)showPose(elapsed()<napEnd?PetScene.Stage.SLEEP:PetScene.Stage.IDLE);
            else showPose(DailySurface.video(foreground) ? PetScene.Stage.WATCH : daytimeAwake ? PetScene.Stage.IDLE : PetScene.Stage.SLEEP);
        }
        boolean wake = wanted && BiliPlayer.PKG.equals(foreground) && state == State.IDLE
                && rest == Rest.SLEEP && master == null && shoot == null && !armed;
        if (wake && !dailyBiliAwake) dailyWakeMotion(false);
        dailyBiliAwake = wake;
        if(wanted||!enabled||!unlocked()||(!studio&&!getPackageName().equals(foreground)))reclaim();
        if (wanted == visible) return;
        visible = wanted;
        if(!visible)dropSalt();
        displayOnly=passive;
        if (!wanted) {
            // Removing the input overlay can swallow its ACTION_CANCEL. Discard any held
            // drag, pending launch or wake timer before the same window is attached again.
            if (!armed && shoot == null && (state == State.DRAGGING || rest != Rest.SLEEP)) sleep();
            dismissMenu();
            turn.detached();
            if(hitParams!=null)windows.removeView(hit);
            hitParams = null;
            windows.removeView(pet);
            return;
        }

        updateDisplay();
        WindowManager.LayoutParams art = overlay(
                WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                        | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED);
        windows.addView(pet, art);
        if(passive){
            // No hitbox, outside-touch delivery, gestures, review or launch on these surfaces.
            pet.post(()->{if(displayOnly){pet.getLocationOnScreen(artOrigin);placeRestingFoot();}});
            return;
        }
        hitParams = overlay(1, 1, hitFlags() | WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH);
        windows.addView(hit, hitParams);
        pet.post(() -> {
            if (visible) {
                pet.getLocationOnScreen(artOrigin);
                setFoot(footX, footY, faceRight);
                logTouchTarget();
            }
        });
        moveHit();
    }

    private WindowManager.LayoutParams overlay(int width, int height, int flags) {
        WindowManager.LayoutParams params = new WindowManager.LayoutParams(width, height,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                        | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                        | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS | flags,
                PixelFormat.TRANSLUCENT);
        params.gravity = Gravity.TOP | Gravity.LEFT;
        if (Build.VERSION.SDK_INT >= 30) {
            params.layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
            params.setFitInsetsTypes(0);
        }
        return params;
    }

    private int hitFlags() {
        return hiddenHit || !pet.hasRequiredArt() ? WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE : 0;
    }

    private void setHitEnabled(boolean enable) {
        hiddenHit = !enable;
        if (!visible || hitParams == null) return;
        if (hitFlags() != 0) hitParams.flags |= WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
        else hitParams.flags &= ~WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
        windows.updateViewLayout(hit, hitParams);
    }

    private void moveHit() {
        if (!visible || hitParams == null || !pet.hasRequiredArt()) return;
        RectF bounds = pet.getHitRect();
        bounds.offset(artOrigin[0], artOrigin[1]);
        int left = Math.max(0, (int) Math.floor(bounds.left));
        int top = Math.max(0, (int) Math.floor(bounds.top));
        int right = Math.min(display.width(), (int) Math.ceil(bounds.right));
        int bottom = Math.min(display.height(), (int) Math.ceil(bounds.bottom));
        int width = Math.max(1, right - left);
        int height = Math.max(1, bottom - top);
        if (hitParams.x == left && hitParams.y == top
                && hitParams.width == width && hitParams.height == height) return;
        hitParams.x = left;
        hitParams.y = top;
        hitParams.width = width;
        hitParams.height = height;
        windows.updateViewLayout(hit, hitParams);
    }

    private android.app.AlertDialog review;
    private VideoThoughts.Feed viewed;
    private long viewedAt;
    private String viewedPackage="";
    private int viewedWindow;

    private void forgetView(){
        viewed=null;
        if(review!=null){review.dismiss();review=null;}
    }

    private void dialog(android.app.AlertDialog.Builder builder){
        if(review!=null)review.dismiss();
        review=builder.create();
        review.getWindow().setType(WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY);
        review.show();
    }

    private void showExitMenu() {
        if (!visible || exitMenu != null) return;
        exitMenu = new TextView(this);
        exitMenu.setText("收起桌宠");
        exitMenu.setGravity(Gravity.CENTER);
        exitMenu.setTextSize(14);
        exitMenu.setTextColor(0xff31477e);
        GradientDrawable fill = new GradientDrawable();
        fill.setColor(0xfff1f4ff);
        fill.setCornerRadius(dp(18));
        fill.setStroke(dp(1), 0xff92a6d3);
        exitMenu.setBackground(fill);
        exitMenu.setElevation(dp(5));
        exitMenu.setOnClickListener(v -> {
            sleep();
            enabled = false;
            reviews.close();link.close();
            getPreferences().edit().putBoolean("enabled", false).apply();
            syncVisibility();
            stopSalt(false);
        disableSelf();
        });
        WindowManager.LayoutParams menu = overlay(dp(110), dp(46), 0);
        menu.x = Math.round(clamp(footX - dp(55), dp(8), display.width() - dp(118)));
        menu.y = Math.round(clamp(footY - dp(145), dp(36), display.height() - dp(60)));
        windows.addView(exitMenu, menu);
    }

    private void dismissMenu() {
        if (exitMenu == null) return;
        windows.removeView(exitMenu);
        exitMenu = null;
    }

    private boolean ordinaryTouch() {
        return enabled && visible && !displayOnly && !armed && shoot == null && !hiddenHit && pet.hasRequiredArt();
    }

    private void logTouchTarget() {
        if (!ordinaryTouch() || hitParams == null || state != State.IDLE) return;
        Log.i(TAG, "PetTouch TARGET rest=" + rest + " hit=" + hitParams.x + "," + hitParams.y
                + "," + (hitParams.x + hitParams.width) + "," + (hitParams.y + hitParams.height)
                + " foot=" + Math.round(footX) + "," + Math.round(footY));
    }

    private String interactionLine(String line) {
        String pkg = master != null ? roundTarget : DailySurface.target(foreground, lastVideo);
        return BiliPlayer.PKG.equals(pkg) ? line.replace("抖音", "哔哩哔哩") : line;
    }

    private void idleTap(float yRatio) {
        boolean asleep = rest == Rest.SLEEP && !daytimeAwake;
        awakeUntil=elapsed()+480000;
        heartbeat("idle");
        boolean head = yRatio < .34f;
        long run = invalidatePending(State.IDLE);
        rest = Rest.AWAKE;
        if (head || asleep || muted()) {
            PetScene.Mood mood = PetScene.Mood.CURIOUS;
            String line = interactionLine(PetInteraction.WAKE);
            if (head) {
                mood = headLine % 2 == 0 ? PetScene.Mood.SURPRISED : PetScene.Mood.DISLIKE;
                line = PetInteraction.HEAD[headLine];
                headLine = (headLine + 1) % PetInteraction.HEAD.length;
            }
            if (master != null) master.interaction(head ? "HEAD" : "BELLY_WAKE", "ratio", yRatio, "text", line);
            Log.i(TAG, "PetTouch " + (head ? "HEAD" : "BELLY_WAKE") + " from=" + (asleep ? "SLEEP" : "AWAKE")
                    + " yRatio=" + yRatio + " mood=" + mood + " line=" + line);
            showPose(asleep ? (head ? PetScene.Stage.WAKE : PetScene.Stage.STRETCH) : PetScene.Stage.IDLE);
            pet.setInteractionThought(muted()?null:line, mood);
            if (asleep) {
                animate(run, 0, head ? 540 : 850, fraction -> {
                    pet.setGestureProgress(fraction);
                    if (head) pet.setHop(dp(20) * (float) Math.sin(Math.PI * fraction));
                    moveHit();
                }, () -> {
                    pet.setHop(0);
                    showPose(PetScene.Stage.IDLE);
                    logTouchTarget();
                });
            } else logTouchTarget();
            later(run, PetInteraction.LAND_MS, () -> pet.setThought(null, PetScene.Mood.CALM));
            later(run, PetInteraction.AWAKE_MS, this::restAfterTouch);
            return;
        }
        if(master!=null && master.beginMs>0){
            rest=Rest.OPEN_PENDING;
            String line="我来试刷一条。";
            master.interaction("BELLY_OPEN_PENDING","ratio",yRatio,"text",line);
            pet.setInteractionThought(line,PetScene.Mood.HAPPY);
            later(run,5200,()->{if(master!=null && rest==Rest.OPEN_PENDING)startDemo(true);});
            return;
        }
        rest=Rest.SLEEP;
        if(launcher.equals(foreground)){
            ownerUntil=0;
            lastBubble=-30000;
            playTide();
        } else {
            showPose(PetScene.Stage.WATCH);
            offerPage();
        }
    }

    private void restAfterTouch() {
        sleep();
        daytimeAwake=false;
        live(foreground);
        logTouchTarget();
    }

    private void land() {
        if (master == null && portraitBili(foreground) && portraitBili(currentPackage())) {
            biliWatchX = footX / display.width();
            biliWatchY = footY / display.height();
            getPreferences().edit().putFloat("biliWatchX", biliWatchX).putFloat("biliWatchY", biliWatchY).apply();
        } else {
            cornerX = footX;
            cornerY = footY;
            if (master == null) getPreferences().edit().putFloat("cornerX", cornerX / display.width())
                    .putFloat("cornerY", cornerY / display.height()).apply();
        }
        long run = invalidatePending(State.IDLE);
        rest = Rest.LANDED;
        showPose(PetScene.Stage.IDLE);
        AccessibilityNodeInfo root = rootFor(name -> !launcher.isEmpty() && launcher.equals(name));
        LauncherTargets.NearbyIcon icon = null;
        if (root != null) {
            try {
                icon = LauncherTargets.nearestIcon(root, launcher, display, footX, footY,
                        getResources().getDisplayMetrics().density);
            } finally {
                root.recycle();
            }
        }
        String label = icon == null ? "" : icon.label;
        if (master == null) {
            if ("哔哩哔哩".equals(label) || "B站".equals(label)) lastVideo = BiliPlayer.PKG;
            else if ("抖音".equals(label)) lastVideo = DOUYIN;
        }
        PetInteraction.Landing kind = PetInteraction.Landing.match(label);
        if (master != null) master.interaction(label.contains("微信") ? "WECHAT_DROP" : "OTHER_DROP",
                "label", label, "footX", footX, "footY", footY, "text", kind.line(label));
        pet.setInteractionThought(kind.line(label), kind.mood);
        String match = icon == null ? "<none>" : label + " center=" + icon.x + "," + icon.y
                + " distanceDp=" + Math.round(icon.distance / getResources().getDisplayMetrics().density);
        Log.i(TAG, "PetTouch DROP launcherTree=" + (root != null) + " foot=" + Math.round(footX) + ","
                + Math.round(footY) + " icon=" + match + " category=" + kind + " mood=" + kind.mood
                + " durationMs=" + PetInteraction.LAND_MS);
        logTouchTarget();
        later(run, PetInteraction.LAND_MS, this::restAfterTouch);
    }

    private final class PetTouch implements View.OnTouchListener {
        private final GestureDetector tap = new GestureDetector(PetService.this,
                new GestureDetector.SimpleOnGestureListener() {
                    @Override
                    public boolean onDown(MotionEvent event) {
                        return true;
                    }

                    @Override
                    public boolean onSingleTapConfirmed(MotionEvent event) {
                        if (!ordinaryTouch() || generation != touchRun || event.getDownTime() != downTime) return true;
                        if (exitMenu != null) dismissMenu();
                        else if (state == State.IDLE && yRatio >= 0 && yRatio <= 1) idleTap(yRatio);
                        else if (state == State.WATCH && lastThought != null) showThought(lastThought);
                        return true;
                    }

                    @Override
                    public boolean onDoubleTap(MotionEvent event) {
                        if (!ordinaryTouch()) return true;
                        dismissMenu();
                        giveBack(180000);napEnd=elapsed()+180000;riceNapOwner=ownerUntil;
                        awakeUntil=0;
                        sleep();
                        daytimeAwake=false;
                        heartbeat("sleep");
                        return true;
                    }

                    @Override
                    public void onLongPress(MotionEvent event) {
                        if (ordinaryTouch() && generation == touchRun){
                            showExitMenu();
                        }
                    }
                });
        private float downX;
        private float downY;
        private float beforeX;
        private float beforeY;
        private float yRatio;
        private long downTime;
        private long touchRun;
        private boolean wasAwake;
        private boolean dragging;
        private final PetInteraction.Shake shake = new PetInteraction.Shake();

        private void dragTo(float dx, float dy) {
            setFoot(clamp(beforeX + dx, dp(45), display.width() - dp(45)),
                    clamp(beforeY + dy, dp(102), display.height() - dp(74)), dx >= 0);
        }

        @Override
        public boolean onTouch(View view, MotionEvent event) {
            dropSalt();saltOwnerUntil=elapsed()+5000;
            int action = event.getActionMasked();
            if(action==MotionEvent.ACTION_OUTSIDE){
                // Never read outside coordinates. A fresh delivery proves this attachment sees takeover.
                if(inStroke){interruptStroke();return false;}
                if(review==null || !review.isShowing()) {
                    link.owner(elapsed()+5000);
                    turn.touch(elapsed(),true);
                    if(trial || armed || turn.pending() || observing || gameUntil>elapsed() || DailySurface.video(foreground))
                        takeOver(true);
                }
                return false;
            }
            if(inStroke && (action==MotionEvent.ACTION_DOWN || action==MotionEvent.ACTION_CANCEL ||
                    action==MotionEvent.ACTION_POINTER_DOWN)){interruptStroke();return true;}
            if(action==MotionEvent.ACTION_DOWN && (trial || armed)){takeOver(false);return true;}
            if(action==MotionEvent.ACTION_UP || action==MotionEvent.ACTION_CANCEL)contact=false;
            if (!ordinaryTouch()) return true;
            if (action == MotionEvent.ACTION_DOWN) {
                contact=true;
                lastOwner=elapsed();
                giveBack(5000);
                awakeUntil=elapsed()+480000;
                heartbeat("idle");
                // Capture the effective input window for THIS contact, before interrupting any
                // visible hop. Confirmed-tap callbacks can arrive after the pose/window has moved.
                downTime = event.getDownTime();
                yRatio = view.getHeight() > 0 ? event.getY() / view.getHeight() : -1;
                if (master != null && master.beginMs > 0) master.event("TOUCH_DOWN", "x", event.getRawX(),
                        "y", event.getRawY(), "ratio", yRatio, "inputUptimeMs", downTime);
                downX = event.getRawX();
                downY = event.getRawY();
                beforeX = footX;
                beforeY = footY;
                dragging = false;
                wasAwake = state == State.IDLE && rest != Rest.SLEEP;
                if (wasAwake) {
                    Log.i(TAG, "PetTouch INTERRUPT rest=" + rest);
                    invalidatePending(State.IDLE);
                    rest = Rest.AWAKE;
                    showPose(PetScene.Stage.IDLE);
                    pet.setThought(null, PetScene.Mood.CALM);
                }
                touchRun = generation;
                float density = getResources().getDisplayMetrics().density;
                shake.start(downX / density, downY / density, downTime);
            } else if (generation != touchRun) {
                dragging = false;
                return true;
            } else if (action == MotionEvent.ACTION_MOVE) {
                float dx = event.getRawX() - downX;
                float dy = event.getRawY() - downY;
                if (!dragging && Math.hypot(dx, dy) > ViewConfiguration.get(PetService.this)
                        .getScaledTouchSlop()) {
                    MotionEvent cancel = MotionEvent.obtain(event);
                    cancel.setAction(MotionEvent.ACTION_CANCEL);
                    tap.onTouchEvent(cancel);
                    cancel.recycle();
                    dismissMenu();
                    touchRun = invalidatePending(State.DRAGGING);
                    showPose(PetScene.Stage.DRAG);
                    String line = PetInteraction.DRAG[dragLine];
                    dragLine = (dragLine + 1) % PetInteraction.DRAG.length;
                    pet.setInteractionThought(line, PetScene.Mood.SURPRISED);
                    if (master != null) master.interaction("DRAG_BEGIN", "x", event.getRawX(), "y", event.getRawY(), "text", line);
                    Log.i(TAG, "PetTouch DRAG_BEGIN pose=DRAG mood=SURPRISED line=" + line);
                    dragging = true;
                }
                if (dragging) {
                    dragTo(dx, dy);
                    float density = getResources().getDisplayMetrics().density;
                    if (shake.move(event.getRawX() / density, event.getRawY() / density, event.getEventTime())) {
                        pet.setInteractionThought(PetInteraction.FAST, PetScene.Mood.SURPRISED);
                        if (master != null) master.interaction("DRAG_FAST", "x", event.getRawX(), "y", event.getRawY(), "text", PetInteraction.FAST);
                        Log.i(TAG, "PetTouch DRAG_FAST line=" + PetInteraction.FAST);
                    }
                    return true;
                }
            } else if (action == MotionEvent.ACTION_UP && dragging) {
                dragging = false;
                dragTo(event.getRawX() - downX, event.getRawY() - downY);
                land();
                return true;
            } else if (action == MotionEvent.ACTION_CANCEL && dragging) {
                dragging = false;
                Log.i(TAG, "PetTouch DRAG_CANCEL");
                restAfterTouch();
                if (wasAwake) {
                    rest = Rest.AWAKE;
                    showPose(PetScene.Stage.IDLE);
                    pet.setThought(null, PetScene.Mood.CALM);
                    logTouchTarget();
                    later(generation, PetInteraction.AWAKE_MS, PetService.this::restAfterTouch);
                }
                return true;
            } else if ((action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) && wasAwake) {
                later(generation, PetInteraction.AWAKE_MS, PetService.this::restAfterTouch);
            }
            return tap.onTouchEvent(event);
        }
    }

    private int dp(float size) {
        return Math.round(size * getResources().getDisplayMetrics().density);
    }

    private static float clamp(float value, float low, float high) {
        return Math.max(low, Math.min(high, value));
    }

    private static float lerp(float first, float last, float progress) {
        return first + (last - first) * progress;
    }

    @Override public boolean onUnbind(Intent event){stopSalt(false);return super.onUnbind(event);}

    @Override
    public void onInterrupt() {
        stopSalt(false);
        XhsVisit.last.finish("服务已中断");
        reviews.close();
        diagnostic.discard();
        cancelDrawing();
        link.close();
        giveBack(5000);
        if (pet != null) sleep();
    }

    @Override
    public void onDestroy() {
        android.app.AlarmManager manager=getSystemService(android.app.AlarmManager.class);
        if(manager!=null)manager.cancel(afterTen);
        night.removeCallbacks(reviewWhenQuiet);
        stopSalt(false);
        XhsVisit.last.finish("服务已退出");
        reviews.close();
        diagnostic.discard();
        cancelDrawing();
        if(state==State.CAPTURE)capture.end();
        if (instance == this) instance = null;
        reclaim();
        forgetView();link.close();
        observer.removeCallbacksAndMessages(null);
        if (pet != null) {
            releaseMaster("ABORT", "service-destroyed");
            abortShoot("service-destroyed");
            invalidatePending(State.IDLE);
            enabled = false;
            syncVisibility();
            pet.destroy();
        }
        if (thoughts != null) thoughts.close();
        if (receiverRegistered) unregisterReceiver(screenState);
        super.onDestroy();
    }
}
