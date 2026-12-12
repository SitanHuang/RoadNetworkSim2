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
    <h3>Headway, waiting and boardings</h3>
    <p>Headway is the scheduled time between departures in each direction. Waiting now counts passengers ready to board at all stops on the line. Select <b>Now</b> for the current queue and load. For a count of <b>Boardings</b> across all stops and both directions, choose <b>15m</b> through <b>24h</b> or <b>All</b> since opening. A shorter recording time appears beneath the count when the selected period is incomplete. Mean wait covers people who boarded during that period. A passenger who changes from bus to metro contributes one boarding to each line and one completed journey after the last walk.</p>
    <p>In <b>Demand → Before boarding</b>, passengers on earlier legs still need another service before their transfer to this line. On foot includes walks to the first stop and between platforms. Driving counts journeys to station parking. Only people ready to board count as waiting. A choice and the resulting boarding can fall in different reporting periods.</p>
    <p>In the chart for all lines, bars count boardings per five minutes. The line gives the queue at the start of each interval. Dots count denied boardings. The last interval is still in progress.</p>
    <h3>Route and Riders</h3>
    <p><b>Route</b> lists people waiting for this service in either direction. ↓ follows the stop order and ↑ runs in reverse. Load is the share of seats and standing places used across departures in the selected period. With <b>All</b>, loads cover the time since the last network edit. Hover for peak loads. A dash means no sample, a blank means a terminal and 0% means empty departures.</p>
    <h3>Journey origins and destinations</h3>
    <p>Select a stop for passengers waiting there, a vehicle for passengers aboard it or <b>Riders</b> for everyone aboard the line in both directions. Switch between <b>Origins</b> and <b>Destinations</b>.</p>
    <ul><li><b>A</b> marks where journeys began. A plus sign marks where passengers board this service. Previous line lists the services they used to reach it.</li>
    <li><b>B</b> marks final destinations. A minus sign marks where passengers leave this service. Next transfer lists onward lines.</li></ul>
    <p>Choose <b>Live</b> to follow a person. To trace a day of travel, choose <b>24h</b> at a stop or on a line. Historical counts include people who boarded during that period. Their intended alighting stops and transfers are shown even if the trip was interrupted later. A missed boarding adds no passenger to the map. At city scale, only the largest flows are labelled. Zoom in or select a district to see smaller counts.</p>
    <p>Hover over a district or stop name to locate it. Right-click to centre the map without leaving the panel. In Live, click an origin or destination for one example itinerary and select <b>Inspect passenger</b> to follow that person. Dashed lines indicate walking legs.</p>
    <h3>Empty lines and low ridership</h3>
    <p>Under <b>Demand</b>, compare the successive counts over the same period as on Route. Mean costs use requests for which both driving and transit were available. Timed reports include the current minute and can span edits. Choose <b>All</b> to study decisions since the last network edit. Service totals since opening include earlier layouts.</p>
    <h3>Walk to first stop</h3>
    <p>In <b>Demand</b>, each proposal to start a transit journey on foot is counted once on its first line. <b>Best</b> counts the trips for which this was the preferred transit route. <b>Chose</b> counts travellers who selected it. <b>Rate</b> divides Chose by Best in that row. <b>Share</b> divides Chose by the total chosen across all distance bands. A choice counts at departure even if the traveller never boards.</p>
    <p>Every minute on foot adds to the trip cost. The cost increases faster after 500 m for a bus, 875 m for metro and 1,250 m for regional rail. Passengers differ in how much they mind walking. More frequent trains or a long queue on the road can make a longer walk worthwhile. The maximum search distance is 2,500 m at each end. The extra cost does not slow anyone down.</p>
    <p><b>Driveway wait</b> appears when the driving option included a queue to enter the street. The count and mean wait cover only those affected requests, including people who chose transit. For park-and-ride, allow for the same wait on the drive to the station. A long queue can mean missing the last train.</p>
    <table><tr><th>Small count</th><th>Checks</th></tr>
    <tr><td>Eligible requests</td><td>Check activity and the time of day. Walking-only trips, service vehicles and matched returns by car or taxi are excluded.</td></tr>
    <tr><td>Boarding considered</td><td>Check hours, station access, transfers and the walk from the last stop to the destination.</td></tr>
    <tr><td>Best transit route uses line</td><td>Look for a competing service under Other best routes. Compare headways and travel times.</td></tr>
    <tr><td>Chose that route</td><td>Compare weighted transit time with driving and parking. Shorter walks and waits can outweigh faster trains.</td></tr></table>
    <h3>Queues and failures</h3>
    <p>One journey may include several boardings. Each full vehicle that leaves a rider behind adds a denial. A wait longer than three headways or 30 min, whichever is longer, counts as lost at the next minute check. <b>Journeys</b> reports whole trips, including transfers.</p>`,
  ],
  walk: [
    'Walking and footbridges',
    `<p>Streets and avenues have sidewalks on both sides, even along one-way roads. At a junction, adjacent sidewalks meet at the corners. Crosswalks are added automatically across streets and avenues unless a surface expressway, ramp or water blocks the crossing. You can draw a footpath for a shortcut between junctions. Press <kbd>W</kbd> and zoom in to see striped crossings. Pedestrians walk at 1.35 m/s. Crowding, signal delays and interactions with turning vehicles are omitted.</p>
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
    <p>At lots within 7.5 km of the origin, driving to the station can compete with walking to the same platform. The driving leg needs a legal route. A space is reserved when the trip is chosen, so occupancy includes cars still approaching. On arrival the driver spends 90 s parking and walks to the platform. A failed drive releases the space.</p>
    <h3>Parking duration</h3>
    <p>For a local office commute the space is held until pickup or midnight. Other stays are 12 hours for airport trips, 9 for work outside the city, 8 for shifts, 7 for school, 3 for events and 2 for other trips. Expiry alone never sends a car onto the road.</p>
    <h3>Office returns</h3>
    <p>Each trip home can be matched to one completed arrival that day from the same housing district at the same office district. Open <b>Statistics → Office returns</b> to check how many were matched by mode. These are requests for trips home, so a traveller delayed on the way home has already been counted. With demand held at a fixed time, matching is paused.</p>
    <p>A driver who parked at work drives home. A passenger who left a car at a station takes transit back to that station, walks to the lot and spends 90 s collecting the car before driving home. The whole trip counts once under <b>Mixed</b> at arrival. Check <b>Driving from stops</b> under <b>Journeys</b> to see how many are on the last leg.</p>
    <p>Walkers try to walk home and can switch to transit. Transit riders can change lines. If no suitable service is available when a return is planned, a taxi is requested. This also applies if the lot has closed. An interruption after departure can still leave the trip unserved.</p>
    <h3>Destination parking cost</h3>
    <p>The district allowance is expressed in equivalent driving seconds. It can include searching, walking and a fee converted to time. It affects the choice between driving and transit without adding time to recorded arrivals. Defaults are 210 s at ordinary destinations and 420 s at airports. Trips to an external gateway use 90 s and taxis use 60 s. For an unmatched office return, the parking allowance at work is used again in the choice between car and transit.</p>`,
  ],
}
