package org.fromnextworld.dafeiyu.offline;

import java.io.IOException;
import java.util.*;
import static org.fromnextworld.dafeiyu.offline.BowlJson.*;

/** Current lock and sealed local records only. No assertion about an earlier process, queue, UI or permission. */
public final class RecoveryEvidence {
    public final String deviceId,runId,challenge,originalJournalSha256,finalJournalSha256,ledgerSha256,evidenceSha256;
    public final long generation,sealVersion;
    public final boolean originalIntact,allRequestsCovered,lockAcquired,lockReleased,writesDurable;
    public final int unresolvedCount;
    public final List<Operation> operations;
    public static final class Operation {
        public final long sequence;
        public final String nonce,method,path,requestSha256,responseSha256,state;
        Operation(Map<String,Object> op,String result,String status)throws IOException{
            sequence=num(op,"sequence");nonce=str(op,"nonce");method=str(op,"method");path=str(op,"path");
            requestSha256=str(op,"sha256");responseSha256=result;state=status;
            require(nonce.matches("[a-f0-9]{32}")&&requestSha256.matches("[a-f0-9]{64}")&&result.matches("[a-f0-9]{64}"));
        }
    }
    static List<Operation> prior(Map<String,Object> s,Map<String,Object> current)throws IOException{
        List<Operation> list=new ArrayList<>();
        long sequence=0;
        for(Map.Entry<String,Object> item:obj(s.get("verified")).entrySet()){
            Map<String,Object> row=obj(item.getValue()),op=obj(row.get("operation"));
            require(str(op,"run").equals(str(current,"run"))&&num(op,"generation")==num(current,"generation")
                &&num(op,"sequence")==++sequence&&item.getKey().equals(str(op,"nonce"))&&op.size()==7);
            String sha=str(row,"responseSha256");
            Proof316.signCheck(bytes(map("domain","fishbowl-device-318/v1","operation",op,
                "responseSha256",sha,"outcome","DURABLE_COMMITTED_ALL_EFFECTS")),str(row,"commit"));
            require(Boolean.TRUE.equals(row.get("businessChecked")));
            list.add(new Operation(op,sha,"COMMITTED"));
        }
        require(sequence+1==num(current,"sequence"));
        return list;
    }
    RecoveryEvidence(Map<String,Object> s,String finalHash,RecoveryReceipt r)throws IOException{
        require(r.lockReleased&&r.unresolvedCount==0&&r.sealVersion>0&&"RECONCILED".equals(s.get("phase")));
        Map<String,Object> t=obj(s.get("terminal")),op=obj(t.get("operation"));
        List<Operation> rows=prior(s,op);
        rows.add(new Operation(op,r.responseSha256,r.state));
        operations=Collections.unmodifiableList(rows);deviceId=r.deviceId;runId=r.runId;
        challenge=r.challenge;generation=r.generation;sealVersion=r.sealVersion;
        originalJournalSha256=str(t,"origin");finalJournalSha256=finalHash;ledgerSha256=str(t,"ledger");
        evidenceSha256=str(t,"evidenceSha256");
        for(String v:new String[]{originalJournalSha256,finalJournalSha256,ledgerSha256,evidenceSha256})
            require(v.matches("[a-f0-9]{64}"));
        require(!originalJournalSha256.equals(finalJournalSha256));
        originalIntact=allRequestsCovered=lockAcquired=lockReleased=writesDurable=true;
        unresolvedCount=0;
    }
}
