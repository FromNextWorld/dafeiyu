package org.fromnextworld.dafeiyu.offline;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/** All strings are data. Only native controls inside a single full-height story player count. */
final class BiliPlayer {
    static final String PKG = "tv.danmaku.bili";
    static final String PREFIX = PKG + ":id/";
    private static final Pattern STORY = Pattern.compile("(?:[a-z0-9]+_)*(?:story|vertical_(?:video|player)|portrait_player)(?:_[a-z0-9]+)*");
    private static final Pattern BLOCKED = Pattern.compile("^(?:登录|私信|会话|消息中心|我的资料|仅自己可见|仅粉丝可见|仅好友可见|私密视频|付费专享|充电专属|广告|推广|直播中|评论区|全部评论|弹幕列表|举报|分享至|搜索结果)$");
    private static final Pattern NON_PLAYER = Pattern.compile(".*(?:comment_(?:panel|sheet|list)|reply_(?:panel|list)|message_list|login_panel|search_result|share_panel|ad_badge|live_badge).*");

    static final class Node {
        final int parent, left, top, right, bottom;
        final String id, text, desc;
        String type = "";
        float progress = Float.NaN;
        final boolean action, edit;
        Node(int parent, String id, String text, String desc, boolean action, boolean edit,
             int left, int top, int right, int bottom) {
            this.parent = parent;
            this.id = id;
            this.text = text;
            this.desc = desc;
            this.action = action;
            this.edit = edit;
            this.left = left; this.top = top; this.right = right; this.bottom = bottom;
        }

        boolean says(String value) { return value.equals(text) || value.equals(desc); }
        boolean hasId() { return id.startsWith(PREFIX) && id.substring(PREFIX.length()).matches("[a-zA-Z][a-zA-Z0-9_]{0,79}"); }
        String name() { return hasId() ? id.substring(PREFIX.length()).toLowerCase(Locale.ROOT) : ""; }
        boolean story() {
            return STORY.matcher(name()).matches() && left <= 80 && right >= 920 && top <= 180 && bottom >= 850;
        }
    }

    static final class Snapshot {
        final List<Node> nodes = new ArrayList<>();
        boolean complete = true;
    }

    static final class Match {
        final String playback, roles;
        Match(String playback, String roles) { this.playback = playback; this.roles = roles; }
    }

    static String playback(Node n) {
        boolean pause = n.says("暂停") || n.says("暂停播放") || n.says("暂停视频") || n.says("暂停视频，按钮");
        boolean play = n.says("播放") || n.says("继续播放") || n.says("播放视频") || n.says("播放视频，按钮");
        if (play == pause) return "";
        return pause ? "pause-action" : "play-action";
    }

    static boolean like(Node n) {
        return n.says("点赞") || n.says("已点赞") || n.says("未点赞") ||
                n.desc.matches("(?:未点赞|已点赞|点赞)[，, ]+[0-9.万千亿+]+(?:次)?(?:，按钮)?");
    }
    static boolean comment(Node n) {
        return n.says("评论") || n.desc.matches("评论[，, ]+[0-9.万千亿+]+(?:条)?(?:，按钮)?");
    }

    static boolean blocked(Node n) {
        return n.edit || BLOCKED.matcher(n.text).matches() || BLOCKED.matcher(n.desc).matches() ||
                NON_PLAYER.matcher(n.name()).matches();
    }

    private static int ancestor(List<Node> nodes, int index, boolean action) {
        int distance = 0;
        for (int i = index; i >= 0; i = nodes.get(i).parent, distance++) {
            Node n = nodes.get(i);
            if (action && i != index && (distance > 2 || n.story() || n.bottom-n.top > 600)) break;
            if (action ? n.action : n.story()) return i;
        }
        return -1;
    }

    static final class Identity {
        final String author, title;
        final Match evidence;
        Identity(String author, String title, Match evidence) {
            this.author = author; this.title = title; this.evidence = evidence;
        }
    }

    static Identity visible(Snapshot shot) {
        if (!shot.complete) return null;
        List<String> authors = new ArrayList<>(), titles = new ArrayList<>();
        for (Node n : shot.nodes) {
            if (blocked(n)) return null;
            if (n.left >= 480 || n.top < 380 || n.top >= 955 || !n.hasId()) continue;
            String id = n.name();
            boolean author = id.matches(".*(?:author|user|name|up_).*") && !id.matches(".*(?:avatar|face|portrait).*");
            if (!author && !id.matches(".*(?:title|desc|caption|content).*")) continue;
            for (String val : new String[]{n.text, n.desc}) {
                if (val.isEmpty() || !val.trim().equals(val) || val.matches("(?s).*[\\p{Cc}\\p{Cf}].*")) continue;
                String value = author && !val.startsWith("@") ? "@"+val : val;
                int length = value.codePointCount(0, value.length());
                List<String> target = author ? authors : titles;
                if (length < (author ? 2 : 4) || length > (author ? 25 : 180) || target.contains(value)) continue;
                if (target.size() >= 4) return null;
                target.add(value);
            }
        }
        Identity found = null;
        for (String author : authors) for (String title : titles) {
            Match evidence = read(shot, author, title);
            if (evidence == null) continue;
            if (found != null) return null;
            found = new Identity(author, title, evidence);
        }
        return found;
    }

    static Match read(Snapshot snapshot, String author, String title) {
        if (!snapshot.complete || author.length() < 2) return null;
        String name = author.substring(1);
        int[] fields = {-1,-1,-1,-1,-1,-1};
        int scope = -1;
        List<Node> nodes = snapshot.nodes;
        for (int i=0; i<nodes.size(); i++) {
            Node n = nodes.get(i);
            if (blocked(n)) return null;
            if (!n.hasId()) continue;
            String id = n.name();
            boolean lower = n.left < 480 && n.top >= 380 && n.top < 955;
            boolean right = n.left >= 610 && n.top >= 150 && n.top < 925;
            int role = -1;
            if (lower && (n.says(author) || n.says(name)) && !id.matches(".*(?:avatar|face|portrait).*") && id.matches(".*(?:author|user|name|up_).*")) role = 0;
            else if (lower && n.says(title) && id.matches(".*(?:title|desc|caption|content).*")) role = 1;
            else if ((lower || right) && id.matches(".*(?:avatar|face|portrait).*") &&
                    (n.says(author) || n.says(name) || n.says(name+"的头像") || n.says("UP主："+name))) role = 2;
            else if (right && like(n) && id.matches(".*(?:like|digg|praise).*")) role = 3;
            else if (right && comment(n) && id.matches(".*(?:comment|reply).*")) role = 4;
            else if (!playback(n).isEmpty() && id.matches(".*(?:play|pause|video|control).*")) role = 5;
            if (role < 0) continue;
            int container = ancestor(nodes, i, false);
            if (container < 0 || role >= 3 && ancestor(nodes, i, true) < 0 || fields[role] >= 0) return null;
            if (scope >= 0 && scope != container) return null;
            scope = container;
            fields[role] = i;
        }
        if (scope < 0) return null;
        StringBuilder signature = new StringBuilder(nodes.get(scope).id);
        for (int i : fields) {
            if (i < 0) return null;
            String id = nodes.get(i).id;
            for (int j=0; j<nodes.size(); j++) {
                if (j != i && id.equals(nodes.get(j).id)) return null;
            }
            signature.append('|').append(id);
        }
        return new Match(playback(nodes.get(fields[5])), signature.toString());
    }
    private BiliPlayer() {}
}
