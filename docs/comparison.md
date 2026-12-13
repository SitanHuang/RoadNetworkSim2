# Plan comparison

Open **Statistics → Compare plans** and pin plan A before making edits. Return to the same dialog after editing plan B. For a single change already made, choose **Use previous layout**. The last layout or service edit is taken from the undo history. Changes to names or colours are skipped. To compare several edits together, pin A before the first one. Both options capture the current trip multiplier and scheduled event waves. With the last-edit shortcut, the earlier occupancy and gateway settings come from the undo history.

To use an earlier save, click **Choose saved plans**. Select the reference for A and use the current map or a second save for B. Demand, scheduled event waves, the default simulation day and the market for expansion estimates come from A. The open city and both saves are left unchanged.

Use two versions of the same city. Zones, junctions and transit lines are paired by ID, so two places with the same name can still count as different places. **Check the maps** appears if B has lost all the junction IDs from A or all its zone IDs. It also appears if a junction has moved or the bounding boxes of two zones with the same ID no longer overlap. A deliberate edit can cause this warning. Two independent copies of a city can also reuse IDs for different additions without a warning.

The comparison runs in a separate offline worker. You can close the window and keep editing. When B is the current map, the tables are hidden after a layout or service edit. Run again to include the changes. When B is a save, the results remain available after edits and the tables have no links to the current map.

If only the trial settings have changed, restoring those settings reveals the earlier result. **Cancel run** stops the worker. Switching cities, replacing or clearing the plans, or reloading the page discards the comparison.

## Trial design

Both networks start empty. The requests on both networks come from a single draw of demand for A, including trips to or from a gateway. Departure time, origin and destination zones, purpose, fallback vehicle class, routing profile and driver preferences are paired. Drivers choose routes under each plan's restrictions and congestion, so they can arrive by different roads.

If a road is divided or replaced, a driveway is matched to the closest available driveway in the same zone. A junction that still serves the zone is retained where possible, with another nearby junction as a fallback. A deleted zone has no access, and so its requests still count toward the total. Imported regional trips retain their original junction IDs.

After a frontage split, the original zone ID stays on the largest part. Other parts retain a reference to the zone they came from. The [entrance match](../src/experiment/access.ts) uses the nearest driveway across those parts and assigns the trip to its zone in B. Results by origin retain the zone from A. A change in driveway spacing can still move an entrance.

Growth, rain and incident generation are disabled during the run. Adding a new destination to B alone produces no additional demand. A comparison measures short-term changes under fixed demand. It cannot predict relocation or induced travel. Return trips are sampled from A without matching them to individual outward journeys.

## District impacts

With all modes enabled, choose a district under **District impacts** or leave the selector on **Citywide**. To isolate a neighbourhood after pinning A, draw its boundary before running the trial. In the [district comparison](../src/experiment/districts.ts), B’s boundaries apply to both plans. A zone is assigned by its centre in A, or by its centre in B if it is new. Parts of a split zone stay with their original centre.

**Trips from here** covers departures from zones in the selected area, including trips from a zone later removed in B. External origins count only in the citywide result. Each request is followed to its own deadline. A short window can yield few journeys from a particular neighbourhood.

**Access at window end** is estimated from the two networks when the departure window closes, before the remaining trips have been followed to their deadlines. Even a district with no departures can be assessed. The [access estimates](land-access.md) use weighted travel time and a sample of opportunities on larger maps. A change in the number or location of jobs can affect both the opportunities and the sample.

The same resident weights from A are used for both plans, so a fall in population alone cannot remove a neighbourhood’s influence on the mean. Workers within 45 minutes are averaged across jobs in A. Only zones with a corresponding use in B receive a weight. For a split, the original weight is divided between parts with the same use in proportion to occupancy, or capacity if all are vacant. A dash means there is no corresponding population or no trip sample.

Car dependence is the average share of weighted job access lost without a car, computed at each home before averaging. It can be low where access is poor by every mode, so check the two weighted job counts as well. Noise and severance are relative indices from 0 to 100. Higher scores indicate greater exposure to road traffic or longer walking detours.

