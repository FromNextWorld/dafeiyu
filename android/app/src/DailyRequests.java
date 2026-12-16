package org.fromnextworld.dafeiyu.offline;

import java.util.LinkedHashMap;

final class DailyRequests {
    private static final int LIMIT = 3;
    private static final class Entry {
        int count;
        long after;
        boolean succeeded;
    }
    private final LinkedHashMap<String, Entry> entries = new LinkedHashMap<>(16, .75f, true);
    private String selection = "";
    private long since, epoch, pending;

    void select(String key, long now) {
        if (selection.equals(key)) return;
        selection = key;
        since = now;
        epoch++;
        pending = 0;
    }

    long begin(String key, long now) {
        if (!key.equals(selection) || key.isEmpty() || now - since < 650 || pending != 0) return 0;
        Entry entry = entries.get(key);
        if (entry == null) {
            entry = new Entry();
            entries.put(key, entry);
            if (entries.size() > 128) entries.remove(entries.keySet().iterator().next());
        }
        if (entry.succeeded || entry.count >= LIMIT || now < entry.after) return 0;
        entry.count++;
        pending = ++epoch;
        return pending;
    }

    boolean finish(String key, long token, boolean success, long now) {
        if (token == 0 || token != pending || !selection.equals(key)) return false;
        pending = 0;
        Entry entry = entries.get(key);
        entry.succeeded = success;
        entry.after = now + (entry.count == 1 ? 1500 : 4000);
        return true;
    }

    long epoch() { return epoch; }
}
