import { buildBowlSvgMarkup } from './rice_bowl_svg.js';

const TOKEN_STORAGE_KEY = 'dafeiyu_rice_voter_token_v1';

function getOrCreateVoterToken() {
  try {
    let tok = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (tok && tok.length >= 8) return tok;
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    tok = 'vtok_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    window.localStorage.setItem(TOKEN_STORAGE_KEY, tok);
    return tok;
  } catch {
    return 'vtok_ephemeral_' + Math.random().toString(36).slice(2, 12);
  }
}

const voterToken = getOrCreateVoterToken();
const urlParams = new URLSearchParams(window.location.search);
let auditOpen = urlParams.get('audit') === '1' || urlParams.get('audit') === 'true';

const episodeLine = document.getElementById('episodeLine');
const roundStatusPill = document.getElementById('roundStatusPill');
const totalVotesPill = document.getElementById('totalVotesPill');
const lockReasonLine = document.getElementById('lockReasonLine');
const voteGrid = document.getElementById('voteGrid');
const voteToast = document.getElementById('voteToast');
const auditDrawer = document.getElementById('auditDrawer');
const auditTotalPill = document.getElementById('auditTotalPill');
const auditList = document.getElementById('auditList');
const toggleAuditBtn = document.getElementById('toggleAuditBtn');
const refreshAuditBtn = document.getElementById('refreshAuditBtn');

let toastTimer = null;
function showToast(msg) {
  if (!voteToast) return;
  voteToast.textContent = msg;
  voteToast.classList.remove('rc-hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    voteToast.classList.add('rc-hidden');
  }, 3200);
}

const LOCK_REASON_LABELS = {
  highest_votes: '锁票判定：最高票胜出埋芥末',
  zero_votes_random: '锁票判定：0 票真随机抽签埋芥末',
  tie_random: '锁票判定：平票真随机抽签埋芥末',
};

function renderStatus(data) {
  if (!data || !data.ok) return;
  episodeLine.textContent = `${data.episodeLabel} · 轮次 ${data.roundId}`;
  totalVotesPill.textContent = `总票数 ${data.totalVotes} 票`;

  const isVoting = data.status === 'voting';
  roundStatusPill.textContent = isVoting
    ? '🟢 匿名投票中'
    : (data.status === 'completed' ? '🏁 本局已结束' : '🔒 已锁票开吃');
  roundStatusPill.classList.toggle('locked', !isVoting);

  lockReasonLine.textContent = data.lockReason
    ? `· ${LOCK_REASON_LABELS[data.lockReason] || data.lockReason}`
    : '';

  voteGrid.innerHTML = '';
  for (const bowl of data.bowls || []) {
    const isMyVote = data.myVote === bowl.bowlId;
    const card = document.createElement('article');
    card.className = 'vote-card' +
      (bowl.isLeadingWasabi ? ' leading-wasabi' : '') +
      (isMyVote ? ' my-voted' : '');
    card.dataset.bowlId = String(bowl.bowlId);

    const badges = document.createElement('div');
    badges.className = 'vote-card-badges';
    if (bowl.isLeadingWasabi) {
      const bLead = document.createElement('span');
      bLead.className = 'badge-wasabi-lead';
      bLead.textContent = isVoting ? '🟢 领先·绿芥末候选' : '🟢 锁定埋绿芥末';
      badges.appendChild(bLead);
    }
    if (isMyVote) {
      const bMine = document.createElement('span');
      bMine.className = 'badge-my-vote';
      bMine.textContent = '✅ 我投了这碗';
      badges.appendChild(bMine);
    }

    const art = document.createElement('div');
    art.className = 'vote-bowl-art';
    art.innerHTML = buildBowlSvgMarkup('untouched', `vote_${bowl.bowlId}`);

    const title = document.createElement('h2');
    title.className = 'vote-bowl-title';
    title.textContent = bowl.label;

    const meter = document.createElement('div');
    meter.className = 'vote-meter';
    const meterRow = document.createElement('div');
    meterRow.className = 'vote-meter-row';
    const countSpan = document.createElement('span');
    countSpan.className = 'vote-count-num';
    countSpan.textContent = `${bowl.votes} 票`;
    const pctSpan = document.createElement('span');
    pctSpan.textContent = `${bowl.percent}%`;
    meterRow.append(countSpan, pctSpan);

    const track = document.createElement('div');
    track.className = 'vote-bar-track';
    const fill = document.createElement('div');
    fill.className = 'vote-bar-fill';
    fill.style.width = `${Math.min(100, Math.max(0, Number(bowl.percent) || 0))}%`;
    track.appendChild(fill);
    meter.append(meterRow, track);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'vote-cast-btn';
    btn.dataset.bowlId = String(bowl.bowlId);
    const hasVoted = data.myVote !== null && data.myVote !== undefined;
    btn.disabled = !isVoting || hasVoted;
    if (!isVoting) {
      btn.textContent = '已锁票停止投票';
    } else if (isMyVote) {
      btn.textContent = `✅ 已投 ${bowl.label}`;
    } else if (hasVoted) {
      btn.textContent = '本期已投过 1 票';
    } else {
      btn.textContent = `🟢 送 ${bowl.label} 进芥末候选`;
    }
    btn.addEventListener('click', () => castVote(bowl.bowlId));

    card.append(badges, art, title, meter, btn);
    voteGrid.appendChild(card);
  }
}

