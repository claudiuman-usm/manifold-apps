/* The miniplayer is a local page: it only needs the current song and a way to
   send commands back. Everything else happens in the main process. */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mm', {
    onState: (fn) => ipcRenderer.on('state', (_event, state) => fn(state)),
    send: (action, value) => ipcRenderer.send('mini-command', { action, value }),
});
