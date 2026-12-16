import { target } from './floating/target.ts'
// The same keys are used by the editors and the dialog controls. Form names
// used only by the comparison worker are kept under trial/.
const fields: Record<string, string> = {
  'district/name': 'Use Ctrl+F to find a district by name.',
  'district/development':
    'Set the default density for this district. Hold pauses occupancy changes, expansion and automatic frontage even where a zone has a density override.',
  'road-edit/scope':
    'Changing scope replaces the selection. Named road includes disconnected sections with the same name.',
  'road-edit/speed': 'Leave blank to preserve the speed limit on each section.',
  'road-edit/lanes':
    'Leave blank to preserve lane counts. On a two-way road this applies to both directions.',
  'road-edit/name': 'The corridor name is searchable. Individual street names remain on the map.',
  'road-edit/keep':
    'Keep each setting that differs from its saved default. Other settings on the same section can still change.',
  'road-edit/save':
    'Keep these sections together for future edits. Each section can belong to one saved corridor.',
  'road-edit/access':
    'Replace the section rules, leave them unchanged or remove them. Zone restrictions still apply.',
  'section/metres':
    'Distance along the road from the selected junction. Leave at least 6 m at each end.',
  'section/lanes':
    'Keep the current lane count for a plain split or change the width of the highlighted section.',
  rate: 'Simulated seconds per real second. Choosing a speed also resumes a paused city.',
  trend: 'Set the visible history for the three charts in the network panel.',
  cityName: 'This name appears on the map toolbar and in new snapshots.',
  mode: 'Choose whether occupancy follows access to jobs and services, grows at a set pace or stays fixed. Budget mode adds construction costs.',
  market:
    'Travel cost at which a full-size destination gives 80% access. A wider market supports longer commutes. Route costs stay the same.',
  settlement:
    'Autonomous towns build streets and zones. Guided growth stays inside districts. Manual leaves the street layout to you.',
  housingCost:
    'Housing costs as a share of income at normal vacancy. Higher costs discourage moves into the city and encourage residents to share homes.',
  investmentScale:
    'Size of the pool of mobile investment relative to the reference scenario. The local share depends on access, productivity and land value.',
  localMarkets:
    'Limit occupancy and construction by demand for housing, shopping, office services and goods. See Growth → Demand.',
  economy: 'Local firms compete for outside sales. Select Growth → Orders to see the results.',
  pace: 'Development hours per city hour. At 8×, an eligible project takes three hours. Zero pauses occupancy and construction.',
  densify:
    'Allow occupied housing and workplaces to expand where access and demand are sufficient. Requires access or budget mode.',
  building:
    'Choose one building to set the use and size of this polygon. Choose Ordinary lots to restore the starting capacity for its density.',
  floors:
    'Each floor adds the same area. The occupied share stays the same when the floor count changes.',
  coverage: 'Percentage of the polygon covered by one floor. The rest is open space.',
  capacityLocked: 'Prevent expansion in this zone. Residents and jobs can still move in or out.',
  scale:
    'Multiply routine trips, automatic events and bookings. Existing trips keep moving when demand falls to zero.',
  holdDemand:
    'Hold the time of day for routine and gateway demand while the city clock advances. Clear to resume the daily profile.',
  demandTime:
    'Set a time of day for testing, such as 08:00 for the morning commute. Events and timetables keep their scheduled times.',
  naming:
    'Choose the language for automatic road and zone names. Names you edited are preserved. Off leaves existing names in place.',
  boundary:
    'Create gateways at open expressway ends. Automatic traffic scales with residents and jobs. Manual connections keep their own rates.',
  rain: 'Rain changes driving behaviour and raises crash exposure. Compare the same roads in dry and wet conditions.',
  frequency:
    'Multiply the likelihood of simulated crashes. Use higher exposure to test detours and recovery.',
  auto: 'Allow new streets and avenues to develop adjacent lots. You can replace them by drawing a zone.',
  theme: 'Follow the system appearance as it changes, or keep the map and controls light or dark.',
  sensitivity:
    'Set how far the map zooms for a wheel or trackpad movement. Zoom is centred on the pointer.',
  momentum: 'Control how far the view keeps moving after you release a drag.',
  labels: 'Show or hide road, zone and district names on the map.',
  vehicles:
    'Hide moving traffic to examine the layout. Travel continues while the overlay is hidden.',
  detail:
    'By scale shows queues and a sample of moving traffic at city scale. Zoom in for individual vehicles.',
  nodes: 'Mark junctions and road ends so you can see where roads connect.',
  lots: 'Show occupied roofs, vacant outlines and special buildings on the network map.',
  competition:
    'Allow homes and employers to compete for locations. Vacant buildings can close and reopen. Clear to use only access and the balance of jobs and workers.',
  landMetric:
    'Choose a measure of development, transport access or environmental impact to map and rank.',
  lanesVisible:
    'Emphasise separate traffic lanes on the map. Change lane counts in the road inspector.',
  query: 'Find roads, zones and districts by any part of their name.',
  open: 'Load a saved city or compatible road map from a local JSON file.',
  image: 'Choose a local image to align beneath the network for tracing.',

  kind: 'Choose a road class to apply its default speed, lane count and direction. Edit these individually afterwards.',
  lanes: 'Set the number of traffic lanes in each permitted direction.',
  speed:
    'Posted limit in km/h. Curves, gradients, weather and other traffic can reduce actual speeds.',
  pedestrians:
    'Auto adds sidewalks to streets and avenues at 80 km/h or less. Block removes sidewalks and surface crossings. Tunnels always exclude pedestrians.',
  'road-edit/pedestrians':
    'Auto uses each section’s class and speed limit. Tunnels remain closed to pedestrians.',
  oneWay:
    'Allow travel only from the start of the road to its end. Reverse the direction in the road inspector.',
  tunnel:
    'Pass beneath roads and water. Existing junctions stay connected when a section is converted. Press H to inspect underground.',
  bridge: 'Keep intermediate crossings separate. Connections are made at the ends of the overpass.',
  closed: 'Exclude this road from vehicle routes while preserving its geometry and settings.',
  angle: 'Hold Shift while drawing to snap the direction to multiples of this angle.',
  length:
    'Length in metres for the next straight segment from the chosen start. Enter at least 6 m.',
  bearing: 'Clockwise degrees from east. East is 0°, south is 90° and north is −90°.',
  roadName:
    'Leave blank to continue the name along the same road class and alignment. A typed name takes priority.',
  freshName:
    'For the next section, use a new name if automatic naming is on or leave it unnamed if it is off.',
  name: 'Rename the selected object. A manually edited name survives language changes.',
  use: 'The land use determines the purpose, timing and direction of trips.',
  zoneDensity:
    'Set the density limit for future construction. Existing capacity and occupancy are preserved. Automatic follows the district or local access.',
  density:
    'Set initial places per hectare. A density choice also sets a construction limit for homes and workplaces. District or medium follows the district where possible.',
  parkingSeconds:
    'Time allowance for finding a space and walking from it. The fee per visit is added separately. Neither changes recorded driving time.',
  capacity:
    'Maximum residents, jobs or visitors for this zone. An edit preserves the occupancy ratio and locks the new capacity.',
  occupied:
    'Set current residents, jobs or visitors directly. Development can change this again as time passes.',
  opacity: 'Set the visibility of the tracing image. Zero hides it without removing it.',
  bgwidth: 'Ground width of the reference image in metres. Its proportions are preserved.',
  bgx: 'Map X coordinate of the left edge in metres. Positive values move east.',
  bgy: 'Map Y coordinate of the top edge in metres. Positive values move south.',
  real: 'Enter the known distance between the two calibration marks in metres.',

  control:
    'Choose signals, priority, an all-way stop or an uncontrolled crossing. Automatic control follows the connecting roads.',
  priority: 'The main axis identifies the priority approaches or the first signal group.',
  cycle: 'Time in seconds for both signal groups to run once, including clearance time.',
  split:
    'Percentage of the signal cycle assigned to the main axis. Each group gives up time for clearance.',
  offset:
    'Seconds added to the signal clock. A larger value starts each green earlier relative to nearby junctions.',
  approach:
    'Select the road vehicles arrive on before editing its permitted exits or right of way.',
  'junction/name': 'Apply this name to the circulating road sections.',
  'junction/lanes':
    'Choose one or two circulating lanes. Two lanes need a larger outside diameter.',
  'junction/diameter':
    'Outside diameter in metres. A larger ring needs longer approaches and allows a higher circulating speed.',
  'junction/resetTurns':
    'Clear the old turn restrictions when replacing this junction with separate entries and exits.',
  'junction/first':
    'Give one approach green first so drivers can turn across opposing traffic. All its permitted movements can start. Together restores the shared start.',
  'junction/lead':
    'Seconds of green before opposing traffic can start. The other approach retains at least seven seconds of green.',
  'junction/timing':
    'Use a fixed offset for a corridor or change green when traffic reaches the detectors.',
  'junction/main':
    'Maximum time the main green can continue after a vehicle is detected on the cross street.',
  'junction/cross':
    'Maximum time the cross green can continue after a vehicle is detected on the main street.',
  'junction/rule': 'Override the main axis rule for the selected approach only.',
  external:
    'Use this junction as a connection to the surrounding region. Edit its rates to set fixed traffic volumes.',
  'gateway/name': 'Identify this external origin or destination in trip statistics.',
  'gateway/inbound':
    'Morning peak vehicles per hour entering the city here. The peak direction reverses in the evening.',
  'gateway/outbound':
    'Morning peak vehicles per hour leaving the city here. The peak direction reverses in the evening.',
  'gateway/through':
    'Vehicles per hour travelling across the city to another gateway. At least two gateways are needed.',
  'allow/from':
    'First restricted hour on the 24-hour clock. Equal start and end hours apply the rule all day.',
  'allow/to':
    'First hour when entry is allowed again. A smaller end hour carries the restriction past midnight.',

  edge: 'Select the direction of traffic affected by the obstruction.',
  lane: 'Count from the left while facing the direction of travel.',
  percent: 'Place the obstruction this far along the selected direction. Halfway is 50%.',
  clearance: 'Simulated minutes before this obstruction is cleared automatically.',
  venue: 'Choose the zone at the non-residential end of the wave.',
  type: 'Arrivals travel to the venue. Departures start there. Choose both for an event with a return wave.',
  volume: 'Expected additional trips in each direction scheduled. The realised count varies.',
  wait: 'Simulated minutes from now until trips begin to start.',
  duration: 'Spread the trip starts over this many minutes. A shorter wave creates a sharper peak.',
  stay: 'Delay between the end of the arrival wave and the start of departures.',
  'cal/intensity':
    'Change the share of routine trips concentrated into events and the extra turnout at stadiums. Off keeps ordinary daily profiles.',
  'cal/venue': 'Choose a venue to adjust its automatic events or stadium departure pattern.',
  'cal/groups':
    'Keep expected attendance unchanged. Groups begin leaving 20 minutes apart. Bookings are separate.',
  'cal/enabled':
    'Include this venue in automatic programming. Clearing it preserves bookings and routine demand.',
  'cal/name': 'Name the booking for the forecast and saved calendar.',
  'cal/site': 'Choose the venue that receives arrivals or generates departures.',
  'cal/home':
    'Choose one housing zone or distribute travel across homes by population and distance.',
  'cal/direction': 'Schedule travel towards the venue, away from it or in both directions.',
  'cal/repeat': 'Repeat from the first scheduled date at the same time of day.',
  'cal/day': 'First simulation day of the booking. Day 1 is Friday.',
  'cal/clock': 'Time of the first trip starts, before any travel to the venue.',
  'cal/volume': 'Expected travellers in each wave before the city trip multiplier is applied.',
  'cal/duration': 'Minutes over which each wave starts. Shorter windows concentrate demand.',
  'cal/stay': 'For a return journey, wait this many minutes after the inbound wave ends.',

  'tx/muted':
    'Fade roads and hide ordinary traffic while planning public transport. Traffic and Volume layers still show road conditions.',
  'tx/color': 'Choose the colour of this service on the map and in the service list.',
  'tx/name': 'Change the name used on the transit map, timetable and passenger itineraries.',
  'tx/headway':
    'Minutes between scheduled departures from each terminal. Shorter gaps add service and reduce expected waiting.',
  'tx/capacity':
    'Maximum passengers aboard one vehicle or train. Those unable to board wait for the next departure.',
  'tx/dwell':
    'Minimum seconds at each intermediate stop. Heavy boarding and alighting can extend the stop.',
  'tx/first':
    'First scheduled departure from both terminals. Use equal opening and closing times for all-day service.',
  'tx/last':
    'No new departures at or after this time until the next opening. An earlier closing time extends service past midnight.',
  'tx/enabled': 'Run this line. Suspending it cancels journeys that still need this service.',
  'tx/hold':
    'Delay closely spaced buses at intermediate stops for up to two minutes to restore spacing.',
  'tx/parking':
    'Park-and-ride spaces reserved by drivers using this stop. A pedestrian link from a nearby junction is needed.',
  'tx/catchment':
    'Show the reference distance around the stop. Walk access measures routes along sidewalks. Riders can walk farther.',
  'tx/angle':
    'Platform heading in clockwise degrees from east. The street entrance stays in place.',
  'walk-name': 'Name this pedestrian connection so you can locate it later.',
  'walk-share':
    'Scale the chance of walking the whole journey. Access walks to transit use their own route costs.',

  'terrain-place': 'Choose a place, then use its coordinates to fill latitude and longitude.',
  'terrain-lat': 'Latitude of the region centre in decimal degrees. North is positive.',
  'terrain-lon': 'Longitude of the region centre in decimal degrees. East is positive.',
  'terrain-size': 'Ground width in kilometres, centred on the current map view.',
  'terrain-height':
    'Load local greyscale elevations. Black and white correspond to the heights entered below.',
  'terrain-mask': 'Load a local water mask with white for water and black for dry land.',
  'terrain-min': 'Elevation in metres of black pixels or the base of a level surface.',
  'terrain-max': 'Elevation in metres assigned to white height-map pixels.',
  'terrain-level': 'Set all terrain inside the polygon to this elevation in metres.',
  'terrain-x': 'X coordinate of the northwest corner. Positive X runs east.',
  'terrain-y': 'Y coordinate of the northwest corner. Positive Y runs south.',
  'terrain-width':
    'Rescale the terrain in metres. Changing horizontal distances also changes road grades.',
  'terrain-relief': 'Adjust hill shading without changing elevations or driving conditions.',
  'terrain-contour':
    'Vertical interval in metres between elevation contours. Choose Off to hide contours.',

  'trial/day':
    'Day of the measured departures. This affects recurring events and the daily schedule.',
  'trial/start': 'Simulated start of the measured departures. Warm-up traffic starts earlier.',
  'trial/minutes':
    'Measured simulation time in minutes. Warm-up and time for trips to finish are additional.',
  'trial/warmup':
    'Allow time for traffic to build up and scheduled vehicles to reach the stops before the reporting window.',
  'trial/limit':
    'Maximum travel time counted per request. Unserved trips receive this full time in the capped mean.',
  'trial/seed':
    'Reuse a seed and reference plan to repeat the same departure sample and driver preferences.',
}

