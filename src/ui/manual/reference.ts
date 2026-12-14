import { row } from '../html.ts'
import type { Pages } from './search.ts'

const shortcuts = [
  ['Help for current tool', 'F1'],
  ['Search the wiki', 'Ctrl + F in Help'],
  ['Pan', 'Drag background or middle button'],
  ['Zoom at pointer', 'Wheel or pinch'],
  ['Move junction', 'Drag in Select'],
  ['Select', 'V'],
  ['Build roads', 'R'],
  ['Change curve', 'C'],
  ['Overpass', 'B'],
  ['Angle lock / free placement', 'Shift / Alt'],
  ['Zone', 'Z'],
  ['Districts', 'A'],
  ['Demolish', 'D'],
  ['Plan route', 'P'],
  ['Measure', 'M'],
  ['Walk', 'W'],
  ['Transit', 'U'],
  ['Terrain', 'G'],
  ['Trace image', 'I'],
  ['Finish / cancel', 'Enter / Esc'],
  ['End chain', 'Right-click'],
  ['Centre a linked place', 'Right-click its name in the inspector'],
  ['Open a floating report', 'Shift-click a linked place'],
  ['Return to the previous panel', 'Backspace'],
  ['Fit map', 'F'],
  ['Find a name or ID', 'Ctrl + F'],
  ['Toggle traffic', 'T'],
  ['Pause / resume', 'Space'],
  ['Change speed', '[ / ]'],
  ['Undo / redo', 'Ctrl + Z / Ctrl + Y'],
  ['Save snapshot', 'Ctrl + S'],
  ['Name a snapshot', 'Ctrl + Shift + S'],
  ['Open city file', 'Ctrl + O'],
]

// Native MathML keeps formulas selectable and available from a local file.
const acceleration = `<math display="block" aria-label="Acceleration equals a times one minus the fourth power of relative speed minus the square of desired gap over actual gap">
  <mover><mi>v</mi><mo>˙</mo></mover><mo>=</mo><mi>a</mi>
  <mrow><mo>[</mo><mn>1</mn><mo>−</mo><msup><mrow><mo>(</mo><mfrac><mi>v</mi><msub><mi>v</mi><mn>0</mn></msub></mfrac><mo>)</mo></mrow><mn>4</mn></msup>
  <mo>−</mo><msup><mrow><mo>(</mo><mfrac><msup><mi>s</mi><mo>*</mo></msup><mi>s</mi></mfrac><mo>)</mo></mrow><mn>2</mn></msup><mo>]</mo></mrow></math>`

