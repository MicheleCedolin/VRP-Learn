#include "Split.h" 

void Split::generalSplit(Individual & indiv, int nbMaxVehicles)
{
	// HGS-MD: several depots -> Split with a depot choice per route (splitMD below)
	if (params.nbDepots > 1)
	{
		splitMD(indiv);
		indiv.evaluateCompleteCost(params);
		return;
	}

	// Do not apply Split with fewer vehicles than the trivial (LP) bin packing bound
	maxVehicles = std::max<int>(nbMaxVehicles, std::ceil(params.totalDemand/params.vehicleCapacity));

	// Initialization of the data structures for the linear split algorithms
	// Direct application of the code located at https://github.com/vidalt/Split-Library
	for (int i = 1; i <= params.nbClients; i++)
	{
		cliSplit[i].demand = params.cli[indiv.chromT[i - 1]].demand;
		cliSplit[i].serviceTime = params.cli[indiv.chromT[i - 1]].serviceDuration;
		cliSplit[i].d0_x = params.timeCost[0][indiv.chromT[i - 1]];
		cliSplit[i].dx_0 = params.timeCost[indiv.chromT[i - 1]][0];
		if (i < params.nbClients) cliSplit[i].dnext = params.timeCost[indiv.chromT[i - 1]][indiv.chromT[i]];
		else cliSplit[i].dnext = -1.e30;
		sumLoad[i] = sumLoad[i - 1] + cliSplit[i].demand;
		sumService[i] = sumService[i - 1] + cliSplit[i].serviceTime;
		sumDistance[i] = sumDistance[i - 1] + cliSplit[i - 1].dnext;
	}

	// We first try the simple split, and then the Split with limited fleet if this is not successful
	if (splitSimple(indiv) == 0)
		splitLF(indiv);

	// Build up the rest of the Individual structure
	indiv.evaluateCompleteCost(params);
}

int Split::splitSimple(Individual & indiv)
{
	// Reinitialize the potential structures
	potential[0][0] = 0;
	for (int i = 1; i <= params.nbClients; i++)
		potential[0][i] = 1.e30;

	// MAIN ALGORITHM -- Simple Split using Bellman's algorithm in topological order
	// This code has been maintained as it is very simple and can be easily adapted to a variety of constraints, whereas the O(n) Split has a more restricted application scope
	if (params.isDurationConstraint)
	{
		for (int i = 0; i < params.nbClients; i++)
		{
			double load = 0.;
			double distance = 0.;
			double serviceDuration = 0.;
			for (int j = i + 1; j <= params.nbClients && load <= 1.5 * params.vehicleCapacity ; j++)
			{
				load += cliSplit[j].demand;
				serviceDuration += cliSplit[j].serviceTime;
				if (j == i + 1) distance += cliSplit[j].d0_x;
				else distance += cliSplit[j - 1].dnext;
				double cost = distance + cliSplit[j].dx_0
					+ params.penaltyCapacity * std::max<double>(load - params.vehicleCapacity, 0.)
					+ params.penaltyDuration * std::max<double>(distance + cliSplit[j].dx_0 + serviceDuration - params.durationLimit, 0.);
				if (potential[0][i] + cost < potential[0][j])
				{
					potential[0][j] = potential[0][i] + cost;
					pred[0][j] = i;
				}
			}
		}
	}
	else
	{
		Trivial_Deque queue = Trivial_Deque(params.nbClients + 1, 0);
		for (int i = 1; i <= params.nbClients; i++)
		{
			// The front is the best predecessor for i
			potential[0][i] = propagate(queue.get_front(), i, 0);
			pred[0][i] = queue.get_front();

			if (i < params.nbClients)
			{
				// If i is not dominated by the last of the pile
				if (!dominates(queue.get_back(), i, 0))
				{
					// then i will be inserted, need to remove whoever is dominated by i.
					while (queue.size() > 0 && dominatesRight(queue.get_back(), i, 0))
						queue.pop_back();
					queue.push_back(i);
				}
				// Check iteratively if front is dominated by the next front
				while (queue.size() > 1 && propagate(queue.get_front(), i + 1, 0) > propagate(queue.get_next_front(), i + 1, 0) - MY_EPSILON)
					queue.pop_front();
			}
		}
	}

	if (potential[0][params.nbClients] > 1.e29)
		throw std::string("ERROR : no Split solution has been propagated until the last node");

	// Filling the chromR structure
	for (int k = params.nbVehicles - 1; k >= maxVehicles; k--)
		indiv.chromR[k].clear();

	int end = params.nbClients;
	for (int k = maxVehicles - 1; k >= 0; k--)
	{
		indiv.chromR[k].clear();
		int begin = pred[0][end];
		for (int ii = begin; ii < end; ii++)
			indiv.chromR[k].push_back(indiv.chromT[ii]);
		end = begin;
	}

	// Return OK in case the Split algorithm reached the beginning of the routes
	return (end == 0);
}