async function fetchStatus() {
  const res = await fetch(`./api/rice-challenge/public/status?voterToken=${encodeURIComponent(voterToken)}`, {
    headers: { 'X-Voter-Token': voterToken },
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  renderStatus(data);
}

async function castVote(bowlId) {
  try {
    const res = await fetch('./api/rice-challenge/public/vote', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Voter-Token': voterToken,
      },
      body: JSON.stringify({ bowlId, voterToken }),
    });
    const data = await res.json();
    if (res.status === 200) {
      renderStatus(data);
      showToast(`✅ 投票成功！你把宝贵一票投给了 ${bowlId} 号碗！`);
      return;
    }
    if (res.status === 409) {
      showToast(data.error || '你这一期已经投过票啦，每人每期限投 1 票！');
      await fetchStatus();
      return;
    }
    showToast(data.error || `投票未成功 (${res.status})`);
    await fetchStatus();
  } catch (err) {
    showToast(`网络异常：${err.message || err}`);
  }
}

function renderAudit(data) {
  if (!data || !data.ok) return;
  auditTotalPill.textContent = `已硬拦截 ${data.totalBlocked || 0} 次偷看`;
  const events = Array.isArray(data.events) ? data.events : [];
  auditList.innerHTML = '';
  if (!events.length) {
    const empty = document.createElement('div');
    empty.className = 'audit-empty';
    empty.textContent = '目前希希很乖，还没有触发 403 偷看拦截记录～';
    auditList.appendChild(empty);
    return;
  }
  for (const ev of events) {
    const row = document.createElement('div');
    row.className = 'audit-row';

    const tag = document.createElement('span');
    tag.className = 'audit-code-tag';
    tag.textContent = `HTTP ${ev.httpStatus} · ${ev.reason}`;

    const mid = document.createElement('div');
    const pathLine = document.createElement('div');
    pathLine.className = 'audit-path-line';
    pathLine.textContent = `${ev.method} ${ev.path}`;
    const metaLine = document.createElement('div');
    metaLine.className = 'audit-meta-line';
    metaLine.textContent = `身份: ${ev.agentIdentity} · IP: ${ev.clientIp} · 审计ID: ${ev.auditId}`;
    mid.append(pathLine, metaLine);

    const time = document.createElement('span');
    time.className = 'audit-time';
    time.textContent = ev.timestamp;

    row.append(tag, mid, time);
    auditList.appendChild(row);
  }
}

async function fetchAudit() {
  try {
    const res = await fetch('./api/rice-challenge/audit-403?limit=50', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    renderAudit(data);
  } catch {}
}

function syncAuditDrawerVisibility() {
  auditDrawer.classList.toggle('rc-hidden', !auditOpen);
  toggleAuditBtn.textContent = auditOpen ? '🛡️ 收起 403 审计实证' : '🛡️ 403 防偷看审计实证';
  if (auditOpen) {
    fetchAudit();
  }
}

toggleAuditBtn?.addEventListener('click', () => {
  auditOpen = !auditOpen;
  syncAuditDrawerVisibility();
});
refreshAuditBtn?.addEventListener('click', () => {
  fetchAudit();
});

async function init() {
  syncAuditDrawerVisibility();
  await fetchStatus().catch((err) => showToast(`加载失败：${err.message}`));
  setInterval(() => {
    fetchStatus().catch(() => {});
    if (auditOpen) fetchAudit();
  }, 4000);
}

init();
