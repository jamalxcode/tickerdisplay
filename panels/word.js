// Words: Arabic ↔ English, a new card each time the panel comes round —
// Gulf words and phrases, English words that came from Arabic, and stars with Arabic names.
(() => {
  const { esc, loc, nowIn } = TB;
  let el, words = null, n = -1;
  const KIND = {
    word: ['ARABIC WORD OF THE DAY', 'كلمة اليوم'],
    from: ['ENGLISH WORDS FROM ARABIC', 'كلمات إنجليزية أصلها عربي'],
    star: ['STARS WITH ARABIC NAMES', 'نجوم بأسماء عربية'],
  };

  function render() {
    const w = words[n = (n + 1) % words.length], [k, kar] = KIND[w.kind] || KIND.word;
    el.querySelector('.word').innerHTML = `
      <div class="wkick"><span>${k}</span><span dir="rtl">${kar}</span></div>
      <div class="wmain">
        <div class="wen st" style="--i:0">${esc(w.en)}</div>
        <div class="warrow st" style="--i:1">${w.kind === 'word' ? '⟷' : '⟵'}</div>
        <div class="war st" style="--i:2" dir="rtl" lang="ar">${esc(w.ar)}</div>
      </div>
      <div class="wfoot"><span class="wtr">${esc(w.tr)}</span><span class="wnote">${esc(w.note)}</span></div>`;
  }

  TB.panel({
    id: 'word', title: 'Word of the day', kicker: 'Arabic ↔ English',
    html: '<div class="word"></div>',
    async init(e) {
      el = e;
      words = await TB.json('panels/words.json');
      // start the day somewhere different, so each day opens with a new word
      if (words) { const p = nowIn(loc.tz), day = Math.floor(Date.UTC(p.year, p.month - 1, p.day) / 864e5); n = (day * 7) % words.length - 1; }
    },
    prepare() { if (!words || !words.length) return false; render(); return true; },
  });
})();
