# Tuned (irace) parameters in the browser Solver: scope, values, check and implementation plan

Status: 2026-11-25 (Kuwait), planning chat "VRP solver". Request of the author: the Solver in the app still runs with the old default parameters; it should use the parameters tuned with irace. **Code is written in the chat "Kodlama"; this is the hand-over. This chat changed no repository file.** Sources: `MicheleCedolin/VRP-Learn` main `eed7fbe` (site engine), `MicheleCedolin/VRP-Learn-core` `164e707` (`tuning/results/<method>/best_config.txt`, final for all 18 methods), `claude/vrp-learn-core/tuned-params-in-code.md`, `claude/vrp-learn-core/tuned-params-handoff.md`, `claude/vrp-learn-core/method-parameters.md`.

## 1. Scope: only 7 of the 20 browser methods can take the tuned values

The browser engine has the **compact** variant of every method (twin of the C++ compact code). The irace study tuned the variant that won the equal-budget check, so 11 of the 18 tuned sets belong to the upgraded `-f` variants, which are not in the browser (decision of the author: upgraded variants are not ported).

| Browser method | Tuned in the study as | Transfer |
|---|---|---|
| sisr, ta, rtr, grasp, lns, aco, pso | the compact variant (same id, same parameter names and meaning) | **yes, 21 parameters** |
| sa, ils, tabu, vns, alns, ig, ga, grasppr, scatter, brkga, de | the upgraded `-f` variant (different parameters, e.g. sa-f resetfactor / tfloor; browser `sa` has t0, tf, cycles, reheat) | **no**: stay at their literature defaults |
| msls, rkrs | no parameters | nothing to do |

Parity of the 7 was checked in the code (browser `methods.js` / `vrp.js` against C++ `methods.cpp` / `metaheuristics.cpp`): same acceptance rules, same scaling by the mean arc (`cost of the start / (n + routes)`), same names and defaults. Browser-only extras are not part of the tuned sets and stay as they are: aco `k` = 20 (same as C++ `kn`), pso `pls` = 0.05.

## 2. Values (final cluster values, `best_config.txt`)

| method | parameter = tuned value (default) |
|---|---|
| sisr | cbar 17.026 (10), lmax 17 (10), alpha 0.0024 (0.01), blink 0.0249 (0.01), t0 1.2649 (0.45), tf 0.0103 (0.0045) |
| ta | th0 0.5893 (0.05) |
| rtr | dev0 0.0106 (0.02) |
| grasp | alpha 0.056 (0.2) |
| lns | qlo 0.1415 (0.05), qhi 0.2506 (0.2) |
| aco | alpha 3.5482 (1), beta 6.0817 (3), rho 0.2683 (0.1), ants 11 (10) |
| pso | w0 0.7427 (0.9), w1 0.3096 (0.4), c1 1.2961 (1.5), c2 2.101 (1.5), vmax 0.197 (0.5), swarm 42 (20) |

Note: `tuned-params-handoff.md` still shows the first pilot value for grasp (alpha 0.0367); the final value is **0.056** (`tuning/results/grasp/best_config.txt`). Check `tuned-params-in-code.md` / `tunedParams("grasp")` in the pushed C++ code against it.

## 3. What has to change in the code (found by reading the engine)

