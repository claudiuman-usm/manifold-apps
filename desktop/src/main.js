/*
 * My Music — desktop shell around the web player at apps.manifold.ro/music.
 *
 * The audio is the same YouTube iframe the website uses: this process never
 * plays anything itself. It owns the window, the menu-bar icon, the
 * always-on-top miniplayer, notifications, the media keys and the
 * manifold-music:// links, and talks to the page through src/preload.js.
 */
const { app, BrowserWindow, Tray, Menu, nativeImage, Notification, globalShortcut, screen, shell, ipcMain, powerSaveBlocker } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const SITE = process.env.MM_SITE || 'https://apps.manifold.ro';
const MUSIC_URL = `${SITE}/music`;
const SETTINGS_FILE = () => path.join(app.getPath('userData'), 'settings.json');
const HOTKEYS = ['Command+Alt+M', 'Command+Shift+M', 'Control+Alt+M'];
const MINI = { width: 360, height: 148, chevron: 40, margin: 20 };

let mainWindow = null;
let miniWindow = null;
let tray = null;
let suspendBlocker = 0;
let miniCollapsed = false;   // folded down to just its chevron
let snapping = false;        // a snap moves the window; ignore our own move

/** Last thing the page told us about the current song. */
let state = { videoId: null, title: '', sub: '', art: null, rating: 0, tempo: null, playing: false, active: false };

// ---------------------------------------------------------------- settings

function readSettings() {
    try {
        return { hotkey: HOTKEYS[0], ...JSON.parse(fs.readFileSync(SETTINGS_FILE(), 'utf8')) };
    } catch {
        return { hotkey: HOTKEYS[0] };
    }
}

function writeSettings(patch) {
    const next = { ...readSettings(), ...patch };
    try {
        fs.writeFileSync(SETTINGS_FILE(), JSON.stringify(next, null, 2));
    } catch { /* a read-only home is not worth crashing over */ }
    return next;
}

// ----------------------------------------------------------------- windows

function createMainWindow() {
    mainWindow = new BrowserWindow({
        width: 1280,
        height: 860,
        minWidth: 720,
        minHeight: 480,
        show: false,
        title: 'My Music',
        titleBarStyle: 'hiddenInset',
        backgroundColor: '#14121f',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            // The window is hidden while you listen from the tray, and a
            // throttled renderer would stall the player.
            backgroundThrottling: false,
        },
    });

    mainWindow.loadURL(MUSIC_URL);
    mainWindow.once('ready-to-show', () => mainWindow.show());

    // Closing a window means leaving the app. Getting the window out of the
    // way without stopping the music is what the miniplayer is for.
    mainWindow.on('close', () => closeBoth(miniWindow));

    // Anything that is not the hub itself (YouTube links, Google sign-in help)
    // belongs in the real browser.
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (url.startsWith(SITE)) return { action: 'allow' };
        shell.openExternal(url);
        return { action: 'deny' };
    });
    mainWindow.webContents.on('will-navigate', (e, url) => {
        if (url.startsWith(SITE) || url.startsWith('https://accounts.google.com')) return;
        e.preventDefault();
        shell.openExternal(url);
    });

    return mainWindow;
}

/*
 * The library and the miniplayer are the same app in two sizes, and exactly
 * one of them is on screen. You swap with the Miniplayer button on the page
 * and the ☰ in the panel (or ⌘⌥M); closing a window quits.
 */
function showLibrary() {
    if (miniWindow && !miniWindow.isDestroyed()) miniWindow.hide();
    if (!mainWindow) createMainWindow();
    else mainWindow.show();
    mainWindow.focus();
    refreshMenus(true);
}

function showMini() {
    if (!miniWindow) createMiniWindow();
    miniCollapsed = false;
    if (!miniWindow.isVisible()) snapTo(readSettings().miniCorner, false);
    miniWindow.show();
    if (app.dock && !app.dock.isVisible()) app.dock.show();
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.hide();
    command('report'); // the page answers with a fresh music:state
    refreshMenus(true);
    pushState();
}

function swap() {
    miniVisible() ? showLibrary() : showMini();
}

