# Changelog

## 2026-12-16 — Keeps itself running

### Added
- **Restart after a crash:** the login item now runs Tickerbar under launchd, which starts it again if it crashes
  (Quit, `stop.sh` and logging out still stop it). An existing login item is converted on the next start.
- **Bar watchdog:** each bar's page checks in every 20 seconds; a silent bar is reloaded, then rebuilt.
- **Last good config.json:** a typo no longer blanks the bars; Tickerbar names the line and keeps going.
- Page retries the server at start-up, retries failed loads, and reloads when the network comes back.

### Fixed
- Retrying a busy port started another copy of every background job each time.
- A panic in any background job or menu action quit the app; jobs now log it and restart.
- Now playing's AppleScript ran on the main thread: a hung player froze the menu and the bars.
- `config.json` and `settings.json` were written in place (a crash mid-write could break them); a damaged
  `settings.json` was half-read. A damaged one now starts every bar as a visitor bar.
- A panel's show/hide/tick error could leave two panels on screen or stop the rotation.
- `update.sh` left the folder updated when the build failed (page and app out of step); it now rolls back. The app
  bundle is swapped in only once complete.
- No time limits on git, the update script and system tools; the log grew without limit.
- Two copies of Tickerbar could run at once.

## 2026-12-16 — Review fixes

### Fixed
- **Crash:** two requests for Now playing at once could crash the app (both wrote into the same shared data).
- **Files on show:** the server handed out anything in the project folder (`.git`, logs, an old calendar copy from the
  former helper, the app binary). It now serves only the page's own files.
- **Visitor guard and letter case:** `/Tasks.md` or `/AGENDA` slipped past it, since the Mac's disk ignores case.
- **Stuck rotation:** a transition that failed left its overlay on screen and was retried five times a second; one
  that never finished stopped the rotation. Now it gives up after 9 seconds, tidies up and moves on.
- **Test alert repeating:** after *Show a Test Alert*, every later reload showed it again.
- **Bar as main screen:** a bar named like the LC0801 was ignored when macOS made it the main screen; now it's used,
  leaving the menu bar (and Tickerbar's menu) uncovered.
- **Hidden bars kept working:** a hidden, unplugged or unused bar's page kept fetching data and animating out of
  sight; it's now emptied until shown again.
- **Meeting switch:** guests are counted as the invited people other than you, so meetings you organise count too.

## 2026-12-16 — Several bars on one Mac

### Added
- One bar window per bar display, each with a number, a name, and a role: **For Me**, **For Visitors** or
  **Don't Use** (menu **Bars ▸**).
- **Identify Bars**: each bar shows its big number, name and role for 5 seconds.
- A new bar starts as a visitor bar and Tickerbar asks who it's for while the bar shows its number.
- Corner icon on each bar: 🔒 yours, 👁 visitors.
- **Same Displays on Every Bar**, or each bar its own displays.
- **Visitor Mode During Meetings with Guests** for your own bars.
- **Use Another Screen as a Bar**, **Rename…**, **Forget This Bar**.

### Changed
- The server refuses private data per bar (the bar's key travels with each of its requests); an unknown bar is
  treated as a visitor bar. A browser on the Mac (no bar key) still sees everything unless `config.json` forces
  visitor mode.
- **Visitor Mode** and **Show On** moved into each bar's menu; the old setting carries over to the first bar.

## 2026-12-16 — Ten showpiece transitions

### Added
- **Transitions:** glass shatter, stadium tri-vision, glitch burst, pixel storm, 3D cube, hyperspace, light sweep,
  mosaic card stunt (spells the next panel), curtain call, fireworks — in the menu's **Transitions** (with a separator
  after the classic five) and as ids in `config.json`. They live in `fx.js`.
- On the day of Eid, National Day or New Year, the switch into **Countdowns** uses fireworks.
- `TB.next()` in the page switches panel straight away (for trying transitions with `?transition=<id>`).

## 2026-12-16 — Visitor mode and eight visitor-friendly panels

### Added
- **Visitor mode** (menu: *Visitor Mode — hide private info*) for a bar that faces visitors. Only visitor-friendly panels
  are shown; Calendar, To do, Now playing and Your Mac are refused by the server itself, and the meeting alert is off.
  `config.json`: `visitor_mode`, `visitor_panels`.
- **On this day** — history on today's date from Wikipedia, Kuwait's first, with grim events filtered out.
- **Word of the day** — Arabic ↔ English: Gulf words, English words from Arabic, stars with Arabic names.
- **Earth right now** — dot-matrix world map lit by the real sun, city lights at night, next sunset/sunrise.
- **Earthquakes** — the last 24 hours from USGS on the map, strongest and nearest listed.
- **Guess the flag** — four-choice quiz with a countdown and an Arabic + capital reveal.
- **Sky tonight** — moon phase and rise/set, visible planets and where to look, Hijri date and next month.
- **Countdowns** — Ramadan, both Eids, Islamic New Year, National & Liberation Day, New Year, plus your own (`countdowns`).
- **Kuwait skyline** — an ambient scene following the real sun and moon over the city's landmarks.

### Fixed
- Panels that load something first (a map) are no longer skipped on the first round.

## 2026-12-15 — Tickerbar.app, a menu bar app

**Upgrading from the Brave version:** `git checkout -- config.json && git switch main && git pull && ./install.sh` —
see [docs/upgrading.md](docs/upgrading.md#first-upgrade-from-the-brave-version-dec-2026-before-the-menu-bar-app).

### Added
- **Tickerbar.app**, a menu bar app written in Go (with a little Objective-C via cgo), installed in `/Applications`.
  It shows the bar full-screen on the slim display in its own web view, runs the server inside, and opens at login.
- **Menu:** Hide/Show and Reload the bar; **Displays** (tick what rotates); **Transitions** (one or several); **Alerts** (each takeover on
  or off, plus a test alert); **Show On** (pick the screen); **Check for Updates / Install Update**; Open at Login.
- **Updates from the menu:** checks GitHub every 6 hours, shows what's new, installs with one click; rebuilds and
  restarts the app only when its own code changed.
- **Icon** drawn in code after the bar on the desk (`icon.go`); the menu bar shows a one-colour outline of it.
- Menu choices are saved in `~/Library/Application Support/Tickerbar/settings.json`, so they never clash with updates.
- **Several transition styles at once:** tick any of them in the menu; they take turns, or shuffle. In `config.json`:
  `transitions` (a list) and `transition_shuffle`.
- `config.json`: `display_name` (default `LC0801`) for finding the bar display.

### Changed
- Calendar, Reminders and Now playing are read by Tickerbar itself; macOS asks permission for **Tickerbar**.
- The weekly crypto re-rank and the "put the bar back / reload after sleep" checks run inside the app.

### Removed
- Brave kiosk mode, `start.sh`, `watchdog.sh`, `weekly_update.sh`, the `launchd/` jobs, `brave.go` and the Swift
  `Tickerbar Helper` — the app removes the old jobs the first time it runs.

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
