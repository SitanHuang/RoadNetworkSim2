# Road inspection

Press **T** and click a road name under **Queues by approach**. The direction in the road inspector is the compass bearing between the two ends of the selected section, followed by the downstream junction number. Click the number to inspect that junction. Press **Backspace** to return to the road.

## Speed, queue storage and flow

**Traffic → Speed** compares the observed mean speed across both directions with the posted limit. Below 20% the road is red, even if the only car is waiting at a light. A slow road is pale if there are only one or two vehicle observations. A vehicle present at two successive samples counts twice. In historical views, a slow road is also pale if queues occurred in less than 10% of readings and occupied under 4% of storage on average in both directions. These thresholds match the lowest bands on the two queue maps. A road can stay bright red with zero exits if the queue persists. **Volume** measures exits per minute. A road blocked at its exit can have low volume and a long queue at the same time.

**Traffic → Queues** compares the two directions and shows the higher share of lane space occupied by slow vehicles. The reference length of 7 m includes a 5 m car and a 2 m gap. For example, four slow vehicles on a 140 m approach with two lanes use about 10% of its storage. Long vehicles and uneven lane use can block a lane sooner. Red means over 40% of queue storage, so it gives an early warning of a queue reaching the previous junction. None of these colours measure the maximum number of vehicles that can pass per hour.

For a rolling period, the queue count is averaged over recorded minutes in each direction before the two directions are compared. The current length and lane count are used even when the layout has changed. Quiet minutes count towards the average and missing samples are omitted.

## Directional maps

Select **By direction** on Traffic or Volume. At 0.5 screen pixels per metre or closer, the [two bands](../src/ui/map/directions.ts) follow the right-hand side of each direction of travel. The signed section ID determines the speed, flow, queue or signal observation. Each direction has its own observation count, so sparse readings in one direction are still muted when the other is busy. One-way roads keep a single stroke. At smaller scales and in Timeline the usual combined readings are used.

For example, on W Roosevelt Rd (3282) in the Chicago Friday start, the combined speed from 18:15 to 18:30 was 18% of the limit. Westbound vehicles contributed 17 observations at 92% of the limit. Eastbound vehicles contributed 335 at 14%. The combined result is weighted by vehicle observations. Drivers held in the eastbound queue could be observed at several consecutive samples.

In the road inspector under **Queues**, one row per open direction is shown below the period buttons, even at city scale. The speed percentage and exit rate are calculated from the same [direction totals](../src/ui/roads/history.ts) as the map. **Exits** gives the total for the period. Hover over it for the rate per recorded minute. **Queued** counts ten-second readings with at least one queued vehicle, while **Storage** gives the mean share of lane space used by the queue. For eastbound traffic on 3282, a queue was present in 56 of 90 readings but occupied only 4.4% of lane space on average.

**Statistics → Opposing speeds** lists up to eight sections with a solid red reading in one direction and a green reading in the other. At least three vehicle observations are required in each direction. A queue must have been recorded on the slower side. The ranking uses vehicle-minutes queued on that side, so a long delay on an otherwise quiet street can rank below a shorter delay affecting many drivers.

In the same 15 minutes in Chicago, 12 sections met these criteria. On I-290 towards junction 4427 there was a queue in all 90 readings. In the preset, turns between I-290 and I-90/94 share a single junction with through traffic. The 714.2 vehicle-minutes recorded there reflect this simplification of the interchange.

## Spillback

**Traffic → Spillback** highlights the road a driver could not enter because a queue occupied the receiving lane. At city scale, a dot marks the entry junction. Compare **Speed** with **Spillback** on a short street. One car at a red light can bring the average speed to zero and still leave room for incoming traffic. There can also be a long queue with no spillback readings if nobody tried to enter.

At an uncontrolled connection with only two open roads and the same number of lanes, a blocked entry means that one queue spans both sections. These queues appear in blue on the map and under **Across sections** in the inspector. These readings are excluded from citywide markers and the ranking. A lane transition at the same point is included since the number of lanes changes there. The labels reflect the current layout for the whole reporting period. When both directions have queues, a blocked junction or lane transition takes precedence over a queue spanning two sections.

