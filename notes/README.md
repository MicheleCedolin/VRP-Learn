# Notes on the browser solver

Working notes of the claude.ai Project "VRP" about the browser Solver, copied here unedited on 2026-12-01 (checked byte for byte). `docs/` is the published site, so notes live in this folder instead. The notes about the study, the cluster runs and the paper are in `MicheleCedolin/VRP-Learn-core`, folder `notes/` (start with `notes/STATUS.md` there).

| File | Title (first heading) |
|---|---|
| [vrp-solver-roadmap.md](vrp-solver-roadmap.md) | VRP Solver: roadmap for a user-friendly, benchmark-capable solver (planning chat) |
| [vrp-solver-progress.md](vrp-solver-progress.md) | VRP Solver: progress and decisions (chat "Kodlama"; work packages WP2-WP5) |
| [vrp-solver-tuned-params-browser.md](vrp-solver-tuned-params-browser.md) | Tuned (irace) parameters in the browser Solver: scope, values, check and implementation plan |
| [vrp-solver-tuned-params-applied.md](vrp-solver-tuned-params-applied.md) | Tuned parameters in the browser Solver and in the C++ core: implementation (2026-11-25) |
| [vrp-solver-wp5-js-vs-cpp.md](vrp-solver-wp5-js-vs-cpp.md) | WP5: JavaScript engine versus C++ core at equal compute time (measurement of 2026-11-24) |

Dates: the notes were written between 2026-11-23 and 2026-11-25. Later state (for example the seven methods running with tuned parameters, commit `946787e`) is in the git history. The work package WP4 (user-supplied method) is in the repository (`docs/data/custom-method-template.js`, `tests/custom_method.cjs`, Content-Security-Policy in `docs/index.html`); it is described in `vrp-solver-progress.md`.
