# Ticker Display

A CNBC-style information bar for a slim **1920×480** display on macOS: a fixed clock bar on top, a
news crawl along the bottom, and a middle section that rotates between live market tapes and eleven
other displays, with newsroom-style transitions and a breaking-news takeover.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ LIVE 20:07:28  NYSE OPEN        ₿ BTC $44,940 ▼ −3.8%     NY 12:07  LDN 17:07 │  status bar (fixed)
├──────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│   rotating panels: Markets → Today → Bitcoin → Calendar → Heatmap → …        │  stage (~1920×303)
│                                                                              │
├──────────────────────────────────────────────────────────────────────────────┤
│ TOP NEWS  KUWAIT  The Jerusalem Post  As Iran attacks Kuwait, Iraq looks …   │  news crawl (fixed)
└──────────────────────────────────────────────────────────────────────────────┘
```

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
| `calendar` | Calendar | The next meeting with a countdown (amber 5 min before, red once it starts), a 12-hour timeline, all-day events. Skipped when nothing is coming up | macOS Calendar (via Tickerbar Helper) |
| `heatmap` | Heatmap | S&P 500 sectors sized by weight, top 30 crypto sized by market cap, coloured by today's move | Yahoo Finance, CoinGecko |
| `fx` | Dinar & gold | Gold per gram in KWD (24K/22K/21K/18K), gold and silver in USD, 1 KWD against 14 currencies | open.er-api.com, Yahoo Finance |
| `clocks` | World clocks | Six analog clocks, each tinted by the sky there right now (day, golden hour, twilight, night) | computed locally |
| `tasks` | To do | Open Reminders and `tasks.md`, overdue first. Skipped when there are none | macOS Reminders (via Tickerbar Helper), `tasks.md` |
| `flights` | Airspace | Live radar of aircraft around Kuwait International, with airline, altitude, speed, distance and landing / departing / overflight | adsb.lol (adsb.fi fallback) |
| `music` | Now playing | Spotify or Apple Music: cover art, title, artist, progress. Only while something is playing | Spotify / Music (via Tickerbar Helper), iTunes cover art |
| `system` | Your Mac | CPU, memory and network with sparklines, disk free, battery, uptime, busiest apps | macOS |

**Transitions** between panels (`transition` in `config.json`):
`wipe` (default — a red newsroom bar sweeps across naming the next panel), `flap` (split-flap tiles spell the next panel),
`push`, `roll`, `fade`. With `hourly_flap` on, the first switch after each hour uses the split-flap.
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
- [Brave Browser](https://brave.com) — the bar runs in kiosk mode with its own profile, so your normal browser is untouched
- Xcode Command Line Tools for the helper app (calendar, reminders, now playing) — `xcode-select --install`.
  Without them those three panels are simply skipped

## Install on a new Mac

```bash
git clone https://github.com/jamalxcode/tickerdisplay.git ~/code/tickerdisplay
cd ~/code/tickerdisplay
./start.sh        # builds everything and opens the bar on the display
./install.sh      # start at login, weekly crypto refresh, watchdog every minute
```

The first time, macOS asks whether **Tickerbar Helper** may use your **Calendars** and **Reminders**,
and (when music is playing) control **Spotify** / **Music**. Allow them for those panels; you can change this
later in System Settings → Privacy & Security. Permissions belong to each Mac, so a second Mac asks again.

## Updating (e.g. on the Mac mini)

```bash
cd ~/code/tickerdisplay && ./update.sh
```

`update.sh` pulls the latest code from GitHub for the branch you're on, rebuilds the Go program (and the
helper app if its code changed), re-registers the login / weekly / watchdog jobs and relaunches the bar.
The weekly crypto refresh's edits to `config.json` are backed up and redone automatically; other local edits
stop it. `./update.sh main` switches to another branch first.

**First time on a Mac that has the original ticker** (no `update.sh` yet): `git checkout -- config.json && git switch main && git pull && ./update.sh`
(the first command undoes the weekly refresh's edit so the pull can go through), then allow Tickerbar Helper's Calendar and Reminders prompts at that Mac. The full checklist — Xcode tools, permissions,
display rotation, local edits, checking and rolling back — is in **[docs/upgrading.md](docs/upgrading.md)**.
What changed in each version: **[CHANGELOG.md](CHANGELOG.md)**.

## Everyday commands

```bash
./start.sh                 # (re)open the bar — rebuilds what changed, restarts the server if needed
./stop.sh                  # close it
./update.sh                # pull the latest code and relaunch
./install.sh               # (re)install the login, weekly and watchdog jobs
./tickerbar update-lists   # re-rank the top crypto now
```

`start.sh` finds the bar display by name (`DISPLAY_NAME`, default `LC0801`) and places the window by code — no mouse needed.
The watchdog (every minute) relaunches the bar if it isn't showing, and reloads it when the display wakes from sleep.

### Testing a panel

Open these in any browser while the server runs:

- `http://localhost:8787/?mode=heatmap` — hold one panel (any id from the table above)
- `http://localhost:8787/?transition=flap` — use one transition for every switch
- `http://localhost:8787/?breaking=test` — show a sample breaking takeover after 3 seconds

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
| `modes` | Rotation order: `[{ "id": "today", "seconds": 25 }, …]`. Remove a panel to drop it |
| `transition`, `hourly_flap` | Transition style and the hourly split-flap |
| `breaking` | Takeover triggers (table above) |
| `location` | `name`, `lat`, `lon`, `tz`, `prayer_method` ([Aladhan method](https://aladhan.com/calculation-methods); 9 = Kuwait) for Today |
| `world_clocks` | `[{ "name", "tz", "lat", "lon" }]` — up to six cities |
| `flights` | Radar centre and radius: `name`, `lat`, `lon`, `range_nm` |
| `rows` | Ticker tape rows (`[TradingView symbol, label]`) |
| `clocks` | Small clocks in the status bar |
| `news`, `news_priority`, `news_general_max`, `news_max_age_hours` | RSS sources, region tiers, limits |

The page reads `config.json` when it loads; the watchdog or `./start.sh` picks up changes. Scroll speed of the
news crawl is `--news-speed` at the top of `index.html`.

**Tasks without Reminders:** create `tasks.md` in this folder with lines like `- [ ] Call the bank`; open items show on the To do panel (it's git-ignored).

## How it's built

Not a single app — four small pieces:

| Piece | Role |
|---|---|
| `tickerbar` (Go: `main.go`, `server.go`, `news.go`, `info.go`, `panels.go`, `lists.go`, `brave.go`) | Local server on `127.0.0.1:8787`. Fetches news, weather, prices, flights and Mac stats in the background and serves them to the page as JSON |
| `index.html`, `stage.js`, `panels/*.js`, `panels.css` | The display: a web page shown full-screen by Brave in kiosk mode. `stage.js` runs the rotation, transitions and takeovers; each panel is one file in `panels/` |
| `helper/` → `Tickerbar Helper.app` | A tiny Swift background app (no Dock icon). Reads Calendar, Reminders and Spotify/Music — things macOS only lets an app with permission see — and writes them to `.helper/*.json` for the server |
| `start.sh`, `stop.sh`, `update.sh`, `install.sh`, `watchdog.sh`, `weekly_update.sh`, `launchd/` | Launching, placing the window on the bar, updating, and the macOS login / weekly / watchdog jobs |

Server endpoints: `/news`, `/info` (weather, air, prayer), `/system`, `/markets`, `/btc`, `/fx`, `/agenda` (calendar,
reminders, tasks), `/music`, `/flights`.

**Adding a panel:** create `panels/<id>.js` that calls `TB.panel({ id, title, kicker, html, init, prepare, tick })`
(see any existing panel), add its styles to `panels.css`, and add `{ "id": "<id>", "seconds": 20 }` to `modes`.
`prepare()` returns `false` to skip the panel this round (e.g. nothing playing).
