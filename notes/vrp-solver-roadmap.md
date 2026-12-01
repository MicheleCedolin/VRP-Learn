# VRP Solver: roadmap for a user-friendly, benchmark-capable solver

Status: 2026-11-23 (Kuwait), planning chat "VRP solver". Based on the public repository `MicheleCedolin/VRP-Learn` at commit `4a35b7b` (site only) and the project docs `claude/vrp-learn-core/*`. **Code is written in the chat the author calls "Kodlama"; this document is the hand-over. Do not edit the same files from two chats in parallel.**

## 1. Goal (author, 2026-11-23)

A user-friendly solver in which (a) several heuristics can be used, (b) benchmarks can be tested, and (c) users can upload their own data. Decision of the same day: **complete the existing VRP-Learn Solver** (not a new product); plan here, code in "Kodlama". All four gaps below are wanted; the engine question (JS or WebAssembly) is **not decided yet**.

## 2. What exists (checked in the repository)

| Area | State |
|---|---|
| Methods | 20 methods in JS (`docs/assets/methods.js`), Simple / Expert mode, equal-compute-time comparison of several methods, runs and seeds (run i uses first seed + i), calibration of an iteration budget per method (`VRP.calibrate`) in a Web Worker pool (up to 4 workers) |
| Own data | CSV / TSV table (`x, y, demand`, optional `type`, `name`; comma, semicolon, tab; decimal comma), CVRPLIB `.vrp`, Cordeau MDVRP, template download, capacity box |
| Output | map and convergence chart as PNG, best solution file, runs as CSV, mean +/- sd over runs, gap to best-known where verified |
| Benchmarks bundled | **3** CVRP (X-n101-k25, X-n153-k22, X-n261-k13) + **33** MDVRP (p01-p23, pr01-pr10); `data/catalogue.tsv` with `bks_status` (verified / secondary) |
| Engine data | dense distance matrix `I.D` (Float64Array, N x N) built in `finish()` from coordinates; all methods read `I.D` |
| Tests | `npm test` (js_unit, js_methods, site_data, learn_refs), run on GitHub Actions |

## 3. Gaps and work packages (WP)

Order of work: **WP1 and WP2 together -> WP3 -> WP4 -> WP5**. Reason: WP2 feeds WP1 with instances; WP3 fixes the instance contract (`I.D`, distance source) that WP4 exposes to user code; WP5 needs WP1 to measure.

Effort is a rough guess in "Kodlama sessions" (one focused working session each), not a promise.

### WP1 Batch benchmark mode (about 2-3 sessions)

Run a selection of instances x methods x seeds in one go, with a progress bar, stop and resume, and a summary.

* Reuse the existing worker pool and `VRP.calibrate`. Calibrate each (instance, method) once while the machine is idle, then run with iteration budgets (so the methods get equal compute time, as in the C++ study).
* Summary table per instance (mean, sd, best, gap to best-known where `bks_status = verified`) and across instances (average rank, mean gap, number of best results). Optional statistics panel: Friedman with Iman-Davenport and Holm post-hoc against the best-ranked method. **Port from `scripts/hpc/summarize.cjs` of VRP-Learn-core and test that both give the same numbers on the same CSV.**
* Export: one CSV whose columns and names follow `bench_<tag>.csv` of `vrp_experiments` (`instance, n, depots, method, seed, budget_s, iters, cost, best_known, gap_pct, routes, seconds, seconds_to_best, iters_to_best, feasible, ...`, a subset is fine) so that browser results and cluster results can be analysed by the same script.
* Reproducibility: the CSV stores the iteration budget of every run; an "import budgets" option (like `--budgets FILE` in the C++ driver) repeats a batch with the same iteration counts on another machine. Timing is machine dependent; iteration budgets are not.
* Fairness note for the page: parallel workers share the machine; times are real seconds per worker.
* Site rule: the page shows no experiment results of the paper; the batch mode only runs the visitor's own selection.

### WP2 Larger benchmark library (about 1 session + a checking step)

* Add the sets used in the study: X (100), CMT (14), Golden (20); the 33 Cordeau instances are already there. Take the files from the 167-file set of the study (`tuning/data.md5` guards it) so that the browser benchmark equals the paper benchmark.
* Size is not a problem: X-n261 is 5 KB, so 100 X files are about 1 MB. Load lazily from a small index (name, kind, n, K, Q, best-known, status, source URL); do not load all files on page open.
* Group by size (for example n <= 100, 101-300, > 300) and warn that the JS engine is slow beyond about 500 customers.
* Best-known values: show only those with `bks_status = verified` (rule of the site). The values in `data/bks/reference.csv` of VRP-Learn-core were extracted automatically from the CVRPLib page and are marked there as "to be replaced with the official archive": verify against the published table first, then set the status.
* Keep each file's licence and source note (`docs/data/SOURCES.txt`); CMT and Golden need the same treatment as X and Cordeau (source URL, citation).

