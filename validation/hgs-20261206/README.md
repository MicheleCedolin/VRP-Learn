# Validation of the HGS card (2026-12-06)

Two questions, 245 runs (`runs.csv`, summary tables in `summary.md`):

1. **Does the WebAssembly build of HGS-CVRP behave like the native C++ code?** 8 CVRP instances (CMT1, CMT6, Golden_9, X-n101-k25, X-n153-k22, X-n261-k13, X-n401-k29, X-n502-k39), 5 seeds, 30 s per run, same distance matrix in both engines (dumped from the page's parser by `scripts/dump.cjs`). Result: the WebAssembly build performs on average 0.84 times as many iterations per second as the native build (range 0.77–0.90); the mean gap to the best-known value is 0.263 % (WebAssembly) against 0.222 % (native), both reach the same best values on the small instances, and the difference on the large ones is of the size expected from the 16 % fewer iterations.
2. **How good is HGS-MD, our multi-depot extension?** All 33 Cordeau instances, 5 seeds, time limit 0.5 s per customer (between 20 and 180 s), WebAssembly in Node. Reference: the best values of HGSADC over all experiments of Vidal et al. (2012), *Operations Research* 60(3):611–624, Table EC.3. Result: all 165 runs feasible; at least one run reaches the reference on 29 of 33 instances, 135 of 165 runs reach it; mean gap of the best run 0.005 %, of the average run 0.020 %; largest gaps on pr10 (best +0.10 %, mean +0.22 %) and p08 (best +0.06 %, mean +0.10 %). These are values of HGS-MD, not of the method of Vidal et al. (2012).

Reproduce (Linux, Node 18+, g++; HGS-CVRP sources at commit 1a92795):

```
S=HGS-CVRP/Program
g++ -O3 -DNDEBUG -I$S scripts/native.cpp $S/{AlgorithmParameters,C_Interface,Genetic,Individual,LocalSearch,Params,Population,Split}.cpp -o /tmp/native_hgs
bash scripts/run_validation.sh "$PWD/../.." out 3      # about 95 minutes with 3 parallel runs
python3 scripts/analyse.py out/runs.csv scripts/bks.json
```

Run times are wall-clock limits, so results depend on the machine; the iteration counts in `runs.csv` give the work done.
