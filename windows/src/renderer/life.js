function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function label(text, control) {
  const wrapper = element('label', text);
  wrapper.append(control);
  return wrapper;
}

function textarea(value, maxLength = 500) {
  const node = element('textarea');
  node.value = value || '';
  node.maxLength = maxLength;
  node.rows = 2;
  return node;
}

function dateText(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' :
    new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short' }).format(date);
}

export function initLife({ openOverlay }) {
  const $ = id => document.getElementById(id);
  const panel = $('life-card');
  const tabs = [...panel.querySelectorAll('[data-life-tab]')];
  const bridge = window.petBridge;
  let snapshot;
  let request = 0;
  let openKey = '';
  let roomLimit = 20;

  function tell(message, bad = false) {
    const status = $('life-feedback');
    status.hidden = !message;
    status.textContent = message;
    status.classList.toggle('life-error', bad);
  }

  async function perform(control, operation) {
    if (!bridge?.getLife) return tell('本机串门功能不可用。', true);
    if (control) control.disabled = true;
    try {
      const result = await operation();
      if (!result.ok) {
        tell(result.error, true);
        return null;
      }
      return result;
    } catch {
      tell('本机操作没有完成，可以重新试一次。', true);
      return null;
    } finally {
      if (control) control.disabled = false;
    }
  }

  function button(text, fn) {
    const node = element('button', text, 'ghost-mini-btn');
    node.type = 'button';
    node.addEventListener('click', () => fn(node));
    return node;
  }

  function choose(tab) {
    for (const item of tabs) item.setAttribute('aria-pressed', String(item.dataset.lifeTab === tab));
    for (const page of panel.querySelectorAll('[data-life-page]')) page.hidden = page.dataset.lifePage !== tab;
    if (snapshot) render();
  }

  async function load(refresh = false) {
    const seq = ++request;
    const result = await perform(null, () => refresh ? bridge.refreshRoom() : bridge.getLife());
    if (result && seq === request) {
      snapshot = result.value;
      render();
    }
    return result;
  }

  function postRow(row) {
    const card = element('details', '', 'life-post');
    card.dataset.key = row.key;
    card.open = openKey === row.key;
    card.addEventListener('toggle', () => { if (card.open) openKey = row.key; });
    const summary = element('summary');
    summary.append(element('strong', row.author || '匿名', 'life-post-title'),
      element('small', row.title),
      element('span', (row.original || '').slice(0,75), 'life-preview'));
    card.append(summary);

    const body = element('div', '', 'life-post-body');
    body.append(element('p', [row.source, row.publishedAt && dateText(row.publishedAt)].filter(Boolean).join(' · '), 'life-muted'));
    body.append(element('p', '公开原文', 'life-label'));
    body.append(element('blockquote', row.original || '没有文字原文'));
    if (row.media) {
      body.append(element('p', '图片 / 上下文', 'life-label'), element('blockquote', row.media));
    }
    if (row.reply) {
      body.append(element('p', '大肥鱼 · 站方回复', 'life-label'),
        element('blockquote', row.reply, 'life-reply'));
      if (row.replyCached) body.append(element('p', '最近列表未带回复字段，这里保留上次看到的内容。', 'life-muted'));
    }
    card.append(body);
    return card;
  }

  function render() {
    const selected = tabs.find(tab => tab.getAttribute('aria-pressed') === 'true')?.dataset.lifeTab;
    if (selected === 'room') {
      const list = $('life-room-posts');
      list.replaceChildren();
      for (const feed of snapshot.feeds) {
        const heading = element('h3', feed.title);
        const date = feed.verifiedAt && dateText(feed.verifiedAt);
        const text = {
          live: `最近回读 ${feed.count} 条 · ${date}`,
          empty: `最近回读为空 · ${date}`,
          failed: date ? `读取失败 / 离线 · 最后成功 ${date}，下方为本机旧记录` : '读取失败 / 离线 · 暂无可用记录',
          uncovered: '尚未刷新公开列表',
        }[feed.state];
        const rows = snapshot.rows.filter(row => row.kind === feed.kind);
        list.append(heading, element('p', text, 'life-muted'), ...rows.slice(0, roomLimit).map(postRow));
        if (rows.length > roomLimit) list.append(button('展开更多原帖', () => { roomLimit += 20; render(); }));
      }
    } else {
      const { memory } = snapshot;
      $('life-interest').replaceChildren(element('strong', '这阵子我在想'), element('p', memory.thought || '还没想定呢，今天先看看有什么好玩的。'));
      const rows = $('life-memories');
      rows.replaceChildren();
      if (!memory.items.length) rows.append(element('p', '小本子还是空的。', 'life-muted'));
      for (const item of memory.items) {
        const card = element('details', '', 'life-post');
        const heading = element('summary', item.text);
        heading.append(element('small', [item.kind, item.origin, dateText(item.at)].join(' · ')));
        const text = textarea(item.text, 80);
        const editor = element('div', '', 'life-post-body');
        editor.append(label('这条记忆', text), button('改成这样', async control => {
          if (await perform(control, () => bridge.editMemory(item.id, 'correct', text.value))) {
            await load();
            tell('小本子改好了。');
          }
        }));
        const forget = element('details', '', 'life-inlet');
        forget.append(element('summary', '忘掉这条'), button('确认忘掉', async control => {
          if (await perform(control, () => bridge.editMemory(item.id, 'forget'))) {
            await load();
            tell('这一页收起来啦。');
          }
        }));
        editor.append(forget);
        card.append(heading, editor);
        rows.append(card);
      }
    }
  }

  $('life-refresh-room').addEventListener('click', async event => {
    const control = event.currentTarget;
    control.disabled = true;
    tell('正在只读查询小屋公开列表…');
    try {
      if (await load(true)) {
        const offline = snapshot.feeds.some(feed => feed.state === 'failed');
        tell(offline ? '有公开列表未能读取，已保留此前的回读。' : '公开列表已刷新。', offline);
      }
    } finally {
      control.disabled = false;
    }
  });
  $('life-open-room').addEventListener('click', async event => {
    if (await perform(event.currentTarget, () => bridge.openLocalRoom())) tell('小屋开门啦。给我打饭或看舞，我会记在小本子里。');
  });
  $('life-close').addEventListener('click', () => openOverlay(null));
  $('life-chat').addEventListener('click', () => openOverlay('chat'));
  for (const tab of tabs) tab.addEventListener('click', () => { tell(''); choose(tab.dataset.lifeTab); });
  return {
    refresh: load,
    get memory() { return snapshot?.memory; },
  };
}
