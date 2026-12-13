# Access to land uses

Each observation covers every zone, even an empty site. For a home, the question is how many jobs a resident could reach. For an employer, the direction is reversed in the calculation so that the same home-to-work trip counts towards the available workforce. A one-way road to the office can improve both measures even if the drive home takes longer.

## Opportunity counts

Both [cumulative and gravity measures of job access](https://www.sciencedirect.com/science/article/pii/S0966692318305994) are used. The cumulative counts give the number of jobs within 30 generalised minutes and workers within 45 generalised minutes. The gravity measures give progressively less weight to a destination as the cost of getting there increases.

For a trip costing `t` equivalent seconds of driving, the weight is `exp(−t / 1200)`. At 20 minutes, 1,000 jobs contribute about 368 accessible jobs. An unreachable site contributes zero. Opportunities within the same zone have zero travel cost.

| Measure   | Opportunities counted                                           | Direction     |
| --------- | --------------------------------------------------------------- | ------------- |
| Jobs      | Occupied office, industrial and commercial places               | From the site |
| Customers | Residents                                                       | To the site   |
| Workers   | 55% of residents, as in [growth](growth.md)                     | To the site   |
| Retail    | Occupied commercial sites                                       | From the site |
| Services  | Occupied schools, hospitals, attractions, stadiums and airports | From the site |

A shop or service contributes `min(occupied / 1000, 1)^0.15` sites before travel costs. The exponent limits the advantage of a large establishment over a small one. A business can contribute to both employment and shopping. Regional populations are excluded from these counts. Their contribution to growth is assessed separately through [regional markets](region.md).

The 20-minute decay scale, thresholds and site weights are game parameters. They have not been fitted to a particular city.

## Modes and travel costs

Let `p` be the share of residents with a car at the origin. For that share the cheapest of driving, walking and scheduled transit is used. For the remaining share the choice is between walking and transit. The two opportunity counts are averaged with weights `p` and `1 − p`, so a destination served by several modes counts only once. With the [mobility model](mobility.md) disabled, everyone has the car option.

The car-free measures use walking and transit for everyone. Car dependence is the fraction of weighted access lost in that comparison. The measure uses jobs for housing and customers for other uses. It is zero when neither case has any access. An isolated site can therefore have low car dependence and few reachable jobs.

- **Roads.** Travel time includes measured congestion, disruption and junction penalties. Legal movements are searched on the directed road graph for up to 90 minutes. Zone connections use the same road gates as growth, with a connector allowance of one second per four metres up to 45 seconds. Destination parking time is added. With mobility enabled, fees are converted to time and a full non-residential lot rules out driving.
- **Freight.** The same decay function is applied to the least costly truck route to a road gateway, rail terminal or dock. [Terminal access and queues](enterprise.md#orders-and-delivery) enter the cost. Parking and travel beyond the terminal or gateway are excluded. Freight access is zero without a legal route.
- **Walking.** The entrance nearest the zone centre is used, or the centre when there is no entrance. A direct walk of up to 4 km is available if walking is enabled and its share is positive. Each second on foot costs 1.7 seconds of driving.
- **Transit.** Scheduled services are searched with up to two transfers. The [station approaches and transfer paths](transit.md) used for growth also apply here. Dispatch times determine whether a connection is possible. The cost includes 0.9 headways per boarding, a two-minute transfer penalty, weighted walks, a factor of 1.15 on bus running time and the current reliability penalty. The running times in the current service patterns are read without refreshing schedules.

For inbound trips from homes, the cheapest onward connection at each transfer stop is retained per round. Near the end of service, a more expensive connection that arrives earlier can be missed. Reverse searches to jobs and services retain separate departure windows. The study estimates available access without simulating a seat reservation, queue overflow, park and ride or taxi choice. For individual trips, see [destination access](reach.md).

## Local conditions

**Severance** measures how much of a walk is due to a detour. For each of the two nearest zones within 800 m, the penalty is one minus the straight-line distance between entrances divided by the walking distance. A missing route within 1,600 m receives a penalty of one. The available penalties are averaged. With no nearby zone the penalty is zero. This use of route directness follows [New Zealand Transport Agency guidance](https://www.nzta.govt.nz/assets/Walking-Cycling-and-Public-Transport/docs/pedestrian-network-guidance/ways-to-assess-connectivity-of-a-walking-network.pdf#page=1). The search radii are local assumptions.

**Footfall** counts people walking within 100 m of the zone centre at the observation time, including passengers walking to, from or between platforms. A pedestrian can be near several sites. The count changes as people move and cannot be summed to obtain the number of walking trips.

**Road noise** is a relative exposure index from zero to one. The [FHWA discussion of highway noise](https://www.fhwa.dot.gov/Environment/noise/regulations_and_guidance/analysis_and_abatement_guidance/polguide01.cfm) describes the effect of traffic volume and speed, and the approximate halving of sound intensity with each doubling of distance from a long line of traffic.

For each direction, flow in vehicles per minute is estimated from current density times speed or the last complete minute of exits, whichever is greater. Flow is multiplied by `max(0.25, speed in km/h / 50)`, with the posted speed used on an empty link. Each road is divided into pieces of at most 20 m. A piece of length `L` whose midpoint is within 250 m of the zone centre contributes its adjusted flow times `L / (π (distance² + 100))`. This approximates the line source while limiting the contribution of a road through the centre.

For total exposure `E`, the index is `E / (E + 10/25)`. The scale corresponds roughly to ten vehicles per minute at 50 km/h on a long road 25 m away. The formula and distances are game assumptions. Vehicle mix, shielding and reflections are omitted, so the index cannot be read as a sound level in decibels. On a large site, centre measurements may miss a busy frontage.

## Sampling and performance

Zones are ordered by map coordinates and then by ID. Each opportunity category is divided into equal intervals of cumulative weight. The site at each midpoint represents the weight of that interval. Up to eight sites each are sampled for jobs and residents, and four each for retail and services. A smaller category is counted in full. A site selected several times is searched once with the combined weight. The optional quick estimate uses two, two, one and one samples respectively.

The overall opportunity totals are preserved. Local estimates can change when growth moves an interval midpoint to a different site. A small neighbourhood across a barrier may be poorly represented, so fine comparisons are better made with the destination report.

Road movements are compiled in both directions for each observation. The road graph, schedules and random streams remain unchanged. Local geometry and up to 48 rows of walking times are cached per layout. The number of sampled origins and destinations is capped. On a new layout, up to two local detour routes are also calculated per zone. Each search still depends on the size of the reachable network.
