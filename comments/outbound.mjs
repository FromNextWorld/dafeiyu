import { setTimeout as delay } from 'node:timers/promises';

// No network client is supplied. The demo has no way to select delivery mode.
export async function runOnce(outbound, { dryRun = true, adapters = {}, timeoutMs = 5000 } = {}) {
  const claim = outbound.claim();
  if (!claim) return null;
  if (dryRun !== false) return outbound.receipt(claim, 'dry_run');
  const adapter = Object.hasOwn(adapters, claim.task.platform) && adapters[claim.task.platform];
  if (typeof adapter !== 'function') return outbound.receipt(claim, 'failed');
  let timer;
  const abort = new AbortController();
  let status = 'needs_manual_verify';
  try {
    const result = await Promise.race([
      adapter(claim.task, abort.signal),
      new Promise(resolve => {
        timer = setTimeout(() => { abort.abort(); resolve('needs_manual_verify'); }, timeoutMs);
      })
    ]);
    if (result === 'sent' || result === 'failed') status = result;
  } catch {
    // A transport error cannot establish whether the platform accepted the message.
  } finally { clearTimeout(timer); }
  return outbound.receipt(claim, status);
}

export async function runDaemon(outbound, signal, options = {}) {
  while (!signal.aborted) {
    if (!await runOnce(outbound, options)) {
      try { await delay(300, null, { signal }); }
      catch (e) { if (e.name !== 'AbortError') throw e; }
    }
  }
}
