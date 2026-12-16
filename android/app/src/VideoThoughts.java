package org.fromnextworld.dafeiyu.offline;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Rect;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.view.accessibility.AccessibilityNodeInfo;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.SynchronousQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;
import org.json.JSONObject;

final class VideoThoughts {
    private static final String TAG = "DafeiyuPet";
    private static final String DOUYIN = "com.ss.android.ugc.aweme";
    private static final int MAX_NODES = 720;
    private static final int MAX_RESPONSE_BYTES = 8192;

    enum Mood { HAPPY, CURIOUS, DISLIKE, SLEEPY }
    enum Action { WATCH, NEXT, STOP }

    static final class Feed {
        final String caption;
        final String author;
        final String fingerprint;
        final String kind;
        final boolean ad;
        final String playback;

        Feed(FeedText.Visible visible) {
            caption = visible.caption;
            author = visible.author;
            kind = visible.kind;
            ad = visible.ad;
            playback = visible.playback;
            fingerprint = publicFingerprint(author, caption);
        }
    }

    static String publicFingerprint(String author, String title) {
        try {
            byte[] bytes = java.security.MessageDigest.getInstance("SHA-256")
                    .digest((author + "\n" + title).getBytes(StandardCharsets.UTF_8));
            StringBuilder out = new StringBuilder(64);
            for (byte b : bytes) out.append(String.format(Locale.ROOT, "%02x", b & 255));
            return out.toString();
        } catch (java.security.NoSuchAlgorithmException impossible) { throw new AssertionError(impossible); }
    }

    static final class Result {
        final String text;
        final Mood mood;
        final Action action;
        final long dwellMs;
        final String responseText;

        Result(String text, Mood mood, Action action, long dwellMs, String responseText) {
            this.responseText = responseText;
            this.text = text;
            this.mood = mood;
            this.action = action;
            this.dwellMs = dwellMs;
        }
    }

    private boolean closed;
    VideoThoughts(Context context) {}
    String lastFailure(){return "offline";}
    void cancel(){}
    void close(){closed=true;}
    static boolean hasPairingCode(Context context){return false;}
    // Legacy desktop inference removed. Never read pairing preferences.
    static Feed read(AccessibilityNodeInfo root) {
        return read(root, false);
    }

    static Feed read(AccessibilityNodeInfo root, boolean shoot) {
        return read(root, shoot, false);
    }

    static Feed read(AccessibilityNodeInfo root, boolean shoot, boolean requirePlaying) {
        if (root == null || !DOUYIN.contentEquals(nonNull(root.getPackageName()))) return null;
        Rect viewport = new Rect();
        root.getBoundsInScreen(viewport);
        if (viewport.isEmpty()) return null;
        List<FeedText.Sample> samples = new ArrayList<>();
        int[] budget = {MAX_NODES};
        collect(root, viewport, samples, budget, 0);
        if (budget[0] <= 0) return null;
        FeedText.Visible visible = FeedText.read(samples, shoot, true);
        if (visible == null || "play-action".equals(visible.playback)) return null;
        if (requirePlaying && !FeedText.publicPlayback(samples, visible)) return null;
        return new Feed(visible);
    }

    static Feed readSelected(AccessibilityNodeInfo root) {
        if (root == null || !DOUYIN.contentEquals(nonNull(root.getPackageName()))) return null;
        Rect viewport = new Rect();
        root.getBoundsInScreen(viewport);
        if (viewport.isEmpty()) return null;
        List<FeedText.Sample> samples = new ArrayList<>();
        int[] budget = {MAX_NODES};
        collect(root, viewport, samples, budget, 0);
        if (budget[0] <= 0) return null;
        FeedText.Visible visible = FeedText.read(samples, true, true);
        if (visible == null) return null;
        return new Feed(visible);
    }

