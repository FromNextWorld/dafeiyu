package org.fromnextworld.dafeiyu.offline;

/** requestStop and stopStatus may run on any thread. finishStop only on the opening IO thread after its barrier. */
public interface StopSession extends PhoneSession {
    StopReceipt requestStop();
    StopReceipt finishStop();
    StopReceipt stopStatus();
}