### WP3 Distance matrix and richer input (about 1-2 sessions)

* **Explicit matrix upload** (square CSV; CVRPLIB `EDGE_WEIGHT_TYPE: EXPLICIT` with `FULL_MATRIX` and `LOWER_ROW`). The engine already works on `I.D`, so this is mostly a parser plus a validation step: symmetric, zero diagonal, non-negative, size matches the demand list. Asymmetric matrices: reject with a clear message (operators such as 2-opt assume symmetry) or symmetrize with a visible warning; decide before coding.
* Coordinates as latitude / longitude with haversine distance (option on the upload card). No online routing service is called from the page ("nothing is uploaded" stays true); users who need road distances export a matrix from their own tool and upload it.
* Check that the browser reader handles `DISTANCE` (route-duration limit) and `SERVICE_TIME`: this is listed as unchecked in `claude/vrp-learn-core/README.md`.
* Friendly validation: errors name the line and the column; a size warning for n > 500 before solving.
* **Not in this round (separate decision, large):** time windows, heterogeneous fleet, pickup and delivery. Each changes feasibility and every method, the C++ twins, the Learn page and the paper's scope. Keep them in the Learn page's open directions.

### WP4 User-supplied heuristic (about 2 sessions)

A visitor pastes or uploads a JavaScript function and compares it with the built-in methods in the same batch.

* Contract: the function receives `(I, ctx)` with the instance (`n`, `t`, `D`, `dem`, `Q`, depots), a seeded random generator, the iteration or time budget, and helpers (`ctx.cost(sol)`, `ctx.feasible(sol)`, savings construction, local-search operators of the engine). It reports solutions with `ctx.report(sol)` at each improvement (this gives the trace); the engine stops the worker at the deadline, so a function that never returns cannot hang the page.
* The engine **recomputes cost and feasibility itself** and never trusts the reported cost; infeasible results are flagged as such (as for the built-in methods).
* Safety: run only inside a Worker, never load a plugin from a URL parameter or a shared link, show the label "custom" in every table, and add a Content-Security-Policy meta tag with `connect-src 'self'` (plus the GoatCounter host when the counter is added) so that pasted code cannot send data to a third-party host. Verify in a test that a Worker created from a Blob inherits the policy in the target browsers. State plainly in the UI that the privacy promise ("nothing is uploaded") holds for built-in methods and is enforced for custom code by the policy.
* Provide a template file with a short working example (for example random restarts with 2-opt) and a Learn page section.

### WP5 Engine decision: JS or C++ to WebAssembly (about 1 session to measure; the porting itself would be a separate project)

Known: the C++ engine does 8-35 times more iterations per second; at equal time the C++ twins are within about 1 % for random-move methods and up to 4.7 % better for methods with a descent per iteration (`claude/vrp-learn-core/README.md`). The upgraded (`-f`) and tuned variants exist only in C++ (decision: not ported to the browser).

* After WP1, run a measurement with the batch mode: for example 10 instances x 20 methods x 3 seeds x 5 s = 3000 s of compute, about 50 min on one worker or about 15-20 min on four (to be confirmed with the author before starting). Compare with C++ results of the study on the same instances and budget.
* Decide then: stay with JS (simple, code visible, already public), or build a WebAssembly engine from the C++ library (faster, would include `-f` and tuned variants, more build work, a binary to ship and test on every browser). Open question for that decision: whether the paper should present the browser solver as the JS engine or the C++ core.

## 4. Cross-cutting

* **Tests.** Keep `npm test` green; add tests per WP: batch aggregation and statistics against fixed CSV, CSV schema parity with `bench_*.csv`, matrix parsers (all `EXPLICIT` formats, bad files), plugin contract (infeasible result flagged, endless loop stopped).
* **Usability** (no classroom evaluation is possible): first-run path with an example, clear error messages, template downloads for table and matrix, mobile layout of the new screens, English-only interface.
* **Author's rules:** site English only; no experiment results of the paper on the pages; the JavaScript solver may be public; commits only by the author, no co-author lines; ask before long experiments (with a time estimate) and before boutique changes; the paper should be reproducible and reference-backed.

## 5. Decisions still open

1. Asymmetric matrices: reject or symmetrize (WP3).
2. Statistics panel: Friedman + Holm only, or also Wilcoxon (WP1).
3. JS or WebAssembly (WP5), after the measurement.
4. Whether time windows / heterogeneous fleet are a later phase or a separate project.
