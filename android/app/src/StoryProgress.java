package org.fromnextworld.dafeiyu.offline;

/** Public native SeekBar evidence. Samples use the device's monotonic clock. */
final class StoryProgress {
    static final long MAX_SAMPLE_GAP_MS = 4200, FRESH_MS = 2600;
    private String author, title, roles;
    private float position;
    private int advances;
    private long sampled, lastAdvance;

    void reset() {
        author = title = roles = null;
        sampled = lastAdvance = -1;
        advances = 0;
    }

    boolean observe(BiliStory story, long now) {
        if (story == null || story.paused || !Float.isFinite(story.progress)
                || story.progress < 0 || story.progress > 1) {
            reset();
            return false;
        }
        if (!story.author.equals(author) || !story.title.equals(title) || !story.roles.equals(roles)
                || now < sampled || now - sampled > MAX_SAMPLE_GAP_MS || story.progress < position) {
            reset();
            author = story.author;
            title = story.title;
            roles = story.roles;
            position = story.progress;
            sampled = now;
            return false;
        }
        // Ignore extra reads by the renderer and by the gesture's contact-time recheck.
        long dt = now - sampled;
        if (dt >= 180) {
            float delta = story.progress - position;
            if (delta > 0 && delta <= Math.min(.18f, .015f + dt / 5000f)) {
                if (lastAdvance < 0 || now - lastAdvance > FRESH_MS) advances = 0;
                advances = Math.min(2, advances + 1);
                lastAdvance = now;
            } else if (delta > 0) {
                advances = 0;
                lastAdvance = -1;
            }
            sampled = now;
            position = story.progress;
        }
        return advances >= 2 && now - lastAdvance <= FRESH_MS;
    }
}
