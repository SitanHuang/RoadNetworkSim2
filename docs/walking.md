# Walking

Open **Walk** with W. Click along a footpath or footbridge and press Enter to build it. Both ends of a bridge should land on dry ground near a street or another path. Select **Route test**, click two points and press Enter to trace the walk. Clear the trace before testing another pair.

The preference setting multiplies the probability of walking the entire trip. A person who walks is removed from the stream of potential car and public transport passengers. Turning off short walks preserves access to public transport on foot. Teal dots represent individual pedestrians. The panel totals cover walking-only journeys, since access to a stop and transfers are accounted for in transit statistics.

## Network

Sidewalks are assumed on streets and avenues in both directions, including one-way roads and their bridges. Surface expressways, ramps and water interrupt a walk. A footbridge can span those barriers. Its ends connect to the rest of the network, so crossing underneath the span does not create an interchange.

Pedestrian links are sampled every 40 m at most. The ends of hand-drawn paths join nearby links within 35 m. A journey starts and ends at the chosen driveways, with district centres used when a driveway is unavailable. Access to nearby sidewalks is allowed within 100 m. A short direct walk of up to 120 m is allowed within a block. A direct walk can also be used where no sidewalk is close to one end. All of these connectors are checked for barriers.

A bounded shortest-path search is used for longer walks. Each pedestrian follows the assigned polyline and completes the trip even if the path is subsequently edited. The offsets along the curb are schematic. Pedestrians do not interact with vehicles at crossings or with one another in crowds.

## Assumptions

England's [2024 National Travel Survey](https://www.gov.uk/government/statistics/national-travel-survey-2024/nts-2024-mode-share-and-multi-modal-trips) and the [Department for Transport evidence review](https://assets.publishing.service.gov.uk/media/69ce2f2fb5210036050bc6d8/dft-better-connected-supporting-evidence.pdf#page=35) report walking shares of 81% for trips under a mile and 36% for trips of one to two miles. A logistic curve has been fitted through the band midpoints as a game approximation. The 4 km search budget keeps the work local. These parameters are uncalibrated for individual cities.

The assumed speed of 1.35 m/s is at the upper end of the confidence interval for the usual outdoor pace of healthy adults in [Murtagh et al. (2021)](https://pubmed.ncbi.nlm.nih.gov/33030707/). The same speed is used for access to public transport.
