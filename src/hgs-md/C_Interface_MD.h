// HGS-MD (VRP-Learn): C interface of the multi-depot extension of HGS-CVRP, modelled on C_Interface.h of HGS-CVRP.
#ifndef C_INTERFACE_MD_H
#define C_INTERFACE_MD_H
#include "AlgorithmParameters.h"

struct MDRoute
{
	int depot;     // depot of the route, 0..t-1
	int length;    // number of clients
	int * path;    // clients, numbered 1..n
};

struct MDSolution
{
	double cost;
	double time;
	int n_routes;
	struct MDRoute * routes;
};

// Nodes: 0 = depot 0, 1..n = clients, n+1..n+t-1 = depots 1..t-1.  x, y, serv_time and dem have n+t entries,
// dist_mtx is the (n+t) x (n+t) distance matrix in row-major order, fleet has t entries (INT_MAX = not limited).
// Capacity and duration limit are the same for all depots.
#ifdef __cplusplus
extern "C"
#endif
struct MDSolution * solve_mdvrp(
	int n, int t, const double * x, const double * y, const double * dist_mtx, const double * serv_time, const double * dem,
	double vehicleCapacity, double durationLimit, char isDurationConstraint, const int * fleet,
	const struct AlgorithmParameters * ap, char verbose);

#ifdef __cplusplus
extern "C"
#endif
void delete_md_solution(struct MDSolution * sol);

#endif
