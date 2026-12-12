# Walking

Press W to open **Walk**. Click along a footpath or footbridge and press Enter to build it. Both ends of a bridge should land on dry ground near a street or another path. Select **Route test**, click two points and press Enter to trace the walk. Clear the trace before testing another pair.

The preference setting multiplies the probability of walking the entire trip. A person who walks is removed from the stream of potential car and public transport passengers. Turning off short walks preserves access to public transport on foot. Teal dots represent individual pedestrians. The panel totals cover walking-only journeys, since access to a stop and transfers are accounted for in transit statistics.

## Network

Streets and avenues have a sidewalk on each side. Both can be walked in either direction, even along one-way roads and bridges. A sidewalk follows the bends in the road at an offset of 1.5 m beyond the traffic lanes. At a junction, adjacent sidewalks meet at the corners and a crosswalk spans each accessible street or avenue. Zoom in with **Walk** selected to see the crossings. At the end of a cul-de-sac, pedestrians can walk round the end of the road.

Surface expressways, ramps and water interrupt a walk. A footbridge can span those barriers. Only its ends connect to the rest of the network, so crossing underneath the span does not create an interchange. Hand-drawn paths can cross local streets and their ends connect to the nearest accessible link within 35 m.

Walks begin and end at the chosen driveways, with district centres used when a driveway is unavailable. A sidewalk or path within 100 m can be reached on foot. A short walk of up to 120 m between sites inside a block can go directly across open ground. Direct access across open ground is also allowed when one end is too far from any path. These connections cannot cross a street centreline.

The walking distance and time are calculated along the same path used on the map, including crossings and the final approach to a stop. A bounded shortest-path search is used for this route. Each pedestrian completes the assigned walk even if the path is subsequently edited. Signal delays, interactions with vehicles at crossings and crowding on sidewalks are omitted.

## Assumptions

England's [2024 National Travel Survey](https://www.gov.uk/government/statistics/national-travel-survey-2024/nts-2024-mode-share-and-multi-modal-trips) and the [Department for Transport evidence review](https://assets.publishing.service.gov.uk/media/69ce2f2fb5210036050bc6d8/dft-better-connected-supporting-evidence.pdf#page=35) report walking shares of 81% for trips under a mile and 36% for trips of one to two miles. A logistic curve has been fitted through the band midpoints as a game approximation. The 4 km search budget keeps the work local. These parameters are uncalibrated for individual cities.

The assumed speed of 1.35 m/s is at the upper end of the confidence interval for the usual outdoor pace of healthy adults in [Murtagh et al. (2021)](https://pubmed.ncbi.nlm.nih.gov/33030707/). The same speed is used for access to public transport.
