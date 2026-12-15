# Ticker Display

A CNBC-style scrolling market and news ticker for a slim 1920×480 bar display on macOS.

- **Status bar:** clock, NYSE open / pre-market / after-hours / closed, live BTC price (Binance, Coinbase fallback), world clocks
- **Three price rows** (TradingView Ticker Tape widgets): markets & FX, top 6 crypto, top 30 commodities
- **Rotating middle panels** (the space of the price rows, switched on a timer with a progress line):
  - **Markets:** the three price rows below
  - **Today:** weather, feels-like, wind, UV, sunrise/sunset, air quality and dust alert (Open-Meteo), the next 14 hours, and prayer times with a live countdown and the Hijri date (Aladhan)
  - **System:** live Mac CPU, memory and network with sparklines, disk free, battery, uptime and the busiest apps
- **News crawl:** 28 RSS sources, prioritised by region — Kuwait → neighbours (Saudi Arabia, Iraq) → Arab world → Iran → wider region → general — with coloured region badges and English + Arabic keyword matching

## Requirements

- macOS and [Go](https://go.dev) 1.27+ (`brew install go`). No third-party Go packages.
- Brave Browser (launched in kiosk mode with its own profile, so your normal browser is untouched)

## Usage

```bash
./start.sh            # start the server and open the ticker full-screen on the bar display
./stop.sh             # close it
./install.sh          # start at login, refresh the crypto list Sundays 12:00, watchdog every minute
./tickerbar update-lists  # re-rank the top crypto now
```

`start.sh` builds the `tickerbar` binary automatically when it's missing or the Go code has changed.
To build by hand: `go build -o tickerbar .`

`start.sh` finds the bar display by name (`DISPLAY_NAME`, default `LC0801`) and places the window by code — no mouse needed.

## Files

| File | Purpose |
|---|---|
| `index.html` | The ticker page (layout, clocks, news crawl, TradingView widgets) |
| `main.go` | `tickerbar` command (`serve`, `update-lists`, `brave-prefs`) and the config types |
| `server.go` | Local server on 127.0.0.1:8787: serves the page and the news at `/news`, refreshing feeds every 5 min in the background |
| `info.go` | `/info` (weather, air quality, prayer times, refreshed in the background) and `/system` (Mac stats sampled every few seconds) |
| `news.go` | RSS fetching, region tagging (English + Arabic keywords), ranking and per-region caps |
| `config.json` | Ticker symbols, news sources, region keywords and per-region slot counts, world clocks |
| `lists.go` | `update-lists`: rebuilds the price rows: top 6 crypto by 24h volume (CoinGecko, stablecoins skipped), commodities by typical futures volume |
| `brave.go` | `brave-prefs`: hides Brave's full-screen toolbar and analytics notice in the ticker's own profile |
| `weekly_update.sh` | Weekly job: back up config, refresh lists, reload the bar |
| `watchdog.sh` | Every minute: relaunch the ticker if the bar display is awake but the ticker isn't on it (or the server is down), and reload it fresh when the display wakes from sleep |
| `launchd/` | Login, weekly and watchdog job templates used by `install.sh` |

## Customising

Edit `config.json`:

- `rows` — ticker tape rows (`[TradingView symbol, label]`)
- `news` — RSS sources (`limit` = max headlines per source)
- `news_priority` — region tiers: keywords, badge colour, `max` headlines per tier
- `news_general_max`, `news_max_age_hours`

- `modes` — the rotating panels in order: `markets`, `today`, `system`, each with `seconds` on screen
- `location` — `name`, `lat`, `lon`, `tz` and `prayer_method` ([Aladhan method](https://aladhan.com/calculation-methods); 9 = Kuwait) for the Today panel

To hold one panel while testing, open `http://localhost:8787/?mode=today` (or `system`, `markets`).

Scroll speed of the news crawl: `--news-speed` at the top of `index.html`.
