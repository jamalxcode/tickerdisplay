# Ticker Display

<img src="docs/icon.png" width="96" align="right" alt="Tickerbar icon">

A CNBC-style information bar for a slim **1920×480** display on macOS: a fixed clock bar on top, a
news crawl along the bottom, and a middle section that rotates between live market tapes and eighteen
other displays — markets, weather and prayer, your day, and things for visitors to enjoy — with fifteen transition
styles and a breaking-news takeover.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ LIVE 20:07:28  NYSE OPEN        ₿ BTC $44,940 ▼ −3.8%     NY 12:07  LDN 17:07 │  status bar (fixed)
├──────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│   rotating panels: Markets → Today → On this day → Bitcoin → Earth → …       │  stage (~1920×303)
│                                                                              │
├──────────────────────────────────────────────────────────────────────────────┤
│ TOP NEWS  KUWAIT  The Jerusalem Post  As Iran attacks Kuwait, Iraq looks …   │  news crawl (fixed)
└──────────────────────────────────────────────────────────────────────────────┘
```

It runs as **Tickerbar.app**, a menu bar app written in Go: it shows the bar full-screen on the slim display
by itself (no browser), and its menu picks the displays, transitions, alerts and screen, turns on **Visitor mode**
for a bar that faces people across your desk, and installs updates.

**Docs:** [upgrading](docs/upgrading.md) · [changelog](CHANGELOG.md) · [design notes](docs/design-notes.md) — the ideas we
considered and why things are the way they are · [conversation log](docs/conversation.md) — how this version was built.

## What it shows

**Always on screen**
- **Status bar:** clock, NYSE open / pre-market / after-hours / closed, live BTC price (Binance, Coinbase fallback), world clocks, date
- **News crawl:** 28 RSS sources, prioritised by region — Kuwait → neighbours (Saudi Arabia, Iraq) → Arab world → Iran → wider region → general — with coloured region badges and English + Arabic keyword matching

**Rotating panels** (in the order of `modes` in `config.json`)

| id | Panel | Shows | Data |
|---|---|---|---|
| `markets` | Markets | Three TradingView ticker tapes: markets & FX, top 6 crypto, top 30 commodities | TradingView |
| `today` | Today | Weather, feels-like, wind, UV, sunrise/sunset, air quality + dust, next 14 hours, prayer times with countdown and Hijri date | Open-Meteo, Aladhan |
| `btc` | Bitcoin | 24 hours of 15-minute candles with volume, the live price, 24h high/low/volume | Binance |
| `calendar` | Calendar | The next meeting with a countdown (amber 5 min before, red once it starts), a 12-hour timeline, all-day events. Skipped when nothing is coming up | macOS Calendar |
| `heatmap` | Heatmap | S&P 500 sectors sized by weight, top 30 crypto sized by market cap, coloured by today's move | Yahoo Finance, CoinGecko |
| `fx` | Dinar & gold | Gold per gram in KWD (24K/22K/21K/18K), gold and silver in USD, 1 KWD against 14 currencies | open.er-api.com, Yahoo Finance |
| `clocks` | World clocks | Six analog clocks, each tinted by the sky there right now (day, golden hour, twilight, night) | computed locally |
| `tasks` | To do | Open Reminders and `tasks.md`, overdue first. Skipped when there are none | macOS Reminders, `tasks.md` |
| `flights` | Airspace | Live radar of aircraft around Kuwait International, with airline, altitude, speed, distance and landing / departing / overflight | adsb.lol (adsb.fi fallback) |
| `music` | Now playing | Spotify or Apple Music: cover art, title, artist, progress. Only while something is playing | Spotify / Music, iTunes cover art |
| `system` | Your Mac | CPU, memory and network with sparklines, disk free, battery, uptime, busiest apps | macOS |
| `onthisday` | On this day | A moment from history on today's date with its picture, the year counting up; Kuwait's own history first; violent or grim events left out | Wikipedia |
| `word` | Word of the day | Arabic ↔ English: Gulf words and phrases, English words that came from Arabic, stars with Arabic names (`panels/words.json`) | curated list |
| `earth` | Earth right now | Dot-matrix world map lit by the real sun — day, golden hour, night, city lights — share of land in daylight, the next sunset and sunrise | computed locally, Natural Earth outlines |
| `quakes` | Earthquakes | Every magnitude 2.5+ quake in the last 24 hours on the map (recent ones pulse), the strongest four, the nearest to Kuwait | USGS |
| `flags` | Guess the flag | A flag and four countries; the timer runs out and the answer is revealed with its Arabic name and capital. Two rounds a visit | built in |
| `sky` | Sky tonight | The moon's phase drawn, moonrise/set, next full or new moon; which planets are up and where to look; sunset, sunrise, Hijri date and the next Islamic month | computed locally |
| `countdown` | Countdowns | Flip-digit countdown to the next of Ramadan, Eid al-Fitr, Eid al-Adha, Islamic New Year, the Prophet's Birthday, Isra' & Mi'raj, National Day, Liberation Day, New Year — plus your own `countdowns` | computed locally (Umm al-Qura calendar) |
| `skyline` | Kuwait skyline | Ambient scene: the sky follows the real sun and moon over the Kuwait Towers, Liberation Tower and Al Hamra; windows light up at night; a dhow crosses the bay | drawn in code |

**Transitions** between panels (tick any number in the menu's **Transitions**, or `transition` / `transitions` in `config.json`):

| id | Transition |
|---|---|
| `wipe` | (default) a red newsroom bar sweeps across naming the next panel |
| `flap` | split-flap tiles spell the next panel; with `hourly_flap` on, the first switch after each hour uses it |
| `push`, `roll`, `fade` | slide sideways, roll up, cross-fade |
| `shatter` | the panel cracks from an impact point and falls away in shards |
| `trivision` | 18 vertical slats turn in a wave, like a stadium tri-vision billboard |
| `glitch` | half a second of TV breakdown — colour split, tearing, static — then a clean cut |
| `pixels` | the panel turns into LED tiles that blow away left to right |
| `cube` | the bar is a long cube that tumbles up to the next face |
| `hyperspace` | the panel zooms away into star streaks; the next bursts out of the centre |
| `sweep` | a bright band of light sweeps across, revealing the next panel behind it |
| `mosaic` | a card-stunt wave of tiles spells the next panel's name, then flips away |
| `curtain` | red theatre curtains close, the next panel's name appears in gold, they open |
| `fireworks` | rockets burst over the darkened bar. Also used automatically into Countdowns on Eid, National Day and New Year |

Effects that break the panel into pieces (shatter, tri-vision) show the TradingView tapes as dark strips for that second.
As a panel is revealed its numbers count up and its cells pop in one by one.

**Breaking takeover** — interrupts the rotation (which pauses and resumes where it left off), each alert shown once:

| Trigger | Setting in `breaking` | Default |
|---|---|---|
| A headline from the chosen news tier newer than N minutes | `news_region`, `news_minutes` | `KUWAIT`, 10 |
| BTC moves more than N% within an hour | `btc_move_pct` | 2 |
| N minutes before each prayer | `prayer_minutes` | 10 |
| Air quality at or above a US AQI level (once a day) | `aqi` | 150 |
| N minutes before a calendar event | `meeting_minutes` | 5 |

Set any of them to `0` to turn it off; `seconds` is how long a takeover stays up (default 15).

## Requirements

- macOS 14 or later, with the bar display connected and set to **landscape** (see [Setting up the display](#setting-up-the-display))
- [Go](https://go.dev) 1.27+ — `brew install go`. No third-party Go packages
- Xcode Command Line Tools (the app has a little Objective-C for the menu bar and window) — `xcode-select --install`

## Install on a new Mac

```bash
git clone https://github.com/jamalxcode/tickerdisplay.git ~/code/tickerdisplay
cd ~/code/tickerdisplay
./install.sh      # builds Tickerbar.app into /Applications and starts it
```

The bar icon appears in the menu bar and the ticker opens on the bar display. Tickerbar opens at login by
itself (untick **Open at Login** in its menu to stop that). The first time, macOS asks whether **Tickerbar** may
use your **Calendars** and **Reminders**, and (when music is playing) control **Spotify** / **Music**. Allow them
for those panels; you can change this later in System Settings → Privacy & Security. Each Mac asks once, and
again after an update that rebuilds the app.

## The menu

| Item | What it does |
|---|---|
| **Bars ▸** | Every bar display, numbered left to right, with 🔒 (yours) or 👁 (visitors). Each has **For Me / For Visitors / Don't Use**, **Hide This Bar**, **Rename…** and **Show Its Number** — see *Several bars* below |
| **Hide Bars / Show Bars** | Take the ticker off every bar and put it back |
| **Reload Bars** | Start the pages fresh |
| **Displays ▸** | Tick the displays that rotate (Markets, Today, Bitcoin, Calendar, Heatmap, Dinar & gold, World clocks, To do, Airspace, Now playing, Your Mac). **Show All** ticks them all again |
| **Transitions ▸** | Tick one or more of newsroom wipe, split-flap, push, roll and fade; with several ticked they take turns, or pick at random with **Shuffle**. Plus the split-flap on the hour |
| **Alerts ▸** | Turn each breaking takeover on or off: Kuwait news, Bitcoin moves, prayer times, air quality, meetings. **Show a Test Alert** shows one now |
| **Check for Updates… / Install Update (n new)…** | Looks at GitHub (also on its own every 6 hours), lists what's new, and installs it |
| **Open at Login** | Start Tickerbar when you log in |
| **Open Project Folder**, **Edit config.json** | For changes the menu doesn't cover |

### Several bars

Tickerbar puts the ticker on every bar display it finds: anything named like the LC0801 (`display_name` in
`config.json`) or at least 2.5 times as wide as it is tall, other than your main screen. Any other screen can be added
under **Bars ▸ Use Another Screen as a Bar**.

- **Numbered and remembered.** Each bar gets a number (left to right, the first time it's seen) and keeps its number,
  name and choices across restarts and re-plugging. Identical panels with no serial number are told apart by their
  place among their twins, so keep them in the same order.
- **Identify Bars** shows each bar's big number, name and role across it for 5 seconds.
- **New bars start as visitor bars.** When a bar Tickerbar hasn't seen is plugged in, it shows its number and asks:
  *Visitors · Me · Don't Use*. Until you answer, it hides private information.
- **Corner icon:** 🔒 on your bars, 👁 on visitor bars (with the bar's number when there are several).
- **Same Displays on Every Bar** (on by default). Untick it and each bar gets its own **Displays on This Bar** menu.
- **Visitor Mode During Meetings with Guests:** while a calendar meeting with other attendees is on, your own bars
  hide private information too, and come back afterwards.

The first bar after updating from the one-bar version keeps your old choice (visitor mode or not).

### Visitor mode

Set a bar to **For Visitors** when it faces visitors. Only these panels are shown: Today (weather & prayer), Heatmap, World
clocks, On this day, Word of the day, Earth, Earthquakes, Guess the flag, Sky tonight, Countdowns and the Kuwait skyline.
Calendar, To do, Now playing and Your Mac are private: the server refuses their data to a visitor bar outright (each
bar's page carries its bar's key, so this works bar by bar, not just the page hiding them), and the meeting alert is
off. The **Displays** menu marks the panels visitor bars leave out.

- `"visitor_mode": true` in `config.json` makes every bar a visitor bar on every Mac using that config.
- `"visitor_panels": [...]` changes which panels count as visitor-friendly; the four private ones can never be added.

Your menu choices are kept in `~/Library/Application Support/Tickerbar/settings.json`, apart from `config.json`,
so updates never clash with them. The app's log is in the same folder (`tickerbar.log`).

## Updating (e.g. on the Mac mini)

Choose **Install Update** in the Tickerbar menu. It pulls the latest code for the branch you're on, reloads the bar,
and — when the app's own code changed — rebuilds Tickerbar.app and restarts it. From a terminal it's the same as:

```bash
cd ~/code/tickerdisplay && ./update.sh
```

The weekly crypto refresh's edits to `config.json` are backed up and redone automatically; other local edits stop
the update and are shown in the message. `./update.sh main` switches to another branch first.

### First time on the Mac mini (or any Mac still on the Brave version)

Run this once on that Mac:

```bash
cd ~/code/tickerdisplay && git checkout -- config.json && git switch main && git pull && ./install.sh
```

Then, at that Mac, allow **Tickerbar** to use **Calendars** and **Reminders** when macOS asks (and Spotify / Music
the first time music plays). From then on, updates come from **Install Update** in the Tickerbar menu.

Tickerbar removes the old login, watchdog and weekly jobs and closes the Brave window the first time it runs.
The full checklist is in **[docs/upgrading.md](docs/upgrading.md)**; what changed in each version is in **[CHANGELOG.md](CHANGELOG.md)**.

## When something goes wrong

Tickerbar is built to keep the bar on screen by itself:

| What happens | What Tickerbar does |
|---|---|
| The app crashes | With **Open at Login** on, macOS starts it again within seconds (Quit and `stop.sh` stop it for good) |
| A bar's page freezes or shows an error | Each bar checks in every 20 seconds; one that's silent for ~2 minutes is reloaded, then rebuilt if that didn't help (then retried every 10 minutes) |
| The page can't reach the server | It keeps trying, every few seconds at first |
| The network drops and comes back | The bars reload so the live tapes reconnect (at most every 10 minutes) |
| `config.json` has a typo | The bars keep the last version that worked; Tickerbar tells you the line, and reloads the bars once it's fixed |
| `settings.json` is damaged | It's kept as `settings.json.bad`; every bar starts as a visitor bar and Tickerbar asks about each |
| Spotify or Music doesn't answer | Now playing gives up after 3 seconds; the menu and bars aren't held up |
| GitHub can't be reached, or an update fails to build | Updates give up after a time limit; a failed update puts the folder back as it was, and the installed app is only replaced once the new one is complete |
| Something else is using port 8787 | The server keeps retrying; a second copy of Tickerbar quits instead of stacking another bar on top |

The log is `~/Library/Application Support/Tickerbar/tickerbar.log` (capped at 5 MB, one older copy kept).

## Everyday commands

Most things are in the menu. From the project folder:

```bash
./install.sh               # build Tickerbar.app, install it in /Applications and (re)start it
./update.sh                # pull the latest code; rebuilds and restarts the app if needed
./stop.sh                  # quit Tickerbar (open it again from Applications)
./tickerbar update-lists   # re-rank the top crypto now (the app also does it Sundays at noon)
./tickerbar serve          # only the server, for working on the page in a normal browser
```

The app finds bar displays by name (`display_name` in `config.json`, default `LC0801`) or shape (see
*Several bars*), follows them when displays are plugged in or rearranged, and reloads them when the Mac or the
displays wake. `./stop.sh` (or Quit) stops it for good; a crash doesn't — see *When something goes wrong*.

### Testing a panel

Open these in any browser while Tickerbar runs:

- `http://localhost:8787/?mode=heatmap` — hold one panel (any id from the table above)
- `http://localhost:8787/?transition=flap` — use one transition for every switch; then run `TB.next()` in the
  browser's console to switch straight away instead of waiting
