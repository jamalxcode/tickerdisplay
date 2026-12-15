#!/bin/zsh
# Quit Tickerbar (same as Quit in its menu). Start it again from Applications or with: open -a Tickerbar
pkill -f "Tickerbar.app/Contents/MacOS/Tickerbar$" && echo "Tickerbar stopped" || echo "Tickerbar wasn't running"
