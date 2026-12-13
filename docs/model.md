# Travel demand and traffic

A trip is a request to travel between two activities at a particular time. The simulated unit is a traveller until a mode is chosen. For a road trip one vehicle is then admitted, subject to space and route availability. On a scheduled service passengers share a vehicle. Trips in opposite directions are sampled separately, so a morning commuter has no permanent household or guaranteed evening return.

## Origins and destinations

The [daily activity profiles](../src/core/demand.ts) follow the broad distinction between peak commuting, school trips and trips spread through the day in the [National Travel Survey](https://assets.publishing.service.gov.uk/government/uploads/system/uploads/attachment_data/file/457752/nts2014-01.pdf). The values below are scenario assumptions. The [2017 US National Household Travel Survey](https://www.fhwa.dot.gov/policyinformation/documents/2017_nhts_summary_travel_trends.pdf) reports person trips across modes and purposes. A count of simulated cars cannot be compared directly with that total.

| Destination | Trips per resident in each direction at full supply | Distance scale |
| --- | ---: | ---: |
| Office | 0.40 | 7 km |
| Industry | 0.12 | 7 km |
| School | 0.12 | 1.8 km |
| Retail | 0.27 | 3 km |
| Leisure | 0.12 | 7 km |
| Stadium | 0.055 | 7 km |
| Airport | 0.06 | 7 km |
| Hospital | 0.045 | 7 km |

For each home district, destinations of the same type compete in proportion to occupied capacity times `exp(−distance / scale)`. Straight-line distance between district centres is used here. At most 48 sites per type are sampled in strata and weighted by the inverse sampling fraction. The denominator is the largest of one, the total weighted supply for this origin and 45% of the citywide potential demand for that activity. This last term limits trips to scarce opportunities. The game uses a distance-based gravity model. In [Illinois DOT’s I-290 study](https://idot.illinois.gov/content/dam/soi/en/web/idot/documents/idot-projects/district-1/i-290-eisenhower/appendix_b.pdf#page=117), trip distribution was calibrated against observed trip lengths and travel times. The distance scales here are scenario assumptions.

The regular activity rate is held constant within each minute. Independent Poisson counts are drawn at two-second intervals. For example, office arrivals are concentrated around 08:12 with a standard deviation of 63 minutes and departures around 17:36 with a standard deviation of 75 minutes. The [venue calendar](calendar.md) adds booking-specific waves. [External traffic](../src/core/external.ts) also includes inward, outward and through movements. Regional benchmark trips are sampled directly from a table of origin and destination junctions.

For a local trip, a driveway is sampled at each end when available. A legal path between those points is tried first. On failure, an alternative entrance may be used at one of up to four nearby street or avenue junctions. This fallback represents local access without a separately timed walk. Expressways, ramps and roundabouts cannot themselves provide frontage. See [walking](walking.md) and [public transport](transit.md) for journeys where access and transfers are timed.

## Driveway queues

[Entry requests](../src/core/admission.ts) are considered every two seconds. At a shared position on a directed road, requests are processed in arrival order. Distances are grouped to the nearest millimetre because a projection after an edit can alter the last digits of a position. A request at the front needs the following clearances.

- At least 4 m from its front to the rear of the vehicle ahead.
- At least `3 + 1.5 v` metres from its rear to the front of the following vehicle, where `v` is the speed of the following vehicle in m/s.
- No lane obstruction between its rear and 4 m beyond its front.

A moving queue can pass a driveway for minutes without opening both gaps at once. [Chevallier and Leclercq (2009)](https://www.sciencedirect.com/science/article/abs/pii/S0968090X09000096) describe the interaction of car following and gap acceptance at congested merges. The [driveway rule](../src/core/driveway-gaps.ts) represents one way of sharing space in a slow queue. The distances, thresholds and duration below are game assumptions. The merge study did not measure driveway behaviour in Beijing.

After a wait of 30 seconds, a driver upstream can offer a gap. The stopping point is 3 m behind the rear of the entering vehicle. Cars already beyond it continue. The first driver upstream must be travelling at most 1.4 m/s with a desired headway of at least 1.2 s. The stopping point must be within 15 m and at least 1.5 seconds of travel away. The vehicle's rear must be at least 3 m clear of the upstream junction. A driver committed to a turn cannot offer a gap.

For up to 20 seconds the stopping point acts as a stationary leader for that driver. Other vehicles continue under the usual rules. The offer ends when the vehicle enters, the request expires or either driver changes lanes. Only one offer per driver is allowed in 60 seconds. The same clearances are required throughout, so a queue that never moves can still prevent entry.

The waiting request carries the driver identifier, lane and expiry. On load, a lookup for [vehicle motion](../src/core/motion.ts) is rebuilt from these requests. On a layout change the offers are cleared and the driveway positions are projected onto the revised roads. The next attempt is made with the new geometry. See [the morning comparison](beijing.md#driveway-study) for measurements.

## Route choice

[Travel time](../src/core/search.ts) includes free running time, turn and control penalties, estimated delay and incident penalties. Every ten seconds the link delay is updated with 65% of the previous estimate and 35% of the new estimate. For each direction, the [new estimate](../src/core/link-delay.ts) is the mean time lost on complete traversals ending in the last ten seconds. Driveway entries and exits count towards volume but are excluded from this mean. Loss is accumulated at each step against the driver's desired speed on that step, so a preference for slower driving in rain adds no congestion by itself. The delay reported for a completed trip still uses the driving limit and includes waiting for admission.

If there are no complete traversals, the largest loss so far among vehicles on the section is used. A moving car that entered at a driveway is omitted until it reaches the next section. At a signal without a lane closure, this provisional estimate is limited to the expected wait plus any loss beyond one red phase. In either case at least two seconds per queued vehicle per lane are allowed for discharge and the estimate is capped at 300 s.

A single vehicle waiting at a light used to imply that every metre of the approach was driven at its current speed. That penalty grew with road length even when the light was the only delay. A stop now contributes elapsed time. The coefficients, cap and clearance allowance are game assumptions. The distinction between queue length, delay and discharge rate follows the [FHWA Traffic Signal Timing Manual, chapter 3](https://ops.fhwa.dot.gov/publications/fhwahop08024/chapter3.htm).

For the exceptions and waiting terms on [right turns on red and U-turns](junctions.md#right-turns-on-red), see the junction model. A junction cost is applied only when the route continues onto another road. At a fixed signal, let `C` be the cycle length and `R` the time without green on the incoming approach, including its three-second clearance. With uniformly distributed arrivals, a fraction `R / C` of drivers wait an average of `R / 2` seconds each. The planning allowance is therefore `R² / (2C)`. A stop adds 5 s and a yield adds 3 s. A left turn adds 5 s and a right turn adds 2 s. These fixed costs are tuning assumptions. Actual waits depend on signal offsets, other drivers and downstream space.

With [vehicle detection](junctions.md#vehicle-detection), a nominal cycle of two minimum greens plus two clearances is used for route planning. With `C = 20 s` and `R = 13 s` the allowance is 4.225 s. For losses on trips still in progress, the reference red duration is the opposing green limit plus two clearances. A change in either limit affects measured delays as vehicles move through the junction.

Measured delay includes vehicles waiting at the junction, so only the excess above its control allowance is charged as congestion. For example, with 20 s of observed delay and 8 s of expected red-light wait, a driver continuing straight incurs 8 s for the signal and 12 s for congestion. Incident penalties are separate. The [route planner](../src/ui/route-panel.ts), transit comparisons and accessibility estimates use the same nominal costs.

Half of ordinary drivers use the nominal congestion weight. A quarter use 1.3 times the congestion penalty and 1.35 times the running time on local streets. The rest use 0.4 times the congestion penalty. A further multiplier between 1 and 1.14 varies by link and by one of 32 sampled driver profiles. The same link retains its multiplier for that profile. This is a bounded form of the randomized costs discussed in [SUMO routing](https://sumo.dlr.de/docs/Simulation/Routing.html).

A lead driver within 120 m of the next junction may reconsider after 140–229 s if at least 45 s of congestion or disruption remain. Drivers in the low-delay-weight group skip this check. A different next road is required and the estimated saving must exceed 10% plus 15 s. The comparison uses nominal times for both routes, including the upcoming turn and the portion of the last road up to the driveway. Routes respond to traffic during a run. There is no iterative equilibrium calculation of the kind discussed in [FHWA guidance on dynamic traffic assignment](https://ops.fhwa.dot.gov/publications/fhwahop13015/sec7.htm).

## Longitudinal and lateral motion

The [driving equations](../src/core/driving.ts) follow the [Intelligent Driver Model](https://traffic-simulation.de/info/info_IDM.html). With speed `v`, desired speed `v₀`, gap `s`, closing speed `Δv`, headway `T` and acceleration parameter `a`, the desired gap and acceleration are

```text
s* = 2 + max(0, v T + v Δv / (2 √(a b)))
dv/dt = a [1 − (v/v₀)⁴ − (s*/s)²]
```

The comfortable deceleration `b` is 2 m/s². The same driver draw links the three parameters below, so impatient drivers usually accelerate harder and follow more closely. These ranges are tuning choices within the model.

| Parameter | Light vehicles | Trucks and buses |
| --- | ---: | ---: |
| Desired time gap | 0.9–1.8 s | 1.50–1.95 s |
| Level acceleration | 1.1–2.1 m/s² | 0.8–1.1 m/s² |
| Desired speed factor | 0.88–1.11 | 0.86–0.98 |

Position is advanced under constant acceleration for up to 0.4 s, with travel limited by available space and time to rest. A red light or an unavailable receiving lane can act as a stationary leader. See [junction control](junctions.md) for turn conflicts and stop positions.

At a straight widening between streets or between avenues, the outside stream can use the added lanes without crossing another stream. [New Zealand Transport Agency research report 398](https://nzta.govt.nz/assets/resources/research/reports/398/docs/398.pdf#page=12) describes how auxiliary lane length, queues and downstream movements influence the use of short lanes. The [entry rule](../src/junctions/lanes.ts) uses those factors with thresholds chosen for this simulation.

- A through driver stays in the continuing lane unless there is a slow tail within 100 m of the entrance. An added lane needs over 2 m more rear clearance to attract the driver. When that lane would end at the next junction, a vehicle length plus 2 m is deducted from its advantage.
- On a section shorter than 50 m, the 15 m entry margin and 35 m exit margin leave no space for a normal lane change. A driver needing a turn can enter the corresponding lane directly if it is reachable without crossing a parallel stream.
- Where one outside lane ends on a straight continuation, drivers in the two queues can take turns. The last car on the receiving lane identifies which stream used the previous gap. With no such car, a driver who has waited over two seconds longer gets preference. A driver already crossing retains the movement until clear. This is a game adaptation of [Minnesota DOT’s zipper merge](https://www.dot.state.mn.us/zippermerge/) for slow traffic. The source describes work zones. The thresholds and signal discharge rates have not been calibrated to a particular city.

Lane changes use a simplified [MOBIL](https://traffic-simulation.de/info/info_MOBIL.html) incentive. The benefit to the driver is discounted by braking imposed on the new follower. The nominal threshold is 0.2 m/s² and the braking limit for both vehicles is 4 m/s². Preparing for a turn and avoiding a blockage receive extra weight. The benefit to the former follower is omitted. Lane membership changes at a tick boundary while the lateral movement is interpolated for display.

## Weather and incidents

At maximum rain, desired speeds fall by 12% and desired headways rise by 25%. The speed change is within the range reported for heavy rain in [FHWA road weather observations](https://ops.fhwa.dot.gov/weather/roadimpact.htm). The headway response and partial throttle compensation for [grade](terrain.md) are assumptions.

The distance scale for random crashes is based on 6,180,241 police-reported crashes over 3,294,031 million vehicle miles in the [2024 US traffic summary](https://crashstats.nhtsa.dot.gov/Api/Public/ViewPublication/813791). An exponential exposure threshold is consumed in proportion to vehicle metres, the frequency setting and [local risk factors](../src/core/incidents.ts). Hard braking, high lateral acceleration, short time to collision, speeding, junctions, ramps and rain raise exposure. The coefficients and 5–25 minute obstruction durations are game parameters. A [surrogate conflict measure](https://www.fhwa.dot.gov/publications/research/safety/08051/08051.pdf) can identify interactions of interest but cannot by itself establish crash probability. The cause displayed for an incident is a label for the simulated conditions.

## Interpretation of statistics

A queued vehicle is travelling below 1.4 m/s. Entry delay is included in travel time. The road arrival sample excludes scheduled bus runs and the driving legs of park-and-ride trips. Waiting requests, vehicles still en route and failures are excluded from completed-trip percentiles. Check those counts when a change appears to reduce journey times. Requests may expire after 15 minutes waiting to enter. A vehicle travelling below 0.4 m/s for over 10 minutes on a link without a current blockage is recorded as unserved.

A day of one-minute samples is retained. Use [Compare plans](comparison.md) for paired departures on alternative layouts. The city presets have synthetic demand and service levels. Local calibration would require counts, turning movements, journey times and boarding data from the same time period as the network.
