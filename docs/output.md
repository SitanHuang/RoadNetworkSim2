# Economic output

Choose **Growth → Output** to compare value added in offices, shops and industrial sites. In **City**, enable **Regional competition** and choose access-based development with a positive pace. Select a workplace for its output and regional orders, or press **A** and select a district for its total.

## Daily estimate

Gross value added is the value of production less the goods and services used up in production, as defined in the [ONS regional accounts guide, section 4](https://www.ons.gov.uk/economy/regionalaccounts/grossdisposablehouseholdincome/methodologies/regionalaccountsmethodologyguidejune2019). [ONS regional labour productivity](https://www.ons.gov.uk/employmentandlabourmarket/peopleinwork/labourproductivity/methodologies/regionalandsubregionallabourproductivity) includes a measure of value added per job. The game uses that relationship in reverse. Daily value added is [estimated from filled jobs](../src/economy/output.ts) and [productivity](enterprise.md#productivity), since prices, purchases of intermediate inputs and hours worked are unavailable.

One worker-day is the value added in a day by one filled job at a site with 4,900 accessible jobs. The same reference is assumed for all three uses. At an office with 80 filled jobs and productivity of 110 on the index, daily value added is `80 × 110 / 100 = 88` worker-days. If regional orders account for 12 of those worker-days, total output remains 88. An order won but left unfilled contributes nothing. A loss of orders can reduce employment and hence output over time.

Output is a daily rate at current occupancy and the latest survey productivity. The survey normally takes place every 15 city minutes. Occupancy can change between surveys. For example, if a half-occupied tower is enlarged from 300 to 600 places, its occupied share stays at one half. At the same productivity the tower now has twice as many filled jobs and twice the output. In both towers and shopping arcades, capacity is rounded to a whole number of places. Industrial sites include the jobs at freight terminals.

## Districts and the city

Each workplace is counted once, in the district containing the centroid of its zone. Buildings drawn within a single zone share one occupancy estimate. The city total includes workplaces outside districts. Output per job is calculated by dividing total value added by total filled jobs before rounding. The index is omitted if there are no filled jobs.

After opening a station, compare changes in jobs with changes in output per job. A district can gain employment at another district’s expense, so check the city total as well. Nearby workplaces may become more productive before occupancy changes.

Homes and special destinations such as hospitals and schools are excluded. These estimates cannot be used as city GDP or as a measure of residents’ income. [Budget revenue](growth.md) is calculated separately.

## Output history

The first survey in each quarter hour is retained for up to 24 city hours. When an occupancy update is due at the same time, it is applied before the output reading is recorded. Between surveys, current output can change as jobs are filled. A gap in coverage starts a new series. If regional competition is off at a scheduled survey, the next reading starts a new series. Districts are compared using their boundaries at the time of each survey.

On **Growth → Output**, the chart below a district name shows daily value added over the recorded period. The percentage gives the change since the first reading. Select a district in the table for a larger chart and the contributions from employment and productivity. Hover over a reading for its time and value.

If a district grows from 80 jobs at 1.10 worker-days per job to 100 jobs at 1.20, its output rises from 88 to 120. The additional 20 jobs are valued at the average rate of 1.15, giving 23 worker-days. The increase in output per job accounts for the remaining nine. If the starting or ending job count is zero, the full change is attributed to employment. Changes in the mix of workplaces also affect output per job, so this comparison alone cannot establish the effect of a transport project.
