# Public transport

## Building services

Open **Transit** with **U**. Under **Lines**, choose Bus, Metro or Rail. Click stops in order, then press **Enter** to save. **Backspace** removes the previous stop. A click on an existing stop adds an interchange. Select **Edit → Edit stops** on a line to extend it or insert a stop after a particular row. Each stop is entered once and served in both directions.

For a loop, place at least three stops and click the first one again, or choose **Close loop**. Both directions start at stop 1. The downward arrow follows the order of the stops in the table and the upward arrow follows the reverse order. Travellers can stay aboard across stop 1. On the final circuit, the vehicle continues past stop 1 as far as necessary for passengers to alight.

For a metro or regional line, select the curve button beside a stop. Click along the track in order towards the next stop. The points control the alignment without adding stations. Use **Backspace** to remove the last point, **Clear points** to reshape the section or **Done** to resume placing stops. The length, minimum curve radius, speed limit and running time refer to the selected section. See [Rail alignment and speed](rail.md) for the curve and braking model.

Under **Stops**, a station can be placed before its lines are drawn. A click within 100 m of a street or avenue aligns the building with the curb on that side of the road. The dot at the end of the approach path marks the entrance. Heading is measured clockwise from east. The entrance stays at the curb when a platform is rotated. A metro platform occupies 112 × 18 m and a regional platform occupies 154 × 24 m. These are drawing dimensions for the five-car metro and six-car train. Straight platform approaches and minimum spacing are checked when editing track. Construction costs and rail crossings are left to the player.

Each bus stop needs a street or avenue junction within 180 m, and every pair of consecutive stops needs a legal bus route in both directions. Vehicles run in traffic between those junctions. Dwell takes place off the carriageway. A rail line can run without road access.

Changing a line's stops, opening or closing a loop, taking the line out of service or cutting its road connection cancels affected journeys. Renames and timetable adjustments preserve passengers. **Undo** restores the layout, but time and trip outcomes continue.

## Inspection

In **Select** or **Transit**, zoom in until pedestrians appear as teal dots. Click a passenger walking to a stop, changing lines or walking from a stop. The same passenger stays selected while waiting, riding and changing lines. **Locate** centres the map on the person or the vehicle carrying them. The passenger panel includes elapsed time, queue position and the remaining walking distance for the current leg. A and B mark the trip endpoints.

Select a stop for people waiting there, a vehicle for those aboard, or **Riders** for all passengers aboard a line in both directions. **Origins** groups journeys by starting district or gateway (A). Boarding stops (+) and previous lines describe access to the current service. **Destinations** groups journeys by final destination (B), alighting stop (−) and next transfer. When a passenger transfers, the boarding and alighting stops refer to the selected leg. A and B refer to the whole journey.

Hover over a linked name to preview the place, or right-click to centre the map without changing selection. For a place outside the view, the distance is measured from the map centre. Click a district or gateway in the passenger list to trace one example journey. The solid line follows the service, and dashed teal lines show access, changes and the final walk. A bus can be inspected from its road vehicle or from the line's vehicle table.

Select a stop to see its walking radius, current queue, onward destinations and parking occupancy. A positive P+R capacity allows road access, subject to space and a pedestrian connection. In **Statistics**, each passenger journey is counted once, even if part of it involves driving, two separate boardings and a walk. In the line totals, boardings and missed boarding attempts are counted separately. A passenger passed by two full buses contributes two denials.

For an example, open **Northmoor**. The M1 meets the airport train and B1 at Exchange. Reduce M1 capacity during the morning peak, then watch the platform queues and denied boardings. Compare a shorter headway with a larger train. On B1, try **Hold bunched buses** after congestion has disturbed the service intervals.

## Line statistics

Select a line on the map or under **Lines**. In **Route**, each stop has its own queue for that service, with both directions combined. The arrows refer to departures towards the following and preceding stops in the diagram. A dash means no departure has been recorded. A blank at a terminal means there is no onward service in that direction. A load of 0% means the vehicles departed empty.

