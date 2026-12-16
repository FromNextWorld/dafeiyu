package org.fromnextworld.dafeiyu.offline;

import android.content.Context;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.TextView;

// A bounded, non-focusable button owned by this service. Never forward input
// or read coordinates from an outside event. Only a physical hold may confirm.
final class LocalPrompt extends TextView {
    interface Answer { void accept(LocalPrompt source, boolean accepted); }
    private final WindowManager host;
    private final Answer answer;
    private final int size;
    private boolean closed;
    private long down=-1;
    LocalPrompt(Context ctx,WindowManager wm,Answer a){
        super(ctx);host=wm;answer=a;
        size=Math.round(getResources().getDisplayMetrics().density*56);
        setText("本人确认是公开视频\n按住 1 秒后松开，仅本次自检");
        setGravity(Gravity.CENTER);setTextSize(14);setTextColor(0xffffffff);
        GradientDrawable bg=new GradientDrawable();bg.setColor(0xff183a59);bg.setCornerRadius(size*.2f);
        setBackground(bg);
        setFocusable(false);setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        setFilterTouchesWhenObscured(true);
    }
    void show(){
        WindowManager.LayoutParams p=new WindowManager.LayoutParams(size*4,size,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL |
                WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH | WindowManager.LayoutParams.FLAG_SECURE,
                PixelFormat.TRANSLUCENT);
        p.gravity=Gravity.TOP|Gravity.CENTER_HORIZONTAL;p.y=size;
        host.addView(this,p);
    }
    int ownId(){
        if(closed||!isAttachedToWindow())return -1;
        AccessibilityNodeInfo n=createAccessibilityNodeInfo();
        try{return n==null?-1:n.getWindowId();}finally{if(n!=null)n.recycle();}
    }
    void close(){
        closed=true;down=-1;
        try{setVisibility(View.GONE);}catch(RuntimeException ignored){}
        try{host.removeViewImmediate(this);}catch(RuntimeException ignored){}
    }
    @Override public boolean dispatchTouchEvent(MotionEvent e){
        if(closed)return true;
        int k=e.getActionMasked();
        boolean valid=(k==MotionEvent.ACTION_DOWN || k==MotionEvent.ACTION_MOVE || k==MotionEvent.ACTION_UP)
            && onFilterTouchEventForSecurity(e) && (e.getFlags() & (MotionEvent.FLAG_WINDOW_IS_OBSCURED |
                  MotionEvent.FLAG_WINDOW_IS_PARTIALLY_OBSCURED))==0
            && e.isFromSource(InputDevice.SOURCE_TOUCHSCREEN) && e.getDevice()!=null && !e.getDevice().isVirtual()
            && e.getPointerCount()==1 && e.getToolType(0)==MotionEvent.TOOL_TYPE_FINGER
            && isShown() && e.getX()>=0 && e.getY()>=0 && e.getX()<getWidth() && e.getY()<getHeight()
            && SystemClock.uptimeMillis()-e.getEventTime()>=0 && SystemClock.uptimeMillis()-e.getEventTime()<=250;
        if(valid && k==MotionEvent.ACTION_DOWN && down<0){
            down=e.getDownTime();setText("保持约 1 秒后松开\n移出按钮可取消");return true;
        }
        long held=e.getEventTime()-down;
        if(valid && down>=0 && e.getDownTime()==down && held>=0 && held<=2000){
            if(k==MotionEvent.ACTION_MOVE)return true;
            if(k==MotionEvent.ACTION_UP && held>=800){down=-1;answer.accept(this,true);return true;}
        }
        answer.accept(this,false);return true;
    }
}
