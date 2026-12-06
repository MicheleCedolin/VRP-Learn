# Summarise runs.csv of run_validation.sh -> markdown tables (stdout).
# usage: python3 analyse.py runs.csv instances_bks.json
import csv, json, sys, statistics as st
rows = list(csv.DictReader(open(sys.argv[1])))
bks = json.load(open(sys.argv[2]))
VIDAL = dict(p01=576.87,p02=473.53,p03=641.19,p04=1001.04,p05=750.03,p06=876.50,p07=881.97,p08=4372.78,p09=3858.66,p10=3631.11,p11=3546.06,
  p12=1318.95,p13=1318.95,p14=1360.12,p15=2505.42,p16=2572.23,p17=2709.09,p18=3702.85,p19=3827.06,p20=4058.07,p21=5474.84,p22=5702.16,
  p23=6078.75,pr01=861.32,pr02=1307.34,pr03=1803.80,pr04=2058.31,pr05=2331.20,pr06=2676.30,pr07=1089.56,pr08=1664.85,pr09=2133.20,pr10=2868.26)
def g(c, b): return 100 * (c - b) / b
bad = [r for r in rows if r['feasible'] != '1' or r['cost'] in ('', 'nan')]
print(f"Runs: {len(rows)}; infeasible or failed: {len(bad)}\n")
# 1. HGS-CVRP wasm vs native
print("## 1. HGS-CVRP: WebAssembly vs native C++ (5 seeds, 30 s each)\n")
print("| Instance | n | BKS | WASM mean gap % | WASM best gap % | native mean gap % | native best gap % | iterations WASM / native |")
print("|---|---|---|---|---|---|---|---|")
ratios = []; wm = []; nm = []
for inst in sorted({r['instance'] for r in rows if r['solver'] == 'hgs'}, key=lambda s: (s[0], len(s), s)):
    W = [r for r in rows if r['solver'] == 'hgs' and r['instance'] == inst and r['engine'] == 'wasm']
    N = [r for r in rows if r['solver'] == 'hgs' and r['instance'] == inst and r['engine'] == 'native']
    b = bks[inst]['bks']; n = bks[inst]['n']
    gw = [g(float(r['cost']), b) for r in W]; gn = [g(float(r['cost']), b) for r in N]
    ir = st.mean(int(r['iterations']) for r in W) / st.mean(int(r['iterations']) for r in N)
    ratios.append(ir); wm.append(st.mean(gw)); nm.append(st.mean(gn))
    print(f"| {inst} | {n} | {b:g} | {st.mean(gw):.3f} | {min(gw):.3f} | {st.mean(gn):.3f} | {min(gn):.3f} | {ir:.2f} |")
print(f"| **mean** | | | **{st.mean(wm):.3f}** | | **{st.mean(nm):.3f}** | | **{st.mean(ratios):.2f}** (geo. {st.geometric_mean(ratios):.2f}) |\n")
# 2. HGS-MD Cordeau
print("## 2. HGS-MD on the Cordeau MDVRP instances (WebAssembly, 5 seeds, T = clamp(0.5 s x n, 20, 180))\n")
print("Reference: best value of HGSADC over all experiments of Vidal et al. (2012), Table EC.3.\n")
print("| Instance | n | depots | T (s) | reference | HGS-MD best | best gap % | mean gap % | sd of cost | runs at the reference |")
print("|---|---|---|---|---|---|---|---|---|---|")
mg = []; bg = []; hits = 0
for inst in VIDAL:
    R = [r for r in rows if r['solver'] == 'hgsmd' and r['instance'] == inst]
    if not R: continue
    c = [float(r['cost']) for r in R]; ref = VIDAL[inst]
    h = sum(1 for x in c if x <= ref + 0.005); hits += h
    mg.append(g(st.mean(c), ref)); bg.append(g(min(c), ref))
    print(f"| {inst} | {bks[inst]['n']} | {bks[inst]['t']} | {R[0]['time_limit']} | {ref:.2f} | {min(c):.2f} | {g(min(c), ref):.3f} | {g(st.mean(c), ref):.3f} | {st.stdev(c):.2f} | {h}/{len(c)} |")
print(f"| **mean** | | | | | | **{st.mean(bg):.3f}** | **{st.mean(mg):.3f}** | | {hits} |\n")
reach = sum(1 for inst in VIDAL if any(float(r['cost']) <= VIDAL[inst] + 0.005 for r in rows if r['solver'] == 'hgsmd' and r['instance'] == inst))
print(f"Instances where at least one run reaches the reference (cost <= reference + 0.005, the reference being rounded to 2 decimals): {reach} of {len(bg)}; runs at the reference: {hits} of {5*len(bg)}; max best gap {max(bg):.3f} %, max mean gap {max(mg):.3f} %.")
