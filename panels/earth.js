// Earth right now: a dot-matrix world map lit by the real sun — day, twilight and night,
// city lights coming on in the dark — with the next sunset and sunrise around the world.
(() => {
  const G = TB.geo, { esc, loc, nowIn, num } = TB;
  let el, map = null, lastDraw = 0;
  const MAPW = 860;
  const home = { name: (loc.name || 'Kuwait').replace(/ City$/, ''), lat: loc.lat ?? 29.38, lon: loc.lon ?? 47.98, tz: loc.tz || 'Asia/Kuwait' };

  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * Math.max(0, Math.min(1, t))));
  const DAY = [90, 170, 255], GOLD = [255, 170, 70], NIGHT = [42, 64, 104];
  function dotColor(alt) {
    if (alt >= 8) return DAY;
    if (alt >= 0) return mix(GOLD, DAY, alt / 8);
    if (alt >= -10) return mix(NIGHT, GOLD, (alt + 10) / 10);
    return NIGHT;
  }

  function draw() {
    if (!map) return;
    const now = new Date(), g = G.canvas(el.querySelector('canvas.map'), map.w, map.h);
    // faint sea grid
    g.fillStyle = 'rgba(120,150,200,.07)';
    for (let y = map.step / 2; y < map.h; y += map.step) for (let x = map.step / 2; x < map.w; x += map.step) g.fillRect(x - .8, y - .8, 1.6, 1.6);
    let lit = 0, total = 0;
    const r = map.step * .36;
    for (const d of map.dots) {
      const alt = G.sunAlt(d.lat, d.lon, now), w = Math.cos(d.lat * G.rad);
      total += w; if (alt > 0) lit += w;
      const [cr, cg, cb] = dotColor(alt);
      g.fillStyle = `rgb(${cr},${cg},${cb})`;
      g.beginPath(); g.arc(d.x, d.y, r, 0, 7); g.fill();
    }
    // city lights in the dark
    g.save(); g.shadowColor = '#ffc861'; g.shadowBlur = 10; g.fillStyle = '#ffd27a';
    for (const [, la, lo] of G.CITIES) {
      if (G.sunAlt(la, lo, now) > -4) continue;
      const [x, y] = map.proj(la, lo); g.beginPath(); g.arc(x, y, 2.4, 0, 7); g.fill();
    }
    g.restore();
    // the sun overhead
    const ss = G.subsolar(now), [sx, sy] = map.proj(ss.lat, ss.lon);
    const glow = g.createRadialGradient(sx, sy, 0, sx, sy, 34);
    glow.addColorStop(0, 'rgba(255,230,120,.9)'); glow.addColorStop(.3, 'rgba(255,200,80,.35)'); glow.addColorStop(1, 'rgba(255,200,80,0)');
    g.fillStyle = glow; g.beginPath(); g.arc(sx, sy, 34, 0, 7); g.fill();
    g.fillStyle = '#ffe27a'; g.beginPath(); g.arc(sx, sy, 7, 0, 7); g.fill();
    // home
    const [hx, hy] = map.proj(home.lat, home.lon);
    g.fillStyle = '#e5243b'; g.beginPath(); g.arc(hx, hy, 5, 0, 7); g.fill();
    g.strokeStyle = 'rgba(229,36,59,.6)'; g.lineWidth = 2; g.beginPath(); g.arc(hx, hy, 10, 0, 7); g.stroke();
    g.font = "700 16px 'Barlow Condensed'"; g.fillStyle = '#fff'; g.fillText(home.name.toUpperCase(), hx + 13, hy + 5);
    return { lit: total ? lit / total : 0, ss };
  }

  const inTxt = ms => { const m = Math.max(1, Math.round(ms / 6e4)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`; };
  const hm = (d, tz) => { const p = nowIn(tz, d); return `${p.hour}:${p.minute}`; };
  const latTxt = v => `${Math.abs(v).toFixed(1)}°${v >= 0 ? 'N' : 'S'}`, lonTxt = v => `${Math.abs(v).toFixed(1)}°${v >= 0 ? 'E' : 'W'}`;

  // the soonest sunset and sunrise among the big cities
  function nextEvents(now) {
    let set = null, rise = null;
    for (const [name, la, lo] of G.CITIES) {
      if (name === home.name) continue;
      const f = d => G.sunAlt(la, lo, d);
      const s = G.nextCrossing(f, now, -.833, false, 3), r = G.nextCrossing(f, now, -.833, true, 3);
      if (s && (!set || s < set.t)) set = { name, t: s };
      if (r && (!rise || r < rise.t)) rise = { name, t: r };
    }
    return { set, rise };
  }

  function update() {
    const res = draw(); if (!res) return;
    const now = new Date(), ev = nextEvents(now);
    const up = G.sunAlt(home.lat, home.lon, now) > -.833;
    const homeNext = G.nextCrossing(d => G.sunAlt(home.lat, home.lon, d), now, -.833, !up);
    el.querySelector('.ebig').innerHTML = `${num(Math.round(res.lit * 100))}<small>%</small>`;
    el.querySelector('.esub').textContent = `Sun directly overhead at ${latTxt(res.ss.lat)}, ${lonTxt(res.ss.lon)}`;
    el.querySelector('.ecards').innerHTML = [
      ev.set && ['🌇', 'Next sunset', ev.set.name, `in ${inTxt(ev.set.t - now)}`],
      ev.rise && ['🌅', 'Next sunrise', ev.rise.name, `in ${inTxt(ev.rise.t - now)}`],
      homeNext && [up ? '☀️' : '🌙', `${home.name} · ${up ? 'day' : 'night'}`, `${up ? 'Sunset' : 'Sunrise'} ${hm(homeNext, home.tz)}`, `in ${inTxt(homeNext - now)}`],
    ].filter(Boolean).map(([i, k, n, w], j) => `<div class="ecard st" style="--i:${j}"><div class="i">${i}</div><div><div class="k">${esc(k)}</div><div class="n">${esc(n)}</div><div class="w">${esc(w)}</div></div></div>`).join('');
  }

  TB.panel({
    id: 'earth', title: 'Earth right now', kicker: 'Day & night, live',
    html: `<div class="earth"><canvas class="map"></canvas><div class="eside">
      <div class="ekick">EARTH RIGHT NOW <span class="livedot"></span> LIVE</div>
      <div class="erow"><div class="ebig">–</div><div class="elbl">of the world's land<br>is in daylight</div></div>
      <div class="esub"></div><div class="ecards"></div></div></div>`,
    async init(e) {
      el = e;
      const h = TB.stage.clientHeight || 300;
      map = await G.dotMap(MAPW, h, { step: 7 });
      if (!map.ok) map = null;
      update();
    },
    prepare() { if (!map) return false; update(); lastDraw = Date.now(); return true; },
    tick() { if (Date.now() - lastDraw > 30000) { lastDraw = Date.now(); update(); } },
  });
})();
