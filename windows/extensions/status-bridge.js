// Only loopback wake, pet diagnostics and Android companion events.
const http = require('http');
const EventEmitter = require('events');
const PHONE_EXPRESSIONS = { happy: 'completed', surprised: 'waiting', thinking: 'thinking', pout: 'pout', sleepy: 'sleepy', idle: 'idle' };
const ACTIVITIES = new Set(['sleep', 'idle', 'watch', 'play', 'design', 'rest', 'stretch', 'visit']);
const PHONE_TTL = 16000;

const PHONE_MOOD_TO_STATE = {
  happy: 'happy',
  excited: 'happy',
  curious: 'thinking',
  thinking: 'thinking',
  dislike: 'pout',
  pout: 'pout',
  tsundere: 'pout',
  sleepy: 'sleepy',
  tired: 'sleepy',
  surprised: 'surprised',
  shocked: 'surprised',
  calm: 'idle',
};

const STAGE_B_EVENT_ALIAS = {
  wake: 'wake_phone',
  watch: 'thought',
  next: 'action',
  stop: 'sleep_phone',
};

function pickNonEmptyString(...vals) {
  for (const v of vals) {
    if (typeof v === 'string') {
      const s = v.trim();
      if (s) return s;
    }
  }
  return '';
}

function mapPhoneEventToPet(payload = {}) {
  const rawEventKey = pickNonEmptyString(payload.event, payload.type).toLowerCase();
  if (!Object.hasOwn(STAGE_B_EVENT_ALIAS, rawEventKey) &&
      !['wake_phone','thought','action','sleep_phone'].includes(rawEventKey)) throw new Error('Unknown event');
  const mappedAlias = STAGE_B_EVENT_ALIAS[rawEventKey] || rawEventKey;
  const normalizedType = ['wake_phone', 'thought', 'action', 'sleep_phone'].includes(mappedAlias)
    ? mappedAlias
    : 'thought';

  const moodKey = String(payload.mood || '').trim().toLowerCase();
  let actionKey = String(payload.action || '').trim().toLowerCase();
  if (!actionKey) {
    if (rawEventKey === 'next') actionKey = 'next';
    else if (rawEventKey === 'watch') actionKey = 'watch';
    else if (rawEventKey === 'stop') actionKey = 'stop';
  }

  const title = typeof payload.title === 'string' ? payload.title.trim() : '';
  const rawThought = typeof payload.thought === 'string' ? payload.thought.trim() : '';
  const rawText = pickNonEmptyString(payload.text, payload.thought, payload.message);

  let state = Object.hasOwn(PHONE_MOOD_TO_STATE, moodKey) ? PHONE_MOOD_TO_STATE[moodKey] : null;
  if (!state) {
    if (normalizedType === 'wake_phone') state = 'surprised';
    else if (normalizedType === 'sleep_phone') state = 'sleepy';
    else if (normalizedType === 'action') {
      if (actionKey === 'next') state = 'thinking';
      else if (actionKey === 'stop') state = 'sleepy';
      else state = 'thinking';
    } else {
      state = 'thinking';
    }
  }
  if (state === 'idle' && (rawText || title)) {
    state = 'thinking';
  }

  let formattedText = '';
  if (rawText) {
    if (normalizedType === 'thought' && !rawText.startsWith('手机')) {
      formattedText = `手机刷到好玩的: ${rawText}`;
    } else {
      formattedText = rawText;
    }
  } else if (normalizedType === 'wake_phone') {
    formattedText = title ? `手机大肥鱼醒来啦，准备看《${title}》~` : '手机大肥鱼醒来啦，去刷刷视频~';
  } else if (normalizedType === 'sleep_phone') {
    formattedText = '手机大肥鱼刷完回去睡啦~';
  } else if (normalizedType === 'action') {
    if (actionKey === 'next') formattedText = title ? `已划向下一条：《${title}》` : '已划向下一条';
    else if (actionKey === 'stop') formattedText = '手机大肥鱼回去歇歇啦~';
    else formattedText = title ? `正在看《${title}》` : '手机大肥鱼正在认真看视频~';
  } else {
    formattedText = title ? `正在看《${title}》` : '手机刷到好玩的啦~';
  }

  const rawDur = Number(payload.durationMs);
  const durationMs = Number.isFinite(rawDur) && rawDur > 0
    ? Math.max(1200, Math.min(15000, Math.round(rawDur)))
    : 5500;

  return {
    event: rawEventKey,
    normalizedType,
    title,
    thought: rawThought,
    text: rawText,
    mood: payload.mood ? String(payload.mood).trim().toUpperCase() : '',
    action: actionKey,
    durationMs,
    mappedState: state,
    formattedText,
  };
}

