VRP-Learn offline copy (version @VERSION@)
==========================================

This folder is the complete VRP-Learn web site: solver, Learn guide, all bundled benchmark
instances and the HiGHS exact solver. It needs no internet connection and nothing is uploaded.

Browsers do not allow the solver's background workers when a page is opened straight from
disk (file://), so the site must be served by a small local web server. The start files
below do this for you and open the browser at http://localhost:8765/ . Keep the window
that opens alongside the browser open while you use VRP-Learn; close it to stop.

  Windows        double-click  start-windows.bat
                 (uses Python if installed, otherwise the PowerShell built into Windows)
  macOS          double-click  start-mac.command
                 (first time: right-click > Open, because the file is not signed)
  Linux          run           ./start-linux.sh

Manual alternative from a terminal in this folder (any one of these):

  python3 -m http.server 8765 --bind 127.0.0.1      (Windows: py -m http.server 8765 --bind 127.0.0.1)
  npx serve -l 8765

then open http://localhost:8765/ .

Tip: in Chrome or Edge you can then press "Install app" in the top bar; the installed app
keeps working offline without the start file. If the port 8765 is busy, edit the number in the
start file.

Online version: https://michelecedolin.com/VRP-Learn/
Source, licence (MIT) and citation: https://github.com/MicheleCedolin/VRP-Learn
