package org.fromnextworld.dafeiyu.offline;

/** In-memory evidence for one plan only. The restore step requires a HOME transition after slot 2. */
final class BiliRehearsal {
    int step;
    private String signature;
    static final String[] NEXT = {"first-playing", "second-playing",
            "return-to-desktop", "first-restored", "ready"};

    void foreground(String pkg, String launcher) {
        if (step == 2 && !launcher.isEmpty() && launcher.equals(pkg)) step = 3;
    }
    boolean ready() { return step == 4; }
    boolean verified(BiliPlayer.Match value) { return value != null && value.roles.equals(signature); }
    String advance(BiliPlayer.Match first, BiliPlayer.Match second) {
        if (step == 2 || ready()) return NEXT[step];
        BiliPlayer.Match actual = step == 1 ? second : first;
        BiliPlayer.Match other = step == 1 ? first : second;
        String state = "pause-action";
        if (other != null || actual == null || !actual.playback.equals(state)) return "need-"+NEXT[step];
        if (signature == null) signature = actual.roles;
        if (!verified(actual)) return "role-profile-changed";
        step++;
        return NEXT[step];
    }
    String signature() { return signature == null ? "" : signature; }
}
