/* Draws whatever the main process last heard from the web player, and sends
   button presses back to it. It holds no state of its own. */
(() => {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const seek = $('seek');
    let dragging = false;
    let shown = {};

    const fmt = (s) => {
        s = Math.max(0, Math.floor(s || 0));
        return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    };

    // The same hands the web player draws (LIKE.icon in music-player.js): one
    // for a like, two for a super like; an outline at rest, solid on hover and
    // when set. A text emoji would come out in its own colour and ignore
    // whether the like is set.
    const ICONS = {
        1: {
            box: '0 -41.66 330 328.75', ratio: 1.004,
            line: 'M284.56,90.15h-59.72c-1.95,0-3.9-.18-5.82-.54-17.03-3.21-28.23-19.63-25.02-36.66l4.73-25.06c1.45-7.64-.98-15.51-6.48-21.01-9.19-9.18-24.07-9.17-33.25.01l-70.32,70.36c-5.48,5.5-12.92,8.58-20.68,8.56h-22.59C20.34,85.84.02,106.16,0,131.23v110.45c.03,25.07,20.34,45.39,45.41,45.41h198.18c17.36-.06,33.19-9.96,40.84-25.55l41-84.35c3-6.19,4.56-12.98,4.57-19.86v-21.76C329.97,110.49,309.64,90.17,284.56,90.15ZM76.19,270.92h-30.78c-16.14-.02-29.21-13.1-29.23-29.24v-110.45c.01-16.14,13.09-29.22,29.23-29.24h22.58c2.75,0,5.49-.25,8.2-.75V270.92ZM313.8,157.37c0,4.43-1.01,8.8-2.94,12.78l-41,84.35c-4.94,10.02-15.12,16.37-26.29,16.4H92.36V94.9c2.8-1.78,5.39-3.86,7.74-6.21L170.47,18.32c1.72-1.71,4.17-2.47,6.56-2.02,3.98.76,6.6,4.6,5.84,8.58l-4.74,25.06c-.55,2.91-.82,5.86-.82,8.82,0,26.27,21.29,47.57,47.56,47.57h59.72c16.13.04,29.19,13.11,29.21,29.24V157.37Z',
            solid: 'M76.11,84.68c-2.62.75-5.34,1.14-8.11,1.13h-22.59C20.34,85.84.02,106.16,0,131.23v110.45c.03,25.07,20.34,45.39,45.41,45.41h30.88L76.11,84.68ZM284.56,90.15h-59.72c-1.95,0-3.9-.18-5.82-.54-17.03-3.21-28.23-19.63-25.02-36.66l4.73-25.06c1.45-7.64-.98-15.51-6.48-21.01-9.19-9.18-24.07-9.17-33.25.01l-66.54,66.58-.1,213.62h151.23c17.36-.06,33.19-9.96,40.84-25.55l41-84.35c3-6.19,4.56-12.98,4.57-19.86v-21.76C329.97,110.49,309.64,90.17,284.56,90.15Z',
        },
        2: {
            box: '0 0 425.66 328.75', ratio: 1.295,
            line: 'M284.56,131.51h-59.72c-1.95,0-3.9-.18-5.82-.54-17.03-3.21-28.23-19.63-25.02-36.66l4.73-25.06c1.45-7.64-.98-15.51-6.48-21.01-9.19-9.18-24.07-9.17-33.25.01l-70.32,70.36c-5.48,5.5-12.92,8.58-20.68,8.56h-22.59C20.34,127.2.02,147.52,0,172.59v110.45c.03,25.07,20.34,45.39,45.41,45.41h198.18c17.36-.06,33.19-9.96,40.84-25.55l41-84.35c3-6.19,4.56-12.98,4.57-19.86v-21.76C329.97,151.85,309.64,131.53,284.56,131.51ZM76.19,312.28h-30.78c-16.14-.02-29.21-13.1-29.23-29.24v-110.45c.01-16.14,13.09-29.22,29.23-29.24h22.58c2.75,0,5.49-.25,8.2-.75V312.28ZM313.8,198.73c0,4.43-1.01,8.8-2.94,12.78l-41,84.35c-4.94,10.02-15.12,16.37-26.29,16.4H92.36v-176c2.8-1.78,5.39-3.86,7.74-6.21l70.37-70.37c1.72-1.71,4.17-2.47,6.56-2.02,3.98.76,6.6,4.6,5.84,8.58l-4.74,25.06c-.55,2.91-.82,5.86-.82,8.82,0,26.27,21.29,47.57,47.56,47.57h59.72c16.13.04,29.19,13.11,29.21,29.24V198.73ZM380.21,90.15h-59.72c-1.96,0-3.91-.18-5.83-.54-17.03-3.21-28.23-19.63-25.01-36.66l4.73-25.06c1.45-7.64-.98-15.51-6.49-21.01-9.18-9.18-24.07-9.17-33.24.01l-47.27,47.29c1.81,5.38,2.26,11.2,1.17,16.94l-1.1,5.87,58.67-58.67c1.71-1.71,4.17-2.47,6.55-2.02,3.98.76,6.6,4.6,5.85,8.58l-4.74,25.06c-.55,2.91-.83,5.86-.83,8.82,0,26.27,21.29,47.57,47.57,47.57h59.72c16.13.04,29.19,13.11,29.21,29.24v21.8c0,4.43-1.01,8.8-2.94,12.78l-41,84.35c-4.94,10.02-15.13,16.37-26.29,16.4h-28.12l-7.87,16.19h36.01c17.36-.06,33.18-9.96,40.84-25.55l41-84.35c2.99-6.19,4.56-12.98,4.57-19.86v-21.76C425.62,110.49,405.29,90.17,380.21,90.15Z',
            solid: 'M76.11,126.33c-2.62.75-5.34,1.15-8.11,1.14h-22.59c-25.07.03-45.39,20.35-45.41,45.42v110.45c.03,25.07,20.34,45.38,45.41,45.41h30.88L76.11,126.33ZM284.56,131.81h-59.72c-1.95,0-3.9-.18-5.82-.54-17.03-3.22-28.23-19.63-25.02-36.66l4.73-25.06c1.45-7.64-.98-15.51-6.48-21.01-9.19-9.18-24.07-9.17-33.25.01l-66.54,66.58-.1,213.62h151.23c17.36-.06,33.19-9.96,40.84-25.55l41-84.35c3-6.19,4.56-12.98,4.57-19.86v-21.76C329.97,152.15,309.64,131.83,284.56,131.81ZM380.22,90.15h-59.72c-1.96,0-3.91-.18-5.83-.54-17.03-3.21-28.23-19.63-25.01-36.66l4.73-25.06c1.45-7.64-.98-15.51-6.48-21.01-9.19-9.18-24.07-9.17-33.25.01l-47.35,47.38c1.87,5.43,2.35,11.32,1.25,17.14l-4.73,25.06c-2.19,11.58,5.46,22.78,17.04,24.97,1.3.25,2.64.37,3.97.37h59.73c30.53.02,55.4,24.88,55.43,55.42v21.78c-.01,8.33-1.94,16.7-5.58,24.21l-31.04,63.87h35.87c17.36-.06,33.19-9.96,40.84-25.55l41-84.35c3-6.19,4.56-12.98,4.57-19.86v-21.76C425.63,110.49,405.3,90.17,380.22,90.15Z',
        },
    };
    const SIZE = 15;
    const icon = (n) => `<svg viewBox="${ICONS[n].box}" width="${SIZE * ICONS[n].ratio}" height="${SIZE}" aria-hidden="true">`
        + `<path class="line" d="${ICONS[n].line}"/><path class="solid" d="${ICONS[n].solid}"/></svg>`;

    const LEVELS = [{ n: 1, label: 'Like' }, { n: 2, label: 'Super like' }];

    const likes = (rating) => {
        $('likes').innerHTML = LEVELS.map(({ n, label }) =>
            `<button type="button" class="like${rating === n ? ' on' : ''}" data-rate="${n}" title="${label}" aria-pressed="${rating === n}">${icon(n)}</button>`
        ).join('');
    };

    function render(state) {
        shown = state;
        const has = state.active && !!state.videoId;

        $('title').textContent = state.title || 'Nothing playing';
        $('sub').textContent = state.sub || '';
        $('toggle').textContent = state.playing ? '⏸' : '▶';
        $('shuffle').classList.toggle('is-on', !!state.shuffle);
        $('shuffle').setAttribute('aria-pressed', !!state.shuffle);

        const art = $('art');
        const src = state.videoId ? `https://i.ytimg.com/vi/${state.videoId}/hqdefault.jpg` : '';
        if (art.getAttribute('src') !== src) {
            if (src) art.setAttribute('src', src);
            else art.removeAttribute('src');
        }

        likes(has ? (state.rating || 0) : 0);
        $('likes').querySelectorAll('.like').forEach((b) => { b.disabled = !has; });
        ['prev', 'next', 'toggle'].forEach((id) => { $(id).disabled = !state.active; });

        // While a finger is on the slider the player's own position would fight it.
        if (!dragging) {
            seek.max = Math.floor(state.duration || 0);
            seek.value = Math.floor(state.position || 0);
            $('now').textContent = fmt(state.position);
        }
        seek.disabled = !state.duration;
        $('total').textContent = fmt(state.duration);
    }

    window.mm.onState(render);

    /*
     * Folded or open, and which edge it is parked against — the chevrons
     * point the way they will move: out towards the edge to fold away, back
     * in towards the screen to come out again.
     */
    window.mm.onChrome(({ collapsed, side }) => {
        document.getElementById('mini').classList.toggle('is-folded', !!collapsed);
        $('fold').textContent = side === 'left' ? '‹' : '›';
        $('unfold').textContent = side === 'left' ? '›' : '‹';
    });

    $('toggle').addEventListener('click', () => window.mm.send('toggle'));
    $('prev').addEventListener('click', () => window.mm.send('prev'));
    $('next').addEventListener('click', () => window.mm.send('next'));
    $('shuffle').addEventListener('click', () => window.mm.send('shuffle'));
    $('quit').addEventListener('click', () => window.mm.send('quit'));
    $('fold').addEventListener('click', () => window.mm.send('fold'));
    $('unfold').addEventListener('click', () => window.mm.send('fold'));
    // ☰ swaps back to the library window; the two are never both on screen.
    $('library').addEventListener('click', () => window.mm.send('open-library'));

    $('likes').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-rate]');
        if (!btn) return;
        // Pressing the level that is already set takes the like away,
        // exactly as the web player does.
        const n = Number(btn.dataset.rate);
        window.mm.send('rate', shown.rating === n ? 0 : n);
    });

    seek.addEventListener('input', () => {
        dragging = true;
        $('now').textContent = fmt(+seek.value);
    });
    seek.addEventListener('change', () => {
        window.mm.send('seek', +seek.value);
        dragging = false;
    });
})();
