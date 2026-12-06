#!/usr/bin/env bash
# HGS validation for VRP-Learn: (1) HGS-CVRP WebAssembly vs native C++ on 8 CVRP instances, 5 seeds, 30 s;
# (2) HGS-MD (WebAssembly) on the 33 Cordeau MDVRP instances, 5 seeds, T = clamp(0.5 s x customers, 20, 180) s.
# usage: run_validation.sh REPO OUTDIR [JOBS]   (needs /tmp/native_hgs built from native.cpp)
set -euo pipefail
R="$1"; OUT="$2"; J="${3:-4}"; HERE="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$OUT/dumps"
CVRP="CMT1 CMT6 Golden_9 X-n101-k25 X-n153-k22 X-n261-k13 X-n401-k29 X-n502-k39"
MD="p01 p02 p03 p04 p05 p06 p07 p08 p09 p10 p11 p12 p13 p14 p15 p16 p17 p18 p19 p20 p21 p22 p23 pr01 pr02 pr03 pr04 pr05 pr06 pr07 pr08 pr09 pr10"
jobs="$OUT/jobs.txt"; : > "$jobs"
for i in $CVRP; do node "$HERE/dump.cjs" "$R" "$i" "$OUT/dumps/$i.txt"; for s in 1 2 3 4 5; do
  echo "wasm hgs $i 30 $s" >> "$jobs"; echo "native hgs $i 30 $s" >> "$jobs"; done; done
for i in $MD; do n=$(node -e "const fs=require('fs');const V=require('$R/docs/assets/vrp.js');console.log(V.parseInstance(fs.readFileSync('$R/docs/data/mdvrp/$i','utf8'),'$i').n)")
  T=$(python3 -c "print(min(180,max(20,round(0.5*$n))))"); for s in 1 2 3 4 5; do echo "wasm hgsmd $i $T $s" >> "$jobs"; done; done
one() {
  read -r eng solver inst T seed <<< "$1"
  if [ "$eng" = wasm ]; then line=$(node "$HERE/wasm.cjs" "$R" "$solver" "$inst" "$T" "$seed" | grep RESULT)
  else line=$(/tmp/native_$solver "$OUT/dumps/$inst.txt" "$T" "$seed" | awk '/FINISHED AFTER/{it=$6} /^RESULT/{print $0" "it" 1"}'); fi
  echo "$eng,$solver,$inst,$T,$seed,$(echo "$line" | awk '{print $2","$3","$4","$5}')"
}
export -f one; export R OUT HERE
echo "engine,solver,instance,time_limit,seed,cost,seconds,iterations,feasible" > "$OUT/runs.csv"
# longest jobs first
sort -k4,4nr "$jobs" | xargs -P "$J" -I{} bash -c 'one "{}"' >> "$OUT/runs.csv"
echo done
