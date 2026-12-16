package org.fromnextworld.dafeiyu.offline;

/** A playback witness belongs to one visible public identity, control, window and duration. */
final class DetailProgress {
    static final class Reading {
        final String source;
        final double position, total;
        Reading(String source, double position, double total) {
            this.source=source; this.position=position; this.total=total;
        }
    }

    private String key="", source="";
    private double position, total;
    private int advances;
    private long sampled, moved;

    void reset() { key=""; advances=0; sampled=moved=-1; }

    String observe(String identity, Reading reading, long now) {
        if (reading==null || !Double.isFinite(reading.position) || !Double.isFinite(reading.total)
                || reading.total<=0 || reading.position<0 || reading.position>reading.total) {
            reset(); return "no-native-progress";
        }
        boolean newIdentity=!key.equals(identity);
        boolean same=!newIdentity && source.equals(reading.source) && total==reading.total;
        long dt=now-sampled;
        if (!same || dt<0 || dt>2200) {
            String reason="waiting-for-progress";
            if(same) reason="sample-gap";
            else if(!newIdentity) reason=source.equals(reading.source) ? "duration-changed" : "control-source-changed";
            key=identity; source=reading.source; total=reading.total;
            position=reading.position; sampled=now; moved=-1; advances=0;
            return reason;
        }
        double delta=reading.position-position;
        // Extra reads between observer ticks (e.g. callback identity checks) cannot mint an advance.
        // A rewind must invalidate even if it occurs between normal ticks.
        if (delta<0) {
            position=reading.position; sampled=now; moved=-1; advances=0;
            return "seek-or-rewind";
        }
        if (dt>=180) {
            double maxDelta=source.equals("clock") ? 1+2.25*dt/1000.0 : total*(.005+.035*dt/1000.0);
            if (delta>maxDelta) {
                advances=0; moved=-1; position=reading.position; sampled=now;
                return "seek-or-rewind";
            }
            if (delta>0) {
                if (moved>=0 && now-moved>1800) advances=0;
                moved=now; advances=Math.min(2,advances+1);
            }
            sampled=now; position=reading.position;
        }
        if (moved>=0 && now-moved>1800) { advances=0; return "stalled"; }
        return advances>=2 ? "playing" : "waiting-for-progress";
    }
}
