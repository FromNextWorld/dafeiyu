package org.fromnextworld.dafeiyu.offline;

import java.io.IOException;
import javax.crypto.SecretKey;

/** 317 v1. All callbacks run on a single IO worker. Never wait for the UI. */
public interface PhonePort {
    /** One shared instance for the entire admission. Missing support fails closed. */
    default EffectFence316 effects(){return null;}
    /** A process-authenticated, externally supervised channel. Absence denies opening. */
    default Execution316.Transport execution(){return null;}
    default String deviceId(){return null;}
    long elapsed(); // SystemClock.elapsedRealtime()
    Frame current(); // immutable, null => stop all I/O
    char[] takeBearer() throws IOException; // fresh short-lived copy, destroyed after header setup
    SecretKey deviceKey() throws IOException; // local AndroidKeyStore AES/GCM
    SecretKey recoveryKey() throws IOException; // independently recoverable AES-256
    default boolean approve(String purpose,String id,String exactText,long epoch){return false;}
    default String generate(Mail mail){return null;} // only local inference, no tools
    default void receipt(long day,String digest,long revision) throws IOException {}
    enum Activity { playing_game, browsing_social, thinking_diary, eating, in_room_free }
    final class Frame {
        public final long sampled,epoch;
        public final boolean sole,authorized,awake,owner,idle,backup;
        public final Activity activity;
        public final Game game;
        public final String publicSummary,leases;
        public Frame(long sampled,long epoch,boolean sole,boolean authorized,boolean awake,
                     boolean owner,boolean idle,boolean backup,Activity activity,
                     Game game,String publicSummary,String leases){
            this.sampled=sampled;this.epoch=epoch;this.sole=sole;this.authorized=authorized;
            this.awake=awake;this.owner=owner;this.idle=idle;this.backup=backup;
            this.activity=activity;this.game=game;this.publicSummary=publicSummary;this.leases=leases;
        }
    }
    final class Game {
        public final String name;
        public final int wins,losses;
        public Game(String name,int wins,int losses){this.name=name;this.wins=wins;this.losses=losses;}
    }
    final class Mail {
        public final String id,kind,untrustedSummary,untrustedDetail;
        Mail(String id,String kind,String summary,String detail){
            this.id=id; this.kind=kind; this.untrustedSummary=summary; this.untrustedDetail=detail;
        }
    }
}