export function fieldTip(key: string) {
  if (key.startsWith('road-edit/allow/'))
    return 'Clear the box to restrict this class during the selected hours.'
  if (key.startsWith('turn/'))
    return 'Allow vehicles from the selected approach to take this exit. Other approaches keep their own turn rules.'
  if (key.startsWith('allow/') && !fields[key])
    return 'Allow entry for this vehicle class. Clear the box to restrict it during the selected hours.'
  return fields[key]
}

const actions: Record<string, string> = {
  'district/period':
    'Count completed trips and boardings since the start of this period or district creation, whichever is later.',
  'district/edit':
    'Drag corners, click a side to add a corner or press Delete to remove the selected corner.',
  'district/list': 'Compare residents, jobs and completed trips across districts.',
  'district/apply': 'Save this boundary. Press Enter to apply or Esc to cancel.',
  save: 'Save a snapshot of the current city and traffic state in this browser.',
  load: 'Open this saved city after saving the current one.',
  open: 'Choose a city file or a compatible road network from this computer.',
  export: 'Download the city, terrain and running simulation as a portable JSON file.',
  recovery: 'Download the original autosave for manual recovery.',
  delete: 'Remove this snapshot from this browser after confirmation.',
  new: 'Start this map after saving the current city.',
  remove: 'Remove the selection from the map. Undo restores the layout.',
  reverse: 'Swap the start and end of a one-way road to reverse permitted travel.',
  corridor: 'Copy this name along connected road sections that continue in the same direction.',
  follow: 'Keep the selected vehicle centred as it moves.',
  replan: 'Calculate a new route using current travel times and restrictions.',
  swap: 'Exchange the start and end junctions. One-way roads may require a different route.',
  extend: 'Draw a straight section from the current start using the length and angle above.',
  finish: 'Close the zone polygon through the selected corners.',
  back: 'Remove the most recent point in the current drawing.',
  image: 'Choose a local map image to trace under the road network.',
  calibrate: 'Mark two points with a known separation to set the map scale.',
  applyScale: 'Resize the image so the marked span has the entered ground distance.',
  removeImage: 'Remove the tracing image while keeping the roads and zones.',
  'shape/line': 'Click consecutive endpoints to draw straight sections.',
  'shape/curve':
    'Click the start, a control point and the end. The control point pulls the curve towards it.',
  'shape/arc':
    'Continue the tangent of the last section. Start at a connected road end to inherit its direction.',
  'zoneStyle/district': 'Draw the corners of a zone and press Enter to close the boundary.',
  'zoneStyle/frontage': 'Click the side of a road that should receive this land use.',
  'junction/preview': 'Preview a ring and its entry and exit links before replacing the junction.',
  'junction/build':
    'Replace the junction with the previewed roundabout. Approaching vehicles yield to circulating traffic.',
  'junction/cancel': 'Discard the roundabout preview and keep the current junction.',
  'intent/present': 'Show destinations and shared routes of vehicles currently on this road.',
  'intent/through': 'Include active vehicles whose remaining routes use this road.',
  'intent/arrivals': 'Show the origins and remaining paths of active traffic headed to this zone.',
  'intent/departures': 'Show destinations and remaining paths of active traffic that started here.',
  'intent/off': 'Hide trip origins, destinations and the shared route overlay.',
  'layer/network': 'Show the road hierarchy, moving vehicles and queue lengths.',
  'layer/speed': 'Compare current speed with the speed limit on each road.',
  'layer/flow': 'Colour roads by vehicles crossing the end of each section per minute.',
  'layer/growth':
    'Compare zone growth, construction, access to jobs and occupied places per hectare.',
  'layer/zones':
    'Colour zones by use. Stronger shades indicate higher planned density or capacity per hectare.',

  'block/Crash': 'Create a simulated crash at the selected lane and position.',
  'block/Works': 'Close the selected lane temporarily for road works.',
  clearIncident: 'Reopen the affected lane early. The queue still takes time to discharge.',
  schedule: 'Add the selected one-time waves on top of ordinary demand.',
  cancel: 'Remove this scheduled wave. Travellers already on their way continue.',
  'cal/new':
    'Schedule a fixed date, daily event or weekly event with an optional residential origin.',
  'cal/save': 'Store this booking in the city calendar and update the forecast.',
  'cal/cancel': 'Return to the calendar without saving this draft.',
  'cal/edit': 'Edit the booking and its future occurrences.',
  'cal/remove': 'Remove this booking and its future occurrences from the calendar.',
  'cal/hours': 'Change how far ahead the forecast looks from the current simulation time.',

  'tx/tab/matrix':
    'Compare transfer times between lines and inspect the stations at each interchange.',
  'tx/section/route': 'Inspect stations, connecting lines and departure loads in both directions.',
  'tx/period':
    'Compare both directions over this period. Transfers count as boardings on each service used.',
  'journey-mode': 'Compare all completed journeys or their share by mode in the selected period.',
  'tx/section/riders': 'Group current passengers by origin or destination and inspect transfers.',
  'tx/section/demand': 'Compare routes and the cost of driving for the same requests.',
  'tx/section/runs': 'Inspect a vehicle or check scheduled departures from each stop.',
  'tx/section/edit': 'Change stops, alignment, capacity, timetable and service colour.',
  'tx/new/bus': 'Click street junctions in order. The bus needs a road route in both directions.',
  'tx/new/metro':
    'Choose metro stops in order. Click a stop on another line to create an interchange.',
  'tx/new/rail': 'Choose regional stations in order. Trains will serve both directions.',
  'tx/place/new':
    'Place a stop for one or more lines. Buses need a street or avenue junction nearby.',
  'tx/place/rail':
    'Place a regional station near a road to align its platform and provide an entrance.',
  'tx/place/metro': 'Place a metro station within 100 m of a street to align it with the curb.',
  'tx/place/move': 'Choose a new position for this stop. Each line using it will be updated.',
  'tx/tab/lines': 'Create a line or select a service to adjust frequency, hours and capacity.',
  'tx/tab/stops': 'Place stations and inspect transfers, queues and park-and-ride access.',
  'tx/tab/journeys': 'Review complete journeys including access, transfers and the final walk.',
  'tx/save': 'Save the ordered stops as one edit. A line needs at least two stops.',
  'tx/back': 'Remove the stop before the insertion point.',
  'tx/repair': 'Centre the affected section and edit the track between these stations.',
  'tx/relax':
    'Adjust the guides to ease this curve if the adjoining sections can still meet the limits.',
  'tx/auto-angle': 'Remove the fixed heading and align the station with the track.',
  'tx/edit': 'Insert, remove or append stops. Saving a changed sequence cancels affected journeys.',
  'tx/cancel': 'Discard the current transit draft.',
  'tx/delete': 'Remove this line or unused stop. Removing a line cancels its remaining trips.',
  'tx/run': 'Inspect origins, destinations and transfers for people aboard this vehicle.',
  'tx/group/origins':
    'See where each journey started, the current boarding stop and any previous line.',
  'tx/group/destinations': 'See final destinations, alighting stops and onward lines.',
  'tx/origin': 'Show a passenger itinerary from this origin. Right-click to centre the map.',
  'district-window': 'Choose active journeys or totals for trips completed during this period.',
  'roadstats/demand':
    'Inspect trip purposes and the origins and destinations of vehicles using each direction.',
  'od-view/live': 'Show trips on this road now.',
  'od-view/pairs': 'Rank recorded origin and destination pairs by exits from this road.',
  'od-view/ends': 'Rank trip origins and destinations separately over the selected period.',
  'od-back': 'Return to the map position before inspecting this pair.',
  'roadstats/modes': 'Compare vehicles present now with exits during the selected period.',
  'tx/destination': 'Show a passenger itinerary to this destination. Select it again to clear.',
  'walk/path': 'Draw a pedestrian connection between local streets or paths.',
  'walk/bridge': 'Cross water or an expressway. Only the two ends connect to other paths.',
  'walk/trace': 'Choose two points to test a pedestrian route up to 4 km.',
  'walk/toggle':
    'Allow short trips entirely on foot. Walks to and from transit remain available either way.',
  'walk/apply': 'Finish the current pedestrian link or calculate the test route.',
  'walk/back': 'Remove the last point from the pedestrian path.',
  'walk/clear': 'Clear the points in the current drawing without changing existing links.',
  'walk/set': 'Use this walking preference for future trips.',

  'terrain/world':
    'Choose a real region by latitude and longitude. Downloading the data requires a connection.',
  'terrain/download':
    'Fetch height and water data online. The terrain is included in subsequent city saves.',
  'terrain/preset': 'Copy the selected location into the latitude and longitude fields.',
  'terrain/image': 'Import a local height map, a water mask or both.',
  'terrain/flat': 'Create level terrain to edit with polygons.',
  'terrain/water': 'Draw a water body. Road crossings need an overpass.',
  'terrain/land': 'Mark this polygon as dry land and preserve the elevations.',
  'terrain/level': 'Set the elevation inside a polygon without changing its water coverage.',
  'terrain/align': 'Move or rescale terrain beneath the road network.',
  'terrain/alignMap': 'Apply the northwest corner and width, then recalculate grades.',
  'terrain/apply': 'Apply the selected terrain edit to the polygon.',
  'terrain/remove': 'Remove terrain and its effects on road grades and pedestrian access.',

  'series/active': 'Vehicles on the road at each one-minute sample.',
  'series/speed': 'Mean speed of vehicles currently on the network.',
  'series/stopped': 'Vehicles travelling below about 5 km/h at the sample time.',
  'series/arrivals': 'Road journeys completed during each minute.',
  'series/delay': 'Average time lost per completed road trip, including waiting for entry.',
  'series/p90': 'Nine in ten completed trips in that minute took this long or less.',
  'series/failed': 'Trips abandoned during the minute, including those without a usable route.',
  'series/pending': 'Road trips waiting for space to enter the network.',
  window: 'Change the interval used for the charts and average road statistics.',
  baseline: 'Capture this period for comparison with later measurements in the same city.',
  unpin: 'Remove the comparison period from the traffic charts.',
  csv: 'Download the recorded road statistics as a CSV file.',
  'trial/open': 'Compare two transport plans with the same trip requests.',
  'trial/pin': 'Keep the current layout, services, demand and events as the comparison reference.',
  'trial/previous': 'Use the plan before the last layout or service edit as the reference.',
  'trial/run': 'Run both plans in a separate simulation using paired departures and driver traits.',
  'trial/cancel': 'Stop the current comparison without changing your city.',
  'trial/clear': 'Discard the reference and results so another plan can be pinned.',
}

