#!/usr/bin/env python3
"""Fills in the result tables of docs/performance.html from results/results.jsonl and results/meta.json.
The text between <!-- results:start --> and <!-- results:end --> is replaced; the rest of the page is left as it is.
Run `npm run sw` afterwards, because the page is part of the offline copy."""
import json, os, re, statistics as st
from collections import OrderedDict
HERE = os.path.dirname(os.path.abspath(__file__)); PAGE = os.path.join(HERE, '..', '..', 'docs', 'performance.html')
rows = [json.loads(l) for l in open(os.path.join(HERE, 'results', 'results.jsonl')) if l.strip()]
meta = json.load(open(os.path.join(HERE, 'results', 'meta.json')))
jobs = [l.split() for l in open(os.path.join(HERE, 'jobs.txt')) if l.strip()]
order = list(OrderedDict.fromkeys(a[1] for a in jobs))
def f(x, d=2): return '–' if x is None else f'{x:,.{d}f}'.replace(',', ' ')
def gapf(x):
    # A run can end a hair below a best known value that is given rounded; show that as 0.00.
    return f'{max(x, 0.0) if x > -0.005 else x:.2f}'
sisr = OrderedDict(); hgs = {}; exact = {}
for r in sorted(rows, key=lambda r: (order.index(r['inst']), r.get('seed', 0))):
    if r['mode'] == 'sisr': sisr.setdefault(r['inst'], []).append(r)
    elif r['mode'] == 'hgs': hgs[r['inst']] = r
    else: exact[r['inst']] = r
out = [f'<p class="small">Measured on {meta["date"]} on a cloud machine ({meta["cpu"]}, {meta["cores"]} cores, Node.js {meta["node"]}), '
       f'{meta["parallel_jobs"]} runs at a time.</p>',
       '<h2 id="default">Default setting</h2>',
       '<p>Each instance was solved five times (seeds 1 to 5). Gap is the cost above the best known value, in percent. The last column is HGS-CVRP with the same time and seed 1.</p>',
       '<table class="perf"><thead><tr><th>Instance</th><th>Customers</th><th>Best known</th><th>Iterations</th><th>Mean gap %</th><th>Best gap %</th><th>Worst gap %</th><th>Mean time s</th><th>HGS-CVRP gap %</th></tr></thead><tbody>']
allg, allt, allh = [], [], []
for k, rs in sisr.items():
    g = [r['gap'] for r in rs]; t = [r['secs'] for r in rs]; allg += g; allt += t; r0 = rs[0]; h = hgs.get(k)
    if h: allh.append(h['gap'])
    out.append(f'<tr><td>{k}</td><td>{r0["n"]}</td><td>{f(r0["bks"], 0)}</td><td>{f(r0["iters"], 0)}</td><td>{gapf(st.mean(g))}</td><td>{gapf(min(g))}</td><td>{gapf(max(g))}</td><td>{f(st.mean(t), 1)}</td><td>{gapf(h["gap"]) if h else "–"}</td></tr>')
feas = sum(1 for rs in sisr.values() for r in rs if r['feasible'])
out.append(f'</tbody><tfoot><tr><td>All {len(sisr)} instances</td><td></td><td></td><td></td><td>{gapf(st.mean(allg))}</td><td></td><td></td><td>{f(st.mean(allt), 1)}</td><td>{gapf(st.mean(allh)) if allh else "–"}</td></tr></tfoot></table>')
out.append(f'<p>All {feas} of the {len(allg)} solutions passed the feasibility check of the app.</p>' if feas == len(allg)
           else f'<p>{feas} of the {len(allg)} solutions were feasible.</p>')
if exact:
    out += ['<h2 id="exact">Solve exactly</h2>',
            '<p>The exact model (a mixed-integer program with capacity cuts, solved with HiGHS) on twelve small instances with 15 to 32 customers, with a limit of 60 seconds each. '
            'Lower bound is the best proven bound; when it equals the cost, the solution is optimal.</p>',
            '<table class="perf"><thead><tr><th>Instance</th><th>Customers</th><th>Best known</th><th>Cost found</th><th>Lower bound</th><th>Time s</th><th>Result</th></tr></thead><tbody>']
    nopt = 0
    for k in [a[1] for a in jobs if a[0] == 'exact.cjs']:
        r = exact.get(k)
        if not r: continue
        nopt += r['status'] == 'optimal'
        res = 'optimal' if r['status'] == 'optimal' else 'time limit reached, ' + gapf(100 * r['mipgap']) + ' % from the bound'
        out.append(f'<tr><td>{k}</td><td>{r["n"]}</td><td>{f(r["bks"], 0)}</td><td>{f(r["cost"], 0)}</td><td>{f(r["lb"], 0)}</td><td>{f(r["secs"], 1)}</td><td class="l">{res}</td></tr>')
    out.append('</tbody></table>')
    out.append(f'<p>{nopt} of the {len(exact)} instances were solved to proven optimality within the limit.</p>')
html = open(PAGE, encoding='utf-8').read()
new = re.sub(r'(<!-- results:start -->).*?(<!-- results:end -->)', lambda m: m.group(1) + '\n' + '\n'.join(out) + '\n' + m.group(2), html, flags=re.S)
open(PAGE, 'w', encoding='utf-8').write(new); print('performance.html: %d default runs, %d HGS runs, %d exact runs' % (len(allg), len(hgs), len(exact)))
