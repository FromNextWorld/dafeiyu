package org.fromnextworld.dafeiyu.offline;

/** Immutable module snapshot. Never sufficient by itself for handover. */
public final class StopReceipt {
    public final String runId, state;
    public final long generation;
    public final boolean callsDrained, writesDrained, lockReleased;
    public final int unresolvedCount;

    StopReceipt(String runId,long generation,boolean calls,boolean writes,boolean released,int count) {
        this.runId=runId;
        this.generation=generation;
        callsDrained=calls;
        writesDrained=writes;
        lockReleased=released;
        unresolvedCount=count;
        state=count!=0?"UNRESOLVED":calls&&writes&&released?"STOPPED":"DRAINING";
    }
}
