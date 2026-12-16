package org.fromnextworld.dafeiyu.offline;

import android.graphics.Rect;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.ArrayList;
import java.util.List;

/** A single main-thread sample. Keep identity, player geometry and all marks in the same root/window. */
final class BiliDetails {
    static final String ACTIVITY="com.bilibili.ship.theseus.detail.UnitedBizDetailsActivity";
    BiliStory clip;
    DetailProgress.Reading reading;
    String publication="";
    String reason="identity-unavailable";
    private final List<AccessibilityNodeInfo> owned=new ArrayList<>();
    final StringBuilder trace=new StringBuilder("roles-v1");
    private void mark(String role,String value){trace.append('|').append(role).append('=').append(value);}
    private static String type(AccessibilityNodeInfo n) {
        String c=String.valueOf(n.getClassName());
        if ("android.widget.TextView".equals(c)) return "text";
        if ("android.widget.SeekBar".equals(c)) return "range";
        if ("android.widget.ImageButton".equals(c) || "android.widget.Button".equals(c)) return "button";
        return "view";
    }

    static BiliDetails sample(AccessibilityNodeInfo root,Rect screen) {
        BiliDetails out=new BiliDetails();
        try { out.inspect(root,screen); }
        finally { for(AccessibilityNodeInfo n:out.owned) n.recycle(); out.owned.clear(); }
        return out;
    }
    private AccessibilityNodeInfo one(AccessibilityNodeInfo root,String role,Rect screen,String failure) {
        AccessibilityNodeInfo found=null;
        for(AccessibilityNodeInfo n:root.findAccessibilityNodeInfosByViewId(BiliPlayer.PREFIX+role)) {
            owned.add(n);
            Rect b=box(n);
            if(!n.isVisibleToUser() || !b.intersect(screen)) continue;
            if(n.getWindowId()!=root.getWindowId() || !BiliPlayer.PKG.equals(String.valueOf(n.getPackageName()))) {
                reason="conflicting-window";mark(failure,"window-conflict");return null;
            }
            if(found!=null){reason=failure+"-ambiguous";mark(failure,"multiple");return null;}
            found=n;
        }
        if(found==null) reason=failure+"-missing";
        mark(failure,found==null ? "absent" : type(found));
        return found;
    }
    private static Rect box(AccessibilityNodeInfo n) {Rect b=new Rect();n.getBoundsInScreen(b);return b;}
    static String caption(CharSequence raw,CharSequence spoken) {
        String a=BiliStory.bounded(raw==null?"":raw.toString(),4,180);
        String b=BiliStory.bounded(spoken==null?"":spoken.toString(),4,180);
        if(a.isEmpty() || truncated(a) && (b.isEmpty() || truncated(b))) return "";
        if(truncated(a)) {
            String prefix=a.substring(0,a.length()-(a.endsWith("...")?3:1));
            return prefix.length()>=4 && b.length()>prefix.length() && b.startsWith(prefix) ? b : "";
        }
        if (!b.isEmpty() && !b.equals(a) && !truncated(b)) return "";
        return a;
    }
    private static boolean truncated(String s) { return s.endsWith("...") || s.endsWith("…"); }

