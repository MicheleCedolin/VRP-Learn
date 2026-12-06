// HGS-MD (VRP-Learn): C interface of the multi-depot extension of HGS-CVRP (see C_Interface_MD.h).
#include "C_Interface_MD.h"
#include "Population.h"
#include "Params.h"
#include "Genetic.h"
#include <string>
#include <iostream>
#include <vector>

static MDSolution * prepare_md_solution(Population & population, Params & params)
{
	MDSolution * sol = new MDSolution;
	sol->time = (double)(clock() - params.startTime) / (double)CLOCKS_PER_SEC;
	sol->cost = 0.; sol->n_routes = 0; sol->routes = nullptr;
	const Individual * best = population.getBestFound();
	if (best == nullptr) return sol;
	sol->cost = best->eval.penalizedCost;
	int nr = 0;
	for (int k = 0; k < params.nbVehicles; k++) if (!best->chromR[k].empty()) nr++;
	sol->n_routes = nr;
	sol->routes = new MDRoute[nr];
	for (int k = 0, r = 0; k < params.nbVehicles; k++)
	{
		if (best->chromR[k].empty()) continue;
		sol->routes[r].depot = params.routeDepot[k];
		sol->routes[r].length = (int)best->chromR[k].size();
		sol->routes[r].path = new int[sol->routes[r].length];
		std::copy(best->chromR[k].begin(), best->chromR[k].end(), sol->routes[r].path);
		r++;
	}
	return sol;
}

extern "C" MDSolution * solve_mdvrp(
	int n, int t, const double * x, const double * y, const double * dist_mtx, const double * serv_time, const double * dem,
	double vehicleCapacity, double durationLimit, char isDurationConstraint, const int * fleet,
	const AlgorithmParameters * ap, char verbose)
{
	MDSolution * result = nullptr;
	try
	{
		int N = n + t;
		std::vector<double> xs(x, x + N), ys(y, y + N), service(serv_time, serv_time + N), demands(dem, dem + N);
		std::vector<std::vector<double> > dist(N, std::vector<double>(N));
		for (int i = 0; i < N; i++) for (int j = 0; j < N; j++) dist[i][j] = dist_mtx[i * N + j];
		std::vector<int> fl(fleet, fleet + t);
		Params params(xs, ys, dist, service, demands, vehicleCapacity, durationLimit, fl, isDurationConstraint, verbose, *ap);
		Genetic solver(params);
		solver.run();
		result = prepare_md_solution(solver.population, params);
	}
	catch (const std::string & e) { std::cout << "EXCEPTION | " << e << std::endl; }
	catch (const std::exception & e) { std::cout << "EXCEPTION | " << e.what() << std::endl; }
	return result;
}

extern "C" void delete_md_solution(MDSolution * sol)
{
	if (!sol) return;
	for (int i = 0; i < sol->n_routes; i++) delete[] sol->routes[i].path;
	delete[] sol->routes;
	delete sol;
}
