package org.fromnextworld.dafeiyu.offline;

import android.graphics.Rect;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.Locale;

/** A one-use display grant, never a detector for a video's audience or playback state. */
final class PublicPlayback {
    static final String WX="com.tencent.mm", XHS="com.xingin.xhs";
    static final String FINDER="com.tencent.mm.plugin.finder.ui.FinderHomeAffinityUI";
    static final String DETAIL="com.xingin.matrix.detail.activity.DetailFeedActivity";
    static final int STEP=220;
    private String choice="";
    private int window=-1;
    private long selected,deadline,last=-1,shape;
    private boolean confirmed,draw;
    static boolean platform(String pkg){return WX.equals(pkg)||XHS.equals(pkg);}
    static boolean activity(String pkg,CharSequence name){
        return name!=null && ((WX.equals(pkg)&&FINDER.contentEquals(name)) ||
                (XHS.equals(pkg)&&DETAIL.contentEquals(name)));
    }
    boolean pending(){return !choice.isEmpty();}
    boolean bound(){return window>=0;}
    boolean armed(String pkg){return bound() && choice.equals(pkg);}
    boolean checking(){return confirmed;}
    boolean matches(String pkg,int id){return armed(pkg) && id==window;}
    boolean expired(long now){return !pending() || now<selected || now>=deadline;}
    long remaining(long now){return expired(now)?0:deadline-now;}
    void clear(){choice="";window=-1;confirmed=draw=false;selected=deadline=shape=0;last=-1;}
    boolean choose(String pkg,long now){
        clear();
        if(!platform(pkg))return false;
        choice=pkg;selected=now;deadline=now+30000;return true;
    }
    boolean enter(String active,String reported,CharSequence name,int id,long age,long now){
        if(expired(now) || bound() || !choice.equals(active) || !choice.equals(reported) ||
           !activity(reported,name) || id<0 || age<0 || age>700 || now-age<selected)return deny();
        window=id;deadline=Math.min(deadline,now+8000);return true;
    }
    boolean confirm(String active,long now){
        if(expired(now)||!armed(active)||confirmed)return deny();
        confirmed=true;deadline=now+5000;return true;
    }
    private boolean deny(){clear();return false;}
    boolean visible(String active,long now){
        return draw && confirmed && armed(active) && !expired(now) && now>=last && now-last<550;
    }
    boolean sample(String pkg,AccessibilityNodeInfo root,int w,int h,long now){
        return sample(pkg,root,w,h,now,null);
    }
    boolean sample(String pkg,AccessibilityNodeInfo root,int w,int h,long now,Probe157.Counters stats){
        if(!confirmed || !armed(pkg) || expired(now) || root==null || w<=0 || h<=w ||
           (last>=0 && (now-last>=550 || now<last)))return deny();
        Frame f=new Frame(pkg,window,w,h);f.stats=stats;
        if(!f.walk(root,0) || f.shown<2 || (last>=0 && shape!=f.shape))return deny();
        if(last>=0 && now-last>=130)draw=true;
        shape=f.shape;last=now;return true;
    }
    // Structural continuity only. Never inspect text, descriptions or work IDs. Opt-in probe counts range availability only.
    private static final class Frame {
        final String pkg;
        final int window,w,h;
        int count,shown;
        Probe157.Counters stats;
        long shape=17;
        Frame(String p,int id,int width,int height){pkg=p;window=id;w=width;h=height;}
        void add(int value){shape=shape*1000003+value;}
        static final String[] BLOCK={"edittext","ime_window","payview","qrcode","transfer_","cashier","inputmethod",
            "input","keyboard","payment","wallet","pay_","password","login","auth_","verify","notification","chat",
            "contact","message","msg_","inbox","direct_","private","share","forward","sheet","popup","dialog",
            "comment_panel","comment_list","reply","webview","float_","overlay","panel","drawer","menu","live_room",
            "restricted","friends_only","private_only","draft","sensitive","search_box","send_to","conversation",
            "recipient","remittance","checkout","passcode","redpacket","transfermoney","texteditor","wxpay","bottom_bar_im"};
        boolean walk(AccessibilityNodeInfo n,int depth){
            if(n==null || ++count>180 || depth>22 || n.getWindowId()!=window ||
               n.getPackageName()==null || !pkg.contentEquals(n.getPackageName()))return false;
            if(!n.isVisibleToUser()){add(-1);return depth>0;}
            if(n.isEditable() || n.isPassword() || n.isFocused())return false;
            CharSequence c=n.getClassName();String raw=n.getViewIdResourceName();
            if(c==null || c.length()==0 || c.length()>180)return false;
            if(raw==null)raw="";
            if(raw.length()>160 || (!raw.isEmpty() && !raw.startsWith(pkg+":id/") && !raw.startsWith("android:id/")))return false;
            String cls=c.toString();
            String role=(cls.substring(cls.lastIndexOf('.')+1)+" "+raw.substring(raw.lastIndexOf('/')+1)).toLowerCase(Locale.ROOT);
            for(String token:BLOCK)if(role.contains(token))return false;
            Rect b=new Rect();n.getBoundsInScreen(b);
            if(b.isEmpty() || b.left<0 || b.top<0 || b.right>w || b.bottom>h)return false;
            if(depth==0 && (b.width()<.94f*w || b.height()<.82f*h))return false;
            int size=n.getChildCount();
            if(size<0 || size>180-count)return false;
            shown++;
            if(stats!=null)stats.inspect(n,cls,depth,b,w,h);
            add(cls.hashCode());add(raw.hashCode());add(size);add(depth);add(n.isSelected()?1:0);
            add(b.left);add(b.top);add(b.right);add(b.bottom);
            for(int i=0;i<size;i++){
                AccessibilityNodeInfo child=n.getChild(i);
                try{if(!walk(child,depth+1))return false;}finally{if(child!=null)child.recycle();}
            }
            return true;
        }
    }
}