    private void inspect(AccessibilityNodeInfo root,Rect screen) {
        if(root==null || root.getWindowId()<0 || !BiliPlayer.PKG.equals(String.valueOf(root.getPackageName()))
                || screen.width()>=screen.height()) { reason="wrong-window";return; }
        AccessibilityNodeInfo area=one(root,"video_area",screen,"player-area");
        if(area==null)return;
        AccessibilityNodeInfo player=one(area,"video_container",screen,"player-ancestor");
        if(player==null)return;
        for(String id:new String[]{"ad_player","ad_countdown","skip_ad","login_panel","comment_panel",
                "reply_panel","share_panel","message_list","search_result","live_badge"})
            if(BiliCamera.hasVisibleId(root,BiliPlayer.PREFIX+id)){reason="blocked-overlay";return;}
        for(String label:new String[]{"仅自己可见","私密视频","仅好友可见","仅粉丝可见","付费专享","充电专属",
                "登录后观看","登录后可看","广告倒计时","跳过广告","试看结束"})
            if(BiliCamera.anyVisible(root.findAccessibilityNodeInfosByText(label))){reason="blocked-overlay";return;}
        AccessibilityNodeInfo separateOwner=null;
        AccessibilityNodeInfo content=one(root,"content_container",screen,"detail-content");
        if(content==null)return;
        AccessibilityNodeInfo tab=one(content,"fl_tab_content_container",screen,"introduction-ancestor");
        if(tab==null)return;
        // In Theseus 9.22 the tab strip and content pager are siblings.
        // Scope all fields to the first visible introduction card, never to the page root.
        if (BiliCamera.hasVisibleId(content,BiliPlayer.PREFIX+"pager")) {
            AccessibilityNodeInfo pager=one(content,"pager",screen,"introduction-pager");
            if(pager==null || !"androidx.viewpager.widget.ViewPager".contentEquals(String.valueOf(pager.getClassName())))return;
            AccessibilityNodeInfo list=one(pager,"recycler",screen,"introduction-list");
            if(list==null || !"androidx.recyclerview.widget.RecyclerView".contentEquals(String.valueOf(list.getClassName())))return;
            AccessibilityNodeInfo owner=one(list,"author_layout",screen,"introduction-owner");
            if(owner==null)return;
            AccessibilityNodeInfo card=owner.getParent();
            if(card==null){reason="no-author-card";return;}
            owned.add(card);
            if(card.getWindowId()!=root.getWindowId() || !card.isVisibleToUser()
                    || !BiliPlayer.PKG.equals(String.valueOf(card.getPackageName()))
                    || box(owner).top<box(list).top-2 || box(owner).top>box(list).top+screen.height()/15
                    || box(card).top < box(content).top-4 || box(card).left>screen.width()/6
                    || box(card).width()<screen.width()*.75f
                    || BiliCamera.hasVisibleId(card,BiliPlayer.PREFIX+"ad_content_layout")) {
                reason="introduction-card-mismatch";return;
            }
            // On 9.22 the owner and the introduction are consecutive, distinct rows.
            // Resolve the introduction from the playback-count row; never read a recommendation or an inline ad.
            if(!BiliCamera.hasVisibleId(card,BiliPlayer.PREFIX+"views")){
                AccessibilityNodeInfo vc=one(list,"views",screen,"primary-views");
                if(vc==null)return;
                AccessibilityNodeInfo intro=vc.getParent();
                if(intro==null){reason="no-count-parent";return;}
                owned.add(intro);
                if(!intro.isVisibleToUser() || intro.getWindowId()!=root.getWindowId()
                        || !BiliPlayer.PKG.equals(String.valueOf(intro.getPackageName()))
                        || box(intro).top < box(owner).bottom-4 || box(intro).top>box(owner).bottom+screen.height()/10
                        || box(intro).left>screen.width()/6 || box(intro).width()<screen.width()*.7f
                        || BiliCamera.hasVisibleId(intro,BiliPlayer.PREFIX+"ad_content_layout")
                        || BiliCamera.hasVisibleId(intro,BiliPlayer.PREFIX+"recommend")) {
                    reason="separate-introduction-geometry";return;
                }
                mark("introduction","adjacent-rows");
                separateOwner=owner;
                tab=intro;
            } else tab=card;
        }
        AccessibilityNodeInfo views=one(tab,"views",screen,"view-count");
        if(views==null)return;
        AccessibilityNodeInfo date=one(tab,"time",screen,"publication-time");
        if(date==null || one(tab,"danmakus",screen,"danmaku-count")==null)return;
        AccessibilityNodeInfo up=separateOwner!=null?separateOwner:one(tab,"author_layout",screen,"author-ancestor");
        if(up==null)return;
        AccessibilityNodeInfo name=one(up,"author_name",screen,"author");
        if(name==null)return;
        AccessibilityNodeInfo title=one(tab,"title",screen,"primary-title");
        if(title==null)return;
        Rect n=box(name),t=box(title);
        if(n.left>=screen.width()/2 || t.left>=screen.width()/6 || t.top<n.bottom || t.bottom>box(views).top+2) {
            reason="identity-geometry";return;
        }
        CharSequence rawAuthor=name.getText();
        String author=BiliStory.bounded(rawAuthor==null?"":rawAuthor.toString(),1,24);
        if(author.isEmpty()){reason="author-format";return;}
        CharSequence raw=title.getText(), spoken=title.getContentDescription();
        mark("title-label",raw==null || raw.length()==0?"empty":truncated(raw.toString())?"elided":"present");
        mark("spoken-label",spoken==null || spoken.length()==0?"empty":truncated(spoken.toString())?"elided":"present");
        String caption=caption(raw==null?null:raw.toString().trim(),spoken==null?null:spoken.toString().trim());
        if(caption.isEmpty()){reason="title-format-or-truncated";return;}
        // The visible introduction can distinguish two same-author works with the same title.
        // Retain only a normalized numeric publication discriminator in process, never in a request or log.
        String stamp=String.valueOf(date.getText());
        if(!stamp.matches("[0-9]{4}(?:年[0-9]{1,2}月[0-9]{1,2}日|-[0-9]{1,2}-[0-9]{1,2}) [0-2]?[0-9]:[0-5][0-9](?::[0-5][0-9])?")){
            reason="publication-identity-unreadable";return;
        }
        publication=stamp;
        clip=new BiliStory(author.startsWith("@")?author:"@"+author,caption,"bili-native-detail-introduction",false,Float.NaN);
        Rect video=box(player);
        video.bottom=Math.min(video.bottom,box(content).top);
        if(!video.intersect(screen) || video.width()<screen.width()*.8 || video.height()<screen.height()*.2) {
            reason="control-area";return;
        }
        AccessibilityNodeInfo controls=one(player,"control_container",video,"control-ancestor");
        if(controls==null)return;
        DetailControls observed=DetailControls.read(controls,video,root.getWindowId());
        reason=observed.status;reading=observed.reading;
        trace.append(observed.roles());
    }
}

