const electron = require('electron');
const { app } = electron;
app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('disable-background-networking');
let blueWindow;
app.whenReady().then(async () => {
  const { openBlueWindow } = await import('./xixi-cloud-client.mjs');
  blueWindow = openBlueWindow(electron, process.env);
}).catch(() => { console.error('Check local demo settings'); app.quit(); });
app.on('window-all-closed', () => app.quit());
