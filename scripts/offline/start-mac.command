#!/bin/sh
# Serves this folder at http://localhost:8765/ and opens the browser. Close this window to stop.
cd "$(dirname "$0")" || exit 1
PORT=8765
PY=$(command -v python3) || { echo "Python 3 is needed: run 'xcode-select --install' once, or use: npx serve -l $PORT"; read -r _; exit 1; }
( sleep 1; open "http://localhost:$PORT/" ) &
echo "VRP-Learn: http://localhost:$PORT/  (close this window to stop)"
exec "$PY" -m http.server "$PORT" --bind 127.0.0.1
