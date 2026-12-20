const section = document.querySelector('section');
const notice = document.getElementById('notice');
const refresh = document.getElementById('refresh');
const labels = { pending_approval: '待审核', approved: '已批准，等待点选', rejected: '已拒绝',
  approved_queued: '已排队', sending: '处理中', dry_run: '演练完成，未出站',
  failed: '失败', needs_manual_verify: '待人工核对' };
const platforms = { bilibili: '哔哩哔哩', douyin: '抖音', xiaohongshu: '小红书', channels: '视频号' };
let session, generation = 0;
function node(tag, text) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  return element;
}

function card(item) {
  const row = node('article');
  const title = node('h2', platforms[item.platform] + ' · ' + labels[item.status]);
  const input = node('textarea');
  input.setAttribute('aria-label', '回复草稿');
  input.value = item.draft;
  input.maxLength = 160;
  const actions = node('nav');
  row.append(title, node('p', item.comment), input, actions);
  if (!['approved', 'pending_approval'].includes(item.status)) {
    input.disabled = true;
    return row;
  }
  function add(action, label) {
    const button = node('button', label);
    actions.append(button);
    button.onclick = async () => {
      if (button.disabled) return;
      for (const sibling of actions.children) sibling.disabled = true;
      input.disabled = true;
      notice.textContent = '';
      try {
        const res = await fetch('/comments/' + action, {
          method: 'POST', redirect: 'error',
          headers: { 'Content-Type': 'application/json', 'X-Review-Session': session },
          body: JSON.stringify({ id: item.id, revision: item.revision, text: input.value })
        });
        if (!res.ok) throw Error();
        const next = await res.json();
        row.replaceWith(card(next));
        if (next.status === 'approved_queued') notice.textContent = '请刷新列表查看演练回执。';
      } catch {
        notice.textContent = '操作未确认。请刷新核对状态，避免重复操作。';
      }
    };
    return button;
  }
  const save = add('edit', '保存并重审');
  add('reject', '拒绝');
  const primary = item.status === 'approved' ? add('send', '模拟发送') : add('approve', '批准此稿');
  primary.className = 'primary';
  input.oninput = () => {
    save.disabled = !input.value.trim() || input.value === item.draft;
    primary.disabled = input.value !== item.draft;
  };
  input.oninput();
  return row;
}

async function load() {
  const id = ++generation;
  refresh.disabled = true;
  try {
    const res = await fetch('/comments/list', { cache: 'no-store', redirect: 'error' });
    const data = await res.json();
    if (!res.ok || data.dryRun !== true || id !== generation) throw Error();
    session = data.session;
    section.replaceChildren(...data.items.map(card));
    notice.textContent = '';
  } catch { notice.textContent = '无法读取练习列表。'; }
  finally { refresh.disabled = false; }
}
refresh.onclick = load;
load();