**Existing use** and **Expansion potential** cover the full inventory of each plan, including additions and removals. Land value and demand pressure in these rows are weighted by site area across housing, offices, shops and industry. The land index has a separate citywide mean of 100 in each plan, so a change measures relative standing. The index at homes uses the reference residents instead.

Pressure estimates the share of current capacity in demand if district holds were lifted. The market size is fixed when A is pinned. Access, competition between sites and the balance between workers and jobs affect pressure. Extra residents and jobs estimate how many more places construction could support at the density limit if demand held. District holds and capacity locks prevent expansion. The estimates assume construction is enabled and ignore the current budget, pace and time to build. No new traffic from expansion is included.

## Mode choice

**Include walking and scheduled transit** is selected by default. Clear the checkbox for a **Roads only** trial. Timetable edits, pedestrian links and local parking changes have no effect on mode choice in a roads-only trial. With all modes selected, each plan retains its own walking settings and scheduled services. With [Mobility](mobility.md) enabled, travellers choose among the feasible modes together. Otherwise walking is sampled before transit. Both plans use the same preference draws for a given request. For instance, if the trip is short enough to walk in B, the next traveller in B still has the same preferences as their counterpart in A. Service availability, parking occupancy, road queues and actual waiting times can differ.

Under **Mode choice by origin**, select a zone or external connection to filter the two mode tables. The upper table counts each request once under each plan. Transfers between metro lines count as Metro, while a bus followed by a metro counts as Mixed transit. Drivers who park before boarding count as Park and ride. Bus covers scheduled services. With Mobility enabled, local private car and taxi choices appear separately. Road covers other road trips and No usable mode counts requests with no feasible option at departure. A removed zone or external connection appears under No endpoint.

Each row in the lower table follows a group of travellers through both plans. For instance, Road in A and Metro in B means that all travellers on this row would drive or use another road vehicle in A and take the metro in B. The arrivals column counts those who reached the destination within their own deadline. Capped times are means in seconds across the entire row. Walking, waiting, transfers and any initial driving leg count towards elapsed time. Scheduled buses use road space but generate no additional passenger requests. A rider still on board at the deadline is unfinished. A rider who abandoned the queue before the deadline is counted as failed.

A separate random stream is used for each departure in the [experiment worker](../src/experiment/compare.ts). A walk or transit choice is recorded at assignment. The arrival is recorded after the last leg. Parking and intermediate boardings therefore cannot count as arrivals. Only the aggregate [outcomes](../src/experiment/outcomes.ts) are returned to the interface. The live city and its saved journeys are unchanged.

## Transit service

**Service changes** lists edited lines before a run. In the results, these lines come first in the **Transit service** selector. The same line ID is used to pair the two plans, so a line deleted and redrawn with the same name appears twice. A dash can mean the line is absent from one layout or that there were no observations for a mean or peak. The origin filter below the line table applies only to mode choice.

Both directions are included in the [line measurements](../src/experiment/lines.ts). The reporting window includes the first instant and ends just before the stated end time. The individual deadlines used for arrival statistics do not extend it.

| Measure | Interpretation |
| --- | --- |
| Headway | Scheduled minutes between departures in one direction. |
| Departures | Actual starts at either terminal or at stop 1 on a loop. |
| Stop departures | Departures from all boarding stops, including those with no passengers. |
| Requests using line | Journeys requested in the window and assigned to this line. A transfer counts on each line used. |
| Boardings | People who boarded in the window, including anyone already waiting at the start. |
| Denied boardings | Attempts to board a full vehicle. One passenger can be denied several times. |
| Mean wait | Seconds from arrival at the platform to boarding, averaged over those who boarded. |
| Mean load | Sum of passengers aboard at stop departures divided by the sum of available capacity at those departures. |
| Peak aboard | Largest number aboard a single vehicle at any stop departure. |
| Warm-up coverage | Share of boarding stops with at least one departure before the window, counted separately by direction. |

For example, a passenger who requests a trip at 07:44 and boards at 07:46 contributes a boarding and their wait to a 07:45–08:00 window. Their request belongs to an earlier period. A passenger who requests a trip at 07:59 and boards at 08:02 contributes a request to the same window. A change of lines can alter the line totals even if the traveller still uses the metro under both plans.