// Split for problems with limited fleet
int Split::splitLF(Individual & indiv)
{
	// Initialize the potential structures
	potential[0][0] = 0;
	for (int k = 0; k <= maxVehicles; k++)
		for (int i = 1; i <= params.nbClients; i++)
			potential[k][i] = 1.e30;

	// MAIN ALGORITHM -- Simple Split using Bellman's algorithm in topological order
	// This code has been maintained as it is very simple and can be easily adapted to a variety of constraints, whereas the O(n) Split has a more restricted application scope
	if (params.isDurationConstraint) 
	{
		for (int k = 0; k < maxVehicles; k++)
		{
			for (int i = k; i < params.nbClients && potential[k][i] < 1.e29 ; i++)
			{
				double load = 0.;
				double serviceDuration = 0.;
				double distance = 0.;
				for (int j = i + 1; j <= params.nbClients && load <= 1.5 * params.vehicleCapacity ; j++) // Setting a maximum limit on load infeasibility to accelerate the algorithm
				{
					load += cliSplit[j].demand;
					serviceDuration += cliSplit[j].serviceTime;
					if (j == i + 1) distance += cliSplit[j].d0_x;
					else distance += cliSplit[j - 1].dnext;
					double cost = distance + cliSplit[j].dx_0
								+ params.penaltyCapacity * std::max<double>(load - params.vehicleCapacity, 0.)
								+ params.penaltyDuration * std::max<double>(distance + cliSplit[j].dx_0 + serviceDuration - params.durationLimit, 0.);
					if (potential[k][i] + cost < potential[k + 1][j])
					{
						potential[k + 1][j] = potential[k][i] + cost;
						pred[k + 1][j] = i;
					}
				}
			}
		}
	}
	else // MAIN ALGORITHM -- Without duration constraints in O(n), from "Vidal, T. (2016). Split algorithm in O(n) for the capacitated vehicle routing problem. C&OR"
	{
		Trivial_Deque queue = Trivial_Deque(params.nbClients + 1, 0);
		for (int k = 0; k < maxVehicles; k++)
		{
			// in the Split problem there is always one feasible solution with k routes that reaches the index k in the tour.
			queue.reset(k);

			// The range of potentials < 1.29 is always an interval.
			// The size of the queue will stay >= 1 until we reach the end of this interval.
			for (int i = k + 1; i <= params.nbClients && queue.size() > 0; i++)
			{
				// The front is the best predecessor for i
				potential[k + 1][i] = propagate(queue.get_front(), i, k);
				pred[k + 1][i] = queue.get_front();

				if (i < params.nbClients)
				{
					// If i is not dominated by the last of the pile 
					if (!dominates(queue.get_back(), i, k))
					{
						// then i will be inserted, need to remove whoever he dominates
						while (queue.size() > 0 && dominatesRight(queue.get_back(), i, k))
							queue.pop_back();
						queue.push_back(i);
					}

					// Check iteratively if front is dominated by the next front
					while (queue.size() > 1 && propagate(queue.get_front(), i + 1, k) > propagate(queue.get_next_front(), i + 1, k) - MY_EPSILON)
						queue.pop_front();
				}
			}
		}
	}

	if (potential[maxVehicles][params.nbClients] > 1.e29)
		throw std::string("ERROR : no Split solution has been propagated until the last node");

	// It could be cheaper to use a smaller number of vehicles
	double minCost = potential[maxVehicles][params.nbClients];
	int nbRoutes = maxVehicles;
	for (int k = 1; k < maxVehicles; k++)
		if (potential[k][params.nbClients] < minCost)
			{minCost = potential[k][params.nbClients]; nbRoutes = k;}

	// Filling the chromR structure
	for (int k = params.nbVehicles-1; k >= nbRoutes ; k--)
		indiv.chromR[k].clear();

	int end = params.nbClients;
	for (int k = nbRoutes - 1; k >= 0; k--)
	{
		indiv.chromR[k].clear();
		int begin = pred[k+1][end];
		for (int ii = begin; ii < end; ii++)
			indiv.chromR[k].push_back(indiv.chromT[ii]);
		end = begin;
	}

	// Return OK in case the Split algorithm reached the beginning of the routes
	return (end == 0);
}

