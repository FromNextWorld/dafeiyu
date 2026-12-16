package org.fromnextworld.dafeiyu.offline;

import android.graphics.Rect;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.List;

/** Check known navigation labels before collecting a public post's author and caption. */
final class MasterFeedGate {
    private MasterFeedGate() {}
    static boolean recommendedHome(AccessibilityNodeInfo root) {
        Rect screen = new Rect();
        root.getBoundsInScreen(screen);
        if (screen.isEmpty() || !nav(root, screen, "首页", false, false)) return false;
        if (!nav(root, screen, "推荐", true, false) && !nav(root, screen, "精选", true, false)) return false;
        for (String other : new String[]{"我", "消息", "朋友", "商城"}) {
            if (nav(root, screen, other, false, true)) return false;
        }
        for (String other : new String[]{"关注", "同城", "直播", "热点", "经验", "团购"}) {
            if (nav(root, screen, other, true, true)) return false;
        }
        for (String header : new String[]{"消息", "私信", "聊天", "搜索结果", "编辑资料", "个人主页"}) {
            if (nav(root, screen, header, true, false)) return false;
        }
        return true;
    }
    private static boolean nav(AccessibilityNodeInfo root, Rect screen, String word, boolean top, boolean selected) {
        List<AccessibilityNodeInfo> matches = root.findAccessibilityNodeInfosByText(word);
        boolean found = false;
        Rect rect = new Rect();
        for (AccessibilityNodeInfo node : matches) {
            try {
                if (!node.isVisibleToUser()) continue;
                node.getBoundsInScreen(rect);
                if (rect.isEmpty() || (top ? rect.bottom > screen.top + screen.height() * .29f
                        : rect.top < screen.top + screen.height() * .78f)) continue;
                for (CharSequence raw : new CharSequence[]{node.getText(), node.getContentDescription()}) {
                    if (raw == null) continue;
                    String label = raw.toString().trim();
                    String prefix = label.split("[，,· ]", 2)[0];
                    if (!(word.equals(prefix) || ("精选".equals(word) && "精选视频".equals(prefix)))) continue;
                    if (!selected || node.isSelected() || label.contains("已选中") || label.contains("当前选中")) found = true;
                }
            } finally { node.recycle(); }
        }
        return found;
    }
}
