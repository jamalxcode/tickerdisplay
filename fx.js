// Showpiece transitions, added to the five in stage.js:
//   shatter, trivision, glitch, pixels, cube, hyperspace, sweep, mosaic, curtain, fireworks
// Each is async (from, to, panel): reveal `to`, hide `from`; stage.js tidies up both afterwards.
(() => {
  const { stage, tween, sleep, ease } = TB;
  const T = TB.transitions;
  const W = () => stage.clientWidth, H = () => stage.clientHeight;
  const rnd = (a, b) => a + Math.random() * (b - a);

  // an overlay above the panels for the effect's pieces
  function layer(cls = '') {
    const l = document.createElement('div');
    l.className = 'fx-layer ' + cls;
    stage.appendChild(l);
    return l;
  }
  function canvasLayer() {
    const l = layer(), c = document.createElement('canvas'), r = window.devicePixelRatio || 1;
    c.width = W() * r; c.height = H() * r; c.style.width = W() + 'px'; c.style.height = H() + 'px';
    l.appendChild(c);
    const g = c.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0);
    return { l, c, g };
  }

  // a still copy of a panel: canvases copied over, live iframes (TradingView) swapped for a dark strip,
  // and numbers that are counting up shown at their final value
  function snap(el, final = false) {
    const c = el.cloneNode(true);
    c.removeAttribute('id'); c.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
    c.classList.remove('reveal'); c.classList.add('on', 'fx-snap');
    const src = el.querySelectorAll('canvas'), dst = c.querySelectorAll('canvas');
    src.forEach((s, i) => { const d = dst[i]; if (!d || !s.width) return; d.width = s.width; d.height = s.height; try { d.getContext('2d').drawImage(s, 0, 0); } catch (e) {} });
    c.querySelectorAll('iframe').forEach(f => { const ph = document.createElement('div'); ph.className = 'ifr-ph'; f.replaceWith(ph); });
    if (final) c.querySelectorAll('[data-num]').forEach(n => {
      const v = +n.dataset.num, dec = +n.dataset.dec || 0;
      if (isFinite(v)) n.textContent = n.hasAttribute('data-comma') ? TB.money(v, dec) : v.toFixed(dec);
    });
    Object.assign(c.style, { position: 'absolute', left: '0', top: '0', width: W() + 'px', height: H() + 'px', visibility: 'visible', transform: 'none', clipPath: 'none', opacity: '1' });
    return c;
  }

  // ---------- 1. glass shatter ----------
  T.shatter = async (from, to) => {
    const w = W(), h = H(), ix = w * rnd(.35, .65), iy = h * rnd(.35, .6), L = layer();
    to.classList.add('on'); to.style.zIndex = 1;
    const sectors = 9, rings = [0, w * .07, w * .22, w * 1.2], angles = [];
    for (let i = 0; i < sectors; i++) angles.push((i + rnd(-.3, .3)) / sectors * Math.PI * 2);
    const pt = (a, r) => `${(ix + Math.cos(a) * r).toFixed(1)}px ${(iy + Math.sin(a) * r * .55).toFixed(1)}px`;
    const shards = [];
    for (let s = 0; s < sectors; s++) for (let k = 0; k < rings.length - 1; k++) {
      const a0 = angles[s], a1 = angles[(s + 1) % sectors] + (s === sectors - 1 ? Math.PI * 2 : 0), r0 = rings[k] * rnd(.9, 1.1), r1 = rings[k + 1] * rnd(.9, 1.1);
      const poly = k === 0 ? `${ix}px ${iy}px, ${pt(a0, r1)}, ${pt((a0 + a1) / 2, r1)}, ${pt(a1, r1)}` : `${pt(a0, r0)}, ${pt(a0, r1)}, ${pt((a0 + a1) / 2, r1)}, ${pt(a1, r1)}, ${pt(a1, r0)}`;
      const d = document.createElement('div'); d.className = 'fx-shard'; d.style.clipPath = `polygon(${poly})`;
      d.appendChild(snap(from)); L.appendChild(d);
      shards.push({ d, a: (a0 + a1) / 2, k });
    }
    from.style.opacity = 0;
    // the cracks and the flash
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'fx-cracks'); svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    let paths = '';
    angles.forEach(a => { let d = `M${ix} ${iy}`; for (let r = 30; r < w; r += rnd(40, 90)) { const aa = a + rnd(-.05, .05); d += ` L${ix + Math.cos(aa) * r} ${iy + Math.sin(aa) * r * .55}`; } paths += `<path d="${d}"/>`; });
    [1, 2].forEach(k => {      // jagged rings where the glass broke around the impact
      let d = ''; for (let i = 0; i <= 28; i++) { const a = i / 28 * Math.PI * 2, r = rings[k] * rnd(.85, 1.12); d += `${i ? 'L' : 'M'}${ix + Math.cos(a) * r} ${iy + Math.sin(a) * r * .55} `; }
      paths += `<path d="${d}"/>`;
    });
    svg.innerHTML = paths + `<circle class="flash" cx="${ix}" cy="${iy}" r="60"/>`;
    L.appendChild(svg);
    svg.querySelectorAll('path').forEach(p => p.animate([{ strokeDashoffset: 2400 }, { strokeDashoffset: 0 }], { duration: 220, fill: 'both', easing: 'ease-out' }));
    await svg.querySelector('.flash').animate([{ opacity: .9, transform: 'scale(.2)' }, { opacity: 0, transform: 'scale(2.5)' }], { duration: 260, fill: 'both' }).finished;
    svg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'both' });
    await Promise.all(shards.map(({ d, a, k }) => {
      const dist = rnd(80, 260) * (k + 1), dx = Math.cos(a) * dist, dy = Math.sin(a) * dist * .4 + rnd(250, 520);
      return d.animate([{ transform: 'translate(0,0) rotate(0)', opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) rotate(${rnd(-50, 50)}deg) scale(${rnd(.7, .95)})`, opacity: 0 }],
        { duration: rnd(900, 1250), delay: k * 70 + rnd(0, 80), easing: 'cubic-bezier(.45,0,.9,.6)', fill: 'both' }).finished;
    }));
    L.remove();
  };

  // ---------- 2. stadium tri-vision ----------
  T.trivision = async (from, to) => {
    const w = W(), h = H(), n = 18, sw = w / n, L = layer('fx-3d');
    const fromSnap = snap(from), toSnap = snap(to, true);
    const slats = [];
    for (let i = 0; i < n; i++) {
      const s = document.createElement('div'); s.className = 'fx-slat';
      Object.assign(s.style, { left: i * sw + 'px', width: Math.ceil(sw) + 1 + 'px', transform: `translateZ(${-sw / 2}px)` });
      [[fromSnap, `translateZ(${sw / 2}px)`], [toSnap, `rotateY(90deg) translateZ(${sw / 2}px)`]].forEach(([src, tf]) => {
        const f = document.createElement('div'); f.className = 'fx-face'; f.style.transform = tf;
        const c = src.cloneNode(true); c.style.left = -i * sw + 'px';
        // canvases don't survive cloneNode: copy their pixels again
        const a = src.querySelectorAll('canvas'), b = c.querySelectorAll('canvas');
        a.forEach((x, j) => { if (b[j] && x.width) { b[j].width = x.width; b[j].height = x.height; b[j].getContext('2d').drawImage(x, 0, 0); } });
        f.appendChild(c); f.appendChild(Object.assign(document.createElement('i'), { className: 'shade' }));
        s.appendChild(f);
      });
      L.appendChild(s); slats.push(s);
    }
    from.style.opacity = 0;
    await Promise.all(slats.map((s, i) => {
      const [fa, fb] = s.querySelectorAll('.shade');
      const o = { duration: 760, delay: i * 42, fill: 'both', easing: 'cubic-bezier(.55,-0.15,.35,1.25)' };
      fa.animate([{ opacity: 0 }, { opacity: .7 }], o); fb.animate([{ opacity: .7 }, { opacity: 0 }], o);
      return s.animate([{ transform: `translateZ(${-sw / 2}px) rotateY(0)` }, { transform: `translateZ(${-sw / 2}px) rotateY(-90deg)` }], o).finished;
    }));
    to.classList.add('on'); to.style.zIndex = 2;
    L.remove();
  };

  // ---------- 3. glitch burst ----------
  T.glitch = async (from, to) => {
    const w = W(), h = H(), L = layer();
    const nc = document.createElement('canvas'); nc.width = 240; nc.height = 40; nc.className = 'fx-noise'; L.appendChild(nc);
    const ng = nc.getContext('2d'), img = ng.createImageData(240, 40);
    const tears = Array.from({ length: 5 }, () => { const d = document.createElement('div'); d.className = 'fx-tear'; L.appendChild(d); return d; });
    const flash = document.createElement('div'); flash.className = 'fx-flash'; L.appendChild(flash);
    let swapped = false;
    await tween(760, t => {
      const amp = t < .5 ? t * 2 : (1 - t) * 2;                  // builds to the cut, then settles
      if (!swapped && t >= .5) { swapped = true; to.classList.add('on'); to.style.zIndex = 2; from.style.opacity = 0; }
      const el = swapped ? to : from, k = (2 + Math.random() * 10) * amp;
      el.style.transform = `translate(${rnd(-24, 24) * amp}px, ${rnd(-4, 4) * amp}px) skewX(${rnd(-6, 6) * amp}deg)`;
      el.style.filter = `drop-shadow(${k}px 0 0 rgba(255,0,70,.85)) drop-shadow(${-k}px 0 0 rgba(0,235,255,.85)) contrast(${1 + amp}) saturate(${1 + amp * 2})`;
      for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
      ng.putImageData(img, 0, 0);
      nc.style.opacity = (.12 + .5 * amp * amp).toFixed(2);
      tears.forEach(d => {
        const on = Math.random() < .7 * amp;
        Object.assign(d.style, { display: on ? 'block' : 'none', top: rnd(0, h) + 'px', height: rnd(4, 40) + 'px', transform: `translateX(${rnd(-80, 80)}px)` });
      });
      flash.style.opacity = Math.abs(t - .5) < .04 ? .85 : 0;
    }, x => x);
    to.style.transform = to.style.filter = from.style.filter = from.style.transform = '';
    L.remove();
  };

  // ---------- 4. pixel storm ----------
  T.pixels = async (from, to) => {
    const w = W(), h = H(), step = 9, { l, g } = canvasLayer();
    const PAL = ['#2f7bff', '#5fe1ff', '#e8edf4', '#ffd84d', '#1d4f9c', '#7aa7ff'];
    const ps = [];
    for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step)
      ps.push({ x, y, c: Math.random() < .3 ? PAL[Math.floor(Math.random() * PAL.length)] : '#173158', d: x / w * 420 + rnd(0, 180), vx: rnd(1.1, 2.6), vy: rnd(-.35, .35), ph: rnd(0, 6) });
    let swapped = false;
    await tween(1500, (t, ms) => {
      const now = t * 1500;
      g.clearRect(0, 0, w, h);
      const cover = Math.min(1, now / 260);                       // the panel turns into LED tiles…
      if (!swapped && cover >= 1) { swapped = true; to.classList.add('on'); from.style.opacity = 0; }
      for (const p of ps) {
        const dt = Math.max(0, now - 260 - p.d);                  // …then the wind takes them, left to right
        const x = p.x + p.vx * dt + .0009 * dt * dt, y = p.y + p.vy * dt + Math.sin(dt / 90 + p.ph) * dt * .03;
        const s = step * (dt ? Math.max(.15, 1 - dt / 700) : 1);
        if (x > w || s <= .2) continue;
        g.globalAlpha = cover * (dt ? Math.max(0, 1 - dt / 900) : 1);
        g.fillStyle = '#05070b'; g.fillRect(x, y, s, s);
        g.fillStyle = p.c; g.fillRect(x + s * .2, y + s * .2, s * .6, s * .6);
      }
      g.globalAlpha = 1;
    }, x => x);
    l.remove();
  };

  // ---------- 5. 3D cube ----------
  T.cube = async (from, to) => {
    const h = H();
    stage.style.perspective = '1500px';
    to.classList.add('on'); to.style.zIndex = 2;
    const face = (el, a, light) => { el.style.transform = `translateZ(${-h / 2}px) rotateX(${a}deg) translateZ(${h / 2}px)`; el.style.filter = `brightness(${light})`; };
    face(to, -90, .3);
    await tween(1050, t => {
      const pull = Math.sin(t * Math.PI) * 90;                    // the cube backs off a little as it turns
      face(from, t * 90, 1 - t * .7); face(to, (t - 1) * 90, .3 + t * .7);
      from.style.transform = `translateZ(${-pull}px) ` + from.style.transform; to.style.transform = `translateZ(${-pull}px) ` + to.style.transform;
    }, t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    stage.style.perspective = ''; from.style.filter = to.style.filter = '';
  };

  // ---------- 6. hyperspace ----------
  T.hyperspace = async (from, to) => {
    const w = W(), h = H(), cx = w / 2, cy = h / 2, { l, g } = canvasLayer();
    const stars = Array.from({ length: 420 }, () => ({ a: rnd(0, Math.PI * 2), d: rnd(.02, 1), s: rnd(.6, 1.4) }));
    let swapped = false;
    await tween(1500, t => {
      const v = Math.pow(Math.sin(t * Math.PI), 2);               // speed: up to light speed and back
      g.clearRect(0, 0, w, h);
      g.fillStyle = `rgba(2,4,10,${.92 * Math.min(1, Math.sin(t * Math.PI) * 1.6)})`; g.fillRect(0, 0, w, h);
      g.lineCap = 'round';
      for (const s of stars) {
        s.d += (.004 + v * .05) * s.s; if (s.d > 1.15) s.d = rnd(.02, .15);
        const x = cx + Math.cos(s.a) * s.d * w * .62, y = cy + Math.sin(s.a) * s.d * h * .9;
        const len = (.01 + v * .28) * s.d, x0 = cx + Math.cos(s.a) * (s.d - len) * w * .62, y0 = cy + Math.sin(s.a) * (s.d - len) * h * .9;
        g.strokeStyle = `rgba(${200 + 55 * s.s | 0},${220 + 35 * s.s | 0},255,${.35 + .65 * s.d})`; g.lineWidth = .6 + s.d * 2;
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x, y); g.stroke();
      }
      if (t < .5) { from.style.transform = `scale(${1 - t * 1.5})`; from.style.opacity = 1 - t * 2; from.style.filter = `blur(${t * 12}px)`; }
      else {
        if (!swapped) { swapped = true; from.style.opacity = 0; to.classList.add('on'); to.style.zIndex = 1; }
        const u = (t - .5) * 2; to.style.transform = `scale(${2.4 - 1.4 * ease.out(u)})`; to.style.opacity = Math.min(1, u * 1.6); to.style.filter = `blur(${(1 - u) * 10}px)`;
      }
      if (Math.abs(t - .5) < .03) { g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(0, 0, w, h); }
    }, x => x);
    from.style.filter = to.style.filter = '';
    l.remove();
  };

  // ---------- 7. light sweep ----------
  T.sweep = async (from, to, p) => {
    const w = W(), h = H(), skew = h * .35, L = layer('fx-sweep');
    L.innerHTML = `<div class="band"></div><div class="flare"></div><div class="flare f2"></div><div class="flare f3"></div>`;
    const band = L.querySelector('.band'), flares = L.querySelectorAll('.flare');
    to.classList.add('on'); to.style.zIndex = 2; to.style.clipPath = 'polygon(0 0, 0 0, 0 100%, 0 100%)';
    await tween(1150, t => {
      const x = -300 + t * (w + 600);
      band.style.transform = `translateX(${x}px) skewX(-18deg)`;
      const rx = Math.max(0, x + 40);
      to.style.clipPath = `polygon(0 0, ${rx + skew}px 0, ${rx}px 100%, 0 100%)`;
      flares.forEach((f, i) => { f.style.transform = `translate(${x + 60 - (i * (x - w / 2) * .35)}px, ${h / 2 - 50 + i * 18}px) scale(${1 - i * .3})`; });
    }, ease.inOut);
    L.remove();
  };

  // ---------- 8. mosaic card stunt ----------
  T.mosaic = async (from, to, p) => {
    const w = W(), h = H(), cols = 96, rows = 16, tw = w / cols, th = h / rows, { l, g } = canvasLayer();
    // the next panel's name, as a bitmap one tile per pixel
    const title = (p.title || p.id).toUpperCase();
    const tc = document.createElement('canvas'); tc.width = cols; tc.height = rows;
    const tg = tc.getContext('2d');
    let fs = 12; tg.font = `700 ${fs}px 'Barlow Condensed', sans-serif`;
    while (tg.measureText(title).width > cols - 6 && fs > 7) { fs--; tg.font = `700 ${fs}px 'Barlow Condensed', sans-serif`; }
    tg.fillStyle = '#fff'; tg.textAlign = 'center'; tg.textBaseline = 'middle'; tg.fillText(title, cols / 2, rows / 2 + 1);
    const px = tg.getImageData(0, 0, cols, rows).data;
    const tiles = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const on = px[(r * cols + c) * 4 + 3] > 110, edge = r === 0 || r === rows - 1;
      tiles.push({ c, r, col: on ? '#ffd84d' : edge ? '#e5243b' : ((c + r) % 2 ? '#123a7a' : '#0f3270'), d: (c + r * 2.2) * 9 + rnd(0, 40) });
    }
    const flipIn = 280, wave = (cols + rows * 2.2) * 9 + 40;
    let swapped = false;
    const total = wave + flipIn + 700 + wave + flipIn;
    await tween(total, t => {
      const now = t * total, outStart = wave + flipIn + 700;
      if (!swapped && now > wave + flipIn) { swapped = true; to.classList.add('on'); from.style.opacity = 0; }
      g.clearRect(0, 0, w, h);
      for (const tl of tiles) {
        const a = Math.min(1, Math.max(0, (now - tl.d) / flipIn)), b = Math.min(1, Math.max(0, (now - outStart - tl.d) / flipIn));
        const sy = b > 0 ? Math.abs(Math.cos(b * Math.PI / 2)) : Math.sin(a * Math.PI / 2);
        if (sy <= .02) continue;
        const shimmer = now > wave && now < outStart && Math.random() < .015 ? 1.35 : 1;
        g.fillStyle = tl.col; g.globalAlpha = Math.min(1, .55 + .45 * sy) * (shimmer > 1 ? 1 : .96);
        const y = tl.r * th + th * (1 - sy) / 2;
        g.fillRect(tl.c * tw + .5, y + .5, tw - 1, th * sy - 1);
      }
      g.globalAlpha = 1;
    }, x => x);
    l.remove();
  };

  // ---------- 9. curtain call ----------
  T.curtain = async (from, to, p) => {
    const L = layer('fx-curtain');
    L.innerHTML = `<div class="cl"></div><div class="cr"></div><div class="val"></div><div class="spot"></div>
      <div class="ct"><small>${TB.esc(p.kicker || 'Now showing')}</small>${TB.esc(p.title || p.id)}</div>`;
    const [cl, cr] = L.querySelectorAll('.cl, .cr'), ct = L.querySelector('.ct'), spot = L.querySelector('.spot');
    const close = { duration: 720, fill: 'both', easing: 'cubic-bezier(.2,.8,.25,1.08)' };
    await Promise.all([
      cl.animate([{ transform: 'translateX(-102%) scaleX(.7)' }, { transform: 'translateX(0) scaleX(1)' }], close).finished,
      cr.animate([{ transform: 'translateX(102%) scaleX(.7)' }, { transform: 'translateX(0) scaleX(1)' }], close).finished,
    ]);
    to.classList.add('on'); from.style.opacity = 0;
    spot.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, fill: 'both' });
    await ct.animate([{ opacity: 0, transform: 'translate(-50%,-50%) scale(.85)', letterSpacing: '.02em' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', letterSpacing: '.08em' }],
      { duration: 420, fill: 'both', easing: 'ease-out' }).finished;
    await sleep(520);
    ct.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'both' }); spot.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'both' });
    const open = { duration: 900, fill: 'both', easing: 'cubic-bezier(.6,0,.3,1)' };
    await Promise.all([
      cl.animate([{ transform: 'translateX(0) scaleX(1)' }, { transform: 'translateX(-102%) scaleX(.6)' }], open).finished,
      cr.animate([{ transform: 'translateX(0) scaleX(1)' }, { transform: 'translateX(102%) scaleX(.6)' }], open).finished,
    ]);
    L.remove();
  };

  // ---------- 10. fireworks ----------
  T.fireworks = async (from, to) => {
    const w = W(), h = H(), { l, g } = canvasLayer();
    const COLORS = ['#ffd84d', '#ffffff', '#22c55e', '#e5243b', '#5fe1ff', '#ff8ad8', '#ffa94d'];   // Kuwait's green, white, red among them
    const rockets = [0, 220, 460, 700, 950].map((d, i) => ({ d, x: w * (.15 + .7 * ((i * .37 + rnd(0, .2)) % 1)), ty: h * rnd(.18, .42), burst: false, col: COLORS[i % COLORS.length] }));
    const sparks = [];
    let swapped = false;
    const total = 2600;
    await tween(total, t => {
      const now = t * total, dark = now < 400 ? now / 400 : now < 1500 ? 1 : Math.max(0, 1 - (now - 1500) / 900);
      if (!swapped && now > 1000) { swapped = true; to.classList.add('on'); from.style.opacity = 0; }
      g.clearRect(0, 0, w, h);
      g.fillStyle = `rgba(2,3,8,${.8 * dark})`; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'lighter';
      for (const r of rockets) {
        const u = (now - r.d) / 520; if (u < 0) continue;
        if (u < 1) {
          const y = h + 10 - (h + 10 - r.ty) * ease.out(u);
          g.strokeStyle = 'rgba(255,220,150,.9)'; g.lineWidth = 2; g.beginPath(); g.moveTo(r.x, y); g.lineTo(r.x + rnd(-1, 1), y + 26); g.stroke();
        } else if (!r.burst) {
          r.burst = true;
          const n = 110, alt = COLORS[(COLORS.indexOf(r.col) + 2) % COLORS.length];
          for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + rnd(-.05, .05), sp = rnd(3.4, 7.5); sparks.push({ x: r.x, y: r.ty, vx: Math.cos(a) * sp * 1.5, vy: Math.sin(a) * sp, life: 1, col: i % 3 ? r.col : alt, trail: [] }); }
          sparks.push({ x: r.x, y: r.ty, vx: 0, vy: 0, life: 1, col: '#fff', big: true, trail: [] });
        }
      }
      for (const s of sparks) {
        if (s.life <= 0) continue;
        s.trail.push([s.x, s.y]); if (s.trail.length > 6) s.trail.shift();
        s.x += s.vx; s.y += s.vy; s.vx *= .965; s.vy = s.vy * .965 + .06; s.life -= s.big ? .06 : .011;
        g.globalAlpha = Math.max(0, s.life);
        if (s.big) { const gr = g.createRadialGradient(s.x, s.y, 0, s.x, s.y, 120); gr.addColorStop(0, 'rgba(255,255,230,.8)'); gr.addColorStop(1, 'rgba(255,255,230,0)'); g.fillStyle = gr; g.fillRect(s.x - 120, s.y - 120, 240, 240); continue; }
        g.strokeStyle = s.col; g.lineWidth = 2.2; g.beginPath(); s.trail.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.lineTo(s.x, s.y); g.stroke();
      }
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    }, x => x);
    l.remove();
  };
})();
