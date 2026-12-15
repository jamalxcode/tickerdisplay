// Your Mac: CPU, memory, network with sparklines, disk, battery, busiest apps.
(() => {
  const { esc, num } = TB;
  const GB = 1024 ** 3;
  const rate = b => b >= 1e6 ? (b / 1e6).toFixed(1) + ' MB/s' : (b / 1e3).toFixed(0) + ' KB/s';
  const dur = s => { const d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24; return d ? `${d}d ${h}h` : `${h}h ${Math.floor(s / 60) % 60}m`; };
  const heat = p => p < 60 ? 'var(--green)' : p < 85 ? 'var(--amber)' : 'var(--red)';
  let el, last = 0;

  function spark(canvas, series) {          // series: [[values, colour, max?], ...]
    const dpr = devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    const g = canvas.getContext('2d'); g.scale(dpr, dpr);
    const peak = Math.max(1, ...series.flatMap(([v, , max]) => max ? [max] : v));
    for (const [v, col] of series) {
      if (v.length < 2) continue;
      const x = i => w - (v.length - 1 - i) * (w / 99), y = val => h - 4 - (val / peak) * (h - 10);
      g.beginPath(); v.forEach((val, i) => i ? g.lineTo(x(i), y(val)) : g.moveTo(x(i), y(val)));
      g.strokeStyle = col; g.lineWidth = 2.5; g.stroke();
      g.lineTo(x(v.length - 1), h); g.lineTo(x(0), h); g.closePath();
      g.globalAlpha = .14; g.fillStyle = col; g.fill(); g.globalAlpha = 1;
    }
  }
  const tile = cls => { const t = el.querySelector('.' + cls); return { big: t.querySelector('.big'), sub: t.querySelector('.sub'), cv: t.querySelector('canvas') }; };

  async function load() {
    const s = await TB.json('/system');
    if (!s || !s.mem_total) return false;
    const cpu = tile('t-cpu'), mem = tile('t-mem'), net = tile('t-net'), mac = tile('t-mac');
    cpu.big.innerHTML = `${num(Math.round(s.cpu))}<small>%</small>`; cpu.big.style.color = heat(s.cpu);
    cpu.sub.textContent = `Load ${s.load.map(v => v.toFixed(2)).join('  ')} · ${s.cores} cores`;
    spark(cpu.cv, [[s.hist_cpu, '#2f7bff', 100]]);
    const mp = s.mem_used / s.mem_total * 100;
    mem.big.innerHTML = `${num(s.mem_used / GB, 1)}<small>/ ${Math.round(s.mem_total / GB)} GB</small>`; mem.big.style.color = heat(mp);
    mem.sub.textContent = `${Math.round(mp)}% in use`;
    spark(mem.cv, [[s.hist_mem, '#a855f7', 100]]);
    net.big.innerHTML = `<span style="font-size:52px">↓ ${rate(s.net_rx)}</span>`;
    net.sub.innerHTML = `<span style="color:#f5a524">↑ ${rate(s.net_tx)}</span> · ${esc(s.net_if || 'offline')}`;
    spark(net.cv, [[s.hist_rx, '#22c55e'], [s.hist_tx, '#f5a524']]);
    const used = 1 - s.disk_free / s.disk_size;
    mac.big.innerHTML = `${num(Math.round(s.disk_free / GB))}<small>GB free</small>`;
    mac.sub.textContent = `of ${s.disk_size >= 1e12 ? (s.disk_size / 1e12).toFixed(1) + ' TB' : Math.round(s.disk_size / 1e9) + ' GB'} · up ${dur(s.uptime)}`;
    const bar = el.querySelector('.t-mac .bar i');
    bar.style.width = (used * 100).toFixed(1) + '%'; bar.style.background = heat(used * 100);
    el.querySelector('.t-batt').textContent = s.battery < 0 ? '🔌 Mains power' : `${s.on_ac ? '🔌' : '🔋'} Battery ${s.battery}% · ${s.charging}`;
    el.querySelector('.procs-list').innerHTML = (s.top || []).map((p, i) =>
      `<div class="proc st" style="--i:${i}"><span>${esc(p.name)}</span><b>${p.cpu.toFixed(1)}%</b></div>`).join('');
    return true;
  }

  TB.panel({
    id: 'system', title: 'Your Mac', kicker: 'System',
    html: `<div class="panels">
      <section class="tile t-cpu"><div class="cap">CPU</div><div class="big">—</div><div class="sub"></div><canvas></canvas></section>
      <section class="tile t-mem"><div class="cap">Memory</div><div class="big">—</div><div class="sub"></div><canvas></canvas></section>
      <section class="tile t-net"><div class="cap">Network</div><div class="big">—</div><div class="sub"></div><canvas></canvas></section>
      <section class="tile t-mac"><div class="cap">Disk &amp; battery</div><div class="big">—</div><div class="sub"></div><div class="bar"><i></i></div><div class="sub t-batt"></div></section>
      <section class="tile procs"><div class="cap">Busiest apps</div><div class="procs-list" style="margin-top:10px"></div></section></div>`,
    init(e) { el = e; },
    prepare: load,
    tick() { if (Date.now() - last > 2000) { last = Date.now(); load(); } },
  });
})();
