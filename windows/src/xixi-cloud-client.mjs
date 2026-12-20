import { config, disabled } from '../../server/xixi457/config.mjs';

export function fitChat(point, area) {
  const width = Math.min(444, Math.max(1, area.width - 12));
  const height = Math.min(632, Math.max(1, area.height - 12));
  const within = (n, min, size, span) => min + Math.max(0, Math.min(Math.round(n - min), size - span));
  return { width, height, x: within(point.x, area.x, area.width, width),
    y: within(point.y, area.y, area.height, height) };
}

export function destination(env) {
  const { cloud, site } = config(env);
  if (cloud === disabled || cloud !== site) throw Error('Configure the local demo first');
  return cloud + '/xixi/';
}

export function openBlueWindow({ BrowserWindow, screen }, env) {
  const url = destination(env);
  const area = screen.getPrimaryDisplay().workArea;
  const win = new BrowserWindow({
    ...fitChat({ x: area.x + area.width - 456, y: area.y + 12 }, area),
    show: false, backgroundColor: '#f3f9fe', autoHideMenuBar: true,
    webPreferences: { partition: 'xixi-demo', contextIsolation: true, sandbox: true, nodeIntegration: false }
  });
  const wc = win.webContents;
  wc.setAudioMuted(true);
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', e => e.preventDefault());
  wc.on('will-redirect', e => e.preventDefault());
  wc.session.setPermissionRequestHandler((_w, _p, answer) => answer(false));
  wc.session.webRequest.onBeforeRequest((details, answer) => {
    const u = new URL(details.url);
    answer({ cancel: u.origin !== new URL(url).origin ||
      !(u.pathname.startsWith('/xixi/') || u.pathname.startsWith('/api/xixi/v1/')) });
  });
  const refit = () => {
    const b = win.getBounds();
    win.setBounds(fitChat(b, screen.getDisplayMatching(b).workArea));
  };
  screen.on('display-metrics-changed', refit);
  screen.on('display-removed', refit);
  win.once('closed', () => {
    screen.off('display-metrics-changed', refit);
    screen.off('display-removed', refit);
  });
  win.once('ready-to-show', () => win.showInactive());
  win.loadURL(url).catch(() => win.close());
  return win;
}
