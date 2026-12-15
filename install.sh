#!/bin/zsh
# Build Tickerbar.app, install it, and start it. The app opens at login by itself (menu: Open at Login)
# and removes the older Brave + launchd setup the first time it runs.
DIR="${0:A:h}"
OUT=$("$DIR/build-app.sh" --force) || { echo "$OUT"; exit 1; }
APP=$(echo "$OUT" | sed -n 's/^REBUILT //p')
pkill -f "Tickerbar.app/Contents/MacOS/Tickerbar$"; sleep 1
open "$APP"
echo "Installed $APP — look for the bar icon in the menu bar."
