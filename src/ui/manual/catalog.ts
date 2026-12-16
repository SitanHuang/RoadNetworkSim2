import { buildings } from './buildings.ts'
import { output } from './output.ts'
import { btn } from '../html.ts'
import { land } from './land.ts'
import { city } from './city.ts'
import { maps } from './maps.ts'
import { passengers } from './passengers.ts'
import { reference } from './reference.ts'
import { streets } from './streets.ts'
import { transit } from './transit.ts'
import type { Pages } from './search.ts'

const examples: Pages = {
  examples: [
    'Example cities and scenarios',
    `<p>Click the city name at the top left and choose <b>New city…</b>. Your current city is saved before switching. The geographic examples use simplified networks and simulated demand. Each can also be opened with terrain alone.</p>
    <h3>Urban morning</h3>
    <p><b>Beijing · Urban</b> extends the original northern and eastern Second Ring streets with paired gateways. Traffic between gateways competes with local trips. Use Volume to follow the approaches into the city. <b>Chicago · Urban</b> adds neighbourhoods near stations and increases residential and job density. Compare a train’s peak load with queues on parallel roads. Both cities start at 07:15 and open at 07:45 after a fresh half hour of demand.</p>
    <h3>Beijing · Inner city</h3>
    <p>Both carriageways of the Second Ring continue around the city. Twelve regional connections feed traffic into the network. Under <b>Volume</b>, follow the northern expressway west to 西二环. Search for 阜成门桥出口 with Ctrl+F. Select an exit, then open <b>Demand</b> to see where drivers started and where they are going. Compare queued vehicles on the ramp with those waiting on the cross street before changing the signal.</p>
    <p>In <b>Transit → Lines</b>, select 2号线 for the metro loop. Six stations on the loop have transfers to Lines 1, 4 or 5. Two more interchanges lie inside the loop. At 东单, passengers walk between two platforms. Check the transfer time and the next train before adjusting headways. Reducing the parking cost around 金融街中心 can also change how many passengers choose the metro.</p>
    <p>Select 天坛东门 on Line 5 and open <b>Walk access</b>. Two entrances to 北京体育馆 are within a 1,600 m walk. Select <b>2,500 m</b> to see all five. For a stadium shuttle experiment, save before a match. Add a bus between the stadium and 天坛东门 and check that passengers can transfer on foot. Compare arrivals by mode and the queue after the match with the same event in the saved game.</p>
    <h3>Chicago · Friday</h3>
    <p>The three checkpoints come from the same run. Choose <b>12:00 · Lunch</b>, <b>18:30 · Rush hour</b> or <b>20:45 · Match end</b>. Traffic, waiting passengers and prior statistics are included. Close Help and press Ctrl+F to find Soldier Field. The outbound wave starts at 21:05. Follow a requested exit to Museum Campus Drive and compare vehicles waiting for access with vehicles already on the street.</p>
    <h3>Chicago Loop stations</h3>
    <p>Six lines cover parts of the Chicago ‘L’. Loop Local is an additional two-way service in the game. To build a similar interchange, use ${link('stations', 'Metro buildings')} at each stop. Two lines that run together can share one stop. For a crossing like Clark/Lake, use separate buildings with a ${link('transfers', 'walking transfer')}. Draw each service under Lines. For a circular route, ${link('lines', 'close the loop')} and check the curve back to the first station.</p>
    <h3>Other maps</h3>
    <ul><li><b>Linton</b> has morning queues. <b>Millbrook</b> has room for growth. <b>Northmoor</b> has an airport train, a metro and a bus meeting at Exchange.</li>
    <li><b>Beijing · original</b> is an earlier hand-built layout. The <b>Beijing · terrain</b> starter includes terrain and ring roads. <b>San Francisco</b> has steep climbs and bay crossings. <b>Las Vegas</b> has airport and convention traffic near the resort corridor.</li></ul>`,
  ],
}

function link(id: string, text: string) {
  return btn('help/' + id, text, 'wiki-link')
}

const home: Pages = {
  index: [
    'Game reference',
    `<p>Search for a control, a warning or a term such as <b>platform</b>, <b>exit full</b> or <b>headway</b>. Press <kbd>F1</kbd> on the map for help with the current tool. The simulation continues while Help is open unless you pause first.</p>
    <h3>Common tasks</h3>
    <table>
      <tr><td>Give a town room to grow</td><td>${link('roads', 'Road classes')} · ${link('districts', 'Districts and density')} · ${link('growth', 'Access and jobs')}</td></tr>
      <tr><td>Plan a city centre</td><td>${link('buildings', 'Buildings')} · ${link('output', 'Output')} · ${link('residents', 'Residents')}</td></tr>
      <tr><td>Connect a factory</td><td>${link('freight', 'Docks and rail yards')} · ${link('enterprise', 'Orders')}</td></tr>
      <tr><td>Trace a traffic jam</td><td>${link('traffic', 'Queue causes')} · ${link('junctions', 'Signals')} · ${link('comparison', 'Compare plans')}</td></tr>
      <tr><td>Build a Chicago-style station</td><td>${link('stations', 'Platforms')} · ${link('transit', 'Metro vs rail')} · ${link('transfers', 'Transfers')}</td></tr>
      <tr><td>Investigate an empty line</td><td>${link('riders', 'Ridership')} · ${link('walk', 'Walking access')} · ${link('schedule', 'Timetables')}</td></tr>
      <tr><td>Recreate a real city</td><td>${link('world', 'Terrain import')} · ${link('trace', 'Image scale')} · ${link('gateways', 'Gateways')}</td></tr>
    </table>
    <h3>First session</h3>
    <p>${link('start', 'First morning')} follows a queue in Linton from the first signal to a controlled road test. See ${link('examples', 'example cities')} for other starting points or ${link('keys', 'keyboard shortcuts')} for a list of controls.</p>
    <h3>Offline play</h3>
    <p>Only a new World download requires internet access. Use ${link('files', 'City files → Export JSON')} to move a saved game between computers or browser profiles.</p>`,
  ],
}

