import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { readFile } from 'node:fs/promises';
import { config, disabled } from '../server/xixi457/config.mjs';
import { createCommentBridge, platforms, ReviewError } from '../server/xixi457/comments.mjs';
import { runDaemon } from './outbound.mjs';

async function command(req) {
  if (req.headers['content-type'] !== 'application/json') throw new ReviewError(415);
  let bytes = Buffer.alloc(0);
  for await (const chunk of req) {
    if (bytes.length + chunk.length > 2048) throw new ReviewError(413);
    bytes = Buffer.concat([bytes, chunk]);
  }
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { throw new ReviewError(400); }
}

export function demoServer() {
  const { ingest, reviewer, outbound } = createCommentBridge();
  const session = randomUUID();
  for (const [i, platform] of platforms.entries()) {
    ingest({ kind: 'public', platform, postId: 'sample', commentId: 'demo-' + i,
      comment: '练习题 ' + (i + 1) + ' · 圆形是什么颜色？', draft: '图中的圆形是蓝色。' });
  }
  const assets = new Map([['/', 'text/html'], ['/review.js', 'text/javascript'], ['/review.css', 'text/css']]);
  const server = createServer(async (req, res) => {
    res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'");
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const json = (status, data) => res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(data));
    try {
      const host = '127.0.0.1:' + req.socket.localPort;
      const origin = 'http://' + host;
      if (req.socket.remoteAddress !== '127.0.0.1' || req.headers.host !== host ||
          (req.headers.origin && req.headers.origin !== origin) ||
          (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site']))) {
        throw new ReviewError(403);
      }
      if (req.method === 'GET' && assets.has(req.url)) {
        const path = req.url === '/' ? '/index.html' : req.url;
        const bytes = await readFile(new URL('.' + path, import.meta.url));
        return res.writeHead(200, { 'Content-Type': assets.get(req.url) + '; charset=utf-8' }).end(bytes);
      }
      if (req.method === 'GET' && req.url === '/comments/list') {
        return json(200, { dryRun: true, session, items: reviewer.list() });
      }
      const match = /^\/comments\/(edit|approve|reject|send)$/.exec(req.url);
      if (!match || req.method !== 'POST') throw new ReviewError(404);
      if (req.headers.origin !== origin || req.headers['x-review-session'] !== session) throw new ReviewError(403);
      return json(200, reviewer.review(match[1], await command(req)));
    } catch (e) {
      json(e instanceof ReviewError ? e.status : 500, { error: 'review refused' });
    }
  });
  const stop = new AbortController();
  server.once('listening', () => runDaemon(outbound, stop.signal).catch(() => server.close()));
  server.once('close', () => stop.abort());
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { site } = config(process.env);
  if (!process.argv.includes('--demo') || site === disabled) {
    console.error('Disabled. Configure a loopback site and pass --demo.');
    process.exitCode = 2;
  } else {
    demoServer().listen(Number(new URL(site).port), '127.0.0.1', () => console.log(site + '/'));
  }
}