class StatusBridge extends EventEmitter {
  constructor(options = {}) {
    super();
    this.port = 0;
    this.host = '127.0.0.1';
    this.focusMode = !!options.focusMode;
    this.phoneSyncEnabled = options.phoneSyncEnabled === true;
    this.onWake = typeof options.onWake === 'function' ? options.onWake : null;
    this.getWindowStatus = typeof options.getWindowStatus === 'function' ? options.getWindowStatus : null;
    this.lastPhoneEvent = null;

    this.current = {
      state: 'idle',
      expression: 'idle',
      text: '',
      source: 'init',
      updatedAt: Date.now(),
      durationMs: 0,
    };

    this.sources = { localHttp: 'stopped' };
    this.server = null;
    this.phone = null;
    this.wakeUntil = 0;
    this.autoResetTimer = null;
    this.disposed = false;
  }

  setFocusMode(enabled) {
    this.focusMode = !!enabled;
    this.emit('state', this.getSnapshot());
  }

  setPhoneSyncEnabled(enabled) {
    this.phoneSyncEnabled = !!enabled;
    if (!enabled) {
      this.phone = null;
      this.wakeUntil = 0;
      this.emit('companion', null);
      this.#showPhone(null);
    }
  }

  getPhoneEventSnapshot() {
    return {
      ok: true,
      phoneSyncEnabled: this.phoneSyncEnabled,
      focusMode: this.focusMode,
      lastEvent: this.lastPhoneEvent ? { ...this.lastPhoneEvent } : null,
    };
  }

  handlePhoneEvent(payload = {}) {
    if (!payload || Object.keys(payload).some(k => !['event','type','title','thought','text','message','mood','action','durationMs'].includes(k))) {
      throw new Error('Unsupported phone data');
    }
    if (payload.action && !['watch','next','stop','wake'].includes(String(payload.action).toLowerCase())) {
      throw new Error('Unknown phone action');
    }
    const mapped = mapPhoneEventToPet(payload);
    const record = {
      event: mapped.event,
      normalizedType: mapped.normalizedType,
      title: mapped.title,
      thought: mapped.thought,
      text: mapped.text,
      mood: mapped.mood,
      action: mapped.action,
      durationMs: mapped.durationMs,
      mappedState: mapped.mappedState,
      formattedText: mapped.formattedText,
      receivedAt: Date.now(),
    };
    this.lastPhoneEvent = record;

    const muted = !this.phoneSyncEnabled || this.focusMode;
    const mutedReason = this.focusMode
      ? 'focusMode'
      : (!this.phoneSyncEnabled ? 'phoneSyncDisabled' : null);

    let stateSnap = this.getSnapshot();
    if (!muted) {
      stateSnap = this.#showPhone(mapped);
    }

    this.emit('phone-event', {
      ...record,
      applied: !muted,
      mutedReason,
    });

    return {
      ok: true,
      applied: !muted,
      mutedReason,
      phoneSyncEnabled: this.phoneSyncEnabled,
      focusMode: this.focusMode,
      lastEvent: { ...record },
      petState: stateSnap,
    };
  }

  companion() {
    if (!this.phoneSyncEnabled || !this.phone || Date.now()-this.phone.at >= PHONE_TTL) return null;
    return { ...this.phone };
  }

  touch() {
    if(this.phoneSyncEnabled && this.companion()?.activity==='sleep')this.emit('usb-touch');
  }
  detachPhone(){
    this.wakeUntil=0;this.phone=null;
    this.emit('companion',null);
  }

  syncPhone(data) {
    if (!data || !ACTIVITIES.has(data.activity) || Object.keys(data).some(k => k !== 'activity')) {
      throw new Error('Unknown activity');
    }
    if (!this.phoneSyncEnabled) return { ok: true, enabled: false };
    // A recent desktop touch wins over a sleep heartbeat until the phone acknowledges.
    const wake = this.wakeUntil > Date.now();
    if (data.activity !== 'sleep') this.wakeUntil = 0;
    this.phone = { activity: wake && data.activity === 'sleep' ? 'idle' : data.activity, at: Date.now() };
    this.emit('companion', this.companion());
    return { ok: true, enabled: true, wake };
  }

  getSnapshot() {
    const snap = {
      ok: true,
      ...this.current,
      focusMode: this.focusMode,
      phoneSyncEnabled: this.phoneSyncEnabled,
      lastPhoneEvent: this.lastPhoneEvent ? { ...this.lastPhoneEvent } : null,
      companion: this.companion(),
      usbPhase: !this.phoneSyncEnabled?'paused':this.usbPhase==='syncing'&&!this.companion()?'waiting':this.usbPhase||'unavailable',
      sources: { ...this.sources },
    };
    if (this.getWindowStatus) {
      try {
        snap.window = this.getWindowStatus();
      } catch {}
    }
    return snap;
  }

