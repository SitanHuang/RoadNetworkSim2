# Local travel decisions

In a [new scenario](../src/city/examples.ts), a trip between zones can be made by private car, taxi, walking, transit with access on foot or park and ride. In an older save or a Chicago Friday checkpoint, enable **City → Mobility → Car access and parking** to use these rules for new departures. Trips already in progress keep their modes. The earlier model samples walks first and compares the remaining road and transit options.

## Availability

A draw is made per request using the residential zone’s car availability, or the city rate if no override is set. A second draw determines whether a taxi can be considered. With neither, a traveller can still walk or take transit. A private car is needed for park and ride. Availability represents access to a vehicle for this journey. Households and individual vehicle ownership are omitted.

A [matched office return](commutes.md) or a returning spectator with a known mode follows the outward journey rules. Matched returns are excluded from local decision counts. A taxi can still be used as a recovery option for an interrupted return plan. Vehicle classes such as school buses and hospital service vehicles are assigned separately. For local airport trips, taxi access replaces the earlier fixed taxi share among road travellers. Gateways and [regional markets](../src/region/assignment.ts) retain their own choice sets. Their costs can include the parking fee and service variability, but they draw on separate capacity rules.

## Cost and sampling

The [choice function](../src/mobility/choice.ts) uses equivalent driving seconds. The probability of a feasible option with cost c is proportional to exp(−c / 270). Each option has an independent Gumbel preference draw. In a [paired experiment](comparison.md), the draws for a request are made in the same order even when an option disappears. If driving is the only feasible mode, even a high parking fee leaves the decision unchanged. A person with no feasible mode is counted as unserved before departure. A failed drive or missed connection after departure leaves the original mode count unchanged.

* **Car** includes road time, the estimated delay at the driveway, the destination parking allowance and 3,600 times the fee divided by the value of an hour. A fee of 5 at 20 per hour adds 900 equivalent seconds. The allowance covers search and access. Reduce it if a previous estimate already included the fee.
* **Taxi** uses the road rules for taxis, 60 seconds for drop-off and the city allowance for pickup and price. The fee and time allowances enter the choice only. They add no simulated delay to recorded arrivals.
* **Walking** uses the [survey distance curve](walking.md) at the length of the routed walk. For a positive preference multiplier up to one, let p be that multiplier times the curve. Against a reference trip on a 30 km/h street with 210 seconds for parking, subtract 270 ln(p / (1 − p)) seconds from the reference cost. For multipliers above one, multiply the baseline odds by the preference instead. With only driving and walking available, this gives the reference walking share at the reference driving cost. A walk must be enabled and within the 4 km search limit. Actual walking time still depends on the path length and speed.
* **Transit** and **park and ride** are searched separately with the same walking, waiting, transfer and bus preferences. Each option contributes one [itinerary](transit.md). [Running time variability](transit.md#variation-in-running-time) is estimated separately for each section and direction from the last 12 arrival errors. At least four observations are required. The reliability weight multiplies the estimated standard deviation. Service gaps and full vehicles affect expected waiting time separately.

The default settings are 85% car availability, 15% taxi availability, a 12-minute taxi allowance, 40 spaces per 100 occupied units, free parking, a value of time of 20 currency units per hour and a reliability weight of one. Linton starts with 75 spaces per 100 occupied units to accommodate its higher peak demand. These are adjustable game assumptions. Neither the monetary unit nor the coefficients are calibrated for a particular city.

## Parking inventory

The city rate is applied to occupied units in each nonresidential zone and rounded to the nearest whole space. A fixed zone limit replaces the rate. Housing has no capacity constraint or fee. Drivers reserve a space when choosing the trip. A failed drive releases the reservation. On arrival a timed stay replaces the reservation. Cars already parked can outnumber a reduced limit until spaces become free.

The stay is 12 hours for flights, 9 for work, 8 for shifts, 7 for school, 3 for events and 2 otherwise. Stadium parking extends through the departure wave. These durations approximate turnover independently of sampled return departures. Station parking has its own inventory and pickup rules.

## Reports

The [state](../src/mobility/state.ts) contains reservation counts, timed stays and the current clock hour plus 23 earlier hours of decisions. City totals count each choice once. Zone totals include either endpoint, so summing zones double counts most requests. The worker sends changed totals and occupancy for display. The saved game also retains the expiry buckets and hourly records.

**Mobility** shows observed decisions. The Transit map includes park and ride. Parking full counts requests where a car was available but no destination space was free, even if another mode was chosen. **Destination access** estimates population coverage from current conditions. Residents with and without a car are counted separately at each entrance. A full zone removes the drive option. Each access estimate uses the same parking snapshot, so several hypothetical drivers can count on the same last space. This snapshot excludes taxis and park and ride. **Route** compares physical trips between junctions, where the traveller and destination parking are unspecified.

## References

[ActivitySim vehicle ownership](https://activitysim.github.io/activitysim/v1.6.0/dev-guide/components/auto_ownership.html) and [tour mode choice](https://activitysim.github.io/activitysim/v1.4.0/dev-guide/components/tour_mode_choice.html) distinguish household resources from trip decisions. The game approximates that distinction with an availability draw and return matching. The treatment of generalised cost and station parking follows [DfT TAG M3.2, sections 2 and 3](https://assets.publishing.service.gov.uk/media/666af32effd07973a043d110/tag-unit-m3.2-public-transport-assignment-modelling.pdf#page=19). The independent errors in a simple logit model can overstate the gain from similar options such as walking and driving to the same train.

## Direction and rate

Each local decision is recorded at request time. The combined rows use positive zone IDs and the city total uses zero, as in earlier saves. For a positive zone ID `z`, the origin row is keyed by `−2z` and the destination row by `−2z − 1`. Both directional views use the city count at `−1` since each decision has one origin and one destination. These keys are internal to the hourly counters and worker frames. A trip inside a zone increments both directional rows and the combined row once each.

Old observations have no directional keys and remain available under Both until their hour expires. A smaller directional city count triggers a notice. The map colours and ranking use the selected count, its share of all requests in that direction or its ratio to current occupancy. Rates use residents in housing and occupied jobs in offices, retail and industry. A change in occupancy can therefore change the rate before another trip is requested. Special destinations and sites below one occupied place have no rate. Parking remains a separate measure of current reservations.
