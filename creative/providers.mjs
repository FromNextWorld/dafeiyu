import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sampleClip, samplePng } from './fixtures.mjs';
import { template } from './h5-game-kit.mjs';

function stamp(bytes, caption, env) {
  const script = fileURLToPath(new URL('./stamp_caption.py', import.meta.url));
  return new Promise((resolve, reject) => {
    const child = execFile(env.CAPTION_PYTHON || 'python', ['-I', '-B', script],
      { windowsHide: true, timeout: 6000, maxBuffer: 1536 * 1024, encoding: 'buffer',
        env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH, CAPTION_FONT: env.CAPTION_FONT || '' } },
      (err, out) => err ? reject(Error('caption')) : resolve(out));
    child.stdin.on('error', () => {});
    child.stdin.end(Buffer.concat([Buffer.from(caption + '\n'), bytes]));
  });
}

function requireSetting(env, name) {
  if (!env[name]?.trim()) throw Error('missing setting');
  return env[name];
}

// A caller must supply its own transport. This module never opens credential files.
export function imageProvider(env = {}, transport) {
  const provider = env.IMAGE_PROVIDER || 'fake';
  if (provider === 'fake') return async () => samplePng();
  if (!['openai', 'vertex'].includes(provider) || typeof transport !== 'function') throw Error('provider disabled');
  const model = requireSetting(env, 'IMAGE_MODEL');
  const origin = requireSetting(env, 'IMAGE_ORIGIN');
  const parsed = new URL(origin);
  if (parsed.protocol !== 'https:' || parsed.origin !== origin) throw Error('invalid origin');
  const credentials = requireSetting(env, 'IMAGE_CREDENTIAL_FILE');
  const project = provider === 'vertex' ? requireSetting(env, 'VERTEX_PROJECT') : null;
  const location = provider === 'vertex' ? requireSetting(env, 'VERTEX_LOCATION') : null;
  return async (brief, signal) => {
    const encode = encodeURIComponent;
    const request = provider === 'openai'
      ? { route: '/v1/images/generations', body: { model, prompt: brief, n: 1 } }
      : { route: '/v1/projects/' + encode(project) + '/locations/' + encode(location) +
          '/publishers/google/models/' + encode(model) + ':predict',
          body: { instances: [{ prompt: brief }], parameters: { sampleCount: 1 } } };
    const result = await transport({ provider, origin, credentials, signal, ...request });
    if (result.status === 429) throw Error('quota');
    if (result.status !== 200) throw Error('provider');
    const data = provider === 'openai' ? result.data?.[0]?.b64_json : result.predictions?.[0]?.bytesBase64Encoded;
    if (typeof data !== 'string' || !data || data.length > 2 * 1024 * 1024) throw Error('image');
    const bytes = Buffer.from(data, 'base64');
    if (bytes.toString('base64') !== data) throw Error('encoding');
    return bytes;
  };
}

export function createProvider(env = {}, transport) {
  const image = imageProvider(env, transport);
  return async ({ tool, brief, caption }, signal) => {
    if (tool === 'game') return { type: 'text/html', bytes: Buffer.from(template), simulated: true };
    if (tool === 'video') return { type: 'video/x-yuv4mpeg', bytes: sampleClip(), simulated: true };
    if (!['meme', 'image'].includes(tool)) throw Error('invalid type');
    const clean = await image(brief, signal);
    const bytes = tool === 'meme' ? await stamp(clean, caption, env) : clean;
    return { type: 'image/png', bytes, simulated: !env.IMAGE_PROVIDER || env.IMAGE_PROVIDER === 'fake' };
  };
}