  #showPhone(mapped) {
    clearTimeout(this.autoResetTimer);
    const state = mapped?.mappedState || 'idle';
    this.current = {
      state, expression: PHONE_EXPRESSIONS[state] || 'idle',
      text: mapped?.formattedText || '', source: mapped ? 'phone-sync' : 'auto-reset',
      updatedAt: Date.now(), durationMs: mapped?.durationMs || 0,
    };
    if (mapped) this.autoResetTimer = setTimeout(() => this.#showPhone(null), mapped.durationMs);
    const snapshot = this.getSnapshot();
    this.emit('state', { ...snapshot, showBubble: !!mapped && !this.focusMode,
      bubbleDurationMs: Math.min(this.current.durationMs, 10000) });
    return snapshot;
  }

  async start() {
    if (this.disposed) return;
    await this._startLocalHttpServer();
  }

  _startLocalHttpServer() {
    return new Promise((resolve) => {
      const server = http.createServer((req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        if (req.headers.origin || req.headers.host!=='127.0.0.1:'+server.address().port) {
          res.writeHead(403);
          res.end(JSON.stringify({ ok:false }));
          return;
        }

        if (req.method === 'OPTIONS') {
          res.writeHead(204);
          res.end();
          return;
        }

        const urlPath = (req.url || '').split('?')[0];
        if (urlPath === '/api/window' && req.method === 'GET') {
          const win = this.getWindowStatus ? this.getWindowStatus() : null;
          res.writeHead(200);
          res.end(JSON.stringify({ ok: true, window: win }));
          return;
        }

        if ((urlPath === '/api/wake' || urlPath === '/api/show') && (req.method === 'GET' || req.method === 'POST')) {
          if (req.method === 'GET') {
            try {
              const result = this.onWake
                ? this.onWake({ source: urlPath === '/api/show' ? 'http-show' : 'http-wake' })
                : { ok: false, error: 'wake handler unavailable' };
              res.writeHead(200);
              res.end(JSON.stringify(result));
            } catch (err) {
              res.writeHead(500);
              res.end(JSON.stringify({ ok: false, error: String((err && err.message) || err) }));
            }
            return;
          }
          let body = '';
          req.setEncoding('utf8');
          req.on('data', (chunk) => {
            body += chunk;
            if (body.length > 32768) req.destroy();
          });
          req.on('end', () => {
            try {
              const payload = body && body.trim() ? JSON.parse(body) : {};
              const result = this.onWake
                ? this.onWake(payload)
                : { ok: false, error: 'wake handler unavailable' };
              res.writeHead(200);
              res.end(JSON.stringify(result));
            } catch (err) {
              res.writeHead(400);
              res.end(JSON.stringify({ ok: false, error: 'Invalid JSON payload' }));
            }
          });
          return;
        }

        if (urlPath === '/api/state' && req.method === 'GET') {
          res.writeHead(200);
          res.end(JSON.stringify(this.getSnapshot()));
          return;
        }

        if (urlPath === '/api/state') {
          req.resume();
          res.writeHead(405, { Allow: 'GET' });
          res.end(JSON.stringify({ ok: false, error: 'Read only' }));
          return;
        }

        if (urlPath === '/api/phone-event' && req.method === 'GET') {
          res.writeHead(200);
          res.end(JSON.stringify(this.getPhoneEventSnapshot()));
          return;
        }

        if(['/api/phone-event','/api/companion'].includes(urlPath) && req.method==='POST'){
          req.resume();res.writeHead(405);res.end('{"ok":false}');return;
        }

        res.writeHead(404);
        res.end(JSON.stringify({ ok: false, error: 'Not Found' }));
      });

      server.on('error', (err) => {
        if (err && err.code === 'EADDRINUSE') {
          this.sources.localHttp = `in-use:${this.host}:${this.port}`;
        } else {
          this.sources.localHttp = `error:${err.code || err.message}`;
        }
        resolve(false);
      });

      server.listen(this.port, this.host, () => {
        this.server = server;
        this.port=server.address().port;
        this.sources.localHttp = `listening:${this.host}:${this.port}`;
        resolve(true);
      });
    });
  }

  dispose() {
    this.disposed = true;
    if (this.autoResetTimer) clearTimeout(this.autoResetTimer);
    if (this.server) {
      try { this.server.close(); } catch {}
      this.server = null;
    }
  }
}

module.exports = { StatusBridge };
