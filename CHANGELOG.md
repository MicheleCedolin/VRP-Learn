# Changelog

All notable changes to VRP-Learn are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the version numbers follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

Planned as version 1.1.0 (teaching interface). The version number, the citation metadata and the Zenodo record are updated when the release is made.

### Added
- "Learn by doing" card under the map of the Solver (`docs/assets/teach.js`), with three exercises on the loaded instance: *Starting solution* (build only the construction heuristic chosen in panel 2 and compare its cost with the best search run and the best-known value), *Savings step by step* (the Clarke and Wright savings list, one link at a time, with the arithmetic of each saving and the reason it is merged, rejected or skipped; single depot, up to 60 customers) and *Draw your own routes* (click the customers in visiting order, see load and distance per route, and compare the plan with the savings and nearest-neighbour heuristics, the best search run and the best-known value; single depot, up to 120 customers; keyboard accessible).
- Learn page: new topic "0. Start here" with the intended audience, five learning objectives, a two-hour learning path through the page and the Solver, and a glossary of 20 terms; the Solver's guide links to it.
- Tooltips on the result figures (best cost, gap, mean ± sd, feasibility) and on the search-method field.
- Savings animation (Learn, section 4.A): links skipped because a customer is already inside a route are now shown and explained, next to the capacity rejections.
- Learn page sub-tabs follow the WAI-ARIA tabs pattern: arrow keys, Home and End move between the parts, and each part is labelled as a tab panel.
- Link to the sister app VRP Variants (open routes, time windows, mixed fleets; https://michelecedolin.com/VRP-Variants/) in the family bar of the Solver, Learn and privacy pages.
- Privacy policy page (`docs/privacy.html`), linked from the footer of the Solver and Learn pages; needed for the Microsoft Store listing.
- Web app manifest: six screenshots (four wide, two narrow) under `docs/assets/screenshots/`, `orientation`, `dir` and `prefer_related_applications`, as recommended by PWABuilder for store packages.
- Link to the Microsoft Store listing ([9MT9JHJQV9R6](https://apps.microsoft.com/detail/9MT9JHJQV9R6)) in the README and in the Zenodo and citation metadata.
- "Try an example" button and step-by-step replay of the best routes.
- Anonymous usage counts with GoatCounter (page views and events such as solve started, solve finished, file downloaded; no cookies, no IP addresses stored). The privacy policy, the footer and the page's Content-Security-Policy are updated accordingly.
- Performance page (`docs/performance.html`, linked from every footer): gap to the best-known values and run times of the default setting (SISR, Standard effort, 5 seeds) on CMT1 to CMT5 and five X instances, HGS-CVRP with the same time, and the exact model on 12 small instances. The scripts in `scripts/benchmark/` reproduce every number (`run.sh`, then `make_page.py`).
- Instance table of a benchmark set: 20 rows per page with Previous and Next buttons and a "1–20 of 100" counter; filters and sorting start again at the first page, and opening the table shows the page that holds the loaded instance.

### Changed
- Display name "VRP Solver" (title, header, installed app); repository, addresses and citation are unchanged.
- Simple mode starts on A-n32-k5 (31 customers) instead of X-n101-k25 (100 customers); Expert mode and shared links keep their instance.
- Simple mode lists six core methods (one per family, with plain names, the recommended default first) instead of all 31; Expert mode keeps the full grouped list. A link with one of these methods no longer switches the page to Expert mode.
- The starting-solution choice (savings, sweep, nearest neighbour) is shown in Simple mode too, and is written to shared links in both modes.
- Route replay caption: it now reads "time … (longest route) · total distance …". The clock ends at the longest route, so the old label "distance driven" showed the longest route, not the solution's cost.
- Learn page, sections 1.1 and 3.1: the models are described as solved by the exact card with HiGHS for small instances (the old text said that no MILP solver was used). Section 5.1: the CROSS-exchange note now says that the Full preset also swaps segments of up to two customers. Section 2: the VRPTW row links to VRP Variants.
- The family bar of the guide page links to VRP Variants, like the other pages.
- Method runs are sized from a rate measured after a short warm-up, so a run takes close to its target time (with a 10-second target, runs on ten benchmark instances took 3.2 to 10.3 seconds before and 8.8 to 12.0 seconds after); the time estimate keeps a wider margin, and the start page states the size limits of the exact solver.

### Fixed
- "Try an example" now opens the benchmark set that holds A-n32-k5 in the instance picker, instead of leaving the previously open set (for example X) highlighted.

### Security
- KaTeX, used only at build time to typeset the formulas of the Learn page, updated from 0.16.47 to 0.18.2 (advisory GHSA-238p-pmpm-9mq7, low severity). The published site runs no KaTeX code, so visitors were not exposed. The formulas were rendered again (the new version only renames internal classes, for example `strut` to `katex-strut`) and the bundled style sheet `docs/assets/katex/katex.min.css` was replaced to match; the fonts are unchanged.

## [1.0.0] - 2026-12-07

First public release. Earlier development builds (tagged V1.1.0 to V1.6.0 on GitHub during development) are merged into this release and are not supported versions; the full history remains in the repository.

### Solver
- CVRP and MDVRP with vehicle capacity, route-duration limit, service times and fleet size per depot; symmetric Euclidean distances (rounded or real, following the CVRPLIB convention of each set), geographic coordinates or an uploaded distance matrix.
- 31 search methods: the 19 methods of the accompanying computational study (11 upgraded `-f` variants and 8 single-variant methods, with the irace-tuned or literature parameters of the study), 11 compact teaching variants and a random-key random-search control; savings, sweep and nearest-neighbour starts; selectable local-search operators including SWAP*.
- Several runs per method with convergence, dispersion and route charts; equal-time comparison of several methods with ranking; downloads of the best solution, the runs (CSV) and the map (PNG); shareable links that record the settings; Simple and Expert modes.
- Exact solution card: two-index flow model solved with HiGHS (WebAssembly) in the browser, LP lower bound with rounded capacity cuts, model export (.lp, .mps) and import of Gurobi, HiGHS and CPLEX solution files.
- HGS card: HGS-CVRP (Vidal 2022, MIT) compiled unchanged to WebAssembly as the reference solver for one depot, and HGS-MD, a multi-depot extension of HGS-CVRP written for this software (`src/hgs-md/`), with time limit, seed, convergence chart and solution download.

### Learn guide
- Mathematical models of the CVRP and MDVRP, variants, single versus multiple depots, construction heuristics with step-by-step animations, local-search operators with animations, the method catalogue with sources, benchmark sets, open-source solvers and further research directions; every citation with its DOI where one could be confirmed.

### Data
- 179 bundled benchmark instances: X (100), CMT (14), Golden (20), Cordeau MDVRP (33) and 12 small A, E and P instances, with checked best-known values; sources and licences in `docs/data/SOURCES.txt`.

### Offline use
- Installable app (PWA) that works without a connection after the first visit, and an offline zip with start files for each release.

### Reproducibility
- Seeded random numbers; the runs CSV and the solution files record the settings and the app version; Node test suite (`npm test`) run on every push.
