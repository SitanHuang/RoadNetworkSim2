import type { Pages } from './search.ts'

export const passengers: Pages = {
  transfers: [
    'Transfers and interchanges',
    `<p>Two lines can meet at a shared stop or at separate stops linked on foot. A track crossing by itself supplies no transfer. Stop names are labels, so giving two stations the same name does not link them.</p>
    <h3>Shared station</h3>
    <p>When drawing the second line, click the existing station. A change there takes 45 s before waiting for the next service. At <b>Exchange</b> in Northmoor, a passenger can change between M1, B1 and the airport train. A shared station needs space for the longest train and a nearby street junction if buses call.</p>
    <h3>Separate platforms in Chicago</h3>
    <p>At Jackson, the Red and Blue lines have separate stations with a common entrance in the preset. For a similar connection on another map, place two buildings along the same sidewalk. Leave room for each approach. Keep the route between entrances within 220 m. The walk from each platform to its entrance and the 45 s allowance are added to the connecting walk.</p>
    <p>Open either station’s <b>Walking transfers</b> list to check the link. If it is missing, test the walk between entrances with <b>Walk → Route test</b>. A footbridge may shorten the route across an expressway. The preset’s shared entrance coordinates cannot be assigned by hand.</p>
    <h3>Transfer matrix</h3>
    <p><b>Transit → Transfers</b> gives the quickest interchange for each pair of lines. Select a cell to locate it. Times exclude the wait for the connecting departure. A trip can use up to three rides on distinct lines, so a long wait or a third change can rule out a seemingly convenient journey.</p>`,
  ],
  riders: [
    'Passengers, loads and demand',
    `<p>Open <b>Transit → Lines</b> and select a service. To see street traffic behind the route, clear <b>Fade roads and hide traffic</b>. In <b>Runs</b>, select a vehicle for its current load. Each carriage displays the same occupied share because capacity is assigned per train.</p>
    <h3>Route and Riders</h3>
    <p><b>Route</b> lists people waiting for this service in either direction. ↓ follows the stop order and ↑ runs in reverse. Load is the share of seats and standing places used across recorded departures. Hover for peak loads. A dash means no sample, a blank means a terminal and 0% means empty departures.</p>
    <p><b>Riders</b> groups passengers on board by next transfer, final destination and alighting stop. Choose a destination for an example itinerary. Dashed lines mark walks. A rider who leaves the train downtown may still have a second ride to the airport.</p>
    <h3>Empty lines and low ridership</h3>
    <p>Under <b>Demand</b>, compare successive counts since the last network edit. Boardings can include earlier layouts.</p>
    <table><tr><th>Small count</th><th>Checks</th></tr>
    <tr><td>Eligible requests</td><td>Check activity and the time of day. Walking-only trips and service vehicles are excluded.</td></tr>
    <tr><td>Boarding considered</td><td>Check hours, station access, transfers and the walk from the last stop to the destination.</td></tr>
    <tr><td>Best transit route uses line</td><td>Look for a competing service under Other best routes. Compare headways and travel times.</td></tr>
    <tr><td>Chose that route</td><td>Compare weighted transit time with driving and parking. Shorter walks and waits can outweigh faster trains.</td></tr></table>
    <h3>Queues and failures</h3>
    <p>One journey may include several boardings. Each full vehicle that leaves a rider behind adds a denial. A wait longer than three headways or 30 min, whichever is longer, counts as lost at the next minute check. <b>Journeys</b> reports whole trips, including transfers.</p>`,
  ],
  walk: [
    'Walking and footbridges',
    `<p>Streets and avenues have sidewalks on both sides, even along one-way roads. Adjacent sidewalks meet at corners. Press <kbd>W</kbd> and zoom in to see striped crossings. Pedestrians walk at 1.35 m/s. Crowding and signal delay at crossings are omitted.</p>
    <h3>Walking network</h3>
    <table><tr><th>Walk tool</th><th>Connections</th></tr>
    <tr><td>Footpath</td><td>Click points and press Enter to build. Place the ends within 35 m of a sidewalk or another accessible link.</td></tr>
    <tr><td>Footbridge</td><td>Span water, ramps or a surface expressway. Only the two ends connect. Land on dry ground near the walking network.</td></tr>
    <tr><td>Route test</td><td>Click two points and press Enter to trace up to 4 km. Clear the result before testing another pair.</td></tr></table>
    <p>A walk normally starts or ends at a driveway or district. A sidewalk within 100 m can provide access. A short trip of up to 120 m within a block can cross open ground. Detours around water or fenced roads can put an apparently nearby station out of reach.</p>
    <h3>Short trips</h3>
    <p><b>Walk instead of ride</b> controls walking for the whole journey. <b>Walk preference</b> scales the likelihood of this choice. Click <b>Apply preference</b> after changing it. Access to stations, transfers and final walks remain available with short trips switched off.</p>
    <p>In Select, click a teal pedestrian to inspect the path. For a transit rider, <b>Locate</b> centres the map on the passenger. Use it again after boarding to find the vehicle. The Walk panel counts trips entirely on foot. Other walking stages appear under Transit.</p>`,
  ],
  parking: [
    'Parking and park and ride',
    `<p>Station parking lets a passenger drive part of the way to a destination. District parking cost affects the appeal of driving all the way. Both can change transit demand.</p>
    <h3>Station access</h3>
    <p>In <b>Transit → Stops</b>, select the station and set <b>P+R spaces</b> above zero. Check <b>Street access</b>. The entrance needs a street or avenue junction within 180 m and a walking route from that junction within 240 m. A station without a road connection can still serve pedestrians.</p>
    <p>Lots within 7.5 km of the origin are considered when the traveller cannot walk directly to that station. The driving leg needs a legal route. A space is reserved when the trip is chosen, so occupancy includes cars still approaching. On arrival the driver spends 90 s parking and walks to the platform. A failed drive releases the space.</p>
    <h3>Parking duration</h3>
    <p>Airport trips occupy a space for 12 hours, work 9, shifts 8, school 7, events 3 and other trips 2. Return trips are generated separately. A space becoming free does not schedule a car trip home.</p>
    <h3>Destination parking cost</h3>
    <p>The district allowance is expressed in equivalent driving seconds. It can include searching, walking and a fee converted to time. It affects the choice between driving and transit without adding time to recorded arrivals. Defaults are 210 s at ordinary destinations and 420 s at airports. Trips to an external gateway use 90 s and taxis use 60 s.</p>`,
  ],
}
