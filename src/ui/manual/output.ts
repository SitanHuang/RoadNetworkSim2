import { btn } from '../html.ts'
import type { Pages } from './search.ts'

export const output: Pages = {
  output: [
    'Economic output and value added',
    `<p>Choose <b>Growth → Output</b> to compare workplaces. In City, enable <b>Regional competition</b> and choose access-based development with a positive pace. Select a zone to see its productivity and orders.</p>
    <h3>Daily value added</h3>
    <p>One worker-day is the value added in one day by a worker at a site with 4,900 accessible jobs. At an office tower with 80 filled jobs and a productivity index of 110, estimated output is 88 worker-days per day. If 12 are sold to outside buyers, those 12 are already included in the 88.</p>
    <p>Value added excludes purchased inputs such as materials and fuel. It is estimated directly from employment and access. No prices or input purchases are simulated. The estimate covers offices, shops and industrial sites. It excludes homes and special destinations such as hospitals. Tax receipts are calculated separately.</p>
    <h3>District comparisons</h3>
    <p>Press <kbd>A</kbd> and select a district. Output is counted where people work. Each zone is assigned by its centre, and workplaces outside all districts still count towards the city total. Occupancy is recorded for each zone, so buildings drawn within one zone share a single estimate.</p>
    <h3>Output history</h3>
    <p>City and district charts cover up to 24 hours. The first survey in each quarter hour is retained. Hover over the chart in the city or district report for the time and value.</p>
    <p>With <b>Names</b> on, zoom until the chart fits under the district name. After two readings the percentage shows the change in output from the first reading to the latest. <b>New</b> means an increase from zero. To see road traffic as well, set <b>Traffic detail</b> to Individual vehicles.</p>
    <p>Part of the change comes from the number of filled jobs, valued at the average of the starting and ending output per job. The balance comes from changes in output per job. Changing the district boundary or mix of workplaces can affect both figures.</p>
    <p>After a new connection opens, compare output per job with the previous figure. It can change at the next access survey even before any new jobs are filled. If one district gains jobs, check the city total to see whether the city also gained jobs.</p>
    <p>${btn('help/enterprise', 'Regional orders and productivity', 'wiki-link')}</p>`,
  ],
}
