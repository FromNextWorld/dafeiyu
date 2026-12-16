/**
 * Secure Preload Bridge (`src/preload.js`)
 * Exposes strictly scoped IPC methods to the renderer without enabling nodeIntegration.
 */
const { contextBridge, ipcRenderer } = require('electron');

function makeListener(channel) {
  return (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
  };
}

contextBridge.exposeInMainWorld('petBridge', {
  // v1 Core API (100% preserved)
  getBootInfo: () => ipcRenderer.invoke('pet:get-boot-info'),
  setIgnoreMouse: (ignore) => ipcRenderer.send('pet:set-ignore-mouse', !!ignore),
  setFocusable: (focusable) => ipcRenderer.send('pet:set-focusable', !!focusable),
  setInspectorOpen: (open) => ipcRenderer.send('pet:set-inspector-open', !!open),
  startDrag: (screenX, screenY) => ipcRenderer.send('pet:drag-start', { screenX, screenY }),
  moveDrag: (screenX, screenY) => ipcRenderer.send('pet:drag-move', { screenX, screenY }),
  endDrag: () => ipcRenderer.send('pet:drag-end'),
  adjustScale: (deltaSteps) => ipcRenderer.send('pet:adjust-scale', deltaSteps),
  showContextMenu: () => ipcRenderer.send('pet:show-context-menu'),
  notifySmokeReady: (info) => ipcRenderer.send('pet:smoke-ready', info),

  // v2 Interactive & Utility API
  setOverlayMode: (mode) => ipcRenderer.send('pet:set-overlay-mode', mode),
  recordFeed: (itemId) => ipcRenderer.invoke('pet:record-feed', itemId),
  sendChat: (text, id, backend) => ipcRenderer.invoke('pet:chat-send', { text, id, backend }),
  cancelChat: (id) => ipcRenderer.invoke('pet:chat-cancel', id),
  setChatBackend: (backend) => ipcRenderer.invoke('pet:chat-set-backend', backend),
  saveChatConfig: (cfg) => ipcRenderer.invoke('pet:chat-save-config', cfg),
  getLife: () => ipcRenderer.invoke('pet:life-snapshot'),
  refreshRoom: () => ipcRenderer.invoke('pet:life-refresh'),
  editMemory: (id, action, text) => ipcRenderer.invoke('pet:life-memory', id, action, text),
  openLocalRoom: () => ipcRenderer.invoke('pet:life-room'),
  updateSetting: (patch) => ipcRenderer.invoke('pet:update-setting', patch),

  touch: () => ipcRenderer.send('pet:touch'),
  rest: (asleep, zzz) => ipcRenderer.send('pet:rest', asleep, zzz),
  onWake: makeListener('pet:wake'),
  onCompanion: makeListener('pet:companion'),
  // Event Subscriptions
  onConfigUpdate: makeListener('pet:config-update'),
  onLayoutUpdate: makeListener('pet:layout-update'),
  onStatusUpdate: makeListener('pet:status-update'),
  onToast: makeListener('pet:toast'),
  onInspectorToggle: makeListener('pet:inspector-toggle'),
  onCursorPoll: makeListener('pet:cursor-poll'),
  onDragMotion: makeListener('pet:drag-motion'),
  onPhoneEvent: makeListener('pet:phone-event'),

  // v2 Event Subscriptions
  onFeedRequest: makeListener('pet:feed-request'),
  onOverlayCommand: makeListener('pet:overlay-command'),
  onFullscreenPause: makeListener('pet:fullscreen-pause'),
  onPatrolStep: makeListener('pet:patrol-step'),
  onLifeReaction: makeListener('pet:life-reaction'),
});
