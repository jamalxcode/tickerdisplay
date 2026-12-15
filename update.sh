#!/bin/zsh
# Update this machine's ticker to the latest code on GitHub and relaunch it.
#   ./update.sh            update from the branch you're on
#   ./update.sh main       switch to (and update from) another branch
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
[[ -n "$1" ]] && { git switch "$1" 2>/dev/null || git switch -c "$1" --track "origin/$1" || exit 1; }
BRANCH=$(git branch --show-current)
BEFORE=$(git rev-parse HEAD)
git merge --ff-only "origin/$BRANCH" || { echo "Can't fast-forward $BRANCH to origin/$BRANCH"; exit 1; }
AFTER=$(git rev-parse HEAD)
[[ "$BEFORE" == "$AFTER" ]] && echo "Already up to date ($BRANCH @ ${AFTER:0:7})" \
  || { echo "Updated $BRANCH: ${BEFORE:0:7} → ${AFTER:0:7}"; git log --oneline "$BEFORE..$AFTER"; }

# rebuild and restart everything (start.sh rebuilds the Go program when its code changed)
(cd "$DIR" && go build -o tickerbar .) || { echo "Build failed"; exit 1; }
[[ -n "$REFRESH_LISTS" ]] && { "$DIR/tickerbar" update-lists || cp config.before-update.json config.json; }
pkill -f "$DIR/tickerbar serve"; sleep 1
"$DIR/install.sh"   # re-registers the login / weekly / watchdog jobs; the login job relaunches the ticker now
