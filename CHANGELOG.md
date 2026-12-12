# Changelog

All notable changes to VRP-Learn are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the version numbers follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- Link to the sister app VRP Variants (open routes, time windows, mixed fleets; https://michelecedolin.com/VRP-Variants/) in the family bar of the Solver, Learn and privacy pages.
- Privacy policy page (`docs/privacy.html`), linked from the footer of the Solver and Learn pages; needed for the Microsoft Store listing.
- Web app manifest: six screenshots (four wide, two narrow) under `docs/assets/screenshots/`, `orientation`, `dir` and `prefer_related_applications`, as recommended by PWABuilder for store packages.
- Link to the Microsoft Store listing ([9MT9JHJQV9R6](https://apps.microsoft.com/detail/9MT9JHJQV9R6)) in the README and in the Zenodo and citation metadata.
- "Try an example" button and step-by-step replay of the best routes.
- Anonymous usage counts with GoatCounter (page views and events such as solve started, solve finished, file downloaded; no cookies, no IP addresses stored). The privacy policy, the footer and the page's Content-Security-Policy are updated accordingly.

### Changed
- Display name "VRP Solver" (title, header, installed app); repository, addresses and citation are unchanged.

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