    /** QA reads structural signals only. No text, account names, drafts or screen dumps. */
    static String publicPlayerClues(AccessibilityNodeInfo root) {
        Rect viewport = new Rect();
        root.getBoundsInScreen(viewport);
        if (viewport.isEmpty()) return "{}";
        List<FeedText.Sample> samples = new ArrayList<>();
        int[] remaining = {MAX_NODES};
        collect(root, viewport, samples, remaining, 0);
        org.json.JSONObject fields = new org.json.JSONObject();
        org.json.JSONArray clues = new org.json.JSONArray();
        String author = "", avatar = "";
        int edits = 0;
        try {
            for (FeedText.Sample s : samples) {
                String id = s.id.substring(s.id.lastIndexOf('/') + 1);
                String text = FeedText.normalize(s.text);
                if (s.editable) edits++;
                String clue;
                if (id.equals("title")) {
                    clue = text.startsWith("@") ? "author-title" : "other-title";
                    if (text.startsWith("@")) author = text;
                } else if (id.equals("user_avatar")) {
                    clue = "avatar"; avatar = text;
                } else if (id.equals("desc")) clue = "caption";
                else if (id.equals("back_btn") || id.equals("et_search_kw") || id.equals("wa1")) clue = id;
                else if (id.equals("qat")) clue = text.equals("播放视频，按钮") ? "play-action"
                        : text.equals("暂停视频，按钮") ? "pause-action" : "player-control";
                else if (s.editable) clue = id.equals("eyt") && (text.isEmpty()
                        || text.equals("有什么想法，展开说说")) ? "empty-composer" : "other-edit";
                else if (s.left > .68f && text.contains("评论") && text.endsWith("按钮")) clue = "comment-control";
                else if (s.left > .68f && (text.startsWith("未点赞") || text.startsWith("已点赞"))) clue = "like-control";
                else if (text.matches("[0-9.万千+]+\\s*条评论")) clue = "comment-count";
                else continue;
                if (clues.length()<40) clues.put(new org.json.JSONObject().put("field", clue)
                        .put("x", Math.round(s.left*1000)).put("top", Math.round(s.top*1000))
                        .put("bottom", Math.round(s.bottom*1000)));
            }
            fields.put("screen", viewport.flattenToString()).put("samples", samples.size())
                    .put("budgetHit", remaining[0] <= 0).put("edits", edits)
                    .put("authorAvatarEqual", !author.isEmpty() && author.equals("@"+avatar)).put("clues", clues);
        } catch (org.json.JSONException impossible) { throw new IllegalStateException(impossible); }
        return fields.toString();
    }

    private static void collect(AccessibilityNodeInfo node, Rect viewport, List<FeedText.Sample> out,
                                int[] remaining, int depth) {
        if (remaining[0]-- <= 0 || !node.isVisibleToUser()) return;
        if (depth > 26) { remaining[0] = 0; return; }
        if (DOUYIN.contentEquals(nonNull(node.getPackageName()))) {
            Rect area = new Rect();
            node.getBoundsInScreen(area);
            if (area.intersect(viewport) && !area.isEmpty()) {
                String text = nonNull(node.getText());
                String description = nonNull(node.getContentDescription());
                String id = nonNull(node.getViewIdResourceName()).toLowerCase(Locale.ROOT);
                float left = (area.left - viewport.left) / (float) viewport.width();
                float top = (area.top - viewport.top) / (float) viewport.height();
                float bottom = (area.bottom - viewport.top) / (float) viewport.height();
                boolean editable = node.isEditable()
                        || nonNull(node.getClassName()).endsWith("EditText");
                if (!text.isEmpty() || editable) {
                    out.add(new FeedText.Sample(text, id, left, top, bottom, node.isSelected(), editable));
                }
                if (!description.isEmpty() && !description.equals(text) && !editable) {
                    out.add(new FeedText.Sample(description, id, left, top, bottom, node.isSelected(), false));
                }
            }
        }
        for (int i = 0; i < node.getChildCount() && remaining[0] > 0; i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child == null) { remaining[0] = 0; return; }
            try {
                collect(child, viewport, out, remaining, depth + 1);
            } finally {
                child.recycle();
            }
        }
    }

    private static String nonNull(CharSequence value) {
        return value == null ? "" : value.toString();
    }


    void decide(Feed feed,String episode,long watched,long remaining,Consumer<Result> callback){
        if(!closed)callback.accept(null);
    }
}
