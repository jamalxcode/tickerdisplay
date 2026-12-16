// The rotating middle of the bar: runs the panel rotation, the transitions between
// panels (wipe, flap, push, roll, fade), the count-up reveal, and the breaking takeover.
// Panels live in panels/<id>.js and register themselves with TB.panel({...}).
(() => {
  const { cfg, stage } = TB;
  const W = () => stage.clientWidth, H = () => stage.clientHeight;
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // ---------- shared helpers for panels ----------
  TB.esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  TB.json = async url => { try { const r = await fetch(url, { cache: 'no-store' }); return r.ok ? await r.json() : null; } catch (e) { return null; } };
  TB.nowIn = (tz, d = new Date()) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short', hourCycle: 'h23' })
    .formatToParts(d).map(x => [x.type, x.value]));
  TB.loc = cfg.location || { name: '', tz: Intl.DateTimeFormat().resolvedOptions().timeZone };
  TB.rtl = s => /[؀-ۿ]/.test(s || '');
  TB.money = (v, d = 2) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  // "num" span that counts up on reveal: TB.num(16) → <span data-num="16">16</span>
  TB.num = (v, dec = 0, comma = false) => `<span data-num="${v}" data-dec="${dec}"${comma ? ' data-comma' : ''}>${comma ? TB.money(+v, dec) : (+v).toFixed(dec)}</span>`;

  const ease = {
    inOut: t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
    out: t => 1 - Math.pow(1 - t, 3),
    in: t => t * t * t,
  };
  const tween = (ms, fn, e = ease.inOut) => new Promise(done => {
    const t0 = performance.now();
    const step = now => { const p = Math.min(1, (now - t0) / ms); fn(e(p)); p < 1 ? requestAnimationFrame(step) : done(); };
    requestAnimationFrame(step);
  });

  // numbers count up from 0 (or data-from) as a panel is revealed; cells pop in one by one
  TB.countUp = root => {
    root.querySelectorAll('[data-num]').forEach(el => {
      const to = +el.dataset.num, dec = +el.dataset.dec || 0, from = +(el.dataset.from || 0);
      if (!isFinite(to)) return;
      const fmt = v => el.hasAttribute('data-comma') ? TB.money(v, dec) : v.toFixed(dec);
      tween(1600, p => el.textContent = fmt(from + (to - from) * p), ease.out);
    });
    root.classList.remove('reveal'); root.offsetWidth; root.classList.add('reveal');
    setTimeout(() => root.classList.remove('reveal'), 3500);
  };

  // ---------- panels ----------
  const panels = { markets: { id: 'markets', title: 'Markets', kicker: 'Prices', el: document.getElementById('rows') } };
  TB.panel = p => {
    const el = document.createElement('div');
    el.className = 'slide'; el.dataset.mode = p.id;
    el.innerHTML = p.html || '';
    stage.insertBefore(el, progress);
    p.el = el;
    panels[p.id] = p;
    // init may be async (a map to load): the rotation waits for it before asking the panel
    p.ready = Promise.resolve(p.init && p.init(el)).catch(e => console.error(p.id, e));
  };

  const progress = document.createElement('div');
  progress.className = 'progress';
  stage.appendChild(progress);

  // the newsroom wipe bar
  const wipeBar = document.createElement('div');
  wipeBar.className = 'wipe-bar';
  wipeBar.innerHTML = '<div class="k"></div><div class="t"></div><div class="s"></div>';
  stage.appendChild(wipeBar);

  // ---------- transitions ----------
  const reset = el => { el.style.transform = el.style.clipPath = el.style.opacity = el.style.zIndex = el.style.filter = ''; };
  const TRANSITIONS = {
    async wipe(from, to, p) {
      const bw = 560, w = W();
      wipeBar.querySelector('.k').textContent = p.kicker || 'Up next';
      wipeBar.querySelector('.t').textContent = p.title || p.id;
      wipeBar.querySelector('.s').textContent = (typeof p.sub === 'function' ? p.sub() : p.sub) || '';
      wipeBar.style.display = 'flex';
      to.style.zIndex = 2; to.style.clipPath = `inset(0 ${w}px 0 0)`; to.classList.add('on');
      await tween(1300, t => {
        const x = -bw + t * (w + bw);                       // bar's left edge
        wipeBar.style.transform = `translateX(${x}px)`;
        to.style.clipPath = `inset(0 ${Math.max(0, Math.min(w, w - (x + bw / 2)))}px 0 0)`;  // revealed behind the bar
      }, t => t < .5 ? 2 * t * t * (1.35 - .7 * t) : ease.inOut(t));   // linger a beat mid-screen
      wipeBar.style.display = 'none';
    },
    async push(from, to) {
      const w = W(); to.style.transform = `translateX(${w}px)`; to.classList.add('on');
      await tween(900, t => { from.style.transform = `translateX(${-t * w}px)`; to.style.transform = `translateX(${(1 - t) * w}px)`; });
    },
    async roll(from, to) {
      const h = H(); to.style.transform = `translateY(${h}px)`; to.classList.add('on');
      await tween(800, t => { from.style.transform = `translateY(${-t * h}px)`; to.style.transform = `translateY(${(1 - t) * h}px)`; });
    },
    async fade(from, to) {
      to.style.zIndex = 2; to.style.opacity = 0; to.classList.add('on');
      await tween(700, t => to.style.opacity = t);
    },
    // split-flap board: tiles flip down over the old panel, then flip away to show the new one
    async flap(from, to, p) {
      const cols = 24, rows = 3, w = W(), h = H();
      const board = document.createElement('div');
      board.className = 'flap-board';
      const title = (p.title || p.id).toUpperCase();
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const t = document.createElement('div');
        t.className = 'flap';
        Object.assign(t.style, { left: c * w / cols + 'px', top: r * h / rows + 'px', width: w / cols + 'px', height: h / rows + 'px' });
        // the middle row spells the next panel's name, one letter per tile
        const start = Math.floor((cols - title.length) / 2);
        if (r === 1 && c >= start && c < start + title.length) t.textContent = title[c - start];
        board.appendChild(t);
      }
      stage.appendChild(board);
      const tiles = [...board.children];
      const delay = i => (i % cols) * 28 + Math.floor(i / cols) * 60;
      await Promise.all(tiles.map((t, i) => t.animate([{ transform: 'rotateX(90deg)' }, { transform: 'rotateX(0)' }],
        { duration: 260, delay: delay(i), fill: 'both', easing: 'cubic-bezier(.3,1.4,.6,1)' }).finished));
      to.classList.add('on'); from.classList.remove('on');
      await sleep(700);
      await Promise.all(tiles.map((t, i) => t.animate([{ transform: 'rotateX(0)' }, { transform: 'rotateX(-90deg)' }],
        { duration: 240, delay: delay(i), fill: 'both', easing: 'ease-in' }).finished));
      board.remove();
    },
  };

  // shared with fx.js, which adds the showpiece transitions
  Object.assign(TB, { transitions: TRANSITIONS, tween, sleep, ease });

  // ---------- rotation ----------
  const pin = new URLSearchParams(location.search).get('mode');
  const forced = new URLSearchParams(location.search).get('transition');
  let modes = (cfg.modes && cfg.modes.length ? cfg.modes : [{ id: 'markets', seconds: 60 }]);
  // visitor mode: private panels never join the rotation (the server also refuses their data)
  const visitorOK = id => !cfg.visitor_mode || ((cfg.visitor_panels || []).includes(id) && !(cfg.private_panels || []).includes(id));
  modes = modes.filter(m => visitorOK(m.id));
  if (pin && visitorOK(pin)) modes = [{ id: pin, seconds: 0 }];
  let idx = 0, current = 'markets', busy = false, nextAt = Infinity, startedAt = 0, pausedAt = 0;
  let lastHour = new Date().getHours();
  TB.current = () => current;
  TB.next = () => advance();      // switch now (handy for trying transitions: ?transition=cube, then TB.next())
  // transition styles: one (`transition`) or several (`transitions`), taken in turn or shuffled
  let styles = null, styleIdx = -1, lastStyle = '';
  function nextStyle() {
    if (!styles) {   // worked out on first use, once fx.js has added its transitions
      styles = (Array.isArray(cfg.transitions) && cfg.transitions.length ? cfg.transitions : [cfg.transition || 'wipe']).filter(s => TRANSITIONS[s]);
      if (!styles.length) styles.push('wipe');
    }
    if (cfg.transition_shuffle && styles.length > 1) {
      let s; do { s = styles[Math.floor(Math.random() * styles.length)]; } while (s === lastStyle);
      return (lastStyle = s);
    }
    return (lastStyle = styles[styleIdx = (styleIdx + 1) % styles.length]);
  }

  async function available(p) {
    if (!p) return false;
    if (p.ready) await Promise.race([p.ready, sleep(8000)]);
    if (!p.prepare) return true;
    try { return await Promise.race([p.prepare(p.el), sleep(4000).then(() => !!p.el.textContent.trim())]) !== false; }
    catch (e) { console.error(p.id, e); return false; }
  }

  async function advance(first = false) {
    if (busy) return;
    busy = true;
    try {
      // find the next panel that has something to show (music only while playing, etc.)
      let next = null;
      for (let n = 0; n < modes.length; n++) {
        const i = (idx + (first ? 0 : 1) + n) % modes.length, p = panels[modes[i].id];
        if (await available(p)) { next = p; idx = i; break; }
      }
      if (!next) next = panels.markets, idx = 0;
      const from = panels[current], to = next;
      if (to !== from) {
        let style = forced || nextStyle();
        const hour = new Date().getHours();
        if (!forced && cfg.hourly_flap !== false && hour !== lastHour) style = 'flap';
        if (!forced && TB.festive && to.id === 'countdown' && TRANSITIONS.fireworks) style = 'fireworks';   // Eid, National Day, New Year
        lastHour = hour;
        try { to.onShow && to.onShow(to.el); TB.countUp(to.el); } catch (e) { console.error(to.id, 'show', e); }        // numbers count and cells pop in while the panel is being revealed
        if (first) { Object.values(panels).forEach(p => p.el.classList.toggle('on', p === to)); }
        else {
          // a transition that fails or never finishes (e.g. animation frames paused) must not stop the rotation
          try { await Promise.race([(TRANSITIONS[style] || TRANSITIONS.wipe)(from.el, to.el, to), sleep(9000)]); }
          catch (e) { console.error('transition', style, e); }
          stage.querySelectorAll('.fx-layer, .flap-board').forEach(n => n.remove());
          wipeBar.style.display = 'none';
          stage.style.perspective = '';
        }
        from.el.classList.remove('on'); reset(from.el); reset(to.el); to.el.classList.add('on');
        try { from.onHide && from.onHide(from.el); } catch (e) { console.error(from.id, 'hide', e); }
        current = to.id;
      }
      const secs = modes[idx].seconds;
      startedAt = Date.now();
      nextAt = modes.length > 1 && secs > 0 ? startedAt + secs * 1000 : Infinity;
    } finally { busy = false; }
  }

  // heartbeat: tells Tickerbar this bar's rotation is alive; if it stops, the app reloads the page
  let lastTick = Date.now();
  setInterval(() => { if (Date.now() - lastTick < 10000) fetch('/alive', { cache: 'no-store' }).catch(() => {}); }, 20000);

  // the progress line and the switch, checked 5x a second (paused during a takeover)
  setInterval(() => {
    lastTick = Date.now();
    if (breakingUp) return;
    const p = nextAt === Infinity ? 0 : Math.min(1, (Date.now() - startedAt) / (nextAt - startedAt));
    progress.style.width = (p * 100).toFixed(2) + '%';
    if (Date.now() >= nextAt) advance();
    const cp = panels[current];
    if (cp && cp.tick) try { cp.tick(cp.el); } catch (e) { console.error(cp.id, 'tick', e); }
  }, 200);

  // ---------- breaking takeover ----------
  const B = Object.assign({ seconds: 15, news_region: 'KUWAIT', news_minutes: 10, btc_move_pct: 2, prayer_minutes: 10, aqi: 150, meeting_minutes: 5 }, cfg.breaking || {});
  TB.breaking = B;
  const brk = document.createElement('div');
  brk.className = 'breaking';
  brk.innerHTML = '<div class="tag"><span class="dot"></span><b></b><small></small></div><div class="body"><div class="kicker"></div><div class="head"></div><div class="meta"></div><div class="hold"><i></i></div></div>';
  stage.appendChild(brk);
  const queue = [];
  let breakingUp = false;
  const seen = JSON.parse(localStorage.getItem('tb-alerts') || '{}');
  for (const [k, t] of Object.entries(seen)) if (Date.now() - t > 3 * 86400e3) delete seen[k];

  // TB.alert({ key, tag, tag2, color, kicker, head, meta }) — each key is shown once
  TB.alert = a => {
    if (a.key && seen[a.key]) return;
    if (a.key) { seen[a.key] = Date.now(); localStorage.setItem('tb-alerts', JSON.stringify(seen)); }
    queue.push(a);
    if (!breakingUp) runBreaking();
  };

  async function runBreaking() {
    while (busy) await sleep(100);         // let a running transition finish
    breakingUp = true; pausedAt = Date.now();
    while (queue.length) {
      const a = queue.shift();
      brk.style.setProperty('--tag', a.color || 'var(--red)');
      brk.querySelector('.tag b').textContent = a.tag || 'BREAKING';
      brk.querySelector('.tag small').textContent = a.tag2 || '';
      brk.querySelector('.kicker').textContent = a.kicker || '';
      const head = brk.querySelector('.head');
      head.textContent = a.head || '';
      head.dir = TB.rtl(a.head) ? 'rtl' : 'ltr';
      head.classList.toggle('ar', TB.rtl(a.head));
      brk.querySelector('.meta').textContent = a.meta || '';
      const hold = brk.querySelector('.hold i');
      brk.style.display = 'flex';
      await brk.animate([{ transform: 'translateX(-105%)' }, { transform: 'translateX(2%)', offset: .75 }, { transform: 'translateX(0)' }],
        { duration: 520, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'both' }).finished;
      brk.classList.add('flash'); setTimeout(() => brk.classList.remove('flash'), 600);
      const secs = a.seconds || B.seconds;
      await hold.animate([{ width: '100%' }, { width: '0%' }], { duration: secs * 1000, fill: 'both' }).finished;
      await brk.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(105%)' }], { duration: 420, easing: 'ease-in', fill: 'both' }).finished;
      brk.style.display = 'none';
    }
    // resume the rotation where it left off
    const paused = Date.now() - pausedAt;
    if (nextAt !== Infinity) { nextAt += paused; startedAt += paused; }
    breakingUp = false;
  }

  // breaking: fresh headlines from the chosen news tier
  if (B.news_minutes > 0) TB.hooks.news.push(items => {
    const now = Date.now() / 1000;
    items.filter(it => (it.region || '').toUpperCase() === B.news_region.toUpperCase() && it.ts && now - it.ts < B.news_minutes * 60)
      .slice(0, 3).forEach(it => TB.alert({
        key: 'news:' + it.title, tag: 'BREAKING', tag2: it.region, color: 'var(--red)',
        kicker: `${it.source} · ${Math.max(1, Math.round((now - it.ts) / 60))} min ago`, head: it.title,
      }));
  });

  // breaking: BTC moves more than N% within an hour (compared with the 15-min candles)
  if (B.btc_move_pct > 0) {
    let candles = [], lastCheck = 0;
    const loadCandles = async () => { const d = await TB.json('/btc'); if (d && d.candles) candles = d.candles; };
    loadCandles(); setInterval(loadCandles, 120000);
    TB.hooks.btc.push(price => {
      if (Date.now() - lastCheck < 30000 || !candles.length) return;
      lastCheck = Date.now();
      const hourAgo = Date.now() - 3600e3;
      const c = candles.find(k => k[0] <= hourAgo && hourAgo < k[0] + 900e3);
      if (!c) return;
      const ref = c[4], pct = (price / ref - 1) * 100;
      if (Math.abs(pct) < B.btc_move_pct) return;
      const up = pct > 0, bucket = Math.floor(Date.now() / 3600e3);
      TB.alert({
        key: 'btc:' + bucket, tag: up ? 'RALLY' : 'SELL-OFF', tag2: 'BITCOIN', color: up ? '#16a34a' : 'var(--red)',
        kicker: 'Bitcoin · last 60 minutes',
        head: `BTC ${up ? '▲ up' : '▼ down'} ${Math.abs(pct).toFixed(1)}% in an hour — now $${TB.money(price, 0)}`,
        meta: `An hour ago: $${TB.money(ref, 0)} · move of ${up ? '+' : '−'}$${TB.money(Math.abs(price - ref), 0)}`,
      });
    });
  }

  // ---------- load the panels, then start ----------
  // ---------- which bar this is (several bars on one Mac) ----------
  const bar = cfg.bar, BAR_COLORS = ['#e5243b', '#2f7bff', '#22c55e', '#ffb020', '#a855f7', '#14b8a6'];
  const barColor = () => BAR_COLORS[(((bar && bar.num) || 1) - 1) % BAR_COLORS.length];
  if (bar) {   // the corner icon: 🔒 your bar, 👁 a visitor bar
    const b = document.createElement('div');
    b.className = 'barbadge ' + (bar.visitor ? 'vis' : 'mine');
    b.innerHTML = `<i>${bar.visitor ? '👁' : '🔒'}</i>` + (bar.several ? `<b style="background:${barColor()}">${bar.num}</b>` : '');
    document.querySelector('.status').appendChild(b);
  }
  // Identify Bars: the number, name and role across the whole bar for a few seconds (0 takes it away)
  let idTimer;
  TB.identify = seconds => {
    document.querySelectorAll('.identify').forEach(e => e.remove());
    clearTimeout(idTimer);
    if (!bar || !seconds) return;
    const role = bar.meeting ? '👁 Visitors — a meeting with guests is on' : bar.visitor ? '👁 For visitors — private info hidden'
      : bar.role === 'off' ? 'Not used' : '🔒 For you — everything shown';
    const o = document.createElement('div');
    o.className = 'identify';
    o.style.setProperty('--bc', barColor());
    o.innerHTML = `<div class="num">${bar.num}</div><div class="txt"><div class="nm">${TB.esc(bar.name)}</div><div class="rl">${role}</div></div>`;
    document.body.appendChild(o);
    idTimer = setTimeout(() => o.remove(), seconds * 1000);
  };

  (async () => {
    const ids = [...new Set(modes.map(m => m.id))].filter(id => id !== 'markets');
    if (!ids.includes('today') && (B.prayer_minutes > 0 || B.aqi > 0)) ids.push('today');   // its alerts still run
    await TB.load('fx.js').catch(() => console.warn('no fx.js'));
    if (ids.some(id => ['earth', 'quakes', 'sky', 'skyline', 'countdown'].includes(id))) await TB.load('panels/geo.js');
    await Promise.all(ids.map(id => TB.load(`panels/${id}.js`).catch(() => console.warn('no panel', id))));
    modes = modes.filter(m => panels[m.id]);
    if (!modes.length) modes = [{ id: 'markets', seconds: 0 }];
    await advance(true);
    // ?breaking=test shows a sample takeover
    const q = new URLSearchParams(location.search);
    if (q.get('breaking') === 'test') {
      q.delete('breaking'); history.replaceState(null, '', '?' + q);   // shown once, not again on every reload
      setTimeout(() => TB.alert({
        tag: 'BREAKING', tag2: 'KUWAIT', kicker: 'Test · just now', head: 'This is what a breaking headline looks like on the bar',
      }), 3000);
    }
  })();
})();
