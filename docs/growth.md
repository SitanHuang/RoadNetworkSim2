# Street frontage and access

## Development

A ground-level street can attract homes or shops. An avenue can also attract offices. The automatic choice compares job capacity with the number of resident workers that could be housed at full occupancy. Manually drawn zones take precedence when new streets are developed. A side assignment uses just the selected street, while a zone can reach several streets.

Development is checked at roughly one lot per 20 m. Adjacent parcels are combined into a block unless a zone boundary or a wet bank interrupts the strip. A driveway can serve up to five neighbouring lots on a street or eight on an avenue. These group sizes and the geometric setbacks are game settings. They follow the [FHWA guidance on consolidating access and keeping driveways clear of intersections](https://highways.fhwa.dot.gov/safety/proven-safety-countermeasures/corridor-access-management). Buildings are checked against the water mask, access to the road and nearby carriageways. The checks use the centre and sampled edges of the building footprint, so very narrow features may be missed.

When a new road divides a block, the original identifier stays with the larger part. Capacity is distributed according to remaining area, and occupancy rates are preserved. A side assignment follows its street when a junction moves. Removing a street retires its automatic frontage. Hand-assigned land remains available as a zone.

## Access score

Access is evaluated every five simulated minutes and after edits. For homes, the score is a weighted mean of access to work, retail and other destinations. The relative weights of 0.52, 0.27 and 0.40 reflect the corresponding trip rates. Categories with no occupied destinations are omitted. For destinations the score measures access to residents. Outbound gateways represent outside jobs and inbound gateways represent outside residents.

### Destination weights

Within a category, the highest score over reachable destinations and modes is used. A category with destinations but no route contributes zero. For a trip with a generalised cost of `t` seconds to an occupied site of size `s`, the score is

```
min(1, s / reference)^0.15 × exp(−t / 1200)
```

For local zones the size is current occupancy. The reference is the largest occupancy in the category, capped at 2,000. This gives a small town with a single employer full weight for that employer. At a gateway the size is the applicable peak flow in vehicles per hour and the reference is 900, the limit for [automatic gateways](../src/city/boundary.ts). Through traffic is excluded. A gateway changes access without adding jobs or residents to the local labour market.

For example, suppose the largest office has 2,000 jobs and takes six minutes to reach. Its score is 0.74. An office with 100 jobs two minutes away scores 0.58, so the larger office determines work access. If a closure adds six minutes to the longer trip, the smaller office becomes the better option.

The [World Bank review of gravity measures](https://thedocs.worldbank.org/en/doc/780311492653985192-0190022017/render/P147268LCRRegionalStudywithannexes.pdf#page=21) describes the weighting of opportunities and the decay of access with travel cost. The maximum in place of a sum, the reference sizes, the exponent and the 20-minute decay time are game assumptions. A second identical destination adds no benefit to this score, although it can attract trips. Competition for individual jobs and seats is omitted.

### Regional markets

A [regional market](../src/city/market-links.ts) represents one outside population or destination with several ways to reach it. A linked road replaces the gateway's peak-flow opportunity, including when the market has zero demand. Unlinked gateways retain their peak flows.

| Market and daily flow | Zones served | Competes with |
| --- | --- | --- |
| Commuter, outbound | Housing | Local jobs |
| Commuter, inbound | Offices and industry | Local residents |
| Intercity, inbound | Retail, offices, attractions and stadiums | Local residents or other visitors |

An office can draw on both outside sources. Only the lowest cost contributes, and neither source changes the citywide count of jobs or residents. Outbound intercity travellers are excluded from work access. Attractions and stadiums have an access score but their occupancy stays fixed.

For each link the cost includes travel inside the city, the specified minutes outside the map and the size penalty. The size is the potential daily flow in the applicable direction before the trip multiplier. Return trips are excluded from this count. The reference of 2,000 trips per day is a game assumption on the scale of a large local site. For an airport the size is also capped at the link's daily seats per direction. Actual bookings and vehicle loads affect individual journeys separately.

Access is measured from each zone towards the boundary. For visitors this approximates their return journey, so one-way streets or different arrival times can make their inbound costs differ. Road links require a car route. Airport zones can be reached by car or transit. A rail or metro trip must end with a ride on the linked line to the specified terminal. Another service at that stop cannot replace a closed line. The same timetable and transfer limits apply as for local trips.

For example, two links to the same commuter market take 10 and 15 minutes in town and 20 and 15 minutes outside. Both take 30 minutes before the size penalty, so adding the second has no effect on the score. Reducing the second trip to 25 minutes helps only where it beats the other available destinations.

### Travel costs

- **Roads.** Each permitted entrance adds one second per four metres from the zone centre, up to 45 seconds at each end. This allowance estimates local circulation when a large zone is represented by a few junctions. The cost includes grade, curvature, legal movements, private car restrictions, congestion and incident delays. Only the part of a zone's explicit parking cost above the ordinary 210 seconds is added.
- **Walking.** When walking is enabled and its share is positive, [pedestrian routes](walking.md) of up to 4 km between zone centres are considered. Gateways are excluded from walking trips. The share affects individual trip choices, while the access score measures whether the route is available. Walking time counts at 1.7 times in-vehicle time.
- **Public transport.** Access and egress use representative zone points and the [station walking cost](transit.md#walking-distance-and-mode-choice), with a search distance of 2,500 m at each end. Up to two transfers are considered. Cost includes weighted walks, half a headway at a wait weight of 1.8, ride time at a weight of 1.15 for buses or 1 for rail, intermediate dwell and 120 seconds per transfer. Boarding must be possible within one headway. The timetable check uses travel time and transfer walks in clock seconds, so the last departure can serve downstream stops after dispatch has ended. Queue delays and park-and-ride are omitted.

### Search

The size weight is converted to a cost of `180 × max(0, ln(reference / s))` seconds. With this cost at the destinations, [one reverse road search](../src/city/access.ts) per category suffices for all origins. In the [reverse transit scans](../src/city/transit-access.ts), a slower service is retained if it offers an additional boarding window. For [walking](../src/city/walk-access.ts), straight-line distance provides a lower bound so only routes that could improve the score need to be searched. Up to 16,384 pedestrian route lengths or failed lookups are cached per pedestrian network. Changes to occupancy and congestion are applied on each evaluation.

In the zone inspector, **Access to destinations** lists the best site for each category. The cost in minutes includes the size penalty. In the road search, the index of the best site is carried back through each permitted approach. Transit options retain the final zone across transfers. A walk replaces the current choice only if it costs less. Equal costs favour driving over transit. These details are sent with the five-minute growth update and reconstructed on load. Individual journeys are sampled separately and can have other destinations.

When a local site or an unlinked gateway wins, **Outside alternative** gives the best competing regional option. Hover over the market name to see the terminal or click to inspect the market. The minutes separate travel in the city, travel outside and the size penalty. The mode describes the local leg.

## Development market

Only the best destination in each category contributes to access. Under Local, a trip cost of about 4.46 minutes in each category gives 80% access. Choose City or Regional under **City → Development market** to allow longer trips at the same threshold.

Let `B` be the raw weighted mean over activities and `A` the score used for occupancy, construction and the density limit. For **Local**, `A = B`. For **City** and **Regional**, the adjustment is

```
k = 0.25 / (exp(T / 20) − 1)
A = B / (B + k (1 − B))
```

With `T = 10` minutes for City or `15` for Regional, a zone with a cost of `T` for every activity receives 80% access. The adjustment preserves zero and full access and the ranking of zones. The times are game settings. They do not cap trip duration, change signal delay or change any route cost. The [r5r accessibility reference](https://ipea.github.io/r5r/reference/accessibility.html) describes the use of decay functions for travel cost. The market adjustment and construction thresholds were chosen for these scenarios.

Both Urban maps use City. Other maps and saves without a market retain Local. The market is ignored when filling to planned capacity or holding occupancy. The access map remains available for comparison in those modes.

## Occupancy

[Zone development](../src/city/development.ts) is calculated every five minutes of city time. Residential occupancy is measured in residents. Office, commercial and industrial occupancy is measured in jobs. School, hospital, attraction, airport and stadium capacities and occupancies are set separately and remain unchanged by growth.

In **Access and jobs** and **Access with budget**, the target for each zone depends on its access score and the citywide labour market. Let `H` be the number of residents, `J` the number of occupied jobs, `A` the access score and `C` the current capacity. The ratio `R = (J + 100) / (0.55 H + 100)` compares jobs with resident workers. The allowance of 100 on each side reduces the effect of the first few zones in a small town.

| Zone                       | Target before competition  |
| ------------------------------ | -------------------------- |
| Residential                    | `C × A × min(1, 1.25 R)`   |
| Office, commercial, industrial | `C × A × min(1, 1.25 / R)` |

With local market demand enabled, reachable outside jobs are added to the numerator of `R` for housing only.

The 0.55 resident worker share is also used for [gateway flows](../src/city/boundary.ts). For comparison, the [Chicago Metropolitan Agency for Planning](https://www.cmap.illinois.gov/wp-content/uploads/dlm_uploads/Lake-View.pdf) reports 1,395,899 employed residents out of 2,711,226 Chicago residents in the 2020–24 American Community Survey, or 51.5%. Local jobs and employed residents can differ because people commute across the city boundary. The allowance and the 1.25 multiplier are game settings. Labour supply is estimated for the city as a whole, without matching individuals to jobs.

In a housing zone with room for 1,000 residents, 90% access and a citywide ratio of 0.60, the target before competition is 675 residents. In **Constraints**, 100 places are attributed to access and another 225 to the shortage of jobs. The [location multiplier](land.md#competition) then adjusts the target according to the relative suitability of sites of the same use. When the city is in debt under **Access with budget**, the target cannot exceed current occupancy. The remaining reduction is attributed to debt.

A sustained vacancy can lead to [closure and restoration](land.md#vacancy-and-construction). Under **City → Compete for locations**, clearing the checkbox disables both competition and closure.

**Planned growth** fills existing capacity regardless of access or jobs. **Hold occupancy** freezes both occupancy and construction. Under either setting, automatic frontage can still be created when roads are drawn.

## Sector demand

[Market demand](../src/economy/markets.ts) is calculated for housing, shops, offices and industry every five city minutes. In both access modes, **City → Local market demand** is on by default, including for saves without a setting. With it off, the estimates are available for inspection and the earlier access and employment rules apply. Planned growth and fixed occupancy also bypass the market limit.

The distinction between demand for space, available buildings and access follows the [UrbanSim parcel models](https://www.urbansim.com/parcel-level). Here, household formation and migration are represented by changes in the number of residents. There is no household roster, housing price or explicit relocation queue. The separation between household purchases and business inputs follows the [BEA requirements tables](https://www.bea.gov/help/faq/32). The coefficients below are game settings. They have not been estimated for any of the starter cities.

### Quantities

Let `H` denote residents, `C`, `O` and `I` occupied retail, office and industrial jobs, and `J = C + O + I`. Let `S = min(100, H + J)` be a starting allowance for small towns. The amounts in the table are the current estimates before the adjustment for time. For each workplace use, regional orders awarded to each firm are divided by its productivity and added to that use's estimate when regional competition is active.

| Use | Current local demand | Unit |
| --- | --- | --- |
| Housing | `(J + outside jobs + S) / 0.55` | residents |
| Shops | `(0.15 H + 0.25 S) × (0.8 + 0.2 F) + 0.025 (O + I)` | jobs |
| Offices | `0.32 H + 0.18 (C + I) + 0.55 S` | jobs |
| Industry | `0.08 H + 0.18 C + 0.04 O + 0.20 S` | jobs |

Outside jobs are estimated from the work options recorded by the access survey. For each commuter market the largest reachable offer across homes counts once. Outbound volume is capped by seats for an air connection and multiplied by `exp(−cost / 1200)` for cost in seconds. An unlinked road gateway contributes five times its peak outbound volume before this discount if it wins a work search. A market that never appears in the survey contributes zero. These are estimates of opportunities. No individual commuter is assigned a job by this calculation.

### Goods and imports

In [goods supply](../src/economy/goods.ts), daily orders are measured in worker-days of output at reference productivity. Households and businesses order `0.08 H + 0.18 C + 0.04 O`. Every fifteen minutes, forward truck searches from factories and from gateways and freight terminals are used to estimate inbound access. A delivery can travel in the opposite direction from an export and so reverse export paths cannot be reused on one-way streets.

Each customer is assigned to the least costly reachable loading point. Orders there are weighted by `exp(−travel seconds / 1200)`. Each factory's output after filled regional orders is divided among its loading points in proportion to their orders. Orders beyond local output are not reassigned to a second factory. [Imports](https://www.bea.gov/help/faq/453) can cover up to 80% of the remaining orders at each customer, with the same time discount from a gateway or terminal. The fraction filled locally or by imports is `F`, set to one when there are no orders.

Industry demand includes orders currently supplied by imports, so it describes the potential for local production. The supply calculation affects shopping demand without dispatching individual vehicles. Existing export truck trips are counted separately.

### Expectations and construction

Demand for space changes gradually, as in the [stock adjustment models of housing supply](https://www.bostonfed.org/-/media/Documents/Workingpapers/PDF/wp96_12.pdf#page=11). For each use, expected demand initially equals current demand. Over `t` development seconds, the fraction of the difference closed is `1 − exp(−t / 86400)`. Each update uses the previous expectation for occupancy and construction and records the revised expectation for the next update. At 8×, one development day takes three city hours.

Occupants under a district hold are reserved first. Other open sites share the remaining demand in proportion to their targets after access, labour supply and location competition. These targets can be reduced by a shortage of customers but cannot be raised above the site limits. Closed sites compete for the remainder in descending order of attainable occupancy fraction. Each requires at least half of its capacity to begin restoration. The budget limit applies last.

The displayed gap is expected demand less built capacity. Positive values indicate a shortage. Negative values indicate surplus space, which may still be occupied. **Demand limited by access** compares demand that would fit in existing, unreserved capacity with the same capacity weighted by access. This excludes the shortage already counted in the gap and vacancies frozen by a district hold. The suitability map and land pressure scores describe site characteristics independently of the citywide demand limit.

The four expectations and up to 289 five-minute observations are kept in saves and sent with growth updates to the display. Historical gaps are rounded to whole places. The chart shows the latest uninterrupted series once two readings are available. Pausing development preserves expectations. Old saves begin recording after loading, without a reconstructed past.

## Development pace

The time used for development is city time multiplied by **Development pace**. With a constant target, the fraction of the occupancy gap closed after `t` hours of development is `1 − exp(−t / 48)` for an increase and `1 − exp(−t / 192)` for a decrease. At the default pace of 8×, about 63% of an increase takes place in six city hours. Traffic, timetables, taxes and road maintenance follow the city clock. At zero pace, occupancy and construction are paused.

**Next hour** is the projected change in occupancy over the next twelve updates. The current access score, location multiplier, citywide labour balance, share of sector demand and budget are held constant for this projection. A phase of construction due within the hour can raise the target before the end of the projection.

## Density plans

[Density](../src/city/density.ts) is stored separately from the current number of places. A zone plan takes precedence over the [district](districts.md) default. The district hold suspends automatic frontage, growth and expansion even for zones with individual plans. Clearing a plan restores inheritance.

The initial places per hectare for Low, Medium and High use multipliers of 1, 3 and 8 on the base for that use. The initial size of a manually drawn zone defaults to Medium. Automatic frontage starts at Low on streets and Medium on avenues. A district plan replaces these defaults for housing and workplaces. Special sites keep the capacity chosen at placement. When neither plan applies, the nearest initial rate is used for the land use map only. No plan is inferred for construction.

The plan selects the low, middle or high floor area ratio below. In the absence of a plan the access score selects the ratio. Both paths use the same occupancy and access requirements for construction. No capacity is removed when the limit falls below the current supply.

## Construction and density

On the two Urban maps, construction at 07:15 is already in progress in eligible zones. An initial age between zero and 24 development hours is sampled for each zone from a separate stream with seed 1211. Only eligible projects receive that age. The independent stream keeps traffic draws unchanged at the start of a comparison. New zones begin with zero progress, and saved projects retain their age.

In new cities, **Allow denser development** is on by default. Older saves retain their saved pace and require the setting to be enabled. With **Access and jobs** or **Access with budget**, an unlocked zone can expand when access, occupancy as a share of capacity, and target occupancy as a share of capacity all reach 80%. Progress is paused if any condition fails or the city goes into debt. An edit to capacity sets **Lock capacity** so subsequent changes in demand can only affect occupancy.

One phase takes 24 hours of development, or three city hours at 8×. Capacity increases by 20% rounded down to whole places, with a minimum of one additional place and a maximum given by the density limit. Occupancy can rise into the new space from the following update. An existing capacity above the limit is preserved when access falls.

The saved `construction` field measures development seconds accumulated during the current phase. The separate `floorRatio` field tracks capacity relative to the original buildings. A completed phase adds floor space above those buildings, so the same street frontage stays occupied when capacity rises. Both fields are cleared on a manual change of capacity or land use.

Floor area ratio is the gross floor area divided by the area of the zone polygon. The capacity limit is the zone area in square metres multiplied by the applicable ratio and divided by the floor area per resident or job, rounded down. Automatic additions stop at one million places per zone.

| Use         | m² per place | Ratio at 80% access | At 90% | At 96% |
| ----------- | -----------: | ------------------: | -----: | -----: |
| Residential |         33.7 |                0.40 |   0.80 |   1.20 |
| Office      |         15.0 |                0.40 |   0.80 |   1.20 |
| Commercial  |         21.9 |                0.25 |   0.50 |   0.75 |
| Industrial  |         36.0 |                0.25 |   0.50 |   0.75 |

The residential estimate comes from the [Beijing housing and urban development white paper](https://zjw.beijing.gov.cn/bjjs/resource/cms/article/bjjs_300699/325891131/2022080510443823340.pdf#page=6), which reports housing floor area per urban resident in 2020. Employment estimates use gross internal area per full-time equivalent in [Greater London Authority, table 3.2](https://www.london.gov.uk/media/60111/download#page=13) for professional services, high street retail and manufacturing. Each occupied job is treated as one full-time equivalent.

The floor area ratios, access thresholds and construction times are scenario assumptions. For example, the residential tiers allow 118, 237 and 356 residents per hectare of zone land. The [2021 Beijing core density](https://tjj.beijing.gov.cn/tjsj_31433/sjjd_31444/202209/t20220928_2824979.html) of 196 people per hectare includes streets, parks and non-residential land, so it is a regional comparison rather than a zone limit.
