package org.fromnextworld.dafeiyu.offline;

import android.graphics.Rect;
import android.view.accessibility.AccessibilityWindowInfo;
import java.util.List;

/** Inspect only window geometry, type and focus. Never ask for a title, anchor, root or screenshot. */
final class PageWindows {
    static boolean safe(List<AccessibilityWindowInfo> windows, int target, int own, int w,int h){
        if(windows==null || windows.isEmpty() || windows.size()>16 || target<0 || w<=0 || h<=w)return false;
        int matches=0,art=0;
        for(AccessibilityWindowInfo win:windows){
            if(win==null || win.getId()<0 || win.getDisplayId()!=0 || win.isInPictureInPictureMode())return false;
            Rect b=new Rect();win.getBoundsInScreen(b);
            if(b.isEmpty() || b.left<0 || b.top<0 || b.right>w || b.bottom>h)return false;
            if(win.getId()==target){
                if(win.getType()!=AccessibilityWindowInfo.TYPE_APPLICATION || !win.isActive() || !win.isFocused() ||
                   b.width()<.94f*w || b.height()<.82f*h || ++matches!=1)return false;
                continue;
            }
            if(win.isActive() || win.isFocused())return false;
            if(own>=0 && win.getId()==own && win.getType()==AccessibilityWindowInfo.TYPE_ACCESSIBILITY_OVERLAY){
                if(++art>1)return false;
                continue;
            }
            // Only narrow full-width system bars outside the central drawing area.
            if(win.getType()!=AccessibilityWindowInfo.TYPE_SYSTEM || b.width()!=w ||
               !((b.top==0 && b.bottom<=.055f*h) || (b.bottom==h && b.top>=.94f*h)))return false;
        }
        return matches==1;
    }
    private PageWindows(){}
}
