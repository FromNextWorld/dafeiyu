package org.fromnextworld.dafeiyu.offline;

import android.graphics.Rect;
import android.view.accessibility.AccessibilityNodeInfo;

/** Only the active Bilibili root reaches this sampler. No tree, free text or picture is persisted. */
final class BiliCamera {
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
        if (!hasVisibleId(root, BiliPlayer.PREFIX + "story_view_pager")
                || !hasVisibleId(root, BiliPlayer.PREFIX + "story_ctrl_layer_videoInfo")
                || !hasVisibleId(root, BiliPlayer.PREFIX + "story_ctrl_layer_action")) {
            result.complete = false;
            return result;
        }
        for (String marker : new String[]{"私信", "消息中心", "仅自己可见", "仅好友可见", "仅粉丝可见", "私密视频",
                "付费专享", "充电专属", "广告", "推广", "直播中", "评论区", "全部评论", "弹幕列表", "分享至", "登录"}) {
            if (anyVisible(root.findAccessibilityNodeInfosByText(marker))) {
                result.complete = false;
                return result;
            }
        }
        collect(root, display, result, -1, 0, new int[]{MAX_NODES});
        return result;
    }

    static boolean hasVisibleId(AccessibilityNodeInfo root, String id) {
        return anyVisible(root.findAccessibilityNodeInfosByViewId(id));
    }

    static boolean anyVisible(java.util.List<AccessibilityNodeInfo> nodes) {
        boolean found = false;
        for (AccessibilityNodeInfo n : nodes) {
            try { found |= n.isVisibleToUser(); } finally { n.recycle(); }
        }
        return found;
    }

    private static void collect(AccessibilityNodeInfo node, Rect screen, BiliPlayer.Snapshot out,
                                int parent, int depth, int[] budget) {
        if (budget[0]-- <= 0 || depth > 40) { out.complete = false; return; }
        if (!node.isVisibleToUser()) return;
        if (!BiliPlayer.PKG.contentEquals(orEmpty(node.getPackageName()))) { out.complete = false; return; }
        Rect r = new Rect();
        node.getBoundsInScreen(r);
        if (!r.intersect(screen)) return;
        String id = orEmpty(node.getViewIdResourceName());
        boolean role = id.equals(BiliPlayer.PREFIX+"title") || id.equals(BiliPlayer.PREFIX+"name")
                || id.equals(BiliPlayer.PREFIX+"avatar_layout") || id.equals(BiliPlayer.PREFIX+"like_layout")
                || id.equals(BiliPlayer.PREFIX+"comment_layout") || id.equals(BiliPlayer.PREFIX+"story_ctrl_play")
                || id.equals(BiliPlayer.PREFIX+"story_ctrl_pause_seek");
        String text = role ? orEmpty(node.getText()) : "";
        String desc = role ? orEmpty(node.getContentDescription()) : "";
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

    private static String orEmpty(CharSequence s) { return s == null ? "" : s.toString(); }
    private BiliCamera() {}
}
