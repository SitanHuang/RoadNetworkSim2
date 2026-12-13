# Office commutes

The morning choice of transport affects the options for the trip home.
For example, a driver who parked at a station needs a way back to that
station. In [ActivitySim’s tour mode choice model](https://activitysim.github.io/activitysim/v1.4.0/dev-guide/components/tour_mode_choice.html),
the choice of mode for each trip depends on decisions made for the whole
tour, such as whether to drive to a station.

In this simulation, departures in the two directions are still generated
separately. The connection between trips is estimated from arrivals for
each pair of districts. For [named residents](residents.md), each office
arrival is reserved for that person's own return and excluded from the pool.
The matching rule and the midnight cutoff are modelling assumptions.

## Matching

A completed `Work` trip from a housing district to an office district adds
one arrival to the [pool](../src/core/commutes.ts) for that pair. For public
transport the passenger must reach the destination, including the final walk.
Gateways, industrial shifts and trips for other purposes are excluded.

When a trip home is requested, one arrival for the reverse pair is drawn
at random and removed. If six people drove, three took the metro and one
walked, the first trip home has a 60% chance of matching a driver. If a
driver is drawn, five of the nine remaining arrivals are drivers.

| Arrival          | Information available for the return trip                                   |
| ---------------- | --------------------------------------------------------------------------- |
| Private car      | The car was driven to work.                                                 |
| Taxi             | No private car was left at the office.                                      |
| Walk             | The outward trip was completed on foot.                                     |
| Public transport | Scheduled buses, metro, rail and transfers are grouped together.            |
| Park and ride    | The stop ID and the parking expiry time in simulation seconds are retained. |

A parking record can outlast the reservation. Availability must be checked
against the current station and parking records before a return route is
assigned. If there is no matching arrival, the trip can still be made.
With [Mobility](mobility.md) enabled, an unmatched trip home uses the home parking allowance. Otherwise the workplace parking cost is used in either direction.

For a match by car or taxi the same mode is used to go home. Walkers
try the foot network first. Transit routes are planned again for the
return time. Passengers who drove to a station must return to the same
lot and finish by road. If no service or pickup is possible at the time
of planning, a taxi is requested. Normal access restrictions still apply.
Matched requests are excluded from comparisons of car and transit costs
since the choice of mode is constrained.

## Counts and persistence

`matched` counts claims by outward mode, even if the trip home requires
another mode or fails. `unmatched` counts eligible requests for which no
arrival remained. Both are cumulative. `available` is the number of arrivals
still available today across all pairs.

While demand is held at a fixed time, arrivals are neither added nor drawn.
Unclaimed arrivals still expire at midnight. Removing or rezoning a district
discards the pairs that include it. Renaming a district preserves them.
District uses are checked again on load. Older saves begin with an empty pool.

A save contains the day, cumulative counts and one row per nonempty pair.
The four ordinary mode counts are followed by stop and expiry pairs where
needed. Their order is preserved so the same random stream gives the same
matches after a reload. Drawing a parked car takes constant time since the
last entry can fill the vacated slot.

## Cost

In a synthetic test on Node 22.23.1, ten work arrivals were recorded for
each combination of 2,000 housing districts and 48 offices. The 960,000
arrivals occupied 1.96 MB in uncompressed JSON with no station parking
and 2.52 MB with 5% park and ride. In the latter run, 71 ms were spent
recording the arrivals and 130 ms matching all the returns. These timings
exclude demand generation, routing and vehicle movement.
