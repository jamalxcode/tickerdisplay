# Design notes

How the bar got its current shape: the ideas we considered, what we chose and why.
Written up from the design conversation on **15 Dec 2026** (built with Claude Code).

## The hardware

- **Panel:** LC0801-21, a 1920×480 stretched bar connected over USB-C. macOS reports it as portrait
  (480×1920, rotation 0), so it has to be rotated 90° once to become a landscape bar.
- **Hosts:** first a MacBook (development), and a Mac mini that runs it day to day. `update.sh` keeps the
  mini in step with GitHub.

## Layout

The 480 px of height are split into three bands:

| Band | Height | Behaviour |
|---|---|---|
| Status bar | 68 px | Fixed: LIVE tag, clock, NYSE state, live BTC, world clocks, date |
| Stage | ~303 px | Rotates between panels |
| News crawl | ~109 px | Fixed: region-prioritised headlines, Kuwait first |

Keeping the clock and the news fixed means the bar is always useful at a glance; only the middle changes.
The stage is exactly the height of the three TradingView tapes, so the original ticker is just one panel
(`markets`) among others. Hidden panels stay loaded but invisible, so the tapes keep streaming while
other panels are on screen.

## Round 1 — "10 things to show on the second display"

1. Calendar strip with a countdown to the next meeting *(built)*
2. Mac system monitor *(built — `system`)*
3. Prayer times + weather for Kuwait *(built — `today`, with dust/AQI)*
4. Portfolio P&L / watchlist with level alerts
5. GitHub & dev dashboard (PRs, CI, deploys)
6. Now playing *(built — `music`)*
7. Focus / Pomodoro timer
8. Claude Code session monitor (agents waiting for input)
9. Smart home & network status
10. Ambient / rotating mode — the framework that lets all of the above take turns *(built — `stage.js`)*

Recommendation at the time: build the rotation framework first, so every later idea is "just another panel".

## Round 2 — "10 ways to move between displays"

1. **Split-flap board** — tiles flip like an airport departures board *(built — `flap`, used hourly)*
2. **Newsroom wipe** — a red bar sweeps across naming the next panel *(built — `wipe`, the default)*
3. Rows peel away one at a time
4. **Vertical roll** (scoreboard) *(built — `roll`)*
5. **Push sideways** (carousel) *(built — `push`)*
6. Glitch / scanline cut
7. Iris / zoom through
8. **Typewriter / count-up build** — numbers count up as the panel appears *(built — on every reveal)*
9. **Breaking-news takeover** — event-driven, not on a timer *(built)*
10. Full-bar takeover with a dimmed ticker

**Decision:** one consistent house style rather than random effects — the newsroom wipe as the default,
count-up on every reveal, the split-flap only for the first switch of each hour (a small "occasion"), and
breaking takeovers for things that matter. The style is a setting (`transition`) so it can change without code.
Plain `fade` is kept as a quiet fallback.

## Round 3 — "15 displays to add to the ticker"

| # | Idea | Status |
|---|---|---|
| 1 | Market heatmap (S&P sectors, top 30 crypto) | **Built** — `heatmap` |
| 2 | Big-number BTC chart (24h candles) | **Built** — `btc` |
| 3 | Boursa Kuwait (Premier index, gainers/losers) | Not chosen — free data is delayed / hard to source |
| 4 | Currency board (KWD vs majors + Gulf, gold per gram in KWD) | **Built** — `fx` |
| 5 | Watchlist / portfolio | Not chosen |
| 6 | Calendar (next meetings, countdown) | **Built** — `calendar` |
| 7 | Email / messages count | Not chosen |
| 8 | Focus timer | Not chosen |
| 9 | Tasks / to-do | **Built** — `tasks` (Reminders + `tasks.md`) |
| 10 | World clocks, big, with day/night | **Built** — `clocks` |
| 11 | Flights at KWI | **Built** — `flights`, as a live radar (see below) |
| 12 | Football scores | Not chosen |
| 13 | Islamic calendar (Ramadan / Eid countdowns) | Not chosen — the Hijri date is already on `today` |
| 14 | Photo strip | Not chosen |
| 15 | Now playing | **Built** — `music` |

