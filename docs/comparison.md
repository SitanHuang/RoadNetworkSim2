# Road plan comparison

Open **Statistics → Compare plans** and pin plan A before making edits. Return to the same dialog after editing plan B. To test a single edit already made, use the layout before the last edit. Both options capture the current trip multiplier and scheduled event waves. With the last-edit shortcut, the earlier occupancy and gateway settings come from the undo history.

The comparison runs in a separate offline worker. You can close the window, keep editing and reopen the results. Each result refers to the revision of B at the start of that run. Cancel stops the worker. Switching cities, clearing the reference or reloading the page discards the comparison.

## Trial design

The two road simulations start empty. The requests on both networks come from a single draw of demand for A, including trips to or from a gateway. Departure time, origin and destination districts, purpose, vehicle class, routing profile and driver preferences are paired. Drivers choose routes under each plan's restrictions and congestion, so they can arrive by different roads.

If a road is divided or replaced, a driveway is matched to the closest available driveway in the same district. A junction that still serves the district is retained where possible, with another nearby junction as a fallback. A deleted district has no access, and so its requests still count toward the total. Imported regional trips retain their original junction IDs.

Growth, rain, incident generation, walking and transit are disabled during the run. Changes to the layout or restrictions can affect access. Adding a new destination to B alone produces no additional demand. A comparison therefore measures a short-term road intervention under fixed demand. It cannot predict relocation, induced travel or shifts between transport modes.

## Time window

The warm-up defaults to five minutes and is shortened if it would extend before day one. Warm-up trips load the network and are excluded from the departure totals. They contribute to queue measurements while they remain on the road during the reporting period. [FHWA Traffic Analysis Toolbox, volume III, appendix C](https://ops.fhwa.dot.gov/trafficanalysistools/tat_vol3/sectapp_c.htm) discusses choosing a warm-up from the time needed for network loading. A large network may need a longer interval.

All requests within the selected departure window are counted, including those still waiting for space. Each request has its own deadline, by default 30 minutes from its scheduled start. Background demand continues beyond the window while the measured trips are followed, so the final departures encounter traffic too.

## Measures

| Measure | Interpretation |
| --- | --- |
| Capped mean | Mean seconds across all requests. Trips without a timely arrival are assigned the full time limit. |
| Unserved | Count of failed and unfinished trips at their deadlines. |
| Failed | Trips with no usable route or abandoned during the wait. |
| Still travelling or waiting | Trips unresolved when their allowance expired, including vehicles waiting to enter. |
| Arrival mean and P90 | Elapsed time from the scheduled start for completed trips, including the entry queue. P90 is the 90th percentile of those times. |
| Paired change | Mean change for the same drivers arriving under both plans. |
| Origin impact | Difference in total capped minutes for all departures from that district or gateway. |

A positive change means more time or more unserved trips under B. The capped mean and the unserved count should be read together, since arrival times alone can improve when a plan cuts off a slow district. Increasing the limit helps distinguish long regional trips from failures.

The seed is fixed between A and B. Repeat the run with several different seeds to see whether the effect holds across demand realisations. The game reports a single paired trial each time. For formal alternatives analysis, [FHWA Traffic Analysis Toolbox, volume III, chapter 6](https://ops.fhwa.dot.gov/publications/fhwahop18036/chapter6.htm) recommends replicated runs and analysis of variability.

## Signal approaches

The junction selector includes approaches with queue observations or greens that began with a queue, plus junctions with an edited control, main axis, timing or incoming connection. At least one plan must have a signal there. Edited junctions come first. Within each group, junctions are ranked by the sum of absolute changes in queue time across their arms. Increases and decreases on different arms therefore contribute separately to the ranking.

For each arm, **From** gives the upstream junction. If the signed road ID or either endpoint differs between the plans, the arms occupy separate rows. A dash denotes a missing arm. Queue totals for the junction include all arms in each plan.

**Missed A** and **Missed B** give [missed greens](junctions.md#missed-greens) out of completed greens that began with a queue. Each approach counts separately, even for arms sharing green. **0 / 0** means no qualifying green ended in the period. **No signal** indicates another form of control. The queue columns give vehicle-minutes estimated from ten-second readings. Both measurements cover the departure window. The additional time allowed for individual trips to finish contributes only to the trip outcomes.

### Roosevelt Road

Open Chicago at 18:30 on Friday. Under **Statistics → 1h → Missed greens**, inspect junction 3275 on W Roosevelt Rd. Change **Main share** from 50% to 60%. In **Statistics → Compare plans**, select **Use previous layout**. Run a 15-minute comparison with a five-minute warm-up and a 30-minute deadline. Both plans start with empty roads at 18:25, so the result can differ from the live Friday queues.

| Seed | Requests | Misses A | Misses B | Queue A (veh·min) | Queue B (veh·min) | Citywide capped mean B − A (s) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1729 | 2,988 | 14 / 30 | 11 / 32 | 244.2 | 193.5 | +2.3 |
| 1730 | 2,998 | 17 / 32 | 16 / 32 | 298.3 | 222.5 | −0.8 |
| 1731 | 2,836 | 17 / 29 | 14 / 30 | 308.2 | 226.8 | +8.4 |

In all three runs the total queue time at junction 3275 fell. The citywide change varied in sign. For seed 1729, queue time on the exit ramp alone rose from 9.2 to 13.7 vehicle-minutes. The [replay script](../scripts/green-plans.mjs) prints the underlying queue counts in ten-second units.

```sh
node --experimental-strip-types scripts/green-plans.mjs 1729 1730 1731
```