export const pages: Pages = {
  ...home,
  ...buildings,
  ...output,
  freight: [
    'Freight trains, docks and factories',
    `<p>Open <b>City files → New city… → Inherited cities</b>. Try layout 73 of Railway city or Coastal towns. Open <b>Growth → Orders</b> and select Works Yard or Salt Quay. Truck routes to the terminal appear in teal. Select a supplier to trace a single route. The section with the largest delay is marked in orange. You can also select a freight train or a ship on Network to inspect its terminal.</p>
    <h3>Construction</h3>
    <p>Use Zone → Industrial. Select the site and set Freight role to Rail freight terminal or Dock. The terminal employs workers and handles loads from other factories. Leave some industrial land as factories. Turn on Regional competition in City and choose access-based development.</p>
    <p>For rail, build a regional line with at least two stops. Under Region, link the far end to an outside market. Place the terminal within 220 m of another stop on that service. For a dock, the centre of a water cell connected to the map edge must lie within 100 m of the site boundary.</p>
    <h3>Service</h3><p>Each truck brings one load. A train can take ten loads each quarter hour. If another freight train is travelling in the same direction on that line, the departure is held until the track clears. Passenger services use separate capacity. Ships take up to 40 loads on the hour and half hour. Empty departures are skipped. Exports are counted when the train arrives at the outside station or the ship leaves its berth.</p>
    <p>Each factory uses the least costly road gateway, yard or dock it can reach. At a terminal the cost includes local access, 20 seconds for transfer and one departure interval for each full train or ship already waiting to be loaded. A queue can divert the next orders. Allow trucks to reach both sites. A removed connection interrupts dispatch and resets that terminal’s counts.</p>`,
  ],
  settlement: [
    'Automatic streets and new towns',
    `<p>Try <b>Millbrook</b> or choose <b>City → Street growth</b> on another map. At the normal development pace, the first review is at the next five-minute mark, then roughly every half hour. Open Growth and click a recent street to locate it. On Network, use Select with lots visible. New lots are shaded for an hour in teal or in the colour of the line serving the nearby station.</p>
  <h3>Planning policy</h3>
  <p><b>Manual</b> leaves the street plan to you. To control individual lots as well, turn off Develop new roads. <b>Guided by districts</b> builds inside the districts you draw with A. Include the junction and enough land for a block around 180 m across plus setbacks. A district set to Hold is protected under either automatic policy. <b>Autonomous</b> allows construction outside districts as well.</p>
  <h3>Growth and constraints</h3><p>At a station on an enabled metro or regional line a settlement can form without a road to town. A guided district away from the road network can also start a separate settlement. New streets near a station favour denser housing and workplaces. Near road gateways, industry can grow alongside shops. A district density plan takes precedence. At a junction, a new street keeps the name of the street or avenue it follows most closely within 30°. When both ends align equally well, a custom name takes precedence. The street can keep this name even with Automatic names off. New streets and their lots are one edit. Use Ctrl+Z to reverse it and switch to Manual to prevent further extensions.</p>
  <p>New development avoids water, steep roads, occupied land and motorways. Budget mode charges for construction. Hold occupancy or set the development pace to zero to pause street growth.</p>`,
  ],
  cityhistory: [
    'City history and inherited cities',
    `<p>Click the city name and choose <b>Inherited cities</b>. Try a river town, railway city, coastal settlement or motor suburbs. Type a layout number and click Preview to recreate a street plan, or choose Another layout. After starting, the morning commute runs for 30 simulated minutes. The earlier history is the premise for the layout.</p>
  <h3>City history</h3><p>Open <b>City files → City history</b> for a replay of your own plans. Changed layouts are captured at saves and autosaves. Older plans may be spaced further apart. Use Compare with latest to see road, rail and occupancy changes. Clear <b>Show transit</b> to hide metro and regional rail lines and stations in replay, comparison and the animated export. Zoom with the wheel and drag to follow one neighbourhood. Fit returns to the whole city. Rail openings and extensions are also recorded when the number of stops increases. Export the animation as an SVG file for a browser.</p>
  <h3>Branches</h3><p>Branching saves the current game and opens the selected plan at its former city time with fresh traffic. Use a normal saved snapshot to keep vehicles, passenger routines and statistics intact.</p>`,
  ],
  enterprise: [
    'Regional competition and productivity',
    `<p>Under City, leave Regional competition on and choose access-based development. Open Growth → Orders to find outside business. Select a factory and follow its export route to a road gateway, rail yard or dock. A factory without a truck route has only local orders.</p>
  <h3>Delivery reliability</h3><p>Try a bypass near a congested factory. Every 15 minutes and after network edits the cheapest legal truck route is measured. A route with large swings in cost loses orders even when its average is good. The delivery estimate includes junction costs and local access. The cost of delivery is the estimated mean plus 0.58 times its standard deviation. Four trips at the smoothed survey estimate are combined with completed deliveries over eight quarter-hour buckets including the current one. Failed loads reduce the bid. The orange section has the largest delay, including turns. Trucks may take another route as traffic changes.</p>
  <h3>Customers and jobs</h3><p>Factories compete for a share of each gateway’s business. Shops and offices compete across the region. Outside producers can also win orders. The productivity map compares output per worker with a site near 4,900 accessible jobs. Jobs count less with increasing travel time. Offices benefit most from proximity to other firms.</p>
  <h3>Local effects</h3><p>Orders are measured in days of a typical worker’s output per day. Winning orders raises demand for jobs and can lead to expansion. Vacancies appear gradually after losses. One export truck is requested per four workdays, before the trip multiplier. Each marked factory loading bay represents part of this volume. The site report gives a daily rate. Check the terminal for the number of loads exported.</p>`,
  ],
  ...reference,
  ...examples,
  ...streets,
  ...city,
  ...land,
  ...transit,
  ...passengers,
  ...maps,
}

