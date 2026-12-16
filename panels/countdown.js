// Countdowns: Eid, Ramadan, National & Liberation Day, New Year — plus your own dates
// (config.json "countdowns"). The nearest gets flip-style digits ticking down to the second.
(() => {
  const { esc, loc, nowIn, cfg } = TB;
  const tz = loc.tz || 'Asia/Kuwait';
  let el, events = [], builtFor = '', lastDigits = '';

  // midnight at home on a given calendar date, as a Date
  function homeMidnight(y, m, d) {
    const guess = Date.UTC(y, m - 1, d);
    const p = nowIn(tz, new Date(guess)), shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    return new Date(guess - (shown - guess));
  }
  const islamicParts = d => Object.fromEntries(new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { timeZone: tz, day: 'numeric', month: 'numeric' })
    .formatToParts(d).filter(x => x.type !== 'literal').map(x => [x.type, +x.value]));

  function build() {
    const p = nowIn(tz), today = homeMidnight(+p.year, +p.month, +p.day), list = [];
    // Islamic dates (Umm al-Qura; the exact day follows the moon sighting)
    const ISL = [[9, 1, 'Ramadan begins', 'بداية رمضان', '🌙'], [10, 1, 'Eid al-Fitr', 'عيد الفطر', '🎉'], [12, 10, 'Eid al-Adha', 'عيد الأضحى', '🐑'],
      [1, 1, 'Islamic New Year', 'رأس السنة الهجرية', '✨'], [3, 12, "Prophet's Birthday", 'المولد النبوي', '🕌'], [7, 27, "Isra' and Mi'raj", 'الإسراء والمعراج', '🌌']];
    const found = new Set();
    for (let i = 0; i < 400 && found.size < ISL.length; i++) {
      const d = new Date(+today + i * 864e5 + 12 * 36e5), ip = islamicParts(d);
      ISL.forEach(([mo, da, en, ar, icon], k) => {
        if (!found.has(k) && ip.month === mo && ip.day === da) {
          found.add(k);
          const g = nowIn(tz, d);
          list.push({ en, ar, icon, at: homeMidnight(+g.year, +g.month, +g.day), expected: true });
        }
      });
    }
    // fixed dates, and your own
    const fixed = [['01-01', 'New Year', 'رأس السنة', '🎆'], ['02-25', 'National Day', 'العيد الوطني', '🇰🇼'], ['02-26', 'Liberation Day', 'عيد التحرير', '🇰🇼'],
      ...(cfg.countdowns || []).map(c => [c.date, c.name, '', c.icon || '📅'])];
    for (const [date, en, ar, icon] of fixed) {
      const parts = String(date).split('-').map(Number);
      let at;
      if (parts.length === 3) at = homeMidnight(...parts);
      else { at = homeMidnight(+p.year, parts[0], parts[1]); if (at < today) at = homeMidnight(+p.year + 1, parts[0], parts[1]); }
      if (at >= today) list.push({ en, ar, icon, at });
    }
    events = list.filter(e => e.at - Date.now() > -864e5).sort((a, b) => a.at - b.at);
    builtFor = `${p.year}-${p.month}-${p.day}`;
  }

  const pad = n => String(n).padStart(2, '0');
  function digits(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    return { d: Math.floor(s / 86400), h: Math.floor(s / 3600) % 24, m: Math.floor(s / 60) % 60, s: s % 60 };
  }
  const tiles = str => [...str].map(ch => `<span class="cd-tile">${ch}</span>`).join('');
  const whenTxt = at => new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(at);

  function render() {
    const now = Date.now(), live = events.filter(e => e.at > now || now - e.at < 864e5);
    const [first, ...rest] = live;
    if (!first) return false;
    const today = first.at <= now;
    TB.festive = today;     // fireworks into this panel on the day itself
    el.querySelector('.cd').innerHTML = `
      <div class="cd-main">
        <div class="cd-kick">COUNTDOWN · <span dir="rtl">العد التنازلي</span></div>
        <div class="cd-name"><span class="ic">${first.icon}</span>${esc(first.en)} ${first.ar ? `<span dir="rtl">${esc(first.ar)}</span>` : ''}</div>
        ${today ? `<div class="cd-today">${first.en === 'Eid al-Fitr' || first.en === 'Eid al-Adha' ? 'Eid Mubarak! · عيد مبارك' : 'It’s today!'}</div>` :
          `<div class="cd-clock"></div><div class="cd-when">${whenTxt(first.at)}${first.expected ? ' · expected, subject to moon sighting' : ''}</div>`}
      </div>
      <div class="cd-list">${rest.slice(0, 4).map((e, i) => `<div class="cd-card st" style="--i:${i}"><div class="ic">${e.icon}</div><div class="t">
        <div class="n">${esc(e.en)}</div><div class="d"><b>${Math.ceil((e.at - now) / 864e5)}</b> days · ${whenTxt(e.at)}</div></div></div>`).join('')}</div>`;
    lastDigits = '';
    tick();
    return true;
  }

  function tick() {
    const box = el.querySelector('.cd-clock'); if (!box) return;
    const first = events.find(e => e.at > Date.now()); if (!first) return;
    const t = digits(first.at - Date.now());
    const str = `${t.d}|${pad(t.h)}|${pad(t.m)}|${pad(t.s)}`;
    if (str === lastDigits) return;
    const prev = lastDigits.split('|'); lastDigits = str;
    const parts = str.split('|'), labels = ['days', 'hours', 'min', 'sec'];
    if (!box.children.length) box.innerHTML = parts.map((v, i) => `<div class="cd-unit"><div class="cd-d">${tiles(v)}</div><div class="cd-l">${labels[i]}</div></div>`).join('');
    else parts.forEach((v, i) => {
      if (v === prev[i]) return;
      const d = box.children[i].querySelector('.cd-d'); d.innerHTML = tiles(v);
      d.querySelectorAll('.cd-tile').forEach(t => t.animate([{ transform: 'rotateX(80deg)', opacity: .3 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'ease-out' }));
    });
  }

  TB.panel({
    id: 'countdown', title: 'Countdowns', kicker: 'Coming up',
    html: '<div class="cd"></div>',
    init(e) { el = e; build(); },
    prepare() { const p = nowIn(tz); if (builtFor !== `${p.year}-${p.month}-${p.day}`) build(); return render(); },
    tick,
  });
})();
