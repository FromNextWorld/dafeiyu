package org.fromnextworld.dafeiyu.offline;

import android.view.accessibility.AccessibilityNodeInfo;
import java.util.List;
import java.util.Arrays;
import java.nio.charset.StandardCharsets;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

// The only extra read is the existing bvid role, strictly inside the single native player.
// Titles, publication timestamps, row positions and progress never supply an identity.
final class ReviewIdentity {
    private final byte[] salt=ReviewWire.random();
    private static AccessibilityNodeInfo single(AccessibilityNodeInfo root,String role,int window) {
        List<AccessibilityNodeInfo> all=root.findAccessibilityNodeInfosByViewId(BiliPlayer.PREFIX+role);
        try {
            if(all.size()!=1)return null;
            AccessibilityNodeInfo n=all.get(0);
            if(n==null || n.getWindowId()!=window || !n.isVisibleToUser() || n.isEditable() || n.isPassword()
                || !BiliPlayer.PKG.contentEquals(String.valueOf(n.getPackageName()))
                || !(BiliPlayer.PREFIX+role).equals(n.getViewIdResourceName()))return null;
            return AccessibilityNodeInfo.obtain(n);
        } finally { for(AccessibilityNodeInfo n:all)if(n!=null)n.recycle(); }
    }
    String sample(AccessibilityNodeInfo root,boolean detail){
        AccessibilityNodeInfo player=null,id=null,unique=null;
        try{
            int w=root.getWindowId();
            if(w<0 || !BiliPlayer.PKG.equals(String.valueOf(root.getPackageName())) || !root.isVisibleToUser())return "";
            player=single(root,detail?"video_container":"video_controller",w);
            if(player==null)return "";
            unique=single(root,"bvid",w);
            id=single(player,"bvid",w);
            if(id==null || !id.equals(unique))return "";
            CharSequence raw=id.getText();
            if(raw==null || raw.length()!=12 || !raw.toString().matches("BV[0-9A-Za-z]{10}"))return "";
            Mac mac=Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(salt,"HmacSHA256"));
            return UsbFrames.hex(Arrays.copyOf(mac.doFinal(raw.toString().getBytes(StandardCharsets.US_ASCII)),16));
        }catch(Exception unavailable){return "";}
        finally{
            if(player!=null)player.recycle();
            if(id!=null)id.recycle();
            if(unique!=null)unique.recycle();
        }
    }
}
