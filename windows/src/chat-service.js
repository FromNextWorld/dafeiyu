// In-process replies only. No account or provider configuration.
function getChatBackend() { return 'default'; }

function publicChatConfig(config) {
  return {
    chatBackend: getChatBackend(config),
    chatApiBase: config.chatApiBase,
    chatModel: config.chatModel,
    hasChatApiKey: Boolean(config.chatApiKey),
  };
}

function updateDefaultChatConfig() { return {ok:false,error:'离线模式不使用外部接口'}; }
function clampReply(text, maxChars = 35) {
  const clean = String(text || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '哼，本鱼收到啦，继续加油~';
  const chars = Array.from(clean);
  if (chars.length <= maxChars) return clean;
  return chars.slice(0, maxChars - 1).join('') + '…';
}

function pick(list, seedOffset = 0) {
  const idx = Math.abs(Math.floor(Date.now() / 1000) + seedOffset) % list.length;
  return list[idx];
}

function getTimePeriod() {
  const h = new Date().getHours();
  if (h < 6) return 'late_night';
  if (h < 11) return 'morning';
  if (h < 14) return 'noon';
  if (h < 18) return 'afternoon';
  if (h < 22) return 'evening';
  return 'night';
}

function buildLocalReply(userText, ctx = {}) {
  const msg = String(userText || '').trim().slice(0, 120);
  const low = msg.toLowerCase();
  const feeds = Number(ctx.todayFeeds) || 0;
  const intimacy = Number(ctx.intimacy) || 0;
  const period = getTimePeriod();

  let reply = '';
  let expression = 'waiting';
  let motion = 'nod';

  if (/累|困|好累|头疼|加班|熬夜|顶不住|辛苦/.test(msg)) {
    expression = 'waiting';
    motion = 'tilt';
    reply = period === 'late_night' || period === 'night'
      ? '这么晚还不歇着？快喝口水伸个懒腰啦！'
      : '才不是心疼你呢…靠过来，陪我眯一会儿吧。';
  } else if (/摸鱼|休息|玩|划水|摆烂/.test(msg)) {
    expression = 'pout';
    motion = 'tailwag';
    reply = '咳，合法摸鱼五分钟我准了，别被抓包哦~';
  } else if (/吃|饿|饭|零食|小鱼干|白米饭|阔落|可乐|奶茶|投喂/.test(msg)) {
    expression = 'completed';
    motion = 'pat';
    reply = feeds > 0
      ? `今天喂过 ${feeds} 次啦！再给一条小鱼干也行~`
      : '肚子有点饿了…点我投喂小鱼干补充算力嘛！';
  } else if (/手机|刷视频|抖音|b站|小红书/.test(low)) {
    expression = 'thinking';
    motion = 'tilt';
    reply = '手机大肥鱼那边我连着呢，有梗立刻报给你！';
  } else if (/可爱|乖|喜欢|爱你|棒|厉害|好看|亲/.test(msg)) {
    expression = 'pout';
    motion = 'pat';
    reply = intimacy >= 5
      ? `哼、哼！亲密度都 ${intimacy} 了，算你会说话~`
      : '少、少拿甜言蜜语糊弄鱼！算你嘴甜啦~';
  } else if (/早安|早上好|午安|晚安|你好|哈喽|在吗|hi|hello/.test(low)) {
    expression = 'completed';
    motion = 'nod';
    const greetMap = {
      late_night: '夜猫子主人！再不睡呆毛都要抗议咯~',
      morning: '早安呀！今天第一口小鱼干能分我吗？',
      noon: '中午好~ 记得先干饭，别光盯着屏幕！',
      afternoon: '下午好！困了就戳我呆毛提提神吧~',
      evening: '晚上好呀，我一直在桌角安静陪着你~',
      night: '晚安预警~ 收完尾就早点歇着哦！',
    };
    reply = greetMap[period];
  } else if (/打盹|睡觉|困了|zzz/.test(low)) {
    expression = 'sleepy';
    motion = null;
    reply = '呼呼…那我先眯一小会儿，喊我随时醒~';
  } else {
    expression = 'waiting';
    motion = 'tilt';
    const fallbacks = [
      '哼，听你唠两句也不是不行，继续说嘛~',
      '我的呆毛听到了，它还想再听两句~',
      '唔…这事儿听着挺有意思，我记在小本本上！',
      '桌角这块阳光正好，一起晒晒吧！',
      feeds > 0
        ? `看在今天投喂 ${feeds} 次的份上，算你过关~`
        : '光聊天不投喂小鱼干？好吧，陪你唠两句！',
    ];
    reply = pick(fallbacks, msg.length);
  }

  return {
    ok: true,
    reply: clampReply(reply, 35),
    mode: 'local',
    expression,
    motion,
  };
}

async function generateChatReply(userText, config={}, ctx={}, {signal}={}) {
  const input = String(userText || '').trim().slice(0, 120);
  if (!input) {
    return { ok: false, error: '先写一句想跟大肥鱼说的话吧~' };
  }
  const cancelled = { ok: false, code: 'cancelled', error: '已取消本轮对话。' };
  if (signal?.aborted) return cancelled;

  return buildLocalReply(input, ctx);
}

module.exports = {
  getChatBackend,
  publicChatConfig,
  updateDefaultChatConfig,
  clampReply,
  buildLocalReply,
  generateChatReply,
};
