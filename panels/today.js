// Today: weather, air quality, the next hours, and prayer times with a countdown.
// Also raises the prayer-time and air-quality takeovers (even when not in the rotation).
(() => {
  const { esc, loc, nowIn, num } = TB;
  const WMO = [[0, 'Clear', '☀️', '🌙'], [1, 'Mainly clear', '🌤️', '🌙'], [2, 'Partly cloudy', '⛅', '☁️'], [3, 'Overcast', '☁️', '☁️'],
    [48, 'Fog', '🌫️', '🌫️'], [57, 'Drizzle', '🌦️', '🌧️'], [67, 'Rain', '🌧️', '🌧️'], [77, 'Snow', '🌨️', '🌨️'],
    [82, 'Rain showers', '🌦️', '🌧️'], [86, 'Snow showers', '🌨️', '🌨️'], [99, 'Thunderstorm', '⛈️', '⛈️']];
  const wmo = (code, day = 1) => { const w = WMO.find(([c]) => code <= c) || WMO[3]; return { text: w[1], icon: day ? w[2] : w[3] }; };
  const compass = d => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(d / 45) % 8];
  const AQI = [[50, 'GOOD', '#1f9d55'], [100, 'MODERATE', '#b58a00'], [150, 'UNHEALTHY (SENSITIVE)', '#d9631e'],
    [200, 'UNHEALTHY', '#c81e3a'], [300, 'VERY UNHEALTHY', '#7b2cbf'], [1e9, 'HAZARDOUS', '#7a1020']];
  const PRAYERS = [['Fajr', 'الفجر'], ['Sunrise', 'الشروق'], ['Dhuhr', 'الظهر'], ['Asr', 'العصر'], ['Maghrib', 'المغرب'], ['Isha', 'العشاء']];
  const mins = hhmm => { const [h, m] = hhmm.slice(0, 5).split(':').map(Number); return h * 60 + m; };
  const hms = s => [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((v, i) => i ? String(v).padStart(2, '0') : v).join(':');
  let info = null, el = null;

  // where we are in the day's prayers
  function prayerState() {
    if (!info || !info.prayer) return null;
    const n = nowIn(loc.tz), todayStr = `${n.day}-${n.month}-${n.year}`;
    let today = info.prayer, tomorrow = info.prayer_next;
    // after midnight the server may still hold yesterday for a few minutes: use its "tomorrow"
    if (today.date.gregorian.date !== todayStr && tomorrow && tomorrow.date.gregorian.date === todayStr) [today, tomorrow] = [tomorrow, null];
    const t = today.timings, now = +n.hour * 3600 + +n.minute * 60 + +n.second;
    const nextIdx = PRAYERS.findIndex(([k]) => mins(t[k]) * 60 > now);
    const left = nextIdx >= 0 ? mins(t[PRAYERS[nextIdx][0]]) * 60 - now : 86400 - now + mins((tomorrow || today).timings.Fajr) * 60;
    const next = PRAYERS[nextIdx >= 0 ? nextIdx : 0];
    return { today, t, nextIdx, left, next, time: nextIdx >= 0 ? t[next[0]].slice(0, 5) : (tomorrow || today).timings.Fajr.slice(0, 5), todayStr };
  }

  function renderWeather() {
    const f = info && info.forecast;
    if (!f || !f.current) return;
    const c = f.current, d = f.daily, w = wmo(c.weather_code, c.is_day);
    const a = info.air && info.air.current;
    let air = '';
    if (a && a.us_aqi != null) {
      const [, txt, col] = AQI.find(([max]) => a.us_aqi <= max);
      air = `<div class="air st" style="--i:4;background:${col}">AIR ${num(a.us_aqi)} · ${txt}${a.dust >= 50 ? ` · 🌪️ DUST ${num(Math.round(a.dust))} µg/m³` : ''}</div>`;
    }
    el.querySelector('.wx').innerHTML = `
      <div class="cap">${esc(loc.name || 'Weather')} · now · 🌅 ${d.sunrise[0].slice(11)} · 🌇 ${d.sunset[0].slice(11)}</div>
      <div class="wx-top">
        <span class="wx-ico st" style="--i:0">${w.icon}</span><span class="wx-temp">${num(Math.round(c.temperature_2m))}°</span>
        <div class="wx-side">
          <div class="wx-cond st" style="--i:1">${w.text}</div>
          <div class="wx-line st" style="--i:2">Feels <b>${num(Math.round(c.apparent_temperature))}°</b> · Humidity <b>${num(c.relative_humidity_2m)}%</b></div>
          <div class="wx-line st" style="--i:3">Wind <b>${num(Math.round(c.wind_speed_10m))} km/h ${compass(c.wind_direction_10m)}</b> · UV <b>${Math.round(d.uv_index_max[0])}</b></div>
          <div class="wx-line st" style="--i:4">High <b>${num(Math.round(d.temperature_2m_max[0]))}°</b> · Low <b>${num(Math.round(d.temperature_2m_min[0]))}°</b></div>
        </div>
      </div>${air}`;
    // every 2 hours from the next hour, 7 slots
    const n = nowIn(f.timezone || loc.tz), key = `${n.year}-${n.month}-${n.day}T${n.hour}:00`;
    const h = f.hourly, start = Math.max(0, h.time.indexOf(key)) + 1;
    let cells = '', k = 0;
    for (let i = start; i < h.time.length && i < start + 14; i += 2) {
      const ww = wmo(h.weather_code[i], h.is_day[i]), pp = h.precipitation_probability[i];
      cells += `<div class="hr st" style="--i:${k++}"><span class="h">${h.time[i].slice(11)}</span><span class="i">${ww.icon}</span>
        <span class="t">${num(Math.round(h.temperature_2m[i]))}°</span><span class="p">${pp >= 10 ? '💧' + pp + '%' : ''}</span></div>`;
    }
    el.querySelector('.hrs').innerHTML = cells;
  }

  function renderPrayer(force) {
    const s = prayerState();
    if (!s) return;
    const box = el.querySelector('.prayer');
    if (force || box.dataset.day !== s.todayStr || box.dataset.next !== String(s.nextIdx)) {
      box.dataset.day = s.todayStr; box.dataset.next = s.nextIdx;
      const hj = s.today.date.hijri;
      box.innerHTML = `
        <div class="cap">Prayer times <bdi class="ar" dir="rtl">${hj.day} ${hj.month.ar} ${hj.year}</bdi> · ${hj.day} ${hj.month.en} ${hj.year} AH</div>
        <div class="pr-next"><span class="n">${s.next[0]}<span class="ar">${s.next[1]}</span></span><span class="cd"></span></div>
        <div class="pr-times">${PRAYERS.map(([k, ar], i) => `<div class="pt st ${i === s.nextIdx ? 'next' : (s.nextIdx < 0 || i < s.nextIdx) ? 'past' : ''}" style="--i:${i}">
          <div class="a">${ar}</div><div class="e">${k.toUpperCase()}</div><div class="v">${s.t[k].slice(0, 5)}</div></div>`).join('')}</div>`;
    }
    box.querySelector('.cd').textContent = 'in ' + hms(s.left);
  }

  async function loadInfo() {
    const d = await TB.json('/info');
    if (d) info = d;
    if (TB.current() === 'today') { renderWeather(); renderPrayer(); }
    airAlert();
  }

  // takeovers: N minutes before each prayer, and when the air turns unhealthy (once a day)
  const B = TB.breaking;
  function prayerAlert() {
    const s = prayerState();
    if (!s || !(B.prayer_minutes > 0) || s.next[0] === 'Sunrise') return;
    if (s.left <= B.prayer_minutes * 60 && s.left > 30) TB.alert({
      key: `prayer:${s.todayStr}:${s.next[0]}`, tag: 'PRAYER', tag2: s.next[1], color: '#0f766e',
      kicker: `${s.next[0]} · ${s.time}`, head: `${s.next[0]} in ${Math.ceil(s.left / 60)} minutes — ${s.next[1]}`,
      meta: `${loc.name || ''} · ${s.today.date.hijri.day} ${s.today.date.hijri.month.en} ${s.today.date.hijri.year} AH`,
    });
  }
  function airAlert() {
    const a = info && info.air && info.air.current;
    if (!a || !(B.aqi > 0) || a.us_aqi < B.aqi) return;
    const [, txt, col] = AQI.find(([max]) => a.us_aqi <= max), n = nowIn(loc.tz);
    TB.alert({
      key: `aqi:${n.year}-${n.month}-${n.day}`, tag: 'AIR ALERT', tag2: txt, color: col,
      kicker: `${loc.name || 'Air quality'} · US AQI`, head: `${txt[0] + txt.slice(1).toLowerCase()} air — AQI ${a.us_aqi}${a.dust >= 50 ? `, dust ${Math.round(a.dust)} µg/m³` : ''}`,
      meta: `PM10 ${Math.round(a.pm10)} · PM2.5 ${Math.round(a.pm2_5)} µg/m³ · Open-Meteo`,
    });
  }

  TB.panel({
    id: 'today', title: 'Today', kicker: 'Weather & prayer', sub: () => loc.name,
    html: `<div class="panels">
      <section class="wx"><div class="loading">Loading weather…</div></section>
      <section class="hours"><div class="cap">Next hours</div><div class="hrs"></div></section>
      <section class="prayer"><div class="loading">Loading prayer times…</div></section></div>`,
    init(e) { el = e; loadInfo(); setInterval(loadInfo, 5 * 60 * 1000); setInterval(prayerAlert, 5000); },
    prepare() { renderWeather(); renderPrayer(true); return !!info; },
    tick() { renderPrayer(); },
  });
})();