Each load is the sum of recorded passenger counts on departure divided by the sum of offered capacities on those departures. Hover over a value for the count of departures, mean passengers and peak passengers. Under **Runs**, select a vehicle for its live load. The same proportion is drawn on each carriage since seats within a train are unassigned.

Select a service name below a station to switch lines. A duration beside the name indicates a walk to a different stop. Open **Transfers** to compare the quickest connections across the network. Select a cell to inspect the interchange. The transfer times exclude the wait for the next departure.

In the service list, **Headway** is the scheduled interval between departures in each direction. **Waiting now** counts passengers ready to board across the line. For **Now**, waiting and onboard counts are snapshots. Choose a duration from 15 minutes to 24 hours for boardings, denials and mean wait, or **All** for totals since the line opened. When a shorter period has been recorded, the time covered appears below the count. Each boarding counts, including transfers. On the network chart, bars count boardings during each five-minute interval, the line gives the number waiting at its start and dots count denials. The newest interval is still open.

For **Route** and **Demand**, searches and departures are accumulated by minute. A timed report includes the current minute and omits the partial minute before the start of the period. To calculate mean costs, paired costs are summed and divided by the total number of paired observations. With **All**, these measurements start at the last network revision. Line totals include earlier service.

On **Riders** and at a stop, timed reports group actual boardings by origin, destination, boarding stop, intended alighting stop and connecting service. Intended transfers can differ from actual transfers after an interruption. **Live** uses the current passenger list, so only live selections allow individual inspection.  A name or colour change preserves both samples, as does the hourly check of bus routes against road access rules.

| Measure | Counting rule |
| --- | --- |
| Eligible requests | Trips submitted for transit assignment. With Mobility enabled, a direct walk can be chosen in the same search. Service vehicles and drives to a station are excluded. |
| Boarding considered | A search reached a feasible boarding on this service, either directly or after a transfer. At most one count per request and line. |
| Transit proposal uses line | If the traveller chose transit, the proposal is the itinerary they chose. Otherwise the cheaper of the available transit and park and ride options is used. A single journey can contribute to several lines. |
| Chose that route | A journey using this line was assigned. This includes returns to a parked car and trips with no road alternative. Boarding may occur later or fail. |
| Mean cost | Paired estimates on requests where the transit proposal included this line and the road alternative had a finite cost. The access row includes transfer and station parking time before weighting. |
| Estimated driveway wait | Number of paired road alternatives with an estimated driveway queue and the mean estimate for those requests. The wait is included in driving cost. |
| Other proposals | The first service of each proposal that omitted this line. A search without a complete transit itinerary has no entry here. |

Low boarding counts can have different causes. If few searches reach a line, check the hours and pedestrian approaches. When many searches reach it but few use it, compare the alternative services. When the line is often proposed but other modes are usually chosen, compare the cost and access rows. The averages describe different travellers and cannot predict a particular choice.

## Service reliability

In **Statistics**, change the time window to compare lines over the last 15 minutes to 24 hours. Both directions are included. **Recorded** gives the available boarding history for that line. A zero means the period was observed and no event occurred. A dash means there were no observations from which to calculate the value.

**Boardings** and **Denied** cover departures in the selected interval through the present time. A passenger who waited for 12 minutes and boarded a minute ago contributes all 12 minutes to **Mean wait**. People still waiting are counted separately under **Waiting now**.

The timing columns use the current minute and the preceding whole minutes. For example, at 08:40:30 a 15-minute timing window begins at 08:26:00. An intermediate departure contributes to the minute when it occurred, even if the previous departure was outside the window.

