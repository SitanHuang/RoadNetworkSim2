# Performance measurements

The [Chicago starter](chicago.md) was used to measure navigation. A separate regional network was used to test much larger fleets. The measurements were made on an Intel Core Ultra 9 275HX with Node 22.23.1 and offline headless Chrome. Other jobs shared the CPU during some runs.

## Walking search and vehicle motion

The [walking search](../src/walk/search.ts) uses packed link arrays and a straight-line estimate during A*. In [vehicle acceleration](../src/core/driving.ts), the fourth power of the speed ratio is computed by squaring twice. These changes were measured together against revision `f5f7841` in offline Chrome 157 on an Intel Core Ultra 9 275HX.

| Morning scenario | Active vehicles at end | Previous median (ms) | Updated median (ms) | Time saved |
| --- | ---: | ---: | ---: | ---: |
| Chicago urban | 3,346 | 1,437 | 1,023 | 28.8% |
| Inner Beijing | 3,643 | 508 | 414 | 18.4% |

Each pair began from the same checkpoint prepared with seed 7331 after 30 simulated minutes. Each trial included 30 warm-up steps followed by 150 timed calls to `Game.step()`, equivalent to one simulated minute. One pair per map was discarded for warm-up. The order was alternated over six measured pairs. The timings exclude loading, rendering and worker messages.

At the end of each trial the active vehicle IDs, directed edges, lanes and random seed matched the previous revision. The largest position difference was below 10⁻¹² m. A separate comparison of 500 walking queries per city found the same 439 reachable routes overall, with matching distances and coordinates. These short trials do not establish long-run replay equivalence.

The [CUDA design study](cuda-backend.md) covers a separate motion replay experiment and the cost of a native backend.

## Navigation in the starter

The test in [navigation.mjs](../scripts/navigation.mjs) starts from a city fitted to a 1440 × 900 browser window. The map and its side panel are both visible. Each phase contains 120 animation frames. A wheel event is dispatched at a fixed pointer position on each frame of the zoom phases. The middle button is held while the pointer follows a curved path across the map. Each gesture is followed by a 600 ms settling period. The script checks the world coordinates under the pointer after zooming and confirms that the pan changed the view.

The figures are intervals between animation callbacks. They include the cost of game updates and browser scheduling but do not measure input-to-display latency. Elapsed simulation time is sampled in 0.4 s steps, so the speed ratio over a short run can differ from 1 by several percent. The p95 column gives the 95th percentile of frame intervals. Settling time is included in the speed ratio and excluded from frame intervals. The automated test flags runs below 0.8× so a failure is easy to spot. The target for play is 1×.

At a device scale factor of 2, a district view about 4.6 km wide was particularly slow. In an initial comparison on the same morning save, panning in Inspect improved from 32 to 56 frames/s and the 95th percentile fell from 58 to 40 ms. Chrome was using SwiftShader to draw a second full-size transparent surface. On recognised software renderers, visible vehicles are now drawn on the map canvas. Hardware WebGL2 was unavailable for this comparison. No trip samples or vehicles are removed from the simulation when the rendering path changes.

In a second comparison, the static scenery was moved to a separate canvas. Its transform is updated during navigation, so the background need not be copied into the live layer on every frame. Under the same software renderer, district panning improved from 52 to 56 frames/s and p95 fell from 47 to 35 ms in both tools. The following measurements are from that trial, using a saved morning with about 1,500 vehicles.

| Tool | Width after zoom | Zoom in (fps) | Pan (fps) | Zoom out (fps) | Pan p95 (ms) | Simulation / wall time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Inspect | 4.62 km | 59 | 56 | 59 | 35 | 0.99× |
| Transit | 4.62 km | 59 | 56 | 58 | 35 | 0.99× |
| Inspect | 70 m | 56 | 60 | 55 | 30 | 0.98× |
| Transit | 70 m | 57 | 57 | 52 | 32 | 1.00× |