/* HGS-MD (VRP-Learn): Split of a giant tour into routes when there are several depots.
 * Each route (segment i+1..j of the tour) is served from the depot that makes it cheapest, as in the route-first
 * cluster-second Split of Prins (2004) with the depot choice of Vidal et al. (2012) and of Prins's multi-depot Split.
 * Load and duration excess are priced with the current penalties (as in HGS-CVRP).  The number of routes is first
 * unbounded; if it exceeds the fleet, the Bellman recursion is repeated with a bound on the number of routes.
 * The routes are then placed in the slots of their depots; a depot without free slots hands its cheapest-to-move
 * routes to the depots that still have slots (greedy, smallest cost increase first).  The local search repairs the rest. */
double Split::segmentCost(int i, int j, double load, double distance, double serviceDuration, int & bestDepot) const
{
	int first = chromNode[i + 1], last = chromNode[j];
	double best = 1.e30;
	for (int d = 0; d < params.nbDepots; d++)
	{
		int dn = params.depotNode[d];
		double dist = params.timeCost[dn][first] + distance + params.timeCost[last][dn];
		double cost = dist + params.penaltyCapacity * std::max<double>(load - params.vehicleCapacity, 0.);
		if (params.isDurationConstraint) cost += params.penaltyDuration * std::max<double>(dist + serviceDuration - params.durationLimit, 0.);
		if (cost < best) { best = cost; bestDepot = d; }
	}
	return best;
}

