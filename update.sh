#!/bin/zsh
# Update this machine's ticker to the latest code on GitHub and relaunch it.
#   ./update.sh            update from the branch you're on
#   ./update.sh main       switch to (and update from) another branch
# Tickerbar's "Install Update" menu item runs this with --from-app: it then leaves restarting to the app.
DIR="${0:A:h}"
cd "$DIR" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/go/bin:/usr/local/bin:$PATH"

# The weekly crypto refresh rewrites config.json on this machine. If that's the only local change,
# back it up, take GitHub's version, and re-rank the crypto again after updating.
CHANGED=$(git status --porcelain --untracked-files=no)
REFRESH_LISTS=""
if [[ "$CHANGED" == " M config.json" ]]; then
  cp config.json config.before-update.json
  git checkout -- config.json
  REFRESH_LISTS=1
  echo "config.json had local changes (usually the weekly crypto refresh): saved as config.before-update.json"
elif [[ -n "$CHANGED" ]]; then
  echo "Local changes in $DIR — commit or stash them first:"; echo "$CHANGED"; exit 1
fi
git fetch --prune origin || exit 1
FROM_APP=""
[[ "$1" == "--from-app" ]] && { FROM_APP=1; shift; }
[[ -n "$1" ]] && { git switch "$1" 2>/dev/null || git switch -c "$1" --track "origin/$1" || exit 1; }
BRANCH=$(git branch --show-current)
BEFORE=$(git rev-parse HEAD)
git merge --ff-only "origin/$BRANCH" || { echo "Can't fast-forward $BRANCH to origin/$BRANCH"; exit 1; }
AFTER=$(git rev-parse HEAD)
[[ "$BEFORE" == "$AFTER" ]] && echo "Already up to date ($BRANCH @ ${AFTER:0:7})" \
  || { echo "Updated $BRANCH: ${BEFORE:0:7} → ${AFTER:0:7}"; git log --oneline "$BEFORE..$AFTER"; }

# rebuild the app if its code changed; the page and panels are served live from this folder
OUT=$("$DIR/build-app.sh") || { echo "$OUT"; echo "Build failed"; exit 1; }
echo "$OUT"
[[ -n "$REFRESH_LISTS" ]] && { "$DIR/tickerbar" update-lists || cp config.before-update.json config.json; }
[[ -n "$FROM_APP" ]] && exit 0
if [[ "$OUT" == REBUILT* ]] || ! pgrep -qf "Tickerbar.app/Contents/MacOS/Tickerbar$"; then
  pkill -f "Tickerbar.app/Contents/MacOS/Tickerbar$"; sleep 1
  open "${OUT#REBUILT }" 2>/dev/null || open -a Tickerbar
  echo "Tickerbar restarted"
else
  curl -s -o /dev/null http://127.0.0.1:8787/ && echo "Tickerbar is running — choose Reload Bar in its menu to see page changes now (it reloads every 6 hours)"
fi
