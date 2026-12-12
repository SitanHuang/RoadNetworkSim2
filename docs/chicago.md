# Chicago rail services

Choose the Chicago starter and open **Transit** with **U**. The 20 km square covers the Loop and parts of the North, West and South Sides. Six routes follow portions of the Chicago ‘L’. The **Loop Local** is an additional service for the game. It runs in both directions around the eight downtown stops so that the Brown, Pink and Orange lines can turn back at different stations.

| Service    | Terminals in the game         | Headway | Passengers per train |
| ---------- | ----------------------------- | ------: | -------------------: |
| Red        | Argyle – 47th/Dan Ryan        |   5 min |                  520 |
| Blue       | Jefferson Park – Austin/Blue  |   6 min |                  520 |
| Green      | Austin/Lake – 51st            |   8 min |                  400 |
| Brown      | Kimball – Quincy/Wells        |   7 min |                  440 |
| Pink       | 54th/Cermak – Clark/Lake      |   9 min |                  320 |
| Orange     | Pulaski/Orange – Adams/Wabash |   8 min |                  400 |
| Loop Local | Circuit from Clark/Lake       |   4 min |                  290 |

Red and Blue trains run around the clock. On the other five services departures are scheduled between 05:00 and 01:00. The minimum dwell is 20 seconds on the Loop Local and 25 seconds elsewhere. A train can be held longer for boarding, a signal or recovery time on the loop.

## Experiments

- **Interchange at Roosevelt.** A rider from Addison/Red to 35th/Archer can take the Red Line south and walk from Roosevelt/State to the Orange Line. Select an arriving train and compare the counts for alighting stops with the passengers' final destinations. A transfer adds a second boarding, but the passenger journey is counted once in **Statistics**.
- **West Side service.** Green and Pink trains serve the same stops between Ashland/Lake and Clark/Lake. Increase the Pink headway and compare queues on the shared section with those at 18th and Polk, where only the Pink Line runs.
- **Commuter parking.** At Jefferson Park, compare the effect of doubling parking capacity with that of running more Blue trains. Use the same morning save for both trials and inspect occupied spaces, waiting time and traffic on the Kennedy Expressway.

## Sources and simplifications

The district parking costs represent 35 minutes of driving in the Loop, 21 minutes elsewhere downtown and 25 minutes at stadiums. These are scenario assumptions for the [mode choice calculation](transit.md#trip-choice). For scale, the [Chicago meter map](https://map.chicagometers.com/) lists rates up to $7 per hour. At the [US Department of Transportation's personal travel value of $20.10 per hour](https://www.transportation.gov/sites/dot.gov/files/2025-12/Benefit%20Cost%20Analysis%20Guidance%202026%20Update%20%28Final%29.pdf#page=40), a $7 payment is equivalent to about 21 minutes of driving. The preset combines fees and time spent finding a space and walking to the destination into a single cost per trip.

Data provided by Chicago Transit Authority. Station positions are based on the [list of ‘L’ stops on the Chicago Data Portal](https://data.cityofchicago.org/Transportation/CTA-System-Information-List-of-L-Stops/8pix-ypme), with route order from the [system map](https://www.transitchicago.com/assets/1/6/ctamap_SystemMap.pdf). This independent scenario promotes exploration of public transportation and has no agency endorsement. See the [developer terms](https://www.transitchicago.com/downloads/sch_data/developers_license_agreement.htm).

The two directions at each station are represented by a single platform. The Clark/Lake subway platform is offset about 80 m west of the elevated stop to allow room for the curve. At Jackson, Roosevelt, State/Lake and Clark/Lake the platforms are joined by a common entrance. Other entrances are placed near the simplified street network. Track geometry, walking links and parking lots are estimates. On shared sections, signals are modelled separately for each line.

The [Red](https://www.transitchicago.com/assets/1/6/rail-tt_red.pdf) and [Blue](https://www.transitchicago.com/assets/1/6/rail-tt_blue.pdf) timetables provide examples of 24-hour service and daytime frequency. For this scenario, fixed headways and train capacities are used throughout the service day. Demand is generated from the simulated districts and gateways, without calibration to station counts. See [public transport](transit.md) for passenger behaviour and [rail alignment](rail.md) for running times.

## Soldier Field departures

In **City files → Chicago · Friday**, open **20:45 · Match end**. Use **Find** to locate Soldier Field. The automatic departure wave starts at 21:05. In the district inspector, choose a row under **Requested exit** to see the queues on Museum Campus Drive. Compare the [vehicles waiting to enter](road-statistics.md#vehicles-waiting-to-enter) with the cars already on the road.

The [stadium experiment](../scripts/chicago-match.mjs) reopens the 20:45 checkpoint for each of three trials and runs until 22:30. One trial adds a second lane in each direction on all three sections of Museum Campus Drive. Another adds a bus every four minutes from Roosevelt/State to the two street junctions beside Soldier Field. Bus capacity is 70 and the vehicles share the roads with other traffic.

| Trial | Peak awaiting entry | Arrived | Failed | Still driving | Shuttle boardings |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original | 543 | 972 | 725 | 10 | — |
| Two lanes per direction | 351 | 1,241 | 457 | 17 | — |
| Shuttle | 446 | 917 | 629 | 6 | 82 |

Road counts cover trips requested from Soldier Field during the trial. The peak queue was sampled every two seconds. Bus boardings cover both directions and all stops on the shuttle. Walking, transit and drives to stations are excluded from the road counts. The three trials ended with no one left in the entry queue.

The expected automatic departure volume was 1,502 in each trial, in addition to ordinary district activity. Attendance had been set when arrivals began. Actual request counts and mode choices vary as the simulation consumes random draws. A lower count of road arrivals with the shuttle therefore needs to be read alongside the change in modes. One replay per layout cannot establish which change will work best on other days.

Run `node --experimental-strip-types scripts/chicago-match.mjs` for the counts above. The [full-day report](chicago-day.md) covers all venues and vehicles.
