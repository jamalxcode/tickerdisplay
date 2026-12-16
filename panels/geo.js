// Shared by the Earth, Earthquakes, Sky, Skyline and Countdown panels: a dot-matrix world map,
// and low-precision astronomy (sun, moon, planets) — good to a fraction of a degree, plenty for a display.
(() => {
  const rad = Math.PI / 180, deg = 180 / Math.PI;
  const norm = a => ((a % 360) + 360) % 360;
  const jd = date => date / 864e5 + 2440587.5;          // Julian day
  const gmstDeg = date => norm(280.46061837 + 360.98564736629 * (jd(date) - 2451545));

  // sun: ecliptic longitude, right ascension, declination (degrees)
  function sun(date) {
    const d = jd(date) - 2451545;
    const g = norm(357.529 + .98560028 * d) * rad, q = norm(280.459 + .98564736 * d);
    const L = norm(q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)), e = (23.439 - 3.6e-7 * d) * rad;
    const dec = Math.asin(Math.sin(e) * Math.sin(L * rad)) * deg;
    const ra = norm(Math.atan2(Math.cos(e) * Math.sin(L * rad), Math.cos(L * rad)) * deg);
    return { lon: L, ra, dec };
  }

  // altitude/azimuth of something at (ra, dec) seen from (lat, lon)
  function altAz(ra, dec, lat, lon, date) {
    const ha = (gmstDeg(date) + lon - ra) * rad, la = lat * rad, de = dec * rad;
    const alt = Math.asin(Math.sin(la) * Math.sin(de) + Math.cos(la) * Math.cos(de) * Math.cos(ha));
    const az = Math.atan2(-Math.sin(ha) * Math.cos(de), Math.cos(la) * Math.sin(de) - Math.sin(la) * Math.cos(de) * Math.cos(ha));
    return { alt: alt * deg, az: norm(az * deg) };
  }
  const sunAlt = (lat, lon, date) => { const s = sun(date); return altAz(s.ra, s.dec, lat, lon, date).alt; };
  const subsolar = date => { const s = sun(date); let lon = s.ra - gmstDeg(date); lon = ((lon + 540) % 360) - 180; return { lat: s.dec, lon }; };

  const eclToEq = (lon, lat, date) => {
    const e = (23.439 - 3.6e-7 * (jd(date) - 2451545)) * rad, l = lon * rad, b = lat * rad;
    const ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l));
    const dec = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
    return { ra: norm(ra * deg), dec: dec * deg };
  };

  // moon (low-precision series from the Astronomical Almanac)
  function moon(date) {
    const T = (jd(date) - 2451545) / 36525, s = x => Math.sin(norm(x) * rad), c = x => Math.cos(norm(x) * rad);
    const lon = norm(218.32 + 481267.881 * T + 6.29 * s(134.9 + 477198.85 * T) - 1.27 * s(259.2 - 413335.38 * T)
      + .66 * s(235.7 + 890534.23 * T) + .21 * s(269.9 + 954397.7 * T) - .19 * s(357.5 + 35999.05 * T) - .11 * s(186.6 + 966404.05 * T));
    const lat = 5.13 * s(93.3 + 483202.03 * T) + .28 * s(228.2 + 960400.87 * T) - .28 * s(318.3 + 6003.18 * T) - .17 * s(217.6 - 407332.2 * T);
    const par = .9508 + .0518 * c(134.9 + 477198.85 * T) + .0095 * c(259.2 - 413335.38 * T) + .0078 * c(235.7 + 890534.23 * T) + .0028 * c(269.9 + 954397.7 * T);
    const eq = eclToEq(lon, lat, date);
    const elong = norm(lon - sun(date).lon);                     // 0 new, 180 full
    return { lon, lat, ...eq, parallax: par, elong, illum: (1 - Math.cos(elong * rad)) / 2, waxing: elong < 180 };
  }
  const moonAlt = (la, lo, date) => { const m = moon(date); return altAz(m.ra, m.dec, la, lo, date).alt - .95 * m.parallax; };

  // planets: Keplerian elements (JPL "Approximate Positions of the Planets", 1800–2050)
  const EL = {
    Mercury: [.38709927, .00000037, .20563593, .00001906, 7.00497902, -.00594749, 252.2503235, 149472.67411175, 77.45779628, .16047689, 48.33076593, -.12534081],
    Venus: [.72333566, .0000039, .00677672, -.00004107, 3.39467605, -.0007889, 181.9790995, 58517.81538729, 131.60246718, .00268329, 76.67984255, -.27769418],
    Earth: [1.00000261, .00000562, .01671123, -.00004392, -.00001531, -.01294668, 100.46457166, 35999.37244981, 102.93768193, .32327364, 0, 0],
    Mars: [1.52371034, .00001847, .0933941, .00007882, 1.84969142, -.00813131, -4.55343205, 19140.30268499, -23.94362959, .44441088, 49.55953891, -.29257343],
    Jupiter: [5.202887, -.00011607, .04838624, -.00013253, 1.30439695, -.00183714, 34.39644051, 3034.74612775, 14.72847983, .21252668, 100.47390909, .20469106],
    Saturn: [9.53667594, -.0012506, .05386179, -.00050991, 2.48599187, .00193609, 49.95424423, 1222.49362201, 92.59887831, -.41897216, 113.66242448, -.28867794],
  };
  function helio(name, date) {
    const T = (jd(date) - 2451545) / 36525, k = EL[name];
    const a = k[0] + k[1] * T, e = k[2] + k[3] * T, I = (k[4] + k[5] * T) * rad, L = k[6] + k[7] * T, w = k[8] + k[9] * T, O = k[10] + k[11] * T;
    const M = norm(L - w) * rad, om = (w - O) * rad, Om = O * rad;
    let E = M; for (let i = 0; i < 8; i++) E = E - (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    const x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E);
    return [
      (Math.cos(om) * Math.cos(Om) - Math.sin(om) * Math.sin(Om) * Math.cos(I)) * x + (-Math.sin(om) * Math.cos(Om) - Math.cos(om) * Math.sin(Om) * Math.cos(I)) * y,
      (Math.cos(om) * Math.sin(Om) + Math.sin(om) * Math.cos(Om) * Math.cos(I)) * x + (-Math.sin(om) * Math.sin(Om) + Math.cos(om) * Math.cos(Om) * Math.cos(I)) * y,
      Math.sin(om) * Math.sin(I) * x + Math.cos(om) * Math.sin(I) * y,
    ];
  }
  function planet(name, date) {
    const p = helio(name, date), E = helio('Earth', date);
    const g = [p[0] - E[0], p[1] - E[1], p[2] - E[2]], dist = Math.hypot(...g);
    const lon = norm(Math.atan2(g[1], g[0]) * deg), lat = Math.asin(g[2] / dist) * deg;
    const elong = Math.abs(((lon - sun(date).lon + 540) % 360) - 180);     // angle from the sun
    return { name, lon, lat, dist, elong, ...eclToEq(lon, lat, date) };
  }
  const PLANETS = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'];

  // when an altitude function next crosses a level (rising or setting), searched in 5-minute steps
  function nextCrossing(fn, from, level, rising, hours = 26) {
    let t = +from, prev = fn(new Date(t));
    for (let i = 0; i < hours * 12; i++) {
      const t2 = t + 3e5, cur = fn(new Date(t2));
      if (rising ? (prev < level && cur >= level) : (prev >= level && cur < level)) {
        let a = t, b = t2;       // refine
        for (let j = 0; j < 12; j++) { const m = (a + b) / 2, v = fn(new Date(m)); if (rising ? v < level : v >= level) a = m; else b = m; }
        return new Date((a + b) / 2);
      }
      t = t2; prev = cur;
    }
    return null;
  }

  // ---------- the dot-matrix world map ----------
  let landP = null;
  const land = () => landP || (landP = TB.json('/geo/land').then(r => { if (!r) landP = null; return r || []; }));

  // build a map of w×h CSS px showing latitudes latTop..latBot; returns dots on land, and a projection
  async function dotMap(w, h, { latTop = 76, latBot = -58, step = 7 } = {}) {
    const rings = await land();
    const proj = (lat, lon) => [(lon + 180) / 360 * w, (latTop - lat) / (latTop - latBot) * h];
    const off = document.createElement('canvas'); off.width = w; off.height = h;
    const g = off.getContext('2d'); g.fillStyle = '#fff';
    for (const ring of rings) {
      g.beginPath();
      ring.forEach(([lo, la], i) => { const [x, y] = proj(la, lo); i ? g.lineTo(x, y) : g.moveTo(x, y); });
      g.closePath(); g.fill();
    }
    const px = g.getImageData(0, 0, w, h).data, dots = [];
    for (let y = step / 2; y < h; y += step) for (let x = step / 2; x < w; x += step) {
      const i = (Math.floor(y) * w + Math.floor(x)) * 4;
      if (px[i + 3] > 100) dots.push({ x, y, lat: latTop - y / h * (latTop - latBot), lon: x / w * 360 - 180 });
    }
    return { dots, proj, w, h, step, ok: rings.length > 0 };
  }

  // a canvas sized for crisp drawing at the display's pixel ratio
  function canvas(el, w, h) {
    const c = el.tagName === 'CANVAS' ? el : el.appendChild(document.createElement('canvas'));
    const r = window.devicePixelRatio || 1;
    c.width = Math.round(w * r); c.height = Math.round(h * r); c.style.width = w + 'px'; c.style.height = h + 'px';
    const g = c.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0);
    return g;
  }

  // great-circle distance in km
  const km = (a, b, c, d) => { const p = Math.sin((c - a) * rad / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin((d - b) * rad / 2) ** 2; return 12742 * Math.asin(Math.sqrt(p)); };

  // big cities, for night lights and sunrise/sunset watching
  const CITIES = [['Tokyo', 35.68, 139.69], ['Delhi', 28.61, 77.21], ['Shanghai', 31.23, 121.47], ['São Paulo', -23.55, -46.63], ['Mexico City', 19.43, -99.13],
    ['Cairo', 30.04, 31.24], ['Mumbai', 19.08, 72.88], ['Beijing', 39.9, 116.4], ['Dhaka', 23.81, 90.41], ['Osaka', 34.69, 135.5], ['New York', 40.71, -74.01],
    ['Karachi', 24.86, 67.01], ['Buenos Aires', -34.6, -58.38], ['Istanbul', 41.01, 28.98], ['Kolkata', 22.57, 88.36], ['Lagos', 6.52, 3.38], ['Manila', 14.6, 120.98],
    ['Rio de Janeiro', -22.91, -43.17], ['Guangzhou', 23.13, 113.26], ['Los Angeles', 34.05, -118.24], ['Moscow', 55.76, 37.62], ['Paris', 48.86, 2.35],
    ['Jakarta', -6.2, 106.85], ['London', 51.51, -.13], ['Bangkok', 13.76, 100.5], ['Lima', -12.05, -77.04], ['Seoul', 37.57, 126.98], ['Tehran', 35.69, 51.39],
    ['Riyadh', 24.71, 46.68], ['Baghdad', 33.31, 44.36], ['Dubai', 25.2, 55.27], ['Doha', 25.29, 51.53], ['Kuwait', 29.38, 47.98], ['Singapore', 1.35, 103.82],
    ['Sydney', -33.87, 151.21], ['Johannesburg', -26.2, 28.05], ['Nairobi', -1.29, 36.82], ['Madrid', 40.42, -3.7], ['Berlin', 52.52, 13.4], ['Rome', 41.9, 12.5],
    ['Toronto', 43.65, -79.38], ['Chicago', 41.88, -87.63], ['San Francisco', 37.77, -122.42], ['Bogotá', 4.71, -74.07], ['Santiago', -33.45, -70.67],
    ['Hong Kong', 22.32, 114.17], ['Taipei', 25.03, 121.57], ['Kuala Lumpur', 3.14, 101.69], ['Melbourne', -37.81, 144.96], ['Auckland', -36.85, 174.76],
    ['Honolulu', 21.31, -157.86], ['Anchorage', 61.22, -149.9], ['Reykjavík', 64.15, -21.94], ['Casablanca', 33.57, -7.59], ['Addis Ababa', 9.03, 38.74],
    ['Kinshasa', -4.44, 15.27], ['Luanda', -8.84, 13.23], ['Cape Town', -33.92, 18.42], ['Perth', -31.95, 115.86], ['Vancouver', 49.28, -123.12]];

  TB.geo = { rad, deg, sun, sunAlt, subsolar, altAz, moon, moonAlt, planet, PLANETS, nextCrossing, land, dotMap, canvas, km, CITIES };
})();
