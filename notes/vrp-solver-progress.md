# VRP Solver: progress and decisions (chat "Kodlama")

Companion of `claude/vrp-solver-roadmap.md`; that file is owned by the planning chat and is not edited here. Repository `MicheleCedolin/VRP-Learn` (site, `docs/`); the live site is served at `https://michelecedolin.com/VRP-Learn/`.

## Decisions of the author, 2026-11-23

* **WP1 (batch benchmark mode) is dropped: no batch mode in the application.** Reasons discussed: the paper's numbers come from the C++ driver and the cluster, a second statistics path in the browser risks inconsistent results, equal time is fragile in a browser (shared CPU, throttled background tabs), 2-3 sessions of work plus maintenance.
* **Asymmetric distances are not supported** ("asimetrik istemiyoruz"): an asymmetric matrix is rejected with a message that names the worst pair. Reason: 2-opt and 2-opt* reverse route segments, all 20 methods and the C++ core assume symmetry, and the paper's 167 instances are symmetric. Asymmetric CVRP would be a separate phase, like time windows.
* Consequence for WP5: the JS versus WebAssembly measurement cannot use a batch mode; it needs a small Node script on the JS engine (time estimate to be given to the author before running).
* Order: WP2 (live) -> WP3 (live) -> WP4 (done locally, waits for approval) -> WP5.

## WP2 larger benchmark library: live (`5e09670`)

* Reader fix in `docs/assets/vrp.js` (`parseVRPLIB`): `DISTANCE` (route-duration limit) and `SERVICE_TIME` are read; CMT, Golden, Li and tai sets use unrounded distances, other `EUC_2D` files stay rounded (same rule as the C++ reader). Before the fix CMT and Golden files were read with rounded distances and without limits.
* 131 files added to `docs/data/cvrp/` (X 100, CMT 14, Golden 20; with Cordeau 33 the list has 167 instances, the study set), byte-identical to the study set and to `vidalt/HGS-CVRP` (spot check). 1.3 MB; files are fetched only when loaded; index `docs/assets/instances.js` carries `set`, `n`, `depots`, `limit`.
* Best-known values of X, CMT, Golden from `data/bks/reference.csv` of VRP-Learn-core (CVRPLIB, checked 2026-11-22), shown as verified. Cordeau values unchanged (secondary).
* Picker grouped by set and size; note for n > 500. `docs/data/SOURCES.txt` cites CMT (Christofides, Mingozzi, Toth 1979) and Golden et al. (1998).
* Reader parity test with the C++ implementation on six fixed solutions (same cost to 1e-5, feasible), fixture `tests/fixtures/reader_parity.json`.

## WP3 distance matrix and richer input: live (`95447f2`)

* **Matrix with a CSV table:** second file field on the upload card; square table (comma, semicolon with decimal comma, tab or blanks; optional header row and label column), rows and columns in the order of the table rows. `x`, `y` become optional and are then used for the map only.
* **CVRPLIB `EXPLICIT`:** `FULL_MATRIX` and the eight triangular formats; `DISPLAY_DATA_SECTION` or `NODE_COORD_SECTION` used for the map when present. `GEO`, `ATT` and other types, and `.vrp` files with several depots, are rejected with a clear message.
* **Latitude / longitude:** a table with `lat`, `lon` columns uses haversine distances in km (mean Earth radius 6371.0088 km). No online routing service is called.
* **Validation (`VRP.checkMatrix`):** size, numbers, non-negative, zero diagonal, symmetry with relative tolerance 1e-6; messages name line and column.
* **Map without coordinates:** classical multidimensional scaling (`VRP.layoutFromMatrix`); the page says the map is approximate. The sweep construction and one route-ordering step use these positions, all costs use the matrix.
* Checked on the live site in a real browser (Chromium, 2026-11-23): grouped list with 167 instances, CMT6 with limit 200 and verified value, matrix upload without coordinates, asymmetric matrix rejected with the right message, latitude / longitude table.

## WP4 user-supplied method: done locally (commit `eed7fbe`, also on the temporary branch `wp4-preview`); push to `main` waits for the author

* **Contract:** the code defines `function customMethod(api, start)` and returns a function that performs one iteration (same unit as the built-in methods, so budget sizing, stop and the trace work unchanged). Solutions are `{ routes: [ { d, nodes } ] }`. `api`: read-only instance view, seeded `random`, `cost`, `feasible`, `violations`, `routeCost`, `routeFeasible`, `nearestDepot`, `savings`, `localSearch`, `report`, `best`. Template with a working example (random removal and cheapest insertion): `docs/data/custom-method-template.js`.
* **The engine does not trust the method:** `api.report` checks structure and feasibility itself, refuses infeasible solutions and keeps the best feasible one; the page recomputes cost and violations of the final solution again. Tests cover dropped customers, one overloaded route, duplicates.
* **Where the code runs:** compiled only inside a worker (`VRP.compileCustom` is never called by the page). Sessions with a custom method use workers started from a Blob, which inherit the page's Content-Security-Policy (`connect-src 'self'`, no third-party host); `worker.js` also removes `fetch`, `XMLHttpRequest`, `WebSocket`, `importScripts`, `postMessage` and similar before compiling. Code is never read from the page address; it enters only through the text box, a chosen file, or the example button.
* **Hanging code:** a custom run that does not answer for 15 s is terminated and reported as an error, its worker is replaced; the same guard covers the budget sizing run.
* **Page:** new box "Your own method (JavaScript)" in Expert mode (panel 2), method "Custom (your code)" in the list and in the comparison; "All" in the comparison selects the built-in methods only. Content-Security-Policy meta tag added to `index.html`. Short paragraph in the Learn page.
* **Checked in a real browser before the push** (Chromium; the new engine and worker loaded from the preview branch into a Blob worker under the new policy): template run gives the same cost as in Node (CMT6: 594.16), network interfaces are undefined inside the code, an endless loop stays silent (handled by the guard), and the existing page solves and exports under the policy without violations. Not yet checked: the new box itself on the live page (after the push), Firefox and Safari.
* Tests: `npm test` green, 86 tests (`tests/custom_method.cjs` is new).
* When GoatCounter is added later, its host must be added to `script-src` and `connect-src` of the policy.

## Next: WP5 (JS versus WebAssembly measurement)

Proposal to the author: 10 instances x 20 methods x 3 seeds x 5 s for the JS engine in Node, and the same for the compact C++ methods: about 50 min of compute each, about 50-60 min wall time on the 2 cores of the working environment. Not started; needs the author's approval.