- **Timed calls** counts intermediate departures with a recorded timetable. The planned times are taken at dispatch and renewed at the start of each circuit on a loop. Later changes in road speeds leave the plan for that run intact. Skipped departures and stops served only to let people off are excluded.
- **Mean error** is the sum of absolute differences from the planned departure times divided by the number of timed calls. A bus that leaves 30 seconds early at one stop and 90 seconds late at the next has a mean error of 60 seconds.
- **Short gaps** is the share of observed intervals below half the scheduled headway at the same stop in the same direction. Intervals over four headways are excluded. Hover over the percentage for the two counts. A high mean error with few short gaps can indicate a delayed line whose vehicles are still evenly spaced.

An older save may contain boarding counts without timing records. A vehicle already in service at load time can contribute to observed gaps even when its original timetable is unavailable. Only departures with a known timetable contribute to mean error.

**Line totals** include departures, peak load and bus holding time since the line opened. Departures count starts at each terminal or at stop 1 on a loop. The capacity beside the peak is the current one, so reducing it can put the old peak above capacity. Waiting and onboard counts are live. **Passenger journeys** covers all time and uses journey starts for the transit share. For a timed comparison of arrivals, use [Completed journeys by mode](journeys.md).

### Variation in running time

With [Mobility](mobility.md) enabled, open a line's **Demand** tab and compare the two directions under **Running time**. The number of sections with enough observations is given alongside the total. For each direction, follow the stop links to inspect the section with the largest standard deviation. The links appear once it reaches one second. The last 12 completed runs on each section are used regardless of the reporting period. A section first contributes after four runs. A change to the stop sequence or a suspension of service clears the observations for that line.

At departure, the arrival time at the next stop is estimated from current road conditions for a bus and from the track and speed profile for a train. The [prediction error](../src/transit/reliability.ts) is the arrival time less this estimate. A signal hold en route counts towards the error. A late departure, time at the platform and the wait for a vehicle with room are excluded. These can already affect the interval between departures or the queue.

The variance on each section is the mean squared difference between the error and its recent average. A bus that always takes 30 seconds longer than predicted has zero variation. If it alternates between arriving as predicted and arriving 60 seconds late, the standard deviation is 30 seconds.

For a journey across several sections, the variances are added before the square root is taken. For example, two sections with standard deviations of 30 and 40 seconds give 50 seconds, even if a transfer separates them. At the default **Reliability weight** of 1 this adds 50 weighted seconds to the cost of the journey. A weight of zero removes the cost while observations continue. The same calculation is used for destination reach and the route comparison. Arrival times and scheduled connections are unchanged.