Default rotation: Markets 60s → Today 25 → Bitcoin 20 → Calendar 20 → Heatmap 20 → Dinar & gold 20 →
World clocks 20 → To do 20 → Airspace 25 → Now playing 20 → Your Mac 15. Panels with nothing to show
(no meetings coming, no tasks, nothing playing) are skipped that round.

## Round 4 — "Make it a menu bar app, in Go, with an icon like the photo"

Tickerbar.app replaced Brave kiosk mode, the shell launchers, three launchd jobs and the Swift helper. The menu covers
what used to need `config.json` edits (displays, transitions, alerts, screen) plus **Check for Updates / Install
Update**. The icon is drawn in code after the photo of the bar on the desk: black bezel, blue screen, red LIVE tag,
price rows, red TOP NEWS block with a cyan headline; the menu bar gets a one-colour outline of it.

## Round 5 — "20 things for visitors sitting opposite the desk"

| # | Idea | Status |
|---|---|---|
| 1 | On this day — history on today's date | **built** (`onthisday`) |
| 2 | Word of the day, Arabic ↔ English | **built** (`word`) |
| 3 | Did you know? — a curated fact a minute | parked |
| 4 | Quote board in split-flap tiles | parked |
| 5 | Kuwait in numbers, counting up | parked |
| 6 | Planes overhead as an airport-style flight card | parked |
| 7 | The ISS right now, people in space | parked |
| 8 | Earth live — day/night map, city lights | **built** (`earth`) |
| 9 | Earthquakes today | **built** (`quakes`) |
| 10 | Live world counters | parked |
| 11 | Trivia countdown | parked |
| 12 | Guess the flag / capital | **built** (`flags`) |
| 13 | Emoji puzzle | parked |
| 14 | Riddle of the day (answer at noon) | parked |
| 15 | Welcome board for the next meeting's guest | parked |
| 16 | Office scoreboard (coffees, meetings) | parked |
| 17 | Now playing as an on-air sign | parked |
| 18 | Sky over Kuwait tonight | **built** (`sky`) |
| 19 | Countdown board (Eid, National Day, …) | **built** (`countdown`) |
| 20 | Ambient art — generative Kuwait skyline | **built** (`skyline`) |
| — | **Visitor mode**: hide anything confidential | **built** — then extended by the user's note that Today, Heatmap and World clocks are visitor-friendly too |

## Round 6 — "10 more transitions, flashier"