/*
 * Closing either window leaves the app, so each takes the other with it and
 * the app ends on its own once nothing is open. Calling app.quit() from
 * inside a close handler instead would leave the hidden window behind and
 * the app running with nothing on screen.
 */
function closeBoth(keeper) {
    if (keeper && !keeper.isDestroyed()) keeper.destroy();
}

function quit() {
    app.quit();
}

const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];

/** How big the panel is right now: open, or folded down to its chevron. */
function miniSize() {
    return miniCollapsed
        ? { width: MINI.chevron, height: MINI.chevron }
        : { width: MINI.width, height: MINI.height };
}

/** The screen the panel lives on — the library's, until the panel exists. */
function miniDisplay() {
    const anchor = miniWindow && !miniWindow.isDestroyed() ? miniWindow
        : (mainWindow && !mainWindow.isDestroyed() ? mainWindow : null);

    return anchor ? screen.getDisplayMatching(anchor.getBounds()) : screen.getPrimaryDisplay();
}

/** Where a named corner is, for a panel of this size, inside the work area. */
function cornerBounds(name, size) {
    const area = miniDisplay().workArea;
    const right = name.endsWith('right');
    const bottom = name.startsWith('bottom');

    return {
        x: Math.round(right ? area.x + area.width - size.width - MINI.margin : area.x + MINI.margin),
        y: Math.round(bottom ? area.y + area.height - size.height - MINI.margin : area.y + MINI.margin),
        ...size,
    };
}

/** Which corner the panel is closest to, by its middle. */
function nearestCorner() {
    const b = miniWindow.getBounds();
    const area = miniDisplay().workArea;

    return (b.y + b.height / 2 > area.y + area.height / 2 ? 'bottom' : 'top')
        + '-' + (b.x + b.width / 2 > area.x + area.width / 2 ? 'right' : 'left');
}

/**
 * Let go of the panel and it springs to the nearest corner, which is also
 * where it is remembered for next time.
 */
function snapTo(name, animate = true) {
    const corner = CORNERS.includes(name) ? name : 'bottom-right';
    snapping = true;
    miniWindow.setBounds(cornerBounds(corner, miniSize()), animate);
    setTimeout(() => { snapping = false; }, 400);
    writeSettings({ miniCorner: corner });
    sendChrome(corner);

    return corner;
}

function sendChrome(corner = readSettings().miniCorner || 'bottom-right') {
    if (!miniWindow || miniWindow.isDestroyed()) return;
    miniWindow.webContents.send('chrome', {
        collapsed: miniCollapsed,
        side: corner.endsWith('right') ? 'right' : 'left',
    });
}

/**
 * Folded away, only the chevron is left in the corner — for when the panel
 * is in the way but you do not want the music to stop.
 */
function foldMini(on) {
    if (!miniWindow || miniWindow.isDestroyed()) return;
    miniCollapsed = on;
    snapTo(readSettings().miniCorner, true);
    refreshMenus(true);
}

