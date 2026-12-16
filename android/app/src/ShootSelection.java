package org.fromnextworld.dafeiyu.offline;

import android.util.Base64;
import java.io.ByteArrayInputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Bounded shell payload. No caller-supplied paths, commands, package names or gesture targets. */
final class ShootSelection {
    static final String INTRO = "01_intro_fast";
    static final String OUTRO = "04_outro_rice_evolve";
    static final String[] FILES = {"02_shock.wav", "03_existential.wav"};
    final String id;
    final boolean bili;
    final BiliRehearsal rehearsal = new BiliRehearsal();
    final int[][] feet = new int[4][2];
    final Slot[] slots = new Slot[2];

    static final class Slot {
        final String title, author, fingerprint;
        final JSONObject clip;
        Slot(String title, String author, JSONObject clip) {
            this.title = title;
            this.author = author;
            this.clip = clip;
            fingerprint = fingerprint(author, title);
        }
        boolean matches(VideoThoughts.Feed feed) {
            return feed != null && !feed.ad && "视频".equals(feed.kind)
                    && title.equals(feed.caption) && author.equals(feed.author);
        }
    }

    static String fingerprint(String author, String title) {
        return digest((author + "\n" + title).getBytes(StandardCharsets.UTF_8));
    }

    static String hex(byte[] bytes) {
        final char[] digits = "0123456789abcdef".toCharArray();
        StringBuilder value = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) value.append(digits[(b & 255) >> 4]).append(digits[b & 15]);
        return value.toString();
    }

    static String digest(byte[] bytes) {
        try { return hex(MessageDigest.getInstance("SHA-256").digest(bytes)); }
        catch (NoSuchAlgorithmException impossible) { throw new IllegalStateException(impossible); }
    }

    private static String field(DataInputStream data, int min, int max) throws IOException {
        int length = data.readUnsignedShort();
        if (length < min || length > 4*max) throw new IOException("string length");
        byte[] bytes = new byte[length];
        data.readFully(bytes);
        String value = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
        int count = value.codePointCount(0, value.length());
        if (count < min || count > max || !value.equals(value.trim())
                || value.matches("(?s).*[\\p{Cc}\\p{Cf}].*")) throw new IOException("invalid string");
        return value;
    }

    static ShootSelection parse(String encoded) throws IOException, JSONException {
        if (encoded == null || encoded.length() > 4096 || !encoded.matches("[A-Za-z0-9_-]+"))
            throw new IOException("invalid encoding");
        int flags = Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING;
        byte[] bytes = Base64.decode(encoded, flags);
        if (!encoded.equals(Base64.encodeToString(bytes, flags))) throw new IOException("encoding");
        return new ShootSelection(bytes);
    }

    private ShootSelection(byte[] bytes) throws IOException, JSONException {
        id = digest(bytes);
        DataInputStream data = new DataInputStream(new ByteArrayInputStream(bytes));
        int magic = data.readInt();
        bili = magic == 0x44464233;
        if (!bili && magic != 0x44465632) throw new IOException("version");
        for (int[] pair : feet) {
            pair[0] = data.readUnsignedShort();
            pair[1] = data.readUnsignedShort();
            if (pair[0] < 220 || pair[0] > 760 || pair[1] < 380 || pair[1] > 780)
                throw new IOException("crop anchor");
        }
        for (int i=0; i<slots.length; i++) {
            String title = field(data, 4, 180), author = field(data, 2, 25), text = field(data, 1, 80);
            if (!author.startsWith("@")) throw new IOException("author");
            byte[] hash = new byte[32];
            data.readFully(hash);
            int samples = data.readInt();
            if (samples < 201600 || samples > 249600) throw new IOException("duration");
            JSONArray env = new JSONArray();
            int highest = 0;
            int frames = (int)Math.round(samples * 30.0 / 48000);
            for (int j=0; j<frames; j++) {
                int level = data.readUnsignedShort();
                if (level > 1000) throw new IOException("mouth level");
                highest = Math.max(highest, level);
                env.put(level / 1000.0);
            }
            if (highest <= 100) throw new IOException("empty mouth");
            JSONObject clip = new JSONObject().put("provider", "external_tts")
                    .put("voiceId", ShootTake.VOICE).put("source", "selection")
                    .put("fps", 30).put("mouthEnvelope", env).put("frameCount", frames).put("sampleRate", 48000)
                    .put("sampleFrames", samples).put("durationMs", Math.round(samples / 48.0))
                    .put("text", text).put("file", FILES[i]).put("sha256", hex(hash));
            slots[i] = new Slot(title, author, clip);
        }
        if (data.read() != -1 || slots[0].fingerprint.equals(slots[1].fingerprint)
                || slots[0].clip.getString("sha256").equals(slots[1].clip.getString("sha256")))
            throw new IOException("duplicate or trailing data");
    }
}
