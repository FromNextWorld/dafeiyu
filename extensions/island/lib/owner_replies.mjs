import { createHash, randomUUID } from 'node:crypto';
import { link, mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const OWNER_REPLIES_DIR = 'owner-replies';
const MAX_REPLY_LENGTH = 240;
const POST_TYPES = new Map([
  ['guestbook', { file: 'guestbook.json', list: 'notes', text: (post) => String(post.message || '') }],
  ['suggestions', { file: 'suggestions.json', list: 'items', text: (post) => String(post.content || '').trim() }],
]);

function replyFileName(id) {
  return createHash('sha256').update(id).digest('hex') + '.json';
}

function replyDirectory(dataDir, type) {
  return path.join(dataDir, OWNER_REPLIES_DIR, type);
}

function validReplyText(text) {
  return typeof text === 'string' && text.length > 0 && text.length <= MAX_REPLY_LENGTH && !/[\r\n]/.test(text);
}

export async function addPublicOwnerReplies(dataDir, type, posts) {
  const { text: postText } = POST_TYPES.get(type);
  const directory = replyDirectory(dataDir, type);
  let names;
  try {
    names = new Set(await readdir(directory));
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('[owner-reply] Cannot list replies:', error.code);
    return posts;
  }

  return Promise.all(posts.map(async (post) => {
    if (typeof post.id !== 'string' || !post.id) return post;
    const name = replyFileName(post.id);
    if (!names.has(name)) return post;
    try {
      const reply = JSON.parse(await readFile(path.join(directory, name), 'utf8'));
      if (reply?.id === post.id && reply.originalText === postText(post) && validReplyText(reply.text)) {
        return { ...post, ownerReply: reply.text };
      }
    } catch (error) {
      console.error('[owner-reply] Cannot read reply:', error.code || error.name);
    }
    return post;
  }));
}

export async function recordOwnerReply(dataDir, type, id, originalText, replyText) {
  const config = POST_TYPES.get(type);
  if (!config) throw new Error('对象类型必须是 guestbook 或 suggestions。');
  if (typeof id !== 'string' || !id) throw new Error('请指定原帖的完整 ID。');
  if (typeof originalText !== 'string' || !originalText.trim()) throw new Error('请提供原帖全文。');
  const text = typeof replyText === 'string' ? replyText.trim() : '';
  if (!validReplyText(text)) throw new Error('回复应为 1 至 240 个字符的单行文本。');

  const saved = JSON.parse(await readFile(path.join(dataDir, config.file), 'utf8'));
  const posts = Array.isArray(saved) ? saved : saved?.[config.list];
  if (!Array.isArray(posts)) throw new Error('原帖数据格式无效。');
  const matches = posts.filter((post) => post?.id === id);
  if (matches.length !== 1) throw new Error('找不到唯一对应的原帖，请检查类型和 ID。');
  if (config.text(matches[0]) !== originalText) throw new Error('原文不匹配，请重新核对原帖。');

  const directory = replyDirectory(dataDir, type);
  await mkdir(directory, { recursive: true, mode: 0o750 });
  const stage = path.join(directory, `.stage-${randomUUID()}`);
  try {
    await writeFile(stage, JSON.stringify({ id, originalText, text }, null, 2) + '\n', { flag: 'wx', mode: 0o640 });
    // A same-directory hard link makes the complete file visible without replacing an existing reply.
    await link(stage, path.join(directory, replyFileName(id)));
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error('这条原帖已有站方回复。');
    throw error;
  } finally {
    await unlink(stage).catch((error) => {
      if (error.code !== 'ENOENT') console.error('[owner-reply] Cannot remove staging file:', error.code);
    });
  }
}
