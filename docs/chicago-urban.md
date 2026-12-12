# Chicago · Urban

The two Chicago starters share 2,975 road sections, seven gateways, four stadiums and the same [seven rail services](chicago.md). The difference is where trips begin and end. In **Chicago · Urban**, housing is denser near stations and more people travel to work downtown. Schools, shops and industrial sites also generate trips away from the Loop.

| At 07:15 | Districts | Residents | Office jobs | Retail jobs | Industrial jobs |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chicago | 91 | 50,520 | 13,005 | 9,140 | 4,410 |
| Chicago · Urban | 152 | 214,586 | 72,040 | 24,682 | 14,836 |

## District placement and scale

The [Chicago Metropolitan Agency for Planning](https://www.cmap.illinois.gov/wp-content/uploads/dlm_uploads/The-Loop.pdf#page=10) lists the Near North Side, Lake View, West Town and Lincoln Park as the four largest sources of workers in the Loop in 2023. This pattern informed the choice of residential sites. Only a fraction of the city is represented. For comparison, 115,633 professional jobs were recorded in the Loop alone, more than the 111,558 office, retail and industrial jobs on the entire urban map.

The [scenario](../src/city/chicago-urban.ts) uses the following assumptions. No district occupancies or trip volumes were fitted to census tracts or traffic counts.

- In the original 47 housing districts, density is set to 115 residents per hectare where downtown parking charges apply. Elsewhere it is 68 if the district centre is within 600 m of a station in a straight line, or 42 farther away. For context, the [2020 census](https://www.census.gov/quickfacts/fact/table/chicagocityillinois/LND110220) gives a citywide average of about 47 per hectare across all land uses.
- Original office occupancy is multiplied by 4, retail by 1.8, industry by 2.6, hospital by 2, school by 2.3 and leisure by 1.5. Stadium occupancies are unchanged.
- The 61 new districts include 36 residential sites. Each site has its own initial occupancy and covers several blocks. The [access tests](../test/chicago-urban.test.ts) check that each has street access and a walking route of up to 800 m to a station. An individual doorway can be farther away, so some residents still need to drive.
- Capacity in each new or rescaled district is set 20% above initial occupancy. Parking costs follow the [downtown and Loop assumptions](chicago.md#sources-and-simplifications) of the original starter.

## Development and morning traffic

The Urban starter uses the [City market](growth.md#development-market). The table compares it with Local on the same streets at revision `9b08cae`, before the driveway changes. Both start at 07:15 with a demand multiplier of 0.7 and seed 7331. The number of projects already underway depends on eligibility in each market. Residents, jobs, projects and vehicles are counts at the indicated time. Road and transit arrivals are cumulative from 07:15.

| Time | Market | Residents | Jobs | Projects | On road | Queued | Road arrivals | Transit arrivals |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 07:45 | Local | 214,052 | 111,771 | 31 | 4,006 | 993 | 3,331 | 304 |
| 07:45 | City | 215,648 | 112,512 | 89 | 4,004 | 1,055 | 3,306 | 322 |
| 09:15 | Local | 212,551 | 112,703 | 19 | 3,316 | 907 | 25,312 | 7,916 |
| 09:15 | City | 220,885 | 115,625 | 44 | 3,322 | 901 | 25,549 | 7,971 |
| 11:15 | Local | 210,879 | 114,852 | 2 | 637 | 83 | 38,889 | 11,584 |
| 11:15 | City | 231,816 | 121,062 | 13 | 656 | 85 | 39,504 | 11,795 |

At 09:15 both networks had about 900 queued vehicles despite the difference of 8,334 residents. The City run reached a peak of 292 queued vehicles on eastbound I-290 at section 4516. By 11:15, 26 road trips had failed after prolonged standstills. These single runs illustrate two possible mornings. Neither is an estimate of observed Chicago traffic.

```sh
node --experimental-strip-types scripts/chicago-urban.mjs urban 0.7 240 7331 local
node --experimental-strip-types scripts/chicago-urban.mjs urban 0.7 240 7331 city
```

## Earlier morning measurements

These runs predate development markets and staggered projects.

Each run began at 07:15 with a demand multiplier of 0.7. Requests count all modes since the start. The remaining columns give conditions at 07:45 after 30 minutes of warm-up. Queued vehicles are the subset travelling below 1.4 m/s. Mean speed includes these vehicles.

| Map | Seed | Requests | On road | Queued | Mean km/h | Aboard trains | Walking only |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chicago | 7331 | 3,589 | 1,512 | 199 | 55.6 | 219 | 109 |
| Urban | 7331 | 10,035 | 3,909 | 1,045 | 37.0 | 991 | 416 |
| Urban | 938 | 10,055 | 3,890 | 890 | 38.8 | 997 | 407 |

From 07:45 to 08:30 with seed 7331, road arrivals rose from 4,647 in the original to 11,125 in Urban. Completed transit journeys rose from 976 to 4,269. A drive to a station counts towards the transit journey. Eight road trips failed during this interval in Urban. At 08:30, 4,373 vehicles were on the road and none were waiting to enter. Demand and queues were still changing, so these figures describe a morning peak.

The longest urban queues in both warm-ups were on eastbound I-290 just before the Kennedy and Dan Ryan interchange. On this 753 m section, 112 and 71 vehicles on average were queued across all lanes at the end of each minute. The next longest were on the Kennedy approaching the Chicago Avenue exit. To test a change, save at 07:45 and compare road exits, queues on the approaches and Blue Line boardings after equal intervals in both trials.

## Reproduction

Run the [morning benchmark](../scripts/chicago-urban.mjs) from the repository root. The arguments select the layout, demand multiplier, simulated minutes, random seed and optional development market. The four entries under `busiest` give the road name, directed section ID, mean queue and largest observed queue sampled once a minute since 07:15.

```sh
node --experimental-strip-types scripts/chicago-urban.mjs starter 0.7 75 7331
node --experimental-strip-types scripts/chicago-urban.mjs urban 0.7 75 7331
node --experimental-strip-types scripts/chicago-urban.mjs urban 0.7 30 938
```

On an Intel Core Ultra 9 275HX under Node 22.23.1, the urban warm-ups took 28.6 and 27.6 seconds. The full 75-minute urban run took 90.3 seconds, about 50 times real time. Initial setup, communication with the browser and rendering are excluded.
