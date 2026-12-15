// World clocks: analog faces for six cities, each tinted by the sky there right now
// (day, golden hour, twilight, night — from the sun's actual height).
(() => {
  const cities = TB.cfg.world_clocks || [
    { name: 'Kuwait', tz: 'Asia/Kuwait', lat: 29.38, lon: 47.98 }, { name: 'London', tz: 'Europe/London', lat: 51.51, lon: -0.13 },
    { name: 'New York', tz: 'America/New_York', lat: 40.71, lon: -74.01 }, { name: 'Tokyo', tz: 'Asia/Tokyo', lat: 35.68, lon: 139.69 }];
  const home = TB.loc.tz;
  let el;

  // the sun's elevation in degrees at a place and time (low-precision solar position)
  function sunAlt(lat, lon, date) {
    const rad = Math.PI / 180, d = date / 864e5 + 2440587.5 - 2451545;
    const g = (357.529 + .98560028 * d) * rad, q = 280.459 + .98564736 * d;
    const L = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * rad, e = (23.439 - 3.6e-7 * d) * rad;
    const dec = Math.asin(Math.sin(e) * Math.sin(L)), ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
    const gmst = (18.697374558 + 24.06570982441908 * d) % 24, ha = (gmst * 15 + lon) * rad - ra;
    return Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(ha)) / rad;
  }
  function sky(alt) {
    if (alt > 12) return ['☀️', 'Day', 'linear-gradient(160deg,#1e4f8f,#163a66 60%,#0f2440)'];
    if (alt > 0) return ['🌇', 'Golden hour', 'linear-gradient(160deg,#a5521c,#5b2c4a 55%,#1d1838)'];
    if (alt > -12) return ['🌆', 'Twilight', 'linear-gradient(160deg,#3a2b63,#1b1d45 60%,#0b0f24)'];
    return ['🌙', 'Night', 'linear-gradient(160deg,#0b1226,#070b18)'];
  }
  const offsetMin = (tz, d) => { const p = TB.nowIn(tz, d); return (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(d / 60000) * 60000) / 60000; };

  function face() {
    let ticks = '';
    for (let i = 0; i < 12; i++) {
      const a = i * 30 * Math.PI / 180, r1 = i % 3 ? 62 : 56;
      ticks += `<line x1="${75 + Math.sin(a) * r1}" y1="${75 - Math.cos(a) * r1}" x2="${75 + Math.sin(a) * 68}" y2="${75 - Math.cos(a) * 68}" stroke="${i % 3 ? '#8593a8' : '#e8edf4'}" stroke-width="${i % 3 ? 2 : 4}" stroke-linecap="round"/>`;
    }
    return `<svg class="face" viewBox="0 0 150 150"><circle cx="75" cy="75" r="72" fill="rgba(5,7,11,.45)" stroke="rgba(255,255,255,.25)" stroke-width="2"/>${ticks}
      <line class="hh" x1="75" y1="75" x2="75" y2="38" stroke="#fff" stroke-width="7" stroke-linecap="round"/>
      <line class="mm" x1="75" y1="75" x2="75" y2="20" stroke="#fff" stroke-width="4" stroke-linecap="round"/>
      <line class="ss" x1="75" y1="86" x2="75" y2="16" stroke="#e5243b" stroke-width="2" stroke-linecap="round"/>
      <circle cx="75" cy="75" r="5" fill="#e5243b"/></svg>`;
  }

  function update() {
    const now = new Date(), homeOff = offsetMin(home, now), homeDay = TB.nowIn(home, now).day;
    el.querySelectorAll('.city').forEach((c, i) => {
      const city = cities[i], p = TB.nowIn(city.tz, now);
      const h = +p.hour, m = +p.minute, s = +p.second;
      c.querySelector('.hh').setAttribute('transform', `rotate(${(h % 12) * 30 + m / 2} 75 75)`);
      c.querySelector('.mm').setAttribute('transform', `rotate(${m * 6 + s / 10} 75 75)`);
      c.querySelector('.ss').setAttribute('transform', `rotate(${s * 6} 75 75)`);
      c.querySelector('.d').textContent = `${p.hour}:${p.minute}`;
      const diff = (offsetMin(city.tz, now) - homeOff) / 60;
      const dayTxt = p.day !== homeDay ? (+p.day > +homeDay || (+p.day === 1 && +homeDay > 27) ? ' · +1 day' : ' · −1 day') : '';
      const [icon, label, bg] = sky(sunAlt(city.lat, city.lon, now));
      c.querySelector('.o').innerHTML = `${icon} ${label}<br>${p.weekday}${diff ? ` · ${diff > 0 ? '+' : '−'}${Math.abs(diff)}h` : ' · here'}${dayTxt}`;
      c.querySelector('.sky').style.background = bg;
    });
  }

  TB.panel({
    id: 'clocks', title: 'World clocks', kicker: 'Around the world',
    html: `<div class="clockrow">${cities.slice(0, 6).map((c, i) => `<div class="city st" style="--i:${i}"><div class="sky"></div>${face()}
      <div class="info"><div class="n">${TB.esc(c.name)}</div><div class="d"></div><div class="o"></div></div></div>`).join('')}</div>`,
    init(e) { el = e; update(); },
    prepare() { update(); return true; },
    tick() { update(); },
  });
})();
