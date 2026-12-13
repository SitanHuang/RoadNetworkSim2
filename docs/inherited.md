# Inherited cities

In **City files → Inherited cities**, choose a city type. The highlighted road in the preview is a useful place to start looking for queues. **Another layout** generates a new street plan. To repeat a layout, enter the number beside the city name under **Layout number**, then press **Preview**. Select **Start at 07:45** to save the current city and run the first half hour of traffic in the new one.

The same city type and number give you the same starting layout in this version. Departures and driver decisions vary between runs. Export the city if you want to preserve its current state.

| City type | Starting conditions | An experiment to try |
| --- | --- | --- |
| Mill town | A single bridge connects riverside mills to postwar housing. | Add a pedestrian crossing near the mills. Compare it with a second bridge for goods traffic. |
| Railway city | A regional train serves three stations. One viaduct links the two sides of the line. | Time a trip to Exchange from Southgate. Try a feeder bus or a new crossing. |
| Coastal towns | Three settlements share a coastal road and a bus service. The ridge rises sharply inland. | Check the grade of an inland bypass before deciding where to put a tunnel. |
| Motor suburbs | A radial avenue meets the belt road at a signal. | Divert through traffic above or below the avenue. Check the next junction into Central. |

These are open cities. There are no required projects or scores.

## Generation

Each [layout](../src/inherited/layouts.ts) represents one stage in the development of a fictional city. The history is a premise. Earlier years are not simulated. The layout number seeds a separate random sequence for terrain, street geometry, block use, occupancy, external traffic and service frequency.

Local streets are drawn around blocks at varying depths from a common axis, such as a rail alignment or waterfront. The [survey](../src/inherited/survey.ts) is converted to ordinary editable roads, named districts, zones and a 25 m terrain grid. The routes and vehicles that produce queues come from the normal simulation. No opening congestion is scripted.

The starting demand multipliers are 0.72 for the mill town, 0.73 for the railway city, 0.92 for the coast and 0.63 for the suburbs. These are gameplay settings chosen after morning runs on several layouts. They can be changed in the city settings. The population in the preview is measured before the opening commute, so it can differ from the population at 07:45.
