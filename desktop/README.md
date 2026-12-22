# My Music — desktop app (macOS)

A menu-bar app around the web player at `apps.manifold.ro/music`: notifications
with the current song, controls in the menu bar, and an always-on-top
miniplayer. Built with Electron; lives here, outside the Laravel app, and is
never deployed to the server.

## What it does

**One app in two sizes.** The library window and the miniplayer are never
both on screen: opening one puts the other away, and **closing either leaves
the app**. To get out of the way without stopping the music, switch to the
miniplayer rather than closing.

- **Library window** — the whole site (Library, Playlists, Stats), the same
  pages as the website but without the hub's header, sign-out bar or
  breadcrumbs. A normal app: Dock icon, ⌘-Tab, its own menu bar.
- **Menus** — **Playback** has play/pause, next, previous, the like level
  (Like / Super like / No like) and the SLOW / FAST mark for the current song; **Window** opens the library
  and the miniplayer; **Settings** holds start-at-login and the hotkey. The
  Dock icon's own menu (right-click it) repeats the transport and both windows.
- **macOS Now Playing** shows the track and controls it on its own — the
  website's player registers with it. That is why this app has no menu-bar
  item of its own (see *Menu-bar item* below).
- **Miniplayer** — a small always-on-top panel of frosted glass (macOS
  vibrancy, so it really blurs what is behind it): artwork, artist and title,
  play/pause with previous, next and shuffle, the two like buttons and a scrub
  bar. Drag it anywhere; it follows you between
  spaces and over full-screen apps. Swap to it with the **Miniplayer** button
  on the library page, **Window → Miniplayer**, the Dock icon's right-click
  menu, or ⌘⌥M; swap back with the **☰** in the panel (or the same places).
  Its **✕** quits, and right-clicking it offers the library and Quit.
- **It lives in a corner.** Drag it anywhere and it springs to the nearest
  corner of the screen when you let go, 20px clear of the Dock and the menu
  bar. That corner is remembered (`miniCorner` in `settings.json`); bottom
  right to begin with.
- **Fold it away.** The **›** chevron shrinks the panel to a 40px chevron in
  the same corner, for when it is in the way; the chevron brings it back. The
  chevrons point the way the panel will move, so they flip depending on which
  side of the screen it is parked. Folded, it cannot be dragged — bring it
  back first — and notifications start again, since a folded panel is not
  telling you what is playing.
- **Notifications** — one per song, when nothing on screen is telling you
  already: nothing while the miniplayer is open, nothing while the library
  window is in front, but they do come while the miniplayer is folded away.
  Clicking one swaps to the miniplayer.
- **Media keys** — the Mac's play/pause, next and previous keys.
- **Hotkey** — ⌘⌥M swaps between the two windows (two other combinations are
  offered under Settings in the menu).
- **Starts with the Mac**, on by default; turn it off under **Settings**.
- **Closing a window quits.** Each window takes the other with it, and the
  app ends once nothing is open.

## Menu-bar item (parked)

There is no icon in the menu bar. macOS's own Now Playing control already
shows the track and drives it, and on a crowded menu bar the icon was never
findable, so it earned nothing. The code is still here and still built — to
bring it back, put

```json
{"tray": true}
```

into `~/Library/Application Support/My Music/settings.json` and restart the
app. It returns with the same items as the Playback, Window and Settings
menus, plus the current song at the top.

## How it fits together

The audio is the **same YouTube iframe the website uses** — this app plays
nothing itself and downloads nothing. It loads the real site in a window and
wraps native things around it:

```
web player (public/js/music-player.js)
      │  music:state  (track, like level, tempo, playing, position, duration)
      ▼
src/preload.js  ── IPC ──▶  src/main.js  ──▶  tray · notifications · miniplayer
      ▲                                            │
      └── music:command (toggle/next/prev/rate/tempo/seek/play) ◀──┘
```

The preload runs in an isolated world and never touches the page's JavaScript:
the two sides talk through DOM events, which both worlds share. That contract
(`music:state` out, `music:command` in) is the only thing the app depends on —
not the page's markup.

The window keeps playing while hidden (`backgroundThrottling: false`, plus a
power-save blocker while something is playing).

### App mode on the hub side

The app appends `ManifoldMyMusic/<version>` to its user agent. A view composer
in `app/Providers/AppServiceProvider.php` turns that into `$desktopApp`, and
the views leave out the hub header, the Dashboard crumb and the "Open in the
app" button. A user agent (rather than `?app=1`) because the music pages
navigate with pjax links that would all have to carry the parameter.

### Opening the app from a browser

The installed app registers the `manifold-music://` scheme — only the
installed one: running from source uses the stock Electron binary, whose
bundle id is `com.github.Electron`, and claiming the scheme from there sends
the links to whichever copy of Electron macOS finds first (DaVinci Resolve
ships one). If links ever open the wrong app, re-register this one:

```bash
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "/Applications/My Music.app"
```
 The library page in a browser
has an **Open in the app** button that goes to
`manifold-music://play/<videoId>?t=<seconds>`: the app opens at that song and
second, shows the miniplayer, and the browser tab pauses so nothing plays
twice. With nothing playing it opens `manifold-music://open`.

A browser cannot tell whether the app is installed, so **on a Mac without it
the button does nothing at all** — no error, no message. That was a deliberate
choice (no hint under the button).

## Running it while developing

```bash
cd desktop
npm install
npm run icons                             # draws the tray and app icons once
MM_SITE=http://127.0.0.1:8018 npm start   # omit MM_SITE to use the live site
```

`MM_SITE` is the only setting; everything else lives in the menu. Add
`--remote-debugging-port=9222` to inspect the windows from Chrome DevTools.

## Building the .dmg

```bash
cd desktop
npm run dist
```

Writes `dist/My Music-<version>-universal.dmg` (Intel and Apple Silicon in one
file). `npm run icons` regenerates `src/assets/trayTemplate*.png` (the parked
menu-bar note) and `build/icon.png` with PHP GD — the same trick the hub uses
for its touch icons, so no binary assets are committed. The app icon is the
module's own mark: the rounded pink square from
`resources/views/partials/favicon.blade.php`, same inset, corner radius and
gradient stops.

The build is **ad-hoc signed** (`tools/after-pack.js`): free, so Gatekeeper
still asks the first time — right-click the app → **Open** → **Open anyway** —
but the app carries its own identifier, `ro.manifold.music`. That part matters:
with the identifier the prebuilt Electron binary ships with (literally
`Electron`), macOS cannot tell the app apart from any other unsigned Electron
app, and Notification Center never registers it — no permission prompt and no
banners, ever. A paid Apple Developer ID (€99/year) would remove the Gatekeeper
step and allow automatic updates.

## Good to know

- **Staying signed in.** The app keeps its own cookie jar, but the hub's
  session is short. Tick **Remember me** when it asks you to sign in, or it
  will ask again every couple of hours.
- **Notifications** need macOS's permission, which it asks for the first time
  one is posted — and only when the app is *not* the window in front, since
  that is the only time it notifies. If nothing ever appears, look under
  System Settings → Notifications → My Music.
- **Media keys** can be claimed by Apple Music. If they are, the hotkey and the
  menu work as usual.
- Videos that cannot be embedded are skipped here exactly as on the web.
- **The app needs hub v1.15.0 or newer on the server.** Against an older one
  it still plays, but the miniplayer stays empty, no notifications appear and
  the hub's header shows inside the window — all three come from `music:state`
  and the user-agent check, which live in the website.
