package org.fromnextworld.dafeiyu.offline;

public class TestMind {
    public static void main(String[] args) throws Exception {
        String run = java.util.UUID.randomUUID().toString().replace("-","");
        EffectFence316 f = new EffectFence316(run,1);
        if (!f.advance(1) || !f.revoke() || f.advance(2) || !f.drained()) throw new AssertionError();
        if (!PhoneMind.daytime(2*3600000L) || PhoneMind.daytime(17*3600000L)) throw new AssertionError();
        System.out.println("Phone mind / epoch, revocation and local day cycle OK");
    }
}
