import { createHash } from 'node:crypto';

function fingerprint({ role, text }) {
  return createHash('sha256').update(JSON.stringify([role, text.normalize('NFC').trim()])).digest('hex');
}

// Dry comparison only. The caller supplies synthetic rows, never file or device paths.
export function reconcileDelta({ phone, cloudMessages = [], cutoffMs = 0 } = {}) {
  if (!Number.isSafeInteger(cutoffMs)) throw Error('Invalid cutoff');
  const known = new Set(cloudMessages.filter(m => typeof m.text === 'string').map(fingerprint));
  const seen = new Set(), candidates = [];
  const counts = { invalid: 0, before: 0, repeated: 0, matched: 0 };
  if (phone !== undefined && !Array.isArray(phone)) throw Error('Expected rows');
  for (const row of phone ?? []) {
    if (!row || !['assistant', 'user'].includes(row.role) || row.status === 'pending' ||
        typeof row.text !== 'string' || !row.text.trim() || !Number.isSafeInteger(row.at)) {
      counts.invalid++;
      continue;
    }
    if (row.at < cutoffMs) { counts.before++; continue; }
    const id = fingerprint(row);
    if (seen.has(id)) { counts.repeated++; continue; }
    seen.add(id);
    if (known.has(id)) { counts.matched++; continue; }
    candidates.push({ at: row.at, role: row.role, fingerprint: id });
  }
  candidates.sort((a, b) => a.at - b.at || a.fingerprint.localeCompare(b.fingerprint));
  return { state: phone === undefined ? 'unknown' : 'review', counts, candidates };
}
