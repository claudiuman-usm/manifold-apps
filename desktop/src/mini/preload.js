/* The miniplayer is a local page: it only needs the current song and a way to
   send commands back. Everything else happens in the main process. */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mm', {
    onState: (fn) => ipcRenderer.on('state', (_event, state) => fn(state)),
    // Folded or open, and which side of the screen it is parked on.
    onChrome: (fn) => ipcRenderer.on('chrome', (_event, chrome) => fn(chrome)),
    send: (action, value) => ipcRenderer.send('mini-command', { action, value }),
});