export const groups: Record<string, string[]> = {
  Overview: ['index', 'start', 'cityhistory', 'examples', 'keys', 'controls', 'files'],
  'Streets and traffic': Object.keys(streets),
  'Public transport': [...Object.keys(transit), ...Object.keys(passengers)],
  'City development': [
    'town',
    'districts',
    'growth',
    'land',
    'enterprise',
    'buildings',
    'output',
    'freight',
    'settlement',
    'gateways',
    'region',
    'events',
  ],
  Maps: ['maps', 'world', 'trace'],
  Analysis: ['stats', 'access', 'split', 'comparison', 'demand', 'vehicles', 'models'],
}

export const related: Record<string, string[]> = {
  start: ['traffic', 'junctions', 'comparison'],
  examples: ['stations', 'events', 'traffic'],
  controls: ['keys', 'files', 'stats', 'demand'],
  keys: ['controls', 'roads', 'lines'],
  files: ['examples', 'trace', 'world'],
  roads: ['interchanges', 'junctions', 'town'],
  interchanges: ['roads', 'junctions', 'maps'],
  junctions: ['traffic', 'restrictions', 'comparison'],
  restrictions: ['route', 'events', 'schedule'],
  traffic: ['junctions', 'route', 'stats'],
  route: ['traffic', 'vehicles', 'walk'],
  districts: ['town', 'growth', 'land', 'stats'],
  buildings: ['town', 'districts', 'growth', 'demand'],
  freight: ['enterprise', 'rail', 'region', 'output'],
  enterprise: ['output', 'freight', 'growth'],
  output: ['enterprise', 'buildings', 'districts'],
  settlement: ['town', 'districts', 'growth', 'cityhistory'],
  cityhistory: ['settlement', 'examples', 'files'],
  town: ['buildings', 'districts', 'growth', 'demand', 'gateways', 'parking'],
  access: ['growth', 'schedule', 'walk', 'route'],
  growth: ['land', 'town', 'districts', 'stats', 'models'],
  land: ['growth', 'districts', 'comparison', 'access'],
  gateways: ['region', 'town', 'events', 'interchanges'],
  region: ['gateways', 'growth', 'lines', 'riders'],
  events: ['gateways', 'restrictions', 'examples'],
  transit: ['stations', 'lines', 'schedule'],
  stations: ['transit', 'lines', 'rail', 'transfers'],
  lines: ['stations', 'rail', 'schedule'],
  rail: ['stations', 'lines', 'transit'],
  schedule: ['riders', 'lines', 'restrictions'],
  transfers: ['stations', 'walk', 'riders'],
  riders: ['split', 'schedule', 'transfers', 'models'],
  walk: ['transfers', 'parking', 'maps'],
  parking: ['stations', 'walk', 'models'],
  maps: ['world', 'trace', 'interchanges'],
  world: ['maps', 'trace', 'files'],
  trace: ['world', 'maps', 'roads'],
  split: ['riders', 'traffic', 'gateways', 'demand'],
  stats: ['traffic', 'split', 'comparison', 'riders'],
  comparison: ['stats', 'junctions', 'start'],
  demand: ['town', 'events', 'models'],
  vehicles: ['restrictions', 'route', 'models'],
  models: ['route', 'riders', 'parking'],
}
