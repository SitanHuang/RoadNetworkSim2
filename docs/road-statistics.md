# Road inspection

Press **T** and click a road name under **Queues by approach**. The direction in the road inspector is the compass bearing between the two ends of the selected section, followed by the downstream junction number. Click the number to inspect that junction. Press **Backspace** to return to the road.

## Queues

Each lane is drawn from left to right in the direction of travel. Lane 1 is nearest the median. Vehicle positions are drawn to scale, with a minimum mark width so individual vehicles remain visible on long roads. Vehicles travelling below 1.4 m/s (about 5 km/h) are counted as queued.

Click a reason under **First in queue** to inspect the queued vehicle nearest the exit in that lane. This is the constraint recorded on its last simulation step. A vehicle marked **Following** may still be waiting for the vehicle ahead to accelerate after a green light. **Longest stop** links to the vehicle with the longest current uninterrupted stop below 0.4 m/s on that approach.

When an exit is full, click its road name and check the next junction. Extra green time at the first light may have little effect until traffic can leave the second one.

## Turns and demand

**Turns** groups vehicles on the section by their next planned move. **Queue** counts the slow vehicles making that move. **Ahead** counts the queue in the direction they plan to join, sampled every ten seconds. **End** includes trips that finish at a driveway or at the end of the section.

**Demand** groups current trips by purpose and lists up to four origins and four destinations in each direction. Click a district or gateway to locate it. Scheduled buses occupy road space and appear in the queue and turn counts. Their passengers are counted separately in **Transit**.

For example, if most vehicles waiting to turn left are bound for the same school, inspect that destination and its other entrances. Under **Travel patterns**, select **Planned use** to include approaching vehicles in the map overlay.

## Measurements

Vehicle counts, queues and mean speeds in the top table are based on the vehicles present when the inspector is refreshed. **Exits/min** counts departures from the section in the last completed minute, including trips that ended there. **+ s** is the smoothed delay used in route choice. It is updated every ten seconds and can remain high after the queue clears.

**History** holds the latest 30 minutes since the city was opened. At each minute boundary, the last minute's exit count and a sample of queue size and mean speed are recorded. A gap in the speed trace means the section was empty or no reading was available. At high simulation speeds, skipped samples are left blank.

History is kept in memory until the city is reopened. When a section is split, earlier readings for the longer section are omitted. Changing the signal plan or lane count preserves the readings for the same endpoints, so you can compare the queues before and after an edit.
