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

## Transit breakdown

For each origin with a feasible transit trip, `transitPlan.legs` lists the rides in travel order. Each leg records the line identifier, the boarding and alighting stop identifiers, and the direction along the stored stop list. Direction 1 follows the list and −1 reverses it. Staying on a loop through its first stop counts as one ride.

The four components below are in weighted seconds. Their sum is the reported transit cost.

| Component | Included time |
| --- | --- |
| `walk` | Access, egress and walks between platforms. The 45 seconds allowed at each interchange are included even when both lines use the same stop. All of this time has a weight of 1.7. |
| `wait` | Each boarding adds 0.9 times the line's headway. |
| `ride` | Running time with the applicable mode weight, plus intermediate dwell at a weight of 1. |
| `transfers` | The additional penalty of 120 seconds per change, up to two changes. |

For example, changing lines at a shared stop adds 76.5 weighted seconds of walking and a separate 120-second transfer penalty. The wait for the next service is added under `wait`.

The catchment search excludes journeys that board a line twice or return to the initial platform. Until a feeder has been chosen, alternative connections are retained when their lines or final platforms differ. Otherwise a cheaper connection could hide the only onward trip that avoids reusing the feeder line. The [growth estimate](growth.md) keeps costs and boarding windows without tracking individual legs. It can therefore credit a trip out and back where two districts share a station.

## Scope and updates

The catchment uses the current road restrictions and delays. Bus routes and running times are re-estimated on the display copy of the city because the road rules may have changed since it was loaded. The estimated path can differ from that of a bus already in service. The query may populate route caches but leaves the operating timetable, simulation state and random streams unchanged.

The [growth calculation](growth.md) also compares destinations by size. Catchment costs omit that weighting since the destination is fixed. They omit regional gateways, parking at transfer stations, platform queues, capacity limits and individual preferences. The district centre and entrances stand in for the particular driveways used on individual trips. A low cost therefore indicates a possible connection without predicting how many people will use it.