export function actionTip(command: string) {
  const [group, item] = command.split('/')
  if (group === 'new' && item?.endsWith('-terrain'))
    return 'Open this offline terrain without the starter roads or zones.'
  return actions[command] ?? actions[group + '/' + item] ?? actions[group]
}

export function describeControl(control: HTMLElement) {
  const { action, field } = control.dataset
  const name = control.getAttribute('name')
  const key = field || control.id || (name ? 'trial/' + name : '')
  const text = action ? actionTip(action) : fieldTip(key)
  if (action && target(action) && !control.title.includes('Shift-click')) {
    const hint = control.title || text
    control.title = (hint ? hint + ' · ' : '') + 'Shift-click to open a floating report.'
  }
  if (!text) return
  if (!control.hasAttribute('title')) control.setAttribute('title', text)
  if (!control.hasAttribute('aria-description')) control.setAttribute('aria-description', text)
  const label = control.closest('label')
  if (label && !label.hasAttribute('title')) label.setAttribute('title', text)
}

const selector = 'input,select,button[data-action]'

export function installTips() {
  for (const control of document.querySelectorAll<HTMLElement>(selector)) describeControl(control)
  // Most updates replace only text nodes. Visit the newly inserted controls
  // without walking the rest of a chart or inspector on each refresh.
  const observer = new MutationObserver((records) => {
    for (const record of records)
      for (const node of record.addedNodes) {
        if (!(node instanceof HTMLElement)) continue
        if (node.matches(selector)) describeControl(node)
        else if (node.childElementCount)
          for (const control of node.querySelectorAll<HTMLElement>(selector))
            describeControl(control)
      }
  })
  observer.observe(document.body, { childList: true, subtree: true })
}
