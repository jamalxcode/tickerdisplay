# Upgrading

How to bring a Mac that runs the bar (e.g. the Mac mini) up to the latest version.

## Every update after the first

```bash
cd ~/code/tickerdisplay && ./update.sh
```

That's all. `update.sh`:

1. sets aside the weekly crypto refresh's changes to `config.json` (backed up, re-ranked afterwards) and stops if you
   edited any other tracked file (see [Local changes](#local-changes-to-configjson))
2. fetches from GitHub and fast-forwards the branch you're on (`./update.sh main` switches branch first)
3. prints what changed (`git log` of the new commits)
4. rebuilds the Go program, stops the old server
5. re-runs `install.sh`, which re-registers the login, weekly and watchdog jobs — the login job relaunches the
   bar straight away, rebuilding and restarting **Tickerbar Helper** if its code changed

## First upgrade from the original ticker (before Dec 2026)

Machines still on the original version don't have `update.sh` yet, so the first time is by hand. The weekly crypto
refresh has almost certainly changed `config.json` there, which would block `git pull`, so set it aside first:

```bash
cd ~/code/tickerdisplay
cp config.json config.before-update.json   # keep a copy of this Mac's config
git checkout -- config.json                # take GitHub's version
git switch main
git pull
./update.sh
```

If `git pull` still complains about local changes, `git status` shows which files; see
[Local changes](#local-changes-to-configjson). The crypto list is re-ranked on Sunday's weekly run, or now with
`./tickerbar update-lists`.

Then, once per Mac:

### 1. Xcode Command Line Tools (for the helper app)

The calendar, to-do and now-playing displays come from a small Swift app that `start.sh` compiles. Check with:

```bash
xcode-select -p
```

If that prints an error, install the tools and run `./start.sh` again:

```bash
xcode-select --install
```

Without them the bar still runs; those three displays are just skipped.

### 2. Permissions (answer them at that Mac)

The first time **Tickerbar Helper** runs, macOS asks to let it use **Calendars** and **Reminders**. Later, the first
time Spotify or Music is playing, it asks to let the helper **control Spotify / Music** (to read the track).
Permissions are per Mac — granting them on the MacBook doesn't cover the mini.

Changed your mind? System Settings → Privacy & Security → Calendars / Reminders / Automation → Tickerbar Helper.

### 3. Display rotation

If the bar shows the page squashed or sideways, the panel is in portrait. Rotate it 90° in System Settings → Displays,
or see [Setting up the display](../README.md#setting-up-the-display).

### 4. Brave's analytics notice

On a brand-new Brave profile the very first launch can show Brave's analytics banner across the top (it pushes the
news crawl off the bottom). Run `./start.sh` once more — the launcher turns the notice off as soon as the profile exists.

## Local changes to `config.json`

The weekly crypto refresh rewrites `config.json` on each machine without committing it, so a Mac that has run for a
while almost always shows `config.json` as changed. `update.sh` handles that case by itself: when `config.json` is the
**only** changed file it saves a copy as `config.before-update.json`, takes GitHub's version, and re-ranks the crypto
list straight after updating.

If you edited **other** tracked files on that Mac, `update.sh` stops with *"Local changes … commit or stash them first"*:

- **Keep your edits and take the update:**

  ```bash
  git stash && ./update.sh && git stash pop
  ```

  If `git stash pop` reports a conflict, open the file, keep the lines you want, then run `git add <file> && git stash drop`.

- **Throw your edits away and take GitHub's version:**

  ```bash
  git checkout -- . && ./update.sh
  ```

**Settings you want on every Mac** (location, rotation order, alerts) belong in `config.json` on GitHub: change them
on the MacBook, commit and push, then `./update.sh` on the mini.

## Checking it worked

```bash
git log --oneline -1                          # the commit you're on
pgrep -fl "tickerbar serve"                   # the server is running
pgrep -fl "Tickerbar Helper"                  # the helper is running
curl -s localhost:8787/agenda | head -c 200   # calendar access: "granted"
tail -20 server.log watchdog.log              # errors, if any
```

Open `http://localhost:8787/?mode=calendar` (or any panel id) in a browser on that Mac to look at one display.

## Rolling back

```bash
git log --oneline -10            # find the commit to go back to
git switch --detach <commit>
./start.sh
```

Return to normal updates with `./update.sh main`.
