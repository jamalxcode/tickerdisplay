#!/bin/zsh
# Build "Tickerbar Helper.app" (calendar, reminders, now playing) when it's missing or
# main.swift changed. macOS ties the permissions you grant to this build, so it is
# rebuilt only when the code changes.
DIR="${0:A:h}"
APP="$DIR/build/Tickerbar Helper.app"
BIN="$APP/Contents/MacOS/tickerbar-helper"
[[ -x "$BIN" && "$BIN" -nt "$DIR/main.swift" && "$BIN" -nt "$DIR/Info.plist" ]] && exit 0
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS"
cp "$DIR/Info.plist" "$APP/Contents/Info.plist"
/usr/bin/swiftc -O -o "$BIN" "$DIR/main.swift" || exit 1
/usr/bin/codesign --force --sign - --identifier com.tickerbar.helper "$APP" || exit 1
echo "Built $APP"
