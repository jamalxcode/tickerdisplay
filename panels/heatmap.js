// Market heatmap: S&P 500 sectors (sized by index weight) and the top 30 crypto
// (sized by market cap), coloured by today's move.
(() => {
  let el, data = null;

  // squarified treemap: items [{v, ...}] (largest first) → rectangles in x,y,w,h
  function treemap(items, x, y, w, h) {
    const out = [], rest = items.filter(i => i.v > 0);
    const k = w * h / rest.reduce((a, b) => a + b.v, 0);
    while (rest.length) {
      const short = Math.min(w, h);
      let row = [], best = Infinity;
      while (rest.length) {
        const cand = [...row, rest[0]], areas = cand.map(c => c.v * k), s = areas.reduce((a, b) => a + b, 0);
        const worst = Math.max(short * short * Math.max(...areas) / (s * s), s * s / (short * short * Math.min(...areas)));
        if (worst > best) break;
        best = worst; row = cand; rest.shift();
      }
      const s = row.reduce((a, b) => a + b.v * k, 0), thick = s / short;
      let off = 0;
      for (const r of row) {
        const len = r.v * k / thick;
        out.push(w >= h ? { ...r, x, y: y + off, w: thick, h: len } : { ...r, x: x + off, y, w: len, h: thick });
        off += len;
      }
      if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
    }
    return out;
  }

  // −3% deep red … 0 grey … +3% deep green
  function color(ch) {
    const t = Math.max(-1, Math.min(1, ch / 3)), a = Math.abs(t);
    const base = [48, 54, 66], to = t >= 0 ? [22, 163, 74] : [220, 38, 38];
    const c = base.map((b, i) => Math.round(b + (to[i] - b) * Math.pow(a, .7)));
    return `rgb(${c.join(',')})`;
  }

  function draw(box, items, label) {
    const w = box.clientWidth, h = box.clientHeight;
    const rects = treemap(items, 0, 0, w, h);
    box.innerHTML = rects.map((r, i) => {
      const size = Math.min(r.w / Math.max(3, r.label.length * .62), r.h / 2.2, 64);
      const show = r.w > 46 && r.h > 34;
      return `<div class="hm-t st" style="--i:${Math.min(i, 20)};left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;background:${color(r.ch)}">
        ${show ? `<span class="s" style="font-size:${size}px">${TB.esc(r.label)}</span>
        ${r.h > 60 ? `<span class="c" style="font-size:${Math.max(15, size * .55)}px">${r.ch >= 0 ? '+' : ''}${r.ch.toFixed(2)}%</span>` : ''}` : ''}
      </div>`;
    }).join('') + `<div class="cap">${label}</div>`;
  }

  async function load() {
    const d = await TB.json('/markets');
    if (d && d.sectors) data = d;
    if (!data) return false;
    const spy = data.spy || {};
    draw(el.querySelector('.hm-sec .hm-box'), data.sectors.map(s => ({ v: s.weight, ch: s.change, label: s.name })),
      `S&amp;P 500 sectors · SPY <span class="${spy.change >= 0 ? 'up' : 'down'}">${spy.change >= 0 ? '+' : ''}${(spy.change || 0).toFixed(2)}%</span>`);
    // square root of market cap keeps the smaller coins readable next to BTC
    draw(el.querySelector('.hm-cry .hm-box'), data.crypto.map(c => ({ v: Math.pow(c.weight, .5), ch: c.change, label: c.symbol })),
      'Top 30 crypto · 24h');
    return true;
  }

  TB.panel({
    id: 'heatmap', title: 'Heatmap', kicker: 'Markets at a glance',
    html: `<div class="panels"><section class="hm hm-sec" style="width:820px"><div class="hm-box"></div></section>
      <section class="hm hm-cry" style="flex:1"><div class="hm-box"></div></section></div>`,
    init(e) { el = e; },
    prepare: load,
  });
})();
