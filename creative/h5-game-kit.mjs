import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

// The only executable artifact is this reviewed local template. Prompts stay outside it.
export const template = readFileSync(new URL('./templates/offline-canvas-game-template.html', import.meta.url), 'utf8');

export function verifyGame(html) {
  if (html !== template || Buffer.byteLength(html) > 1024 * 1024) throw Error('untrusted template');
  return html;
}

function hash(tag) {
  const block = template.split('<' + tag + '>')[1].split('</' + tag + '>')[0];
  const digest = createHash('sha256').update(block.replaceAll('\r\n', '\n')).digest('base64');
  return "'sha256-" + digest + "'";
}

export const sandboxPolicy = [
  'sandbox allow-scripts', "default-src 'none'", "base-uri 'none'", "form-action 'none'",
  "connect-src 'none'", "frame-ancestors 'self'", "object-src 'none'",
  'style-src ' + hash('style'), 'script-src ' + hash('script')
].join('; ');
