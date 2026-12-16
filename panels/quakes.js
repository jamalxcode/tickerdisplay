// Earthquakes: every quake of magnitude 2.5+ in the last 24 hours (USGS) on the dot map —
// the newest pulse — with the strongest listed and the nearest to home.
(() => {
  const G = TB.geo, { esc, loc, num } = TB;
  let el, map = null, data = null, raf = 0, lastLoad = 0;
  const MAPW = 860;
  const home = { lat: loc.lat ?? 29.38, lon: loc.lon ?? 47.98 };

  const ago = t => { const m = Math.round((Date.now() - t) / 6e4); return m < 60 ? `${Math.max(1, m)} min ago` : `${Math.round(m / 60)}h ago`; };
  const magColor = m => m >= 6 ? '#ff3b4e' : m >= 5 ? '#ff7a3d' : m >= 4 ? '#f5a524' : '#ffd84d';
  const place = p => (p || 'Unknown').replace(/^\d+\s*km\s+[NSEW]{1,3}\s+of\s+/i, 'Near ');

  let base = null;     // the map drawn once, under the animated dots
  function drawBase() {
    const c = document.createElement('canvas'), g = G.canvas(c, map.w, map.h);
    g.fillStyle = 'rgba(120,150,200,.07)';
    for (let y = map.step / 2; y < map.h; y += map.step) for (let x = map.step / 2; x < map.w; x += map.step) g.fillRect(x - .8, y - .8, 1.6, 1.6);
    g.fillStyle = '#1f3352';
    for (const d of map.dots) { g.beginPath(); g.arc(d.x, d.y, map.step * .36, 0, 7); g.fill(); }
    const [hx, hy] = map.proj(home.lat, home.lon);
    g.fillStyle = '#e5243b'; g.beginPath(); g.arc(hx, hy, 4, 0, 7); g.fill();
    base = c;
  }

  function frame(now) {
    const cv = el.querySelector('canvas.map');
    const g = G.canvas(cv, map.w, map.h);
    if (base) g.drawImage(base, 0, 0, map.w, map.h);
    const qs = (data && data.quakes) || [];
    const t = now / 1000;
    // oldest first, so the newest are on top
    [...qs].sort((a, b) => a.time - b.time).forEach(q => {
      const [x, y] = map.proj(q.lat, q.lon), age = (Date.now() - q.time) / 36e5, r = 2 + Math.pow(q.mag, 1.6) * .9;
      const col = magColor(q.mag);
      if (age < 3 || q.mag >= 5) {      // pulse rings for recent or strong ones
        const p = (t * .6 + q.lon / 90) % 1;
        g.strokeStyle = col; g.globalAlpha = 1 - p; g.lineWidth = 2;
        g.beginPath(); g.arc(x, y, r + p * 26, 0, 7); g.stroke(); g.globalAlpha = 1;
      }
      g.fillStyle = col; g.globalAlpha = Math.max(.35, 1 - age / 30);
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.globalAlpha = 1;
    });
    raf = requestAnimationFrame(frame);
  }

  function render() {
    const qs = (data && data.quakes) || [];
    el.querySelector('.qn').innerHTML = num(qs.length);
    const top = qs.slice(0, 4);
    el.querySelector('.qlist').innerHTML = top.map((q, i) => `<div class="qrow st" style="--i:${i}">
      <div class="mag" style="--c:${magColor(q.mag)}">${q.mag.toFixed(1)}</div>
      <div class="pl">${esc(place(q.place))}</div><div class="when">${ago(q.time)} · ${Math.round(q.depth)} km deep${q.tsunami ? ' · tsunami watch' : ''}</div></div>`).join('');
    let near = null;
    for (const q of qs) { const d = G.km(home.lat, home.lon, q.lat, q.lon); if (!near || d < near.d) near = { q, d }; }
    el.querySelector('.qnear').innerHTML = near ? `Nearest to us: <b>M${near.q.mag.toFixed(1)}</b> · ${esc(place(near.q.place))} · ${Math.round(near.d).toLocaleString('en-US')} km away` : '';
  }

  async function load() {
    const d = await TB.json('/quakes');
    if (d) data = d;
    lastLoad = Date.now();
  }

  TB.panel({
    id: 'quakes', title: 'Earthquakes', kicker: 'The last 24 hours',
    html: `<div class="earth"><canvas class="map"></canvas><div class="eside">
      <div class="ekick">EARTHQUAKES · LAST 24 HOURS · USGS</div>
      <div class="erow"><div class="ebig qn">–</div><div class="elbl">quakes of magnitude<br>2.5 or more</div></div>
      <div class="qlist"></div><div class="qnear"></div></div></div>`,
    async init(e) {
      el = e;
      map = await G.dotMap(MAPW, TB.stage.clientHeight || 300, { step: 7 });
      if (!map.ok) { map = null; return; }
      drawBase();
    },
    async prepare() {
      if (!map) return false;
      if (Date.now() - lastLoad > 120000) await load();
      if (!data || !data.quakes || !data.quakes.length) return false;
      render(); return true;
    },
    onShow() { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); },
    onHide() { cancelAnimationFrame(raf); },
  });
})();
