#!/bin/zsh
# Close the ticker bar window and stop its server and helper app.
DIR="${0:A:h}"
pkill -f "user-data-dir=$HOME/.tickerbar-brave-profile"
pkill -f "$DIR/tickerbar serve"
pkill -f "Tickerbar Helper.app/Contents/MacOS"
echo "Ticker bar stopped"
