package org.fromnextworld.dafeiyu.offline;

final class DailySurface {
    static final String DOUYIN = "com.ss.android.ugc.aweme";
    static final String BILI = "tv.danmaku.bili";

    static boolean video(String pkg) { return DOUYIN.equals(pkg) || BILI.equals(pkg); }

    static boolean visible(boolean enabled, boolean unlocked, String launcher, String foreground) {
        return enabled && unlocked && !foreground.isEmpty() &&
                (foreground.equals(launcher) || video(foreground));
    }

    static String target(String current, String lastVideo) {
        return video(current) ? current : BILI.equals(lastVideo) ? BILI : DOUYIN;
    }

    private DailySurface() {}
}
