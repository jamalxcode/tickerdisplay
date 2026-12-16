// Kuwait skyline (ambient): a slow, calm scene between the busy panels. The sky follows the real
// sun over Kuwait — day, golden hour, dusk, night with stars and the actual moon phase — above the
// Kuwait Towers, Liberation Tower and Al Hamra, with windows lighting up at night and a dhow on the Gulf.
(() => {
  const G = TB.geo, { loc, nowIn } = TB;
  const home = { lat: loc.lat ?? 29.38, lon: loc.lon ?? 47.98, tz: loc.tz || 'Asia/Kuwait', name: (loc.name || 'Kuwait City') };
  let el, cv, W = 1920, H = 300, raf = 0, scene = null, temp = null, t0 = 0;

  // a small seeded random, so the city looks the same every time
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  function buildScene() {
    seed = 7;
    const horizon = Math.round(H * .74), px = (horizon - 18) / 420;     // pixels per metre (Al Hamra, 412 m, nearly fills the sky)
    const buildings = [];
    for (let x = -10; x < W + 40;) {
      const w = 18 + rnd() * 46, h = (22 + Math.pow(rnd(), 2.2) * 120) * px * 1.2;
      const near = (x > W * .2 && x < W * .48) ? 1.3 : 1;                // the downtown cluster stands taller
      // the Kuwait Towers stand alone on their point by the water
      if (!(x + w > W * .655 && x < W * .79)) buildings.push({ x, w, h: h * near, lights: [], shade: .75 + rnd() * .25 });
      x += w + rnd() * 6;
    }
    for (const b of buildings) {                                         // windows
      for (let y = horizon - b.h + 6; y < horizon - 6; y += 7) for (let x = b.x + 4; x < b.x + b.w - 4; x += 6)
        if (rnd() < .5) b.lights.push({ x, y, on: rnd() < .55, warm: rnd() < .7, next: rnd() * 30 });
    }
    const stars = Array.from({ length: 190 }, () => ({ x: rnd() * W, y: rnd() * horizon * .9, r: .4 + rnd() * 1.3, tw: rnd() * 6.28, sp: .5 + rnd() * 2 }));
    return { horizon, px, buildings, stars };
  }

  const lerp = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * Math.max(0, Math.min(1, t))));
  const rgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;
  // sky colours (top, horizon) by the sun's altitude
  function skyColors(alt) {
    const K = [[-18, [4, 7, 20], [44, 38, 78]], [-8, [10, 14, 42], [62, 44, 100]], [-2, [30, 40, 96], [228, 112, 70]], [4, [62, 104, 170], [255, 176, 102]],
      [15, [52, 120, 205], [168, 206, 236]], [90, [36, 104, 196], [150, 196, 236]]];
    let i = 0; while (i < K.length - 2 && alt > K[i + 1][0]) i++;
    const [a0, t0, h0] = K[i], [a1, t1, h1] = K[i + 1], t = (alt - a0) / (a1 - a0);
    return [lerp(t0, t1, t), lerp(h0, h1, t)];
  }

  // where the sun or moon sits in the picture: facing north-east over the bay, azimuth 300°→150° across
  const skyPos = (az, alt) => { let a = az < 150 ? az + 360 : az; return [(a - 300) / 210 * W, scene.horizon - alt / 55 * scene.horizon]; };

  function drawLandmarks(g, ink, night, t) {
    const { horizon: hz, px } = scene;
    // Al Hamra Tower (412 m): a slab with a sweeping curved cut on one side
    let x = W * .26, w = 54, h = 412 * px;
    g.fillStyle = ink; g.beginPath();
    g.moveTo(x, hz); g.lineTo(x, hz - h); g.lineTo(x + w * .55, hz - h);
    g.bezierCurveTo(x + w * .2, hz - h * .62, x + w * 1.05, hz - h * .38, x + w, hz); g.closePath(); g.fill();
    if (night) {                                         // its lit floors
      g.fillStyle = 'rgba(255,215,150,.5)';
      for (let yy = hz - h + 6; yy < hz - 4; yy += 5) {
        const f = (hz - yy) / h, right = f > .62 ? w * .55 : f > .38 ? w * (.55 + (.62 - f) * 1.6) : w * .95;
        for (let xx = x + 3; xx < x + Math.min(right, w) - 3; xx += 4) if ((xx * 7 + yy * 13) % 5 < 2) g.fillRect(xx, yy, 2, 2);
      }
    }
    // Liberation Tower (372 m): a shaft with a round pod and a mast
    x = W * .37; h = 372 * px;
    g.beginPath(); g.moveTo(x - 9, hz); g.lineTo(x - 5, hz - h * .78); g.lineTo(x + 5, hz - h * .78); g.lineTo(x + 9, hz); g.fill();
    g.fillStyle = ink; g.beginPath(); g.ellipse(x, hz - h * .8, 15, 10, 0, 0, 7); g.fill();
    if (night) { g.fillStyle = 'rgba(255,200,120,.8)'; g.fillRect(x - 13, hz - h * .8 - 1, 26, 2); }
    g.fillStyle = ink;
    g.fillRect(x - 6, hz - h * .88, 12, h * .08); g.fillRect(x - 1.5, hz - h, 3, h * .14);
    // Kuwait Towers (187 m, 147 m, 113 m) on their point by the water
    x = W * .72;
    const towers = [[0, 187, [[.45, 24], [.68, 13]]], [62, 147, [[.52, 17]]], [-46, 113, []]];
    const kt = 1.35;    // drawn a little larger than life: they're the icon
    for (const [dx, m, balls] of towers) {
      const tx = x + dx, th = m * px * kt;
      g.fillStyle = ink; g.beginPath(); g.moveTo(tx - 4, hz); g.lineTo(tx - 1, hz - th); g.lineTo(tx + 1, hz - th); g.lineTo(tx + 4, hz); g.fill();
      for (const [f, r0] of balls) {
        const r = r0 * kt * .85;
        const by = hz - th * f;
        g.fillStyle = ink; g.beginPath(); g.arc(tx, by, r, 0, 7); g.fill();
        // the sequin discs: blue-green dots, glowing at night
        if (night) { const halo = g.createRadialGradient(tx, by, r * .6, tx, by, r * 2); halo.addColorStop(0, 'rgba(80,200,230,.22)'); halo.addColorStop(1, 'rgba(80,200,230,0)');
          g.fillStyle = halo; g.beginPath(); g.arc(tx, by, r * 2, 0, 7); g.fill(); }
        g.fillStyle = night ? 'rgba(90,215,235,.9)' : 'rgba(70,140,170,.6)';
        for (let a = 0; a < 6.28; a += .55) for (let rr = r * .35; rr < r * .95; rr += r * .3) {
          const yy = by + Math.sin(a) * rr; if (yy > by - 2) g.fillRect(tx + Math.cos(a) * rr - 1, yy - 1, 2, 2);
        }
      }
      if (night && m === 187) { g.fillStyle = `rgba(255,60,60,${.5 + .5 * Math.sin(t * 2)})`; g.beginPath(); g.arc(tx, hz - th, 2.5, 0, 7); g.fill(); }
    }
  }

  function frame(now) {
    const t = (now - t0) / 1000, date = new Date();
    const alt = G.sunAlt(home.lat, home.lon, date), night = alt < -4, dusk = alt < 3;
    const g = G.canvas(cv, W, H), { horizon: hz } = scene;
    const [top, low] = skyColors(alt);
    const sky = g.createLinearGradient(0, 0, 0, hz); sky.addColorStop(0, rgb(top)); sky.addColorStop(1, rgb(low));
    g.fillStyle = sky; g.fillRect(0, 0, W, hz);

    if (alt < -3) {                                      // stars
      const vis = Math.min(1, (-3 - alt) / 9);
      for (const s of scene.stars) { g.globalAlpha = vis * (.45 + .55 * Math.sin(t * s.sp + s.tw) ** 2); g.fillStyle = '#fff'; g.fillRect(s.x, s.y, s.r, s.r); }
      g.globalAlpha = 1;
    }
    // the sun
    const s = G.sun(date), sp = G.altAz(s.ra, s.dec, home.lat, home.lon, date);
    if (sp.alt > -2) {
      const [x, y] = skyPos(sp.az, sp.alt), gl = g.createRadialGradient(x, y, 0, x, y, 90);
      gl.addColorStop(0, 'rgba(255,236,170,.95)'); gl.addColorStop(.12, 'rgba(255,214,120,.6)'); gl.addColorStop(1, 'rgba(255,190,90,0)');
      g.fillStyle = gl; g.beginPath(); g.arc(x, y, 90, 0, 7); g.fill();
    }
    // the moon, in its real phase
    const m = G.moon(date), mp = G.altAz(m.ra, m.dec, home.lat, home.lon, date);
    if (mp.alt > -1) {
      const [x, y] = skyPos(mp.az, mp.alt), r = 14, k = Math.cos(m.elong * G.rad);
      g.fillStyle = `rgba(243,234,210,${night ? .25 : .1})`; g.beginPath(); g.arc(x, y, r * 2.2, 0, 7); g.fill();
      g.fillStyle = night ? '#1b2335' : rgb(top); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      g.fillStyle = '#f3ead2'; g.beginPath(); g.arc(x, y, r, -Math.PI / 2, Math.PI / 2, !m.waxing); g.closePath(); g.fill();
      g.fillStyle = k > 0 ? (night ? '#1b2335' : rgb(top)) : '#f3ead2'; g.beginPath(); g.ellipse(x, y, Math.abs(k) * r, r, 0, 0, 7); g.fill();
    }

    // the city
    const ink = night ? '#070b14' : dusk ? '#1a1830' : '#4b5d78', inkFar = night ? '#0b1120' : dusk ? '#2a2744' : '#6d82a0';
    const city = () => {
      for (const b of scene.buildings) {
        g.fillStyle = b.h > 90 ? ink : inkFar; g.globalAlpha *= b.shade; g.fillRect(b.x, hz - b.h, b.w, b.h); g.globalAlpha /= b.shade;
        if (alt < 2) for (const l of b.lights) {
          if (!l.on) continue;
          g.fillStyle = l.warm ? 'rgba(255,205,120,.85)' : 'rgba(190,220,255,.75)'; g.fillRect(l.x, l.y, 2.5, 3);
        }
      }
      drawLandmarks(g, ink, night, t);
    };
    if (alt < 2) for (const b of scene.buildings) for (const l of b.lights)     // windows switch on and off now and then
      if (t > l.next) { l.next = t + 8 + Math.random() * 40; if (Math.random() < .3) l.on = !l.on; }
    city();

    // the Gulf, with the city reflected in it
    const sea = g.createLinearGradient(0, hz, 0, H); sea.addColorStop(0, rgb(lerp(low, [5, 10, 24], .55))); sea.addColorStop(1, rgb(lerp(top, [2, 5, 12], .7)));
    g.fillStyle = sea; g.fillRect(0, hz, W, H - hz);
    g.save(); g.beginPath(); g.rect(0, hz, W, H - hz); g.clip();
    g.translate(0, hz * 2 + 2); g.scale(1, -1); g.globalAlpha = night ? .32 : .2; city();
    g.restore(); g.globalAlpha = 1;
    for (let i = 0; i < 26; i++) {                       // ripples
      const y = hz + 6 + (i * 37 % (H - hz - 8)), x = (i * 211 + t * 12 * (1 + i % 3)) % (W + 200) - 100;
      g.fillStyle = `rgba(255,255,255,${night ? .05 : .08})`; g.fillRect(x, y, 40 + i % 5 * 12, 1);
    }
    // a dhow crossing the bay, slowly (about four minutes end to end)
    const dx = ((t * 8) % (W + 300)) - 150, dy = hz + 24 + Math.sin(t * 1.3) * 1.2;
    g.fillStyle = night ? '#05080f' : '#2b2420';
    g.beginPath(); g.moveTo(dx - 34, dy); g.lineTo(dx + 38, dy); g.lineTo(dx + 46, dy - 9); g.lineTo(dx - 44, dy - 7); g.closePath(); g.fill();
    g.fillRect(dx - 1, dy - 46, 2.5, 40);
    g.fillStyle = night ? '#0d121d' : '#efe4cf';
    g.beginPath(); g.moveTo(dx + 1, dy - 46); g.lineTo(dx + 34, dy - 10); g.lineTo(dx - 26, dy - 10); g.quadraticCurveTo(dx - 6, dy - 30, dx + 1, dy - 46); g.fill();
    if (night) { g.fillStyle = 'rgba(255,200,110,.9)'; g.beginPath(); g.arc(dx + 30, dy - 10, 1.8, 0, 7); g.fill(); }

    // caption
    const p = nowIn(home.tz, date);
    g.font = "700 24px 'Barlow Condensed'"; g.fillStyle = 'rgba(255,255,255,.85)';
    g.fillText(`${home.name.toUpperCase()} · ${p.hour}:${p.minute}${temp != null ? ` · ${Math.round(temp)}°C` : ''}`, 26, H - 18);
    raf = requestAnimationFrame(frame);
  }

  TB.panel({
    id: 'skyline', title: 'Kuwait skyline', kicker: 'Right now',
    html: '<canvas class="skyline"></canvas>',
    init(e) { el = e; cv = el.querySelector('canvas'); },
    async prepare() {
      W = TB.stage.clientWidth || 1920; H = TB.stage.clientHeight || 300;
      if (!scene || scene.W !== W || scene.H !== H) { scene = buildScene(); scene.W = W; scene.H = H; }
      const info = await TB.json('/info');
      const c = info && info.forecast && info.forecast.current; if (c) temp = c.temperature_2m;
      t0 = performance.now(); cancelAnimationFrame(raf); frame(performance.now()); cancelAnimationFrame(raf);
      return true;
    },
    onShow() { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); },
    onHide() { cancelAnimationFrame(raf); },
  });
})();
