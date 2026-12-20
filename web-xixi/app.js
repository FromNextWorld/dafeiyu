const el = id => document.getElementById(id);
const base = '/api/xixi/v1';
const fish = '/fish/xixi/';
let grant, cursor = 0, stream, pending, reconnect, attempt = 0;
const status = text => { el('status').textContent = text; };

if (location.hostname !== '127.0.0.1') {
  el('join').disabled = true;
  status('仅限本机');
} else if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => status('离线界面不可用'));
}

async function request(path, body, signal = AbortSignal.timeout(8000)) {
  const headers = {};
  if (grant) headers.Authorization = ['Bearer', grant].join(' ');
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(base + path, { signal, headers, redirect: 'error', cache: 'no-store',
    method: body ? 'POST' : 'GET', body: JSON.stringify(body) });
  if (!res.ok) {
    if (res.status === 401) reset();
    throw Error('Request failed');
  }
  return res;
}

function reset() {
  clearTimeout(reconnect);
  stream?.abort();
  grant = pending = null;
  clearPreview();
  el('studio').hidden = true;
  cursor = attempt = 0;
  el('join').textContent = '加入';
  el('line').value = '';
  el('line').disabled = el('send').disabled = true;
  el('send').textContent = '发送';
  el('lines').replaceChildren();
  status('已离开 · 仅用虚构台词');
}

function show(row) {
  if (row.seq <= cursor) return;
  if (row.seq !== cursor + 1) throw Error('Missing sequence');
  const item = document.createElement('article');
  item.className = row.role;
  const label = document.createElement('small');
  const who = row.role === 'assistant' ? (row.simulated ? '模拟' : '模型') +
    (row.fallback ? ' · 备用' : '') : row.role === 'user' ? '提问' : '提示';
  label.textContent = row.seq + ' · ' + who;
  item.append(label, document.createTextNode(row.text));
  el('lines').append(item);
  el('lines').scrollTop = el('lines').scrollHeight;
  cursor = row.seq;
}

async function listen() {
  const session = grant;
  stream = new AbortController();
  try {
    const res = await request(fish + 'events?afterSeq=' + cursor, undefined, stream.signal);
    if (grant !== session) return;
    status('已连接 · 模拟回复');
    attempt = 0;
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (grant === session) {
      const { done, value } = await reader.read();
      if (done || grant !== session) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop();
      for (const block of blocks) {
        const data = block.split('\n').find(line => line.startsWith('data: '));
        if (data) show(JSON.parse(data.slice(6)));
      }
    }
  } catch {
    if (grant === session) stream.abort();
  }
  if (grant !== session) return;
  status('已断线 · 正在补齐');
  reconnect = setTimeout(listen, Math.min(15000, 800 * 2 ** attempt++));
}

el('join').onclick = async () => {
  el('join').disabled = true;
  try {
    if (grant) {
      await request('/devices/revoke', {});
      reset();
    } else {
      ({ grant } = await (await request('/session', { demo: true })).json());
      el('join').textContent = '离开';
      el('studio').hidden = false;
      el('lines').replaceChildren();
      el('line').disabled = el('send').disabled = false;
      listen();
    }
  } catch { status('连接失败，请检查本机服务'); }
  finally { el('join').disabled = false; }
};

document.querySelector('form').onsubmit = async e => {
  e.preventDefault();
  const session = grant;
  const text = el('line').value.trim();
  if (!session || !text || el('send').disabled) return;
  if (pending?.text !== text) pending = { text, clientMsgId: crypto.randomUUID() };
  el('send').disabled = el('line').disabled = true;
  try {
    await request(fish + 'messages', pending);
    if (session !== grant) return;
    pending = null;
    el('line').value = '';
    el('send').textContent = '发送';
  } catch {
    if (session === grant) el('send').textContent = '重试';
  } finally {
    if (session === grant) el('line').disabled = el('send').disabled = false;
  }
};

let previewUrl, current = 0;
function clearPreview() {
  current++;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = null;
  el('result').replaceChildren();
}

el('tools').onclick = async event => {
  const tool = event.target.dataset.tool;
  if (!grant || !tool) return;
  clearPreview();
  const serial = current;
  const result = el('result');
  result.textContent = '已排队…';
  try {
    const job = await (await request('/creative/jobs', {
      requestId: crypto.randomUUID(), tool, brief: 'Blue ball', caption: tool === 'meme' ? 'Hello' : ''
    })).json();
    const path = '/creative/jobs/' + job.id;
    for (let n = 0; n < 40; n++) {
      await new Promise(resolve => setTimeout(resolve, 400));
      if (serial !== current) return;
      const state = await (await request(path)).json();
      if (serial !== current) return;
      if (state.status === 'failed') throw Error();
      if (state.status !== 'completed') continue;
      if (tool === 'game') {
        const game = document.createElement('iframe');
        game.title = '捡星星';
        game.setAttribute('sandbox', 'allow-scripts');
        game.src = './game.html';
        result.replaceChildren(game);
      } else {
        const bytes = await (await request(path + '/artifact')).blob();
        if (serial !== current) return;
        previewUrl = URL.createObjectURL(bytes);
        const item = document.createElement(tool === 'video' ? 'a' : 'img');
        if (tool === 'video') {
          item.href = previewUrl;
          item.download = 'ball.y4m';
          item.textContent = '保存两秒无声演示短片（Y4M）';
        } else {
          item.alt = '合成示例';
          item.src = previewUrl;
        }
        result.replaceChildren(item);
      }
      return;
    }
  } catch {}
  if (serial === current) result.textContent = '创作未完成，请检查本机依赖或队列状态。';
};
