const fs = require('node:fs');
const path = require('node:path');
const { BrowserWindow, session } = require('electron');

const ENTRY = 'pet-room://cottage/index.html';
const DIRECTORIES = ['js', 'css', 'assets', 'vendor'];
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.bin': 'application/octet-stream',
  '.jpg': 'image/jpeg',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
};

function isRoomPage(raw) {
  try {
    const url = new URL(raw);
    return url.protocol === 'pet-room:' && url.host === 'cottage' && url.pathname === '/index.html' &&
      !url.username && !url.password;
  } catch {
    return false;
  }
}

class LocalRoom {
  constructor(directory) {
    this.directory = directory;
    this.window = null;
    this.nextActionAt = 0;
  }

  async open(muted) {
    if (this.window && !this.window.isDestroyed()) {
      this.window.focus();
      return;
    }
    const root = await fs.promises.realpath(this.directory);
    const isolated = session.fromPartition('open-offline-room');
    if (!this.protocolReady) {
      isolated.setPermissionCheckHandler(() => false);
      isolated.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));
      isolated.webRequest.onBeforeRequest((details, answer) => {
        const allowed = /^(?:pet-room:\/\/cottage\/|data:|blob:pet-room:\/\/cottage\/)/.test(details.url);
        answer({ cancel: !allowed });
      });
      isolated.protocol.handle('pet-room', async request => {
        try {
          const url = new URL(request.url);
          const rel = decodeURIComponent(url.pathname).slice(1);
          if (request.method !== 'GET' || url.host !== 'cottage' || url.username || url.password ||
              rel.includes('\\') || rel.split('/').some(part => part === '..' || part.startsWith('.')) ||
              (rel !== 'index.html' && !DIRECTORIES.includes(rel.split('/')[0]))) {
            return new Response(null, { status: 403 });
          }
          const file = await fs.promises.realpath(path.resolve(root, rel));
          if (!file.startsWith(root + path.sep)) return new Response(null, { status: 403 });
          const data = await fs.promises.readFile(file);
          return new Response(data, {
            headers: {
              'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
              'Content-Security-Policy': "default-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
              'X-Content-Type-Options': 'nosniff',
            },
          });
        } catch {
          return new Response(null, { status: 404 });
        }
      });
      this.protocolReady = true;
    }
    if (this.window && !this.window.isDestroyed()) {
      this.window.focus();
      return;
    }
    const win = new BrowserWindow({
      title: '海盐小屋 · 和大肥鱼串门',
      width: 1180, height: 780, minWidth: 620, minHeight: 480, autoHideMenuBar: true,
      backgroundColor: '#15354c', show: false,
      webPreferences: {
        session: isolated, preload: path.join(__dirname, 'local-room-preload.js'),
        sandbox: true, contextIsolation: true, nodeIntegration: false,
      },
    });
    this.window = win;
    win.webContents.setAudioMuted(muted);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event, url) => {
      if (!isRoomPage(url)) event.preventDefault();
    });
    win.on('page-title-updated', event => event.preventDefault());
    win.on('closed', () => { if (this.window === win) this.window = null; });
    win.showInactive();
    try {
      await win.loadURL(ENTRY);
    } catch (error) {
      if (!win.isDestroyed()) win.destroy();
      throw error;
    }
  }

  setMuted(muted) {
    this.window?.webContents.setAudioMuted(muted);
  }

  accepts(event, action) {
    const frame = event.senderFrame;
    if (!frame || event.sender !== this.window?.webContents || frame !== event.sender.mainFrame ||
        !isRoomPage(frame.url) || !['rice', 'dance'].includes(action) || Date.now() < this.nextActionAt) return false;
    this.nextActionAt = Date.now() + 350;
    return true;
  }
}

module.exports = { LocalRoom };