In **Statistics → Spillback**, the eight directions with the most blocked readings at junctions or lane transitions are listed. Click the receiving road for the directional counts or the entry junction to inspect its approaches. In the inspector, **Exit full** describes a driver trying to leave the selected road. **Spillback at** describes drivers trying to enter it. The two counts can differ since they refer to opposite ends of the section.

Every ten seconds, a reading is recorded against the receiving direction if all of the following hold.

- The first vehicle in an incoming lane is within two metres of its stopping position and is waiting for space.
- The limiting vehicle is still on the intended receiving road.
- Both vehicles are travelling below 1.4 m/s.

A red signal or a lane obstruction alone does not count. Several drivers waiting to enter the same direction count once. A ten-second interval can miss shorter interruptions. A positive reading indicates that an entry was blocked at the sampling instant. It does not measure lost vehicle capacity per hour.

The map distinguishes one reading from repeated blocks. The darkest band requires two or more blocked readings and at least 10% of observed samples. The more severe direction sets the colour, with ties resolved by the larger fraction. These bands are display choices. Quiet periods contribute to the denominator. Old saves retain their existing road history, and spillback coverage starts when the simulation resumes.

The [sampler](../src/core/road-samples.ts) records at most six blocked entries per direction per minute. In a packed frame, negative words from −1 to −6 store this count and the existing green counts start at −256. In the [queue archive](../src/city/queue-history.ts), bits 22–24 of the directional header store the count. Bits 3–5 of the shared sample count store coverage, so older data has zero coverage. A direction opened during the minute has at most as many readings as its own sample count.

## Traffic timeline

Open **Timeline** on **Traffic** or **Volume**. Drag across the chart or focus it and press the arrow keys. **Home** and **End** select the first and last intervals. Switch between Traffic and Volume to compare queues with throughput during the same interval. The simulation can keep running. Live vehicles and signals are hidden until you leave the timeline with **Esc** or **Close**.

In the **Chicago · Friday** start at 18:30, press **Ctrl+F** and enter **Road 3282**. Open **Traffic → Timeline** and choose **Road peak**. Between 17:45 and 18:00 the eastbound queue on W Roosevelt Rd averaged 3.6 vehicles and occupied 5.4% of lane space. No westbound queue was recorded. **City peak** selects 18:15–18:30, when the mean across the city reached 407.4 queued vehicles. Each strip has its own vertical scale. Use the values on the right to compare queue sizes.

### Measurement and coverage

The [timeline](../src/ui/roads/timeline.ts) uses up to 96 quarter hours from the road history in the save. City and section totals include both directions. For each recorded minute, the queue is the mean number of vehicles under 1.4 m/s. Queue time in vehicle-minutes is the sum of these minute means. Divide by the number of recorded minutes for the interval mean. The map bands start at one, three and eight queued vehicles. These are display thresholds independent of road length and lane count.

On **Volume**, a trip across five sections contributes five exits. The map and ranking use exits per recorded minute. Peak buttons select the most recent interval with the highest mean, even when only part of that interval has been recorded. Check the minute count before comparing a partial interval with a full one. Grey shading across a chart marks an interval without readings. Quiet minutes count as zero.

Quarter hours are numbered from midnight on day one so that a reused storage slot cannot be mistaken for the previous day’s interval. If the selected interval expires, the oldest remaining one is selected. Only sections with retained history contribute to the city totals. Removing or splitting a road also removes its earlier contribution. A new section is averaged from its first recorded minute, and earlier city means include the streets that were in service at the time and still have records. Current lane space is used for directional storage. No previous road geometry or vehicle positions are stored in this history.

## Downstream queues

Open **Queues** on a road where a vehicle is waiting for space at the next junction. Hover over **Follow queue** to highlight the route to the last linked driver. The trace and its timestamp are held while the pointer rests on the link. The table lists the receiving roads in order, the lane used on each one and the constraint at the front. Right-click to centre the map at the last vehicle, or click to inspect its road. **Circular wait** indicates that the trace returned to a vehicle it had already visited.

For example, in the [Beijing test](../scripts/queue-trace.mjs), two vehicles were queued on Street 841 with about 8% of its lane space occupied. The first was waiting for room on Road 842. Nine linked drivers on that road led to another ten on Road 1399, where the first was stopped at a red signal. Widening Street 841 would add storage upstream of that signal.

