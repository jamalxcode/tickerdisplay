// Guess the flag: a flag and four countries; a countdown runs out, then the answer is revealed
// with its Arabic name and capital. Two rounds each time the panel comes round.
(() => {
  const { esc } = TB;
  // [ISO code, English, Arabic, capital, region]
  const C = [
    ['KW', 'Kuwait', 'الكويت', 'Kuwait City', 'me'], ['SA', 'Saudi Arabia', 'السعودية', 'Riyadh', 'me'], ['AE', 'United Arab Emirates', 'الإمارات', 'Abu Dhabi', 'me'],
    ['QA', 'Qatar', 'قطر', 'Doha', 'me'], ['BH', 'Bahrain', 'البحرين', 'Manama', 'me'], ['OM', 'Oman', 'عُمان', 'Muscat', 'me'], ['YE', 'Yemen', 'اليمن', 'Sanaa', 'me'],
    ['IQ', 'Iraq', 'العراق', 'Baghdad', 'me'], ['JO', 'Jordan', 'الأردن', 'Amman', 'me'], ['LB', 'Lebanon', 'لبنان', 'Beirut', 'me'], ['SY', 'Syria', 'سوريا', 'Damascus', 'me'],
    ['PS', 'Palestine', 'فلسطين', 'Jerusalem', 'me'], ['EG', 'Egypt', 'مصر', 'Cairo', 'af'], ['LY', 'Libya', 'ليبيا', 'Tripoli', 'af'], ['TN', 'Tunisia', 'تونس', 'Tunis', 'af'],
    ['DZ', 'Algeria', 'الجزائر', 'Algiers', 'af'], ['MA', 'Morocco', 'المغرب', 'Rabat', 'af'], ['SD', 'Sudan', 'السودان', 'Khartoum', 'af'], ['MR', 'Mauritania', 'موريتانيا', 'Nouakchott', 'af'],
    ['SO', 'Somalia', 'الصومال', 'Mogadishu', 'af'], ['DJ', 'Djibouti', 'جيبوتي', 'Djibouti', 'af'], ['KM', 'Comoros', 'جزر القمر', 'Moroni', 'af'],
    ['TR', 'Turkey', 'تركيا', 'Ankara', 'me'], ['IR', 'Iran', 'إيران', 'Tehran', 'me'], ['PK', 'Pakistan', 'باكستان', 'Islamabad', 'as'], ['IN', 'India', 'الهند', 'New Delhi', 'as'],
    ['BD', 'Bangladesh', 'بنغلاديش', 'Dhaka', 'as'], ['LK', 'Sri Lanka', 'سريلانكا', 'Sri Jayawardenepura Kotte', 'as'], ['NP', 'Nepal', 'نيبال', 'Kathmandu', 'as'],
    ['CN', 'China', 'الصين', 'Beijing', 'as'], ['JP', 'Japan', 'اليابان', 'Tokyo', 'as'], ['KR', 'South Korea', 'كوريا الجنوبية', 'Seoul', 'as'], ['MN', 'Mongolia', 'منغوليا', 'Ulaanbaatar', 'as'],
    ['TH', 'Thailand', 'تايلاند', 'Bangkok', 'as'], ['VN', 'Vietnam', 'فيتنام', 'Hanoi', 'as'], ['MY', 'Malaysia', 'ماليزيا', 'Kuala Lumpur', 'as'], ['SG', 'Singapore', 'سنغافورة', 'Singapore', 'as'],
    ['ID', 'Indonesia', 'إندونيسيا', 'Jakarta', 'as'], ['PH', 'Philippines', 'الفلبين', 'Manila', 'as'], ['KZ', 'Kazakhstan', 'كازاخستان', 'Astana', 'as'], ['UZ', 'Uzbekistan', 'أوزبكستان', 'Tashkent', 'as'],
    ['AZ', 'Azerbaijan', 'أذربيجان', 'Baku', 'as'], ['GE', 'Georgia', 'جورجيا', 'Tbilisi', 'eu'], ['MV', 'Maldives', 'جزر المالديف', 'Malé', 'as'], ['BT', 'Bhutan', 'بوتان', 'Thimphu', 'as'],
    ['GB', 'United Kingdom', 'المملكة المتحدة', 'London', 'eu'], ['FR', 'France', 'فرنسا', 'Paris', 'eu'], ['DE', 'Germany', 'ألمانيا', 'Berlin', 'eu'], ['IT', 'Italy', 'إيطاليا', 'Rome', 'eu'],
    ['ES', 'Spain', 'إسبانيا', 'Madrid', 'eu'], ['PT', 'Portugal', 'البرتغال', 'Lisbon', 'eu'], ['NL', 'Netherlands', 'هولندا', 'Amsterdam', 'eu'], ['BE', 'Belgium', 'بلجيكا', 'Brussels', 'eu'],
    ['CH', 'Switzerland', 'سويسرا', 'Bern', 'eu'], ['AT', 'Austria', 'النمسا', 'Vienna', 'eu'], ['SE', 'Sweden', 'السويد', 'Stockholm', 'eu'], ['NO', 'Norway', 'النرويج', 'Oslo', 'eu'],
    ['DK', 'Denmark', 'الدنمارك', 'Copenhagen', 'eu'], ['FI', 'Finland', 'فنلندا', 'Helsinki', 'eu'], ['IS', 'Iceland', 'آيسلندا', 'Reykjavík', 'eu'], ['IE', 'Ireland', 'أيرلندا', 'Dublin', 'eu'],
    ['PL', 'Poland', 'بولندا', 'Warsaw', 'eu'], ['CZ', 'Czechia', 'التشيك', 'Prague', 'eu'], ['GR', 'Greece', 'اليونان', 'Athens', 'eu'], ['HR', 'Croatia', 'كرواتيا', 'Zagreb', 'eu'],
    ['UA', 'Ukraine', 'أوكرانيا', 'Kyiv', 'eu'], ['RO', 'Romania', 'رومانيا', 'Bucharest', 'eu'], ['HU', 'Hungary', 'المجر', 'Budapest', 'eu'], ['EE', 'Estonia', 'إستونيا', 'Tallinn', 'eu'],
    ['MT', 'Malta', 'مالطا', 'Valletta', 'eu'], ['CY', 'Cyprus', 'قبرص', 'Nicosia', 'eu'], ['BA', 'Bosnia and Herzegovina', 'البوسنة والهرسك', 'Sarajevo', 'eu'], ['AL', 'Albania', 'ألبانيا', 'Tirana', 'eu'],
    ['US', 'United States', 'الولايات المتحدة', 'Washington, D.C.', 'am'], ['CA', 'Canada', 'كندا', 'Ottawa', 'am'], ['MX', 'Mexico', 'المكسيك', 'Mexico City', 'am'], ['BR', 'Brazil', 'البرازيل', 'Brasília', 'am'],
    ['AR', 'Argentina', 'الأرجنتين', 'Buenos Aires', 'am'], ['CL', 'Chile', 'تشيلي', 'Santiago', 'am'], ['CO', 'Colombia', 'كولومبيا', 'Bogotá', 'am'], ['PE', 'Peru', 'بيرو', 'Lima', 'am'],
    ['UY', 'Uruguay', 'الأوروغواي', 'Montevideo', 'am'], ['JM', 'Jamaica', 'جامايكا', 'Kingston', 'am'], ['CU', 'Cuba', 'كوبا', 'Havana', 'am'], ['PA', 'Panama', 'بنما', 'Panama City', 'am'],
    ['NG', 'Nigeria', 'نيجيريا', 'Abuja', 'af'], ['KE', 'Kenya', 'كينيا', 'Nairobi', 'af'], ['ET', 'Ethiopia', 'إثيوبيا', 'Addis Ababa', 'af'], ['ZA', 'South Africa', 'جنوب أفريقيا', 'Pretoria', 'af'],
    ['GH', 'Ghana', 'غانا', 'Accra', 'af'], ['SN', 'Senegal', 'السنغال', 'Dakar', 'af'], ['TZ', 'Tanzania', 'تنزانيا', 'Dodoma', 'af'], ['RW', 'Rwanda', 'رواندا', 'Kigali', 'af'],
    ['CM', 'Cameroon', 'الكاميرون', 'Yaoundé', 'af'], ['CI', "Côte d'Ivoire", 'ساحل العاج', 'Yamoussoukro', 'af'], ['MG', 'Madagascar', 'مدغشقر', 'Antananarivo', 'af'], ['UG', 'Uganda', 'أوغندا', 'Kampala', 'af'],
    ['AU', 'Australia', 'أستراليا', 'Canberra', 'oc'], ['NZ', 'New Zealand', 'نيوزيلندا', 'Wellington', 'oc'], ['FJ', 'Fiji', 'فيجي', 'Suva', 'oc'], ['PG', 'Papua New Guinea', 'بابوا غينيا الجديدة', 'Port Moresby', 'oc'],
  ];
  const ASK = 8000, SHOW = 4500;
  const flag = iso => String.fromCodePoint(...[...iso].map(c => 0x1F1E6 + c.charCodeAt(0) - 65));
  let el, round = null, used = [];

  const pick = () => {
    if (used.length > C.length - 4) used = [];
    let c; do { c = C[Math.floor(Math.random() * C.length)]; } while (used.includes(c[0]));
    used.push(c[0]);
    return c;
  };

  function newRound() {
    const c = pick();
    // three wrong answers, mostly from the same part of the world so it's not too easy
    const near = C.filter(x => x !== c && x[4] === c[4]), far = C.filter(x => x !== c && x[4] !== c[4]);
    const wrong = [];
    while (wrong.length < 3) {
      const src = wrong.length < 2 && near.length > 2 ? near : far, x = src[Math.floor(Math.random() * src.length)];
      if (!wrong.includes(x)) wrong.push(x);
    }
    const opts = [c, ...wrong].sort(() => Math.random() - .5);
    round = { c, t0: Date.now(), revealed: false };
    el.querySelector('.flagq').innerHTML = `
      <div class="fq-flag st" style="--i:0">${flag(c[0])}</div>
      <div class="fq-body">
        <div class="fq-kick">GUESS THE FLAG <span dir="rtl">· خمّن العلم</span></div>
        <div class="fq-opts">${opts.map((o, i) => `<div class="fq-opt st" style="--i:${i + 1}" data-ok="${o === c}"><b>${'ABCD'[i]}</b>${esc(o[1])}</div>`).join('')}</div>
        <div class="fq-timer"><i></i></div>
        <div class="fq-ans"><span class="en"></span><span class="ar" dir="rtl"></span><span class="cap"></span></div>
      </div>`;
  }

  function reveal() {
    round.revealed = true;
    const c = round.c, root = el.querySelector('.flagq');
    root.classList.add('revealed');
    root.querySelector('.fq-ans .en').textContent = c[1];
    root.querySelector('.fq-ans .ar').textContent = c[2];
    root.querySelector('.fq-ans .cap').textContent = `Capital: ${c[3]}`;
  }

  TB.panel({
    id: 'flags', title: 'Guess the flag', kicker: 'Play along',
    html: '<div class="flagq"></div>',
    init(e) { el = e; },
    prepare() { el.querySelector('.flagq').classList.remove('revealed'); newRound(); return true; },
    tick() {
      if (!round) return;
      const t = Date.now() - round.t0;
      const bar = el.querySelector('.fq-timer i');
      if (bar) bar.style.width = Math.max(0, 100 - t / ASK * 100) + '%';
      if (!round.revealed && t >= ASK) reveal();
      if (t >= ASK + SHOW) { el.querySelector('.flagq').classList.remove('revealed'); newRound(); TB.countUp(el); }
    },
  });
})();