function createMiniWindow() {
    const start = cornerBounds(readSettings().miniCorner || 'bottom-right', miniSize());

    miniWindow = new BrowserWindow({
        ...start,
        show: false,
        frame: false,
        resizable: false,
        maximizable: false,
        minimizable: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        fullscreenable: false,
        /*
         * Real frosted glass. CSS backdrop-filter only blurs what is inside
         * the page, so the desktop behind showed through sharp; macOS
         * vibrancy is the material itself, which means the window (not a div)
         * draws the panel — hence no transparency and the system's own
         * rounded corners.
         */
        vibrancy: 'popover',
        visualEffectState: 'active',
        roundedCorners: true,
        backgroundColor: '#00000000',
        webPreferences: {
            preload: path.join(__dirname, 'mini', 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
        },
    });
    // Stays above other apps' windows, and follows you onto other spaces.
    // skipTransformProcessType matters: without it Electron switches the app
    // to an accessory process to float over full-screen windows, which takes
    // the Dock icon away — and with the menu bar parked there would then be
    // no way left to quit.
    miniWindow.setAlwaysOnTop(true, 'floating');
    miniWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    miniWindow.loadFile(path.join(__dirname, 'mini', 'index.html'));
    miniWindow.on('close', () => closeBoth(mainWindow));

    // There is no "you let go" event for a dragged frameless window, so a
    // short lull in move events counts as the drop.
    let settle = null;
    miniWindow.on('moved', () => {
        if (snapping) return;
        clearTimeout(settle);
        settle = setTimeout(() => {
            if (!miniWindow || miniWindow.isDestroyed() || snapping) return;
            snapTo(nearestCorner(), true);
        }, 180);
    });
    miniWindow.webContents.once('did-finish-load', () => { sendChrome(); pushState(); });

    // Right-click the panel: somewhere to go, and a way to quit, without
    // needing the main window or the Dock.
    miniWindow.webContents.on('context-menu', () => {
        Menu.buildFromTemplate([
            { label: 'Back to the library', click: showLibrary },
            { type: 'separator' },
            { label: 'Quit My Music', click: quit },
        ]).popup({ window: miniWindow });
    });

    return miniWindow;
}

// ------------------------------------------------------------------- state

/** Send a command down to the web player; start it up first if it is not running. */
function command(action, value) {
    if (!mainWindow) {
        createMainWindow();
        mainWindow.webContents.once('did-finish-load', () => mainWindow.webContents.send('player-command', { action, value }));
        return;
    }
    mainWindow.webContents.send('player-command', { action, value });
}

function pushState() {
    if (miniWindow && !miniWindow.isDestroyed()) miniWindow.webContents.send('state', state);
    refreshMenus();
}

/** Keep macOS from napping the hidden window while something is playing. */
function holdAwake(on) {
    if (on && !powerSaveBlocker.isStarted(suspendBlocker)) {
        suspendBlocker = powerSaveBlocker.start('prevent-app-suspension');
    } else if (!on && powerSaveBlocker.isStarted(suspendBlocker)) {
        powerSaveBlocker.stop(suspendBlocker);
    }
}

// ----------------------------------------------------------- notifications

let notifiedVideo = null;

/**
 * One notification per song, and only when you are looking at something else —
 * seeing the window and a banner for the same track is just noise.
 */
async function maybeNotify() {
    if (!state.active || !state.videoId || state.videoId === notifiedVideo) return;
    // A window that is showing you the song makes a banner noise; a folded
    // panel shows nothing, so that one still gets one.
    if (miniVisible() && !miniCollapsed) return;
    if (mainWindow && mainWindow.isVisible() && mainWindow.isFocused()) return;
    notifiedVideo = state.videoId;
    if (!Notification.isSupported()) return;

    try {
        const note = new Notification({
            title: state.title || 'My Music',
            body: state.sub || '',
            icon: await thumbnail(state.videoId),
            silent: true,
        });
        note.on('click', showMini);
        note.show();
    } catch (err) {
        console.error('notification failed', err);
    }
}

/** Notifications want a file, so the YouTube thumbnail is cached in /tmp. */
async function thumbnail(videoId) {
    const file = path.join(os.tmpdir(), `mm-${videoId}.jpg`);
    try {
        if (fs.existsSync(file)) return file;
        const res = await fetch(`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`);
        if (!res.ok) return undefined;
        fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
        return file;
    } catch {
        return undefined;
    }
}

// ------------------------------------------------------------------ menus

const miniVisible = () => !!(miniWindow && !miniWindow.isDestroyed() && miniWindow.isVisible());

function transport() {
    return [
        { label: state.playing ? 'Pause' : 'Play', click: () => command('toggle') },
        { label: 'Next', click: () => command('next') },
        { label: 'Previous', click: () => command('prev') },
    ];
}

/** Two levels, same as the web player: 1 a like, 2 a super like. */
function likeMenu() {
    return {
        label: 'Like',
        enabled: state.active && !!state.videoId,
        submenu: [[1, 'Like'], [2, 'Super like']].map(([n, label]) => ({
            label,
            type: 'checkbox',
            checked: state.rating === n,
            click: () => command('rate', n),
        })).concat([
            { type: 'separator' },
            { label: 'No like', type: 'checkbox', checked: !state.rating, click: () => command('rate', 0) },
        ]),
    };
}

function tempoMenu() {
    return {
        label: 'Tempo',
        enabled: state.active && !!state.videoId,
        submenu: [
            { label: 'SLOW', type: 'checkbox', checked: state.tempo === 'slow', click: () => command('tempo', 'slow') },
            { label: 'FAST', type: 'checkbox', checked: state.tempo === 'fast', click: () => command('tempo', 'fast') },
            { type: 'separator' },
            { label: 'No mark', type: 'checkbox', checked: !state.tempo, click: () => command('tempo', null) },
        ],
    };
}

function settingsMenu() {
    const { hotkey } = readSettings();

    return {
        label: 'Settings',
        submenu: [
            {
                label: 'Start when the Mac starts',
                type: 'checkbox',
                checked: app.getLoginItemSettings().openAtLogin,
                click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }),
            },
            {
                label: 'Miniplayer hotkey',
                submenu: HOTKEYS.map((key) => ({
                    label: key.replace('Command', '⌘').replace('Alt', '⌥').replace('Shift', '⇧').replace('Control', '⌃').replace(/\+/g, ''),
                    type: 'radio',
                    checked: hotkey === key,
                    click: () => { writeSettings({ hotkey: key }); registerShortcuts(); refreshMenus(true); },
                })),
            },
        ],
    };
}

