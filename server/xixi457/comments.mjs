import { randomUUID, createHash } from 'node:crypto';

export const platforms = Object.freeze(['bilibili', 'douyin', 'xiaohongshu', 'channels']);

export class ReviewError extends Error {
  constructor(status = 409) { super('Review refused'); this.status = status; }
}
function requireText(value, limit) {
  if (typeof value !== 'string' || !value.trim() || value !== value.trim() ||
      Array.from(value).length > limit || /[\p{C}\p{Zl}\p{Zp}]/u.test(value)) throw new ReviewError(400);
  return value;
}
function digest(fields) {
  return createHash('sha256').update(JSON.stringify(fields)).digest('hex');
}
function snapshot(row) {
  return Object.freeze({ id: row.id, platform: row.platform, postId: row.postId,
    commentId: row.commentId, comment: row.comment, draft: row.draft,
    revision: row.revision, status: row.status });
}

// Keep the three capabilities separate. Never hand the reviewer API to a worker.
export function createCommentBridge() {
  const rows = new Map(), seen = new Map();
  function ingest({ platform, postId, commentId, comment, draft, kind }) {
    if (kind !== 'public' || !platforms.includes(platform) ||
        ![postId, commentId].every(s => typeof s === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(s))) {
      throw new ReviewError(400);
    }
    requireText(comment, 500);
    requireText(draft, 160);
    const identity = digest([platform, postId, commentId]);
    if (seen.has(identity)) {
      const row = rows.get(seen.get(identity));
      if (row.comment !== comment) throw new ReviewError();
      return snapshot(row);
    }
    if (rows.size >= 100) throw new ReviewError(429);
    const id = randomUUID();
    const row = { id, platform, postId, commentId, comment, draft, identity,
      revision: 1, status: 'pending_approval' };
    rows.set(id, row);
    seen.set(identity, id);
    return snapshot(row);
  }

  function review(action, command) {
    if (!command || typeof command !== 'object' || Array.isArray(command) ||
        Object.keys(command).some(k => !['id', 'revision', 'text'].includes(k))) throw new ReviewError(400);
    const { id, revision, text } = command;
    const row = rows.get(id);
    if (!row) throw new ReviewError(404);
    if (revision !== row.revision) throw new ReviewError();
    if (!['pending_approval', 'approved'].includes(row.status)) throw new ReviewError();
    if (action === 'edit') {
      row.draft = requireText(text, 160);
      row.status = 'pending_approval';
      delete row.approval;
    } else if (action === 'reject') {
      row.status = 'rejected';
      delete row.approval;
    } else if (action === 'approve' && row.status === 'pending_approval' && text === row.draft) {
      row.approval = digest([row.identity, row.comment, row.draft, row.revision]);
      row.status = 'approved';
    } else if (action === 'send' && row.status === 'approved' && text === row.draft &&
        row.approval === digest([row.identity, row.comment, row.draft, row.revision - 1])) {
      row.status = 'approved_queued';
    } else throw new ReviewError();
    row.revision++;
    return snapshot(row);
  }

  function claim() {
    for (const row of rows.values()) {
      if (row.status !== 'approved_queued') continue;
      row.status = 'sending';
      row.revision++;
      row.nonce = randomUUID();
      const task = Object.freeze({ platform: row.platform, postId: row.postId,
        commentId: row.commentId, text: row.draft, idempotencyKey: row.identity });
      return Object.freeze({ id: row.id, nonce: row.nonce, task });
    }
    return null;
  }

  function receipt({ id, nonce }, status) {
    const row = rows.get(id);
    if (!row || !nonce || row.nonce !== nonce ||
        !['sent', 'failed', 'needs_manual_verify', 'dry_run'].includes(status)) throw new ReviewError();
    if (row.status === status) return status;
    if (row.status !== 'sending') throw new ReviewError();
    row.status = status;
    row.revision++;
    return status;
  }

  return Object.freeze({
    ingest,
    reviewer: Object.freeze({ list: () => Array.from(rows.values(), snapshot), review }),
    outbound: Object.freeze({ claim, receipt })
  });
}
