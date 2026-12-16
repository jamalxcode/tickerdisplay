// On this day: one moment from history on today's date (Wikipedia), a new one each time the
// panel comes round — Kuwait's own history first. The year counts up as it appears.
(() => {
  const { esc, loc, nowIn } = TB;
  let el, data = null, n = -1;

  async function load() {
    const today = (() => { const p = nowIn(loc.tz); return `${p.month}-${p.day}`; })();
    if (data && data.date === today) return;
    const d = await TB.json('/onthisday');
    if (d && d.items && d.items.length) { data = d; n = -1; }
  }

  function render() {
    const it = data.items[n = (n + 1) % data.items.length];
    const year = +it.year, yearNow = +nowIn(loc.tz).year, ago = yearNow - year;
    const yearTxt = year < 0 ? `${-year} BC` : String(year);
    el.querySelector('.otd').innerHTML = `
      <div class="oyear">${year > 0 ? `<span data-num="${year}" data-from="${Math.max(0, year - 300)}">${year}</span>` : esc(yearTxt)}
        <div class="oago">${ago > 0 ? `${ago.toLocaleString('en-US')} years ago today` : 'this year'}</div></div>
      <div class="obody">
        <div class="okick">${it.kuwait ? '<span class="kw">KUWAIT</span>' : ''}ON THIS DAY · ${esc(data.label.toUpperCase())}</div>
        <div class="otext">${esc(it.text.replace(/\s*\((pictured|depicted|audio featured|[^)]*pictured)\)/g, ''))}</div>
        ${it.title ? `<div class="otitle">${esc(it.title)}${it.desc ? ` — <span>${esc(it.desc)}</span>` : ''}</div>` : ''}
      </div>
      ${it.thumb ? `<div class="othumb st" style="--i:2;background-image:url('${esc(it.thumb)}')"></div>` : ''}`;
  }

  TB.panel({
    id: 'onthisday', title: 'On this day', kicker: 'History',
    html: '<div class="otd"></div>',
    init(e) { el = e; load(); },
    async prepare() { await load(); if (!data) return false; render(); return true; },
  });
})();
