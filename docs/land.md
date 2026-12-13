# Land value and development

A new station can shorten the best trip to work, put more jobs within reach and bring pedestrians past shops. Each effect enters development separately. The [growth calculation](growth.md) uses the best destination in each category to estimate how much occupancy the network can support. The [land study](../src/land/model.ts) uses a wider set of [opportunities and local conditions](land-access.md) to distribute demand between locations.

The distinction between accessibility, location choice, vacant space and capacity for development follows the [UrbanSim zone model](https://cloud.urbansim.com/docs/general/documentation/urbansim%20zone%20model.html). Here occupancy is aggregated by zone. No individual household moves, lease prices or developer finances are simulated. The weights, thresholds and durations below are scenario assumptions. They have not been calibrated to property transactions in the example cities.

## Suitability

A score is calculated for each of four possible uses at each site. Each factor in the table is multiplied by its coefficient. The sum is limited to 0–100. In the [zone inspector](../src/ui/land/inspector.ts), the contributions for the current use are shown before that limit and rounded separately.

| Factor | Housing | Office | Commercial | Industrial |
| --- | ---: | ---: | ---: | ---: |
| Employment | 55 | 0 | 0 | 0 |
| Workers | 0 | 69 | 17 | 52 |
| Customers | 0 | 19 | 58 | 8 |
| Shopping | 20 | 0 | 0 | 0 |
| Services | 25 | 12 | 0 | 0 |
| Freight access | 0 | 0 | 0 | 40 |
| Foot traffic | 0 | 0 | 25 | 0 |
| Car dependence | −9 | −12 | −7 | 0 |
| Severance | −14 | −10 | −14 | −3 |
| Road noise | −21 | −8 | −4 | −2 |

Counts enter as `x / (x + k)`, so the first opportunities matter most. Half the contribution is reached at 1,800 weighted jobs or workers, 3,200 weighted customers, one weighted shop or service, or five nearby walkers. The remaining factors are fractions. The car dependence penalty is based on the use under consideration. The current origins, destinations, parking and network are retained, so the scores can change after rezoning.

For the current use, the raw value is 20 plus suitability. The offset gives a positive value to a site with no access. Raw values are divided by their area-weighted city mean and multiplied by 100. Only housing and workplaces enter the mean. Special destinations such as hospitals affect surrounding land, but their own occupancy is set by the player. A value change is measured in index points. Improvements elsewhere can reduce the relative value of an unchanged site.

## Competition

When **City → Compete for locations** is enabled, a multiplier is calculated separately for each land use. Let `s` be the site's suitability, `C` its capacity and `A` its [market-adjusted access](growth.md#development-market).

1. Calculate a location weight `b = exp(s / 45)` and the accessible capacity `w = C × A`.
2. Within the same use, divide each weight `b` by `sum(w × b) / sum(w)`. A single site receives a multiplier of one. Sites on hold are excluded.
3. Multiply the occupancy supported by access and labour balance by the resulting factor. Apply the capacity limit and then the budget constraint.

For two offices with equal accessible capacity, a 20-point difference gives multipliers of about 1.22 and 0.78. At survey time, the multipliers preserve total demand within each use before capacity limits. Excess demand for a full site is left unmet. The population of a competing site changes gradually through the [occupancy calculation](../src/city/development.ts). This can change subsequent traffic, labour supply and job access.

The default applies to older saves without a competition setting. Turning it off uses the previous occupancy target and bypasses closure and restoration. Planned growth fills capacity directly. Holding occupancy or setting development pace to zero suspends the process.

## Vacancy and construction

Vacancy is unused built capacity divided by built capacity. A zone can be almost full with little remaining demand, or nearly empty despite strong demand after a recent connection. The [Network map](rendering.md) depicts current buildings and occupancy. The Growth maps distinguish these conditions.

- **Pressure** is the occupancy target divided by capacity with competition enabled, all holds lifted and no debt. It can be inspected even when growth is paused.
- **Expansion** is pressure times the additional capacity permitted by the density limit, rounded to whole places. Access and pressure must both reach 80%. Locks and district holds apply. Remaining build time, debt and current occupancy are omitted, so this is a measure of potential.
- **Construction** uses the active policy and requires actual occupancy as well as access and the target to reach 80%. One development day adds 20% of capacity, rounded down, with a minimum of one place where the density limit permits.
- **Closure** requires both occupancy and target below 10% for seven development days. Over the following day the maximum remaining occupancy falls linearly from 10% to zero. The site closes when fewer than one occupant remains. A recovery interrupts the process. Locked capacity prevents closure.
- **Restoration** requires a target of at least 50% for one uninterrupted development day. The existing stock then reopens and occupancy can rise from the next update. The building retains its use and density plan.

## Districts and history

[District value and pressure](../src/land/summary.ts) are weighted by land area. Access to jobs, noise and car dependence are averaged over residents. Workforce access is averaged over occupied jobs. The daytime population estimate uses the [US Census commuter adjustment](https://www.census.gov/topics/employment/commuting/guidance/calculations.html) with the game's worker share. Occupied jobs are added and 55% of residents are subtracted from the resident population. Schools, visitors and other special destinations are outside this estimate.

A [survey](../src/land/history.ts) is run in the simulation worker when a layout changes, when the development market changes and every 15 city minutes. Growth is updated every five minutes with the latest location multipliers. The first survey of each quarter hour is retained for 24 hours with zone values in tenths of a point and district values under the boundaries then in force. Repeated edits refresh the map without displacing the baseline. New zones with no baseline have no change reading.

After each survey, all current readings and only the new history entries are sent to the display between edits. Save files include the retained history. A [plan comparison](comparison.md) uses the boundaries in plan B for both alternatives and evaluates each network at the end of the departure window. It uses a fixed population for the access comparison, so a zoning edit cannot be mistaken for a transport benefit to the original residents.
