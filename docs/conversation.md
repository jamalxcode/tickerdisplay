# How this version was built — conversation log

A summary of the design-and-build conversation of **15–16 December 2026** (with Claude Code), in order: what was
asked, what was decided, and what was done. The idea lists themselves are in [design-notes.md](design-notes.md).

## 1. "I got a second display — what can it show?"

- **Asked:** the new USB-C bar display (LC0801-21) should show useful things, like this ticker. Ten ideas, please.
- **Proposed:** calendar strip, Mac system monitor, prayer times + weather, portfolio P&L, GitHub dashboard,
  now playing, focus timer, Claude Code session monitor, smart-home status, and a rotating/ambient mode.
  Recommendation: build the rotation first so every idea becomes "one more panel".

## 2. "Let's do the ticker from the repo and add to it"

- Cloned the repo, read it, and worked on a branch (`feature/rotating-panels`).
- **Found:** macOS had the panel in **portrait** (480×1920), while the ticker expects a 1920×480 landscape bar.
- **Built:** a rotation in the middle of the bar (markets → Today → Your Mac) with a progress line; a `/info` endpoint
  (Open-Meteo weather + air quality, Aladhan prayer times — Kuwait method) and a `/system` endpoint (CPU, memory,
  network, disk, battery, busiest apps).
- **Today panel** checked at full size: sunrise/sunset moved to the header (it ran into the next column), seven hour
  slots instead of eight, and the Hijri date fixed to read right-to-left (`<bdi dir="rtl">`).

## 3. "Rotate & launch", then "install"

- Rotated the panel 90° with `displayplacer` (macOS remembers it) and launched the bar.
- **Fixed on first launch:** Brave's analytics notice covered the top 56 px — the launcher's preference fix can't run
  before Brave has created the profile, so a second launch was needed. Now documented.
- Installed the login / weekly / watchdog jobs. Found that the jobs run with a minimal `PATH`, so system tools are now
  called by absolute path.

## 4. "Ten ideas for moving between displays"

- **Proposed:** split-flap, newsroom wipe, rows peeling away, vertical roll, push, glitch cut, iris zoom, count-up build,
  breaking-news takeover, full-bar hero takeover.
- **Decided:** newsroom wipe as the default, count-up on every reveal, split-flap only at the top of the hour,
  breaking takeovers for events that matter — one house style, configurable in `config.json`.

## 5. "Fifteen displays to add" → chose 1, 2, 4, 6, 9, 10, 11, 15

- **Chosen:** market heatmap, BTC chart, currency board, calendar, tasks, world clocks, flights, now playing.
- **Data sources checked first** (all free, no keys): Yahoo Finance and CoinGecko work; OpenSky had **no aircraft over
  Kuwait**, but adsb.lol / adsb.fi did — so flights became a **live radar** around KWI rather than a timetable
  (which would need a paid API).
- **Permissions:** calendar, reminders and music need macOS permission, so a small **Tickerbar Helper** app was built
  to own those prompts (instead of a shell). Calendar and Reminders were granted on the MacBook.
- **Restructured** the page: `stage.js` (rotation, transitions, takeovers) + one file per display in `panels/`.
- **Checked on the real bar** by capturing frames: the air-quality takeover (AQI 161, dust), markets → Today → Bitcoin,
  the red wipe revealing the heatmap, and the split-flap spelling "TODAY". Fixed along the way: tokenized funds and
  stablecoins in the crypto heatmap, cramped world-clock cards, a clipped flights row, the pop-in replaying after the
  wipe, and an email address showing as a calendar name.

## 6. Side questions

- **"Is it an app or shell scripts?"** — Neither alone: a Go server, a web page in Brave kiosk mode, shell scripts +
  launchd jobs, and now the Swift helper. A single menu-bar app is a possible next step.
- **"It runs on a Mac mini — how do I update it?"** — Through GitHub: added `update.sh` (pull, rebuild, re-install jobs,
  relaunch). The first time on the mini needs `config.json` set aside first (the weekly refresh edits it), then
  `git pull` and `./update.sh`; after that `update.sh` handles that file itself.

## 7. "Push & merge", then "update the repo with docs"

