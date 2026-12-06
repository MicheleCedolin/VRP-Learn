// Native harness: reads a dump of dump.cjs and runs HGS-CVRP (solve_cvrp_dist_mtx, single depot) or HGS-MD (solve_mdvrp).
// Build: g++ -O3 -DNDEBUG -I<HGS-CVRP/Program> native.cpp <HGS-CVRP/Program sources except main.cpp> -o native_hgs
//        g++ -O3 -DNDEBUG -DMD -I<src/hgs-md> native.cpp <src/hgs-md/*.cpp> -o native_hgsmd
// usage: native_x DUMP SECONDS SEED  -> prints "cost seconds iterations"
#include <cstdio>
#include <cstdlib>
#include <climits>
#include <vector>
#include <fstream>
#include <iostream>
#include <string>
#ifdef MD
#include "C_Interface_MD.h"
#else
#include "C_Interface.h"
#endif
static long lastIter = 0;
int main(int argc, char ** argv)
{
	std::ifstream f(argv[1]); int n, t, isDur; double Q, lim; f >> n >> t >> Q >> lim >> isDur;
	std::vector<int> fl(t); for (auto & v : fl) f >> v;
	int N = n + t; std::vector<double> x(N), y(N), d(N), s(N), D(N * N);
	for (int i = 0; i < N; i++) f >> x[i] >> y[i] >> d[i] >> s[i];
	for (auto & v : D) f >> v;
	AlgorithmParameters ap = default_algorithm_parameters(); ap.timeLimit = atof(argv[2]); ap.seed = atoi(argv[3]); ap.nbIterTraces = 100;
	// silence the trace but count iterations: redirect std::cout through a filter is not portable; keep verbose on and parse
#ifdef MD
	MDSolution * r = solve_mdvrp(n, t, x.data(), y.data(), D.data(), s.data(), d.data(), Q, lim, (char)isDur, fl.data(), &ap, 1);
#else
	Solution * r = solve_cvrp_dist_mtx(N, x.data(), y.data(), D.data(), s.data(), d.data(), Q, lim, (char)isDur, fl[0], &ap, 1);
#endif
	if (!r) { printf("RESULT nan nan\n"); return 1; }
	printf("RESULT %.6f %.3f\n", r->cost, r->time);
	return 0;
}
