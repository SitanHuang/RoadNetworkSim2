# Road inspection

Press **T** and click a road name under **Queues by approach**. The direction in the road inspector is the compass bearing between the two ends of the selected section, followed by the downstream junction number. Click the number to inspect that junction. Press **Backspace** to return to the road.

## Queues

Each lane is drawn from left to right in the direction of travel. Lane 1 is nearest the median. Vehicle positions are drawn to scale, with a minimum mark width so individual vehicles remain visible on long roads. Vehicles travelling below 1.4 m/s (about 5 km/h) are counted as queued.

Click a reason under **First in queue** to inspect the queued vehicle nearest the exit in that lane. This is the constraint recorded on its last simulation step. A vehicle marked **Following** may still be waiting for the vehicle ahead to accelerate after a green light. **Longest stop** links to the vehicle with the longest current uninterrupted stop below 0.4 m/s on that approach.

When an exit is full, click its road name and check the next junction. Extra green time at the first light may have little effect until traffic can leave the second one.

## Turns and demand

**Turns** groups vehicles on the section by their next planned move. **Queue** counts the slow vehicles making that move. **Ahead** counts the queue in the direction they plan to join, sampled every ten seconds. **End** includes trips that finish at a driveway or at the end of the section.

**Demand** groups current trips by purpose and lists up to four origins and four destinations in each direction. Click a district or gateway to locate it. Scheduled buses occupy road space and appear in the queue and turn counts. Their passengers are counted separately in **Transit**.

For example, if most vehicles waiting to turn left are bound for the same school, inspect that destination and its other entrances. Under **Road travel patterns**, select **Planned use** to include approaching vehicles in the map overlay.

## Measurements

Vehicle counts, queues and mean speeds in the top table are based on the vehicles present when the inspector is refreshed. **Exits/min** counts departures from the section in the last completed minute, including trips that ended there. **Delay s** is the smoothed delay used in route choice. It is updated every ten seconds and can remain high after the queue clears.

**History** covers up to 24 simulated hours since the city was opened. At each minute boundary, the last minute's exit count and a sample of queue size and mean speed are recorded. A gap in the speed trace means the section was empty or no reading was available. At high simulation speeds, skipped samples are left blank.

Up to three hours are available at one-minute resolution. For longer periods, observations are grouped into quarter hours. Queue size and exits per minute are averaged over recorded minutes. The speed for each minute is weighted by the vehicle count, so an empty minute contributes no weight. A quarter hour that straddles the start of the requested period is omitted. The current quarter hour includes only the minutes recorded so far.

**Traffic** and **Volume** share a period in the map legend. Live speed is sampled every ten seconds and live volume counts exits in the last completed minute. For periods from 15 minutes to 24 hours, each speed observation is divided by the limit in effect at the time. The average is weighted by vehicles across both directions. For volume, the average exit rates of the two directions are added. A change of period affects road colours while vehicle positions remain live.

History is kept in memory until the city is reopened. When a section is split, earlier readings for the longer section are omitted. Changing the signal plan or lane count preserves the readings for the same endpoints, so you can compare the queues before and after an edit.

## Modes and directions

On a road, each column of **Modes** represents one direction. The first table counts vehicles present now. In the second table, a vehicle is counted when it leaves the section, including at a driveway. One scheduled bus counts as one vehicle. A car headed for a station is classified as park and ride. The measured period is printed above the exit totals since new directions can have fewer observations.

In a district, the unit is a journey. **Now** includes pending road requests, active vehicles, walks, platform queues and passengers in transit. A scheduled bus and a car driving a passenger to a station are omitted from the vehicle count here because the passengers are counted separately. A trip with several transit modes or a parking leg is counted as mixed. A transfer between two metro lines counts as metro, and walking to a station is included in the transit trip. **Walk only** includes journeys made entirely on foot.

For each completed journey, a departure is counted at the source and an arrival at the destination in the minute of completion, after any final walk. A trip that is still underway or fails to arrive contributes to neither historical total. At a gateway, **Into city** counts journeys starting there and **Out of city** counts journeys ending there. A through journey contributes to both gateways. Synthetic regional benchmark trips are excluded from district figures.

## Vehicles waiting to enter

Inspect a district to see the number of vehicles waiting for space to enter the road network. These vehicles are absent from the on-road queue until a gap becomes available. The exit table groups requests by directed frontage or access junction. Choose a road to check its receiving lane or choose the downstream junction to inspect the movement rules. The requested frontage is retained even if a junction must be used instead.

**Oldest** gives the longest current wait at that exit. **Lost at entry · all time** is the cumulative number of ordinary road requests from the district that exceeded the 15-minute admission limit. Scheduled vehicles and drives to stations are accounted for in public transport statistics. In older saves without origin totals, the district count begins at zero on first load.