function buildAppMenu() {
    const { hotkey } = readSettings();

    Menu.setApplicationMenu(Menu.buildFromTemplate([
        { role: 'appMenu' },
        {
            // No accelerator on the transport: an application-menu accelerator
            // is taken before the page sees the key, and the player already
            // uses Space and the arrows itself (unless you are typing).
            label: 'Playback',
            submenu: [...transport(), { type: 'separator' }, likeMenu(), tempoMenu()],
        },
        {
            label: 'Window',
            submenu: [
                { label: 'Library', accelerator: 'CommandOrControl+L', click: showLibrary, enabled: miniVisible() },
                { label: 'Miniplayer', accelerator: hotkey, click: showMini, enabled: !miniVisible() },
                { type: 'separator' },
                { role: 'minimize' },
                { role: 'close' },
                { role: 'togglefullscreen' },
            ],
        },
        settingsMenu(),
        { role: 'editMenu' },
        { role: 'viewMenu' },
    ]));
}

/** Right-click (or hold) the Dock icon. */
function buildDockMenu() {
    if (!app.dock) return;
    app.dock.setMenu(Menu.buildFromTemplate([
        { label: miniVisible() ? 'Back to the library' : 'Switch to the miniplayer', click: swap },
        { type: 'separator' },
        ...transport(),
    ]));
}

/*
 * Rebuilding a menu closes it if it happens to be open, and the state arrives
 * about once a second while playing — so only rebuild when something a menu
 * actually shows has changed.
 */
let menuSignature = '';

function refreshMenus(force = false) {
    const signature = [state.videoId, state.rating, state.tempo, state.playing, state.active, miniVisible()].join('|');
    if (!force && signature === menuSignature) return;
    menuSignature = signature;

    buildAppMenu();
    buildDockMenu();
    buildTray();
}

// --------------------------------------------------------- menu bar (parked)

/*
 * The menu-bar item is off. macOS's own Now Playing control already shows the
 * track and drives it, and on a crowded menu bar this icon was never findable
 * — so it earns nothing. The code stays for the day it is wanted back: put
 *
 *     {"tray": true}
 *
 * in settings.json (~/Library/Application Support/My Music/) and restart; the
 * same menu as the Window and Playback menus comes back in the menu bar.
 */
function trayIcon() {
    const icon = nativeImage.createFromPath(path.join(__dirname, 'assets', 'trayTemplate.png'));
    icon.setTemplateImage(true); // macOS tints it for light and dark menu bars
    return icon;
}

