# District catchments

[Catchment costs](../src/city/reach.ts) are calculated for trips departing now **toward** one selected district. On a one-way street the return trip may be impossible. Each other district has one entry in the result, even when it is vacant. Unavailable modes are omitted from the entry, so an empty entry means no route was found by any of the three modes.

Costs are expressed in equivalent seconds of driving. For example, ten minutes on foot counts as 17 minutes. The comparison estimates the effort of a trip. Actual arrival times depend on traffic, the next departure and the individual traveller's decisions.

## Costs by mode

| Mode | Calculation |
| --- | --- |
| Car | The least costly pair of legal entrances is used. Costs include local circulation at both ends, road travel, turns, controls, congestion, incident delays and the destination's full parking cost. |
| Walk | The pedestrian route between district centres is measured at 1.35 m/s and the time is multiplied by 1.7. The limit is 4 km along the route. |
| Transit | The least costly combination of access walk, service, up to two transfers and final walk is used. The boarding window must include the arrival at each platform. |

[Road access](../src/city/road-access.ts) is calculated by one reverse search from the destination. Incoming approaches are kept separate so prohibited turns remain unavailable. The same local circulation estimate is used as for [district growth](growth.md), with one second per four metres between the centre and each entrance up to 45 seconds per end. The [parking cost](../src/transit/planner.ts) is 210 seconds by default or 420 at an airport. An explicit district setting replaces the default, including when set to zero.

[Walking trips](walking.md) are included only when walking is enabled and its share is positive. Access to transit remains available on foot in either case. The limit for each end of a transit trip is 400 m for a bus or 800 m for rail, including the walk from the entrance to the platform.

[Transit costs](../src/city/transit-access.ts) include scheduled running time and intermediate dwell. A bus ride has a weight of 1.15 and a rail ride has a weight of 1. Walking time has a weight of 1.7 and each transfer adds 120 seconds. Waiting is estimated at half a headway with a weight of 1.8, even for infrequent services. The timetable check uses unweighted clock times. For example, a trip may become unavailable before dispatch closes because the approach walk takes longer than the time left before the last departure.

## Scope and updates

The catchment uses the current road restrictions and delays. Bus routes and running times are re-estimated on the display copy of the city because the road rules may have changed since it was loaded. The estimated path can differ from that of a bus already in service. The query may populate route caches but leaves the operating timetable, simulation state and random streams unchanged.

The [growth calculation](growth.md) also compares destinations by size. Catchment costs omit that weighting since the destination is fixed. They omit regional gateways, parking at transfer stations, platform queues, capacity limits and individual preferences. The district centre and entrances stand in for the particular driveways used on individual trips. A low cost therefore indicates a possible connection without predicting how many people will use it.
