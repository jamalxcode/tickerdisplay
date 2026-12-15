// Calendar: the next meeting with a countdown (amber 5 min before, red once it starts),
// a 12-hour timeline of today's events, and all-day events. Data from Tickerbar Helper.
// Also raises the "meeting in 5 minutes" takeover.
(() => {
  const { esc } = TB;
  let el, agenda = null;
  const HOURS = 12;   // timeline span
  const fmtT = d => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: TB.loc.tz });
  const until = ms => { const m = Math.round(ms / 60000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`; };

  function events() {
    return ((agenda && agenda.events) || []).map(e => ({ ...e, s: new Date(e.start), e: new Date(e.end) }))
      .sort((a, b) => a.s - b.s);
  }
  const timed = () => events().filter(e => !e.all_day);
  // the meeting on now, or the next one in the coming 36 hours
  function nextUp() {
    const now = Date.now();
    return timed().find(e => e.e > now && e.s - now < 36 * 3600e3);
  }

  function render() {
    const now = Date.now(), n = nextUp(), box = el.querySelector('.cal-next');
    if (agenda && agenda.calendar_access !== 'granted') {
      el.querySelector('.panels').innerHTML = `<div class="notice">Allow <b>Tickerbar Helper</b> to use your calendar:<br>System Settings → Privacy &amp; Security → Calendars</div>`;
      return;
    }
    box.classList.remove('soon', 'live');
    if (n) {
      const live = n.s <= now, left = n.s - now;
      box.classList.add(live ? 'live' : left <= 5 * 60e3 ? 'soon' : 'x');
      const sameDay = new Date(n.s).toDateString() === new Date().toDateString();
      box.innerHTML = `<div class="cap"><span style="width:12px;height:12px;border-radius:50%;background:${n.color}"></span>${live ? 'Happening now' : 'Next up'}${n.calendar.includes('@') ? '' : ' · ' + esc(n.calendar)}</div>
        <div class="t">${esc(n.title)}</div>
        <div class="w ${live ? 'now' : ''}">${live ? `Started ${until(now - n.s)} ago · ends ${fmtT(n.e)}` : `in ${until(left)} · ${sameDay ? '' : 'tomorrow '}${fmtT(n.s)}–${fmtT(n.e)}`}</div>
        ${n.location ? `<div class="l">📍 ${esc(n.location)}</div>` : ''}`;
    } else box.innerHTML = `<div class="cap">Next up</div><div class="t" style="color:var(--muted)">Nothing scheduled</div>`;

    // timeline: from 1 hour ago to HOURS ahead
    const tl = el.querySelector('.tl'), w = tl.clientWidth, t0 = now - 3600e3, t1 = t0 + HOURS * 3600e3;
    const x = t => (t - t0) / (t1 - t0) * w;
    let html = '';
    const firstHour = Math.ceil(t0 / 3600e3) * 3600e3;
    for (let t = firstHour; t < t1; t += 3600e3) html += `<div class="hourmark" style="left:${x(t)}px">${fmtT(new Date(t))}</div>`;
    const lanes = [];   // stack overlapping events in up to 2 lanes
    timed().filter(e => e.e > t0 && e.s < t1).forEach((e, i) => {
      let lane = lanes.findIndex(end => end <= e.s);
      if (lane < 0) { lane = lanes.length; lanes.push(0); }
      lanes[lane] = e.e;
      if (lane > 1) return;
      const l = Math.max(0, x(e.s)), r = Math.min(w, x(e.e));
      html += `<div class="ev st" style="--i:${i};left:${l}px;width:${Math.max(6, r - l - 4)}px;top:${36 + lane * 66}px;background:${e.color}cc">
        ${esc(e.title)}<small>${fmtT(e.s)}–${fmtT(e.e)}</small></div>`;
    });
    html += `<div class="nowline" style="left:${x(now)}px"></div>`;
    tl.innerHTML = html;
    const today = new Date().toDateString();
    el.querySelector('.allday').innerHTML = events().filter(e => e.all_day && e.s.toDateString() <= today && e.e > now).slice(0, 6)
      .map(e => `<span style="background:${e.color}">${esc(e.title)}</span>`).join('');
  }

  async function load() {
    const d = await TB.json('/agenda');
    if (d) agenda = d;
    meetingAlert();
  }

  function meetingAlert() {
    const mins = TB.breaking.meeting_minutes;
    if (!(mins > 0)) return;
    const now = Date.now();
    timed().filter(e => e.s - now <= mins * 60e3 && e.s - now > 30e3).forEach(e => TB.alert({
      key: `meeting:${e.title}:${e.start}`, tag: 'MEETING', tag2: `IN ${Math.ceil((e.s - now) / 60e3)} MIN`, color: '#d97706',
      kicker: `${e.calendar.includes('@') ? 'Calendar' : e.calendar} · ${fmtT(e.s)}–${fmtT(e.e)}`, head: e.title, meta: e.location ? '📍 ' + e.location : '',
    }));
  }

  TB.panel({
    id: 'calendar', title: 'Calendar', kicker: 'Your day', sub: () => new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }),
    html: `<div class="panels"><section class="cal-next"></section>
      <section class="cal-line"><div class="cap">Next ${HOURS} hours</div><div class="allday"></div><div class="tl"></div></section></div>`,
    init(e) { el = e; load(); setInterval(load, 30000); },
    async prepare() {
      await load();
      if (!agenda) return false;
      if (agenda.calendar_access !== 'granted') { render(); return true; }   // show how to allow it
      if (!nextUp() && !events().some(e => e.all_day)) return false;        // nothing coming up: skip
      render(); return true;
    },
    tick() { if (Date.now() % 5000 < 200) render(); },
  });
})();