A link to the vehicle ahead is [recorded at each step](../src/core/motion.ts) for drivers below 1.4 m/s. On the same lane, the gap must be within the two-metre standstill gap plus the driver’s time headway at 1.4 m/s, adjusted for rain. At a full exit, the link points to the tail of the chosen receiving lane. An obstruction may leave no vehicle to follow. A driver who has room to enter is no longer classified as waiting for storage solely because a vehicle farther ahead is stopped.

The [trace](../src/ui/roads/queue-trace.ts) ends when a link is missing, the leader reaches 1.4 m/s or the reported positions no longer agree with the link. It describes a live dependency and can change at the next step. Earlier saves have no links until the simulation advances, and historical counts retain their original classifications.

## Queue frequency

**Traffic → Frequency** gives the proportion of ten-second readings with a queue. At least one vehicle below 1.4 m/s is sufficient. For a two-way road, the direction queued more frequently determines the colour. The legend covers the whole network. Hover over a road to see the sample count for that direction.

Under **Queues**, each vehicle below the threshold is counted against the constraint on the first slow vehicle in its lane. For example, if five cars wait behind a red light while one waits at a blocked exit, the signal accounts for five of the six queued observations. The constraint is recorded when the queue is sampled. A driver may have been held by a signal initially and still be waiting for the car ahead to move after the light turns green.

## Signals

