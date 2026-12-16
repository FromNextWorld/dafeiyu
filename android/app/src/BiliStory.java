package org.fromnextworld.dafeiyu.offline;

import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Native Bilibili 9.22 Story profile from the public on-device player. */
final class BiliStory {
    private static final Pattern COUNT = Pattern.compile("(.+)(?:  |\\n)\u200e(?:(?:[0-9]+天前|(?:20[0-9]{2}年)?(?:[1-9]|1[0-2])月(?:[1-9]|[12][0-9]|3[01])日) · )?[0-9]+(?:\\.[0-9]+)?[万亿]?播放 *");
    // Daily only: the public caption can present its play count on a separate line.
    // Accept just UI whitespace and the known left-to-right marker at that boundary.
    private static final Pattern DAILY_COUNT = Pattern.compile("([^\\p{Cc}\\p{Cf}]{4,180}?)[\\p{Zs}\\t\\n\\r\\u200e]+(?:(?:[0-9]+天前|(?:20[0-9]{2}年)?(?:[1-9]|1[0-2])月(?:[1-9]|[12][0-9]|3[01])日) · )?[0-9]+(?:\\.[0-9]+)?[万亿]?播放[\\p{Zs}\\t\\n\\r\\u200e]*");
    static String dailyHeadline(String decorated) {
        Matcher suffix = DAILY_COUNT.matcher(decorated);
        return suffix.matches() ? bounded(suffix.group(1),4,180) : headline(decorated);
    }

    private static final Pattern TIME = Pattern.compile("[0-9]{2,3}:[0-5][0-9] / [0-9]{2,3}:[0-5][0-9]");
    final String author, title, roles;
    final boolean paused;
    final float progress;
    BiliStory(String author, String title, String roles, boolean paused, float progress) {
        this.author=author; this.title=title; this.roles=roles; this.paused=paused; this.progress=progress;
    }

    static int one(List<BiliPlayer.Node> nodes, String id) {
        int found=-1;
        for (int i=0; i<nodes.size(); i++) {
            if (!nodes.get(i).id.equals(BiliPlayer.PREFIX+id)) continue;
            if (found >= 0) return -2;
            found=i;
        }
        return found;
    }

    static boolean under(List<BiliPlayer.Node> nodes, int child, int parent) {
        if (parent < 0 || child < 0) return false;
        for (int i=nodes.get(child).parent; i>=0; i=nodes.get(i).parent) if (i==parent) return true;
        return false;
    }

    static String bounded(String text, int min, int max) {
        int len=text.codePointCount(0,text.length());
        return len>=min && len<=max && text.equals(text.trim()) && !text.matches("(?s).*[\\p{Cc}\\p{Cf}].*") ? text : "";
    }

    static String headline(String decorated) {
        Matcher suffix=COUNT.matcher(decorated);
        return bounded(suffix.matches()?suffix.group(1):decorated,4,180);
    }

    private static int videoTitle(List<BiliPlayer.Node> nodes, int info, int pager) {
        int found=-1, headers=0;
        int header=one(nodes,"space_head"), container=one(nodes,"container_title");
        for (int i=0;i<nodes.size();i++) {
            BiliPlayer.Node n=nodes.get(i);
            if (!n.id.equals(BiliPlayer.PREFIX+"title")) continue;
            if (under(nodes,i,info)) {
                if (found>=0 || !n.action) return -1;
                found=i;
            } else if (++headers!=1 || !under(nodes,header,pager) || !under(nodes,container,header)
                    || container<0 || n.parent!=container || n.action || n.bottom>160 || !n.desc.isEmpty()
                    || !n.text.matches(".+的更多投稿 \\([1-9][0-9]*/[1-9][0-9]*\\)")) return -1;
        }
        return found;
    }

