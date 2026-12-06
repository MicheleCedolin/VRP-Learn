#include "Params.h"

// HGS-MD (VRP-Learn): Params of HGS-CVRP (Vidal 2022) with the multi-depot fields of Params.h.
// The single-depot constructor behaves exactly as in HGS-CVRP.

// The universal constructor for both executable and shared library (single depot, as in HGS-CVRP)
Params::Params(
	const std::vector<double>& x_coords,
	const std::vector<double>& y_coords,
	const std::vector<std::vector<double>>& dist_mtx,
	const std::vector<double>& service_time,
	const std::vector<double>& demands,
	double vehicleCapacity,
	double durationLimit,
	int nbVeh,
	bool isDurationConstraint,
	bool verbose,
	const AlgorithmParameters& ap
)
	: ap(ap), isDurationConstraint(isDurationConstraint), nbVehicles(nbVeh), durationLimit(durationLimit),
	  vehicleCapacity(vehicleCapacity), timeCost(dist_mtx), verbose(verbose)
{
	init(x_coords, y_coords, service_time, demands, (int)demands.size() - 1, std::vector<int>(1, nbVeh));
}

// Multi-depot constructor: the vectors cover the nodes 0..nbClients+nbDepots-1, fleet has one entry per depot
Params::Params(
	const std::vector<double>& x_coords,
	const std::vector<double>& y_coords,
	const std::vector<std::vector<double>>& dist_mtx,
	const std::vector<double>& service_time,
	const std::vector<double>& demands,
	double vehicleCapacity,
	double durationLimit,
	const std::vector<int>& fleet,
	bool isDurationConstraint,
	bool verbose,
	const AlgorithmParameters& ap
)
	: ap(ap), isDurationConstraint(isDurationConstraint), nbVehicles(0), durationLimit(durationLimit),
	  vehicleCapacity(vehicleCapacity), timeCost(dist_mtx), verbose(verbose)
{
	init(x_coords, y_coords, service_time, demands, (int)demands.size() - (int)fleet.size(), fleet);
}

