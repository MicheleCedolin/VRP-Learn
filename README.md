# VRP-Learn

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.24905715.svg)](https://doi.org/10.5281/zenodo.24905715) [![Videos DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.24902143.svg)](https://doi.org/10.5281/zenodo.24902143)

**Plan vehicle routes in your browser, and learn how the methods work.**

[**Open the Solver**](https://michelecedolin.github.io/VRP-Learn/) · [**Open the Learn guide**](https://michelecedolin.github.io/VRP-Learn/learn.html) · [**Get it from the Microsoft Store**](https://apps.microsoft.com/detail/9MT9JHJQV9R6)

[![Solver screenshot](docs/assets/preview.png)](https://michelecedolin.github.io/VRP-Learn/)

VRP-Learn is a free web application for the capacitated vehicle routing problem with one depot (CVRP) or several depots (MDVRP): a fleet of vehicles starts and ends at the depots, every customer is visited once, and no vehicle exceeds its capacity. Nothing needs to be installed and nothing is uploaded; all computation happens on your device.

## How to use it

1. **Choose the customers**: an example (pick a benchmark set card, then an instance in its table; a preview shows the depots and customers), random customers, or your own table.
2. **Press Solve**: the solver tries several times and keeps improving the routes for a few seconds.
3. **Read the result**: the map of the best routes, the total distance, how fast the cost fell, and how much the tries differ. Download the map (PNG), the best solution or the table of runs (CSV).
4. **Learn by doing**: under the map, build only the starting solution and compare it with the search result, step through the Clarke and Wright savings rule with the arithmetic of every saving, or draw your own routes and compare them with the heuristics and the best-known value. The Learn guide opens with a learning path and a glossary.

**Simple** mode shows only these steps, on a 31-customer example, with six core search methods. **Expert** mode adds all 31 search methods (the 19 of the accompanying study, 11 compact teaching variants and a random-search control), an equal-time comparison of several methods, seeds, iteration budgets and local-search operators.

### HGS solver (state-of-the-art reference)

In Expert mode the card **HGS solver** runs a hybrid genetic search on the loaded instance inside the browser, as a point of comparison for the methods above (it is not one of them and is not added to the runs table or the ranking):

* **One depot: HGS-CVRP**, the open-source reference code of Vidal (2022), *Computers & Operations Research* 140:105643 ([github.com/vidalt/HGS-CVRP](https://github.com/vidalt/HGS-CVRP), MIT licence), compiled **unchanged** to WebAssembly with its default parameters.
* **Several depots: HGS-MD**, our multi-depot extension of the HGS-CVRP code (`src/hgs-md/`): each route takes its cheapest depot in the split, routes belong to the vehicles of a depot, 2-opt* stays within a depot. It follows the idea of Vidal et al. (2012), *Operations Research* 60(3):611–624, whose code is not public, but it is an implementation of this project; report its values as results of VRP-Learn, not of that paper.

Both handle capacity, route-duration limits, service times and a fixed fleet per depot, and use the page's own distance matrix. Give a time limit and a seed; the downloaded solution file records both. Validation ([`validation/hgs-20261206/`](validation/hgs-20261206/)): the WebAssembly build of HGS-CVRP runs at 0.84 times the iteration speed of the native code; HGS-MD reaches the best values reported by Vidal et al. (2012) on 29 of the 33 Cordeau instances, with a mean gap of 0.02 % over all runs.

### Exact solution

In Expert mode the card **Exact solution** solves a mixed-integer model of the loaded instance with [HiGHS](https://highs.dev), compiled to WebAssembly ([highs-js](https://github.com/lovasoa/highs-js)), inside the browser. It shows the best solution, a lower bound and the gap. Small instances (up to about 30 customers, for example the bundled A, E and P examples) are usually solved to proven optimality within a minute. *Lower bound only* gives an LP bound strengthened with rounded capacity cuts for up to 400 customers, which also measures how far a heuristic run can be from the optimum. The model is a two-index vehicle-flow formulation with single-commodity flow constraints, with arcs per depot when there are several depots. Route-duration limits are not modelled. The Learn guide gives the model and its references.

To use your own solver (Gurobi, CPLEX, SCIP, …), download the model as `.lp` or `.mps` and solve it on your computer with your own licence, for example `gurobi_cl TimeLimit=600 ResultFile=model.sol model.lp`. Then load the `.sol` file (Gurobi, HiGHS, or CPLEX XML) on the page to draw the routes. Neither the licence nor the data is sent anywhere.

### Your own data

Upload a CSV file with one row per location and a header row:

```csv
name,x,y,demand
Depot,50,50,0
Customer 1,20,70,4
Customer 2,35,90,7
```

* Required columns: `x`, `y`, `demand` (any order; comma, semicolon or tab separated).
* Depots are the rows with demand 0, or the rows marked `depot` in an optional `type` column.
* Type the vehicle capacity on the page, or leave it empty for an automatic value.
* Distances are straight lines in the units of your coordinates.

CVRPLIB `.vrp` files and Cordeau MDVRP files are accepted too.

## Install it or use it offline

* **Install app.** In Chrome or Edge (Windows, macOS, Linux, ChromeOS, Android) the top bar of the site shows **Install app**; on iPhone and iPad use *Share → Add to Home Screen*. The installed app opens in its own window. On the first visit the whole site, including the solver workers, the HiGHS WebAssembly module and all bundled instances (about 7 MB), is saved on the device, so both the installed app and the web page work without an internet connection. Updates are downloaded in the background; a notice offers to reload when a new version is ready.
* **Microsoft Store (Windows 10 and 11).** VRP-Learn is listed in the Microsoft Store as [VRP-Learn](https://apps.microsoft.com/detail/9MT9JHJQV9R6) (Store ID 9MT9JHJQV9R6, free). The Store package opens the same site in its own Microsoft Edge window, so it always shows the current version and works offline in the same way as the installed app.
* **Download offline.** For computers where apps cannot be installed, [`VRP-Learn-offline.zip`](https://github.com/MicheleCedolin/VRP-Learn/releases/latest/download/VRP-Learn-offline.zip) (attached to every release) contains the whole site and start files. Unzip it and double-click `start-windows.bat` (Python if present, otherwise the PowerShell built into Windows), `start-mac.command` or `start-linux.sh`; the browser opens at `http://localhost:8765/`. Opening `index.html` directly from disk does not work, because browsers do not allow the solver's background workers on `file://` pages.

## What is in the Learn guide

The mathematical models (CVRP and MDVRP), the family of variants, what changes with several depots, construction heuristics (savings, sweep, multi-terminal sweep, nearest neighbour and cheapest insertion, each animated step by step), local-search operators with animations, a catalogue of the 31 search methods with their sources, benchmark data sets, open-source solvers, and open research directions. Every citation is listed with its DOI where one could be confirmed ([`references.bib`](references.bib)). The guide opens as eight topic cards; a card expands below the grid, the long topics (heuristics, operators) are split into tabs, and "Open all topics" shows the whole page for searching or printing.

## Scope and limits

The solver is an educational implementation. It is written from the cited papers. Eleven methods have two variants: a compact teaching variant and the upgraded variant used in the accompanying study (suffix -f, for example `ils-f`, the iterated local search ILS-RVND). The study compares 19 methods: the 11 upgraded variants and the 8 methods that have one variant only (sisr, ta, rtr, grasp, msls, lns, aco, pso). The random-key random search (rkrs) is a control that the Solver keeps for teaching. Each method runs with the parameter set it had in the study: the values tuned with irace (López-Ibáñez et al., 2016) on the reference C++ implementation where they were better on test instances, the values of the cited papers otherwise; the method catalogue of the Learn guide marks the tuned ones. It does not aim to reproduce published results; for benchmark-quality solutions use the HGS card (Expert mode) or a specialised solver on your computer such as HGS-CVRP, PyVRP or FILO (links in the Learn guide). Best-known values are shown only where they could be checked against a published table.

## Repository

```
docs/      the website (GitHub Pages): index.html (Solver), learn.html (Learn), assets/, data/ (bundled examples)
           assets/exact.js, exact-worker.js, exact-ui.js: exact solver (models, model and solution files, HiGHS worker, card)
           assets/learn-cards.js: topic cards and tabs of the Learn page; assets/construct-trace.js: step traces for the construction animations
           assets/highs/: HiGHS WebAssembly build (highs-js 1.16.0, MIT licence)
           assets/hgs-ref.js, hgs-worker.js, hgs-ui.js: HGS card (HGS-CVRP and HGS-MD in a worker)
           assets/hgs/: WebAssembly builds of HGS-CVRP (unchanged, MIT licence) and HGS-MD (scripts/build_hgs.sh)
src/hgs-md/  HGS-MD: the multi-depot extension of HGS-CVRP (C++, MIT; the first commit holds the unmodified HGS-CVRP files)
           sw.js, manifest.webmanifest, assets/pwa.js, assets/icons/: installable offline app (service worker, install button)
tests/     Node tests of the solver engine, the CSV reader, the bundled examples, the reference list, the exact solver and the HGS solvers
scripts/   catalogue_site.mjs  (data/catalogue.tsv -> docs/assets/instances.js)
           render_math.mjs     (TeX source of the models -> typeset formulas in docs/learn.html)
           build_sw.mjs        (precache list and content hash of docs/sw.js; run `npm run sw` after changing docs/)
           build_hgs.sh        (HGS-CVRP at a pinned commit and src/hgs-md -> docs/assets/hgs/, needs the Emscripten SDK)
           make_offline_zip.sh, offline/  (VRP-Learn-offline.zip: the site, start files and README; built for each release)
data/      catalogue.tsv  (examples, their sources and best-known values)
```

Run the tests with Node 18 or newer: `npm test`. To try the site locally, serve the `docs/` folder with any static web server (for example `npx serve docs`).

The compiled reference implementation that was used to cross-check the solver is not part of this repository.

## Data and credits

The example instances in `docs/data/` are unmodified copies of public benchmark files and keep their original licences; they are not covered by the licence of this repository. See [`docs/data/SOURCES.txt`](docs/data/SOURCES.txt): X instances (Uchoa et al., 2017) from the HGS-CVRP repository (MIT), and the multi-depot instances of Cordeau, Gendreau and Laporte (1997) from STOM-Group/MDVRP-Instances (GPL-2.0), and twelve small A, E and P instances (Augerat et al., 1995; Christofides and Eilon, 1969) from VROOM-Project/vroom-scripts (BSD-2-Clause).

## Citing

Cedolin, M. (2026). *VRP-Learn: a browser solver and learning guide for the vehicle routing problem* (version 1.0.0) [Software]. Zenodo. https://doi.org/10.5281/zenodo.24905715 (all versions; version 1.0.0: https://doi.org/10.5281/zenodo.24905716).

Video series: Cedolin, M. (2026). *VRP-Learn video series: overview and tutorial videos* [Video]. Zenodo. https://doi.org/10.5281/zenodo.24902143

See also [`CITATION.cff`](CITATION.cff) (GitHub shows a "Cite this repository" button).

## Licence

MIT for the code and the text of this repository ([LICENSE](LICENSE)); the bundled benchmark files keep their own licences as noted above. The formulas are typeset with [KaTeX](https://katex.org) (MIT), whose style sheet and fonts are bundled in `docs/assets/katex/`. The exact solver bundles HiGHS (MIT, [highs.dev](https://highs.dev)) in the WebAssembly build of highs-js (MIT), in `docs/assets/highs/` with its licence. The HGS card bundles HGS-CVRP (Copyright (c) 2020 Thibaut Vidal, MIT licence) compiled to WebAssembly in `docs/assets/hgs/` with its licence; HGS-MD in `src/hgs-md/` is a modified version of the same code and keeps that copyright notice (`src/hgs-md/LICENSE-HGS-CVRP`) together with the MIT licence of this repository for the changes.
