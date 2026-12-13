# Walking

Press W to open **Walk**. Click along a footpath or footbridge and press Enter to build it. Both ends of a bridge should land on dry ground near a street or another path. Select **Route test**, click two points and press Enter to trace the walk. Clear the trace before testing another pair.

With [Mobility](mobility.md) enabled, the preference setting changes the likelihood of walking relative to the other available modes. In the earlier model, walking is sampled before the remaining choices. Turning off short walks preserves access to public transport on foot. Teal dots represent individual pedestrians. The panel totals cover walking-only journeys, since access to a stop and transfers are accounted for in transit statistics.

## Network

Streets and avenues have a sidewalk on each side. Both can be walked in either direction, even along one-way roads and bridges. A sidewalk follows the bends in the road at an offset of 1.5 m beyond the traffic lanes. At a junction, adjacent sidewalks meet at the corners and a crosswalk spans each accessible street or avenue. Zoom in with **Walk** selected to see the crossings. At the end of a cul-de-sac, pedestrians can walk round the end of the road.

Surface expressways, ramps and water interrupt a walk. A footbridge can span those barriers. Only its ends connect to the rest of the network, so crossing underneath the span does not create an interchange. Hand-drawn paths can cross local streets and their ends connect to the nearest accessible link within 35 m.

Walks begin and end at the chosen driveways, with district centres used when a driveway is unavailable. A sidewalk or path within 100 m can be reached on foot. A short walk of up to 120 m between sites inside a block can go directly across open ground. Direct access across open ground is also allowed when one end is too far from any path. These connections cannot cross a street centreline.

The walking distance and time are calculated along the same path used on the map, including crossings and the final approach to a stop. A bounded shortest-path search is used for this route. Each pedestrian completes the assigned walk even if the path is subsequently edited. Signal delays, interactions with vehicles at crossings and crowding on sidewalks are omitted.

## Assumptions

England's [2024 National Travel Survey](https://www.gov.uk/government/statistics/national-travel-survey-2024/nts-2024-mode-share-and-multi-modal-trips) and the [Department for Transport evidence review](https://assets.publishing.service.gov.uk/media/69ce2f2fb5210036050bc6d8/dft-better-connected-supporting-evidence.pdf#page=35) report walking shares of 81% for trips under a mile and 36% for trips of one to two miles. A logistic curve has been fitted through the band midpoints as a game approximation. The 4 km search budget keeps the work local. These parameters are uncalibrated for individual cities.

The assumed speed of 1.35 m/s is at the upper end of the confidence interval for the usual outdoor pace of healthy adults in [Murtagh et al. (2021)](https://pubmed.ncbi.nlm.nih.gov/33030707/). The same speed is used for access to public transport.

## Station walk access

Open **Transit → Stops**, select a stop and choose **Walk access**. The 400 m bus and 800 m rail bands are reference distances. Choose 1,600 m or 2,500 m to examine more distant entrances. The setting affects only the map and coverage figures. The [transit model](transit.md#walking-distance-and-mode-choice) assigns greater cost to longer walks.

A filled point indicates an entrance in range. A hollow point indicates a longer walk. A cross indicates that no route was found within the 2,500 m station search. The route could be longer or the paths could be disconnected. Use **Walk → Route test** to trace a walk up to 4 km. Click a marker to trace the walk or select a district to compare its entrances. The length of the path from the street entrance to the platform is included.

The [access report](../src/transit/access.ts) uses the same driveways as [district trip generation](../src/core/demand.ts). For a district without driveways, the planner’s fallback point is marked with an asterisk in the district list. Each district contributes a share of its current residents or jobs equal to the fraction of its entrances in range. For example, if two of nine entrances serve a housing district with 3,960 residents, the estimate is 880 residents. The upper count includes only entrances inside the circle. The district denominator includes entrances outside the circle as well.

Service frequency, actual departures and transfers are excluded. A resident can have access to several stops, so adding their estimates would count some people more than once. Select a line and open **Riders** to check boardings.

## Footbridge trial at 阜成门

In **Beijing · Inner city**, select 阜成门 on Line 2. Choose **Walk access → Build walking link → Footbridge**. The solid segments are tested on a temporary copy of the pedestrian network. A square marks the station entrance. Zoom in to see which sidewalk a bridge would reach. Hold **Alt** to avoid snapping. Press **Esc** to clear a draft, or **Enter** to build. Use **Ctrl+Z** and **Ctrl+Y** to compare the two layouts.

The [offline browser check](../scripts/station-play.mjs) includes two trials. A bridge from (15310, 11709) to (15520, 11709) adds no entrances because the ends lie on isolated stretches of sidewalk. Starting farther west at (15250, 11709) and ending at the station entrance (15610, 11820) increases the number in walking range from 23 to 30 of the 53 inside the circle. The bridge is left for the player to build.

In the original trial with an 800 m rail cutoff, the [morning comparison](../scripts/beijing-footbridge.mjs) starts both layouts at 07:15 with seed 7331 and crash generation disabled. First boardings at 阜成门 were counted from 07:15 to 09:45. Transfers were excluded.

| Origin   | Entrances in range before |  After | First boardings before | After |
| -------- | ------------------------: | -----: | ---------------------: | ----: |
| 阜外医院 |                    0 of 9 | 4 of 9 |                      0 |     0 |
| 百万庄   |                    0 of 8 | 1 of 8 |                      0 |    11 |
| 月坛北里 |                    0 of 9 | 2 of 9 |                      0 |    24 |

Both runs use the same initial seed. After the first change in travel choices, later random draws can be used for different trips. Citywide road entry timeouts increased from 146 to 152 in this pair of runs. A single pair cannot establish whether the link reduces congestion. For a [paired comparison](comparison.md#fuchengmen-footbridge) of the same departures under both layouts, enable **Include walking and scheduled transit**.
