# Changelog

## 2026-12-15 — Rotating displays ([#1](https://github.com/jamalxcode/tickerdisplay/pull/1))

**Upgrading from the original ticker:** see [docs/upgrading.md](docs/upgrading.md#first-upgrade-from-the-original-ticker-before-dec-2026).

### Added
- **Rotating middle section.** The price tapes now take turns with other displays, in the order of `modes` in `config.json`,
  with a progress line counting down to the next switch. Displays with nothing to show are skipped.
- **Ten displays** alongside the price tapes: Today (weather, air quality, prayer times), Bitcoin 24h chart, Calendar,
  Heatmap (S&P sectors + top 30 crypto), Dinar & gold, World clocks, To do (Reminders + `tasks.md`), Airspace radar
  around KWI, Now playing (Spotify / Music), Your Mac (system stats).
- **Transitions:** newsroom wipe (default), split-flap (first switch of each hour), push, roll, fade — `transition` and
  `hourly_flap` in `config.json`. Numbers count up and cells pop in as each display appears.
- **Breaking takeovers** that pause the rotation: fresh Kuwait headlines, BTC moving more than 2% in an hour, 10 minutes
  before each prayer, unhealthy air (AQI 150+), 5 minutes before a meeting — `breaking` in `config.json`.
- **Tickerbar Helper.app** — a background Swift app that reads Calendar, Reminders and Spotify/Music for the bar.
- **`update.sh`** — pull from GitHub, rebuild and relaunch in one command.
- Server endpoints `/info`, `/system`, `/markets`, `/btc`, `/fx`, `/agenda`, `/music`, `/flights`.
- Test URLs: `?mode=<id>`, `?transition=<style>`, `?breaking=test`.
- Docs: rewritten README, [docs/design-notes.md](docs/design-notes.md), [docs/upgrading.md](docs/upgrading.md),
  [docs/conversation.md](docs/conversation.md).

### Changed
- Page code split up: `stage.js` runs the rotation; each display is `panels/<id>.js`; styles in `panels.css`.
- `start.sh` builds and starts the helper app; `stop.sh` stops it too.
- System tools are called by absolute path, so stats work under launchd's minimal `PATH`.

### Fixed
- Brave's analytics notice could cover the top of the bar on a brand-new profile's first launch (fixed by launching again;
  documented in the upgrade guide).

## Before 2026-12-15 — the original ticker

Status bar with clock, NYSE state, live BTC and world clocks; three TradingView ticker tapes (markets & FX, top 6 crypto,
top 30 commodities); region-prioritised news crawl from 28 RSS sources; login, weekly-refresh and watchdog jobs.
