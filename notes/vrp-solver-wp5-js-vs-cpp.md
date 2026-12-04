# WP5: JavaScript engine versus C++ core at equal compute time (measurement of 2026-11-24)

Chat "Kodlama". Purpose: evidence for the decision "keep the browser Solver on the JavaScript engine, or build a WebAssembly engine from the C++ core". The decision itself is the author's and is still open. Raw files: `results/wp5_js_vs_cpp_20261124/` in the local private tree (`js_runs.csv`, `cpp_runs.csv`, `wp5_cells.csv`, scripts `js_bench.cjs`, `one.sh`, `analyse.cjs`); not yet pushed to `MicheleCedolin/VRP-Learn-core`.

## Set-up

* 10 instances: CMT1, CMT6 (duration limit), X-n101-k25, X-n153-k22, X-n261-k13, Golden_9, X-n401-k29, X-n502-k39, p08 and pr05 (multi-depot).
* The 20 compact methods, which exist in both engines (the upgraded `-f` variants exist only in C++ and are not part of this comparison). Default parameters, savings start, full operator set, k = 12.
* 3 seeds, target 5 s per run. Both engines: a timing run sizes the iteration budget, one pilot run rescales it, then the seeds run with a fixed iteration budget. 600 runs per engine.
* JavaScript: site engine at commit `eed7fbe` in Node 22 (V8, the engine of Chromium). C++: `vrp_experiments bench --time 5 --seeds 3 --pilot 1 --no-early-stop`, commit `e3e3dfc`.
* Machine: the 2-core working environment; for every instance the two engines ran at the same time, one core each. About 80 min wall time.

## Results

**Time target.** Runs within +-10 % of 5 s: C++ 89.3 %, JavaScript 73.8 % (median 4.98 s and 4.96 s). The JavaScript misses are concentrated in the population and random-key methods (grasppr up to 19 s, de down to 0.9 s, ga, brkga, pso, scatter): one pilot run with another seed does not predict their time well.

**Speed** (iterations per second, C++ / JavaScript, median over instances): overall median 4.1. By family: trajectory 2.0, destroy and repair 3.5, multi-start 7.6, random-key 13.9, population 15.1. Range over all cells 0.5 to 52.

**Solution quality at equal time** (difference of mean cost, JavaScript minus C++, in % of C++; 180 cells, pr05 left out, see below): mean 1.01 %, median 0.53 %. JavaScript is worse by more than 1 % in 66 cells and never better by more than 1 %; 83 cells are within 0.5 %. By family: trajectory mean 0.37 % (median 0.23 %), destroy and repair 0.64 % (0.44 %), multi-start 1.56 % (1.50 %), random-key 1.20 % (0.68 %), population 1.94 % (1.76 %). Restricted to the 130 cells in which both engines met the time target: mean 0.65 %, median 0.25 %. SISR: 0.01 %.

**Best method per engine against the best-known value** (CVRP instances): the best JavaScript method reaches 0.00 % on CMT1, CMT6 and X-n101-k25, 0.39 % on X-n153-k22, 1.14 % on X-n261-k13, 0.67 % on X-n401-k29, 0.31 % on X-n502-k39, 1.65 % on Golden_9; the best C++ method: 0.00, 0.00, 0.01, 0.56, 1.04, 0.44, 0.16, 1.48 %.

## Defect found in the browser Solver (not a speed matter)

On **pr05** 31 of 60 JavaScript runs ended infeasible (methods aco, de, grasp, ils, msls, pso, rkrs, rtr, sa, ta, tabu, vns). Cause: the savings start uses 6 routes at two depots where the fleet is 5, and these methods do not repair a start that violates the fleet limit. The C++ driver repairs the start before every run (`start_repaired = 1` in all 60 runs), all C++ runs are feasible. The page showed such results as infeasible, so nothing wrong was claimed, but instances with a tight fleet were not solved by these methods.

## Fix of the defect (2026-11-24, approved by the author; local commit `554bbbd` in `MicheleCedolin/VRP-Learn`, push to `main` waits for approval)

* `VRP.commonStart(I, construct)` in `docs/assets/vrp.js`, used by `VRP.createJob`: a constructed start that violates a constraint is repaired once by short penalised SISR runs with the fixed seed 987654321 (20 000, then 80 000, then 320 000 iterations), the same procedure as `commonStart` of the C++ driver; a feasible construction is returned unchanged. The repair is cached per worker and is not part of the time budget (about 0.6 s on pr05 and pr10).
* Affected instances of the bundled library: **pr05 and pr10 only** (savings start; sweep and nearest-neighbour starts of all 33 multi-depot instances end feasible as well). The other 165 instances are unchanged.
* Check: the twelve methods that failed on pr05 now end feasible on pr05 and pr10 (2 s runs); a new test in `tests/site_data.cjs` runs all 20 methods on pr01 to pr10 through `createJob`. `npm test` green, 87 tests, about 85 s.
* Side effect to know: as in the C++ study, the repaired start of these two instances is already a good solution (pr05: 2778.6 infeasible savings, 2379.9 repaired), so weak methods add little to it; results on pr05 and pr10 say less about the methods than on other instances. The page states that the runs started from a repaired solution.
* `repairFleet` alone was not enough: it is already applied inside the savings construction and fails on these two instances, hence the search-based repair.

## Reading of the numbers (for the decision)

* Speed alone does not justify WebAssembly for the methods that perform best: for the single-solution methods the gap at equal time is a few tenths of a percent, and SISR is equal.
* The gap is material (1.5 to 2 %) for population, multi-start and random-key methods, where the C++ core is 8 to 15 times faster.
* What WebAssembly would add beyond speed is the content of the C++ core: the upgraded `-f` variants and tuned parameters (decision of the author so far: not ported to the browser). Cost: a build chain, a binary to ship and test on every browser, and the C++ source would have to stay private while its compiled form becomes public.
* Limits of this measurement: 3 seeds, 10 instances, one machine, Node instead of a browser tab, default parameters, time target missed in a quarter of the JavaScript runs. It supports orders of magnitude, not a ranking of methods.
