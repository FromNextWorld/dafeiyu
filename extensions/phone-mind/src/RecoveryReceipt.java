package org.fromnextworld.dafeiyu.offline;

/** Local evidence only. Never a StopReceipt or a host admission decision. */
public final class RecoveryReceipt {
    public final String deviceId,runId,nonce,method,path,requestSha256,responseSha256,challenge,state;
    public final long generation,sequence,sealVersion;
    public final int unresolvedCount;
    public final boolean lockReleased;
    RecoveryReceipt(String device,String run,long gen,String nonce,long seq,String method,String path,
                    String request,String response,String challenge,long seal,String state,boolean released){
        deviceId=device;runId=run;generation=gen;this.nonce=nonce;sequence=seq;
        this.method=method;this.path=path;requestSha256=request;responseSha256=response;
        this.challenge=challenge;sealVersion=seal;this.state=state;lockReleased=released;
        unresolvedCount="PENDING".equals(state)?1:0;
    }
}
