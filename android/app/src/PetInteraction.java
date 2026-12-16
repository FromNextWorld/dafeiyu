package org.fromnextworld.dafeiyu.offline;

import java.util.ArrayDeque;
import java.util.Locale;

final class PetInteraction {
    static final long AWAKE_MS = 16000;
    static final long LAND_MS = 4500;
    static final long OPEN_LINE_MS = 1600;
    static final String WAKE = "唔…刚梦到大白米饭就被拍醒啦，再点我一下陪我玩～";
    static final String OPEN = "我来试试跳格子～";
    static final String FAST = "救命啊晃晕了！刚吃的米饭要吐出来啦！";
    static final String[] HEAD = {"别薅本鱼呆毛！会秃的哼！", "再戳脑门要收小鱼干过路费啦！",
            "呆毛是本鱼的信号天线，不准乱拨！", "哎呀痒！老大你手欠是不是～"};
    static final String[] DRAG = {"诶诶？要把本鱼拎去哪儿呀！", "放我下来！小短腿够不着地啦～",
            "别拎后领子，女仆裙要皱了！"};

    enum Landing {
        VIDEO(PetScene.Mood.HAPPY, "放这儿是准本鱼摸鱼刷视频吗？嘿嘿懂我！", "抖音", "B站", "哔哩哔哩", "红果", "快手"),
        FOOD(PetScene.Mood.HAPPY, "闻到香味了！老大是要给本鱼点大白米饭吗？", "美团", "饿了么", "外卖", "大众点评", "肯德基", "麦当劳"),
        WORK(PetScene.Mood.DISLIKE, "我想挪到暖和一点的地方～", "微信", "QQ", "钉钉", "飞书", "时钟", "日历", "笔记", "设置"),
        CAMERA(PetScene.Mood.CURIOUS, "要给本鱼拍新表情包吗？等我把呆毛理顺！", "相机", "相册", "图库"),
        OTHER(PetScene.Mood.CURIOUS, ""), EMPTY(PetScene.Mood.HAPPY, "行吧，那本鱼就在这块空地扎营晒太阳咯～");

        final PetScene.Mood mood;
        private final String message;
        private final String[] labels;

        Landing(PetScene.Mood mood, String message, String... labels) {
            this.mood = mood;
            this.message = message;
            this.labels = labels;
        }

        static Landing match(String label) {
            if (label.isEmpty()) return EMPTY;
            String normalized = label.toUpperCase(Locale.ROOT);
            for (Landing kind : values()) {
                for (String part : kind.labels) {
                    if (normalized.contains(part)) return kind;
                }
            }
            return OTHER;
        }

        String line(String label) {
            return this == OTHER ? "蹲在「" + label + "」旁边替老大看门咯～" : message;
        }
    }

    // Keep a short history in dp. An isolated jump, tiny jitter, or a long pause cannot trip it.
    static final class Shake {
        private static final class Sample {
            final float x, y;
            final long time;

            Sample(float x, float y, long time) {
                this.x = x;
                this.y = y;
                this.time = time;
            }
        }

        private final ArrayDeque<Sample> samples = new ArrayDeque<>();
        private boolean signalled;
        private long cooldownEnds;

        void start(float x, float y, long time) {
            samples.clear();
            samples.add(new Sample(x, y, time));
            signalled = false;
        }

        boolean move(float x, float y, long time) {
            if (signalled || samples.isEmpty()) return false;
            Sample last = samples.peekLast();
            if (time <= last.time) return false;
            if (time - last.time > 180) samples.clear();
            else if (Math.hypot(x - last.x, y - last.y) < 3) return false;
            samples.addLast(new Sample(x, y, time));
            while (samples.size() > 1 && time - samples.peekFirst().time > 500) samples.removeFirst();
            if (time < cooldownEnds || samples.size() < 3) return false;
            Sample first = samples.peekFirst(), previous = first;
            double travel = 0, excursion = 0;
            for (Sample point : samples) {
                travel += Math.hypot(point.x - previous.x, point.y - previous.y);
                excursion = Math.max(excursion, Math.hypot(point.x - first.x, point.y - first.y));
                previous = point;
            }
            long elapsed = time - first.time;
            if (elapsed < 65 || excursion < 36) return false;
            boolean fast = travel >= 66 && travel * 1000 / elapsed >= 660;
            boolean shook = travel >= 145 && travel - Math.hypot(x - first.x, y - first.y) >= 55;
            if (!fast && !shook) return false;
            signalled = true;
            cooldownEnds = time + 1200;
            return true;
        }
    }

    private PetInteraction() {}
}
