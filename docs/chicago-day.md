# One day in the Chicago starter

The [Chicago starter](presets.md#chicago-streets-and-water) was run for 24 hours from Friday 07:15, half an hour before play begins. The scenario has seven rail services, 91 districts, 2,975 road sections and a trip multiplier of 0.7. Growth, walking, station parking, the event calendar and crashes were enabled. The figures are from one day of synthetic demand at revision `8d2e491`, with seed 7331.

## Peak traffic and clearance

Open **City files → Chicago · Friday** to resume this run at noon, at 18:30 during the evening commute or at 20:45 before the stadium crowds leave. **Starter network** generates a new morning with a different seed.

At 18:47 there were 2,535 vehicles on the roads. By 20:45 there were 491 and no vehicles waiting to enter. When the crowds left the stadiums, the entry queue grew to 511 vehicles at 21:32. The queue had cleared by 22:15, partly because requests expire after a 15-minute wait. The table separates these waiting vehicles from those stopped on a road. Hours continue past midnight, so 26:00 means 02:00 on Saturday.

| Time  | Vehicles | Stopped | Awaiting entry | Mean km/h | Trains | Aboard | At platform | Walking only |
| ----- | -------: | ------: | -------------: | --------: | -----: | -----: | ----------: | -----------: |
| 07:45 |    1,427 |     185 |              0 |     54.89 |     48 |    209 |          73 |          103 |
| 08:30 |    1,576 |     208 |              0 |     53.92 |     48 |    248 |         116 |          121 |
| 12:00 |      411 |      54 |              0 |     60.31 |     48 |     35 |          19 |           20 |
| 17:45 |    1,918 |     314 |              0 |     50.45 |     52 |     67 |          28 |          140 |
| 18:30 |    2,453 |     487 |              0 |     44.65 |     50 |    116 |          72 |          184 |
| 19:00 |    2,463 |     419 |              0 |     45.48 |     46 |    165 |          85 |          228 |
| 20:45 |      491 |      63 |              0 |     57.08 |     52 |      4 |           3 |           33 |
| 21:30 |    1,516 |     385 |            494 |     35.68 |     50 |     29 |          19 |          115 |
| 21:45 |    1,834 |     430 |            300 |     35.64 |     52 |     72 |          49 |          199 |
| 22:15 |      976 |     173 |              0 |     42.11 |     50 |     55 |          24 |          128 |
| 22:30 |      407 |      67 |              0 |     47.84 |     48 |     19 |           5 |           54 |
| 26:00 |       83 |       8 |              0 |     60.98 |     22 |      7 |           2 |            2 |
| 31:15 |    1,266 |     159 |              0 |     55.82 |     52 |    166 |          68 |           50 |

For the [Soldier Field experiment](../scripts/chicago-match.mjs), start at 20:45 and watch Museum Campus Drive where it meets East 18th Street and South Indiana Avenue. Try widening the road or adding a shuttle to Roosevelt. Compare trips completed and the number still waiting at the venue, since queues on the road alone omit people who cannot leave.

## Junction changes

At revision `ffe0b90`, all four arms of a skew crossing could receive the same green. In [the revised control](../src/core/routes.ts), opposite arms are paired in clockwise order at four-arm signals. A [following driver](../src/core/motion.ts) can now enter behind a moving leader from the same lane when enough room is expected on the far side. Conflicting movements are held while the platoon crosses.

| Measure                                            | Earlier model | Revised model |
| -------------------------------------------------- | ------------: | ------------: |
| Peak vehicles on roads                             |         2,910 |         2,535 |
| Peak stopped vehicles                              |           887 |           513 |
| Peak vehicles awaiting entry                       |           622 |           511 |
| Vehicles stopped at 19:30                          |           622 |           180 |
| 90th percentile road journey, arrivals 19:45–20:00 |     45.93 min |     22.53 min |
| Road losses from waiting to enter                  |           946 |           784 |
| Road losses from standstill                        |            22 |             8 |

The two revisions started with the same random seeds. Once traffic diverges, route and mode choices, the sequence of random draws and crash exposure can also differ. This comparison cannot separate the effect of signal phasing from that of platoon movement. For a road edit with matched departures, use [Compare plans](comparison.md).

## Journeys

| Mode  | Started | Arrived | Lost | In progress at 31:15 |
| ----- | ------: | ------: | ---: | -------------------: |
| Road  |  79,657 |  77,647 |  792 |                1,218 |
| Rail  |   8,450 |   8,044 |    6 |                  400 |
| Walk  |   3,674 |   3,624 |    0 |                   50 |
| Total |  91,781 |  89,315 |  798 |                1,668 |

Completed road journeys averaged 14.97 minutes and the 90th percentile was 22.42 minutes. Of the road journeys lost, 784 exceeded the 15-minute limit for entering a road and eight exceeded the 10-minute standstill limit. All eight standstill losses occurred on I-290. Two crashes occurred during the day.

The I-290 approach to the Kennedy and Dan Ryan expressways accumulated 5,692 stopped vehicle-minutes. The approach to East 18th Street on Museum Campus Drive accumulated 3,301. The busiest section by volume was on the Kennedy Expressway, with 9,686 exits on directed edge −4428.

The share of journeys by rail fell from 16.9% between 07:45 and 08:45 to 6.6% between 16:45 and 17:45. Parking costs apply at the destination, and the return trip is generated independently. The choice of transport on the way to work therefore places no constraint on the return journey.

## Rail service

Of 8,450 rail journeys, 2,365 began with a drive to a station. The 9,262 boardings included 994 transfers. Completed journeys averaged 25.07 minutes, of which 3.46 minutes were spent on platforms. At 08:38 there were 314 passengers on trains. No boarding was denied for lack of space. Even the largest observed load on each line was under 10% of train capacity, so the [service experiments](chicago.md#experiments) are more likely to reveal changes in waiting time than crowding.

| Line       | Boardings | Most aboard one train | Capacity | Mean wait per boarding (min) |
| ---------- | --------: | --------------------: | -------: | ---------------------------: |
| Red        |     3,455 |                    45 |      520 |                         2.54 |
| Blue       |     1,797 |                    33 |      520 |                         3.00 |
| Green      |     1,344 |                    19 |      400 |                         4.07 |
| Brown      |       998 |                    31 |      440 |                         3.73 |
| Pink       |       443 |                    22 |      320 |                         4.50 |
| Orange     |       479 |                    19 |      400 |                         3.92 |
| Loop Local |       746 |                    11 |      290 |                         1.88 |

## Runtime

On an Intel Core Ultra 9 275HX with Node.js 22.23.1, setup took 0.43 seconds and the first 30 simulated minutes took 7.91 seconds. The full day took 309.95 seconds after setup, about 279 times real time. The slowest 15-minute interval ran at 81.3 times real time. The 95th percentile time to advance a simulated minute was 578 ms, and peak sampled JavaScript heap use was 355 MB.

Other work shared the CPU during measurement, so wall times cannot be used to rank the revisions. The measurements cover simulation and reporting in Node. Browser rendering, worker messages and input latency are outside the measurement.

## Reproduction

From the repository root, run the full day or the first half hour. To reproduce the table, use revision `8d2e491`. In later builds the expected attendance at each match is fixed when arrivals begin, so departures and subsequent traffic can differ even with the same seed.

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

- **Journeys.** `road`, `transit` and `walk` count starts during the interval. A drive to a station is included once under transit. The additional `parkRide` count identifies this subset. Each transfer adds a boarding. Completed transit trips include the final walk. Journey times are grouped by arrival time and are measured from the trip request.
- **Vehicles.** `cars` counts vehicles on the road at the end of the interval, including those driving to a station. `stopped` counts vehicles moving at less than 1.4 m/s. The speed is the vehicle mean in km/h. `pending` counts vehicles still waiting to enter a road.
- **Passengers.** `onboard` counts people on trains and `waiting` counts those at a platform. The wider `riders` count includes passengers driving to a station and walking to, from or between trains. `walking` counts people making their whole trip on foot.
- **Sampling.** Peak road and passenger counts are taken from minute boundaries. Train loads by line are measured at each departure. For each road direction `mostExits` ranks vehicles leaving a section and `mostStopped` ranks the sum of minute samples of stopped vehicles. A single trip can pass through many sections.
