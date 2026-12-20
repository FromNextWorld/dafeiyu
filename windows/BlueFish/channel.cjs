'use strict';
const net = require('node:net');
const moods = ['HAPPY', 'CALM', 'SLEEPY', 'DISLIKE', 'SURPRISED', 'CURIOUS'];
const states = ['watch', 'idle', 'tap', 'greet', 'push', 'sleep', 'wake'];
const sizes = { compact: [408, 576], stream: [512, 728] };
const fields = new Set(['text', 'mood', 'badge', 'state', 'highlight', 'gazeX',
  'gazeY', 'durationMs', 'scalePreset', 'facing']);

function validText(s, limit) {
  return typeof s === 'string' && !!s.trim() && Array.from(s).length <= limit &&
    !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(s);
}

function parse(bytes) {
  if (bytes.length > 2048) throw Error('limit');
  const p = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (!p || typeof p !== 'object' || Object.keys(p).some(k => !fields.has(k)) ||
      !validText(p.text, 160) || (p.mood !== undefined && !moods.includes(p.mood)) ||
      (p.state !== undefined && !states.includes(p.state)) ||
      (p.badge !== undefined && !validText(p.badge, 6)) ||
      (p.highlight !== undefined && (!Array.isArray(p.highlight) || p.highlight.length > 6 ||
        !p.highlight.every(t => validText(t, 24)))) ||
      (p.facing !== undefined && ![-1, 1].includes(p.facing)) ||
      (p.scalePreset !== undefined && !['stream', 'compact'].includes(p.scalePreset)) ||
      (p.durationMs !== undefined && (!Number.isInteger(p.durationMs) ||
        p.durationMs < 1500 || p.durationMs > 20000)) ||
      [p.gazeX, p.gazeY].some(n => n !== undefined && (!Number.isFinite(n) || Math.abs(n) > 1))) {
    throw Error('rejected');
  }
  return p;
}

function address(channel) {
  if (!/^[a-f0-9]{32}$/.test(channel)) throw Error('Set BLUEFISH_CHANNEL to a fresh GUID in N format');
  return '\\\\.\\pipe\\BlueFish-' + channel;
}

function listen(channel, show) {
  const server = net.createServer(socket => {
    socket.on('error', () => socket.destroy());
    socket.setTimeout(2000, () => socket.destroy());
    let bytes = Buffer.alloc(0);
    socket.on('data', chunk => {
      if (bytes.length + chunk.length > 2049) return socket.destroy();
      bytes = Buffer.concat([bytes, chunk]);
      const end = bytes.indexOf(10);
      if (end < 0) return;
      socket.pause();
      try {
        if (end !== bytes.length - 1) throw Error();
        show(parse(bytes.subarray(0, end)));
        socket.end('ok\n');
      } catch {
        socket.end('reject\n');
      }
    });
  });
  server.maxConnections = 4;
  return server.listen(address(channel));
}

function say(channel, payload) {
  return new Promise((resolve, reject) => {
    const bytes = Buffer.from(JSON.stringify(payload));
    parse(bytes);
    const client = net.connect(address(channel), () => client.write(Buffer.concat([bytes, Buffer.of(10)])));
    let reply = '';
    client.setTimeout(2500, () => client.destroy(Error('timeout')));
    client.on('data', d => { reply += d; if (reply.length > 16) client.destroy(Error('invalid')); });
    client.on('error', reject);
    client.on('end', () => reply === 'ok\n' ? resolve() : reject(Error('rejected')));
  });
}
module.exports = { listen, say, parse, sizes };
