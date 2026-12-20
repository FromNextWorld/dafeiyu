import { randomUUID } from 'node:crypto';
import { createResponder } from './llm.mjs';

export class Fault extends Error {
  constructor(status) { super('Request refused'); this.status = status; }
}

export function timeline(reply = createResponder()) {
  const devices = new Map(), turns = new Map(), messages = [];
  let tail = Promise.resolve();

  function requireDevice(key) {
    const device = devices.get(key);
    if (!device) throw new Fault(401);
    return device;
  }
  function issue() {
    if (devices.size >= 64) throw new Fault(429);
    const key = randomUUID();
    devices.set(key, { listeners: new Set() });
    return key;
  }
  function revoke(key) {
    const device = requireDevice(key);
    devices.delete(key);
    for (const listener of device.listeners) listener.close();
  }
  function read(key, after = 0) {
    requireDevice(key);
    if (!Number.isSafeInteger(after) || after < 0 || after > messages.length) throw new Fault(400);
    return messages.slice(after);
  }
  function subscribe(key, after, listener) {
    const { listeners } = requireDevice(key);
    if (listeners.size >= 4) throw new Fault(429);
    for (const row of read(key, after)) listener.send(row);
    listeners.add(listener);
    return () => listeners.delete(listener);
  }
  function append(data) {
    const row = Object.freeze({ ...data, seq: messages.length + 1 });
    messages.push(row);
    for (const device of devices.values()) {
      for (const client of device.listeners) {
        try { client.send(row); } catch { device.listeners.delete(client); }
      }
    }
    return row;
  }
  function submit(key, { clientMsgId, text } = {}) {
    requireDevice(key);
    if (typeof clientMsgId !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(clientMsgId) ||
        typeof text !== 'string' || !text.trim() || text.length > 500) throw new Fault(400);

    const previous = turns.get(clientMsgId);
    if (previous) {
      if (previous.key !== key || previous.text !== text) throw new Fault(409);
      return previous.work;
    }
    if (turns.size >= 500) throw new Fault(429);
    const work = tail.then(async () => {
      requireDevice(key);
      const history = messages.slice(-12);
      const user = append({ role: 'user', text, clientMsgId });
      try {
        const result = await reply({ text, history });
        requireDevice(key);
        return append({ ...result, role: 'assistant', inReplyTo: user.seq, status: 'completed' });
      } catch {
        const failure = append({ role: 'system', text: '本轮未完成', inReplyTo: user.seq, status: 'failed' });
        requireDevice(key);
        return failure;
      }
    });
    turns.set(clientMsgId, { text, key, work });
    tail = work.catch(() => {});
    return work;
  }
  return { issue, revoke, read, subscribe, submit, authorize(key) { requireDevice(key); } };
}
