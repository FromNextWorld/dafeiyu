package org.fromnextworld.dafeiyu.offline;

import java.io.Closeable;
import java.io.IOException;
import java.util.List;

public interface PhoneSession extends Closeable {
    void tick() throws IOException;
    void heartbeat() throws IOException;
    void pull() throws IOException;
    List<PhonePort.Mail> pending() throws IOException;
    void reply(String id) throws IOException;
    void digest(String id) throws IOException;
    void nightly() throws IOException;
    void verifyLatest(String expectedDigest) throws IOException;
    void prune(String id) throws IOException;
    void rest(boolean forced) throws IOException;
    int energy() throws IOException;
    boolean presentLocal(long expectedEpoch) throws IOException;
    void cancel(); // thread safe, permanent, close on IO thread
}
