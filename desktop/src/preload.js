/*
 * The bridge between the web player and the desktop shell.
 *
 * It runs in an isolated world, so it never touches the page's JavaScript
 * directly: the two talk over DOM events, which both worlds share.
 *   page  -> here:  music:state / music:trackchange / music:rated / music:tempo
 *   here  -> page:  music:command  {action, value}
 *
 * The web player (public/js/music-player.js) emits the first set and listens
 * for the second, so nothing here depends on the page's markup.
 */
const { contextBridge, ipcRenderer } = require('electron');

// music:state carries the whole picture (track, like level, tempo, playing,
// position), so it is the only one worth relaying.
document.addEventListener('music:state', (e) => {
    ipcRenderer.send('player-event', { name: 'music:state', detail: e.detail || {} });
});

// The page asking the shell for something — the "Miniplayer" button.
document.addEventListener('music:app', (e) => {
    ipcRenderer.send('app-command', e.detail || {});
});

// Commands from the tray, the miniplayer, the media keys or a manifold-music:// link.
ipcRenderer.on('player-command', (_event, command) => {
    document.dispatchEvent(new CustomEvent('music:command', { detail: command }));
});

/*
 * Inside the app the page drops the hub's own header and the "Open in the app"
 * button. The server does that by itself (it recognises the app's user agent);
 * this flag is a belt-and-braces for anything rendered by JavaScript.
 */
contextBridge.exposeInMainWorld('manifoldDesktop', { version: process.env.MM_VERSION || '' });
document.addEventListener('DOMContentLoaded', () => {
    document.documentElement.classList.add('is-desktop-app');
});
