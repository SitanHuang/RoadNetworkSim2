# One day in the Chicago starter

The [Chicago starter](presets.md#chicago-streets-and-water) was run for 24 hours from Friday 07:15, half an hour before play begins. The scenario has seven rail services, 91 districts, 2,975 road sections and a trip multiplier of 0.7. Growth, walking, station parking, the event calendar and crashes were enabled. The figures are from one day of synthetic demand at revision `9567fbd`, with seed 7331.

## Peak traffic and clearance

The table below is retained for comparison with the earlier model. The three saves under **City files → Chicago · Friday** were regenerated with seed 7331 after changes to district access, signal costs, link delay, office commutes, bridge ramps, driveway queues and stadium visits. The revised saves include per-road measurements, completed journeys, passenger origins, service timing, road trip durations and development from 07:15. In this run 404 vehicles were on the road at noon, 2,331 at 18:30 and 508 at 20:45. **Starter network** generates a new morning with a different seed.

In the earlier run at revision `9567fbd`, there were 2,535 vehicles on the roads at 18:47. By 20:45 there were 491 and no vehicles waiting to enter. When the crowds left the stadiums, the entry queue grew to 571 vehicles at 21:32. The queue had cleared by 22:15, partly because requests expire after a 15-minute wait. The table separates these waiting vehicles from those stopped on a road. Hours continue past midnight, so 26:00 means 02:00 on Saturday.

| Time  | Vehicles | Stopped | Awaiting entry | Mean km/h | Trains | Aboard | At platform | Walking only |
| ----- | -------: | ------: | -------------: | --------: | -----: | -----: | ----------: | -----------: |
| 07:45 |    1,427 |     185 |              0 |     54.89 |     48 |    209 |          73 |          103 |
| 08:30 |    1,576 |     208 |              0 |     53.92 |     48 |    248 |         116 |          121 |
| 12:00 |      411 |      54 |              0 |     60.31 |     48 |     35 |          19 |           20 |
| 17:45 |    1,918 |     314 |              0 |     50.45 |     52 |     67 |          28 |          140 |
| 18:30 |    2,453 |     487 |              0 |     44.65 |     50 |    116 |          72 |          184 |
| 19:00 |    2,463 |     419 |              0 |     45.48 |     46 |    165 |          85 |          228 |
| 20:45 |      491 |      63 |              0 |     57.08 |     52 |      4 |           3 |           33 |
| 21:30 |    1,578 |     404 |            551 |     35.80 |     50 |     34 |          24 |          118 |
| 21:45 |    1,872 |     457 |            305 |     35.35 |     52 |     81 |          38 |          185 |
| 22:15 |    1,091 |     196 |              0 |     41.10 |     50 |     68 |          17 |          134 |
| 22:30 |      443 |      47 |              0 |     50.78 |     48 |     24 |           4 |           54 |
| 26:00 |       80 |       7 |              0 |     61.94 |     22 |      5 |           2 |            2 |
| 31:15 |    1,315 |     141 |              0 |     56.35 |     52 |    145 |          63 |           70 |

For the [Soldier Field experiment](../scripts/chicago-match.mjs), start at 20:45 and watch Museum Campus Drive where it meets East 18th Street and South Indiana Avenue. Try widening the road or adding a shuttle to Roosevelt. Compare trips completed and the number still waiting at the venue, since queues on the road alone omit people who cannot leave.

### Stadium departures with driveway queues

All three plans start at 20:45 with [1,546 spectators](calendar.md#recorded-visits) at Soldier Field. Of these, 1,438 arrived by private car, 50 took a taxi and 58 walked. The plan was for 1,506 visitors. The same spectators request a trip home in every run. Private drivers return to the driveway or gate where they parked. Under **Events → Soldier Field → Parked at venue**, 459 cars face junction 4369 on the northbound section of Museum Campus Drive and 454 face junction 4371 on the southbound section. Another 524 cars are on adjoining sections and one is at a junction gate.

| Plan at 20:45 | Spectators home by 22:30 | Direct road arrivals from venue | Failed road trips | Still driving | Citywide road arrivals |
| --- | ---: | ---: | ---: | ---: | ---: |
| No change | 837 | 951 | 712 | 51 | 7,543 |
| Two lanes per direction on Museum Campus Drive | 1,104 | 1,232 | 433 | 48 | 7,869 |
| Four-minute shuttle to Roosevelt | 844 | 956 | 714 | 40 | 7,441 |

The first column of counts covers every mode for the match alone. For example, in the first run 44 spectators were still travelling and 665 had failed to get home by 22:30. The venue road columns include ordinary trips requested since 20:45 and exclude station parking legs and scheduled buses. Citywide arrivals can include journeys already underway at 20:45.

There were 25 boardings on the new shuttle. By 20:45 most spectators already had cars at the venue. A shuttle added at this point can serve other passengers but private drivers still have to take their cars home.

### Earlier shuttle service

Run `node --experimental-strip-types scripts/chicago-match.mjs --early` to add the same service at noon. The planned attendance rose to 2,059 because transit access was available before the arrival period began. Of 2,018 recorded visitors, 208 took transit and another 47 drove to a station. There were still 1,642 private drivers at the venue, compared with 1,438 in the original run. The shuttle had 387 boardings before 20:45 and 265 more by 22:30. Boardings include other passengers.

By 22:30, 1,123 spectators had reached home. The entry queue peaked at 675 vehicles and there were 895 entry timeouts. Better service brought more people to the match, so this run cannot isolate the effect of the bus on a fixed crowd. Random choices also diverge between runs.

From 20:45 to 22:30, the shuttle was part of the best transit itinerary for 275 trips with a driving alternative. For 117 of these, the [estimated driveway wait](transit.md) averaged 6 min 29 s. This estimate applies to the driving alternative even when the traveller chose transit. The other 158 trips had no estimated wait.

### Entry outcomes

In the same runs, all the failed road trips from the venue exceeded the entry wait limit. The **Road entry** report includes drives to and from station parking. Its counts below cover 20:45 to 22:30. In all three plans, requests for Museum Campus Drive towards junction 4371 accounted for the most time waiting. The peak was measured across all entrances at the same instant.

| Plan | Vehicles admitted | Timeouts | Timeouts towards 4371 | Peak waiting | Vehicle-minutes waiting |
| --- | ---: | ---: | ---: | ---: | ---: |
| No change | 1,003 | 712 | 351 | 571 | 14,129 |
| Two lanes per direction | 1,282 | 433 | 235 | 392 | 9,632 |
| Four-minute shuttle | 996 | 714 | 356 | 545 | 13,971 |

No requests were rejected for missing access or an unavailable route. At 22:30 the entry queue was empty in all three plans. Choose **Statistics → 3h** at 22:30 and select **Soldier Field** under **Road entry** to find the peak of 571 at 21:33 in the first run. This window also includes the 75 minutes before the checkpoint.

### Departure patterns at Soldier Field

Run `node --experimental-strip-types scripts/chicago-match.mjs --departures` to compare the three [departure patterns](calendar.md#stadium-departures) from 20:45 to 23:45. Even the last group in the longest programme has an hour after its final scheduled departure before observations end. The road layout and transit services stay the same.

| Groups | Mean extra stay | Planned peak per hour | Last scheduled starts | Peak waiting | Timeouts | Vehicle-minutes waiting | Spectators home by 23:45 |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 0 min | 3,177 | 22:05 | 571 | 712 | 14,129 | 881 |
| 2 | 10 min | 2,394 | 22:25 | 363 | 575 | 11,787 | 998 |
| 3 | 20 min | 1,647 | 22:45 | 233 | 476 | 10,634 | 1,088 |

The waiting figures cover all road requests from the venue, including station parking legs. Each row describes one run. With three groups, 207 more spectators got home by 23:45 than with the standard pattern. They spent an extra 20 minutes on average at the venue before requesting a trip. That time is excluded from the queue totals.

The three-group peak of 1,647 starts per hour is about 99% of estimated access. The 476 timeouts illustrate a limitation of the forecast. Nearby lanes are counted together even when a particular driveway has no gap for an entering vehicle.

## Junction and event changes

At revision `ffe0b90`, all four arms of a skew crossing could receive the same green. In [the revised control](../src/core/routes.ts), opposite arms are paired in clockwise order at four-arm signals. A [following driver](../src/core/motion.ts) can now enter behind a moving leader from the same lane when enough room is expected on the far side. Conflicting movements are held while the platoon crosses.

The earlier model also recalculated expected match attendance as access and occupancy changed. At revision `9567fbd`, [expected attendance](../src/events/calendar.ts) is fixed when arrivals begin. A new road or shuttle can therefore help the crowd leave without increasing the number of spectators expected to depart.

| Measure                                            | Earlier model | Revised model |
| -------------------------------------------------- | ------------: | ------------: |
| Peak vehicles on roads                             |         2,910 |         2,535 |
| Peak stopped vehicles                              |           887 |           513 |
| Peak vehicles awaiting entry                       |           622 |           571 |
| Vehicles stopped at 19:30                          |           622 |           180 |
| 90th percentile road journey, arrivals 19:45–20:00 |     45.93 min |     22.53 min |
| Road losses from waiting to enter                  |           946 |           764 |
| Road losses from standstill                        |            22 |             8 |

The two revisions started with the same random seeds. Once traffic diverges, route and mode choices, the sequence of random draws and crash exposure can also differ. The separate effects of signal phasing, platoon movement and match attendance cannot be inferred from this comparison. For a road edit with matched departures, use [Compare plans](comparison.md).

## Journeys

| Mode  | Started | Arrived | Lost | In progress at 31:15 |
| ----- | ------: | ------: | ---: | -------------------: |
| Road  |  79,879 |  77,838 |  772 |                1,269 |
| Rail  |   8,466 |   8,081 |   10 |                  375 |
| Walk  |   3,658 |   3,588 |    0 |                   70 |
| Total |  92,003 |  89,507 |  782 |                1,714 |

Completed road journeys averaged 14.98 minutes and the 90th percentile was 22.44 minutes. Of the road journeys lost, 764 exceeded the 15-minute limit for entering a road and eight exceeded the 10-minute standstill limit. All eight standstill losses occurred on I-290. Two crashes occurred during the day.

The I-290 approach to the Kennedy and Dan Ryan expressways accumulated 5,690 stopped vehicle-minutes. The approach to East 18th Street on Museum Campus Drive accumulated 3,269. The busiest section by volume was on the Kennedy Expressway, with 9,704 exits on directed edge −4428.

At revision `9567fbd` the share of journeys by rail fell from 16.9% between 07:45 and 08:45 to 6.6% between 16:45 and 17:45. In that version, parking costs applied at the destination and the return trip was generated independently.

## Office returns

Starting with `8e3811d`, a [trip home from the office](commutes.md) can be matched with one completed arrival from the same housing district. In that revision at 18:30 there were 6,346 requests to go home and 5,608 matches. Of those matched travellers, 3,263 had driven to work, 121 had taken a taxi, 433 had walked, 1,402 had walked to transit and 389 had driven to a station. The counts describe the outward trip. Some return journeys were still in progress.

| Measure                              | Independent trips at `359d8b9` | Matched office returns |
| ------------------------------------ | -----------------------------: | ---------------------: |
| Transit starts, 07:45–08:45          |                          1,236 |                  1,236 |
| Transit starts, 16:45–17:45          |                            520 |                  1,025 |
| Transit share of starts, 16:45–17:45 |                           6.2% |                  12.3% |
| Passengers on trains at 18:30        |                             95 |                    189 |
| Vehicles on roads at 18:30           |                          2,527 |                  2,277 |

Both runs used seed 7331. The workplace parking cost also changed for unmatched returns, and the sequence of random draws diverged after the first matches. These shares describe the scenario and have not been calibrated against Chicago traffic counts.

## Rail service at revision `9567fbd`

Of 8,466 rail journeys, 2,338 began with a drive to a station. The 9,242 boardings included 978 transfers. Completed journeys averaged 24.98 minutes, of which 3.45 minutes were spent on platforms. At 08:38 there were 314 passengers on trains. No boarding was denied for lack of space. Even the largest observed load on each line was under 10% of train capacity, so the [service experiments](chicago.md#experiments) are more likely to reveal changes in waiting time than crowding.

| Line       | Boardings | Most aboard one train | Capacity | Mean wait per boarding (min) |
| ---------- | --------: | --------------------: | -------: | ---------------------------: |
| Red        |     3,504 |                    45 |      520 |                         2.53 |
| Blue       |     1,776 |                    33 |      520 |                         3.01 |
| Green      |     1,340 |                    19 |      400 |                         4.02 |
| Brown      |       990 |                    31 |      440 |                         3.73 |
| Pink       |       428 |                    22 |      320 |                         4.52 |
| Orange     |       476 |                    19 |      400 |                         3.98 |
| Loop Local |       728 |                    11 |      290 |                         1.91 |

## Runtime

On an Intel Core Ultra 9 275HX with Node.js 22.23.1, setup took 0.43 seconds and the first 30 simulated minutes took 7.86 seconds. The full day took 309.42 seconds after setup, about 279 times real time. The slowest 15-minute interval ran at 94.6 times real time. The 95th percentile time to advance a simulated minute was 565 ms, and peak sampled JavaScript heap use was 331 MB.

Other work shared the CPU during measurement, so wall times cannot be used to rank the revisions. The full run includes simulation, reporting and writing the three compressed checkpoints in Node. The per-minute timings cover only the simulation steps. Browser rendering, worker messages and input latency are outside the measurement.

## Reproduction

From the repository root, run the full day or the first half hour. To reproduce the traffic counts, use the simulation at revision `9567fbd`.

```sh
node --experimental-strip-types scripts/chicago-day.mjs 24 7331 > chicago-day.jsonl
node --experimental-strip-types scripts/chicago-day.mjs 0.5 7331
```

The first two arguments are hours and seed, with defaults of 24 and 7331. The duration is rounded to whole minutes. Both random streams are initialised through a simulation save and restore before the first step. The first exposure threshold is drawn from the incident stream.

In builds with Friday checkpoints, an optional third argument names an existing directory for those files. The files are written when the simulation reaches 12:00, 18:30 and 20:45. A run of 13.5 hours reaches all three. Use a separate directory to avoid replacing the bundled saves in `src/presets`.

```sh
mkdir -p /tmp/chicago-checkpoints
node --experimental-strip-types scripts/chicago-day.mjs 13.5 7331 /tmp/chicago-checkpoints
```

The Friday starts retain the historical queues available at revision `c3f4c0f`. To reproduce them, use that revision. Play resumes with the current driving rules. Individual vehicle counts for [initial queues](junctions.md#initial-queues) begin on resumption.

Each start consists of a compressed simulation save and the road demand recorded up to that time. The morning records are shared across all three starts. For example, `chicago-rush.json.gz` is loaded with `chicago-demand-noon.json.gz` and `chicago-demand-rush.json.gz`. When regenerating the presets, copy all six files from the same run. **City files → Export JSON** includes the available records in a single portable file.

To check the evening records, open the 18:30 start and search for **W 18th St · exit**. Under **Demand → Pairs → 15m**, the 97 exits from 18:15 to 18:30 comprise 92 private cars, four taxis and one truck. Of these exits, 61 were for events. Select the count of four beside Lincoln Park and Soldier Field to locate both districts and the ramp. The [offline browser test](../scripts/demand-play.mjs) repeats this inspection after a save and reload.

One JSON object is written per line. After the initial settings, an interval record is written every 15 simulated minutes and at the end of a shorter interval. The final records give run totals and one row per line.

## Measures

- **Journeys.** `road`, `transit` and `walk` count starts during the interval. A drive to or from a station is included once under transit. The additional `parkRide` count identifies this subset. Each transfer adds a boarding. Completed transit trips include the final walk or drive. Journey times are grouped by arrival time and are measured from the trip request.
- **Vehicles.** `cars` counts vehicles on the road at the end of the interval, including those driving to or from a station. `stopped` counts vehicles moving at less than 1.4 m/s. The speed is the vehicle mean in km/h. `pending` counts vehicles still waiting to enter a road.
- **Passengers.** `onboard` counts people on trains and `waiting` counts those at a platform. The wider `riders` count includes passengers driving to or from a station and walking to, from or between trains. `walking` counts people making their whole trip on foot.
- **Sampling.** Peak road and passenger counts are taken from minute boundaries. Train loads by line are measured at each departure. For each road direction `mostExits` ranks vehicles leaving a section and `mostStopped` ranks the sum of minute samples of stopped vehicles. A single trip can pass through many sections.

## West North Avenue entrance

In the 18:30 save from `8e3811d`, the ramp at West North Avenue ended in lane 3 of the Kennedy Expressway. The approach angle on the map put the ramp across the opposing lanes. Under the clockwise conflict test, a driver entering lane 3 could be held by through traffic in any of the six lanes. Under the [bridge ramp rule](junctions.md), only through traffic in lane 3 competes with that merge. The driver must still wait for space in that lane.

| Ten minutes from the same 18:30 save                      | Earlier conflict test | Bridge ramp rule |
| --------------------------------------------------------- | --------------------: | ---------------: |
| Seconds with the lead vehicle stopped by another movement |                 178.0 |             41.2 |
| Vehicle-minutes below 1.4 m/s                             |                 24.09 |             5.13 |
| Largest queue in vehicles                                 |                     8 |                4 |
| Vehicles leaving the ramp                                 |                    52 |               58 |

To repeat the comparison, export the starting state with `git show 8e3811d:src/presets/chicago-rush.json.gz > /tmp/north.json.gz`. Run `node --experimental-strip-types scripts/merge-study.mjs /tmp/north.json.gz` with each version of the simulation. Keep the measurement script from this revision in both runs. Each simulation step is counted, so a short stop can appear here even if it falls between ten-second readings. Other interchanges also follow the revised rule, so downstream demand can differ.

## Spillback

In the **18:30** start, select **Traffic → Spillback → 15m**. Four directions had at least one [blocked entry](road-statistics.md#spillback) from 18:15 to 18:30. Only one of them had a single lane. At the W North Ave exit, section 4410, entry was blocked in 14 of 90 readings. Of the 20 blocked readings in the preceding hour, 14 fell in the final 15 minutes.

During the ten minutes after 18:30 at revision `c3f4c0f`, entry to the W Roosevelt Rd ramp, section 4435, was blocked in one [reading](../scripts/street-study.mjs). During those ten minutes, 2,393 occupied readings on single-lane sections were below 20% of the speed limit. Low speeds alone give little evidence that a queue is blocking another road.

## Single-lane approaches

Run `node --experimental-strip-types scripts/street-study.mjs` from the repository root to resume the 18:30 save for ten minutes. The 1,325 open sections with one lane per direction include one-way ramps. At each of 60 ten-second samples, both directions are combined for speed, and the higher directional share is used for queue storage.

With the [revised crossing rules](junctions.md#discharge-across-wide-junctions), speed was below 20% of the limit in 2,285 of 11,388 occupied readings. Only one vehicle was present in 1,844 of the slow readings. Queues exceeded 40% of storage in 13 readings. No single-lane road was below 20% of its limit in half the samples, and there were no blocked entries during these ten minutes.

At revision `c3f4c0f`, in the 18:30 save with [driveway queues](model.md#driveway-queues), 2,393 of 11,553 occupied readings were below 20% of the speed limit. Only one vehicle was present in 1,905 of those slow readings. In 21 readings the queue exceeded 40% of directional storage. Only the West 18th Street exit, section 4440, ran below 20% of the limit in at least half the samples. Its queue peaked at 18 vehicles.

For the 15 minutes ending at 18:30, 30 single-lane sections had at least three vehicle observations and a mean speed below 20% of the limit. On 24 of these, queues were in the lowest bands on both [queue maps](road-statistics.md#speed-queue-storage-and-flow), so only six sections appeared in full red. For example, West Washington Street (section 564) averaged 19% of the limit over seven vehicle observations. Two vehicles left the section. There was a queue in five of the 90 readings towards junction 563 and it occupied 0.3% of storage on average.

At revision `9b08cae`, the mean speed fell below 20% of the limit in 2,199 of 11,037 occupied readings. In 1,766 of these slow readings only one vehicle was present. The estimated queue exceeded 40% of directional storage in 15 readings. No single-lane section was below 20% of its limit for half the samples.

For the 15 minutes ending at 18:30 in that earlier save, 36 single-lane sections had a mean speed below 20% of the limit. On 28 of those sections even the more frequently queued direction had a queue in fewer than 10% of the readings. At the West North Avenue entrance, there was a queue in 29 of 90 readings. Compare **Traffic → Speed** with **Frequency** over the same period.

At revision `8e3811d` there were 10,752 occupied section readings. Of the 2,274 below 20% of the limit, 1,741 came from a single vehicle. There were 28 readings with estimated queues above 40% of directional storage. The West North Avenue entrance was the only ramp below 20% of the limit for at least half of the samples. Its queue reached seven vehicles.

At revision `359d8b9`, of 12,143 occupied section readings, 2,618 had a mean speed below 20% of the posted limit. A single vehicle accounted for 1,880 of those readings. Only 50 readings across all the sections had estimated queues above 40% of directional storage. Three ramps had low speeds for at least half of the ten minutes. The West 18th Street exit had up to 29 queued vehicles. These are repeated samples of a synthetic Friday, so one long wait may contribute to several readings.

To compare delay estimation on the same starting traffic, export the previous checkpoint with `git show 013c192:src/presets/chicago-rush.json.gz > /tmp/friday.gz` and pass the filename to the script. In that earlier run, 2,544 of 3,179 single-vehicle slow readings coincided with a delay estimate above 45 seconds in at least one direction. At revision `359d8b9`, 32 of 2,646 did. Subsequent trips diverge as the city develops and drivers choose different routes.

## Queues remaining after green

The Friday starts include the [missed green counts](junctions.md#missed-greens) for each signal approach. During the hour before 18:30 on W Roosevelt Rd towards junction 3275, the queue remained after 22 of 32 greens that began with a queue. In the opposite approach to that junction the count was 13 of 41. Both arms use the same green. A change in the split affects the cross street too.

| Scenario | Period | Misses on all approaches | Misses on single-lane approaches | Single-lane approaches with at least two misses |
| --- | --- | ---: | ---: | ---: |
| Chicago Friday | 11:45–12:00 | 0 of 1,409 | 0 of 245 | 0 |
| Chicago Friday | 18:15–18:30 | 15 of 7,717 | 4 of 1,635 | 1 |
| Chicago Friday | 17:30–18:30 | 46 of 26,973 | 5 of 5,587 | 1 |
| Chicago Urban | 07:15–08:15 | 312 of 39,192 | 80 of 9,452 | 11 |
| Beijing Urban | 07:15–08:15 | 138 of 5,594 | 112 of 3,171 | 8 |
| Beijing Inner city | 07:15–08:15 | 1,846 of 15,063 | 647 of 5,149 | 26 |

Each denominator counts completed greens that began with a queue, separately for each incoming direction. The single-lane column includes ramps. The three morning runs at revision `c3f4c0f` use seed 7331 with new crashes disabled. The table describes the simulated networks. No field counts were used to calibrate the signal timings.

```sh
node --experimental-strip-types scripts/green-study.mjs src/presets/chicago-noon.json.gz
node --experimental-strip-types scripts/green-study.mjs src/presets/chicago-rush.json.gz
node --experimental-strip-types scripts/green-study.mjs chicago-urban
node --experimental-strip-types scripts/green-study.mjs beijing-urban
node --experimental-strip-types scripts/green-study.mjs beijing-inner
```

### Speed and blocked entry

At revision `c3f4c0f`, the [same study](../scripts/green-study.mjs) also counted solid red sections with one lane per direction, including one-way ramps. Speed is below 20% of the limit and the [sparse traffic filter](road-statistics.md#speed-queue-storage-and-flow) has been applied. Each section counts once. The last three columns can overlap.

| Scenario | Period | Solid red | Red signal was the leading constraint | At least one missed green | Queue blocked entry at least once |
| --- | --- | ---: | ---: | ---: | ---: |
| Chicago Friday | 18:15–18:30 | 6 | 6 | 1 | 1 |
| Chicago Urban | 08:00–08:15 | 7 | 6 | 2 | 2 |
| Beijing Urban | 08:00–08:15 | 24 | 8 | 5 | 11 |
| Beijing Inner city | 08:00–08:15 | 47 | 17 | 14 | 23 |

The leading constraint is the most frequent reason for waiting at the head of a lane, weighted by the number of queued vehicles in both directions. The last column includes queues across uninterrupted section boundaries. In the Chicago Friday start, S Wood St (3107) averaged 15% of the limit, but the initial queue cleared on all seven greens that began with a queue. The W North Ave exit (4410) averaged 13% and missed two of ten greens. Entry was blocked in 14 of 90 readings.

In Beijing Inner city, the 阜成门桥 exit (2396) missed all 15 greens that began with a queue. The queue blocked entry in 59 of 90 readings. At 复兴门桥 (2404), the corresponding counts were 15 of 15 and 52 of 90. These ramps are useful starting points for testing junction changes on the [Second Ring Road](beijing.md).

### Morning peaks with moving platoons

The three morning runs were repeated with the [revised crossing rules](junctions.md#discharge-across-wide-junctions). The first two columns of counts cover 07:15–08:15. The last three cover 08:00–08:15 and include only open sections with one lane per direction.

| Scenario | Misses on all approaches | Misses on single-lane approaches | Solid red | Red with a miss | Red with a blocked entry |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chicago Urban | 257 of 39,271 | 65 of 9,391 | 9 | 1 | 1 |
| Beijing Urban | 76 of 5,506 | 58 of 3,136 | 22 | 4 | 7 |
| Beijing Inner city | 1,715 of 14,819 | 462 of 5,039 | 21 | 7 | 11 |

The number of slow sections increased in Chicago even though fewer queues remained after green. In Beijing Inner city the number of solid red sections fell from 47 to 21. These runs began at 07:15, so the traffic present at 08:00 differed between runs. The [exit ramp study](beijing.md#exit-ramp-discharge) compares the two sets of rules from the same 08:00 queues.

## Eastbound I-290 at the Kennedy Expressway

In the Chicago Friday 18:30 save, select **Statistics → 15m** and look under **Opposing speeds**. On road 4516, eastbound traffic averaged 7.3% of the limit and westbound traffic averaged 77.0%. The junction at 4427 is a simplification of the interchange. Eastbound drivers turning north have to cross opposing traffic.

The [interchange study](../scripts/interchange-study.mjs) starts each run from that save at revision `7732385`. A one-way 50 km/h ramp joins the west and north arms. Both ends are 360 m from junction 4427 and the junction is the control point of the quadratic curve. In the last run the left turn from the west arm at 4427 is also prohibited. The other turns remain available.

| Layout | Ramp exits | Local veh·min queued | City veh·min queued | Road arrivals | Failed road trips |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original | 0 | 868.2 | 6,241.7 | 2,319 | 2 |
| One ramp lane | 74 | 1,148.7 | 6,467.3 | 2,330 | 2 |
| Two ramp lanes | 74 | 1,149.7 | 6,469.3 | 2,331 | 2 |
| One ramp lane and left turn prohibited | 94 | 137.0 | 5,728.8 | 2,340 | 0 |

Queues were sampled every ten seconds from 18:30 to 18:45. The local count covers both directions of all four original arms, including both pieces of each divided road and the new ramp. Arrivals and failures cover the whole city. To repeat the runs, use `node --experimental-strip-types scripts/interchange-study.mjs`.

A second lane on the ramp made little difference in this replay. Keeping the original turn open left crossing conflicts at 4427. With one ramp lane, prohibiting the turn reduced local queue time from 1,148.7 to 137.0 vehicle-minutes. These are results from one starting state. The road edits affect routing and subsequent random choices, so later trips can differ between runs.
