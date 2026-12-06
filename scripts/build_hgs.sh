#!/usr/bin/env bash
# Builds the two HGS solvers of the Solver page as WebAssembly, in docs/assets/hgs/:
#  hgs.js/.wasm     HGS-CVRP, the reference solver (single depot), compiled unchanged from the pinned commit;
#  hgsmd.js/.wasm   HGS-MD, the multi-depot extension of HGS-CVRP written for VRP-Learn (source in src/hgs-md/).
# HGS-CVRP: Vidal (2022), Computers & Operations Research 140:105643, MIT licence, https://github.com/vidalt/HGS-CVRP
# The source is compiled unchanged from the pinned commit; only the C interface (C_Interface.cpp, solve_cvrp_dist_mtx) is
# exported, so the page passes its own distance matrix and costs are defined exactly as in the rest of the app.
# Needs git and an activated Emscripten SDK (em++ on the PATH); the committed files were built with emsdk 7.0.3.
# Usage: scripts/build_hgs.sh [WORKDIR]
set -euo pipefail
HGS_COMMIT=1a927955cd2861a29d978f0d359d6e647db9319c      # 2025-03-26, latest commit of vidalt/HGS-CVRP at build time
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${1:-$(mktemp -d)}"
OUT="$ROOT/docs/assets/hgs"
command -v em++ >/dev/null || { echo "em++ not found: install and activate the Emscripten SDK (https://emscripten.org)"; exit 1; }
if [ ! -d "$WORK/HGS-CVRP" ]; then git clone https://github.com/vidalt/HGS-CVRP "$WORK/HGS-CVRP"; fi
git -C "$WORK/HGS-CVRP" checkout -q "$HGS_COMMIT"
S="$WORK/HGS-CVRP/Program"
mkdir -p "$OUT"
em++ -O3 -DNDEBUG -fwasm-exceptions \
  "$S"/AlgorithmParameters.cpp "$S"/C_Interface.cpp "$S"/Genetic.cpp "$S"/Individual.cpp \
  "$S"/LocalSearch.cpp "$S"/Params.cpp "$S"/Population.cpp "$S"/Split.cpp \
  -o "$OUT/hgs.js" \
  -sMODULARIZE=1 -sEXPORT_NAME=HGSModule -sENVIRONMENT=web,worker,node \
  -sALLOW_MEMORY_GROWTH=1 -sSTACK_SIZE=1048576 \
  -sEXPORTED_FUNCTIONS=_solve_cvrp_dist_mtx,_delete_solution,_malloc,_free \
  -sEXPORTED_RUNTIME_METHODS=HEAPF64,HEAP32,getValue,setValue
em++ -O3 -DNDEBUG -fwasm-exceptions "$ROOT"/src/hgs-md/*.cpp -o "$OUT/hgsmd.js" \
  -sMODULARIZE=1 -sEXPORT_NAME=HGSMDModule -sENVIRONMENT=web,worker,node \
  -sALLOW_MEMORY_GROWTH=1 -sSTACK_SIZE=1048576 \
  -sEXPORTED_FUNCTIONS=_solve_mdvrp,_delete_md_solution,_malloc,_free \
  -sEXPORTED_RUNTIME_METHODS=HEAPF64,HEAP32,getValue,setValue
cp "$S/../LICENSE" "$OUT/LICENSE"
echo "HGS-CVRP $HGS_COMMIT" > "$OUT/VERSION.txt"
em++ --version | head -1 >> "$OUT/VERSION.txt"
chmod 644 "$OUT"/*.wasm
ls -l "$OUT"
