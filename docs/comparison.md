# Road plan comparison

Open **Statistics → Compare plans** and pin plan A before making edits. Return to the same dialog after editing plan B. To test a single edit already made, use the layout before the last edit. Both options capture the current trip multiplier and scheduled event waves. With the last-edit shortcut, the earlier occupancy and gateway settings come from the undo history.

The comparison runs in a separate offline worker. You can close the window, keep editing and reopen the results. Each result refers to the revision of B at the start of that run. Cancel stops the worker. Switching cities, clearing the reference or reloading the page discards the comparison.

## Trial design

The two road simulations start empty. The requests on both networks come from a single draw of demand for A, including trips to or from a gateway. Departure time, origin and destination districts, purpose, vehicle class, routing profile and driver preferences are paired. Drivers choose routes under each plan's restrictions and congestion, so they can arrive by different roads.

If a road is divided or replaced, a driveway is matched to the closest available driveway in the same district. A junction that still serves the district is retained where possible, with another nearby junction as a fallback. A deleted district has no access, and so its requests still count toward the total. Imported regional trips retain their original junction IDs.

Growth, rain, incident generation, walking and transit are disabled during the run. Changes to the layout or restrictions can affect access. Adding a new destination to B alone produces no additional demand. A comparison therefore measures a short-term road intervention under fixed demand. It cannot predict relocation, induced travel or shifts between transport modes.

## Time window

The warm-up defaults to five minutes and is shortened if it would extend before day one. Warm-up trips load the network and are excluded from the reported sample. [FHWA Traffic Analysis Toolbox, volume III, appendix C](https://ops.fhwa.dot.gov/trafficanalysistools/tat_vol3/sectapp_c.htm) discusses choosing a warm-up from the time needed for network loading. A large network may need a longer interval.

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
