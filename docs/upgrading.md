# Upgrading

How to bring a Mac that runs the bar (e.g. the Mac mini) up to the latest version.

## Every update after the first

Click the bar icon in the menu bar → **Install Update**. (The item reads *Check for Updates…* until Tickerbar notices
something new on GitHub; it looks every 6 hours.) It lists the new commits, and on **Install Update**:

1. runs `update.sh`, which sets aside the weekly crypto refresh's changes to `config.json` (backed up, re-ranked
   afterwards) and stops if you edited any other tracked file (see [Local changes](#local-changes-to-configjson))
2. fast-forwards the branch you're on to GitHub's
3. rebuilds Tickerbar.app **only if the app's code changed** — then the app restarts itself; otherwise the bar just
   reloads, since the page and panels are served straight from the project folder

From a terminal, `cd ~/code/tickerdisplay && ./update.sh` does the same (`./update.sh main` switches branch first).

## First upgrade from the Brave version (Dec 2026, before the menu bar app)

That version ran in Brave with `start.sh` and three launchd jobs. On that Mac:

```bash
cd ~/code/tickerdisplay
git checkout -- config.json    # undo the weekly refresh's edit so the pull can go through
git switch main
git pull
./install.sh                   # builds Tickerbar.app into /Applications and starts it
```

The first time it runs, Tickerbar removes the old `com.tickerbar`, `com.tickerbar.watchdog` and `com.tickerbar.weekly`
jobs, closes the Brave bar window and stops the old server and Tickerbar Helper. It then opens at login by itself. You
can delete the old helper's leftovers (`helper/build/`, `.helper/`) and Brave's bar profile
(`~/.tickerbar-brave-profile`) whenever you like — nothing uses them now.

(Still on the **original** ticker, from before the rotating displays? The same commands work.)

Then, once per Mac:

### 1. Xcode Command Line Tools

The app has a small Objective-C part, so building it needs the command line tools. `xcode-select -p` prints a
path if they're there; otherwise run `xcode-select --install` and then `./install.sh` again.

### 2. Permissions (answer them at that Mac)

The first time **Tickerbar** runs, macOS asks to let it use **Calendars** and **Reminders**. The first time Spotify or
Music is playing, it asks to let Tickerbar **control Spotify / Music** (to read the track). Permissions are per Mac,
and macOS may ask again after an update that rebuilds the app.

Changed your mind? System Settings → Privacy & Security → Calendars / Reminders / Automation → Tickerbar.

### 3. Display rotation

If the bar shows the page squashed or sideways, the panel is in portrait. Rotate it 90° in System Settings → Displays,
or see [Setting up the display](../README.md#setting-up-the-display). If the bar isn't found, add its screen under
**Bars ▸ Use Another Screen as a Bar**; to stop using a screen, choose **Don't Use** in its menu.

## The first update to the several-bars version

Coming from a Tickerbar without the **Bars** menu (before 16 December 2026), **Install Update** does all of this
itself:

- Your bar becomes **Bar 1** and keeps your choice: if Visitor Mode was on, it's a visitor bar (👁), otherwise
  yours (🔒). Any other bar plugged in later asks who it's for.
- The login item is switched to one that macOS restarts after a crash. Tickerbar restarts once to make that switch.
- macOS asks again for Calendars and Reminders (the rebuilt app is a "new" app to it).
- The old **Show On** and **Visitor Mode** items are gone from the top of the menu; they're in each bar's menu now.

## Local changes to `config.json`

The weekly crypto refresh rewrites `config.json` on each machine without committing it, so a Mac that has run for a
while almost always shows `config.json` as changed. Updates handle that by themselves: when `config.json` is the
**only** changed file it's saved as `config.before-update.json`, GitHub's version is taken, and the crypto list is
re-ranked straight after.

Your **menu choices** (bars, displays, transitions, alerts) aren't in `config.json` — they live in
`~/Library/Application Support/Tickerbar/settings.json` — so they never get in the way of an update.

If you edited **other** tracked files on that Mac, the update stops with *"Local changes … commit or stash them first"*:

- **Keep your edits and take the update:** `git stash && ./update.sh && git stash pop`. If `git stash pop` reports a
  conflict, open the file, keep the lines you want, then `git add <file> && git stash drop`.
- **Throw your edits away and take GitHub's version:** `git checkout -- . && ./update.sh`

**Settings you want on every Mac** (location, rotation order and timing, alert thresholds) belong in `config.json` on
GitHub: change them on the MacBook, commit and push, then Install Update on the mini.

## Checking it worked

```bash
git log --oneline -1                                   # the commit you're on (also at the bottom of the menu)
pgrep -fl Tickerbar.app                                # the app is running
curl -s localhost:8787/agenda | head -c 120            # calendar access: "granted"
tail -20 ~/Library/Application\ Support/Tickerbar/tickerbar.log
```

Open `http://localhost:8787/?mode=calendar` (or any panel id) in a browser on that Mac to look at one display.

## Rolling back

```bash
git log --oneline -10            # find the commit to go back to
git switch --detach <commit>
./install.sh
```

Return to normal updates with `./update.sh main`. (Going back to before the menu bar app? Run `./start.sh` and
`./install.sh` from that older commit, then quit Tickerbar and untick its Open at Login first.)
