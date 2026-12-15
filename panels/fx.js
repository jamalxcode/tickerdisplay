// Currency board: the Kuwaiti dinar against major and Gulf currencies, plus gold per gram in KWD.
(() => {
  const { num } = TB;
  const FLAGS = { USD: '🇺🇸', EUR: '🇪🇺', GBP: '🇬🇧', SAR: '🇸🇦', AED: '🇦🇪', QAR: '🇶🇦', BHD: '🇧🇭', OMR: '🇴🇲',
    EGP: '🇪🇬', INR: '🇮🇳', JPY: '🇯🇵', TRY: '🇹🇷', CHF: '🇨🇭', CNY: '🇨🇳' };
  let el;
  const dec = v => v >= 100 ? 1 : v >= 10 ? 2 : 3;

  async function load() {
    const d = await TB.json('/fx');
    if (!d || !d.rates) return false;
    const usd = d.rates.USD;
    const g = d.gold;
    el.querySelector('.gold').innerHTML = g ? `
      <div class="cap">Gold in Kuwait · KWD per gram</div>
      <div class="karats">${[['24K', g.k24], ['22K', g.k22], ['21K', g.k21], ['18K', g.k18]].map(([k, v], i) => `
        <div class="karat st" style="--i:${i}"><div class="k">${k}</div><div class="v">${num(v, 3)}</div><div class="u">KWD / g</div></div>`).join('')}</div>
      <div class="gold-line">Gold <b>$${TB.money(g.usd_oz, 0)}</b>/oz <span class="${g.change >= 0 ? 'up' : 'down'}">${g.change >= 0 ? '▲' : '▼'} ${Math.abs(g.change).toFixed(2)}%</span>
        ${d.silver ? ` · Silver <b>$${d.silver.usd_oz.toFixed(2)}</b> <span class="${d.silver.change >= 0 ? 'up' : 'down'}">${d.silver.change >= 0 ? '▲' : '▼'} ${Math.abs(d.silver.change).toFixed(2)}%</span>` : ''}
</div>`
      : '<div class="loading">Gold price unavailable</div>';
    const codes = d.codes.filter(c => c !== 'USD').slice(0, 14);
    el.querySelector('.fxgrid').innerHTML = `<div class="cap">1 Kuwaiti dinar buys · updated ${new Date(d.updated * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</div>` +
      ['USD', ...codes].slice(0, 14).map((c, i) => {
        const v = d.rates[c];
        return `<div class="fx st" style="--i:${i}"><div class="c"><span>${FLAGS[c] || ''}</span>${c}</div>
          <div class="v">${num(v, dec(v), v >= 1000)}</div><div class="r">1 ${c} = ${(1 / v).toFixed(v > 100 ? 5 : 4)} KD</div></div>`;
      }).join('');
    return true;
  }

  TB.panel({
    id: 'fx', title: 'Dinar & gold', kicker: 'Currency board', sub: 'KWD rates',
    html: `<div class="panels"><section class="gold"></section><section class="fxgrid"></section></div>`,
    init(e) { el = e; },
    prepare: load,
  });
})();