export const reference: Pages = {
  start: [
    'First morning',
    `
    <p>If you are outside Linton, click the city name at the top left and choose <b>New city… → Linton</b>. The morning commute is already under way. Press <kbd>Space</kbd> to pause while you inspect it.</p>
    <h3>Relieve a queue</h3>
    <ol><li>Choose <b>Traffic</b>. In <b>Queues by approach</b>, hover over the longest queue. Click its road name and choose <b>Planned use</b>. The thicker lines carry more of those trips. Click a destination to see where it lies, then press Backspace to return.</li>
    <li>On the road panel, check <b>Queues</b> for the constraint on the first car. Under <b>Turns</b>, follow its planned exit. Use <b>Demand</b> to trace traffic back to its origins and <b>History</b> to compare directions over a period you choose.</li>
    <li>Open the downstream junction from the road panel. Inspect its permitted exits and the queues on the other approaches. If the exit is full, follow the road through to the next junction before adding green time.</li>
    <li>Open <b>Statistics → Compare plans → Pin current plan</b>. Return to the map. At a signal, try increasing the main share by five percentage points or change the offset at the next signal. For a quiet side street, try vehicle detection.</li>
    <li>Run the comparison and check both directions. A lower mean trip time can hide a longer queue on a side street. Check how many travellers finished and how many missed the deadline.</li></ol>
    <h3>Floating reports</h3>
    <p>Press <kbd>A</kbd> and Shift-click two district names to compare their populations, jobs and travel patterns. Choose a reporting period in each window. You can also click <b>Float</b> in the sidebar. Drag a title bar to move a window or the lower right corner to resize it. Use the crosshair to centre the map and the minus sign to collapse the window.</p>
    <p>Shift-click a linked zone, road, junction, line, stop, traveller, vehicle or market to inspect it alongside the current report. Links inside a floating window open another one. Use the sidebar for edits. A regular click in the sidebar opens the linked place there. Press <kbd>Backspace</kbd> to return to the previous report.</p>
    <h3>Other starting points</h3>
    <p>Grow Millbrook, run a transfer experiment in Northmoor or extend the original Beijing streets. The geographic maps also open with terrain alone. Click the city name to switch cities. The current city is saved before the switch.</p>`,
  ],
  demand: [
    'Trip generation and destinations',
    `<p>A trip starts with an origin, a destination, a purpose and a departure time. One person can drive, walk or take several services. The return journey is sampled separately, so an office worker who arrived in the morning has no guaranteed trip home that evening.</p>
    <h3>Fixed demand time and rush hour</h3>
    <p>Click the clock at the top of the map. Choose <b>Morning · 08:00</b>, <b>Noon · 12:00</b>, <b>Evening · 17:30</b> or enter a time and click <b>Hold custom time</b>. Choose <b>Hold current time</b> to keep the demand profile for the current minute. The time beside <b>Demand</b> is used for new routine trips and gateway flows. Select <b>Follow clock</b> to restore the daily pattern.</p>
    <p>For a sustained morning peak, hold demand at 08:00 and set <b>City → Development → Hold occupancy</b>. Existing journeys continue. Let queues develop before comparing roads. Departures still vary, and signals, events, timetables and access rules follow the advancing city clock. A line can close for the night while commuters are still trying to reach work.</p>
    <p>The setting is saved with the city. In <b>Compare plans</b>, the demand setting in the reference plan applies to both runs.</p>
    <h3>Daily demand</h3>
    <p>These rates are per resident in each direction at full supply, before the trip multiplier. For example, 1,000 residents support about 400 outward work trips per day if there are enough accessible jobs. Departures vary even at a constant rate.</p>
    <table><tr><th>Purpose</th><th>Daily rate</th><th>Distance scale</th></tr>
    <tr><td>Work</td><td>0.40</td><td>7 km</td></tr>
    <tr><td>School</td><td>0.12</td><td>1.8 km</td></tr>
    <tr><td>Shopping</td><td>0.27</td><td>3 km</td></tr>
    <tr><td>Shift or leisure</td><td>0.12 each</td><td>7 km</td></tr>
    <tr><td>Match / flight / hospital</td><td>0.055 / 0.06 / 0.045</td><td>7 km</td></tr></table>
    <h3>Competition between sites</h3>
    <p>Destinations of the same type compete for trips. An extra distance of one scale reduces a site’s weight to about 37% for the same occupancy. Distance here is measured between zone centres. An office across a river can attract workers even if the nearest bridge is far away.</p>
    <p>Work arrivals peak around 08:12 and departures around 17:36. Venue programmes can concentrate demand into shorter waves. Bookings and external connections supply additional trips. These are scenario settings, including on geographic maps.</p>`,
  ],
  vehicles: [
    'Vehicles, lanes and rerouting',
    `<p>Zoom in and click a vehicle to inspect its trip. Cars and taxis occupy 5 m, service vehicles 6 m, trucks and buses 12 m. On a short approach, vehicle mix affects how many can wait before the queue blocks the preceding junction.</p>
    <h3>Vehicle classes</h3>
    <p>External trips can produce trucks, and airport trips often use taxis. Some hospital trips generate service vehicles and some school trips generate buses. A scheduled bus carries individual riders and calls at stops. A bus generated by a school trip represents one road journey.</p>
    <h3>Route preference</h3>
    <p>Drivers differ in how strongly they respond to delays. Some favour main roads or stick to familiar routes. Each driver profile has a stable perception of individual roads, so similar trips may use different routes even before congestion develops.</p>
    <p>Delay estimates are updated every ten seconds with 35% weight on the new reading. The mean time lost by drivers crossing the whole section is measured against their desired speed. If nobody crosses, losses on trips in progress are used instead. A normal red phase is allowed for at signals. Two seconds per queued vehicle per lane are allowed for discharge, with a cap of 300 s on the estimate. Waiting to enter the road is counted in trip time separately.</p>
    <p>A lead driver within 120 m of a junction can reconsider a route after 140–229 s if at least 45 s of delay or disruption remain. The next exit must change and the saving must exceed 10% plus 15 s. Drivers least sensitive to delay skip this check. A new access ban can still force a detour.</p>
    <h3>Lane changes</h3>
    <p>The gain from changing lanes is weighed against braking imposed on the new follower. Drivers give extra weight to preparing for a turn and avoiding a blocked lane. Gaps are needed on both sides of the merge, so a queue can continue even with a faster lane alongside.</p>`,
  ],
  models: [
    'Movement models',
    `
    <h3>Following a leader</h3>
    <p>Vehicles advance in 0.4 s steps. In the Intelligent Driver Model, acceleration depends on free acceleration <var>a</var>, speed <var>v</var>, desired speed <var>v₀</var>, bumper gap <var>s</var> and desired gap <var>s*</var>.</p>
    ${acceleration}
    <p>The desired gap includes 2 m at rest, a time headway and extra distance when closing on the leader. A red light acts like a stopped leader. A driver can brake because the next road lacks space even when the light is green. A small disturbance can propagate upstream after the original cause clears.</p>
    <h3>Route and mode choice</h3>
    <p>Trips are drawn between activity sites or gateways. Entrances are shared by groups of lots. A driver can use another nearby junction if a driveway is inaccessible. A route includes the incoming road at each turn. Drivers differ in their preference for main roads, response to delays and perception of link times.</p>
    <p>With <b>Mobility</b> enabled, the probability of each available mode is proportional to exp(−cost / 270), with cost in weighted seconds. Matched office returns follow the mode rules under <b>Parking and park and ride</b>. If the only options are transit with cost T and a car trip with driving and parking or drop-off cost C, both in seconds, the probability of choosing transit is</p>
    <math display="block"><mi>P</mi><mo>=</mo><mfrac><mn>1</mn><mrow><mn>1</mn><mo>+</mo><mi>exp</mi><mo>(</mo><mfrac><mrow><mi>T</mi><mo>−</mo><mi>C</mi></mrow><mn>270</mn></mfrac><mo>)</mo></mrow></mfrac></math>
    <h3>Perceived journey time</h3>
    <p>Relative to a minute on a train, a minute on foot counts as 1.5–2 minutes, a wait as 1.5–2.5 and a bus ride as 1–1.4. Each change adds a perceived penalty of 2–5 minutes in addition to the 45 s transfer allowance. Preferences vary between trips.</p>
    <p>For headways below ten minutes, the estimated wait starts at half a headway and increases with uneven service. Otherwise it follows the timetable. Each full vehicle load already ahead in the queue adds another headway.</p>
    <p>Full vehicles can leave passengers behind. The 270 s spread and local trip rates are game assumptions. The example cities have no local traffic calibration.</p>`,
  ],
  keys: [
    'Keyboard shortcuts',
    shortcuts.map(([name, key]) => row(name, `<kbd>${key}</kbd>`)).join(''),
  ],
}
