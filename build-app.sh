#!/bin/zsh
# Build Tickerbar.app from this folder and install it in /Applications (or ~/Applications).
# Only rebuilds when the app's code changed; prints "REBUILT <path>" when it did.
#   ./build-app.sh           build if needed
#   ./build-app.sh --force   always build
DIR="${0:A:h}"
cd "$DIR" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/go/bin:/usr/local/bin:$PATH"

DEST=/Applications
[[ -w $DEST ]] || { DEST="$HOME/Applications"; mkdir -p "$DEST"; }
APP="$DEST/Tickerbar.app"
HASH=$(cat *.go *.m *.h go.mod build-app.sh | shasum | cut -c1-16)
if [[ "$1" != "--force" && -f "$APP/Contents/Resources/source-hash" && "$(cat "$APP/Contents/Resources/source-hash")" == "$HASH" \
      && "$(cat "$APP/Contents/Resources/repo-path")" == "$DIR" ]]; then
  echo "Tickerbar.app is current ($APP)"; exit 0
fi

BUILD="$DIR/build/Tickerbar.app"
rm -rf "$DIR/build"; mkdir -p "$BUILD/Contents/MacOS" "$BUILD/Contents/Resources"
go build -o "$BUILD/Contents/MacOS/Tickerbar" . || { echo "Build failed"; exit 1; }
go build -o "$DIR/tickerbar" .   # the same program, for the command line (tickerbar serve / update-lists)

"$BUILD/Contents/MacOS/Tickerbar" make-icon "$DIR/build/Tickerbar.iconset" && \
  iconutil -c icns "$DIR/build/Tickerbar.iconset" -o "$BUILD/Contents/Resources/Tickerbar.icns"
echo "$DIR" > "$BUILD/Contents/Resources/repo-path"
echo "$HASH" > "$BUILD/Contents/Resources/source-hash"
VERSION=$(git log -1 --format=%cd --date=format:%Y.%m.%d 2>/dev/null || echo 1.0)

cat > "$BUILD/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>Tickerbar</string>
  <key>CFBundleDisplayName</key><string>Tickerbar</string>
  <key>CFBundleIdentifier</key><string>com.tickerbar.app</string>
  <key>CFBundleExecutable</key><string>Tickerbar</string>
  <key>CFBundleIconFile</key><string>Tickerbar</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
  <key>LSUIElement</key><true/>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSCalendarsFullAccessUsageDescription</key><string>Tickerbar shows your next meetings on the bar display.</string>
  <key>NSRemindersFullAccessUsageDescription</key><string>Tickerbar shows your open reminders on the bar display.</string>
  <key>NSAppleEventsUsageDescription</key><string>Tickerbar shows what Spotify or Music is playing on the bar display.</string>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict>
</plist>
PLIST
codesign --force --sign - --identifier com.tickerbar.app "$BUILD" >/dev/null 2>&1 || echo "warning: codesign failed"

# copy in next to the old app, then swap: there is always a complete Tickerbar.app in place
rm -rf "$APP.new" "$APP.old"
ditto "$BUILD" "$APP.new" || { rm -rf "$APP.new"; echo "Couldn't install to $APP"; exit 1; }
[[ -e "$APP" ]] && { mv "$APP" "$APP.old" || { rm -rf "$APP.new"; echo "Couldn't replace $APP"; exit 1; }; }
mv "$APP.new" "$APP" || { mv "$APP.old" "$APP"; echo "Couldn't install to $APP"; exit 1; }
rm -rf "$APP.old"
echo "REBUILT $APP"