On a long line, the first departure at a distant stop can occur well after the first dispatch. The guide above the run button uses the largest scheduled offset to a boarding stop in B plus one headway. The shortcut rounds this estimate up to the next quarter hour with a maximum of 60 minutes. Check the operating hours and warm-up coverage in both plans. Full coverage alone does not establish that queues have settled.

### Beijing Line 2

In **Beijing · Inner city**, change the headway of **2号线** from three minutes to two, then choose **Use previous layout**. Check the headways under **Service changes**. Compare 07:45–08:00 on Day 1 with 45 minutes of warm-up, a 30-minute limit and seed 1729.

The [replay script](../scripts/headway-study.mjs) uses the initial populations before the opening half hour of growth, so the in-game results can differ. Run `node --experimental-strip-types scripts/headway-study.mjs 1729 45` for this trial. Both plans received 7,327 requests citywide.

| Line 2, both directions | A · 3 min | B · 2 min |
| --- | ---: | ---: |
| Departures at stop 1 | 10 | 14 |
| Stop departures | 180 | 269 |
| Requests using line | 475 | 500 |
| Boardings | 402 | 435 |
| Denied boardings | 0 | 0 |
| Mean wait (s) | 86.6 | 60.4 |
| Mean load | 1.36% | 0.97% |
| Peak aboard | 38 | 29 |

The shorter headway reduced the mean wait on Line 2 by 26.2 seconds. Across the city, the capped mean rose from 875.6 to 882.0 seconds. The two means cover different groups of people. A change that saves time for people boarding one line can coincide with longer trips elsewhere. Repeat with other seeds before drawing a citywide conclusion.

With 30 minutes of warm-up the mean waits were 140.8 and 167.9 seconds. The first trains take over 30 minutes to reach the last boarding stops on the loop, so both measurements include passengers who waited for the initial service. Changing the warm-up also changes how many random draws precede the reporting window. The 30-minute run had 7,369 requests, paired within that run only.

## Parking experiment

Run `node --experimental-strip-types scripts/parking-trial.mjs` to compare a full day in Northmoor. Both plans use the same departures from midnight with seed 1729, no warm-up and a 60-minute limit. The fee in plan B is 5 per visit. At the default value of time, that adds 15 weighted minutes to parking away from home. In the game, pin the original layout, change **City → Mobility → Parking fee per visit**, then leave **Include walking and scheduled transit** selected and select Day 1 at midnight with a duration of 1,440 minutes, zero warm-up and a 60-minute trip limit. The script uses the initial layout before the game’s opening half hour of development.

| Northmoor, 76,159 requests | Free parking | Fee of 5 |
| --- | ---: | ---: |
| Private car | 52,126 | 42,448 |
| Walk | 14,307 | 21,186 |
| Taxi | 2,331 | 4,343 |
| Transit including park and ride | 3,367 | 4,149 |
| Other road traffic | 260 | 260 |
| No usable mode | 3,768 | 3,773 |
| Arrivals within 60 minutes | 72,174 | 72,178 |
| Mean elapsed time for those arrivals | 11.54 min | 13.89 min |

In this run, walking accounted for the largest increase in trips. Transit choices rose by 782 while private car trips fell by 9,678. The fee enters the mode decision only, so the increase in elapsed time reflects changes in journeys and traffic. The results describe one seed in a simulated city and should not be used to predict a real parking policy.

## Time window

