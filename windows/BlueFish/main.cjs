'use strict';
const { app, BrowserWindow, ipcMain, protocol, screen } = require('electron');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { listen, sizes } = require('./channel.cjs');

app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('disable-background-networking');
protocol.registerSchemesAsPrivileged([{ scheme: 'fish', privileges: {
  standard: true, secure: true, supportFetchAPI: true
} }]);

const root = path.join(__dirname, '../../shared/live2d');
const types = { html: 'text/html; charset=utf-8', mjs: 'text/javascript',
  js: 'text/javascript', png: 'image/png', json: 'application/json', css: 'text/css' };
async function serve({ url }) {
  const u = new URL(url);
  if (u.host !== 'view') return new Response(null, { status: 404 });
  const file = u.pathname.slice(1);
  let base;
  if (['index.html', 'style.css', 'view.mjs', 'bubble-art.mjs'].includes(file)) base = __dirname;
  else if (/^(core\/(engine|rig-kernel|physics)\.js|assets\/parts\/([a-z0-9_]+\.png|rig_manifest\.json))$/.test(file)) base = root;
  else return new Response(null, { status: 404 });
  return new Response(await readFile(path.join(base, file)), {
    headers: { 'Content-Type': types[file.split('.').pop()] }
  });
}

function bounds(preset) {
  const area = screen.getPrimaryDisplay().workArea;
  const [w, h] = sizes[preset];
  const width = Math.min(w, area.width), height = Math.min(h, area.height);
  return { width, height, x: area.x + area.width - width, y: area.y + area.height - height };
}

let win, channel;
app.whenReady().then(() => {
  if (!/^[a-f0-9]{32}$/.test(process.env.BLUEFISH_CHANNEL)) {
    console.error('Set BLUEFISH_CHANNEL first. See BlueFish/README.md');
    return app.quit();
  }
  protocol.handle('fish', serve);
  win = new BrowserWindow({ ...bounds('stream'), frame: false, transparent: true,
    focusable: false, show: false, alwaysOnTop: true, resizable: false,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false,
      preload: path.join(__dirname, 'preload.cjs') } });
  win.setIgnoreMouseEvents(true);
  const wc = win.webContents;
  wc.setAudioMuted(true);
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', event => event.preventDefault());
  wc.on('render-process-gone', () => app.quit());
  const startup = setTimeout(() => app.quit(), 15000);
  ipcMain.once('fish-ready', event => {
    if (event.sender !== wc) return;
    clearTimeout(startup);
    win.showInactive();
    channel = listen(process.env.BLUEFISH_CHANNEL, message => {
      if (message.scalePreset) win.setBounds(bounds(message.scalePreset));
      wc.send('fish-line', message);
    });
    channel.on('error', () => app.quit());
  });
  return win.loadURL('fish://view/index.html');
}).catch(() => app.quit());
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => channel?.close());
