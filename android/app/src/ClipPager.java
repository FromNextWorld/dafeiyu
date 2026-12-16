package org.fromnextworld.dafeiyu.offline;

import android.graphics.Rect;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.function.BooleanSupplier;

// Only the public vertical video pager can advance. No fallback to blind coordinates.
final class ClipPager {
    private int budget=480, matches;
    private AccessibilityNodeInfo target;
    private boolean unsafe;
    private void scan(AccessibilityNodeInfo node,String app,Rect bounds,int depth) {
        if(--budget<0 || depth>30){unsafe=true;return;}
        if(!node.isVisibleToUser())return;
        if(!app.contentEquals(node.getPackageName()==null?"":node.getPackageName()) || node.isEditable()){
            unsafe=true;return;
        }
        String id=node.getViewIdResourceName();
        String type=String.valueOf(node.getClassName());
        boolean pager=DailySurface.BILI.equals(app) ? (app+":id/story_view_pager").equals(id)
            : type.endsWith("ViewPager") || type.endsWith("ViewPager2") || type.endsWith("VerticalViewPager");
        if(pager && node.isEnabled() && node.isScrollable() &&
            node.getActionList().contains(AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_FORWARD)) {
            Rect rect=new Rect();
            node.getBoundsInScreen(rect);
            if(rect.contains(bounds.centerX(),bounds.centerY()) && rect.width()>=bounds.width()*.85 &&
                    rect.height()>=bounds.height()*.70 && ++matches==1)target=AccessibilityNodeInfo.obtain(node);
        }
        for(int i=0;i<node.getChildCount() && !unsafe;i++){
            AccessibilityNodeInfo child=node.getChild(i);
            if(child==null)continue;
            try{scan(child,app,bounds,depth+1);}finally{child.recycle();}
        }
    }
    boolean advance(AccessibilityNodeInfo root,String app,int window,BooleanSupplier stillSafe){
        try {
            if(root==null || root.getWindowId()!=window || !DailySurface.video(app))return false;
            Rect bounds=new Rect();root.getBoundsInScreen(bounds);
            if(bounds.height()<=bounds.width())return false;
            if(DailySurface.DOUYIN.equals(app) && !MasterFeedGate.recommendedHome(root)) return false;
            scan(root,app,bounds,0);
            return !unsafe && matches==1 && target.refresh() && target.isVisibleToUser() &&
                target.getWindowId()==window && stillSafe.getAsBoolean() &&
                target.performAction(AccessibilityNodeInfo.ACTION_SCROLL_FORWARD);
        } catch(RuntimeException stale){return false;}
        finally{if(target!=null)target.recycle();}
    }
}