1. **`docs/assets/methods.js`**: each engine builds its parameters as `Object.assign({ defaults }, env.params)` (ta line 304, rtr 309, grasp 355, lns 394, aco 481, pso 648). The page never passes `params` (no parameter box; `solver.js` only prints the text), so the new values belong into these default objects. Keep the literature defaults reachable (for example a constant `V.DEFAULT_PARAMS` and an option such as `cfg.defaults = true`) because the cross-engine check against the C++ default study and some tests need them.
2. **`docs/assets/vrp.js`, `createSearch`, SISR branch (line 707):** the SISR parameters are hard-coded (`cbar 10, lmax 10, alpha 0.01, blink 0.01`, `T0 = 0.45 x mean arc`, `Tf = 0.0045 x mean arc`) and `cfg.params` is ignored. They must be read from `cfg.params` (`cbar, lmax, alpha, blink, t0, tf`); ILS keeps its own constants. The patch used in the check below changes exactly these two lines (the first builds `p` from the defaults plus `cfg.params`, the second takes `t0` / `tf` from `cfg.params` when given), only for `mode === 'sisr'`.
3. **Equal-time budgets:** `VRP.calibrate` sizes the iteration budget with the parameters it is given (`o.params`), but the page and the worker pass only `ops` and `k`. Once the values are the defaults of the engine this is automatically right; if they are applied through an external table instead, `calibrate` must receive the same table. Reason: one SISR iteration with the tuned `cbar` and `lmax` is slower than with the defaults, so a budget calibrated with the old values would overrun the chosen time (in the check below the tuned runs took 0.90 to 1.13 times the time of the default runs even when each configuration was calibrated itself).
4. **Texts:** the `params` string of the 7 methods in `META` (shown in the Learn catalogue and, as "Defaults: ...", on the Solver page, `solver.js` line 63) must show the tuned values and say they were tuned with irace; the page label "Defaults" should become "Parameters". README, Learn page and Solver footer say the solver "is not tuned"; this has to say that 7 methods use irace-tuned parameters and 11 use literature defaults. The pages show parameter values only, no experiment results. Citation for irace (Lopez-Ibanez et al., 2016) and a sentence that tuning was done on the C++ implementation with 28 training instances (`tuning/split/train.txt`), as the paper will say.
5. **Tests:** (a) a fixture with the 21 values compared with `tuning/results/*/best_config.txt`; (b) SISR honours `cfg.params` (cost differs from default, feasible); (c) `cfg.defaults` reproduces the old results (same seed, same cost as before the change); (d) update `scripts/cross_engine.cjs` of VRP-Learn-core so that the JS versus C++ comparison runs both engines with the same parameter set (defaults for the existing check, tuned for a new one); (e) existing `npm test` stays green.
6. **Not part of this change:** the 11 other methods; any parameter box in the UI; porting `-f` variants (WP5 decision still open).

## 4. Check on the browser engine (2026-11-25)

Purpose: see whether the tuned values do any harm in the browser before they become the defaults. Not evidence for the paper (the tuned-versus-default study of the 139 test instances in C++ is still to be run).

* Engine: `eed7fbe` in Node 22 with the SISR patch of section 3 in a private copy (no repository file changed). Methods: the 7 above. Instances: CMT3, CMT4, X-n153-k22, p04, all from the **test** split (not used for tuning). 3 seeds, 3 s target per run, 2 cores in parallel; each configuration was calibrated separately (same procedure as the page), then run with its own fixed iteration budget; 168 runs, all feasible.
* Result (mean cost of tuned minus default, in % of default; negative = tuned better), per instance CMT3 / CMT4 / X-n153-k22 / p04:

| method | CMT3 | CMT4 | X-n153-k22 | p04 | mean | tuned better in | time tuned / default |
|---|---|---|---|---|---|---|---|
| ta | -5.34 | -6.52 | -2.39 | -6.42 | **-5.17** | 4 of 4 | 1.03 |
| aco | -0.48 | -0.44 | -0.39 | -1.04 | -0.59 | 4 of 4 | 1.06 |
| pso | -0.06 | -0.17 | 0.00 | -0.28 | -0.13 | 3 of 4 | 0.90 |
| sisr | 0.00 | -0.34 | +0.05 | -0.03 | -0.08 | 2 of 4 | 0.94 |
| grasp | -0.34 | +0.41 | -0.50 | +0.32 | -0.03 | 2 of 4 | 1.13 |
| rtr | +0.74 | +0.12 | -0.03 | -0.20 | +0.16 | 2 of 4 | 0.97 |
| lns | +0.32 | +0.30 | -0.92 | +1.01 | +0.18 | 1 of 4 | 0.99 |

* Reading: ta clearly better; aco slightly better; pso, sisr, grasp, rtr, lns within the noise of 3 seeds on 4 instances (the irace response of rtr, lns and others was flat, see `tuned-params-handoff.md`). No method clearly worse, no infeasible run. Limits: 3 seeds, 4 instances, 3 s, one machine, Node instead of a browser tab; the tuned values were fitted on the C++ engine at 24 s per 100 customers and the browser budgets are shorter (2 to 25 s per run).
* Script and raw data: `check_tuned.cjs` and `all.csv` in the working environment of this chat; they can be added to the project on request.

## 5. Decisions

* Apply all 7 for consistency with the study (recommended; the values are the study's configuration and nothing got clearly worse), or only ta, aco, pso where the check shows a gain. The planning chat recommends all 7.
* The 11 other methods stay at literature defaults; the page must say which methods are tuned. Tuning the compact browser variants themselves would be a new irace study (not planned).
* Wording of the tuning statement on the Learn page.