All ten built in `fx.js`: glass shatter, stadium tri-vision, glitch burst, pixel storm, 3D cube, hyperspace, light
sweep, mosaic card stunt (spells the next panel's name), curtain call, fireworks. Suggested alongside: keep shuffle
mostly calm with an occasional showpiece, and save fireworks for big days — the Countdowns panel now does that on
Eid, National Day and New Year.

## Round 7 — "Several bars on one Mac: tell them apart, choose visitor mode per bar"

Ten suggestions (asked again, simpler), all built: numbered bars, an Identify button, names, a menu per bar, new bars
start as visitor bars, a question when a bar is plugged in, remembered choices, a 🔒/👁 corner icon, same or
different displays per bar, and visitor mode during meetings with guests.

## Round 8 — "Review the code", twice

Not ideas this time but two reviews of what was built. The first looked for bugs and found a crash, private files
reachable through the local server, a case-sensitivity hole in the visitor guard and a rotation that could stall.
The second asked what happens when things go wrong — crashes, hangs, a typo in `config.json`, a busy port, no
network, a failed update — and made each one recover by itself (see *Recovering instead of stopping* below and the
README's *When something goes wrong*).

## Decisions and trade-offs

- **Free data, no API keys.** Every source works without signing up: Open-Meteo, Aladhan, Binance, Coinbase,
  CoinGecko, Yahoo Finance, open.er-api.com, adsb.lol / adsb.fi, iTunes Search. Easier to run on a second Mac.
- **Flights as a radar, not a timetable.** A real KWI departures/arrivals board needs a paid flight-data API.
  OpenSky returned nothing over Kuwait (receiver coverage), but the community ADS-B networks do, so the panel
  shows live aircraft near the airport and infers landing / departing / overflight from altitude, climb rate
  and distance. Coverage over Kuwait is partial — some flights won't appear.
- **Permissions belong to the app.** Calendar, Reminders and controlling Spotify/Music need macOS permission, which is
  granted to an app. First a small Swift helper asked for them by name; now Tickerbar.app asks itself (EventKit and
  AppleScript in `app_darwin.m`). The app is signed ad hoc, so macOS asks again after an update that rebuilds it.
- **Heatmap hygiene.** CoinGecko's top coins include stablecoins, wrapped/staked copies and tokenized funds
  (BUIDL, USYC, HELOC tokens). These are filtered out, plus anything pegged near $1, so the crypto map shows coins.
- **Gold in KWD per gram** in 24K/22K/21K/18K, because that's how gold is priced in Kuwaiti shops; derived from
  the COMEX gold future in USD/oz and the USD/KWD rate.
- **Privacy on a shared screen.** The calendar header hides calendar names that are email addresses; event
  titles are shown since that's the point of the panel.
- **Alerts show once.** Each takeover has a key (headline, prayer + date, meeting + start, hour bucket for BTC,
  day for AQI) remembered in the bar's local storage, so relaunches don't repeat them.
- **One app now.** It started as a Go server + a web page in Brave kiosk + shell scripts + launchd jobs + a Swift
  helper. Tickerbar.app replaced all of that: Go for everything that can be Go, a single Objective-C file (cgo) for
  the menu bar item, the WebKit window, EventKit and AppleScript. The page stays a web page served live from the repo,
  so page changes need a reload, not a rebuild. Menu choices live outside `config.json` so updates never conflict.

- **Visitor mode is an allow-list, enforced by the server.** Only panels marked visitor-friendly show, so a new panel
  stays hidden from visitors until it's added. Private data (`/agenda`, `/music`, `/system`, `tasks.md`) is refused
  by the server while it's on — nothing private reaches the screen even if the page asked for it.
- **Friendly history only.** Wikipedia's "On this day" picks include wars and massacres; a word filter leaves those
  out, and Kuwait's own events go first.
- **Computed, not fetched.** Sun, moon, planets, day/night and the Islamic calendar are worked out in the page
  (low-precision astronomy, the Umm al-Qura calendar), so those panels need no service and work offline. Islamic
  holidays are labelled "expected" — Kuwait confirms them by moon sighting.
- **Transitions on still copies.** Effects that break a panel apart (shatter, tri-vision) animate a copy of it; live
  TradingView tapes can't be copied, so they show as dark strips for that moment. Canvas effects (pixels, mosaic,
  fireworks) cover the panel instead of copying it.
- **Recognising identical bars.** macOS gives each display a vendor, model and serial number; cheap panels like the
  LC0801 report serial 0, so two of them look the same. Those get their left-to-right place among their twins added
  to the key — stable as long as they aren't swapped around.
- **Privacy per bar, decided by the server.** Each bar's page is opened as `/?bar=<key>`, and the browser sends that
  address with every request it makes, so the server knows which bar is asking without the page cooperating. A key
  it doesn't know is treated as a visitor bar.
- **Safe by default.** A bar Tickerbar hasn't seen is a visitor bar until you say otherwise — plugging in a screen
  should never put your calendar in front of a guest.
- **Recovering instead of stopping.** The bar is only useful when it's on screen, so every layer recovers by itself:
  launchd restarts the app after a crash (a clean exit — Quit, SIGTERM — doesn't count), background jobs restart
  after a panic, the pages check in and are reloaded or rebuilt when they go quiet (not while the displays sleep,
  when pages are throttled anyway), and a broken `config.json` falls back to the last version that parsed.
- **Fail safe on privacy.** When state is lost (a damaged settings file, an unknown bar), the answer is visitor mode.
- **Menu choices apart from `config.json`.** They live in Application Support, so updates from GitHub never collide
  with what you picked on each Mac.

## Ideas parked for later

- Boursa Kuwait panel (needs a reliable data source)
- Watchlist with price-level alerts as breaking takeovers
- Football scores (Premier League, Champions League, Kuwait national team)
- Ramadan mode: iftar/suhoor countdowns replace the prayer strip during Ramadan
- Iris transition; full-bar "hero" takeovers
- Claude Code session monitor (flash the bar when an agent needs input)
- The parked visitor ideas from Round 5 — trivia countdown and the welcome board are the strongest next picks
- Watching the new transitions on the real bar and tuning their timing
- Signing the app with a Developer ID, so macOS stops asking for Calendar access again after each rebuild
- An "intensity" mix for transitions: calm ones most of the time, a showpiece now and then
