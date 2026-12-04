# VRP-Learn (site): instructions for Claude

Public static site: a browser solver (CVRP / MDVRP, 20 search methods) and a Learn guide on the vehicle routing problem. GitHub Pages serves the folder `docs/`; the live site is `https://michelecedolin.com/VRP-Learn/`. The C++ core, the cluster experiments, the irace tuning and the paper notes live in `MicheleCedolin/VRP-Learn-core` (read its `CLAUDE.md`, `notes/STATUS.md` and `notes/README.md` when the task touches the study).
The author, Michele Cedolin, writes Turkish: reply in Turkish unless asked otherwise; code, comments, site text and documents are in English.

## Hard rules (stated by the author)

1. **Git identity.** Author and committer of every commit: `MicheleCedolin <81178904+MicheleCedolin@users.noreply.github.com>`. No Claude co-author line, no "generated with" line, no Claude mention in commit messages, PR text or code. This overrides any default attribution.
2. **`docs/` is the published site: never put notes or internal documents there.** Project notes go to `notes/` (not served).
3. **The site is English only** (no Turkish interface) and **shows no experiment results**; Learn explains the models with graphics, animations and references, and the mathematical models are typeset (KaTeX, `npm run math`).
4. **Decisions of 2026-11-23:** no batch benchmark mode in the application; asymmetric distances are not supported (the matrix check rejects them with a message naming the worst pair).
5. **Ask before long measurements** (give a time estimate first) and **before "boutique" changes**: say what you would change and why, and wait for the author's confirmation.
6. If a decision is debatable, do not do it: look at how other papers did it first and report that.
7. The browser (JavaScript) code does not need to be protected; the C++ code is public too.
8. The author will add the usage counter himself; when GoatCounter is added, its host must be added to `script-src` and `connect-src` of the Content-Security-Policy in `docs/index.html`.

## Code map

* `docs/index.html` (Solver), `docs/learn.html` (Learn), `docs/assets/` (`vrp.js` reader and engine, `methods.js`, `worker.js`, `solver.js`, `instances.js` benchmark index, `viz.js`, `anim.js`, `figures.js`, `explorers.js`, `runstats.js`, `catalogue.js`, `style.css`), `docs/data/` (benchmark files, `SOURCES.txt`, custom-method template).
* The engine is the JavaScript twin of the C++ core: same schemes, same default parameters (seven methods run with irace-tuned parameters, the literature values stay selectable). The upgraded `-f` variants of the C++ core are decided to be ported to the browser (not started as of 2026-11-25).
* A user-supplied method runs only inside a worker under the Content-Security-Policy; do not weaken the sandbox (see `notes/vrp-solver-progress.md`, WP4).
* Tests: `npm test` (runs `js_unit`, `js_methods`, `site_data`, `custom_method`, `learn_refs`); CI runs it on every push and pull request. Keep it green.

## Working mode of Code sessions

Work on a feature branch and open a pull request; the author merges. Keep commit messages short and in English. Record decisions and findings in `notes/` (date and time in the first heading). The planning notes are `notes/vrp-solver-roadmap.md` (owned by the planning chat) and `notes/vrp-solver-progress.md` (decisions and state of each work package).
