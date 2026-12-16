package org.fromnextworld.dafeiyu.offline;

import java.util.Random;

// A lane puzzle. The only learned instruction is a declarative avoid(cell) in
// this game's own coordinates. No interpreter, scripts or third-party input.
final class TideGame {
    final int seed;
    final int[] reefs=new int[6];
    int turn, lane=1;
    boolean lost;
    TideGame(int seed) {
        this.seed=seed;
        Random rng=new Random(seed);
        for(int i=0;i<reefs.length;i++) reefs[i]=rng.nextInt(3);
        reefs[rng.nextInt(reefs.length)]=1;
    }
    boolean won(){ return !lost && turn==reefs.length; }
    boolean done(){ return lost || won(); }
    void move(int to) {
        if(done() || to<0 || to>2 || Math.abs(lane-to)>1) throw new IllegalArgumentException();
        lane=to;
        lost=reefs[turn++]==lane;
    }
    int choose(int mask){
        int target=1;
        if((mask & (1<<turn))!=0 && reefs[turn]==target) target=lane==2?2:0;
        return target;
    }
    TideGame replay(int rules) {
        TideGame run=new TideGame(seed);
        while(!run.done()) run.move(run.choose(rules));
        return run;
    }
    String learn() {
        int mask=0;
        String trace="";
        for(int i=0;i<=reefs.length;i++){
            TideGame failed=replay(mask);
            if(failed.won()) return seed+":"+mask+":"+trace;
            // Each loss adds only the observed collision at that step.
            mask|=1<<(failed.turn-1);
            trace+=failed.turn;
        }
        throw new IllegalStateException();
    }
    int verify(String saved) {
        if(saved==null || saved.isEmpty() || !saved.equals(learn())) return 0;
        int mask=Integer.parseInt(saved.split(":")[1]);
        return mask>0 && mask<64 && replay(mask).won()?mask:0;
    }
    String board() {
        StringBuilder b=new StringBuilder();
        for(int i=0;i<6;i++) {
            b.append(i==turn?"▶  ":"    ");
            for(int j=0;j<3;j++) b.append(reefs[i]==j?"◆   ":"·   ");
            b.append('\n');
        }
        return b.toString();
    }
}
