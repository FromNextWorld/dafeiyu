package org.fromnextworld.dafeiyu.offline;

import android.graphics.Rect;
import android.view.accessibility.AccessibilityNodeInfo;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Only the active Bilibili root reaches this sampler. No tree, free text or picture is persisted. */
final class ShootBiliCamera {
    private static final int MAX_NODES = 800;
    static BiliPlayer.Snapshot sample(AccessibilityNodeInfo root, Rect display) {
        BiliPlayer.Snapshot result = new BiliPlayer.Snapshot();
        Rect window = new Rect();
        root.getBoundsInScreen(window);
        if (!BiliPlayer.PKG.contentEquals(orEmpty(root.getPackageName())) ||
                display.width() >= display.height() || window.left > display.left + display.width()/20 ||
                window.right < display.right - display.width()/20 || window.top > display.height()/10 ||
                window.bottom < display.height()*.9f) {
            result.complete = false;
            return result;
        }
        collect(root, display, result, -1, 0, new int[]{MAX_NODES});
        return result;
    }

    private static void collect(AccessibilityNodeInfo node, Rect screen, BiliPlayer.Snapshot out,
                                int parent, int depth, int[] budget) {
        if (budget[0]-- <= 0 || depth > 40) { out.complete = false; return; }
        if (!node.isVisibleToUser()) return;
        if (!BiliPlayer.PKG.contentEquals(orEmpty(node.getPackageName()))) { out.complete = false; return; }
        Rect r = new Rect();
        node.getBoundsInScreen(r);
        if (!r.intersect(screen)) return;
        String text = orEmpty(node.getText()), desc = orEmpty(node.getContentDescription());
        int own = out.nodes.size();
        out.nodes.add(new BiliPlayer.Node(parent, orEmpty(node.getViewIdResourceName()), text, desc,
                node.isEnabled() && node.isClickable(), node.isEditable() || node.isPassword()
                || orEmpty(node.getClassName()).endsWith("EditText"),
                1000*(r.left-screen.left)/screen.width(), 1000*(r.top-screen.top)/screen.height(),
                1000*(r.right-screen.left)/screen.width(), 1000*(r.bottom-screen.top)/screen.height()));
        BiliPlayer.Node item = out.nodes.get(own);
        item.type = orEmpty(node.getClassName());
        if ((BiliPlayer.PREFIX+"story_ctrl_seekbar").equals(item.id) && item.type.equals("android.widget.SeekBar")) {
            AccessibilityNodeInfo.RangeInfo range = node.getRangeInfo();
            if (range != null && range.getMax()>range.getMin() && range.getCurrent()>=range.getMin()
                    && range.getCurrent()<=range.getMax())
                item.progress=(range.getCurrent()-range.getMin())/(range.getMax()-range.getMin());
        }
        for (int i=0; i<node.getChildCount() && out.complete; i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child == null) { out.complete = false; break; }
            try { collect(child, screen, out, own, depth+1, budget); } finally { child.recycle(); }
        }
    }

    static String clues(BiliPlayer.Snapshot snapshot) throws JSONException {
        JSONObject report = new JSONObject().put("complete", snapshot.complete);
        JSONArray clues = new JSONArray();
        boolean blocked = false;
        for (BiliPlayer.Node n : snapshot.nodes) {
            if (BiliPlayer.blocked(n)) { blocked=true; break; }
        }
        if (!blocked && snapshot.complete) for (BiliPlayer.Node n : snapshot.nodes) {
            String role = n.story() ? "player-scope" : n.name().equals("story_ctrl_play") && n.desc.equals("暂停")
                    ? "story-paused-indicator" : BiliPlayer.playback(n);
            if (role.isEmpty() && BiliPlayer.like(n)) role = "like-control";
            if (role.isEmpty() && BiliPlayer.comment(n)) role = "comment-control";
            if (role.isEmpty() && n.name().matches(".*(?:author|user|name|avatar|face|title|desc|caption|content|story|player|portrait|vertical).*")) role = "structural-id";
            if (role.isEmpty() && n.left <= 80 && n.right >= 920 && n.top <= 180 && n.bottom >= 850) role = "large-container";
            if (role.isEmpty() && n.left < 480 && n.top >= 380 && n.top < 955 &&
                    (!n.text.isEmpty() || !n.desc.isEmpty())) role = "lower-label";
            if (role.isEmpty() && n.action && n.left >= 610 && n.top >= 150 && n.top < 925) role = "right-action";
            if (n.hasId() && !role.isEmpty() && clues.length()<64) clues.put(new JSONObject()
                    .put("id", n.name()).put("role", role).put("clickable", n.action)
                    .put("rect1000", new JSONArray().put(n.left).put(n.top).put(n.right).put(n.bottom)));
        }
        if (!blocked && snapshot.complete) {
            String[] reason={"ok"};
            BiliStory story=BiliStory.read(snapshot,reason);
            report.put("storyIdentity",story!=null).put("storyGate",reason[0]);
            JSONArray roles=new JSONArray();
            for (String id:new String[]{"story_view_pager","swipe_layout","feed_videos","video_controller",
                    "story_ctrl_layer_videoInfo","story_upper_info_widget","story_upper_info","avatar_layout","layer_avatar",
                    "name","space_head","container_title","story_ctrl_layer_action","story_ctrl_seekbar_layer","story_ctrl_seekbar"})
                roles.put(new JSONObject().put("id",id).put("index",BiliStory.one(snapshot.nodes,id)));
            report.put("roleIndexes",roles);
            if (story!=null) report.put("pausedOverlay",story.paused).put("seekFraction",
                    Float.isFinite(story.progress)?(double)story.progress:JSONObject.NULL);
        }
        return report.put("blocked", blocked).put("clues", clues).toString();
    }
    private static String orEmpty(CharSequence s) { return s == null ? "" : s.toString(); }
    private ShootBiliCamera() {}
}