Select **Traffic → Signals** to distinguish frequent stops from [queues that remain after green](junctions.md#missed-greens). The fraction is the number of greens that left at least one member of the original queue behind the stop line divided by the number that began with a queue. A green open at the end of the period is excluded.

A grey section has no eligible records. Teal means the original queue always cleared, and amber means one miss. For two or more misses, orange means below 25% and red means at least 25%. These are display thresholds. The higher band determines the colour, with the higher fraction used to break a tie. At city scale, markers identify junctions with misses. The total in the legend covers all approaches across the city.

In **Statistics → Missed greens**, up to eight approaches are ranked by number of misses and then by fraction. Select a direction to inspect its signal or the road name to check for blocked exits. The reporting period is retained.

## Signal progression

Choose **Traffic → Progression** to compare the share of [arrivals on green](junctions.md#arrivals-on-green) with the share of available green time. Green time excludes clearance and is weighted by the number of detections under each timing plan. The overall percentages include small samples. An approach needs 30 detections to receive a colour on the map. This is a display threshold.

The difference in percentage points is rounded to one decimal place. A deficit of 10 points is orange and a deficit of 20 points is red. An excess of 10 points is teal. The lower difference determines the colour if both directions qualify. In **Statistics → Signal progression**, up to eight orange or red approaches are ranked by the number of detections times the deficit as a fraction. The bar opens the arrival plot if the approach still has a fixed signal.

In Chicago on Friday at 18:30, select **1h** and inspect W 18th St towards junction 3230. Only 11 of 377 detections projected to green. Compare the arrival peak with the green interval and check the opposite direction before moving the offset.

## Queues

Each lane is drawn from left to right in the direction of travel. Lane 1 is nearest the median. Vehicle positions are drawn to scale, with a minimum mark width so individual vehicles remain visible on long roads. Vehicles travelling below 1.4 m/s (about 5 km/h) are counted as queued.

Click a reason under **First in queue** to inspect the queued vehicle nearest the exit in that lane. This is the constraint recorded on its last simulation step. A vehicle marked **Following** may still be waiting for the vehicle ahead to accelerate after a green light. **Longest stop** links to the vehicle with the longest current uninterrupted stop below 0.4 m/s on that approach.

When an exit is full, click its road name and check the next junction. Extra green time at the first light may have little effect until traffic can leave the second one.

The live driveway list separates **Oldest**, the elapsed wait for the first request from that origin, from **Est.**, the [estimated wait](transit.md#driveway-delay-in-mode-choice) for a new driver using the same driveway. Other origins that share the driveway contribute to the estimate. A fallback at a junction has no driveway estimate.

## Queue ranking

In **Statistics**, approaches are ranked by the sum of the minute mean queues during the selected period. Each observation of a slow vehicle contributes ten vehicle-seconds. This is a sampled estimate of time spent below 1.4 m/s, so short queues between readings can be missed. The ranking includes both directions independently. Ten cars waiting for three minutes have the same weight as three waiting for ten.

Each row links to the road, its downstream junction and the corridor chart for that direction. The traces have a common vertical scale in vehicles. The highest bar represents the largest minute mean or, for periods over three hours, the largest quarter-hour mean. Missing readings have a shaded background. The current quarter can be incomplete.

## Turns and demand

**Turns** groups vehicles on the section by their next planned move. **Queue** counts the slow vehicles making that move. **Ahead** counts the queue in the direction they plan to join, sampled every ten seconds. **End** includes trips that finish at a driveway or at the end of the section.

### Origins and destinations

**Demand → Now** lists purposes and the four most frequent origins and destinations in each direction among vehicles on the section. **Pairs** and **From / To** cover vehicles that left it during the selected period. Each section exit counts once, even when a trip ends at a driveway or later fails to reach its destination. A vehicle travelling along three sections contributes one exit to each. A vehicle still waiting at the light contributes to **Now** until it leaves.

**Pairs** ranks the six most frequent combinations of origin and destination per direction. Choose an exit count to fit both places and the selected section on the map. The rest of the route cannot be recovered from these records. The selected pair stays visible when the period changes, even if the new count is zero. Choose **Back to road** to restore the previous view. In **From / To** the columns are ranked independently, so reading across a row can give a combination that never occurred.

When more than one class is present, choose a vehicle class. Select a purpose to narrow both directions further. For park and ride, the endpoints refer to the whole journey. Scheduled buses occupy road space and appear under **Modes** and **Turns**. Their passengers are counted separately in **Transit**.

Quiet minutes count towards coverage. An older save without trip pairs starts with the next full minute. At most 24 hours of records are available, and the period may be shorter if the 32 MiB limit on exit records is reached. Compare the reported minutes with **Modes** before subtracting scheduled buses from its totals.

For example, if most vehicles waiting to turn left are bound for the same school, inspect that destination and its other entrances. Under **Road travel patterns**, select **Planned use** to include approaching vehicles in the map overlay.

## Measurements

Vehicle counts, queues and mean speeds in the top table are based on the vehicles present when the inspector is refreshed. **Exits/min** counts departures from the section in the last completed minute, including trips that ended there. **Delay s** is the smoothed delay used in route choice. It is updated every ten seconds and can remain high after the queue clears.

**History** covers up to 24 simulated hours. At each minute boundary, the exit count and the six ten-second readings of queue size and speed are combined. A single reading at each minute boundary could repeatedly coincide with the same red phase of a 60 s signal. The citywide chart still uses the count at the minute boundary. A gap in the speed trace means the section was empty or no reading was available. At high simulation speeds, skipped samples are left blank.

Up to three hours are available at one-minute resolution. For longer periods, observations are grouped into quarter hours. Queue size and exits per minute are averaged over recorded minutes. The speed for each minute is weighted by the vehicle count, so an empty minute contributes no weight. A quarter hour that straddles the start of the requested period is omitted. The current quarter hour includes only the minutes recorded so far.

**Traffic** and **Volume** share a period with the selected road. Changing either control updates both while a historical period is selected. On a live map the road history can be set independently. Hover over a historical speed reading to compare exits, queue frequency and mean storage use. The two queue readings can refer to different directions, so each is labelled with its destination junction. Live speed is sampled every ten seconds and live volume counts exits in the last completed minute. For periods from 15 minutes to 24 hours, each minute mean speed is divided by the limit in effect at the end of that minute. The average is weighted by vehicles across both directions. For volume, the average exit rates of the two directions are added. A change of period affects road colours while vehicle positions remain live.

## Saved measurements

Road history is included in browser saves and exported cities. After loading an older city without road history, resume the simulation until the next minute to start collecting readings. A period longer than the available history includes only the recorded minutes. For example, if a checkpoint contains readings from 07:15 to noon, **24h** covers those four hours and 45 minutes.

The [road history](../src/city/road-history.ts) for each direction is matched to the signed road ID and the two junctions. When a section is split, earlier readings for the longer section are omitted. Changing a signal plan or lane count preserves measurements for the same endpoints, so you can compare the queues before and after an edit.

In the [archive](../src/city/road-archive.ts), one list of recorded minutes is shared across the network. Empty road samples take no space in the individual records, so a quiet minute contributes zero exits while a skipped minute contributes no sample. Each minute retains its final speed limit. If the vehicle class breakdown reaches its 32 MiB memory limit, the period on **Modes** is shortened to the available breakdown. The longer totals remain available in **History**.

[Road measurements](../src/core/road-samples.ts) are accumulated in the simulation worker. The pending minute is included in the simulation save. For a road opened partway through a minute, only the observed ten-second intervals contribute to vehicle-minutes. Queue size in the minute history is expressed in sixths of a vehicle. Older archives retain one observation per minute with the previous weight, without inferred reasons or frequency.

The [frequency and constraint history](../src/city/queue-history.ts) has a 24 MiB budget for the packed arrays. Each recorded minute has a shared sample count. Separate entries are needed only for queues and directions that opened mid-minute. Oldest minutes are discarded first when space runs out. Check the sample count under **Queues** before comparing different periods.

## Modes and directions

On a road, each column of **Modes** represents one direction. The first table counts vehicles present now. In the second table, a vehicle is counted when it leaves the section, including at a driveway. One scheduled bus counts as one vehicle. A trip by car to or from station parking counts as park and ride. The measured period is printed above the exit totals since new directions can have fewer observations.

In a district, the unit is a journey. **Now** includes pending road requests, active vehicles, walks, platform queues and passengers in transit. A scheduled bus and a car driving a passenger to or from a station are omitted from the vehicle count here because the passengers are counted separately. A trip with several transit modes or a parking leg is counted as mixed. A transfer between two metro lines counts as metro, and walking to a station is included in the transit trip. **Walk only** includes journeys made entirely on foot.

For each completed journey, a departure is counted at the source and an arrival at the destination in the minute of completion, after any final walk. A trip that is still underway or fails to arrive contributes to neither historical total. At a gateway, **Into city** counts journeys starting there and **Out of city** counts journeys ending there. A through journey contributes to both gateways. Synthetic regional benchmark trips are excluded from district figures.

## Vehicles waiting to enter

Inspect a district to see the number of vehicles waiting for space to enter the road network. These vehicles are absent from the on-road queue until a gap becomes available. The exit table groups requests by directed frontage or access junction. Choose a road to check its receiving lane or choose the downstream junction to inspect the movement rules. The requested frontage is retained even if a junction must be used instead.

**Oldest** gives the longest current wait at that exit. **Lost at entry · all time** is the cumulative number of ordinary road requests from the district that exceeded the 15-minute admission limit. Scheduled vehicles and drives to stations are accounted for in public transport statistics. In older saves without origin totals, the district count begins at zero on first load.

### Entry history

In **Statistics → Road entry**, trip origins are ranked by vehicle-minutes spent waiting to enter. Choose an origin to inspect the requested directions. A direction refers to one side of a road section and can serve several driveways. Follow the direction to **Road → Queues** for the origins that requested either side of that section. The period is retained when following these links.

The unit is a vehicle request. Drives to and from station parking are included and attributed to the origin of the whole journey. Scheduled buses and synthetic regional benchmark trips are excluded. The road refers to the requested entrance even if another junction was used. After a split, the earlier requests remain under **Former section** in the district.

| Measure | Observation |
| --- | --- |
| Veh·min | Every two seconds, the number still waiting is multiplied by two seconds. The sum over the period is divided by 60. |
| Peak waiting | Highest simultaneous queue at the selected origin, on the section or in the city. Ties use the first observation. |
| Entered | Requests admitted in the period, regardless of when the trip started or ended. |
| Mean s | Full wait for those admitted, including zero for immediate entry. |
| Timeout | Requests abandoned after waiting more than 15 minutes. |
| No access / No route | Missing street connections and unsuccessful route searches, respectively. Neither is a timeout. |

The open minute is excluded until the next minute boundary. For a save without entry history, coverage begins on load. The [stadium comparison](chicago-day.md#entry-outcomes) gives an example of a queue that cleared after hundreds of requests timed out.
