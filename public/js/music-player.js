/* Persistent My Music docked player + in-module navigation.
   Loaded on every music page; initializes once per full page load. Links
   marked data-pjax swap only #music-page's content, and the player bar
   (music::partials.player) lives outside that container — so the YouTube
   iframe is never touched and playback survives navigation between the
   Library, Playlists and Stats pages.

   Page scripts talk to it via window.MusicPlayer and these document events:
     music:trackchange {v}   a track started (v null: player closed / list mode)
     music:played {v, pc}    a play was counted
     music:rated {v, rt}     a like level changed (0 none, 1 like, 2 super like)
     music:tempo {v, tp}     a slow/fast tempo mark changed (bar buttons)
     music:noembed {v}       a video turned out not embeddable
     music:shuffle {on}      shuffle was toggled
     music:state {...}       the whole current state (track, like level, tempo,
                             shuffle, playing, position, duration) — what the desktop
                             app draws its tray and miniplayer from
   The desktop app drives the player back through a music:command event
   ({action: toggle|next|prev|rate|tempo|seek|play|shuffle|report, value}). */
window.MusicPlayer = window.MusicPlayer || (() => {
    'use strict';

    const bar = document.getElementById('player-bar');
    if (!bar) return null;

    const $ = (id) => document.getElementById(id);
    const CSRF = document.querySelector('meta[name="csrf-token"]').content;
    const VIDEOS = bar.dataset.videosUrl;

    const api = async (url, method, body) => {
        const res = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': CSRF, 'Accept': 'application/json' },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || data.message || res.statusText);
        return data;
    };
    const emit = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));

    /* ---------- Likes: one hand for a like, two for a super like ----------
       Claudiu's own drawings: an outline at rest, solid on hover and when set.
       Both are in the markup and the CSS shows one, so nothing moves when the
       state changes. The two boxes share a height and a scale (the like's has
       room above it for the super like's second hand), which keeps the hands
       the same size and on the same line.
       The solid ones are drawn again by the stats lists
       (partials/track-list.blade.php), and all of it by the Mac miniplayer
       (desktop/src/mini/mini.js); keep them in step. */
    const LIKE = (() => {
        const ICONS = {
            1: {
                box: '0 -41.66 330 328.75', width: '1.004em',
                line: 'M284.56,90.15h-59.72c-1.95,0-3.9-.18-5.82-.54-17.03-3.21-28.23-19.63-25.02-36.66l4.73-25.06c1.45-7.64-.98-15.51-6.48-21.01-9.19-9.18-24.07-9.17-33.25.01l-70.32,70.36c-5.48,5.5-12.92,8.58-20.68,8.56h-22.59C20.34,85.84.02,106.16,0,131.23v110.45c.03,25.07,20.34,45.39,45.41,45.41h198.18c17.36-.06,33.19-9.96,40.84-25.55l41-84.35c3-6.19,4.56-12.98,4.57-19.86v-21.76C329.97,110.49,309.64,90.17,284.56,90.15ZM76.19,270.92h-30.78c-16.14-.02-29.21-13.1-29.23-29.24v-110.45c.01-16.14,13.09-29.22,29.23-29.24h22.58c2.75,0,5.49-.25,8.2-.75V270.92ZM313.8,157.37c0,4.43-1.01,8.8-2.94,12.78l-41,84.35c-4.94,10.02-15.12,16.37-26.29,16.4H92.36V94.9c2.8-1.78,5.39-3.86,7.74-6.21L170.47,18.32c1.72-1.71,4.17-2.47,6.56-2.02,3.98.76,6.6,4.6,5.84,8.58l-4.74,25.06c-.55,2.91-.82,5.86-.82,8.82,0,26.27,21.29,47.57,47.56,47.57h59.72c16.13.04,29.19,13.11,29.21,29.24V157.37Z',
                solid: 'M76.11,84.68c-2.62.75-5.34,1.14-8.11,1.13h-22.59C20.34,85.84.02,106.16,0,131.23v110.45c.03,25.07,20.34,45.39,45.41,45.41h30.88L76.11,84.68ZM284.56,90.15h-59.72c-1.95,0-3.9-.18-5.82-.54-17.03-3.21-28.23-19.63-25.02-36.66l4.73-25.06c1.45-7.64-.98-15.51-6.48-21.01-9.19-9.18-24.07-9.17-33.25.01l-66.54,66.58-.1,213.62h151.23c17.36-.06,33.19-9.96,40.84-25.55l41-84.35c3-6.19,4.56-12.98,4.57-19.86v-21.76C329.97,110.49,309.64,90.17,284.56,90.15Z',
            },
            2: {
                box: '0 0 425.66 328.75', width: '1.295em',
                line: 'M284.56,131.51h-59.72c-1.95,0-3.9-.18-5.82-.54-17.03-3.21-28.23-19.63-25.02-36.66l4.73-25.06c1.45-7.64-.98-15.51-6.48-21.01-9.19-9.18-24.07-9.17-33.25.01l-70.32,70.36c-5.48,5.5-12.92,8.58-20.68,8.56h-22.59C20.34,127.2.02,147.52,0,172.59v110.45c.03,25.07,20.34,45.39,45.41,45.41h198.18c17.36-.06,33.19-9.96,40.84-25.55l41-84.35c3-6.19,4.56-12.98,4.57-19.86v-21.76C329.97,151.85,309.64,131.53,284.56,131.51ZM76.19,312.28h-30.78c-16.14-.02-29.21-13.1-29.23-29.24v-110.45c.01-16.14,13.09-29.22,29.23-29.24h22.58c2.75,0,5.49-.25,8.2-.75V312.28ZM313.8,198.73c0,4.43-1.01,8.8-2.94,12.78l-41,84.35c-4.94,10.02-15.12,16.37-26.29,16.4H92.36v-176c2.8-1.78,5.39-3.86,7.74-6.21l70.37-70.37c1.72-1.71,4.17-2.47,6.56-2.02,3.98.76,6.6,4.6,5.84,8.58l-4.74,25.06c-.55,2.91-.82,5.86-.82,8.82,0,26.27,21.29,47.57,47.56,47.57h59.72c16.13.04,29.19,13.11,29.21,29.24V198.73ZM380.21,90.15h-59.72c-1.96,0-3.91-.18-5.83-.54-17.03-3.21-28.23-19.63-25.01-36.66l4.73-25.06c1.45-7.64-.98-15.51-6.49-21.01-9.18-9.18-24.07-9.17-33.24.01l-47.27,47.29c1.81,5.38,2.26,11.2,1.17,16.94l-1.1,5.87,58.67-58.67c1.71-1.71,4.17-2.47,6.55-2.02,3.98.76,6.6,4.6,5.85,8.58l-4.74,25.06c-.55,2.91-.83,5.86-.83,8.82,0,26.27,21.29,47.57,47.57,47.57h59.72c16.13.04,29.19,13.11,29.21,29.24v21.8c0,4.43-1.01,8.8-2.94,12.78l-41,84.35c-4.94,10.02-15.13,16.37-26.29,16.4h-28.12l-7.87,16.19h36.01c17.36-.06,33.18-9.96,40.84-25.55l41-84.35c2.99-6.19,4.56-12.98,4.57-19.86v-21.76C425.62,110.49,405.29,90.17,380.21,90.15Z',
                solid: 'M76.11,126.33c-2.62.75-5.34,1.15-8.11,1.14h-22.59c-25.07.03-45.39,20.35-45.41,45.42v110.45c.03,25.07,20.34,45.38,45.41,45.41h30.88L76.11,126.33ZM284.56,131.81h-59.72c-1.95,0-3.9-.18-5.82-.54-17.03-3.22-28.23-19.63-25.02-36.66l4.73-25.06c1.45-7.64-.98-15.51-6.48-21.01-9.19-9.18-24.07-9.17-33.25.01l-66.54,66.58-.1,213.62h151.23c17.36-.06,33.19-9.96,40.84-25.55l41-84.35c3-6.19,4.56-12.98,4.57-19.86v-21.76C329.97,152.15,309.64,131.83,284.56,131.81ZM380.22,90.15h-59.72c-1.96,0-3.91-.18-5.83-.54-17.03-3.21-28.23-19.63-25.01-36.66l4.73-25.06c1.45-7.64-.98-15.51-6.48-21.01-9.19-9.18-24.07-9.17-33.25.01l-47.35,47.38c1.87,5.43,2.35,11.32,1.25,17.14l-4.73,25.06c-2.19,11.58,5.46,22.78,17.04,24.97,1.3.25,2.64.37,3.97.37h59.73c30.53.02,55.4,24.88,55.43,55.42v21.78c-.01,8.33-1.94,16.7-5.58,24.21l-31.04,63.87h35.87c17.36-.06,33.19-9.96,40.84-25.55l41-84.35c3-6.19,4.56-12.98,4.57-19.86v-21.76C425.63,110.49,405.3,90.17,380.22,90.15Z',
            },
        };
        return {
            PLAIN: 1,
            SUPER: 2,
            LEVELS: [{ n: 1, label: 'Like' }, { n: 2, label: 'Super like' }],
            icon: (n) => {
                const i = ICONS[n >= 2 ? 2 : 1];
                return `<svg class="like-ico" viewBox="${i.box}" width="${i.width}" height="1em" aria-hidden="true">`
                    + `<path class="line" d="${i.line}"/><path class="solid" d="${i.solid}"/></svg>`;
            },
        };
    })();

    /* ---------- State ---------- */
    let queue = [];        // copy of the rows playback started from; survives page swaps
    let videoId = null;    // current track (queue mode)
    let listId = null;     // current YouTube playlist (list mode)
    let shuffle = false;
    let ready = false, playing = false, playCounted = false;
    let wantedVideo = null, wantedList = null;
    let yt = null;

    const currentRow = () => queue.find((r) => r.v === videoId);

    // Where the current track is up to; also what music:state reports.
    let position = 0, duration = 0, pendingSeek = null, lastState = 0;
    // Nexts pressed in a row while shuffling, without a song being heard out.
    let skips = 0;

    /* ---------- Current state (for the desktop app) ---------- */
    function snapshot() {
        const row = currentRow();
        return {
            videoId,
            listId,
            active: videoId !== null || listId !== null,
            title: $('player-title').textContent || '',
            sub: $('player-sub').textContent || '',
            rating: row ? (row.rt || 0) : 0,
            tempo: row ? (row.tp || null) : null,
            shuffle,
            playing,
            position,
            duration,
        };
    }
    function emitState() {
        lastState = Date.now();
        emit('music:state', snapshot());
    }

    /* ---------- YouTube iframe ---------- */
    function loadYtApi() {
        if (window.YT && window.YT.Player) { initPlayer(); return; }
        window.onYouTubeIframeAPIReady = initPlayer;
        const s = document.createElement('script');
        s.src = 'https://www.youtube.com/iframe_api';
        document.head.appendChild(s);
    }

    function initPlayer() {
        yt = new YT.Player('yt-player', {
            width: '320', height: '180',
            playerVars: { playsinline: 1 },
            events: {
                onReady: () => {
                    ready = true;
                    if (wantedVideo) { yt.loadVideoById(wantedVideo); wantedVideo = null; }
                    else if (wantedList) { yt.loadPlaylist({ list: wantedList, listType: 'playlist' }); wantedList = null; }
                },
                onStateChange: (e) => {
                    playing = e.data === YT.PlayerState.PLAYING;
                    $('pl-toggle').textContent = playing ? '⏸' : '▶';
                    emitState();
                    if (e.data === YT.PlayerState.ENDED && videoId) { skips = 0; advance(1); }
                },
                onError: (e) => {
                    if (listId) { if (ready) yt.nextVideo(); return; }
                    // 101/150 = embedding disabled (100 = removed) — remember and move on.
                    if ([100, 101, 150].includes(e.data)) {
                        const row = currentRow();
                        if (row && row.e) {
                            row.e = false;
                            api(`${VIDEOS}/${row.vid}/not-embeddable`, 'POST').catch(() => {});
                            emit('music:noembed', { v: row.v });
                        }
                    }
                    advance(1);
                },
            },
        });
    }

    function showBar() {
        bar.classList.remove('hidden');
        document.body.classList.add('player-open');
    }

    /* ---------- Queue playback (library rows) ---------- */
    function setQueue(rows) {
        queue = rows.map((r) => ({ ...r }));
        if (currentRow()) refreshLikes();
    }

    function play(v, fromAdvance = false) {
        if (!fromAdvance) skips = 0;
        videoId = v; listId = null;
        playCounted = false;
        showBar();
        const row = currentRow();
        const art = $('player-art');
        art.onerror = () => art.classList.add('hidden');
        art.src = `https://i.ytimg.com/vi/${v}/hqdefault.jpg`;
        art.classList.remove('hidden');
        $('player-title').textContent = row ? row.ti : '';
        $('player-sub').textContent = row ? [row.a, row.al, row.y].filter(Boolean).join(' · ') : '';
        resetScrub();
        refreshLikes();
        if (ready) yt.loadVideoById(v);
        else { wantedVideo = v; loadYtApi(); }
        emit('music:trackchange', { v });
    }

    function playAll() {
        const rows = queue.filter((r) => r.e);
        if (!rows.length) return;
        play((shuffle ? rows[Math.floor(Math.random() * rows.length)] : rows[0]).v);
    }

    /*
     * byUser marks a next YOU pressed, as opposed to a track ending or the
     * player stepping over one YouTube will not embed.
     */
    function advance(step, byUser = false) {
        if (listId) { if (ready) { step > 0 ? yt.nextVideo() : yt.previousVideo(); } return; }
        const rows = queue.filter((r) => r.e);
        if (!rows.length) return;
        const idx = rows.findIndex((r) => r.v === videoId);
        let next;
        if (shuffle && rows.length > 1) {
            if (byUser && step > 0) skips++;
            // Two skips in a row means shuffle is not reading the room: play
            // something you have actually rated, then go back to random.
            if (skips >= 2) {
                next = rescue(rows);
                skips = 0;
            }
            if (!next) {
                do { next = rows[Math.floor(Math.random() * rows.length)]; } while (next.v === videoId);
            }
        } else {
            next = rows[idx < 0 ? 0 : idx + step];
        }
        if (next) play(next.v, true);
        else if (yt && ready) yt.stopVideo();
    }

    /** A favourite from what is on screen: a super like, else a like, else none. */
    function rescue(rows) {
        for (const floor of [LIKE.SUPER, LIKE.PLAIN]) {
            const liked = rows.filter((r) => (r.rt || 0) >= floor && r.v !== videoId);
            if (liked.length) return liked[Math.floor(Math.random() * liked.length)];
        }

        return null;
    }

    /* ---------- Playlist playback (a whole YouTube playlist) ---------- */
    function playList(id, name) {
        if (!id) return;
        videoId = null; listId = id;
        showBar();
        $('player-art').classList.add('hidden'); // show the video itself
        $('player-title').textContent = name || '';
        $('player-sub').textContent = '';
        refreshLikes(); // clears the likes + hides tempo/go-to (no queue row in list mode)
        resetScrub();
        if (ready) yt.loadPlaylist({ list: id, listType: 'playlist' });
        else { wantedList = id; loadYtApi(); }
        emit('music:trackchange', { v: null });
    }

    /* ---------- Likes (docked-player buttons) ---------- */
    function likesHtml(r) {
        const lvl = r.rt || 0;
        return LIKE.LEVELS.map(({ n, label }) =>
            `<button type="button" class="like${lvl === n ? ' on' : ''}" data-act="rate" data-n="${n}" title="${label}" aria-pressed="${lvl === n}">${LIKE.icon(n)}</button>`
        ).join('');
    }

    function refreshLikes() {
        const row = currentRow();
        $('player-likes').innerHTML = row ? likesHtml(row) : '';
        refreshTempo();
    }

    function rate(row, n) {
        // Press the level that is already set → take the like away. An older
        // desktop app still thinking in stars sends 3; treat that as a super like.
        n = Math.min(Math.max(+n || 0, 0), LIKE.SUPER);
        const next = (row.rt || 0) === n ? 0 : n;
        return api(`${VIDEOS}/${row.vid}/rate`, 'POST', { rating: next }).then((d) => {
            const rt = d.rating || 0;
            const q = queue.find((r) => r.v === row.v);
            if (q) q.rt = rt;
            if (videoId === row.v) refreshLikes();
            emit('music:rated', { v: row.v, rt });
            return rt;
        });
    }

    $('player-likes').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-act="rate"]');
        const row = currentRow();
        if (btn && row) rate(row, +btn.dataset.n).catch(() => {});
    });

    /* ---------- Tempo mark (slow / fast, docked-player buttons) ---------- */
    function refreshTempo() {
        emitState();
        const row = currentRow();
        $('player-tempo').classList.toggle('hidden', !row);
        $('pl-goto').classList.toggle('hidden', !row);
        if (!row) return;
        $('player-tempo').querySelectorAll('[data-tempo]').forEach((b) => {
            b.classList.toggle('on', row.tp === b.dataset.tempo);
        });
    }

    function setTempo(row, t) {
        // Click the mark that's already set → clear it.
        const next = row.tp === t ? null : t;
        return api(`${VIDEOS}/${row.vid}/tempo`, 'POST', { tempo: next }).then((d) => {
            const q = queue.find((r) => r.v === row.v);
            if (q) q.tp = d.tempo;
            if (videoId === row.v) refreshTempo();
            emit('music:tempo', { v: row.v, tp: d.tempo });
            return d.tempo;
        });
    }

    $('player-tempo').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-tempo]');
        const row = currentRow();
        if (btn && row) setTempo(row, btn.dataset.tempo).catch(() => {});
    });

    /* ---------- Go to song (scroll the library to the playing row) ---------- */
    $('pl-goto').addEventListener('click', async () => {
        if (!videoId) return;
        const find = () => document.querySelector(`#track-table tr[data-v="${CSS.escape(videoId)}"]`);
        let tr = find();
        // Not on the library page → swap to it first, then look again.
        if (!tr && !document.getElementById('track-table')) {
            await visit(bar.dataset.libraryUrl);
            tr = find();
        }
        if (tr) tr.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });

    /* ---------- Scrub bar ---------- */
    const seek = $('seek');
    let seeking = false;
    const fmtTime = (s) => {
        s = Math.max(0, Math.floor(s || 0));
        return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    };
    function updateSeekFill() {
        const p = +seek.max > 0 ? (+seek.value / +seek.max) * 100 : 0;
        seek.style.background = `linear-gradient(90deg, var(--accent) ${p}%, var(--panel-2) ${p}%)`;
    }
    function resetScrub() {
        position = 0;
        duration = 0;
        seek.value = 0;
        seek.max = 0;
        $('time-now').textContent = $('time-total').textContent = '0:00';
        updateSeekFill();
    }
    seek.addEventListener('input', () => {
        seeking = true;
        $('time-now').textContent = fmtTime(+seek.value);
        updateSeekFill();
    });
    // Command the iframe directly (getDuration/getCurrentTime polling is
    // unreliable across YT API versions; the postMessage command API is not).
    function seekTo(seconds) {
        const f = bar.querySelector('iframe');
        if (f) f.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'seekTo', args: [seconds, true] }), '*');
    }
    seek.addEventListener('change', () => {
        seekTo(+seek.value);
        seeking = false;
    });
    // Drive the bar from the player's own infoDelivery messages (they carry
    // currentTime + duration and fire ~every 250ms while playing).
    window.addEventListener('message', (e) => {
        if (typeof e.data !== 'string' || e.data[0] !== '{' || !e.data.includes('infoDelivery')) return;
        let info;
        try { info = JSON.parse(e.data).info; } catch { return; }
        if (!info || seeking) return;
        if (info.duration > 0 && +seek.max !== Math.floor(info.duration)) {
            seek.max = Math.floor(info.duration);
            duration = info.duration;
            $('time-total').textContent = fmtTime(info.duration);
            // A manifold-music:// hand-over knows the second to resume at, but
            // can only act on it once the track has a length.
            if (pendingSeek) { seekTo(pendingSeek); pendingSeek = null; }
        }
        if (typeof info.currentTime === 'number') {
            position = info.currentTime;
            seek.value = Math.floor(info.currentTime);
            $('time-now').textContent = fmtTime(info.currentTime);
            updateSeekFill();
            maybeCountPlay(info.currentTime, info.duration);
            // ~4 of these arrive a second; the desktop app needs one.
            if (Date.now() - lastState > 900) emitState();
        }
    });

    // A "play" counts once the listener passes 30s (or half of a short track) —
    // so skips and previews don't inflate the numbers. Once per track load.
    function maybeCountPlay(t, dur) {
        if (playCounted || videoId === null) return;
        const threshold = Math.min(30, (dur || 60) * 0.5);
        if (t < threshold) return;
        playCounted = true;
        const row = currentRow();
        if (!row) return;
        api(`${VIDEOS}/${row.vid}/played`, 'POST').then((d) => {
            row.pc = d.play_count;
            emit('music:played', { v: row.v, pc: d.play_count });
        }).catch(() => {});
    }

    /* ---------- Transport ---------- */
    $('pl-prev').addEventListener('click', () => advance(-1));
    $('pl-next').addEventListener('click', () => advance(1, true));
    $('pl-toggle').addEventListener('click', () => {
        if (!ready) return;
        playing ? yt.pauseVideo() : yt.playVideo();
    });
    $('pl-close').addEventListener('click', () => {
        if (yt && ready) yt.stopVideo();
        videoId = null; listId = null;
        bar.classList.add('hidden');
        document.body.classList.remove('player-open');
        emit('music:trackchange', { v: null });
    });

    function setShuffle(on) {
        if (shuffle === on) return;
        shuffle = on;
        skips = 0;
        $('pl-shuffle').classList.toggle('active', on);
        if (listId && ready) yt.setShuffle(on);
        emit('music:shuffle', { on });
    }
    $('pl-shuffle').addEventListener('click', () => setShuffle(!shuffle));

    document.addEventListener('keydown', (e) => {
        const el = document.activeElement;
        const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(el?.tagName || '');
        if (typing || (videoId === null && listId === null)) return;
        // A clicked button keeps focus; without this, space would both
        // play/pause AND re-activate that button.
        if (el?.tagName === 'BUTTON') el.blur();
        if (e.code === 'Space') { e.preventDefault(); $('pl-toggle').click(); }
        else if (e.code === 'ArrowRight') { e.preventDefault(); advance(1, true); }
        else if (e.code === 'ArrowLeft') { e.preventDefault(); advance(-1); }
    });

    /* ---------- In-module navigation (swap #music-page, keep this document) ---------- */
    async function visit(url, push = true) {
        const target = document.getElementById('music-page');
        let doc;
        try {
            const res = await fetch(url, { headers: { Accept: 'text/html' } });
            if (!res.ok) throw new Error(res.statusText);
            doc = new DOMParser().parseFromString(await res.text(), 'text/html');
        } catch { location.href = url; return; }
        const incoming = doc.getElementById('music-page');
        if (!incoming || !target) { location.href = url; return; }
        if (push) history.pushState(null, '', url);
        document.title = doc.title;
        target.innerHTML = incoming.innerHTML;
        // Re-run the page's own scripts (tagged in the fetched document, where
        // they live outside the container) — appended inside it so the next
        // swap removes them along with the page.
        doc.querySelectorAll('script[data-music-page]').forEach((s) => {
            const n = document.createElement('script');
            n.textContent = s.textContent;
            target.appendChild(n);
        });
        window.scrollTo(0, 0);
    }

    document.addEventListener('click', (e) => {
        const a = e.target.closest('a[data-pjax]');
        if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        visit(a.href);
    });
    // Every same-document history entry is a music page (leaving the module is
    // a full navigation), so Back/Forward can always be handled with a swap.
    window.addEventListener('popstate', () => visit(location.href, false));

    /* ---------- Back to top ---------- */
    const toTop = document.getElementById('to-top');
    if (toTop) {
        toTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
        const refreshToTop = () => toTop.classList.toggle('show', window.scrollY > 400);
        // Keep the button just above the docked player, whatever the bar's
        // real rendered height is (fonts, zoom, breakpoints).
        const placeToTop = () => {
            const h = bar.classList.contains('hidden') ? 0 : bar.offsetHeight;
            toTop.style.bottom = (h ? h + 18 : 22) + 'px';
        };
        new ResizeObserver(placeToTop).observe(bar);
        window.addEventListener('scroll', refreshToTop, { passive: true });
        window.addEventListener('resize', placeToTop);
        placeToTop();
        refreshToTop();
    }

    /* ---------- Theme switch without a reload (keeps playback alive) ---------- */
    const themeLink = document.querySelector('.topbar a[href*="/theme/"]');
    if (themeLink) {
        // Icon shows the ACTION: in dark mode a sun (go light), in light a moon.
        const SUN = '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="5"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="12" y1="1.8" x2="12" y2="4.2"/><line x1="12" y1="19.8" x2="12" y2="22.2"/><line x1="1.8" y1="12" x2="4.2" y2="12"/><line x1="19.8" y1="12" x2="22.2" y2="12"/><line x1="4.5" y1="4.5" x2="6.2" y2="6.2"/><line x1="17.8" y1="17.8" x2="19.5" y2="19.5"/><line x1="4.5" y1="19.5" x2="6.2" y2="17.8"/><line x1="17.8" y1="6.2" x2="19.5" y2="4.5"/></g></svg>';
        const MOON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/></svg>';
        themeLink.addEventListener('click', (e) => {
            e.preventDefault();
            fetch(themeLink.href).catch(() => {}); // persist in the session
            const html = document.documentElement;
            const next = html.dataset.theme === 'dark' ? 'light' : 'dark';
            html.dataset.theme = next;
            themeLink.href = themeLink.href.replace(/theme\/\w+$/, 'theme/' + (next === 'dark' ? 'light' : 'dark'));
            themeLink.innerHTML = next === 'dark' ? SUN : MOON;
        });
    }

    /* ---------- Commands from the desktop app (tray, miniplayer, media keys) ---------- */
    document.addEventListener('music:command', (e) => {
        const { action, value } = e.detail || {};
        const row = currentRow();
        switch (action) {
            case 'toggle':
                // Nothing loaded yet: the first press starts the library.
                if (videoId === null && listId === null) playAll();
                else $('pl-toggle').click();
                break;
            case 'next': advance(1, true); break;
            case 'prev': advance(-1); break;
            case 'rate': if (row) rate(row, value).catch(() => {}); break;
            case 'tempo': if (row) setTempo(row, value).catch(() => {}); break;
            case 'seek': seekTo(value); break;
            case 'shuffle': setShuffle(!shuffle); break;
            case 'play':
                if (value && value.videoId) {
                    pendingSeek = value.seconds || null;
                    play(value.videoId);
                }
                break;
        }
        emitState();
    });

    return {
        setQueue, play, playAll, playList, rate, advance, setShuffle, visit, snapshot,
        LIKE, likesHtml,   // so the library table draws exactly the same buttons
        toggleShuffle: () => setShuffle(!shuffle),
        get videoId() { return videoId; },
        get shuffle() { return shuffle; },
        get active() { return videoId !== null || listId !== null; },
    };
})();