void Split::splitMD(Individual & indiv)
{
	int n = params.nbClients;
	for (int i = 1; i <= n; i++) chromNode[i] = indiv.chromT[i - 1];

	// 1. Bellman over the giant tour, number of routes not bounded
	std::vector<double> pot(n + 1, 1.e30);
	std::vector<int> pr(n + 1, 0), prDepot(n + 1, 0);
	pot[0] = 0.;
	for (int i = 0; i < n; i++)
	{
		double load = 0., distance = 0., service = 0.;
		for (int j = i + 1; j <= n && load <= 1.5 * params.vehicleCapacity; j++)
		{
			load += params.cli[chromNode[j]].demand;
			service += params.cli[chromNode[j]].serviceDuration;
			if (j > i + 1) distance += params.timeCost[chromNode[j - 1]][chromNode[j]];
			int dep = 0;
			double cost = segmentCost(i, j, load, distance, service, dep);
			if (pot[i] + cost < pot[j]) { pot[j] = pot[i] + cost; pr[j] = i; prDepot[j] = dep; }
		}
	}
	if (pot[n] > 1.e29) throw std::string("ERROR : no Split solution has been propagated until the last node");

	std::vector<std::pair<int, int> > segs;      // (begin index in the tour, end index), routes in reverse order
	std::vector<int> segDepot;
	for (int end = n; end > 0; end = pr[end]) { segs.push_back(std::make_pair(pr[end], end)); segDepot.push_back(prDepot[end]); }

	// 2. Too many routes for the fleet: Bellman with at most K routes (load of a route cut off at 1.5 Q as in HGS-CVRP's
	//    splitLF; without the cut-off if no split with K routes exists under it)
	int K = params.nbVehicles;
	if ((int)segs.size() > K)
	{
		std::vector<std::vector<double> > potK(K + 1, std::vector<double>(n + 1, 1.e30));
		std::vector<std::vector<int> > prK(K + 1, std::vector<int>(n + 1, 0)), prDepK(K + 1, std::vector<int>(n + 1, 0));
		int bestK = -1;
		for (int pass = 0; pass < 2 && bestK < 0; pass++)
		{
			double maxLoad = (pass == 0) ? 1.5 * params.vehicleCapacity : 1.e30;
			for (int k = 0; k <= K; k++) std::fill(potK[k].begin(), potK[k].end(), 1.e30);
			potK[0][0] = 0.;
			for (int k = 0; k < K; k++)
				for (int i = k; i < n; i++)
				{
					if (potK[k][i] > 1.e29) continue;
					double load = 0., distance = 0., service = 0.;
					for (int j = i + 1; j <= n && load <= maxLoad; j++)
					{
						load += params.cli[chromNode[j]].demand;
						service += params.cli[chromNode[j]].serviceDuration;
						if (j > i + 1) distance += params.timeCost[chromNode[j - 1]][chromNode[j]];
						int dep = 0;
						double cost = segmentCost(i, j, load, distance, service, dep);
						if (potK[k][i] + cost < potK[k + 1][j]) { potK[k + 1][j] = potK[k][i] + cost; prK[k + 1][j] = i; prDepK[k + 1][j] = dep; }
					}
				}
			double bestC = 1.e30;
			for (int k = 1; k <= K; k++) if (potK[k][n] < bestC) { bestC = potK[k][n]; bestK = k; }
		}
		if (bestK < 0) throw std::string("ERROR : no Split solution with the available fleet");
		segs.clear(); segDepot.clear();
		for (int k = bestK, end = n; k > 0; k--) { int b = prK[k][end]; segs.push_back(std::make_pair(b, end)); segDepot.push_back(prDepK[k][end]); end = b; }
	}

	// 3. Place the routes in the slots of their depots
	int R = (int)segs.size();
	std::vector<int> used(params.nbDepots, 0);
	for (int r = 0; r < R; r++) used[segDepot[r]]++;
	auto endCost = [&](int r, int d) {
		int dn = params.depotNode[d];
		return params.timeCost[dn][chromNode[segs[r].first + 1]] + params.timeCost[chromNode[segs[r].second]][dn];
	};
	while (true)
	{
		int over = -1;
		for (int d = 0; d < params.nbDepots; d++) if (used[d] > params.fleetPerDepot[d]) { over = d; break; }
		if (over < 0) break;
		int bestR = -1, bestD = -1; double bestDelta = 1.e30;
		for (int r = 0; r < R; r++)
		{
			if (segDepot[r] != over) continue;
			for (int d = 0; d < params.nbDepots; d++)
				if (used[d] < params.fleetPerDepot[d])
				{
					double delta = endCost(r, d) - endCost(r, over);
					if (delta < bestDelta) { bestDelta = delta; bestR = r; bestD = d; }
				}
		}
		if (bestR < 0) throw std::string("ERROR : more routes than vehicles in Split");
		segDepot[bestR] = bestD; used[over]--; used[bestD]++;
	}

	for (int r = 0; r < params.nbVehicles; r++) indiv.chromR[r].clear();
	std::vector<int> nextSlot(params.nbDepots, 0);
	for (int d = 1; d < params.nbDepots; d++) nextSlot[d] = nextSlot[d - 1] + params.fleetPerDepot[d - 1];
	for (int r = R - 1; r >= 0; r--)                 // tour order
	{
		int slot = nextSlot[segDepot[r]]++;
		for (int ii = segs[r].first; ii < segs[r].second; ii++) indiv.chromR[slot].push_back(indiv.chromT[ii]);
	}
}

Split::Split(const Params & params): params(params)
{
	chromNode = std::vector <int>(params.nbClients + 1, 0);
	// Structures of the linear Split
	cliSplit = std::vector <ClientSplit>(params.nbClients + 1);
	sumDistance = std::vector <double>(params.nbClients + 1,0.);
	sumLoad = std::vector <double>(params.nbClients + 1,0.);
	sumService = std::vector <double>(params.nbClients + 1, 0.);
	potential = std::vector < std::vector <double> >(params.nbVehicles + 1, std::vector <double>(params.nbClients + 1,1.e30));
	pred = std::vector < std::vector <int> >(params.nbVehicles + 1, std::vector <int>(params.nbClients + 1,0));
}
