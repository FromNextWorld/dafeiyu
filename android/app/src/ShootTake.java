package org.fromnextworld.dafeiyu.offline;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** A disposable bridge client and a post-mix voice cue clock, used only by the shell shoot. */
final class ShootTake {
    static final String INTRO = "01_intro_home";
    static final String WALK = "02_go_douyin";
    static final String EAT = "05_eat_rice_sleep";
    static final String VOICE = "local-tone";
    static final String TAG = "DafeiyuShoot";
    final String id = UUID.randomUUID().toString();
    final Handler main = new Handler(Looper.getMainLooper());
    final ExecutorService network = Executors.newSingleThreadExecutor();
    final Context context;
    final PetScene pet;
    volatile boolean closed;
    private volatile HttpURLConnection active;
    int slot = 1;
    boolean tapped;
    boolean swiped;
    boolean returning;
    private JSONObject playing;
    private String lastCaption = "";
    ShootSelection selection;
    Runnable onVoiceStart;
    boolean v2() { return selection != null; }
    long origin;

    ShootTake(Context context, PetScene pet) {
        this.context = context;
        this.pet = pet;
    }

    static long now() { return SystemClock.elapsedRealtime(); }

    void event(String name, Object... pairs) {
        JSONObject obj = new JSONObject();
        try {
            long timestamp = now();
            obj.put("event", name).put("tMs", timestamp).put("episode", id);
            if (v2()) obj.put("planId", selection.id).put("takeMs", timestamp-origin).put("version", 2);
            if (v2() && selection.bili) obj.put("version", 3).put("platform", "bilibili");
            for (int i = 0; i < pairs.length; i += 2) obj.put((String) pairs[i], pairs[i + 1]);
        } catch (JSONException invalid) { throw new IllegalArgumentException(invalid); }
        Log.i(TAG, obj.toString());
    }

    JSONObject pilot(String name) throws Exception {
        try (InputStream in = context.getAssets().open((v2() && selection.bili && name.equals(ShootSelection.INTRO)
                ? "shoot_bili/" : v2() ? "shoot_v2/" : "shoot/") + name + ".json")) {
            return new JSONObject(read(in));
        }
    }

    void request(String operation, VideoThoughts.Feed feed, int attempt, Consumer<JSONObject> done) {
        if(!closed)done.accept(null);
    }

    private static String read(InputStream in) throws IOException {
        ByteArrayOutputStream data = new ByteArrayOutputStream();
        byte[] buf = new byte[2048];
        int n;
        while ((n = in.read(buf)) != -1) {
            if (data.size() + n > 48000) throw new IOException("metadata too large");
            data.write(buf, 0, n);
        }
        return data.toString("UTF-8");
    }

    static boolean validClip(JSONObject clip) {
        if (clip == null || !VOICE.equals(clip.optString("voiceId"))
                || !"external_tts".equals(clip.optString("provider"))
                || clip.optInt("fps") != 30 || clip.optInt("sampleRate") != 48000) return false;
        int frames = clip.optInt("sampleFrames");
        JSONArray env = clip.optJSONArray("mouthEnvelope");
        return frames >= 9600 && frames < 1440000 && env != null
                && clip.optInt("durationMs") == Math.round(frames * 1000.0 / 48000)
                && env.length() == Math.round(frames * 30.0 / 48000)
                && clip.optString("sha256").matches("[a-f0-9]{64}");
    }

    void prepareAndPlay(JSONObject clip, PetScene.Mood mood, boolean eat, Runnable failed, Runnable done){failed.run();}
    void play(JSONObject clip, PetScene.Mood mood, boolean eat, Runnable done){throw new IllegalStateException("offline");}
    void close() {
        closed = true;

        playing = null;
        main.removeCallbacksAndMessages(null);
        pet.lockFirstSpeechFrame(false);
        pet.setSpeechFrame(-1, -1);
        network.shutdownNow();
        HttpURLConnection connection = active;
        if (connection != null) new Thread(connection::disconnect, "shoot-disconnect").start();
    }
}
