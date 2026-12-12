# Beijing road scenarios

**Beijing · original** is the [2021 map](../src/city/beijing.ts) converted at 75 m per grid unit. The northern and eastern sections of the Second Ring Road are present, with part of the western section. The southern half of the ring was never drawn. The original has no external trips. Several expressways end in separate one-way stubs, and a road that runs off the map without a destination has little use for local traffic.

**Beijing · Urban** starts from a fresh copy of that layout. The [changes](../src/city/beijing-urban.ts) also form the basis for [Inner city](#beijing--inner-city). Imports and saved cities retain their own geometry. The names, occupancy, road limits and gateway rates are scenario assumptions. No calibration to Beijing traffic counts was performed.

## External connections

At seven sites, a pair of one-way carriageways meets at one external junction. A trip may begin or end there. The return turn is prohibited because it would allow a driver to skip an interchange by leaving and re-entering the city. The eighth gateway uses the existing two-way spur in the southeast.

| Gateway | Inbound junction | Outbound junction |
| --- | ---: | ---: |
| 北向联络线 | 244 | 243 |
| 机场方向 | 105 | 102 |
| 东二环南段 | 481 | 476 |
| 西北联络线 | 290 | 289 |
| 西二环南段 | 262 | 267 |
| 西向联络线 | 301 | 263 |
| 东向联络线 | 450 | 457 |
| 东南联络线 | 480 | 480 |

The paired sites have peak settings of 320 inbound trips, 160 outbound trips and 440 through trips per hour. The southeast spur has half these settings. Actual starts vary with [time of day](../src/core/external.ts), the demand multiplier and random draws. The airport label indicates the direction of travel. No airport terminal is included.

The northwest bend has a continuous northbound carriageway and a connection from the surface street at junction 277. A new return ramp at junction 478 gives traffic from the southeast spur a route into the city. Several one-way service streets now carry traffic in both directions so that all district access junctions can be used for departures and arrivals. At expressway merges, drivers on ramps yield to through traffic. Expressways have an 80 km/h limit and ramps have a 50 km/h limit.

## Population and demand

The original blocks contain 19,320 residents, 6,116 office jobs and 6,028 retail jobs. Housing and office occupancy in the urban variant are five times as high, while retail occupancy is four times as high. This gives 96,600 residents and 54,692 jobs before growth. The 14 attractions retain their original occupancy. Each district starts at 80% of capacity. The initial demand multiplier of 0.6 leaves some capacity to absorb growth.

## Development and morning traffic

At revision `9b08cae`, both runs started from the same streets, with staggered projects in districts eligible under the selected [development market](growth.md#development-market). The seed is 7331 and the trip multiplier is 0.6. Residents, jobs, active projects and vehicles are counts at the indicated time. Road trip failures are cumulative from 07:15.

| Time | Market | Residents | Jobs | Projects | On road | On ring | Queued | Failed |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 07:45 | Local | 96,855 | 55,309 | 93 | 1,500 | 340 | 237 | 0 |
| 07:45 | City | 97,823 | 55,641 | 122 | 1,566 | 372 | 233 | 0 |
| 09:15 | Local | 97,688 | 57,648 | 41 | 1,392 | 313 | 244 | 12 |
| 09:15 | City | 101,728 | 58,942 | 53 | 1,572 | 351 | 306 | 33 |
| 11:15 | Local | 99,463 | 61,399 | 2 | 445 | 121 | 35 | 12 |
| 11:15 | City | 107,628 | 64,119 | 18 | 475 | 104 | 42 | 35 |

In the City run, 32 of the 35 failures were entry waits over 15 minutes. Of these, 21 came from 建城小区 and nine from 顺桥小区. At its morning peak, 13 vehicles were queued on road 1399 near 建城小区. The ring carried fewer vehicles at 11:15 than at 09:15 despite continued growth. A count of vehicles present at one time cannot measure throughput or capacity.

```sh
node --experimental-strip-types scripts/chicago-urban.mjs beijing 0.6 240 7331 local
node --experimental-strip-types scripts/chicago-urban.mjs beijing 0.6 240 7331 city
```

## Earlier morning measurements

These runs predate development markets and staggered projects.

Each run started at 07:15. The table covers 07:45 to 08:15 after 30 minutes of warm-up. Vehicle counts are means of 30 minute-end observations. The ring column covers the 65 sections named 西二环, 北二环 and 东二环, with the same road IDs used for the original. Queues, arrivals and failed road trips cover the whole network. The last column gives elapsed wall time for the full simulated hour on the development machine under Node 22.23.1, without rendering.

| Map | Demand | Seed | Active vehicles | On ring | Queued | Arrivals | Failed | Wall time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | 1 | 333 | 314 | 47 | 38 | 1,365 | 17 | 3.5 s |
| Urban | 0.6 | 333 | 1,766 | 396 | 304 | 5,840 | 9 | 17.8 s |
| Urban | 0.6 | 9831 | 1,774 | 400 | 313 | 5,894 | 9 | 16.1 s |
| Urban | 0.75 | 333 | 2,760 | 460 | 899 | 6,802 | 77 | 27.7 s |

With seed 333, 52 ring sections recorded exits in the original and all 65 did in the urban variant. The busiest section, road 861, recorded 212 and 930 exits respectively at default demand. Raising urban demand to 0.75 increased queues substantially while exits on this section rose to 955.

For repeat measurements, construct a fresh game at 07:15 with walking enabled at share 0.6. Set the demand multiplier and `game.sim.rng.state` before the first step. Set `game.sim.conditions.frequency` to zero to exclude crashes from the comparison. Keep normal growth enabled. Run 150 steps per minute and take observations after each minute. The [network tests](../test/beijing-urban.test.ts) cover all ordered gateway pairs, district access, ramp continuity and merge priority.

## Driveway study

The entrance on road 1399 in 建城小区 is 53 m from junction 14. In the morning peak the queue for junction 15 can extend past the entrance. In the first hour of seed 7331, only two vehicles entered from the driveway while 313 traversed the section at revision `9b08cae`.

The table compares that revision with [courtesy at driveways](model.md#driveway-queues). Each run covers 07:15 to 10:15 on Beijing · Urban with the default City market and trip multiplier of 0.6. Entries, through trips and waiting time refer to road 1399. Timeouts and standstills count failed trips across the whole network.

| Seed | Entry rule | Curb entries | Through trips | Mean through time (s) | Off-street wait (vehicle-min) | Entry timeouts | Standstills |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 333 | Earlier | 5 | 942 | 101 | 271 | 39 | 2 |
| 333 | Courtesy | 17 | 931 | 99 | 34 | 5 | 5 |
| 7331 | Earlier | 7 | 931 | 101 | 300 | 32 | 3 |
| 7331 | Courtesy | 21 | 919 | 101 | 39 | 6 | 1 |
| 9831 | Earlier | 12 | 970 | 88 | 222 | 26 | 3 |
| 9831 | Courtesy | 16 | 946 | 96 | 29 | 3 | 0 |

Across the three runs, off-street waiting at this entrance fell from 793 to 102 vehicle-minutes. Through trips fell from 2,843 to 2,796. Network-wide arrivals fell from 89,525 to 89,146. The runs start with the same seeds but subsequent trip draws and congestion can diverge. The comparison measures the tradeoff in these runs and does not establish a general capacity increase.

Run the [driveway study](../scripts/driveway-study.mjs) from the repository root. The arguments select the seed, duration in minutes and directed road ID. To repeat the earlier measurement, use the same script with the source at `9b08cae`.

```sh
for seed in 333 7331 9831
do
  node --experimental-strip-types scripts/driveway-study.mjs "$seed" 180 1399
done
```

Each pending request contributes two seconds of waiting at each admission pass. A request offered a gap several times counts once under `requestsOfferedGap`. Through time runs from arrival on the section to departure onto the next section. Trips entering from a driveway on the section or ending on it are excluded from through time.

## Beijing · Inner city

Use **City files → Urban morning → Beijing · Inner city** for a complete ring and [four metro lines](beijing-metro.md). A fresh copy of Urban is used for each start. The two southern terminals are replaced by [continuous carriageways](../src/city/second-ring.ts), so a trip can pass through the former boundary without leaving the map. The two directions together cover 60.5 km. Beijing’s [published length](https://www.beijing.gov.cn/ywdt/gzdt/202607/t20260715_4764951.html) is 32.7 km for one circuit. The added streets, interchange shapes and district boundaries are schematic.

The six added interchanges are diamonds. Each one has an exit and an entrance on each side. The two ramp junctions on the surface road share a signal offset and allocate 62% of the cycle to the cross street, including clearance. The through lanes on the ring have priority over entering traffic. A ramp queue can still block an outside lane. The [Beijing traffic police account of the northwest ring](https://jtgl.beijing.gov.cn/jgj/jgxx/94246/95332/543382620/index.html) describes this problem at a single-lane exit.

Through demand at the six retained gateways is doubled relative to Urban. The six new gateways each have peak settings of 500 entering, 250 leaving and 960 through trips per hour. A multiplier of 0.55 is applied to trip generation. The [Regional development market](growth.md#development-market) allows construction in neighbourhoods with longer access times.

The [district settings](../src/city/beijing-districts.ts) include parking costs around the business and shopping areas. Roads inside the Third Ring fall within the [city’s first parking tariff area](https://www.beijing.gov.cn/fwcj/jiage/jtfw1/65c1eb9a11a82834a863963a.html). Parking is represented in equivalent seconds of driving for mode choice. The assigned costs, population, gateway rates and development pace are game settings. The results below are simulated and have not been fitted to observed counts.

### Morning run

Run `node --experimental-strip-types scripts/beijing-inner.mjs 150 7331` from the project root. Traffic is sampled once a minute with crashes disabled. Each row gives mean vehicle counts over the preceding 15 minutes. Mean speed on the ring is weighted by vehicle count. Residents are counted at the end of the interval. Transit trips and boardings accumulate from 07:15. A trip is counted when the route is chosen, and each boarding is counted when the passenger enters a train, including transfers.

| End | Residents | On road | On ring | Queued on ring | Ring km/h | Transit trips | Boardings |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 07:45 | 231,903 | 4,119 | 772 | 23 | 71.4 | 701 | 532 |
| 08:15 | 234,332 | 5,788 | 933 | 44 | 68.5 | 1,660 | 1,640 |
| 08:45 | 236,931 | 6,838 | 1,067 | 258 | 54.0 | 2,658 | 2,870 |
| 09:00 | 238,304 | 6,804 | 1,105 | 308 | 51.1 | 3,104 | 3,434 |
| 09:45 | 242,431 | 4,233 | 718 | 157 | 55.5 | 3,982 | 4,690 |

At 09:00, 147 vehicles were queued on the southbound approach to the 阜成门桥 exit. By 09:45, 54,558 road trips had ended successfully, 146 requests had expired after 15 minutes without space to enter the network and 10 vehicles had timed out after a ten-minute standstill. Of the expired requests, 76 were from 月坛北里 and 56 from the 阜成路 gateway. Neither 月坛北里 nor the neighbouring 百万庄 had a driveway within an 800 m walk of a metro platform.

To investigate the two queues separately, inspect **月坛北里** for entry waits and **阜成门桥出口** for the receiving junction. For a comparison, save the city before the peak and try a second way out of 月坛北里. Check both the number of expired requests and the delay on the streets that receive the diverted traffic.

## Exit ramp discharge

The [ramp study](../scripts/ramp-study.mjs) starts at 07:15 in Inner city with seed 7331 and new crashes disabled. Both runs below resumed the same 08:00 save from revision `c3f4c0f`. At that time 42 vehicles were on the 阜成门桥 ramp and 40 on the 复兴门桥 ramp. The signal splits, demand settings and geometry remained unchanged.

| Ramp | Crossing rules | Exits | Queue (veh·min) | Blocked entry readings | Missed greens |
| --- | --- | ---: | ---: | ---: | ---: |
| 阜成门桥 2396 | Earlier | 63 | 533.0 | 59 / 90 | 15 / 15 |
| 阜成门桥 2396 | Moving platoons | 86 | 464.3 | 54 / 90 | 15 / 15 |
| 复兴门桥 2404 | Earlier | 76 | 444.0 | 52 / 90 | 15 / 15 |
| 复兴门桥 2404 | Moving platoons | 105 | 376.5 | 37 / 90 | 15 / 15 |

With [moving platoons](junctions.md#discharge-across-wide-junctions), 83 of 436 vehicles counted in the initial queues at 阜成门桥 crossed during the corresponding greens. At 复兴门桥, 104 of 365 crossed. A driver waiting for three greens can count three times. Exits are counted at the junction centre and include drivers who arrived during green, so the numbers differ. The two runs share the initial traffic, but subsequent route choices and arrivals can diverge.

To reproduce the comparison from the repository root, use a temporary directory for the earlier sources and the same script for both runs.

```sh
trial=$(mktemp -d)
git archive c3f4c0f src package.json | tar -x -C "$trial"
mkdir "$trial/scripts"
cp scripts/ramp-study.mjs "$trial/scripts/"
node --experimental-strip-types "$trial/scripts/ramp-study.mjs" --save "$trial/start.json"
node --experimental-strip-types scripts/ramp-study.mjs "$trial/start.json"
```
