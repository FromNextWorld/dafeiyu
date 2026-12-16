package org.fromnextworld.dafeiyu.offline;

// Main-thread callback invalidation. This does not cancel input already owned by Android.
// The app has no independent hardware-contact witness. No flag, IPC or setting can enable it.
final class StrokeFence {
    static boolean trustedSource(){return false;}
    private long sequence,open,owner;
    long issue(long run){
        if(open!=0 || sequence==Long.MAX_VALUE)return 0;
        owner=run;
        return open=++sequence;
    }
    void cancel(){open=0;}
    boolean finish(long run,long receipt){
        if(open==0 || owner!=run || open!=receipt)return false;
        open=0;return true;
    }
}
