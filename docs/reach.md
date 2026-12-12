# District catchments

[Catchment costs](../src/city/reach.ts) are calculated for trips departing now **toward** one selected district. On a one-way street the return trip may be impossible. Each other district has one entry in the result, even when it is vacant. The cost of an unavailable mode is omitted.

Costs are expressed in equivalent seconds of driving. For example, ten minutes on foot counts as 17 minutes. The comparison estimates the effort of a trip. Actual arrival times depend on traffic, the next departure and the individual traveller's decisions.

## Entrances and coverage

Walking and public transport costs are calculated separately for each driveway used by the [demand model](../src/core/demand.ts). The destination is reached at whichever of its driveways gives the lowest cost for that mode. This estimates access to the district as a whole. An individual trip can end farther inside the district. Where a district lacks driveways, its centre is used for direct walks and a point towards the station is used for transit access.

The map and the itinerary use the median cost among entrances with a feasible trip. For an even number of entrances the higher of the middle two costs is used so that the itinerary represents one real trip. For **Any**, the least costly mode is chosen at each entrance before taking the median. Car access is estimated once per district.

For the [resident totals](../src/ui/catchment.ts), a housing district's population is divided evenly among its entrances. Each share is counted separately against the selected limit. The totals are rounded after summing across districts. A district can contribute to both **Over limit** and **No route** if different entrances have different outcomes. **Min over** is the smallest excess among the entrances over budget, in weighted minutes.

## Costs by mode

| Mode | Calculation |
| --- | --- |
| Car | The least costly pair of legal entrances is used. Costs include local circulation at both ends, road travel, turns, controls, congestion, incident delays and the destination's full parking cost. |
| Walk | The pedestrian route between entrances is measured at 1.35 m/s and the time is multiplied by 1.7. The limit is 4 km along the route. |
| Transit | The least costly combination of access walk, service, up to two transfers and final walk is used. The boarding window must include the arrival at each platform. |

[Road access](../src/city/road-access.ts) is calculated by one reverse search from the destination. Incoming approaches are kept separate so prohibited turns remain unavailable. The same local circulation estimate is used as for [district growth](growth.md), with one second per four metres between the centre and each entrance up to 45 seconds per end. The [parking cost](../src/transit/planner.ts) is 210 seconds by default or 420 at an airport. An explicit district setting replaces the default, including when set to zero.

[Walking trips](walking.md) are included only when walking is enabled and its share is positive. The pedestrian network is still used for transit access. Each end of the trip may involve up to 2.5 km on foot, including the distance from the entrance to the platform. The [additional cost of a long walk](../src/transit/walk-cost.ts) depends on the mode boarded at the origin and the mode used on the final ride. A ride is excluded when a direct walk of up to 4 km would be no longer than the two end walks combined.

In the [pedestrian graph](../src/walk/network.ts), one multi-source Dijkstra search from the destination entrances gives direct walking distances for the whole city. For transit, one reverse search per station entrance gives distances to nearby driveways. These distances are cached until the transit network is replaced. A new timetable scan is made for each snapshot, so the same walks can yield different journeys before and after the last train.

[Transit costs](../src/city/transit-access.ts) include scheduled running time and intermediate dwell. A bus ride has a weight of 1.15 and a rail ride has a weight of 1. Walking time has a weight of 1.7 and each transfer adds 120 seconds. Waiting is estimated at half a headway with a weight of 1.8, even for infrequent services. The timetable check uses unweighted clock times. For example, a trip may become unavailable before dispatch closes because the approach walk takes longer than the time left before the last departure.

## Transit breakdown

For each origin with a feasible transit trip, `transitPlan.legs` lists the rides in travel order. Each leg records the line identifier, the boarding and alighting stop identifiers, and the direction along the stored stop list. Direction 1 follows the list and −1 reverses it. Staying on a loop through its first stop counts as one ride. The distances `accessMetres` and `egressMetres` include the internal walk to or from the platform. The corresponding driveway points, where available, are `accessPoint` and `egressPoint`.

The four components below are in weighted seconds. Their sum is the reported transit cost.

| Component | Included time |
| --- | --- |
| `walk` | Access, egress and walks between platforms, weighted by 1.7, plus any additional cost for long walks at either end. The 45 seconds allowed at each interchange are included even when both lines use the same stop. |
| `wait` | Each boarding adds 0.9 times the line's headway. |
| `ride` | Running time with the applicable mode weight, plus intermediate dwell at a weight of 1. |
| `transfers` | The additional penalty of 120 seconds per change, up to two changes. |

For example, changing lines at a shared stop adds 76.5 weighted seconds of walking and a separate 120-second transfer penalty. The wait for the next service is added under `wait`.

The catchment search excludes journeys that board a line twice or return to the initial platform. Until a feeder has been chosen, alternative connections are retained when their lines or final platforms differ. Otherwise a cheaper connection could hide the only onward trip that avoids reusing the feeder line. The [growth estimate](growth.md) keeps costs and boarding windows without tracking individual legs. It can therefore credit a trip out and back where two districts share a station.

## Scope and updates

The catchment uses the current road restrictions and delays. Bus routes and running times are re-estimated on the display copy of the city because the road rules may have changed since it was loaded. The estimated path can differ from that of a bus already in service. The query may populate route caches but leaves the operating timetable, simulation state and random streams unchanged.

The [growth calculation](growth.md) compares destinations by size and uses a representative approach for each district and station. Catchment costs omit the size weighting since the destination is fixed. They omit regional gateways, parking at transfer stations, platform queues, capacity limits and individual preferences.
