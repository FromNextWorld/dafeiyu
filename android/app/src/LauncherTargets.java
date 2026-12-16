package org.fromnextworld.dafeiyu.offline;

import android.graphics.Rect;
import android.os.Bundle;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.ArrayDeque;
import java.util.Locale;

final class LauncherTargets {
    static final String APP_NAME = "抖音";
    private static final int MAX_NODES = 800;

    static final class Page {
        Rect icon;
        Rect search;
        boolean enteredQuery;
        long signature = 17;
    }

    static final class NearbyIcon {
        final String label;
        final int x, y;
        final double distance;

        NearbyIcon(String label, Rect bounds, double distance) {
            this.label = label;
            x = bounds.centerX();
            y = bounds.centerY();
            this.distance = distance;
        }
    }

    private static final class GridNode {
        final AccessibilityNodeInfo node;
        final boolean inGrid;

        GridNode(AccessibilityNodeInfo node, boolean inGrid) {
            this.node = node;
            this.inGrid = inGrid;
        }
    }

    // Read only marked home-screen/app-grid branches in the active HOME package. This
    // path has no accessibility actions; a drop never clicks a shortcut or enters a query.
    static NearbyIcon nearestIcon(AccessibilityNodeInfo root, String launcher, Rect display,
                                  float footX, float footY, float density) {
        if (launcher.isEmpty() || !launcher.contentEquals(text(root.getPackageName()))) return null;
        ArrayDeque<GridNode> queue = new ArrayDeque<>();
        queue.add(new GridNode(AccessibilityNodeInfo.obtain(root), false));
        NearbyIcon best = null;
        int examined = 0;
        try {
            while (!queue.isEmpty() && examined++ < MAX_NODES) {
                GridNode entry = queue.removeFirst();
                AccessibilityNodeInfo node = entry.node;
                try {
                    if (!node.isVisibleToUser() || !launcher.contentEquals(text(node.getPackageName()))
                            || node.isEditable()) continue;
                    String id = text(node.getViewIdResourceName()).toLowerCase(Locale.ROOT);
                    id = id.substring(id.lastIndexOf('/') + 1);
                    String type = text(node.getClassName()).toLowerCase(Locale.ROOT);
                    if (id.contains("search") || id.contains("widget") || type.contains("widgethost")
                            || id.contains("folder") || id.contains("preview_icons") || id.contains("settings")
                            || id.contains("indicator") || id.contains("drop_target")) continue;
                    boolean grid = entry.inGrid || id.contains("workspace") || id.contains("hotseat")
                            || id.contains("cell_layout") || id.equals("apps_list") || id.equals("apps_view")
                            || type.endsWith("celllayout");
                    if (grid && node.isEnabled() && node.isClickable()
                            && (type.contains("bubbletextview") || type.contains("appicon")
                            || ((type.endsWith("textview") || id.equals("app_icon") || id.equals("icon"))
                            && node.isLongClickable()))) {
                        Rect bounds = new Rect();
                        node.getBoundsInScreen(bounds);
                        float w = bounds.width() / density;
                        float h = bounds.height() / density;
                        if (w >= 24 && h >= 24 && w <= 130 && h <= 140 && w >= h * .5f
                                && w <= h * 1.9f && display.contains(bounds.centerX(), bounds.centerY())) {
                            String label = text(node.getText());
                            if (label.isEmpty()) label = text(node.getContentDescription())
                                    .replaceFirst("[，,\\s]+[0-9]+\\s*个?未读.*$", "");
                            if (!label.isEmpty() && !label.contains("\n") && !label.contains("文件夹")
                                    && !label.equals("搜索") && !label.equals("搜索框")
                                    && !label.matches("[0-9０-９]+[:：][0-9０-９].*")) {
                                double distance = Math.hypot(bounds.centerX() - footX, bounds.centerY() - footY);
                                if (distance <= 115 * density && (best == null || distance < best.distance)) {
                                    best = new NearbyIcon(label, bounds, distance);
                                }
                            }
                        }
                    }
                    for (int i = 0; i < node.getChildCount() && queue.size() < MAX_NODES; i++) {
                        AccessibilityNodeInfo child = node.getChild(i);
                        if (child != null) queue.addLast(new GridNode(child, grid));
                    }
                } finally {
                    node.recycle();
                }
            }
        } finally {
            for (GridNode entry : queue) entry.node.recycle();
        }
        return best;
    }