- `http://localhost:8787/?breaking=test` — show a sample breaking takeover after 3 seconds
- `http://localhost:8787/?bar=<key>` — see the page exactly as that bar does, visitor rules included (the keys are in
  `settings.json` under `bars`; an unknown key behaves as a visitor bar)

## Setting up the display

The LC0801 bar panel reports itself as portrait (480×1920). Rotate it to landscape once — either in
System Settings → Displays → Rotation → 90°, or with [displayplacer](https://github.com/jakehilborn/displayplacer):

```bash
displayplacer list                                     # find the bar's id
displayplacer "id:<bar id> degree:90"                  # 270 if it comes out upside down
```

macOS remembers the rotation for that display.

## Customising (`config.json`)

| Key | What it does |
|---|---|
| `modes` | Rotation order and time on screen: `[{ "id": "today", "seconds": 25 }, …]`. To hide a panel, untick it in the menu |
| `countdowns` | Your own dates for the Countdowns panel: `[{ "name": "Summer holiday", "date": "2027-07-01", "icon": "🏖️" }]` (`"MM-DD"` repeats every year) |
| `visitor_mode`, `visitor_panels` | Visitor mode always on, and which panels visitors see (see [Visitor mode](#visitor-mode)) |
| `display_name` | Part of the bar display's name, for finding it automatically (default `LC0801`) |
| `transition` / `transitions`, `transition_shuffle`, `hourly_flap` | One transition style, or a list taken in turn (or at random with `transition_shuffle`); the hourly split-flap. Ticking styles in the menu overrides these on that Mac |
| `breaking` | Takeover triggers (table above) |
| `location` | `name`, `lat`, `lon`, `tz`, `prayer_method` ([Aladhan method](https://aladhan.com/calculation-methods); 9 = Kuwait) for Today |
| `world_clocks` | `[{ "name", "tz", "lat", "lon" }]` — up to six cities |
| `flights` | Radar centre and radius: `name`, `lat`, `lon`, `range_nm` |
| `rows` | Ticker tape rows (`[TradingView symbol, label]`) |
| `clocks` | Small clocks in the status bar |
| `news`, `news_priority`, `news_general_max`, `news_max_age_hours` | RSS sources, region tiers, limits |

The page reads `config.json` (with your menu choices applied) when it loads: choose **Reload Bars** after editing.
A mistake in the file doesn't blank the bars: they keep the last version that worked, and Tickerbar tells you the line. Scroll speed of the
news crawl is `--news-speed` at the top of `index.html`.

**Tasks without Reminders:** create `tasks.md` in this folder with lines like `- [ ] Call the bank`; open items show on the To do panel (it's git-ignored).

## How it's built

One Go program, `tickerbar`, built two ways: as **Tickerbar.app** (run with no arguments it's the menu bar app) and as a
command-line tool in this folder (`serve`, `update-lists`).

| Piece | Role |
|---|---|
| `app.go`, `settings.go`, `updater.go`, `icon.go` | The menu bar app: menu, your choices, updates, open at login, and the icons (drawn in code after the bar on the desk) |
| `bars.go` | Several bars: recognising each display, numbers, names, roles, the new-bar question, per-bar privacy and the meeting switch |
| `robust.go` | Staying up: restarting jobs after a panic, files written in one step, the last good `config.json`, the log, and the bar watchdog |
| `app_darwin.m`, `app.h` | The small Objective-C part (via cgo): the menu bar item, the full-screen bar window (a WebKit view), Calendar/Reminders (EventKit) and Spotify/Music (AppleScript) |
| `main.go`, `server.go`, `news.go`, `info.go`, `panels.go`, `fun.go`, `lists.go` | The local server on `127.0.0.1:8787`, running inside the app. Fetches news, weather, prices, flights and Mac stats in the background and serves them to the page as JSON |
| `index.html`, `stage.js`, `fx.js`, `panels/*.js`, `panels.css` | The display: a web page. `stage.js` runs the rotation, the classic transitions and takeovers; `fx.js` the ten showpiece transitions; each panel is one file in `panels/`. The app serves these live from this folder (and nothing else from it), so page changes need only **Reload Bars** |
| `build-app.sh`, `install.sh`, `update.sh`, `stop.sh` | Build and install the app (rebuilt only when its code changes), update from GitHub, quit |

Server endpoints: `/config.json` (with your menu choices and the asking bar's rules applied), `/alive` (bar heartbeats), `/news`, `/info` (weather, air, prayer), `/system`, `/markets`, `/btc`, `/fx`, `/agenda` (calendar,
reminders, tasks), `/music`, `/flights`, `/quakes`, `/onthisday`, `/geo/land` (world outlines, cached in Application Support).
`panels/geo.js` holds the shared dot-matrix map and the sun / moon / planet calculations.

**Adding a panel:** create `panels/<id>.js` that calls `TB.panel({ id, title, kicker, html, init, prepare, tick })`
(see any existing panel), add its styles to `panels.css`, and add `{ "id": "<id>", "seconds": 20 }` to `modes`.
`prepare()` returns `false` to skip the panel this round (e.g. nothing playing).
