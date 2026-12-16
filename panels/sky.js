// Sky tonight: the moon's phase (drawn), moonrise and moonset; the bright planets up tonight and
// where to look; sunset and sunrise; today's Hijri date and when the next Islamic month begins.
(() => {
  const G = TB.geo, { esc, loc, nowIn, num } = TB;
  const home = { lat: loc.lat ?? 29.38, lon: loc.lon ?? 47.98, tz: loc.tz || 'Asia/Kuwait', name: (loc.name || 'Kuwait').replace(/ City$/, '') };
  const AR = { Mercury: 'عطارد', Venus: 'الزهرة', Mars: 'المريخ', Jupiter: 'المشتري', Saturn: 'زحل' };
  const BRIGHT = { Venus: 'Brightest thing in the sky after the Moon', Jupiter: 'Brighter than any star', Mars: 'Look for its red-orange colour',
    Saturn: 'Steady, pale yellow light', Mercury: 'Low and hard to catch — near the horizon' };
  const compass = az => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(az / 45) % 8];
  const hm = d => { const p = nowIn(home.tz, d); return `${p.hour}:${p.minute}`; };
  const dayName = d => new Intl.DateTimeFormat('en-GB', { timeZone: home.tz, weekday: 'short', day: 'numeric', month: 'short' }).format(d);
  let el;

  function phaseName(m) {
    const e = m.elong;
    const P = [[6, 'New moon', 'محاق'], [84, 'Waxing crescent', 'هلال'], [96, 'First quarter', 'تربيع أول'], [174, 'Waxing gibbous', 'أحدب متزايد'],
      [186, 'Full moon', 'بدر'], [264, 'Waning gibbous', 'أحدب متناقص'], [276, 'Last quarter', 'تربيع أخير'], [354, 'Waning crescent', 'هلال متناقص'], [361, 'New moon', 'محاق']];
    return P.find(([lim]) => e < lim);
  }

  function drawMoon(cv, m) {
    const S = 190, g = G.canvas(cv, S, S), r = 78, cx = S / 2, cy = S / 2;
    const glow = g.createRadialGradient(cx, cy, r * .8, cx, cy, r * 1.25);
    glow.addColorStop(0, `rgba(255,244,214,${.25 * m.illum})`); glow.addColorStop(1, 'rgba(255,244,214,0)');
    g.fillStyle = glow; g.beginPath(); g.arc(cx, cy, r * 1.25, 0, 7); g.fill();
    g.fillStyle = '#1a2233'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    g.strokeStyle = 'rgba(243,234,210,.18)'; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke();
    const lit = '#f3ead2', k = Math.cos(m.elong * G.rad), right = m.waxing;
    g.fillStyle = lit; g.beginPath(); g.arc(cx, cy, r, -Math.PI / 2, Math.PI / 2, !right); g.closePath(); g.fill();
    g.fillStyle = k > 0 ? '#1a2233' : lit;
    g.beginPath(); g.ellipse(cx, cy, Math.abs(k) * r, r, 0, 0, 7); g.fill();
    // a few soft "seas"
    g.fillStyle = 'rgba(80,80,90,.18)';
    [[-.25, -.3, .22], [.2, -.1, .18], [-.05, .3, .15], [.35, .35, .1]].forEach(([x, y, s]) => { g.beginPath(); g.arc(cx + x * r, cy + y * r, s * r, 0, 7); g.fill(); });
  }

  // the date the next Islamic month starts (Umm al-Qura calendar; Kuwait confirms by moon sighting)
  const hijri = (d, lang = 'en') => new Intl.DateTimeFormat(`${lang}-u-ca-islamic-umalqura${lang === 'ar' ? '-nu-arab' : ''}`, { timeZone: home.tz, day: 'numeric', month: 'long', year: 'numeric' }).format(d);
  const hDay = d => +new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { timeZone: home.tz, day: 'numeric' }).format(d);
  function nextMonth(now) {
    for (let i = 1; i < 32; i++) { const d = new Date(+now + i * 864e5); if (hDay(d) === 1) return d; }
    return null;
  }

  // the next time the moon is full (elongation 180°) or new (360°)
  function nextPhase(now, target) {
    let t = +now, prev = G.moon(new Date(t)).elong;
    for (let i = 0; i < 24 * 31; i++) {
      const t2 = t + 36e5, cur = G.moon(new Date(t2)).elong;
      if (target === 180 ? (prev < 180 && cur >= 180) : (prev > 300 && cur < 60)) return new Date(t2);
      t = t2; prev = cur;
    }
    return null;
  }

  function render() {
    const now = new Date(), m = G.moon(now), [, pen, par] = phaseName(m);
    drawMoon(el.querySelector('canvas.moon'), m);
    const mAlt = d => G.moonAlt(home.lat, home.lon, d);
    const up = mAlt(now) > 0, rise = G.nextCrossing(mAlt, now, .125, true), set = G.nextCrossing(mAlt, now, .125, false);
    const full = nextPhase(now, 180), newm = nextPhase(now, 360);
    el.querySelector('.sk-moon').innerHTML = `
      <div class="sk-k">THE MOON · <span dir="rtl">القمر</span></div>
      <div class="sk-ph">${esc(pen)} <span dir="rtl">${esc(par)}</span></div>
      <div class="sk-big">${num(Math.round(m.illum * 100))}<small>% lit</small></div>
      <div class="sk-l">${up ? `Up now · sets ${set ? hm(set) : '—'}` : `Rises ${rise ? hm(rise) : '—'}`}</div>
      <div class="sk-l dim">${full && (!newm || full < newm) ? `Full moon ${dayName(full)}` : newm ? `New moon ${dayName(newm)}` : ''}</div>`;

    // planets: look an hour after sunset (or now, if it's already dark)
    const sAlt = d => G.sunAlt(home.lat, home.lon, d);
    let when = now;
    if (sAlt(now) > -8) { const ss = G.nextCrossing(sAlt, now, -.833, false); when = ss ? new Date(+ss + 3600e3) : now; }
    const planets = G.PLANETS.map(n => { const p = G.planet(n, when); return { ...p, ...G.altAz(p.ra, p.dec, home.lat, home.lon, when) }; })
      .filter(p => p.alt > 7).sort((a, b) => b.alt - a.alt);
    const dark = +when === +now;
    el.querySelector('.sk-pl').innerHTML = `
      <div class="sk-k">${dark ? 'PLANETS UP NOW' : `PLANETS TONIGHT · ${hm(when)}`} · <span dir="rtl">الكواكب</span></div>
      ${planets.length ? planets.slice(0, 4).map((p, i) => `<div class="sk-p st" style="--i:${i}"><span class="pn">${p.name} <i dir="rtl">${AR[p.name]}</i></span>
        <span class="pd">look ${compass(p.az)}, ${Math.round(p.alt)}° up</span><span class="pt">${BRIGHT[p.name]}</span></div>`).join('')
        : '<div class="sk-none">No bright planets above the horizon tonight — enjoy the stars.</div>'}`;

    const sunset = G.nextCrossing(sAlt, now, -.833, false), sunrise = G.nextCrossing(sAlt, now, -.833, true);
    const nm = nextMonth(now);
    const daysTo = nm ? Math.round((nm - now) / 864e5) : 0;
    el.querySelector('.sk-cal').innerHTML = `
      <div class="sk-k">${esc(home.name.toUpperCase())} · SUN & CALENDAR</div>
      <div class="sk-row"><span>🌇 Sunset</span><b>${sunset ? hm(sunset) : '—'}</b></div>
      <div class="sk-row"><span>🌅 Sunrise</span><b>${sunrise ? hm(sunrise) : '—'}</b></div>
      <div class="sk-hij"><span>${esc(hijri(now))}</span><span dir="rtl">${esc(hijri(now, 'ar'))}</span></div>
      ${nm ? `<div class="sk-l">${esc(new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { timeZone: home.tz, month: 'long' }).format(nm))} begins in about ${daysTo} day${daysTo === 1 ? '' : 's'} · ${dayName(nm)}</div>` : ''}`;
  }

  TB.panel({
    id: 'sky', title: 'Sky tonight', kicker: 'Moon, planets & calendar',
    html: `<div class="sky"><div class="sk-mbox"><canvas class="moon"></canvas></div><div class="sk-moon"></div><div class="sk-pl"></div><div class="sk-cal"></div></div>`,
    init(e) { el = e; },
    prepare() { render(); return true; },
  });
})();