function buildTray() {
    if (!readSettings().tray) return;

    if (!tray) {
        const icon = trayIcon();
        tray = new Tray(icon);
        tray.setToolTip('My Music');
        // An invisible menu-bar item is worse than an ugly one.
        if (icon.isEmpty()) tray.setTitle('♪');
    }

    tray.setContextMenu(Menu.buildFromTemplate([
        { label: state.title || 'Nothing playing', enabled: false },
        ...(state.sub ? [{ label: state.sub, enabled: false }] : []),
        { type: 'separator' },
        ...transport(),
        { type: 'separator' },
        likeMenu(),
        tempoMenu(),
        { type: 'separator' },
        { label: miniVisible() ? 'Back to the library' : 'Switch to the miniplayer', accelerator: readSettings().hotkey, click: swap },
        { type: 'separator' },
        settingsMenu(),
        { label: 'Quit My Music', accelerator: 'Command+Q', click: quit },
    ]));
}

// --------------------------------------------------------------- shortcuts

function registerShortcuts() {
    globalShortcut.unregisterAll();
    const { hotkey } = readSettings();
    // The Mac's own play/pause keys. Apple Music can claim these; when it does,
    // the hotkey and the menu bar still work.
    globalShortcut.register('MediaPlayPause', () => command('toggle'));
    globalShortcut.register('MediaNextTrack', () => command('next'));
    globalShortcut.register('MediaPreviousTrack', () => command('prev'));
    globalShortcut.register(hotkey, swap);
}

// ------------------------------------------------------- manifold-music://

/** manifold-music://play/<videoId>?t=<seconds>, or manifold-music://open */
function handleUrl(raw) {
    let url;
    try {
        url = new URL(raw);
    } catch {
        return;
    }
    if (url.protocol !== 'manifold-music:') return;

    const videoId = url.pathname.replace(/^\/+/, '') || url.hostname;
    if (url.hostname === 'play' && videoId) {
        command('play', { videoId, seconds: Number(url.searchParams.get('t')) || 0 });
        showMini();
        return;
    }
    showLibrary();
}

// --------------------------------------------------------------- app start

if (!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.on('second-instance', (_e, argv) => {
        const link = argv.find((a) => a.startsWith('manifold-music://'));
        if (link) handleUrl(link);
        else showLibrary();
    });
}

app.on('open-url', (event, url) => {
    event.preventDefault();
    if (app.isReady()) handleUrl(url);
    else app.once('ready', () => handleUrl(url));
});

app.whenReady().then(() => {
    // Lets the hub recognise the app and serve the music pages without its own
    // header, and lets the website hide its "Open in the app" button.
    app.userAgentFallback = `${app.userAgentFallback} ManifoldMyMusic/${app.getVersion()}`;
    process.env.MM_VERSION = app.getVersion();

    /*
     * Only the installed app claims the scheme. Running this from source uses
     * the stock Electron binary, whose bundle id is com.github.Electron —
     * claiming it from there hands manifold-music:// links to whichever copy
     * of Electron macOS finds first, which may belong to another app
     * entirely (DaVinci Resolve ships one).
     */
    if (app.isPackaged) app.setAsDefaultProtocolClient('manifold-music');
    refreshMenus(true);

    // First run: start with the Mac, as agreed when this was scoped.
    const settings = readSettings();
    if (settings.firstRun !== false) {
        app.setLoginItemSettings({ openAtLogin: true });
        writeSettings({ firstRun: false });
    }

    createMainWindow();
    registerShortcuts();

    app.on('activate', () => { if (!miniVisible()) showLibrary(); });
});

// Swapping hides a window, it never closes one — so nothing left open means
// you closed it, and closing means leaving.
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => globalShortcut.unregisterAll());

// ------------------------------------------------------------- page events

ipcMain.on('player-event', (_event, { detail }) => {
    state = { ...state, ...detail };
    holdAwake(state.playing);
    pushState();
    maybeNotify();
});

/** The "Miniplayer" button on the page inside the app. */
ipcMain.on('app-command', (_event, { action }) => {
    if (action === 'mini') showMini();
    else if (action === 'library') showLibrary();
});

ipcMain.on('mini-command', (_event, { action, value }) => {
    if (action === 'fold') { foldMini(!miniCollapsed); return; }
    if (action === 'quit') { quit(); return; }
    if (action === 'open-library') { showLibrary(); return; }
    command(action, value);
});