Run the same gestures at district and street scales. The first argument can be an exported morning save to start from the same traffic state. With an empty argument, a new Chicago starter is prepared. See [browser test setup](engineering.md#verification).

```sh
node scripts/navigation.mjs '' index.html 2 2.5
node scripts/navigation.mjs '' index.html 2 9
```

## Directional speed map

The [street benchmark](../scripts/frames.mjs) opens **Traffic → Speed → 15m**, enables **By direction** and selects W Roosevelt Rd (3282) in Chicago or 阜成门内大街 (2395) in Beijing. The queue inspector stays open. The Chicago run starts from the Friday 18:30 save. A fresh morning is prepared for Beijing, so queues may differ between runs.

```sh
node scripts/frames.mjs chicago-rush 6
node scripts/frames.mjs beijing-inner 6
```

In two trials in a 1440 × 900 offline browser at device scale 1, both views averaged 60 frames/s with the camera stationary and during wheel zoom. The 95th-percentile frame interval during zoom was 17.6–17.7 ms in Chicago and 17.5–17.6 ms in Beijing. Six seconds elapsed in the simulation during each six-second measurement at 1×. These short runs exclude startup and cover only the selected streets.

## Traffic over time

[Chicago over a full day](chicago-day.md) includes speeds, station use, unfinished trips and queue lengths. Demand changes through the day, so the morning snapshot alone cannot establish whether the road network clears between peaks. In particular, a decline in waiting vehicles can indicate that trip requests expired. Check arrivals and failures over the same period.

For a smaller regression case, run `node --experimental-strip-types scripts/soak.mjs 24`. In a 24-hour Linton run, 23,227,078 vehicle positions were checked for lane order and spacing. There were 48,203 arrivals and no failures. The next 72 seconds were repeated from each of 24 hourly saves and compared with continuous operation.

## Simulation steps

In CPU profiles of Chicago Friday and Beijing Inner city, much of the time per step was spent in vehicle motion and lane traversal. The [vehicle state](../src/core/driving.ts) now has the same property layout on admission and after a reload. Optional values can change without removing fields. In the [lane pass](../src/core/simulation.ts), the occupied lanes and their vehicle counts are recorded after lane changes. A vehicle entering another lane during motion is appended beyond that count and so cannot move twice in one step.

The [simulation benchmark](../scripts/simulation-study.mjs) was run on revision `0dc1317` and again with only the motion changes applied. In Chicago the evening save was advanced one minute before the trial. In Beijing the clock started at 07:15 with seed 7331 and five minutes of warm-up. Each timed run began from the same restored state for that city and covered 450 steps of 0.4 simulated seconds. The order of the two versions was reversed for a second batch of five runs per city. The figures are medians over all ten runs for each version.

| Map | Demand | Vehicles at end | Before (ms/step) | After (ms/step) |
| --- | ---: | ---: | ---: | ---: |
| Chicago Friday | 0.70× | 2,388 | 7.13 | 4.41 |
| Beijing Inner city | 0.55× | 2,110 | 3.61 | 2.26 |

The final simulation saves had matching SHA-256 hashes across versions for each city after vehicle property names were sorted for comparison. Only `Simulation.step` and the loop around it were timed. City growth, land studies, rendering, loading and hashing are excluded. Other processes shared the machine, so times can vary between runs.

```sh
node --experimental-strip-types scripts/simulation-study.mjs chicago 3 5
node --experimental-strip-types scripts/simulation-study.mjs beijing 3 5
```

## Regional road benchmark

The [Chicago Regional TNTP data](https://github.com/bstabler/TransportationNetworks/tree/master/chicago-regional) contain 12,982 nodes and 39,018 links. In [the importer](../scripts/chicago.mjs), zone connectors are replaced by access junctions and compatible road directions are paired. The result has 11,204 junctions, 20,115 road sections and 35,460 directed links. Sampling the accumulated demand at intervals of ten gives 131,599 origin and destination pairs, with repeats for higher-volume movements. Speeds and lane counts are inferred. This case exercises the route planner and road simulation without district growth or rail traffic.

Place `ChicagoRegional_node.tntp`, `ChicagoRegional_net.tntp` and `ChicagoRegional_trips.tntp` under `/tmp`. The final two arguments of the importer are requests per hour and simulated seconds. The larger experiment requires several minutes and about 100 MB for a saved game.

```sh
node --experimental-strip-types scripts/chicago.mjs /tmp /tmp/regional.json 180000 600
node scripts/frames.mjs /tmp/regional.json 26
node --experimental-strip-types scripts/chicago.mjs /tmp /tmp/stress.json 650000 900
node scripts/frames.mjs /tmp/stress.json 30
```

The browser test reopens the save, waits 3.5 s and measures a stationary view followed by repeated wheel zooms. The default regional view aggregates queues. Each driver still has a vehicle, route, lane, position and speed. These saves were generated before the changes to four-arm signals and queue discharge, and the incident seed varies between runs. Regenerated counts may differ. The starting vehicle counts refer to the files before the browser advances them.

| Vehicles | View | Wall time (s) | Simulation time (s) | Frames/s | p95 (ms) | Longest (ms) |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 27,680 | Stationary | 26 | 26.0 | 59.9 | 17.0 | 57.6 |
| 27,680 | Zoom | 26 | 26.0 | 58.6 | 21.2 | 62.6 |
| 144,453 | Stationary | 30 | 30.4 | 59.3 | 31.5 | 111.8 |
| 144,453 | Zoom | 30 | 29.2 | 56.4 | 45.9 | 123.6 |

At the higher load, the clock fell behind during navigation and three frame intervals exceeded 100 ms. An earlier zoom run advanced 27.2 s in 30 s with a longest interval of 453 ms. The high-load case is a stress test and the game cannot reliably sustain real time there. Both files were reopened from browser storage after the runs.

## Road demand history

One hour was simulated in Node from 07:15 on each urban preset with seed 7331 and new crashes disabled. The peak is the largest vehicle count at a minute boundary. Elapsed time includes simulation and road measurements. It excludes rendering, worker messages and archive processing. Other work shared the CPU.

| Preset | Peak vehicles | Section exits in Demand | Row bytes | JSON characters | Simulated hour (s) | Encode (ms) | Round trip (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Beijing | 1,967 | 262,477 | 2,099,816 | 1,425,403 | 12.7 | 20 | 33 |
| Chicago | 4,478 | 315,759 | 2,526,072 | 1,674,863 | 61.2 | 18 | 33 |

The row count includes repeated exits by the same vehicle on different sections. Row bytes exclude the purpose tables, reports and cached archives. Encode measures the first conversion of this history to the save format. Round trip measures JSON serialisation of the resulting archive, parsing and restoration. These timings cover the demand records alone.

In the [measurement script](../scripts/demand-study.mjs), exit counts are compared with the vehicle class totals for every direction after scheduled buses are excluded. The report for the busiest direction is compared before and after restoration.

```sh
node --experimental-strip-types scripts/demand-study.mjs beijing-urban chicago-urban
```