void Params::init(const std::vector<double>& x_coords, const std::vector<double>& y_coords, const std::vector<double>& service_time,
	const std::vector<double>& demands, int nbClientsIn, const std::vector<int>& fleet)
{
	// This marks the starting time of the algorithm
	startTime = clock();

	nbClients = nbClientsIn;
	nbDepots = (int)fleet.size();
	int nbNodes = nbClients + nbDepots;
	if (nbDepots < 1 || (int)demands.size() != nbNodes || (int)timeCost.size() != nbNodes)
		throw std::string("Inconsistent input sizes (clients, depots, distance matrix)");
	depotNode = std::vector<int>(nbDepots);
	for (int d = 0; d < nbDepots; d++) depotNode[d] = (d == 0) ? 0 : nbClients + d;
	totalDemand = 0.;
	maxDemand = 0.;

	// Initialize RNG
	ran.seed(ap.seed);

	// check if valid coordinates are provided
	areCoordinatesProvided = (demands.size() == x_coords.size()) && (demands.size() == y_coords.size());

	// origin of the polar angles: the depot, or the barycentre of the depots
	originX = 0.; originY = 0.;
	if (areCoordinatesProvided)
	{
		for (int d = 0; d < nbDepots; d++) { originX += x_coords[depotNode[d]]; originY += y_coords[depotNode[d]]; }
		originX /= nbDepots; originY /= nbDepots;
	}

	cli = std::vector<Client>(nbNodes);
	for (int i = 0; i < nbNodes; i++)
	{
		// If useSwapStar==false, x_coords and y_coords may be empty.
		if (ap.useSwapStar == 1 && areCoordinatesProvided)
		{
			cli[i].coordX = x_coords[i];
			cli[i].coordY = y_coords[i];
			cli[i].polarAngle = CircleSector::positive_mod(
				32768. * atan2(cli[i].coordY - originY, cli[i].coordX - originX) / PI);
		}
		else
		{
			cli[i].coordX = 0.0;
			cli[i].coordY = 0.0;
			cli[i].polarAngle = 0.0;
		}

		bool isDepotNode = (i == 0 || i > nbClients);
		cli[i].serviceDuration = isDepotNode ? 0. : service_time[i];
		cli[i].demand = isDepotNode ? 0. : demands[i];
		if (cli[i].demand > maxDemand) maxDemand = cli[i].demand;
		totalDemand += cli[i].demand;
	}

	if (verbose && ap.useSwapStar == 1 && !areCoordinatesProvided)
		std::cout << "----- NO COORDINATES HAVE BEEN PROVIDED, SWAP* NEIGHBORHOOD WILL BE DEACTIVATED BY DEFAULT" << std::endl;

	// Fleet: route slots per depot. Default initialization if the number of vehicles has not been provided by the user
	int defaultFleet = (int)std::ceil(1.3*totalDemand/vehicleCapacity) + 3;  // Safety margin: 30% + 3 more vehicles than the trivial bin packing LB
	fleetPerDepot = std::vector<int>(nbDepots);
	nbVehicles = 0;
	for (int d = 0; d < nbDepots; d++)
	{
		fleetPerDepot[d] = (fleet[d] == INT_MAX) ? defaultFleet : fleet[d];
		if (fleetPerDepot[d] < 0) throw std::string("Negative fleet size");
		nbVehicles += fleetPerDepot[d];
	}
	routeDepot = std::vector<int>(nbVehicles);
	for (int d = 0, r = 0; d < nbDepots; d++)
		for (int k = 0; k < fleetPerDepot[d]; k++) routeDepot[r++] = d;
	if (verbose)
		std::cout << "----- FLEET SIZE: " << nbVehicles << " VEHICLES AT " << nbDepots << " DEPOT(S)" << std::endl;

	// Calculation of the maximum distance
	maxDist = 0.;
	for (int i = 0; i < nbNodes; i++)
		for (int j = 0; j < nbNodes; j++)
			if (timeCost[i][j] > maxDist) maxDist = timeCost[i][j];

	// Calculation of the correlated vertices for each customer (for the granular restriction)
	correlatedVertices = std::vector<std::vector<int> >(nbClients + 1);
	std::vector<std::set<int> > setCorrelatedVertices = std::vector<std::set<int> >(nbClients + 1);
	std::vector<std::pair<double, int> > orderProximity;
	for (int i = 1; i <= nbClients; i++)
	{
		orderProximity.clear();
		for (int j = 1; j <= nbClients; j++)
			if (i != j) orderProximity.emplace_back(timeCost[i][j], j);
		std::sort(orderProximity.begin(), orderProximity.end());

		for (int j = 0; j < std::min<int>(ap.nbGranular, nbClients - 1); j++)
		{
			// If i is correlated with j, then j should be correlated with i
			setCorrelatedVertices[i].insert(orderProximity[j].second);
			setCorrelatedVertices[orderProximity[j].second].insert(i);
		}
	}

	// Filling the vector of correlated vertices
	for (int i = 1; i <= nbClients; i++)
		for (int x : setCorrelatedVertices[i])
			correlatedVertices[i].push_back(x);

	// Safeguards to avoid possible numerical instability in case of instances containing arbitrarily small or large numerical values
	if (maxDist < 0.1 || maxDist > 100000)
		throw std::string(
			"The distances are of very small or large scale. This could impact numerical stability. Please rescale the dataset and run again.");
	if (maxDemand < 0.1 || maxDemand > 100000)
		throw std::string(
			"The demand quantities are of very small or large scale. This could impact numerical stability. Please rescale the dataset and run again.");
	if (nbVehicles < std::ceil(totalDemand / vehicleCapacity))
		throw std::string("Fleet size is insufficient to service the considered clients.");

	// A reasonable scale for the initial values of the penalties
	penaltyDuration = 1;
	penaltyCapacity = std::max<double>(0.1, std::min<double>(1000., maxDist / maxDemand));

	if (verbose)
		std::cout << "----- INSTANCE SUCCESSFULLY LOADED WITH " << nbClients << " CLIENTS AND " << nbVehicles << " VEHICLES" << std::endl;
}
