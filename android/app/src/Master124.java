package org.fromnextworld.dafeiyu.offline;

import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import java.util.UUID;
import org.json.JSONObject;
import org.json.JSONException;

/** Volatile state for a single silent continuous take. No disk, microphone or network client. */
final class Master124 {
    static final String RICE_LINE = "刷饿啦，干碗热乎大白米饭再睡！";
    private static final String[] DESKTOP = {"BELLY_WAKE", "HEAD", "DRAG_BEGIN", "DRAG_FAST", "WECHAT_DROP", "BELLY_OPEN_PENDING"};
    final String id = UUID.randomUUID().toString();
    final Handler watchdog = new Handler(Looper.getMainLooper());
    final float savedX, savedY;
    final boolean savedEnabled;
    final boolean bili;
    final String pins;
    long beginMs;
    long feedStart;
    boolean ready, tapped, pushed, watchArrived;
    int slot = 1;
    int step;
    Master124(float x, float y, boolean enabled, boolean bili, String pins) {
        this.bili = bili; this.pins = pins; savedX = x; savedY = y; savedEnabled = enabled;
    }
    void event(String name, Object... data) {
        JSONObject entry = new JSONObject();
        long elapsedMs = SystemClock.elapsedRealtime();
        try {
            entry.put("take", id).put("event", name).put("elapsedMs", elapsedMs)
                 .put("uptimeMs", SystemClock.uptimeMillis()).put("slot", slot);
            if (beginMs > 0) entry.put("fromBeginMs", elapsedMs - beginMs);
            for (int i = 0; i < data.length; i += 2) entry.put((String)data[i], data[i + 1]);
        } catch (JSONException invalid) { throw new IllegalArgumentException(invalid); }
        Log.i("Dafeiyu124", entry.toString());
    }
    void interaction(String name, Object... data) {
        if (beginMs == 0) return;
        if (step < DESKTOP.length && DESKTOP[step].equals(name)) step++;
        event(name, data);
    }
    boolean allTouches() { return step == DESKTOP.length; }
}
