# One day in the Chicago starter

The [Chicago starter](presets.md#chicago-streets-and-water) was run for 24 hours from Friday 07:15, half an hour before play begins. The scenario has seven rail services, 91 districts, 2,975 road sections and a trip multiplier of 0.7. Growth, walking, station parking, the event calendar and crashes were enabled. The figures are from one day of synthetic demand at revision `9567fbd`, with seed 7331.

## Peak traffic and clearance

The table below is retained for comparison with the earlier model. The three saves under **City files → Chicago · Friday** were regenerated with seed 7331 after changes to district access, signal costs, link delay, office commutes, bridge ramps and driveway queues. The revised saves include per-road measurements, completed journeys, passenger origins, service timing, road trip durations and development from 07:15. In this run 404 vehicles were on the road at noon, 2,331 at 18:30 and 508 at 20:45. **Starter network** generates a new morning with a different seed.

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

The three plans below start from the same 20:45 checkpoint. The [experiment](../scripts/chicago-match.mjs) ends at 22:30. The venue columns cover road trips from Soldier Field requested during that interval. Trips to station parking and scheduled buses are excluded. Peak waiting counts vehicles off the road at the venue, sampled every two seconds. Citywide road arrivals include all road origins and can include trips that started before 20:45.

| Plan | Completed trips from venue | Failed | Still driving | Peak waiting | Citywide road arrivals |
| --- | ---: | ---: | ---: | ---: | ---: |
| No change | 915 | 707 | 38 | 542 | 8,072 |
| Two lanes per direction on Museum Campus Drive | 1,265 | 367 | 32 | 376 | 8,415 |
| Four-minute shuttle to Roosevelt | 912 | 645 | 37 | 542 | 7,832 |

There were 91 boardings on the shuttle. No requests remained at the venue by 22:30 in any plan. The failure counts explain why the empty entrance alone gives a misleading impression of service. The expected match volume was held at 1,506 in all three plans. Ordinary departures are included in the trip counts and individual requests vary between runs.

### Entry outcomes

In the same runs, all the failed road trips from the venue exceeded the entry wait limit. The **Road entry** report also includes drives to and from station parking. Its counts below cover 20:45 to 22:30. In all three plans, requests for Museum Campus Drive towards junction 4371 accounted for the most time waiting. The peak was measured across all entrances at the same instant.

| Plan | Vehicles admitted | Timeouts | Timeouts towards 4371 | Peak waiting | Vehicle-minutes waiting |
| --- | ---: | ---: | ---: | ---: | ---: |
| No change | 959 | 712 | 420 | 545 | 13,583 |
| Two lanes per direction | 1,307 | 371 | 204 | 380 | 9,137 |
| Four-minute shuttle | 951 | 646 | 342 | 543 | 12,867 |

No requests were rejected for missing access or an unavailable route. The 712 timeouts in the first row include five station parking legs in addition to the 707 direct road trips. To find the same peak in the game, choose **Statistics → 3h** at 22:30 and select **Soldier Field** under **Road entry**. This window also includes the 75 minutes before the checkpoint.

### Departure patterns at Soldier Field

Run `node --experimental-strip-types scripts/chicago-match.mjs --departures` to compare the three [departure patterns](calendar.md#stadium-departures) from 20:45 to 23:45. All start with a forecast of 1,506 departures. Even the last group in the longest programme has an hour after its final scheduled departure before observations end. The road layout and transit services stay the same.

| Groups | Mean extra stay | Forecast peak per hour | Last scheduled starts | Peak waiting | Timeouts | Vehicle-minutes waiting | Direct road arrivals | Still driving |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 0 min | 3,177 | 22:05 | 545 | 712 | 13,583 | 955 | 1 |
| 2 | 10 min | 2,394 | 22:25 | 361 | 533 | 11,182 | 1,153 | 1 |
| 3 | 20 min | 1,647 | 22:45 | 207 | 467 | 9,784 | 1,190 | 2 |

Waiting measures include station parking legs. Direct road arrivals and vehicles still driving exclude them. Each row describes one run, and the actual number of requests varies. No vehicles were still awaiting entry from the venue at 23:45.

The three-group peak of 1,647 starts per hour is about 99% of the estimated access rate. The 467 timeouts illustrate a limitation of that forecast. Nearby lanes are counted together even when a particular driveway has no gap for an entering vehicle. The time spectators choose to spend at the venue is separate from the vehicle-minutes spent in a queue.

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

The files `chicago-noon.json.gz`, `chicago-rush.json.gz` and `chicago-match.json.gz` contain compressed simulation saves for the HTML build. Use **City files → Export JSON** to create a portable city file from a checkpoint.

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

## Single-lane approaches

Run `node --experimental-strip-types scripts/street-study.mjs` from the repository root to resume the 18:30 save for ten minutes. The 1,325 open sections with one lane per direction include one-way ramps. At each of 60 ten-second samples, both directions are combined for speed, and the higher directional share is used for queue storage.

In the 18:30 save with [driveway queues](model.md#driveway-queues), 2,393 of 11,553 occupied readings were below 20% of the speed limit. Only one vehicle was present in 1,905 of those slow readings. In 21 readings the queue exceeded 40% of directional storage. Only the West 18th Street exit, section 4440, ran below 20% of the limit in at least half the samples. Its queue peaked at 18 vehicles.

At revision `9b08cae`, the mean speed fell below 20% of the limit in 2,199 of 11,037 occupied readings. In 1,766 of these slow readings only one vehicle was present. The estimated queue exceeded 40% of directional storage in 15 readings. No single-lane section was below 20% of its limit for half the samples.

For the 15 minutes ending at 18:30 in that earlier save, 36 single-lane sections had a mean speed below 20% of the limit. On 28 of those sections even the more frequently queued direction had a queue in fewer than 10% of the readings. At the West North Avenue entrance, there was a queue in 29 of 90 readings. Compare **Traffic → Speed** with **Frequency** over the same period.

At revision `8e3811d` there were 10,752 occupied section readings. Of the 2,274 below 20% of the limit, 1,741 came from a single vehicle. There were 28 readings with estimated queues above 40% of directional storage. The West North Avenue entrance was the only ramp below 20% of the limit for at least half of the samples. Its queue reached seven vehicles.

At revision `359d8b9`, of 12,143 occupied section readings, 2,618 had a mean speed below 20% of the posted limit. A single vehicle accounted for 1,880 of those readings. Only 50 readings across all the sections had estimated queues above 40% of directional storage. Three ramps had low speeds for at least half of the ten minutes. The West 18th Street exit had up to 29 queued vehicles. These are repeated samples of a synthetic Friday, so one long wait may contribute to several readings.

To compare delay estimation on the same starting traffic, export the previous checkpoint with `git show 013c192:src/presets/chicago-rush.json.gz > /tmp/friday.gz` and pass the filename to the script. In that earlier run, 2,544 of 3,179 single-vehicle slow readings coincided with a delay estimate above 45 seconds in at least one direction. At revision `359d8b9`, 32 of 2,646 did. Subsequent trips diverge as the city develops and drivers choose different routes.
