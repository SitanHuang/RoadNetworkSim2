import { btn, head, row } from './html.ts'

const shortcuts = [
  ['Pan', 'Drag background or middle button'],
  ['Zoom at pointer', 'Wheel or pinch'],
  ['Move junction', 'Drag in Select'],
  ['Select', 'V'],
  ['Build roads', 'R'],
  ['Change curve', 'C'],
  ['Overpass', 'B'],
  ['Angle lock / free placement', 'Shift / Alt'],
  ['Land use', 'Z'],
  ['Demolish', 'D'],
  ['Plan route', 'P'],
  ['Measure', 'M'],
  ['Walk', 'W'],
  ['Transit', 'U'],
  ['Terrain', 'G'],
  ['Trace image', 'I'],
  ['Finish / cancel', 'Enter / Esc'],
  ['End chain', 'Right-click'],
  ['Previous selection', 'Backspace'],
  ['Fit map', 'F'],
  ['Find a name', 'Ctrl + F'],
  ['Toggle traffic', 'T'],
  ['Pause / resume', 'Space'],
  ['Change speed', '[ / ]'],
  ['Undo / redo', 'Ctrl + Z / Ctrl + Y'],
  ['Save snapshot', 'Ctrl + S'],
  ['Open city file', 'Ctrl + O'],
]

// Native MathML keeps formulas selectable and available from a local file.
const acceleration = `<math display="block" aria-label="Acceleration equals a times one minus the fourth power of relative speed minus the square of desired gap over actual gap">
  <mover><mi>v</mi><mo>˙</mo></mover><mo>=</mo><mi>a</mi>
  <mrow><mo>[</mo><mn>1</mn><mo>−</mo><msup><mrow><mo>(</mo><mfrac><mi>v</mi><msub><mi>v</mi><mn>0</mn></msub></mfrac><mo>)</mo></mrow><mn>4</mn></msup>
  <mo>−</mo><msup><mrow><mo>(</mo><mfrac><msup><mi>s</mi><mo>*</mo></msup><mi>s</mi></mfrac><mo>)</mo></mrow><mn>2</mn></msup><mo>]</mo></mrow></math>`

