# HGS-MD: a multi-depot extension of HGS-CVRP

This folder holds the C++ source of HGS-MD, the multi-depot solver of the HGS card of VRP-Learn. It is a modified
version of HGS-CVRP (Vidal, T. (2022). Hybrid genetic search for the CVRP: Open-source implementation and SWAP*
neighborhood. *Computers & Operations Research* 140:105643, <https://github.com/vidalt/HGS-CVRP>, commit `1a92795`,
Copyright (c) 2020 Thibaut Vidal, MIT licence, see `LICENSE-HGS-CVRP`). The first commit that added this folder holds
the unmodified HGS-CVRP files, so `git diff` against it shows every change. The changes are released under the MIT
licence of VRP-Learn.

Changes (all marked "HGS-MD" in the code):

* `Params`: depots 1..t-1 are extra nodes after the clients; route slots are grouped by depot (`routeDepot`, `fleetPerDepot`); polar angles are measured around the barycentre of the depots. The single-depot constructor is unchanged.
* `Split`: with several depots each segment of the giant tour is served from its cheapest depot (penalised load and duration as in HGS-CVRP); a bounded-route Bellman recursion is used when the routes exceed the fleet, and routes of a full depot move greedily to the depot where they cost least.
* `Individual::evaluateCompleteCost`: the cost of route slot r uses its depot.
* `LocalSearch`: depot nodes carry the index of their depot; 2-opt* (moves 8 and 9) only between routes of the same depot; moves into an empty route try one empty route per depot; SWAP* insertion next to the depot uses the route's depot; the export keeps route slots at their depots.
* `C_Interface_MD`: `solve_mdvrp`, the entry point used by the browser (see `docs/assets/hgs-ref.js`).

With one depot HGS-MD gives the same solutions as HGS-CVRP for the same seed and iteration budget (`tests/hgs.cjs`).
Capacity and route-duration limit must be the same at every depot.

Build: `scripts/build_hgs.sh` (Emscripten). Native build, e.g. for experiments:
`g++ -O3 -DNDEBUG -c src/hgs-md/*.cpp` and link with a driver that calls `solve_mdvrp`.
