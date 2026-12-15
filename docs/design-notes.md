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

## Decisions and trade-offs

- **Free data, no API keys.** Every source works without signing up: Open-Meteo, Aladhan, Binance, Coinbase,
  CoinGecko, Yahoo Finance, open.er-api.com, adsb.lol / adsb.fi, iTunes Search. Easier to run on a second Mac.
- **Flights as a radar, not a timetable.** A real KWI departures/arrivals board needs a paid flight-data API.
  OpenSky returned nothing over Kuwait (receiver coverage), but the community ADS-B networks do, so the panel
  shows live aircraft near the airport and infers landing / departing / overflight from altitude, climb rate
  and distance. Coverage over Kuwait is partial — some flights won't appear.
- **A helper app for permissions.** Calendar, Reminders and controlling Spotify/Music need macOS permission,
  which is granted to an app. A small background app (`Tickerbar Helper`) asks once, by its own name, instead of
  the permission landing on a shell. It writes JSON files that the server reads, so the server stays permission-free.
- **Heatmap hygiene.** CoinGecko's top coins include stablecoins, wrapped/staked copies and tokenized funds
  (BUIDL, USYC, HELOC tokens). These are filtered out, plus anything pegged near $1, so the crypto map shows coins.
- **Gold in KWD per gram** in 24K/22K/21K/18K, because that's how gold is priced in Kuwaiti shops; derived from
  the COMEX gold future in USD/oz and the USD/KWD rate.
- **Privacy on a shared screen.** The calendar header hides calendar names that are email addresses; event
  titles are shown since that's the point of the panel.
- **Alerts show once.** Each takeover has a key (headline, prayer + date, meeting + start, hour bucket for BTC,
  day for AQI) remembered in the kiosk profile's local storage, so relaunches don't repeat them.
- **One app now.** It started as a Go server + a web page in Brave kiosk + shell scripts + launchd jobs + a Swift
  helper. Tickerbar.app replaced all of that: Go for everything that can be Go, a single Objective-C file (cgo) for
  the menu bar item, the WebKit window, EventKit and AppleScript. The page stays a web page served live from the repo,
  so page changes need a reload, not a rebuild. Menu choices live outside `config.json` so updates never conflict.

## Ideas parked for later

- Boursa Kuwait panel (needs a reliable data source)
- Watchlist with price-level alerts as breaking takeovers
- Football scores (Premier League, Champions League, Kuwait national team)
- Ramadan mode: iftar/suhoor countdowns replace the prayer strip during Ramadan
- Glitch and iris transitions; full-bar "hero" takeovers
- Claude Code session monitor (flash the bar when an agent needs input)
- Package everything as one native menu-bar app
