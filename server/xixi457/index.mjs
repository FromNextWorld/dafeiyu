import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { config, disabled } from './config.mjs';
import { creativeQueue, localPuller } from './creative.mjs';
import { template, sandboxPolicy } from '../../creative/h5-game-kit.mjs';
import { timeline, Fault } from './timeline.mjs';

const files = new Map([
  ['index.html', 'text/html'], ['style.css', 'text/css'], ['app.js', 'text/javascript'],
  ['sw.js', 'text/javascript'], ['manifest.webmanifest', 'application/manifest+json'],
  ['icon.svg', 'image/svg+xml']
]);
const prefix = '/api/xixi/v1';
const route = prefix + '/fish/xixi';
async function json(req) {
  if (req.headers['content-type'] !== 'application/json') throw new Fault(415);
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    if ((length += chunk.length) > 4096) throw new Fault(413);
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {}
  throw new Fault(400);
}

// Create a dormant server. Only the explicit CLI below can start the demo.
export function createXixiService(store = timeline()) {
  const creative = creativeQueue();
  const wake = localPuller(creative);
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    const send = (status, value) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(value));
    };
    try {
      const host = '127.0.0.1:' + req.socket.localPort;
      const origin = 'http://' + host;
      if (req.socket.remoteAddress !== '127.0.0.1' || req.headers.host !== host ||
          (req.headers.origin && req.headers.origin !== origin) ||
          (req.method === 'POST' && req.headers.origin !== origin)) throw new Fault(403);
      if (!/^\/(?!\/)/.test(req.url)) throw new Fault(400);
      const { pathname, searchParams } = new URL(req.url, origin);
      const verb = req.method;
      if (verb === 'GET' && pathname === '/xixi') {
        res.writeHead(302, { Location: '/xixi/' }).end();
        return;
      }
      if (verb === 'GET' && pathname === '/xixi/game.html') {
        res.setHeader('Content-Security-Policy', sandboxPolicy);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(template);
        return;
      }
      if (verb === 'GET' && pathname.startsWith('/xixi/')) {
        const name = pathname.slice(6) || 'index.html';
        if (!files.has(name)) throw new Fault(404);
        const content = await readFile(new URL('../../web-xixi/' + name, import.meta.url));
        res.writeHead(200, { 'Content-Type': files.get(name) + '; charset=utf-8' }).end(content);
        return;
      }
      if (verb === 'POST' && pathname === prefix + '/session') {
        const body = await json(req);
        if (body.demo !== true) throw new Fault(403);
        return send(201, { grant: store.issue() });
      }
      const key = /^Bearer ([a-f0-9-]{36})$/.exec(req.headers.authorization || '')?.[1];
      if (verb === 'POST' && pathname === prefix + '/devices/revoke') {
        store.revoke(key);
        creative.drop(key);
        return send(200, { closed: true });
      }
      if (pathname.startsWith(prefix + '/creative/')) {
        store.authorize(key);
        if (verb === 'POST' && pathname === prefix + '/creative/jobs') {
          const input = await json(req);
          store.authorize(key);
          const item = creative.submit(key, input);
          send(202, item);
          wake();
          return;
        }
        const match = /^\/creative\/jobs\/([0-9a-f-]+)(\/artifact)?$/.exec(pathname.slice(prefix.length));
        if (verb !== 'GET' || !match) throw new Fault(404);
        if (!match[2]) return send(200, creative.status(key, match[1]));
        const artifact = creative.artifact(key, match[1]);
        if (artifact.type === 'text/html') res.setHeader('Content-Security-Policy', sandboxPolicy);
        res.writeHead(200, { 'Content-Type': artifact.type }).end(artifact.bytes);
        return;
      }
      const cursor = Number(searchParams.get('afterSeq') ?? 0);
      if (verb === 'GET' && pathname === route + '/messages') return send(200, store.read(key, cursor));
      if (verb === 'POST' && pathname === route + '/messages') {
        return send(200, await store.submit(key, await json(req)));
      }
      if (verb === 'GET' && pathname === route + '/events') {
        res.setHeader('Content-Type', 'text/event-stream');
        const remove = store.subscribe(key, cursor, {
          send(row) { res.write('id: ' + row.seq + '\ndata: ' + JSON.stringify(row) + '\n\n'); },
          close() { res.end(); }
        });
        res.on('close', remove);
        res.flushHeaders();
        return;
      }
      throw new Fault(404);
    } catch (e) {
      if (res.headersSent) return res.end();
      send(e instanceof Fault ? e.status : 500, { error: 'request refused' });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { site, cloud } = config(process.env);
  if (!process.argv.includes('--demo') || site === disabled || site !== cloud) {
    console.error('Disabled. Configure matching loopback origins and pass --demo.');
    process.exitCode = 2;
  } else {
    createXixiService().listen(Number(new URL(site).port), '127.0.0.1', () => console.log(site + '/xixi/'));
  }
}
