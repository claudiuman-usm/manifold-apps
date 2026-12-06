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

    // The same star the web player draws. A text "★" would come out as a gold
    // emoji on macOS and ignore the colour that says whether it is set.
    const STAR = '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">'
        + '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>';

    const stars = (rating) => {
        $('stars').innerHTML = [1, 2, 3].map((n) =>
            `<button type="button" class="star${rating >= n ? ' on' : ''}" data-rate="${n}" title="${n} star">${STAR}</button>`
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

        stars(has ? (state.rating || 0) : 0);
        $('stars').querySelectorAll('.star').forEach((b) => { b.disabled = !has; });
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

    $('stars').addEventListener('click', (e) => {
        const star = e.target.closest('[data-rate]');
        if (!star) return;
        // Clicking the star that is already the highest clears the rating,
        // exactly as the web player does.
        const n = Number(star.dataset.rate);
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