    static BiliStory read(BiliPlayer.Snapshot shot) {
        return read(shot,null);
    }
    private static BiliStory fail(String[] reason,String code) {
        if (reason!=null) reason[0]=code;
        return null;
    }
    static BiliStory read(BiliPlayer.Snapshot shot,String[] reason) { return read(shot,reason,false); }
    static BiliStory daily(BiliPlayer.Snapshot shot) { return read(shot,null,true); }
    private static BiliStory read(BiliPlayer.Snapshot shot,String[] reason,boolean daily) {
        if (!shot.complete) return fail(reason,"incomplete");
        List<BiliPlayer.Node> ns=shot.nodes;
        for (BiliPlayer.Node n:ns) if (BiliPlayer.blocked(n)) return fail(reason,"blocked");
        int pager=one(ns,"story_view_pager"), swipe=one(ns,"swipe_layout"), feeds=one(ns,"feed_videos");
        int player=one(ns,"video_controller"), info=one(ns,"story_ctrl_layer_videoInfo");
        int up=one(ns,"story_upper_info"), widget=one(ns,"story_upper_info_widget");
        int name=one(ns,"name"), title=videoTitle(ns,info,pager), avatar=one(ns,"avatar_layout"), image=one(ns,"layer_avatar");
        int actions=one(ns,"story_ctrl_layer_action"), like=one(ns,"like_layout"), comment=one(ns,"comment_layout");
        int seekLayer=one(ns,"story_ctrl_seekbar_layer"), seek=one(ns,"story_ctrl_seekbar");
        if (!under(ns,swipe,pager) || !under(ns,feeds,swipe) || !under(ns,player,feeds) || !ns.get(pager).story())
            return fail(reason,"player-ancestors");
        if (!under(ns,info,player) || !under(ns,widget,info) || !under(ns,up,widget)) return fail(reason,"up-ancestors");
        if (!under(ns,name,up) || !under(ns,avatar,up) || !under(ns,image,avatar)) return fail(reason,"author-ancestors");
        if (!under(ns,title,info) || under(ns,title,up)) return fail(reason,"unique-video-title");
        if (!under(ns,actions,player) || !under(ns,like,actions) || !under(ns,comment,actions)) return fail(reason,"action-ancestors");
        if (!under(ns,seekLayer,player) || !under(ns,seek,seekLayer)) return fail(reason,"seek-ancestors");
        BiliPlayer.Node who=ns.get(name), caption=ns.get(title), av=ns.get(avatar), im=ns.get(image);
        BiliPlayer.Node likes=ns.get(like), comments=ns.get(comment), bar=ns.get(seek);
        if (!who.text.equals(who.desc) || !av.desc.equals("UP主头像")) return fail(reason,"author-role-label");
        if (!im.action || !who.action || !caption.action || !likes.action || !comments.action
                || !BiliPlayer.like(likes) || !BiliPlayer.comment(comments)) return fail(reason,"native-actions");
        if (who.top<380 || who.top>=940 || who.left>=480 || caption.top<who.top || caption.top>=955 || caption.left>=480
                || im.left<av.left-2 || im.right>av.right+2 || im.top<av.top-2 || im.bottom>av.bottom+2
                || av.right>who.left || likes.left<610 || comments.left<610 || likes.top>=comments.top
                || !bar.type.equals("android.widget.SeekBar")) return fail(reason,"role-geometry-or-seek-type");
        String handle=bounded(who.text,1,24);
        String headline=daily ? dailyHeadline(caption.text) : headline(caption.text);
        if (handle.isEmpty()) return fail(reason,"author-format");
        if (headline.isEmpty()) return fail(reason,"title-format");
        if (!headline.equals(daily ? dailyHeadline(caption.desc) : headline(caption.desc))) return fail(reason,"title-text-description-mismatch");
        int button=one(ns,"story_ctrl_play"), time=one(ns,"story_ctrl_pause_seek");
        if (button == -2 || time == -2 || (button>=0)!=(time>=0)) return fail(reason,"partial-pause-overlay");
        if (button>=0 && !(under(ns,button,player) && under(ns,time,player)
                && ns.get(button).action && (ns.get(button).desc.equals("暂停") || ns.get(button).desc.equals("播放")) && TIME.matcher(ns.get(time).text).matches()))
            return fail(reason,"pause-control-mismatch");
        String roles=ns.get(pager).id+"|"+who.id+"|"+caption.id+"|"+im.id+"|"+likes.id+"|"+comments.id+"|"+bar.id;
        return new BiliStory(handle.startsWith("@")?handle:"@"+handle,headline,roles,button>=0,bar.progress);
    }

}
