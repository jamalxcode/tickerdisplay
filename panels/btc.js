// Bitcoin: 24 hours of 15-minute candles across the bar, with the live price.
(() => {
  const { money, num } = TB;
  let el, data = null, live = 0, lastDraw = 0;

  TB.hooks.btc.push(p => {
    const prev = live; live = p;
    if (TB.current() !== 'btc') return;
    const px = el.querySelector('.btc-px');
    px.textContent = '$' + money(p);
    if (prev && p !== prev) { px.style.transition = 'none'; px.style.color = p > prev ? 'var(--green)' : 'var(--red)';
      requestAnimationFrame(() => { px.style.transition = ''; px.style.color = ''; }); }
    if (Date.now() - lastDraw > 1000) draw();
  });

  function draw() {
    if (!data) return;
    lastDraw = Date.now();
    const cv = el.querySelector('canvas'), dpr = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
    cv.width = w * dpr; cv.height = h * dpr;
    const g = cv.getContext('2d'); g.scale(dpr, dpr);
    const cs = data.candles.map(c => c.slice());
    if (live && cs.length) { const l = cs[cs.length - 1]; l[4] = live; l[2] = Math.max(l[2], live); l[3] = Math.min(l[3], live); }
    const padL = 20, padR = 120, padT = 22, padB = 34;
    const hi = Math.max(...cs.map(c => c[2])), lo = Math.min(...cs.map(c => c[3]));
    const span = (hi - lo) || 1, y = v => padT + (hi - v) / span * (h - padT - padB);
    const cw = (w - padL - padR) / cs.length;
    // grid + price labels
    g.font = '600 20px "Barlow Condensed"'; g.textBaseline = 'middle';
    for (let i = 0; i <= 4; i++) {
      const v = lo + span * i / 4, yy = y(v);
      g.strokeStyle = '#1c2533'; g.lineWidth = 1; g.beginPath(); g.moveTo(padL, yy); g.lineTo(w - padR, yy); g.stroke();
      g.fillStyle = '#8593a8'; g.fillText(money(v, 0), w - padR + 12, yy);
    }
    // time labels every 4 hours
    g.textBaseline = 'alphabetic';
    cs.forEach((c, i) => {
      const t = new Date(c[0]);
      if (t.getMinutes() === 0 && t.getHours() % 4 === 0) {
        g.fillStyle = '#8593a8'; g.fillText(t.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: TB.loc.tz }), padL + i * cw, h - 8);
      }
    });
    // volume bars
    const vmax = Math.max(...cs.map(c => c[5]));
    cs.forEach((c, i) => {
      const vh = c[5] / vmax * 50;
      g.fillStyle = c[4] >= c[1] ? 'rgba(34,197,94,.18)' : 'rgba(229,36,59,.18)';
      g.fillRect(padL + i * cw + 1, h - padB - vh, cw - 2, vh);
    });
    // candles
    cs.forEach((c, i) => {
      const up = c[4] >= c[1], x = padL + i * cw + cw / 2;
      g.strokeStyle = g.fillStyle = up ? '#22c55e' : '#e5243b';
      g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y(c[2])); g.lineTo(x, y(c[3])); g.stroke();
      const top = y(Math.max(c[1], c[4])), bot = y(Math.min(c[1], c[4]));
      g.fillRect(x - cw * .36, top, cw * .72, Math.max(1.5, bot - top));
    });
    // live price line + tag
    const last = cs[cs.length - 1][4], ly = y(last);
    g.setLineDash([6, 6]); g.strokeStyle = '#f5a524'; g.beginPath(); g.moveTo(padL, ly); g.lineTo(w - padR, ly); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#f5a524'; g.fillRect(w - padR + 4, ly - 15, padR - 8, 30);
    g.fillStyle = '#05070b'; g.font = '700 22px "Barlow Condensed"'; g.textBaseline = 'middle'; g.fillText(money(last, 0), w - padR + 12, ly + 1);
  }

  async function load() {
    const d = await TB.json('/btc');
    if (d && d.candles && d.candles.length) data = d;
    if (!data) return false;
    const price = live || data.candles[data.candles.length - 1][4];
    const ch = data.change_pct, up = ch >= 0;
    el.querySelector('.btc-info').innerHTML = `
      <div class="cap">₿ Bitcoin · BTC/USDT · 24h</div>
      <div class="btc-px">$${money(price)}</div>
      <div class="btc-ch ${up ? 'up' : 'down'}">${up ? '▲ +' : '▼ −'}${num(Math.abs(ch), 2)}% today</div>
      <div class="btc-stats">
        <span class="st" style="--i:0">24h high</span><b class="st" style="--i:0">$${num(data.high, 0, true)}</b>
        <span class="st" style="--i:1">24h low</span><b class="st" style="--i:1">$${num(data.low, 0, true)}</b>
        <span class="st" style="--i:2">Volume</span><b class="st" style="--i:2">$${num(data.volume_usd / 1e9, 2)}B</b>
      </div>`;
    requestAnimationFrame(draw);
    return true;
  }

  TB.panel({
    id: 'btc', title: 'Bitcoin', kicker: '24-hour chart',
    html: `<div class="panels"><section class="btc-info"></section><section class="btc-chart"><canvas></canvas></section></div>`,
    init(e) { el = e; setInterval(() => { if (TB.current() === 'btc') load(); }, 60000); },
    prepare: load,
    onShow() { requestAnimationFrame(draw); },
  });
})();
