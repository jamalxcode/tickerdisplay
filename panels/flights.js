// Airspace radar: live aircraft around Kuwait International from community ADS-B
// receivers, on a radar scope with a sweep, plus a board of the nearest flights.
(() => {
  const { esc } = TB;
  const AIRLINES = { KAC: 'Kuwait Airways', JZR: 'Jazeera Airways', QTR: 'Qatar Airways', UAE: 'Emirates', ETD: 'Etihad',
    FDB: 'flydubai', SVA: 'Saudia', FAD: 'flyadeal', KNE: 'flynas', GFA: 'Gulf Air', OMA: 'Oman Air', THY: 'Turkish Airlines',
    PGT: 'Pegasus', BAW: 'British Airways', DLH: 'Lufthansa', AFR: 'Air France', KLM: 'KLM', MEA: 'Middle East Airlines',
    RJA: 'Royal Jordanian', MSR: 'EgyptAir', IAW: 'Iraqi Airways', IRA: 'Iran Air', AIC: 'Air India', IGO: 'IndiGo',
    PIA: 'PIA', ABY: 'Air Arabia', SAI: 'Salam Air', CPA: 'Cathay', SIA: 'Singapore', UAL: 'United', RCH: 'US Air Force',
    AXB: 'Air India Express', ALK: 'SriLankan', BBC: 'Biman', ETH: 'Ethiopian', QFA: 'Qantas', FIN: 'Finnair', AUA: 'Austrian' };
  let el, data = null, sweep = 0, raf = 0;
  const NM = 1852, rad = Math.PI / 180;

  // distance (nm) and bearing (deg) from the centre
  function polar(lat0, lon0, lat, lon) {
    const dLat = (lat - lat0) * rad, dLon = (lon - lon0) * rad;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat0 * rad) * Math.cos(lat * rad) * Math.sin(dLon / 2) ** 2;
    const dist = 2 * 6371e3 * Math.asin(Math.sqrt(a)) / NM;
    const brg = Math.atan2(Math.sin(dLon) * Math.cos(lat * rad), Math.cos(lat0 * rad) * Math.sin(lat * rad) - Math.sin(lat0 * rad) * Math.cos(lat * rad) * Math.cos(dLon)) / rad;
    return [dist, (brg + 360) % 360];
  }
  function status(a) {
    const alt = a.alt_baro === 'ground' ? 0 : +a.alt_baro || 0, vr = +a.baro_rate || 0;
    if (a.alt_baro === 'ground') return ['ON GROUND', 'over'];
    if (alt < 12000 && a.dist < 40 && vr < -300) return ['LANDING', 'land'];
    if (alt < 15000 && a.dist < 50 && vr > 300) return ['DEPARTING', 'dep'];
    if (alt < 6000 && a.dist < 25) return [vr < 0 ? 'LANDING' : 'DEPARTING', vr < 0 ? 'land' : 'dep'];
    return ['OVERFLIGHT', 'over'];
  }
  const airline = cs => AIRLINES[(cs || '').slice(0, 3)] || '';

  function list() {
    if (!data) return [];
    const [lat0, lon0] = data.center;
    return (data.aircraft || []).map(a => { const [dist, brg] = polar(lat0, lon0, a.lat, a.lon); return { ...a, dist, brg, cs: (a.flight || a.r || '').trim() }; })
      .sort((a, b) => a.dist - b.dist);
  }

  function drawRadar() {
    const cv = el.querySelector('canvas'), dpr = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== w * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const cx = w / 2 + 40, cy = h / 2, R = h / 2 - 14, range = data ? data.range_nm : 120;
    g.fillStyle = '#04110b'; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
    g.strokeStyle = 'rgba(34,197,94,.28)'; g.lineWidth = 1.5;
    [1 / 3, 2 / 3, 1].forEach(f => { g.beginPath(); g.arc(cx, cy, R * f, 0, 7); g.stroke(); });
    g.beginPath(); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.stroke();
    g.fillStyle = 'rgba(34,197,94,.6)'; g.font = '600 16px "Barlow Condensed"';
    [1 / 3, 2 / 3, 1].forEach(f => g.fillText(Math.round(range * f) + ' nm', cx + 4, cy - R * f + 16));
    // sweep
    const grad = g.createConicGradient ? g.createConicGradient(sweep - Math.PI / 2 - .9, cx, cy) : null;
    if (grad) {
      grad.addColorStop(0, 'rgba(34,197,94,0)'); grad.addColorStop(.14, 'rgba(34,197,94,.35)'); grad.addColorStop(.1401, 'rgba(34,197,94,0)');
      g.fillStyle = grad; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, 0, 7); g.fill();
    }
    // airport
    g.fillStyle = '#f5a524'; g.fillRect(cx - 4, cy - 4, 8, 8);
    // aircraft
    list().forEach(a => {
      if (a.dist > range) return;
      const r = a.dist / range * R, x = cx + Math.sin(a.brg * rad) * r, y = cy - Math.cos(a.brg * rad) * r;
      const [, cls] = status(a), col = cls === 'land' ? '#5aa9ff' : cls === 'dep' ? '#22c55e' : '#e8edf4';
      g.save(); g.translate(x, y); g.rotate((a.track || 0) * rad);
      g.fillStyle = col; g.beginPath(); g.moveTo(0, -10); g.lineTo(6, 7); g.lineTo(0, 3); g.lineTo(-6, 7); g.closePath(); g.fill();
      g.restore();
      g.fillStyle = col; g.font = '700 17px "Barlow Condensed"'; g.fillText(a.cs, x + 10, y - 4);
      g.fillStyle = 'rgba(232,237,244,.7)'; g.font = '600 15px "Barlow Condensed"';
      g.fillText(a.alt_baro === 'ground' ? 'GND' : 'FL' + String(Math.round((+a.alt_baro || 0) / 100)).padStart(3, '0'), x + 10, y + 12);
    });
  }
  function animate() {
    sweep = (sweep + .035) % (Math.PI * 2);
    drawRadar();
    raf = TB.current() === 'flights' ? requestAnimationFrame(animate) : 0;
  }

  function board() {
    const rows = list().slice(0, 5);
    el.querySelector('.fboard').innerHTML = `<div class="cap">${esc((TB.cfg.flights || {}).name || 'Kuwait International')} · nearest aircraft · live ADS-B</div>
      <div class="frow h"><span>FLIGHT</span><span>AIRLINE · TYPE</span><span>ALT</span><span>SPEED</span><span>DIST</span><span>STATUS</span></div>` +
      (rows.length ? rows.map((a, i) => {
        const [st, cls] = status(a);
        return `<div class="frow st" style="--i:${i}"><span class="cs">${esc(a.cs || '—')}</span>
          <span class="al">${esc(airline(a.cs) || a.ownOp || a.r || '')}${a.t ? ' · ' + esc(a.t) : ''}</span>
          <span>${a.alt_baro === 'ground' ? 'GND' : Math.round((+a.alt_baro || 0) / 100) * 100 + ' ft'}</span>
          <span>${Math.round(a.gs || 0)} kt</span><span>${Math.round(a.dist)} nm</span><span class="st ${cls}">${st}</span></div>`;
      }).join('') : '<div class="fnone">No aircraft in range right now</div>');
  }

  async function load() {
    const d = await TB.json('/flights');
    if (d && d.aircraft) data = d;
    if (!data) return false;
    board();
    return true;
  }

  TB.panel({
    id: 'flights', title: 'Airspace', kicker: 'Live radar', sub: () => (TB.cfg.flights || {}).name || 'Kuwait International',
    html: `<div class="panels"><section class="radar"><canvas></canvas><div class="cap">Radar · ${(TB.cfg.flights || {}).range_nm || 120} nm</div></section><section class="fboard"></section></div>`,
    init(e) { el = e; },
    async prepare() { const ok = await load(); drawRadar(); return ok; },
    onShow() { if (!raf) raf = requestAnimationFrame(animate); },
    tick() { if (Date.now() % 15000 < 200) load(); },
  });
})();
