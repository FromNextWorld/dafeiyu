package org.fromnextworld.dafeiyu.offline;

import android.graphics.Rect;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.function.Consumer;

// Fixed desktop portrait only. No gesture API, account, network, storage or caller coordinates.
final class CapturePose {
    interface Host {
        long now();
        String validate();
        void show(boolean question, Consumer<Boolean> done);
        void restore();
        void later(Runnable callback,long delay);
        void cancel(Runnable callback);
    }

    static final long TIMEOUT=30000;
    static final int LEFT=32,TOP=1002,RIGHT=286,BOTTOM=1256;
    static final float CY=(TOP+BOTTOM)*.5f;
    private final Host host;
    private int serial;
    private String status="idle";
    private long deadline;
    private final Runnable guard=this::checkAgain;

    CapturePose(Host host){this.host=host;}
    boolean active(){return !"idle".equals(status);}
    void end(){
        if(!active())return;
        ++serial;
        status="idle";
        host.cancel(guard);
        host.restore();
    }
    private boolean valid(){
        if(!active())return false;
        if(host.now()>=deadline || host.validate()!=null || host.now()>=deadline){end();return false;}
        return true;
    }
    private void checkAgain(){
        if(valid()) host.later(guard,Math.min(1000,Math.max(1,deadline-host.now())));
    }
    String command(String method){
        if("end".equals(method)){end();return "idle";}
        if("status".equals(method)){valid();return status;}
        if(!"plain".equals(method) && !"question".equals(method))return "invalid";
        if(active() && host.now()>=deadline)end();
        String denied=host.validate();
        if(denied!=null){end();return denied;}
        host.cancel(guard);
        final int current=++serial;
        deadline=host.now()+TIMEOUT;
        status="rendering";
        host.show("question".equals(method),ok->{
            if(serial!=current || !active())return;
            if(!ok){end();return;}
            if(valid())status="ready-"+method;
        });
        // Starting the pose invalidates pending interaction timers. Schedule only afterwards.
        if(active() && serial==current)host.later(guard,Math.max(1,Math.min(1000,deadline-host.now())));
        return status;
    }

    static boolean permitted(boolean enabled,boolean visible,boolean unlocked,String launcher,
                             String foreground,int width,int height,boolean busy,boolean calibrated) {
        return enabled && visible && unlocked && launcher!=null && !launcher.isEmpty()
            && launcher.equals(foreground) && width==1080 && height==2460 && !busy && calibrated;
    }
    static boolean fits(float left,float top,float right,float bottom,float tipX,float tipY){
        return left>=RIGHT && top>=0 && right<=1080 && bottom<=2460 && right>left && bottom>top
            && tipX>=left && tipX<(left+right)*.5f && tipY>=top && tipY<=bottom && Math.abs(tipY-CY)<1;
    }
    // The WebView keeps its 146dp layout and scales about its centre. The
    // service still positions by the foot in the original (unscaled) frame.
    static final int FIFTH_SIZE=330, FIFTH_X=253, FIFTH_Y=1432;
    static final class Placement {
        final int row;
        final float x,y,scale;
        Placement(int row,float x,float y,float scale){
            this.row=row;this.x=x;this.y=y;this.scale=scale;
        }
    }
    static Placement place(int row,float size,float footX,float footY,float dx,float dy,float margin){
        if(row==4){
            float x=RIGHT+margin+footX, y=CY-dy;
            if(!fits(x-footX,y-footY,x-footX+size,y-footY+size,x+dx,y+dy))return null;
            return new Placement(4,x,y,1);
        }
        if(row!=5 || !(size>0))return null;
        float scale=FIFTH_SIZE/size;
        float left=FIFTH_X-(footX+dx)*scale,top=FIFTH_Y-(footY+dy)*scale;
        // Confine the entire scaled surface below QQ, including SVG shadows.
        // The calibrated finger and tail, not the transparent left margin,
        // determine clearance from the red icon. Refuse a changed calibration.
        if(!(Math.abs(left-184)<1 && Math.abs(top-1231)<1 && top>1214
                && left+FIFTH_SIZE<581 && top+FIFTH_SIZE<2460))return null;
        float inset=(size-FIFTH_SIZE)*.5f;
        return new Placement(5,left-inset+footX,top-inset+footY,scale);
    }

    static int row(AccessibilityNodeInfo root,String launcher){
        if(!"com.miui.home".equals(launcher) || root==null || root.getWindowId()<0)return 0;
        Scan scan=new Scan();
        scan.find(root,launcher,root.getWindowId(),0);
        if(scan.invalid || (scan.row==5 && scan.occupied))return 0;
        return scan.row;
    }
    private static final class Scan {
        int remaining=640,row;
        boolean invalid,occupied;
        void find(AccessibilityNodeInfo node,String launcher,int window,int depth){
            if(--remaining<0 || depth>28){invalid=true;return;}
            if(!node.isVisibleToUser() || node.getWindowId()!=window || node.isEditable() || node.isPassword()
                || !launcher.contentEquals(String.valueOf(node.getPackageName())))return;
            Rect box=new Rect();
            node.getBoundsInScreen(box);
            if(box.left==RIGHT && box.top==BOTTOM && box.right==540 && box.bottom==1510)
                occupied=true;
            int slot=box.top==TOP && box.bottom==BOTTOM ? 4 : box.top==BOTTOM && box.bottom==1510 ? 5 : 0;
            if(slot!=0 && box.left==LEFT && box.right==RIGHT && node.isEnabled() && node.isClickable()){
                // Label-free MIUI icon: no visible text and an exact accessible name.
                CharSequence text=node.getText();
                String desc=String.valueOf(node.getContentDescription());
                if((text==null || text.length()==0) &&
                        ("红果短剧".equals(desc) || "红果免费短剧".equals(desc))){
                    if(row!=0){invalid=true;return;}
                    row=slot;
                }
            }
            for(int i=0;!invalid && i<node.getChildCount();i++){
                AccessibilityNodeInfo child=node.getChild(i);
                if(child==null)continue;
                try {find(child,launcher,window,depth+1);}
                finally{child.recycle();}
            }
        }
    }
}
