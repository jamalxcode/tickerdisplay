// Now playing: Spotify or Apple Music, shown only while something is playing.
(() => {
  const { esc } = TB;
  let el, m = null, gotAt = 0;
  const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  function render() {
    if (!m || !m.playing) return;
    const pos = Math.min(m.duration, m.position + (Date.now() - gotAt) / 1000);
    const music = el.querySelector('.music'), key = m.title + m.artist;
    if (music.dataset.key !== key) {
      music.dataset.key = key;
      const apple = m.player === 'Music';
      music.innerHTML = `<div class="bg" style="${m.art ? `background-image:url('${encodeURI(m.art)}')` : ''}"></div>
        <div class="art st" style="--i:0;${m.art ? `background-image:url('${encodeURI(m.art)}')` : ''}">${m.art ? '' : '🎵'}</div>
        <div class="meta">
          <div class="src ${apple ? 'apple' : ''} st" style="--i:1"><span class="eq"><i></i><i></i><i></i></span>NOW PLAYING · ${apple ? 'APPLE MUSIC' : 'SPOTIFY'}</div>
          <div class="t st" style="--i:2">${esc(m.title)}</div>
          <div class="a st" style="--i:3">${esc(m.artist)}</div>
          <div class="al st" style="--i:4">${esc(m.album)}</div>
          <div class="pbar st" style="--i:5"><span class="p"></span><div class="bar"><i></i></div><span class="d"></span></div>
        </div>`;
    }
    music.querySelector('.p').textContent = mmss(pos);
    music.querySelector('.d').textContent = '−' + mmss(Math.max(0, m.duration - pos));
    music.querySelector('.bar i').style.width = (m.duration ? pos / m.duration * 100 : 0) + '%';
  }

  async function load() {
    const d = await TB.json('/music');
    if (d) { m = d; gotAt = Date.now(); }
    return !!(m && m.playing);
  }

  TB.panel({
    id: 'music', title: 'Now playing', kicker: 'Music', sub: () => m && m.playing ? m.artist : '',
    html: `<div class="music"></div>`,
    init(e) { el = e; },
    async prepare() { const ok = await load(); render(); return ok; },
    tick() { render(); if (Date.now() - gotAt > 3000) load(); },
  });
})();
