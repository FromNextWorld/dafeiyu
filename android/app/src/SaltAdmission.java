package org.fromnextworld.dafeiyu.offline;
import java.io.IOException;

/** A confirmed prior installation is necessary but insufficient.
 * History and integrity need independent trusted evidence. No owner = no admission. */
final class SaltAdmission {
    enum Proof { UNKNOWN, VERIFIED, REJECTED }
    final SaltPreflight metadata;
    final Proof history,integrity,originalKey,exclusive;
    SaltAdmission(SaltPreflight metadata,Proof history,Proof integrity,Proof originalKey,Proof exclusive){
        this.metadata=metadata;this.history=history;this.integrity=integrity;
        this.originalKey=originalKey;this.exclusive=exclusive;
    }
    static SaltAdmission unresolved(SaltPreflight metadata){
        return new SaltAdmission(metadata,Proof.UNKNOWN,Proof.UNKNOWN,Proof.UNKNOWN,Proof.UNKNOWN);
    }
    void requireResume(boolean first)throws IOException{
        if(first||metadata==null||!metadata.compatible(false)||history!=Proof.VERIFIED||
           integrity!=Proof.VERIFIED||originalKey!=Proof.VERIFIED||exclusive!=Proof.VERIFIED)
            throw new IOException();
    }
    interface Action<T>{T run()throws IOException;}
    <T> T afterCheck(boolean first,Action<T> next)throws IOException{
        requireResume(first);return next.run();
    }
}
