#!/bin/sh
# Serves this folder at http://localhost:8765/ and opens the browser. Stop with Ctrl+C.
cd "$(dirname "$0")" || exit 1
PORT=8765
PY=$(command -v python3 || command -v python) || { echo "Python 3 is needed (or run: npx serve -l $PORT)"; exit 1; }
( sleep 1; xdg-open "http://localhost:$PORT/" >/dev/null 2>&1 || true ) &
echo "VRP-Learn: http://localhost:$PORT/  (Ctrl+C to stop)"
exec "$PY" -m http.server "$PORT" --bind 127.0.0.1