In **Compare plans**, **Simulation duration** defaults to 1,440 minutes (24 hours) from midnight on the simulation day in A. On Day 1, Day 2 is selected so that warm-up can begin at 23:00 on Day 1. The measured period excludes warm-up and any additional time for the last trips to finish. In an all-mode trial both parking inventories start empty and arrival error estimates need four observations for a section. The warm-up defaults to 60 minutes in the game and is shortened if it would extend before day one. Warm-up trips load the network and are excluded from the departure totals. They contribute to queue measurements while they remain on the road during the reporting period. [FHWA Traffic Analysis Toolbox, volume III, appendix C](https://ops.fhwa.dot.gov/trafficanalysistools/tat_vol3/sectapp_c.htm) discusses choosing a warm-up from the time needed for network loading. A large network may need a longer interval.

All requests within the selected departure window are counted, including those still waiting for space. Each request has its own deadline, which defaults to 90 minutes after its scheduled start in the game. Background demand continues beyond the window while the measured trips are followed, so the final departures encounter traffic too.

## Measures

| Measure | Interpretation |
| --- | --- |
| Capped mean | Mean seconds across all requests. Trips without a timely arrival are assigned the full time limit. |
| Unserved | Count of failed and unfinished trips at their deadlines. |
| Failed | Trips with no usable route or abandoned during the wait. |
| Still travelling or waiting | Trips unresolved when their allowance expired, including vehicles waiting to enter. |
| Arrival mean and P90 | Elapsed time from the scheduled start for completed trips, including the entry queue. P90 is the 90th percentile of those times. |
| Paired change | Mean change for the same travellers arriving under both plans. |
| Origin impact | Difference in total capped minutes for all departures from that zone or gateway. |

A positive change means more time or more unserved trips under B. The capped mean and the unserved count should be read together, since arrival times alone can improve when a plan cuts off a slow zone. Increasing the limit helps distinguish long regional trips from failures.

The seed is fixed between A and B. Repeat the run with several different seeds to see whether the effect holds across demand realisations. The game reports a single paired trial each time. For formal alternatives analysis, [FHWA Traffic Analysis Toolbox, volume III, chapter 6](https://ops.fhwa.dot.gov/publications/fhwahop18036/chapter6.htm) recommends replicated runs and analysis of variability.

## Signal approaches

The junction selector includes approaches with queue observations or greens that began with a queue, plus junctions with an edited control, main axis, timing or incoming connection. At least one plan must have a signal there. Edited junctions come first. Within each group, junctions are ranked by the sum of absolute changes in queue time across their arms. Increases and decreases on different arms therefore contribute separately to the ranking.

For each arm, **From** gives the upstream junction. If the signed road ID or either endpoint differs between the plans, the arms occupy separate rows. A dash denotes a missing arm. Queue totals for the junction include all arms in each plan.

**Missed A** and **Missed B** give [missed greens](junctions.md#missed-greens) out of completed greens that began with a queue. Each approach counts separately, even for arms sharing green. **0 / 0** means no qualifying green ended in the period. **No signal** indicates another form of control. The queue columns give vehicle-minutes estimated from ten-second readings. Both measurements cover the departure window. The additional time allowed for individual trips to finish contributes only to the trip outcomes.

### Spillback

A separate table lists the largest changes in [blocked entries](road-statistics.md#spillback), including at junctions without signals. Counts are taken every ten seconds during the departure window. A section is paired only when the signed road ID and both junction IDs agree. Unpaired sections follow paired sections in the ranking. A dash identifies a section missing from one layout. Click the junction where entry was blocked to inspect the upstream approaches.

In the [short approach test](../test/experiment.test.ts), a 46 m section ends at a signal on a 90-second cycle. With 60% of the cycle assigned to the crossing street, the queue crossed the section boundary in 36 of 60 readings. At 25%, it crossed in 4 of 60. This test includes no traffic on the crossing street. With opposing demand, check missed greens and queue time on the other approaches too.

### Roosevelt Road

Open Chicago at 18:30 on Friday. Under **Statistics → 1h → Missed greens**, inspect junction 3275 on W Roosevelt Rd. Change **Main share** from 50% to 60%. In **Statistics → Compare plans**, select **Use previous layout**. Clear **Include walking and scheduled transit** for the roads-only trial. Set the start to Day 1 at 18:30 and run a 15-minute comparison with a five-minute warm-up and a 30-minute deadline. Both plans start with empty roads at 18:25, so the result can differ from the live Friday queues.

| Seed | Requests | Misses A | Misses B | Queue A (veh·min) | Queue B (veh·min) | Citywide capped mean B − A (s) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1729 | 2,988 | 15 / 30 | 12 / 30 | 266.5 | 234.7 | +0.9 |
| 1730 | 2,998 | 17 / 34 | 12 / 31 | 317.8 | 266.8 | −0.1 |
| 1731 | 2,836 | 16 / 29 | 12 / 27 | 336.5 | 293.5 | +7.4 |

In all three runs the total queue time at junction 3275 fell. The citywide change varied in sign. For seed 1729, queue time on the exit ramp alone rose from 8.7 to 16.3 vehicle-minutes. The [replay script](../scripts/green-plans.mjs) prints the underlying queue counts in ten-second units.

```sh
node --experimental-strip-types scripts/green-plans.mjs 1729 1730 1731
```

## Fuchengmen footbridge

In **Beijing · Inner city**, build the [footbridge to 阜成门](walking.md#footbridge-trial-at-阜成门) from (15250, 11709) to the station entrance. Select **Statistics → Compare plans → Use previous layout**, then leave **Include walking and scheduled transit** selected. Set the start to Day 1 at 07:45 and the seed to 7331. Select a 15-minute duration, five-minute warm-up and 30-minute limit. Select 月坛北里 in the origin list to compare trips on foot with those by metro.

The citywide figures below were measured at revision `22fc5ca` with the [replay script](../scripts/footbridge-plans.mjs), the initial zone populations and a demand multiplier of 0.55. The city in the game has already grown for 30 minutes by the time it opens at 07:45, so the requests in a new game can differ from those in the table.

```sh
node --experimental-strip-types scripts/footbridge-plans.mjs 7331 7332 7333
```

| Seed | Requests | Road to walk | Road to metro | Metro to road | Arrived A | Arrived B | Mean capped time B − A (s) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 7331 | 7,425 | 23 | 7 | 4 | 7,129 | 7,128 | −1.0 |
| 7332 | 7,506 | 16 | 4 | 1 | 7,263 | 7,287 | −7.7 |
| 7333 | 7,574 | 19 | 7 | 3 | 7,302 | 7,306 | −6.4 |

More people switched from road travel to walking than to metro in all three runs. The citywide mean fell slightly in each run, but the number arriving by the deadline fell by one in the first and rose by 24 and four in the others. In the first run, only 12 of the 23 people who switched to walking arrived within 30 minutes. All 23 arrived on time by road under A. A footbridge can make a longer walk possible even when driving would be faster.

For a control run at the same revision, both plans used the original layout and seed 7331. All 7,425 requests retained their mode. Both plans had 7,129 timely arrivals, two failures and 294 unfinished trips. The mean difference in paired arrival times was zero.

After the [lane choice changes](model.md), seed 7331 produced the same 7,425 requests. In that run, 23 switched from road travel to walking, seven from road travel to metro and three from metro to road. The number arriving within 30 minutes increased from 7,120 to 7,129. Small differences in merging can affect trips elsewhere on the network.

## Short approach lanes

The [widening study](../scripts/widening-study.mjs) uses the same 46 m approach and leaves the signal timing unchanged. Compare three layouts with the same demand. The original street has one lane per direction. The second layout adds a lane on the short approach. The third carries the second lane through the junction to the end of the route.

| Seed | Trips | Blocked readings by layout | Arrivals within six minutes by layout |
| --- | ---: | ---: | ---: |
| 45 | 112 | 36 / 29 / 13 | 82 / 49 / 112 |
| 46 | 99 | 38 / 33 / 4 | 99 / 45 / 99 |
| 47 | 116 | 40 / 35 / 14 | 52 / 22 / 116 |
| 48 | 122 | 35 / 34 / 7 | 77 / 33 / 122 |
| 49 | 91 | 34 / 33 / 4 | 91 / 57 / 91 |

Each run includes 60 readings at the start of the 46 m section. There is no side street here. In the first layout the count measures how often the queue extended across a section boundary. The other layouts have a lane transition at that point. The added lane allowed more cars to wait on the approach, so drivers encountered fewer blocked entries. When both lanes had to merge immediately at the signal, repeated stops and restarts reduced discharge. The six-minute deadline magnifies that difference since a small delay can push a whole group of arrivals past it. The penalty in this layout depends on the [lane and reservation rules](model.md). These figures describe the simulation and should not be used to predict the capacity of a real junction.
