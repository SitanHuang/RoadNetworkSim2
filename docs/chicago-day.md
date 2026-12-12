# One day in the Chicago starter

The [Chicago starter](presets.md#chicago-streets-and-water) was run from Friday 07:15, half an hour before the city opens for play. The same seven rail services, 91 districts, 2,975 road sections and 0.7 demand multiplier are used as in the game. Growth, walking, access to stations by car, the event calendar and crashes are enabled. The figures below describe a single simulated day with synthetic demand at revision `ffe0b90` and seed 7331.

## Peak traffic and clearance

The evening peak and the stadium departures produced different queues. At 18:54 there were 2,910 vehicles on the roads. The stopped count peaked 11 minutes later at 887. By 20:30, 643 vehicles remained on the roads and the oldest vehicle trip was 28 minutes old. After the matches, 622 vehicles were still waiting to enter a road at 21:32. This second queue had cleared by 22:30.

| Time  | Vehicles | Stopped | Awaiting entry | Mean km/h | Trains | Aboard | At platform | Walking only |
| ----- | -------: | ------: | -------------: | --------: | -----: | -----: | ----------: | -----------: |
| 07:45 |    1,502 |     180 |              0 |     54.81 |     48 |    207 |          87 |          100 |
| 08:30 |    1,565 |     243 |              0 |     51.85 |     48 |    243 |          95 |          138 |
| 12:00 |      402 |      50 |              0 |     58.92 |     48 |     33 |          11 |           23 |
| 17:45 |    2,034 |     437 |              0 |     45.91 |     52 |     83 |          28 |          118 |
| 19:00 |    2,832 |     817 |              1 |     38.15 |     46 |    154 |         116 |          222 |
| 20:30 |      643 |      93 |              0 |     53.07 |     48 |     21 |           7 |           58 |
| 21:30 |    1,554 |     444 |            613 |     33.97 |     50 |     25 |          23 |          128 |
| 21:45 |    1,906 |     602 |            384 |     31.86 |     52 |     79 |          55 |          180 |
| 22:30 |      495 |      74 |              0 |     48.18 |     48 |     24 |           1 |           41 |
| 26:00 |       94 |       8 |              0 |     65.29 |     22 |      3 |           5 |            1 |
| 31:15 |    1,314 |     172 |              0 |     55.38 |     52 |    157 |          52 |           61 |

For an experiment, save before 17:00 and compare a change to the Eisenhower interchange with one to the approach to Soldier Field. The I-290 section entering junction 4427 accumulated 7,530 stopped vehicle-minutes. Three approaches to junction 3587 on South Indiana Avenue and Museum Campus Drive together accumulated 15,116. The busiest section by volume was on the Kennedy Expressway, with 9,373 exits on directed edge −4428.

## Journeys

| Mode  | Started | Arrived | Lost | In progress at 31:15 |
| ----- | ------: | ------: | ---: | -------------------: |
| Road  |  79,491 |  77,263 |  968 |                1,260 |
| Rail  |   8,646 |   8,270 |    7 |                  369 |
| Walk  |   3,566 |   3,505 |    0 |                   61 |
| Total |  91,703 |  89,038 |  975 |                1,690 |

Completed road journeys averaged 15.74 minutes. The 90th percentile was 23.70 minutes across the day and 45.93 minutes for arrivals between 19:45 and 20:00. Of the road journeys lost, 946 exceeded the 15-minute limit for entering a road and 22 exceeded the 10-minute standstill limit. There were two crashes. No road trips were lost to inaccessible sites or missing routes.

The share of journeys by rail fell from 17.8% between 07:45 and 08:45 to 6.5% between 16:45 and 17:45. Return trips are generated independently, and the cost of parking is assigned at the destination. A passenger who took the train downtown in the morning has no obligation to take it home. This limits comparisons between the two peaks.

## Rail service

Of 8,646 rail journeys, 2,413 began with a drive to a station. The 9,544 boardings included 1,076 transfers. Completed journeys averaged 25.00 minutes, of which 3.48 minutes were spent on platforms. At 08:26 there were 302 passengers on trains. No boarding was denied for lack of space. Even the largest observed load on each line was under 10% of train capacity, so the [service experiments](chicago.md#experiments) are more likely to reveal changes in waiting time than crowding.

| Line       | Boardings | Most aboard one train | Capacity | Mean wait per boarding (min) |
| ---------- | --------: | --------------------: | -------: | ---------------------------: |
| Red        |     3,628 |                    47 |      520 |                         2.50 |
| Blue       |     1,827 |                    29 |      520 |                         3.05 |
| Green      |     1,347 |                    23 |      400 |                         4.09 |
| Brown      |     1,021 |                    34 |      440 |                         3.68 |
| Pink       |       473 |                    26 |      320 |                         4.61 |
| Orange     |       503 |                    22 |      400 |                         4.10 |
| Loop Local |       745 |                     9 |      290 |                         1.87 |

## Runtime

On an Intel Core Ultra 9 275HX with Node.js 22.23.1, setup took 0.44 seconds and the first 30 simulated minutes took 6.79 seconds. A full day took 265.07 seconds after setup, about 326 times real time. The slowest 15-minute interval ran at 93.8 times real time. The 95th percentile time to advance a simulated minute was 467 ms, and peak sampled JavaScript heap use was 344 MB. These measurements cover the simulation and reporting in Node. Browser rendering, worker messages and input latency are outside the measurement.

## Reproduction

From the repository root, run the full day or just the half hour before the opening screen.

```sh
node --experimental-strip-types scripts/chicago-day.mjs 24 7331 > chicago-day.jsonl
node --experimental-strip-types scripts/chicago-day.mjs 0.5 7331
```

The arguments are hours and seed, with defaults of 24 and 7331. The duration is rounded to whole minutes. Both the trip and incident random streams are set through a simulation save and restore before the first step. Incident exposure is drawn from the incident stream. Wall times and heap samples vary between runs.

One JSON object is written per line. After the initial settings, an interval record is written every 15 simulated minutes and at the end of a shorter interval. The final records give run totals and one row per line. Hours continue past midnight, so 25:00 means 01:00 on Saturday.

## Measures

- **Journeys.** `road`, `transit` and `walk` count starts during the interval. A drive to a station is included once under transit. The additional `parkRide` count identifies this subset. Each transfer adds a boarding. Completed transit trips include the final walk. Journey times are grouped by arrival time and are measured from the trip request.
- **Vehicles.** `cars` counts vehicles on the road at the end of the interval, including those driving to a station. `stopped` counts vehicles moving at less than 1.4 m/s. The speed is the vehicle mean in km/h. `pending` counts vehicles still waiting to enter a road.
- **Passengers.** `onboard` counts people on trains and `waiting` counts those at a platform. The wider `riders` count includes passengers driving to a station and walking to, from or between trains. `walking` counts people making their whole trip on foot.
- **Sampling.** Peak road and passenger counts are taken from minute boundaries. Train loads by line are measured at each departure. For each road direction `mostExits` ranks vehicles leaving a section and `mostStopped` ranks the sum of minute samples of stopped vehicles. A single trip can pass through many sections.
