import { randomUUID } from 'node:crypto';
import { crc32 } from 'node:zlib';
import { createProvider } from '../../creative/providers.mjs';
import { sampleClip } from '../../creative/fixtures.mjs';
import { verifyGame } from '../../creative/h5-game-kit.mjs';
import { Fault } from './timeline.mjs';

const tools = ['image', 'meme', 'video', 'game'];
const valid = (s, max) => typeof s === 'string' && !!s.trim() && s.length <= max && !/[\p{C}\p{Zl}\p{Zp}]/u.test(s);

function validatePng(bytes) {
  if (bytes.length > 1536 * 1024 || bytes.length < 57 ||
      !bytes.subarray(0, 8).equals(Buffer.of(137,80,78,71,13,10,26,10))) throw Error('png');
  let offset = 8, hasPixels = false;
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const kind = bytes.toString('latin1', offset + 4, offset + 8);
    const end = offset + 8 + length;
    if (end + 4 > bytes.length ||
        crc32(bytes.subarray(offset + 4, end)) !== bytes.readUInt32BE(end)) throw Error('chunk');
    if (offset === 8) {
      const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
      if (kind !== 'IHDR' || length !== 13 || !width || !height || Math.max(width, height) > 4096) {
        throw Error('dimensions');
      }
    } else if (kind === 'IDAT' && length) hasPixels = true;
    else if (kind === 'IEND' && !length && hasPixels && end + 4 === bytes.length) return;
    else if (!['PLTE', 'tRNS', 'sRGB', 'gAMA', 'cHRM', 'pHYs'].includes(kind)) throw Error('extra data');
    offset = end + 4;
  }
  throw Error('incomplete');
}

export function validateArtifact(tool, { bytes, type, simulated }) {
  if (typeof simulated !== 'boolean' || !Buffer.isBuffer(bytes)) throw Error('artifact');
  if (tool === 'game' && type === 'text/html') verifyGame(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  else if (tool === 'video' && type === 'video/x-yuv4mpeg' && simulated && bytes.equals(sampleClip())) return;
  else if (['image', 'meme'].includes(tool) && type === 'image/png') validatePng(bytes);
  else throw Error('artifact');
}

// One claim per job. A lost or timed-out claim fails closed, never regenerates.
export function creativeQueue({ now = Date.now, leaseMs = 15000 } = {}) {
  const jobs = new Map();
  const view = j => ({ id: j.id, tool: j.tool, status: j.status, error: j.error,
    simulated: j.artifact?.simulated, type: j.artifact?.type });
  function find(owner, id) {
    const job = jobs.get(id);
    if (!job || job.owner !== owner) throw new Fault(404);
    return job;
  }
  function expire() {
    for (const j of jobs.values()) {
      if (j.status === 'running' && now() >= j.until) {
        j.status = 'failed';
        j.error = 'timeout';
      }
    }
  }
  function submit(owner, { tool, brief, caption = '', requestId }) {
    if (!owner || !tools.includes(tool) || !valid(brief, 240) || !valid(requestId, 64) ||
        (tool === 'meme' ? !valid(caption, 40) : caption !== '')) throw new Fault(400);
    for (const j of jobs.values()) {
      if (j.owner !== owner || j.requestId !== requestId) continue;
      if (j.tool !== tool || j.brief !== brief || j.caption !== caption) throw new Fault(409);
      return view(j);
    }
    if (jobs.size >= 32) throw new Fault(429);
    const job = { id: randomUUID(), owner, requestId, tool, brief, caption, status: 'queued' };
    jobs.set(job.id, job);
    return view(job);
  }
  function claim() {
    expire();
    const job = Array.from(jobs.values()).find(j => j.status === 'queued');
    if (!job) return null;
    job.status = 'running';
    job.until = now() + leaseMs;
    job.ticket = randomUUID();
    const { id, tool, brief, caption, ticket } = job;
    return { id, tool, brief, caption, ticket };
  }
  function finish({ id, ticket }, output, error) {
    expire();
    const j = jobs.get(id);
    if (!j || j.status !== 'running' || j.ticket !== ticket) throw new Fault(409);
    if (error) {
      j.status = 'failed';
      j.error = ['quota', 'timeout', 'caption', 'invalid'].includes(error) ? error : 'provider';
    } else {
      const artifact = { type: output.type, bytes: Buffer.from(output.bytes), simulated: output.simulated };
      validateArtifact(j.tool, artifact);
      j.artifact = artifact;
      j.status = 'completed';
    }
    return view(j);
  }
  function artifact(owner, id) {
    const j = find(owner, id);
    if (!j.artifact) throw new Fault(409);
    return { ...j.artifact, bytes: Buffer.from(j.artifact.bytes) };
  }
  function drop(owner) {
    for (const j of jobs.values()) if (j.owner === owner) jobs.delete(j.id);
  }
  return { submit, claim, finish, artifact, drop, status(owner, id) { expire(); return view(find(owner, id)); } };
}

export async function pullOnce(queue, provider = createProvider(), timeoutMs = 10000) {
  const job = queue.claim();
  if (!job) return false;
  const abort = new AbortController();
  let timer, failed, output;
  try {
    const { tool, brief, caption } = job;
    output = await Promise.race([
      provider({ tool, brief, caption }, abort.signal),
      new Promise((_, reject) => {
        timer = setTimeout(() => { abort.abort(); reject(Error('timeout')); }, timeoutMs);
      })
    ]);
    try { validateArtifact(tool, output); } catch { failed = 'invalid'; }
  } catch (e) {
    failed = e?.message || 'provider';
  } finally { clearTimeout(timer); }
  try { queue.finish(job, output, failed); }
  catch (e) { if (e.status !== 409) throw e; }
  return true;
}

// A single consumer drains a bounded queue after the HTTP acknowledgment.
export function localPuller(queue) {
  let running = false;
  return function wake() {
    if (running) return;
    running = true;
    setImmediate(async () => {
      try { while (await pullOnce(queue)) { /* one job at a time */ } }
      finally { running = false; }
    });
  };
}