The distinction between average delay and variation follows [UK Department for Transport TAG A1.3, section 6.5](https://assets.publishing.service.gov.uk/media/6a034015e71c4cdf4026baae/tag-unit-a1-3-user-and-provider-impacts.pdf#page=25). The use of section forecasts, the sample size and the weight are game assumptions. Errors are treated as independent, so the estimate can be low when the same queue delays several consecutive sections.

## Trip choice

Each trip has an origin and a destination. A driveway is used for the pedestrian endpoint when one was sampled from street frontage. Otherwise the endpoint lies between the district centre and its boundary near the station, or at an external gateway. The same [pedestrian network](walking.md) is used for station access, interchange and egress. The 400 m bus and 800 m rail circles mark conventional service areas from the [Transit Capacity and Quality of Service Manual, part E](https://www.trb.org/publications/tcrp/tcrp_webdoc_6-e.pdf#page=9). The search continues up to 2,500 m along the walking network at each end, including the path between the entrance and platform. This computational limit bounds the number of stations considered on a large map. A direct walk of up to 4 km rules out an itinerary if it requires no more walking than the two station walks combined. This comparison applies to trips without a parking leg.

The route search is organised in boarding rounds as in [Delling, Pajor and Werneck, 2012](https://www.microsoft.com/en-us/research/publication/round-based-public-transit-routing/). Up to three rides are considered. One candidate with the lowest generalised cost is retained per stop in each round, so a more expensive early arrival that could catch a better connection can be missed. For a change between stations, a route of up to 220 m is sought between the entrances. Both platform approaches and a 45 s transfer allowance are added to the walking time. These interchange rules are game assumptions.

Time is valued in equivalent seconds on a train. Separate preferences are drawn per trip from uniform ranges within [UK Department for Transport TAG M3.2, table 1](https://assets.publishing.service.gov.uk/media/666af32effd07973a043d110/tag-unit-m3.2-public-transport-assignment-modelling.pdf#page=20).

| Component                     | Cost                       |
| ----------------------------- | -------------------------- |
| Walking or changing platforms | 1.5–2 times elapsed time   |
| Waiting                       | 1.5–2.5 times elapsed time |
| Bus ride                      | 1–1.4 times elapsed time   |
| Rail ride                     | Elapsed time               |
| Additional boarding           | 2–5 minutes                |

For services less than ten minutes apart, the initial wait estimate is half the headway. An adjustment for uneven intervals is made after four intermediate departure gaps have been observed. If H is the observed gap, the estimate for random arrivals is the mean of H² divided by twice the mean of H, since twice as many passengers arrive in a gap twice as long. Gaps are normalised by scheduled headway and the estimate is bounded below by half the current headway. On less frequent services the scheduled departure is used. An extra headway is added for each full vehicle load already waiting in that direction.

With [Mobility](mobility.md) enabled, local travellers can choose between walking, driving, a taxi, transit with a walk to the first stop or park and ride. Without Mobility, walk-only trips are considered first. For a remaining transit candidate with cost T and a direct road trip with cost C, the probability of transit is 1 / (1 + exp((T − C) / 270)). This is a binary logit model, a form discussed in [TAG M2.1](https://www.gov.uk/government/publications/tag-unit-m2-1-variable-demand-modelling). Road time includes congestion, incident penalties and turning delays. The 270 s dispersion and parking allowances of 210 s locally, 420 s at airports and 90 s for outbound trips are scenario assumptions. A taxi specified on the trip has a 60 s allowance. The resulting shares have not been calibrated to Beijing or another particular city.

The parking allowance at a district covers searching for a space and walking from it. With Mobility enabled, the allowance at the destination is used. For a destination outside a residential district, the parking fee is converted to seconds at the assumed value of time and added separately. Without Mobility, a work trip from an office to a residential district uses the office allowance, as in older saves. These estimates affect route choice without adding time to the recorded trip. Taxis and the cost of parking at a station are unchanged.

## Walking distance and mode choice

For the [walk to the first stop and from the last stop](../src/transit/walk-cost.ts), let d be the distance in metres, w the traveller's walk weight and r the reference distance for the adjacent ride. Each walk costs the following number of equivalent seconds.

```
x = max(0, d / r − 1)
cost = w × d / 1.35 + (w / 1.7) × 270 × ln(2) × x²
```

Reference distances of 500 m for bus, 875 m for metro and 1,250 m for regional rail are rounded from the 85th percentiles in [El-Geneidy et al., table 2](https://tram.mcgill.ca/Research/Publications/Transit_service_area.pdf#page=12) for Montréal. These describe the walks of observed riders. The share of people willing to make a trip cannot be inferred from those percentiles alone. In particular, the sample ends near 1,500 m.

The quadratic term is a game assumption. With the comparison weight of 1.7, a walk of twice the reference distance halves the transit odds relative to the linear cost alone. Walking time itself remains d / 1.35 seconds, so this term cannot cause a missed departure. Each end is priced separately. Headways, congestion and parking costs affect the same mode choice, and the walk weight varies by trip. A long walk can still win when the alternative is expensive. There is no second random rejection by distance.

**Demand → Walk to first stop** groups transit proposals by the first walk and the service boarded first. Each proposal is counted on one line. A drive to a station is excluded. **Offered** counts proposals and **Rate** is the fraction chosen in a band. **Share** is that band's fraction of all chosen walks. These are decisions at the time of the request. For completed boardings use the service counts. A saved survey from an earlier version has no distance bands for its earlier choices.

### Morning observations

The observations for Beijing · Inner city predate Mobility. To repeat the study at commit `36a80e7`, run `node --experimental-strip-types scripts/access-walks.mjs beijing-inner 30 7331` and repeat with seeds 7332 and 7333. Each run starts at 07:15 with empty roads and crash generation disabled. The table pools the three runs. Distances include the upper end of each band.

| First walk | Metro proposals | Chosen | Rate | Share of chosen walks |
| --- | ---: | ---: | ---: | ---: |
| Up to 400 m | 3,730 | 1,128 | 30.24% | 44.17% |
| 400–800 m | 5,935 | 1,039 | 17.51% | 40.68% |
| 800–1,200 m | 5,405 | 344 | 6.36% | 13.47% |
| 1,200–1,600 m | 2,570 | 37 | 1.44% | 1.45% |
| 1,600–2,500 m | 1,896 | 6 | 0.32% | 0.23% |

Of 2,554 chosen walks, 387 exceeded 800 m. In a separate 15-minute run in Chicago · Urban with seed 7331, 51 of 783 exceeded 800 m. Service, destinations, alternative travel times and the distribution of homes differ between these maps. The figures serve as regression checks on the game scenarios. Calibration would require local trip and station access surveys.

## Junction route comparison

The [comparison](../src/transit/alternatives.ts) starts at the current simulation time and ends at the second junction. The car route includes current road and turn delays. There is no driveway or destination parking charge since both endpoints are junctions. A walk of up to 4 km is traced on the pedestrian network.

Two separate searches are made with the [passenger planner](../src/transit/planner.ts). In one, the traveller walks to the first stop. In the other, a drive to a station with available parking is required, even if that station is also reachable on foot. Occupancy includes spaces reserved by drivers on the way. The comparison itself reserves no space and creates no trip.

Elapsed time is calculated before the individual steps are rounded for display. The schedule at the boarding stop is used to estimate the wait. Each full vehicle load waiting for that direction adds a headway, provided another departure is scheduled. Only passengers ready to board when the comparison is made are counted in the display. This can overstate the wait at a later transfer if some have already boarded by the time the traveller arrives. The simulation also considers passengers on the way to the platform who are expected to arrive by departure. Neither estimate forecasts how many passengers will stay aboard from earlier stops.

With Mobility enabled, any reliability penalty is listed separately in the weighted total. The comparison uses one fixed set of preferences so routes can be compared across edits. The base weight for walking, changing platforms and station parking is 1.7. The distance adjustment above applies to station access and egress on foot. Waiting costs 1.8 times the expected wait, which can differ from the scheduled wait for frequent services. Bus running time costs 1.15 times its duration. Train travel and intermediate dwell are counted at elapsed time. Each additional boarding adds 120 seconds of cost. A change of platforms takes 45 seconds in addition to the walk between platforms.

Train routes follow the track, including the closing section of a loop. Bus routes are recalculated with current road restrictions and delays. On the map a short line joins each boarding or alighting stop to its road junction. Bus running time is measured between the junctions.

## Driveway delay in mode choice

At a congested exit, the time to enter the street can be significant even when travel along the route is quick. The [FHWA event handbook](https://ops.fhwa.dot.gov/publications/fhwaop04010/chapter6_04.htm) describes queues extending into parking areas as vehicles compete with traffic on adjacent streets.

The [estimate for a new request](../src/core/driveway-forecast.ts) uses the elapsed wait of the first driver at the same driveway, as in the head-of-line estimator discussed by [Ibrahim and Whitt, section 4.2](https://www.columbia.edu/~ww2040/IbrahimWhittMS2009.pdf). Two game rules bound the estimate. With N requests still waiting, at most one can enter every two seconds, so the estimate is at least 2N seconds before the 900 s entry timeout is applied. An empty line contributes zero. This is a short-term estimate and can be high when a signal is about to change or requests are about to expire.

The line is measured before each batch of choices. Only requests waiting for a gap on the same directed section at the same position are included. A nearby junction used as a fallback has no driveway charge. The estimate enters the cost of a direct drive and both the cost and expected platform arrival time for a drive to a station. Walking to transit avoids that queue. When a traveller actually drives, the measured wait is incurred through the [gap rules](model.md#driveway-queues). No forecast time is added to the simulation clock.

## Passenger and vehicle movement

Park-and-ride lots are considered within 7.5 km of the origin. A walk and a drive to the same station may catch different departures, so both are evaluated at boarding. Lots are skipped when the driving route would pass the chosen destination entrance or junction before parking. A space is reserved when a trip is chosen. After the car arrives, allow 90 s for parking and add the walk to the platform. A failed car leg releases the space. For [local office commutes](commutes.md) the space is held until pickup or midnight. For [automatic stadium matches](calendar.md#recorded-visits), the space is held for at least 3 hours and 40 minutes after the final whistle. This allows 100 minutes for the longest departure pattern and two hours to reach the lot. Other work, shift, school, event and airport stays last 9, 8, 7, 3 and 12 hours respectively. Other stays last 2 hours. These durations are scenario assumptions.

A matched passenger returns by transit to the same station, walks to the car and spends 90 s collecting it. The space is released when the final drive is requested. The journey counts as mixed on arrival at home. If the lot has closed or there is no feasible itinerary at departure, a taxi is requested instead. A missed pickup after departure counts as a lost journey.

An active walk keeps its route across edits and saves. Moving the boarding platform strands anyone waiting there or walking towards it. Transfers and final walks are checked when passengers alight. If an edit has cut the connection, the journey is counted as lost.

Passengers board in order of arrival at the platform. A missed departure leaves the passenger in the queue. A wait of more than three headways or 30 minutes, whichever is longer, is counted as a lost journey at the next minute check.

Bus boarding and alighting can occur through separate doors. The dwell estimate is 4 s plus the larger of 2 s per boarding and 1.5 s per alighting, subject to the configured minimum. The calculation follows the door service approach in the [Transit Capacity and Quality of Service Manual, part B](https://www.trb.org/publications/tcrp/tcrp_webdoc_6-b.pdf#page=20). A late bus can receive more passengers and spend longer at its next stop. Optional holding at intermediate stops targets 80% of the scheduled gap for at most two extra minutes, a simplified application of [Daganzo's headway control](https://its.berkeley.edu/node/4645). The target and cap are gameplay settings.

Metro trains reach up to 80 km/h, as in this [Beijing Line 5 study](https://pure-oai.bham.ac.uk/ws/files/60742413/Cooperative_Control_of_Metro_Trains_to_Minimize_Net_Energy_Consumption.pdf#page=9). The default 30 s metro dwell is consistent with the [London Underground train specification](https://foi.tfl.gov.uk/FOI-4575-1718/NTfL-2344.3.4-LUL-SPC-00005%20Issue%203%20-%20DTUP%20Train%20Technical%20Specification%20%28ITN%20Version%29.pdf#page=74). The dwell formula of 10 s plus one eighth of a second per passenger movement is a scenario assumption. One train at a time can occupy a section in each direction on each line. A blocked terminal holds one departure and skips further slots until the platform clears. Shared track signalling across lines is outside this model.

On a loop the planned fleet per direction equals the circuit time, including minimum dwell, divided by the headway and rounded up. For a 17 minute circuit and a 4 minute headway, five vehicles are needed in that direction. The spare 3 minutes in each 20 minute rotation are distributed evenly among stops as recovery time. Late vehicles can use that allowance to catch up. Vehicles are reused on subsequent circuits, so congestion can leave an actual gap in service. These scheduling rules are game assumptions.