- Pushed the branch and merged it into `main` ([#1](https://github.com/jamalxcode/tickerdisplay/pull/1)); ran the update
  path on the MacBook exactly as the mini will.
- Added this log, an [upgrade guide](upgrading.md) and a [changelog](../CHANGELOG.md).

## 8. "Convert it into a menu bar app … write it in Go, with its icon like this photo"

- Rebuilt the launcher as **Tickerbar.app**: one Go program that is both the menu bar app and the server. A small
  Objective-C file (cgo) does what Go can't: the menu bar item, a borderless WebKit window over the bar display (so
  no browser is needed), EventKit for Calendar and Reminders, and AppleScript for Spotify/Music.
- The menu covers what we'd been editing `config.json` for: which displays rotate, the transition, each breaking alert,
  which screen. Choices go in a separate `settings.json` so updates from GitHub never collide with them.
- **Update button:** compares the folder with GitHub, lists the new commits, runs `update.sh`; rebuilds the app only
  when its Go/Objective-C changed, otherwise just reloads the page.
- The icon is drawn in code from the photo of the bar on the desk: black bezel, blue screen, red LIVE tag, price rows
  and the red TOP NEWS block with a cyan headline; the menu bar uses a one-colour outline of the same shape.
- Mid-way: *"allow multiple transition styles, not just one"* → the Transitions menu takes several ticks; they take
  turns or shuffle (`transitions` / `transition_shuffle` in `config.json` too).
- Merged as [#3](https://github.com/jamalxcode/tickerdisplay/pull/3). Then, asked to *"put the Mac mini instructions
  in the README"*: a "First time on the Mac mini" section with the one-time command and the permission prompts.
- Brave, `start.sh`, the watchdog, the weekly job and the Swift helper were retired; the app removes the old launchd
  jobs on first run.

## 9. "Twenty fun things for visitors" → chose 1, 2, 8, 9, 12, 18, 19, 20 + visitor mode

The bar would face people sitting across the desk. Built On this day, Word of the day, Earth right now, Earthquakes,
Guess the flag, Sky tonight, Countdowns and an ambient Kuwait skyline, and **Visitor mode**.

- Mid-way: *"weather and prayer, market heatmap, world clocks are also visitor friendly"* → visitor mode became an
  allow-list (only panels marked visitor-friendly show), safer than a block-list: a new panel stays hidden from visitors
  until it's added to the list.
- Private data is refused by the server in visitor mode, so nothing private can reach the screen even by accident.
- Wikipedia's "On this day" picks include violent events; those are filtered out since visitors see them.
- Checked the astronomy against the real sky: Venus as the morning star in mid-December 2026, the full moon on the 24th.
- Merged as [#4](https://github.com/jamalxcode/tickerdisplay/pull/4).

## 10. "More flashy and impressive transitions — ten more" → built all ten

Glass shatter, stadium tri-vision, glitch burst, pixel storm, 3D cube, hyperspace, light sweep, mosaic card stunt,
curtain call and fireworks (`fx.js`). Effects that need the old panel in pieces work on still copies of it; live
TradingView tapes can't be copied, so they show as dark strips for that moment. Fireworks also mark the big days on
the Countdowns panel. Each was triggered and captured mid-flight at 1920×480; merged as
[#5](https://github.com/jamalxcode/tickerdisplay/pull/5).

## 11. "Update the repo: readme, convo and design ideas"

This pass: the README intro and diagram now reflect eighteen panels, fifteen transitions and Visitor mode;
the design notes gained rounds 4–6 (menu bar app, the twenty visitor ideas with what was built, the ten transitions)
and the decisions behind them; this log gained the merges and this section.

## 12. "Macs with several ticker displays — recognise which is which, choose visitor mode" → all ten

The first ten ideas were too detailed; asked to "make it simpler", then "build all ten". Tickerbar now runs one
window per bar. Each bar has a number, a name and a role (me / visitors / not used), shows 🔒 or 👁 in its
corner, and can show its big number on **Identify Bars**. New bars start as visitor bars and Tickerbar asks about
them. The server refuses private data bar by bar. Checked on the MacBook: the existing bar became Bar 1 and kept
visitor mode; visitor bars and unknown bars get 403 for calendar, music and system data, and a browser without a bar
key does not. The menu, the new-bar question and Rename need a click and haven't been tried yet.

## 13. Two code reviews

**"Review the code for bugs"** found eight problems. The worst were these:
- a crash when Now playing was asked for twice at once,
- the server handing out the whole project folder, including an old copy of the calendar,
- the visitor guard ignoring capital letters,
- a failed transition stopping the rotation.

All are fixed.

**"…for robustness, fault tolerance, recovering and preserving its main function"** looked at what happens when
things go wrong, and fixed:
- duplicate background jobs on server retries,
- panics that quit the app,
- an AppleScript that could freeze the main thread,
- files written in place,
- updates that could leave the page and app out of step,
- no time limits on git, the update script and system tools.

It also added crash restart through launchd, a watchdog for each bar, a last good `config.json`, and retries in the
page. Each was tested by causing the failure on the MacBook:
- the app killed with a crash signal came back in 1 second;
- a second copy quit;
- `pkill` stopped it for good;
- a typo in `config.json` kept the bars going;
- with port 8787 held by another server at start-up, the server waited for it and the watchdog brought the bar back
  2 minutes later.

## 14. "Update the repo: readme, convo and design ideas" (again)

The README now covers several bars and recovery (who restarts what, the `?bar=` preview, the new files), the
upgrade guide says what the Mac mini's first update to this version will do, the design notes gained Round 8 (the
reviews) and two parked ideas, and this log its open points.

## Still open

- Now playing hasn't been seen with music playing yet (the first play will trigger the Automation permission prompt
  for Tickerbar).
- The breaking triggers for news, BTC, prayer and meetings are built but hadn't fired yet at the time of writing;
  `?breaking=test` shows what one looks like.
- The visitor panels and the new transitions were checked in a browser at full size, but not yet watched on the
  physical bar (its screen saver was on during testing).
- **Install Update** hasn't run end to end yet — the Mac mini's first update will be the first real test (it also
  converts that Mac's login item).
- The **Bars** menu (roles, Rename, Identify Bars, per-bar displays, the meeting switch) and the new-bar question
  haven't been clicked through yet, and two bars at once haven't been tried — only one is connected.
- Not tried on purpose: a damaged `settings.json` (it would reset the bar's choices), and a bar that is the main screen.
- macOS asks for Calendar/Reminders access again after each update that rebuilds the app (ad-hoc signing).
- Parked ideas are listed at the end of [design-notes.md](design-notes.md#ideas-parked-for-later).