const topics: Record<string, [string, string]> = {
  start: [
    'First morning',
    `
    <p>If you are outside Linton, click the city name at the top left and choose <b>Linton</b>. The morning commute is already under way. Press <kbd>Space</kbd> to pause while you inspect it.</p>
    <h3>Relieve a queue</h3>
    <ol><li>Choose <b>Traffic</b>. In <b>Queues by approach</b>, hover over the longest queue. Click its road name and choose <b>Planned use</b>. The thicker lines carry more of those trips. Click a destination to see where it lies, then press Backspace to return.</li>
    <li>On the road panel, check <b>Queues</b> for the constraint on the first car. Under <b>Turns</b>, follow its planned exit. Use <b>Demand</b> to trace traffic back to its origins and <b>History</b> to compare directions over the last half hour.</li>
    <li>Open the downstream junction from the road panel. Inspect its permitted exits and the queues on the other approaches. If the exit is full, follow the road through to the next junction before adding green time.</li>
    <li>Open <b>Statistics → Compare plans → Pin current plan</b>. Return to the map. At a signal, try increasing the main share by five percentage points or change the offset at the next signal.</li>
    <li>Run the comparison and check both directions. A lower mean trip time can hide a longer queue on a side street. Check how many travellers finished and how many missed the deadline.</li></ol>
    <h3>Other starting points</h3>
    <p>Grow Millbrook, run a transfer experiment in Northmoor or extend the original Beijing streets. The geographic maps also open with terrain alone. Switch cities from the city name. A snapshot is saved before the switch.</p>`,
  ],
  roads: [
    'Drafting roads',
    `
    <p>Press <kbd>R</kbd> and click successive endpoints. The map is measured in metres. Zoom in for close work. Right-click to end the chain. A surface crossing divides both roads at the new junction.</p>
    <h3>Alignment</h3>
    <p>Hold Shift for the angle interval in the panel or Alt to release snapping. For a surveyed segment, click the start and enter the length and angle. East is 0°, south is 90° and north is −90°. Press C to cycle through the three shapes.</p>
    <ul><li><b>Straight</b> joins two endpoints.</li><li>For <b>Bézier</b>, click the start, the intersection of the two tangents, then the end.</li><li><b>Tangent arc</b> continues the incoming heading. Start at a junction with an incoming road or draw the first segment before the arc.</li></ul>
    <h3>Interchanges</h3>
    <p>Press B for a deck that connects only at its ends. To build a diamond interchange, carry one road over the other, then connect each side with one-way ramps. Draw each ramp in the intended direction and check the movements with Route. A separate surface road can serve buildings beside an expressway.</p>
    <p>Press V and drag a junction to adjust its position. Select any road to reverse it or apply its name to the connected corridor. Ctrl+Z restores the previous layout. Traffic continues from the current time.</p>`,
  ],
  town: [
    'Growth and gateways',
    `
    <h3>Grow a town from a blank map</h3>
    <ol><li>Leave <b>Develop new roads</b> on in City. Draw an avenue with several short side streets. Open Land use to see the new frontages.</li>
    <li>Press Z and choose <b>Street side</b> to replace one strip with shops or housing. For a campus, choose <b>District</b>, click its corners and press Enter. Keep a street close enough for entrances.</li>
    <li>Select a district to set its name, capacity and occupancy. Check its street entrances and access score. With no jobs, residents or reachable destinations there may be few trips.</li></ol>
    <h3>Development</h3>
    <p>Under <b>Access and jobs</b>, a shorter trip to jobs or services can attract residents. A better transit service can have the same effect. Planned growth ignores access. Hold occupancy freezes the population for experiments. In budget mode check tax receipts and road upkeep before extending a corridor.</p>
    <h3>Outside traffic</h3>
    <p>Automatic gateways at open expressway ends scale with the town. To specify a connection, select a junction and enable <b>External connection</b>. Set morning volumes and name the destination. Evening flows reverse. For through traffic add a second gateway. Airports are local destinations with arrival and departure banks.</p>`,
  ],
  junctions: [
    'Junctions and incidents',
    `
    <p>Click a junction, or select a road and click one of its endpoints. Choose the incoming arm in the diagram. Clear an exit to ban that turn. In the table, click the name to inspect that road or the queue to select the arm.</p>
    <h3>Right of way</h3>
    <p>Priority lets you set individual stop and yield rules. A signal divides the approaches between two groups. The main share controls the division of time, and the offset shifts the cycle. Check the phase diagram and watch a platoon arrive at the next junction.</p>
    <p>At a junction with three or more arms, try <b>Design roundabout</b>. Leave room for the entries and exits. A preview identifies conflicts. Once built, each road on the ring can be edited.</p>
    <h3>Access and resilience</h3>
    <p>Restrict a vehicle class on a road or in a district. Hours can cross midnight. Equal start and end hours mean all day. Use Route to check private car access.</p>
    <p>To test a closure, select a road and open <b>Block a lane</b>. Choose the direction, position and clearance time. Open Events to clear it early. Weather and crash exposure are under City. Tight bends, approach speed, short gaps and hard braking can raise simulated risk. A crash represents a lane obstruction.</p>`,
  ],
  transit: [
    'Transit and transfers',
    `
    <h3>Chicago at rush hour</h3>
    <p>Open City files and choose the Chicago starter network. Press U for Transit. The roads fade on the Network and Land use maps. Clear <b>Fade roads and hide traffic</b> to see vehicles, or switch to Traffic to find delays along a bus route.</p>
    <p>The three Friday saves in City files start at lunch, during the evening commute and just before the stadium departures. Each includes traffic and statistics from 07:15 onwards. Try 20:45 and search for Soldier Field. At Soldier Field, check how many vehicles are still waiting for road access. Choose the busiest exit to follow the queue through Museum Campus. Watch until 22:30, then reopen the same save and try a change before the match ends.</p>
    <p>Click the Red Line between stops to isolate its stations and trains. Select a train to inspect the passengers on board. Zoom in on the Loop and select a station to see transfers. The two-way Loop Local is a fictional service and the branches terminate downtown.</p>
    <p>Open <b>Transfers</b> and select a cell to locate the fastest interchange between two lines. The time includes the walk and a transfer allowance. Waiting for the next departure is separate.</p>
    <p>On a line, open <b>Route</b> for the station list. Hover over a load to see the peak and the number of departures. Select a connecting line below a station to switch services. Under <b>Riders</b>, choose a final destination to trace a journey. Under <b>Runs</b>, select a train. Each carriage displays the same train-wide share of capacity.</p>
    <p>Under <b>Demand</b>, compare the number of searches reaching this line with the number of best transit routes that use it. If other services win, inspect their stops. If transit often loses to driving, compare weighted minutes before changing the timetable. Network edits start a fresh sample. Open <b>Edit</b> to change the service.</p>
    <p>Try connecting the western branches with a crosstown service. Save a snapshot first and compare boarding counts and waiting times after the next peak. The road plan comparison excludes public transport.</p>
    <h3>Airport interchange</h3>
    <ol><li>Open Northmoor and press U. At Exchange, inspect the passengers waiting for M1, B1 and the airport train. Click a train or choose a vehicle from a line to compare alighting stops with final destinations.</li>
    <li>Choose a destination for an example itinerary. Dashed legs cover walking. A passenger leaving a train at Exchange may still have a second boarding and a final walk.</li>
    <li>Try reducing M1 capacity for the peak. Compare the platform queue and denied boardings before and after shortening the headway. One person can be denied boarding several times.</li></ol>
    <h3>Build a service</h3>
    <p>Under Stops, place stations beside a street. Check the entrance and platform heading. Under Lines, choose the mode and click stops in order. Reuse an existing stop for a transfer. With at least three stops, click the first stop again to close the loop. Passengers can stay aboard through that stop.</p>
    <p>Use the curve button next to a stop to shape the track to its successor. Click points in order and check the minimum radius, curve speed and running time. New tracks must meet the minimum radius and leave room for the platforms. Choose <b>Show section</b> to find a bend and <b>Ease curve</b> to try a gentler alignment. Older lines can finish their trips while you repair them. Backspace removes a point. Choose Done to return to stop placement and press Enter to save.</p>
    <p>Bus stops need nearby street or avenue junctions with legal routes in both directions. Buses queue with traffic. A late bus can take longer to board passengers and fall further behind. Try holding bunched buses at intermediate stops.</p>`,
  ],
  walk: [
    'Walking and parking',
    `
    <p>In Select, click a pedestrian to see the origin, destination, walking route and arrival time. Click a transit passenger to inspect the complete journey. At close range in Walk, striped paths mark crossings.</p>
    <p>Local streets and avenues have sidewalks. One-way traffic leaves both walking directions available. Surface expressways, ramps and water can cut a neighbourhood off from a stop.</p>
    <h3>Reconnect a station</h3>
    <ol><li>Select the stop. Its catchment circle gives the greatest possible reach. Actual trips must have a walkable route.</li>
    <li>Press W and choose <b>Route test</b>. Click a home and the entrance and press Enter. Look for a detour or a missing crossing.</li>
    <li>Draw a path or footbridge with each end near a sidewalk or another path. Press Enter and test the route again.</li></ol>
    <p>Transit access is limited to 400 m for a bus or 800 m for rail. Nearby stops can be connected by a walk of up to 220 m. Each transfer takes an additional 45 s. Up to three rides are considered.</p>
    <p>Set parking at a station to allow park and ride. A space is reserved and the car must arrive before the passenger can park and walk to the platform. Return traffic is sampled separately from parked cars. The short-walk setting affects walking-only trips. Station access on foot remains available.</p>`,
  ],
  events: [
    'Events and forecasts',
    `
    <p>Day one is Friday. Open Events and look ahead a week. School bells, airport banks, matches and shows concentrate some ordinary travel into waves. Population, access and venue capacity affect attendance. Select a venue to inspect its approaches.</p>
    <p><b>In</b> means towards the venue. For an aircraft landing look for an outbound wave. Peak compares the estimated highest hourly flow with nearby road and transit capacity. Other traffic and downstream queues can reduce the available capacity.</p>
    <h3>Plan a concert</h3>
    <p>Add a recurring evening booking at a stadium and choose both directions. Allow time for the arrival wave before the stay begins. Choose a residential district or draw from occupied homes. Bookings add to automatic events, so clear the venue’s automatic programme if you want to replace it.</p>
    <p>Increase the trip multiplier to scale routine trips and bookings. One-time waves retain their own volumes. Individual departures are random, so actual counts vary.</p>`,
  ],
  stats: [
    'Reading the data',
    `
    <p>Network shows individual vehicles at street scale and groups of stopped vehicles at regional scale. In City, choose Traffic detail to override that switch. The simulated vehicles are the same at either scale.</p>
    <p><b>Traffic</b> compares speed with the posted limit. <b>Volume</b> shows recent flow. A blocked street can have a low volume even when demand is high. Select a vehicle to see its purpose, route and elapsed time. The remaining route can change as queues develop.</p>
    <h3>Statistics</h3>
    <p>Hover over a time series for a reading. Road measurements are refreshed every ten simulated seconds. Trip charts use one-minute samples. Delay includes waiting for an entry gap and time lost below the limit. P90 is the trip duration at the 90th percentile among that minute’s arrivals.</p>
    <p>A long queue can make completed trips look faster if slow travellers have yet to arrive. Check Waiting, Queued and Failed together. Pin a baseline for a live before-and-after view or export the minute samples as CSV.</p>
    <p>Compare plans uses the same departure requests and driver traits for both layouts. Growth, transit, walking, weather and crashes are disabled for that road test. The reference lasts until you switch cities, reload or clear it.</p>`,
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
    <p>For a transit journey with perceived cost T and a car trip with driving and parking or drop-off cost C, both in seconds, the probability of choosing transit is</p>
    <math display="block"><mi>P</mi><mo>=</mo><mfrac><mn>1</mn><mrow><mn>1</mn><mo>+</mo><mi>exp</mi><mo>(</mo><mfrac><mrow><mi>T</mi><mo>−</mo><mi>C</mi></mrow><mn>270</mn></mfrac><mo>)</mo></mrow></mfrac></math>
    <p>Time spent walking or waiting generally costs more than time aboard a train. Full vehicles can leave passengers behind. The 270 s spread and local trip rates are game assumptions. The example cities have no local traffic calibration.</p>`,
  ],
  maps: [
    'Terrain and tracing',
    `
    <p>Open the city name for geographic maps. Starter roads are schematic. Choose terrain only for a blank landscape. The original Beijing example uses the earlier road layout.</p>
    <h3>Trace at real scale</h3>
    <ol><li>Press I and open a north-up image. Choose Calibrate scale and mark two landmarks a known distance apart. Enter metres and apply.</li>
    <li>Drag the image into place. Middle-drag to pan. Adjust opacity so street names and junctions are easy to see.</li>
    <li>In Terrain → Align, select a landmark and enter its geographic coordinates to align a downloaded raster. Check a second point near the other side of the image.</li></ol>
    <p>Press G for height, water and slope. Roads across water need a deck. Check its length and the grade along the approach. Trucks lose more acceleration on an uphill grade. Narrow channels can be missed at coarse resolution.</p>
    <p>Terrain → World requires a connection for the download. Export the city afterwards to keep the region offline. Image imports accept a local height map and water mask.</p>
    <p><small>Elevation adapted from Mapzen Terrain Tiles on AWS. Presets use USGS 3DEP, SRTM and GMTED2010. Water data from EC JRC/Google, Global Surface Water 1984–2024. Pekel et al., Nature 540, 418–422 (2016), doi:10.1038/nature20584. See Terrain → World for regional credits.</small></p>`,
  ],
  files: [
    'Saving and controls',
    `
    <p>Open the local HTML file in a desktop browser. All examples and simulation tools work offline. Only a new geographic download needs a connection.</p>
    <h3>Before travelling</h3>
    <ol><li>Press Ctrl+S to save a snapshot. Open the city name and choose <b>Export JSON</b> for a portable copy. Browser storage can be cleared or become unavailable when you move the HTML file.</li>
    <li>Disable the network and reopen the game. Press Ctrl+O to load the exported city. Check the time and the map. The reference image and terrain travel with the save.</li></ol>
    <p>Autosaves are attempted every 45 seconds and when the tab is hidden. A <b>Tab only</b> warning means you should export before closing. If an autosave is unreadable, use Recovery to export it before making further changes.</p>
    <h3>Controls</h3>
    <p>City includes dark mode, zoom sensitivity and pan momentum. Click a speed to resume at that rate. The lower right shows measured speed over four seconds and display frames per second. Lower the target if the clock falls behind.</p>`,
  ],
  keys: [
    'Keyboard shortcuts',
    shortcuts.map(([name, key]) => row(name, `<kbd>${key}</kbd>`)).join(''),
  ],
}

export function manual(key = 'start') {
  const [title, body] = topics[key]
  const links = Object.entries(topics)
    .map(([id, [label]]) => btn('help/' + id, label, id === key ? 'on' : ''))
    .join('')
  return (
    head('Manual', 'close') +
    `<div class="manual"><nav aria-label="Manual chapters">${links}</nav>
    <article><h2>${title}</h2>${body}</article></div>`
  )
}