    /**
     * Inspect only the current launcher's exposed visible nodes. Keep the page identity as
     * an in-memory hash. App names other than the requested target never leave this scan.
     */
    static Page inspect(AccessibilityNodeInfo root, Rect display, boolean enterQuery) {
        Page page = new Page();
        ArrayDeque<AccessibilityNodeInfo> remaining = new ArrayDeque<>();
        remaining.add(AccessibilityNodeInfo.obtain(root));
        int iconRank = -1;
        int searchRank = -1;
        int examined = 0;
        try {
            while (!remaining.isEmpty() && examined++ < MAX_NODES) {
                AccessibilityNodeInfo node = remaining.remove();
                try {
                    for (int index = 0; index < node.getChildCount() && remaining.size() < MAX_NODES; index++) {
                        AccessibilityNodeInfo child = node.getChild(index);
                        if (child != null) remaining.add(child);
                    }
                    if (!node.isVisibleToUser()) continue;

                    Rect region = new Rect();
                    node.getBoundsInScreen(region);
                    if (region.isEmpty() || !display.contains(region.centerX(), region.centerY())) {
                        continue;
                    }
                    String label = text(node.getText());
                    String description = text(node.getContentDescription());
                    String resource = text(node.getViewIdResourceName()).toLowerCase(Locale.ROOT);
                    if (!label.isEmpty() || !description.isEmpty()) {
                        int element = 31 * label.hashCode() + description.hashCode();
                        element = 31 * element + region.centerX() / 12;
                        element = 31 * element + region.centerY() / 12;
                        page.signature = 37 * page.signature + element;
                    }

                    int candidateRank = iconRank(label, description);
                    if (candidateRank >= 0 && candidateRank > iconRank
                            && !(node.isEditable() || resource.contains("search_input"))) {
                        Rect clickable = touchBounds(node, region, display);
                        if (clickable.width() <= display.width() * .55f
                                && clickable.height() <= display.height() * .20f) {
                            page.icon = clickable;
                            iconRank = candidateRank;
                        }
                    }

                    boolean search = label.contains("搜索") || description.contains("搜索")
                            || resource.contains("search");
                    if (enterQuery && node.isEditable() && search) {
                        Bundle args = new Bundle();
                        node.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
                        args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,
                                APP_NAME);
                        page.enteredQuery = node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args);
                        if (page.enteredQuery) break;
                    }
                    if (search && !node.isEditable() && region.height() < display.height() * .16f) {
                        int candidateSearchRank = resource.contains("search") ? 2 : 1;
                        if (candidateSearchRank > searchRank) {
                            page.search = touchBounds(node, region, display);
                            searchRank = candidateSearchRank;
                        }
                    }
                } finally {
                    node.recycle();
                }
            }
        } finally {
            for (AccessibilityNodeInfo node : remaining) node.recycle();
        }
        return page;
    }

    /** Only an unambiguous, native, clickable on-grid icon with the exact public app label. */
    static Rect biliIcon(AccessibilityNodeInfo root, String launcher, Rect screen, float density) {
        if (launcher.isEmpty() || !launcher.contentEquals(text(root.getPackageName()))) return null;
        ArrayDeque<GridNode> todo = new ArrayDeque<>();
        todo.add(new GridNode(AccessibilityNodeInfo.obtain(root), false));
        Rect found = null;
        int count = 0;
        try {
            while (!todo.isEmpty()) {
                if (++count > MAX_NODES) return null;
                GridNode entry = todo.removeFirst();
                AccessibilityNodeInfo node = entry.node;
                try {
                    if (!node.isVisibleToUser() || !launcher.contentEquals(text(node.getPackageName())) || node.isEditable()) continue;
                    String resource = text(node.getViewIdResourceName()).toLowerCase(Locale.ROOT);
                    String id = resource.substring(resource.lastIndexOf('/')+1);
                    String type = text(node.getClassName()).toLowerCase(Locale.ROOT);
                    if (id.matches(".*(?:widget|search|folder|preview|settings|drop_target).*")
                            || type.substring(type.lastIndexOf('.') + 1).contains("widget") || type.contains("folder")) continue;
                    boolean grid = entry.inGrid || id.contains("workspace") || id.contains("hotseat")
                            || id.contains("cell_layout") || type.endsWith("celllayout");
                    if (grid && node.isClickable() && node.isEnabled() && (type.contains("bubbletextview")
                            || type.contains("appicon") || node.isLongClickable() && (type.endsWith("textview") || id.equals("icon")))) {
                        String label = text(node.getText()), description = text(node.getContentDescription());
                        if ("哔哩哔哩".equals(label) || label.isEmpty() && "哔哩哔哩".equals(description)) {
                            Rect area = new Rect();
                            node.getBoundsInScreen(area);
                            float w = area.width()/density, h = area.height()/density;
                            if (found != null || !screen.contains(area) || w<24 || w>130 || h<24 || h>140) return null;
                            found = area;
                        }
                    }
                    for (int i=0; i<node.getChildCount(); i++) {
                        if (todo.size()+count >= MAX_NODES) return null;
                        AccessibilityNodeInfo child = node.getChild(i);
                        if (child != null) todo.addLast(new GridNode(child, grid));
                    }
                } finally { node.recycle(); }
            }
        } finally { for (GridNode pending : todo) pending.node.recycle(); }
        return found;
    }

    private static int iconRank(String label, String description) {
        if (APP_NAME.equals(label) || APP_NAME.equals(description)) return 3;
        if (label.matches("抖音[，,、\\s].*") || description.matches("抖音[，,、\\s].*")) return 2;
        return -1;
    }

    private static Rect touchBounds(AccessibilityNodeInfo node, Rect label, Rect display) {
        if (node.isClickable()) return label;
        AccessibilityNodeInfo parent = node.getParent();
        for (int levels = 0; parent != null && levels < 3; levels++) {
            AccessibilityNodeInfo next = null;
            try {
                Rect region = new Rect();
                parent.getBoundsInScreen(region);
                if (parent.isClickable() && display.contains(region.centerX(), region.centerY())
                        && region.width() < display.width() * .55f
                        && region.height() < display.height() * .18f && region.contains(label)) {
                    return region;
                }
                if (levels < 2) next = parent.getParent();
            } finally {
                parent.recycle();
            }
            parent = next;
        }
        return label;
    }

    private static String text(CharSequence value) {
        return value == null ? "" : value.toString().trim();
    }

    private LauncherTargets() {}
}
