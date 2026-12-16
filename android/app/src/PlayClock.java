package org.fromnextworld.dafeiyu.offline;

// One phone, one ledger. A lease is durable BEFORE the first action; an abandoned
// remainder is never refunded. Runs on the service main thread, never on a peer.
final class PlayClock {
    static final long DAY=86400000, LIMIT=7200000, BLOCK=600000, BREAK=180000, SLICE=10000;
    interface Store { String read(); boolean write(String value); }
    private final Store store;
    private long day=-1, spent, block, last, until, wallUntil, previousMono=-1, previousWall;
    private boolean broken;

    PlayClock(Store store) {
        this.store=store;
        try {
            String raw=store.read();
            if (raw!=null) {
                String[] f=raw.split(",");
                if (f.length!=4) throw new IllegalArgumentException();
                day=Long.parseLong(f[0]); spent=Long.parseLong(f[1]);
                block=Long.parseLong(f[2]); last=Long.parseLong(f[3]);
                if(day<0 || spent<0 || spent>LIMIT || block<0 || block>BLOCK ||
                        last<0 || dayOf(last-1)!=day) broken=true;
            }
        } catch(Exception e) { broken=true; }
    }

    static long dayOf(long wall) {return (wall+28800000L)/DAY;}
    boolean invalid(){return broken;}
    long used(long wall) {return broken ? LIMIT : dayOf(wall)>day ? 0 : spent;}
    void yieldNow() { until=wallUntil=0; }
    long remaining(long wall,long mono) {
        if (broken || dayOf(wall)!=day || mono<previousMono || wall<previousWall) return 0;
        return Math.max(0,Math.min(until-mono,wallUntil-wall));
    }

    boolean available(long wall,long mono) {
        if (remaining(wall,mono)>0) return true;
        return !broken && dayOf(wall)>=day && wall>=last && used(wall)<LIMIT && (block<BLOCK || wall-last>=BREAK);
    }
    boolean acquire(long wall, long mono) {
        if(broken || mono<previousMono || wall<previousWall || dayOf(wall)<day) {
            yieldNow(); return false;
        }
        if (previousMono>=0 && Math.abs((wall-previousWall)-(mono-previousMono))>30000) {
            yieldNow(); broken=true; return false;
        }
        previousMono=mono; previousWall=wall;
        if(remaining(wall,mono)>0) return true;
        if (wall<last) return false;
        long today=dayOf(wall);
        if(today>day) { day=today; spent=0; }
        if(wall-last>=BREAK) block=0;
        long nextDay=(today+1)*DAY-28800000L;
        long grant=Math.min(Math.min(LIMIT-spent,BLOCK-block), Math.min(SLICE,nextDay-wall));
        if(grant<=0) return false;
        spent+=grant; block+=grant; last=wall+grant;
        try {
            if(!store.write(day+","+spent+","+block+","+last)) broken=true;
        } catch(Exception e) {broken=true;}
        if(broken) return false;
        until=mono+grant; wallUntil=last;
        return true;
    }
}
