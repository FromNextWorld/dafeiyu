package org.fromnextworld.dafeiyu.offline;

import java.util.*;

/** Issued by exactly one read-only verifier after the original writer lock was released.
 * No StopReceipt, recovery target, host verdict or authority grant is encoded here. */
public final class CleanEvidence316 {
    public final String state="CLEAN_DIRECT";
    public final String deviceId,runId,challenge,originalJournalSha256,finalJournalSha256,
        ledgerSha256,evidenceSha256,sealSha256,signatureSha256;
    public final long generation,sealVersion;
    public final boolean originalIntact,allRequestsCovered,lockAcquired,lockReleased,readOnly;
    public final int unresolvedCount;
    public final List<RecoveryEvidence.Operation> operations;

    public final String previousProofSha256,previousRunId,proofSha256,openSha256;
    public final long openedAtStateRevision,sealedAtStateRevision,previousSealVersion,roundEpoch;
    public final List<Long> operationRevisions;
    public final String sealDigestSha256,prevSealDigestSha256,manifestSha256,sealSignatureSha256;
    public final long operationCount,committedCount,rejectedCount;
    CleanEvidence316(CleanDirect316.Anchor a,String fresh,RoundProof316 proof,String capsuleHash){
        deviceId=a.device;runId=a.run;generation=a.generation;
        challenge=fresh;sealVersion=proof.version;
        originalJournalSha256=finalJournalSha256=a.journal;
        ledgerSha256=a.ledger;evidenceSha256=proof.rawDigest;sealSha256=proof.sealDigest;signatureSha256=proof.signatureDigest;
        operations=Collections.unmodifiableList(new ArrayList<>(proof.rows));
        sealDigestSha256=proof.sealed.digest;prevSealDigestSha256=proof.sealed.priorDigest;
        manifestSha256=proof.sealed.manifestHash;sealSignatureSha256=proof.sealSignatureHash;
        operationCount=proof.sealed.count;committedCount=proof.sealed.committed;rejectedCount=proof.sealed.rejected;
        operationRevisions=Collections.unmodifiableList(new ArrayList<>(proof.revisions));
        previousProofSha256=a.link.pin;previousRunId=a.link.priorRun;proofSha256=capsuleHash;openSha256=a.link.openHash;
        openedAtStateRevision=a.link.base;sealedAtStateRevision=proof.revision;
        previousSealVersion=a.link.previousSeal;roundEpoch=a.link.epoch;
        originalIntact=allRequestsCovered=lockAcquired=lockReleased=readOnly=true;
        unresolvedCount=0;
    }
}
