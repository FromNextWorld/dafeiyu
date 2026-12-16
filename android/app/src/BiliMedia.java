package org.fromnextworld.dafeiyu.offline;

import java.util.regex.Pattern;

/** Two short-lived OS playback samples from the shell-only provider. No media text crosses IPC. */
final class BiliMedia {
    private static final Pattern WIRE=Pattern.compile("[0-9a-f]{64}\\.[23]\\.[0-9]{1,13}\\.[0-9]{1,12}");
    private String hash="";
    private int state;
    private long timestamp=-1, position=-1;
    private boolean advanced;

    synchronized boolean pair(String wire,long now) {
        String[] samples=wire.split("~",-1);
        if (samples.length!=2 || !WIRE.matcher(samples[0]).matches() || !WIRE.matcher(samples[1]).matches()) {
            clear(); return false;
        }
        String[] a=samples[0].split("\\."), b=samples[1].split("\\.");
        long t1=Long.parseLong(a[2]), t2=Long.parseLong(b[2]), p1=Long.parseLong(a[3]), p2=Long.parseLong(b[3]);
        if (t1<timestamp || t2<=timestamp || t2>now+30 || now-t2>1800 || t1>=t2 || t2-t1>4200) {
            clear(); return false;
        }
        // A pause or title change invalidates the old playing latch on this same receipt.
        hash=b[0]; state=Integer.parseInt(b[1]); timestamp=t2; position=p2;
        advanced=a[0].equals(b[0]) && a[1].equals("3") && state==3 && p2>p1 && p2-p1<=4*(t2-t1)+200;
        return true;
    }

    synchronized boolean receive(String wire,long now) {
        if (wire==null || !WIRE.matcher(wire).matches()) return false;
        String[] bits=wire.split("\\.");
        int next=Integer.parseInt(bits[1]);
        long sampled=Long.parseLong(bits[2]), pos=Long.parseLong(bits[3]);
        if (sampled<=timestamp || sampled>now+30 || now-sampled>1200) return false;
        long dt=sampled-timestamp, dp=pos-position;
        advanced=next==3 && state==3 && hash.equals(bits[0]) && dt<=4200 && dp>0 && dp<=4*dt+200;
        hash=bits[0]; state=next; timestamp=sampled; position=pos;
        return true;
    }

    synchronized boolean paused(String titleHash, long now) {
        return hash.equals(titleHash) && state == 2 && timestamp <= now + 30 && now-timestamp <= 2600;
    }

    synchronized void clear() { hash=""; advanced=false; state=0; }

    synchronized BiliPlayer.Identity observe(BiliStory story,String titleHash,long now) {
        if (story==null) return null;
        boolean current=titleHash.equals(hash) && timestamp<=now+30 && now-timestamp<=2600;
        if (story.paused) advanced=false;
        String control="unknown";
        if (current && story.paused && state==2) control="play-action";
        if (current && !story.paused && state==3 && advanced) control="pause-action";
        return new BiliPlayer.Identity(story.author,story.title,new BiliPlayer.Match(control,story.roles));
    }
}
