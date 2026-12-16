export const city: Record<string, [string, string]> = {
  districts: [
    'Districts and density plans',
    `<p>A district groups zones and transit stops within one boundary, so homes and businesses can share a district while keeping their individual uses and connections.</p>
    <h3>Central business district</h3>
    <ol>
      <li>Press <kbd>A</kbd> for <b>Districts</b> and choose <b>New district</b>. Click around the business area, then press <kbd>Enter</kbd> or click the first corner again.</li>
      <li>Name the district CBD and set <b>Development → High density</b>. In <b>Zone</b> (<kbd>Z</kbd>), leave <b>Density</b> at <b>District or medium</b>. Draw separate office, commercial and residential polygons. Add a hospital and set its own capacity.</li>
      <li>For a smaller residential block, set <b>Density</b> to <b>Low</b> before drawing it. In <b>Select</b>, change <b>Density plan</b> to <b>District · High</b> if you later want to allow expansion. Click the district name to return to its report.</li>
    </ol>
    <h3>Land use and occupied density</h3>
    <p>On <b>Land use</b>, colour indicates use and a stronger shade indicates higher density. Zoom in for the label or hover over a zone to check the source. A zone plan takes precedence over the district plan. Without either plan, the shade comes from the nearest initial capacity per hectare for that use. This also applies to older saves. Schools, hospitals, stadiums, airports and attractions have their own site sizes.</p>
    <p><b>Growth → Density</b> gives residents or occupied jobs per hectare. A new high-density block can still be nearly empty.</p>
    <h3>Development</h3>
    <p>A density plan sets initial capacity on new sites and the limit for later construction. A change of plan preserves existing capacity and occupancy. For example, a hectare of high-density housing starts with room for 240 people and can expand to 356 if access, jobs and demand allow it. To change the number of places immediately, edit <b>Capacity</b>. Clear <b>Lock capacity</b> to allow further construction.</p>
    <p>Choose <b>City default</b> and leave individual zones on <b>Automatic</b> for limits based on access. <b>Hold</b> freezes occupancy and expansion throughout the district, including zones with their own plan. New roads there receive no automatic frontage while the hold is in effect. You can still draw zones by hand.</p>
    <h3>Statistics</h3>
    <p>Population and jobs reflect current occupancy. The figures per square kilometre use the full district area, including roads and open land. Jobs include offices, commercial and industrial sites. Hospitals and other special sites appear in the land use table. Expand <b>Zones</b>, <b>Stops</b> or <b>Lines</b> to inspect individual members.</p>
    <p>Choose a period between 15 minutes and 24 hours. Completed journeys count once on arrival. <b>Within</b> means both ends are in the district. <b>In</b> and <b>Out</b> count trips with one end inside. A trip between districts counts in both reports. Transit share includes mixed trips. Boardings count each boarding at a stop inside the boundary, including transfers.</p>
    <p>History begins when you create the district. Editing its boundary changes membership immediately. Earlier journeys and boardings stay with the district where they were recorded.</p>
    <h3>Boundaries</h3>
    <p>Each zone belongs to the district containing its area centroid. A stop belongs to the district containing its entrance, or its marker if it has no separate entrance. Districts can share edges and corners. A point on a shared edge belongs to the older district.</p>
    <p>Use <kbd>Ctrl + F</kbd> to find a district. In <b>Edit boundary</b>, drag a corner, click a side to add a corner, or select a corner and press <kbd>Delete</kbd>. Hold <kbd>Alt</kbd> to bypass snapping. <kbd>Backspace</kbd> undoes one step, <kbd>Enter</kbd> applies the draft and <kbd>Esc</kbd> discards it. Removing a district leaves its roads, zones and stops in place.</p>`,
  ],
  town: [
    'Land use and zones',
    `
    <h3>Frontage and zone boundaries</h3>
    <p>A frontage occupies one side of a road and follows it when you move a junction. A polygon zone keeps its boundary when nearby roads move and can have entrances on several roads. Use <b>Land use</b> to see the assignments and <b>Zone</b> (<kbd>Z</kbd>) to change them.</p>
    <ul>
      <li><b>City → Develop new roads</b> is also called <b>Automatic frontage</b> in the road and zone panels. New streets attract homes or shops. Avenues can also attract offices. The choice depends on how much housing and employment space the town already has.</li>
      <li><b>Street side</b> replaces the frontage on the side you click. Choose a dry stretch of street or avenue at least 32 m long at ground level. Bridges, ramps, expressways and roundabout rings have no frontage.</li>
      <li><b>Polygon</b> is useful for a campus or an industrial estate. Click at least three corners and press Enter. Automatic strips whose centres fall inside the boundary are removed. Check for overlapping manual assignments.</li>
    </ul>
    <h3>Capacity and daily traffic</h3>
    <p>With <b>District or medium</b>, the district plan sets the initial capacity per hectare. Where there is no plan, manually drawn zones start at medium density. Automatic frontage starts at low density on streets and medium density on avenues. Medium gives three times the low value and high gives eight times as much. One hectare of medium residential land has room for 90 residents.</p>
    <table><thead><tr><th>Use</th><th>Low per ha</th><th>Typical demand</th></tr></thead><tbody>
      <tr><td>Residential</td><td>30</td><td>Origins and returns</td></tr>
      <tr><td>Office</td><td>60</td><td>Morning commute</td></tr>
      <tr><td>Industrial</td><td>20</td><td>Early and late shifts</td></tr>
      <tr><td>Commercial</td><td>25</td><td>Midday and evening shopping</td></tr>
      <tr><td>School</td><td>60</td><td>Weekday bell times</td></tr>
      <tr><td>Hospital</td><td>60</td><td>Daytime and overnight visits</td></tr>
      <tr><td>Airport</td><td>20</td><td>Groups of flights</td></tr>
      <tr><td>Stadium</td><td>200</td><td>Match crowds</td></tr>
      <tr><td>Attraction</td><td>15</td><td>Leisure trips and shows</td></tr>
    </tbody></table>
    <h3>Street entrances</h3>
    <p>In <b>Select</b>, click the zone. Up to five adjacent street lots or eight avenue lots share one driveway. <b>Nearby junctions</b> lists up to four alternative access points. For a disconnected campus, add a street junction within 320 m of the boundary on the same bank. Junctions touching ramps or expressways are excluded.</p>`,
  ],
  growth: [
    'Growth and budget',
    `
    <h3>Market demand</h3>
    <p>Choose <b>Growth → Demand</b> or click <b>Homes</b>, <b>Shops</b>, <b>Offices</b> or <b>Industry</b> below the inspector. The gap is expected demand less built capacity. A positive gap means a shortage and a negative gap means a surplus. Housing is measured in residents and workplaces in jobs. Each bar is scaled to the larger of demand and capacity for that use.</p>
    <p>For example, a town with room for 6,000 residents and demand for 5,000 has a surplus of 1,000 places. If only 4,000 places are accessible after travel costs, another 1,000 are listed under <b>Demand limited by access</b>. Try improving access to jobs or services before adding more housing.</p>
    <p>Check <b>Vacancy</b> for empty space and <b>Access</b> for poorly connected zones. The map behind the report rates suitability for the selected use on a scale of 0–100. The ranked sites include other uses, so check the current occupants before rezoning. Click a site to inspect it and press Backspace to return.</p>
    <p>Local jobs and reachable outside jobs support housing. Residents and businesses buy goods and services. Regional contracts add demand for workers. Shops lose some sales when goods cannot be delivered. Each customer is assigned to the factory entrance with the lowest truck travel cost. Imports can cover part of any shortfall. Industrial demand includes goods that could be produced locally even if they are imported today. These estimates do not add delivery vehicles.</p>
    <p><b>Current demand</b> is based on activity now. The table uses a slower estimate for construction and occupancy. About 63% of a sustained change is reflected after one development day, or three city hours at 8×. The graph records the gap every five city minutes for up to 24 hours. Its change is measured from the start of the displayed period.</p>
    <p>Under <b>City → Local market demand</b>, a shortage of customers limits growth even if a site is well connected. Clear the setting to keep the estimates for reference and use the earlier access and jobs rules. Planned growth and Hold occupancy ignore the market limit.</p>
    <h3>Households and migration</h3>
    <p>In <b>Homes</b>, scroll to <b>Housing and employment</b>. Net migration counts residents gained or lost during development. The figure for households formed locally counts new households among existing residents and subtracts those lost when households combine. Both figures cover up to 24 city hours of uninterrupted development and exclude direct edits.</p>
    <p>Under <b>City → Housing cost</b>, set the share of income spent on housing at normal vacancy. The default is 31%. Accessible vacancies ease costs, while empty lots without access do little to help. Higher costs discourage moves into town. Some residents share housing, so the number of households can fall even when the population stays level.</p>
    <h3>Industry and regional investment</h3>
    <p>Open <b>Offices</b> to compare purchases by households and businesses. Businesses include other offices, so new employers can support accounting, software and other services. The 2023 US input-output and employment accounts are used as a reference on every map. The responses to costs and investment are game assumptions.</p>
    <p>Under <b>City → Regional investment</b>, 100% is the normal pool of mobile jobs. At 50%, half as many jobs are available across the region. The city competes with an outside location. Shorter trips, higher productivity and lower land costs improve its share. For industry, compare freight access before and after building a connection. A sector without any sites is rated at a neutral location until a site is built.</p>
    <p>Investment is separate from <b>Growth → Orders</b>. Regional orders come from connected buyers and can generate outbound trucks. The investment figure estimates jobs a location could attract. An existing city's employment mix is used to estimate established customers on first load. This estimate is retained when the city is saved.</p>
    <h3>Growth map</h3>
    <p>In Select, choose <b>Growth</b>. The plots record residents and jobs every five minutes for up to 24 hours. The figures above each plot give the net change over the displayed period, including edits. Hover over a zone name to locate it. Right-click to centre the map or click to inspect the zone.</p>
    <p><b>Next hour</b> colours the map by projected change as a fraction of capacity. The table ranks zones by the number of people moving in or out. <b>Construction</b> shows projects in progress and zones at their limit. For a constrained zone, inspect the cause before adding roads. <b>Access</b> lists the least accessible zones first. <b>Density</b> compares residents or occupied jobs per hectare.</p>
    <p>Choose <b>Value</b> or use the <b>Land study</b> menu for vacancy, access to jobs, walking detours and other local conditions. See <b>Land value, suitability and vacancy</b> for the contribution of each factor.</p>
    <h3>Occupancy</h3>
    <p>Select a zone to edit <b>Capacity</b> and <b>In use</b>. Capacity changes preserve the occupied fraction. To expand a site without adding trips immediately, note the old count and restore it under In use after increasing capacity.</p>
    <p>Residential, Office, Commercial and Industrial zones start around 40% full. Schools, hospitals, attractions, airports and stadiums start full and keep their assigned occupancy. In <b>City → Automatic names</b>, English and 中文 apply to generated road and zone names. Custom names are retained.</p>
    <h3>City → Development</h3>
    <ul>
      <li><b>Access and jobs</b> favours housing near jobs and services, and workplaces near residents. A shortage of residents can leave offices empty even on a fast road.</li>
      <li><b>Planned growth</b> allows zones to fill towards capacity regardless of access. Trips can still fail if the network is incomplete.</li>
      <li><b>Hold occupancy</b> keeps current counts while demand varies by time of day. <b>Development pace</b> sets the number of development hours per city hour when growth is enabled. <b>Trip multiplier</b> changes the rate of new trips.</li>
      <li><b>Access with budget</b> adds construction costs, upkeep and taxes to Access and jobs.</li>
    </ul>
    <h3>Development market</h3>
    <p>Open <b>City</b> and choose <b>Access and jobs</b> or <b>Access with budget</b>. A wider market allows zones with longer trips to grow. Compare current occupancy, the target at current capacity and the change expected over the next hour. The setting takes effect as soon as you choose it. Existing residents and jobs move gradually.</p>
    <p>If every activity has the travel cost listed below, access is about 80%. This is the minimum for construction. A shorter trip to one activity can offset a longer trip to another. These times place no limit on individual journeys.</p>
    <table><thead><tr><th>Market</th><th>Cost</th><th>Use</th></tr></thead><tbody>
    <tr><td>Local</td><td>4.5 min</td><td>Short trips in a compact town. Also used for saves without a market setting.</td></tr>
    <tr><td>City</td><td>10 min</td><td>Commuting across town. The two Urban maps open with this setting and projects already under construction.</td></tr>
    <tr><td>Regional</td><td>15 min</td><td>Longer journeys between towns or to distant jobs.</td></tr></tbody></table>
    <h3>Construction</h3>
    <p>Enable <b>Allow denser development</b> under Access and jobs or Access with budget. In a new city, the default pace is 8×. Older saves keep their previous pace and begin with expansion off. A manual capacity change checks <b>Lock capacity</b>. Clear it to allow construction again.</p>
    <p>Inspect a zone under <b>Development</b>. Every five minutes, some of the gap between current occupancy and the target is closed. The one-hour estimate assumes access, jobs per worker and the budget stay unchanged. For example, if homes cannot fill because of a shortage of jobs, try adding offices on a connecting street.</p>
    <p>Construction requires at least 80% access and both occupancy and its target must reach 80% of capacity. Progress pauses if these conditions lapse or the city goes into debt. After 24 development hours (three city hours at 8×), up to 20% more space becomes available. New occupants move in gradually. Where no density plan applies, better access can raise the density limit at 90% and 96%.</p>
    <h3>Access score</h3>
    <p>Access is recalculated after layout edits and every five simulated minutes. For each activity the best combination of destination size and travel cost is used. Before the market adjustment, a 20-minute cost scores about 37%. Housing scores combine work, shopping and other activities.</p>
    <p>Select a zone and scroll to <b>Access to destinations</b>. Each row gives the site and mode with the lowest weighted cost for one activity. Hover over the minutes to separate travel cost from the penalty for a small site. Hover over the name to locate the site, right-click to centre the map or click to inspect it. Individual travellers can choose other sites. Choose a period in the zone inspector to compare inbound and outbound trips by mode under <b>Completed journeys</b>.</p>
    <p><b>No route</b> means this activity contributes zero. If there are no occupied sites or gateways for an activity anywhere on the map, it is left out of the average. A wider market cannot restore a missing connection.</p>
    <p>Occupied sites are compared with the largest of their type, up to 2,000 occupants. Gateway flows are compared with 900 vehicles per peak hour in the relevant direction. Through traffic is excluded. Below the reference size, a site with half the occupants or flow receives about 90% of the weight.</p>
    <p>Road access includes turns, signals, congestion, local travel to the entrance and any parking penalty above 210 s. Walking routes up to 4 km count when walking is enabled with a positive share. Up to two transfers are allowed by public transport if the connecting services are running. Seat availability, competition for jobs and park and ride are omitted from this estimate.</p>
    <h3>Road costs</h3>
    <p>Each lane metre costs 50 credits for streets, 60 for avenues, 80 for ramps or 100 for expressways. Bridges cost four times as much. A signal adds 20,000. Only increases in replacement cost are charged. Daily upkeep is 0.2% of replacement cost. Compare it with <b>Daily tax</b> before building. Occupancy can fall in debt but cannot rise.</p>`,
  ],
  region: [
    'Regional markets and intercity trips',
    `<p>Use <b>Region</b> in the top bar to give two or more routes to the same outside city a shared pool of travellers. A market can also have a single connection. Gateways and airports keep their usual traffic until you assign them to a market.</p>
    <h3>Commuter example</h3>
    <ol>
      <li>Enable <b>External connection</b> on the junction where the road leaves town. Run a metro or regional line from an outer station towards occupied offices. Include a stop within walking distance of the offices.</li>
      <li>Open <b>Region → Add market</b>. Name the neighbouring town and choose <b>Commuter</b>. Try 600 visitors and 200 residents per day.</li>
      <li>Under <b>Available links</b>, select the road gateway and click <b>Add link</b>. Repeat for the outer end of the train line. Enter the minutes needed beyond the map by road and by train. Click <b>Apply changes</b>.</li>
      <li>Watch the morning peak near 08:00. Compare the shares and inspect the train’s origins. Shorten the headway or increase the road’s outside time, then compare the next full day. Earlier assignments remain in the report until they age out.</li>
    </ol>
    <p>With no markets, <b>Use suggestions</b> applies a starting layout immediately. It groups nearby line ends with road gateways and gives airports their own markets. Undo restores the previous layout. Manual changes take effect together when applied. Close discards pending edits.</p>
    <h3>Demand and growth</h3>
    <p><b>Visitors / day</b> counts people based outside the city. <b>Residents / day</b> counts local people travelling out. With the trip multiplier set to 1 and occupied housing and workplaces, expect about 800 trips away from home and 800 returns a day. The return flows are sampled separately, so both the number of people and their routes can differ. The city trip multiplier applies to both.</p>
    <p>Commuters visit occupied offices and industry. Returns peak around 17:30. <b>Intercity</b> spreads travel across several peaks and attracts visitors to offices, shops, stadiums and attractions. Residents need occupied housing. In a zone’s access report, compare the best outside opportunity with the local one. Several connections to one market can improve access without multiplying its size.</p>
    <h3>Connections and outside minutes</h3>
    <table><thead><tr><th>Link</th><th>Part simulated on the map</th></tr></thead><tbody>
    <tr><td>Road</td><td>Cars enter or leave at the gateway. Regional demand replaces its ordinary inbound and outbound rates. Through traffic continues.</td></tr>
    <tr><td>Metro or rail</td><td>Choose either end of a line without a loop. Incoming passengers board there and use seats on that line. Departing passengers must reach that end on the named line. Walking, transfers, parking on the way out, operating hours and queues matter.</td></tr>
    <tr><td>Air</td><td>Zone an airport and connect it to streets or transit. Compare a taxi from the airport or a car to it with public transport. The daily flight seat limit applies separately in each direction and resets at midnight. Automatic flights are replaced. Manual bookings still add trips.</td></tr>
    </tbody></table>
    <p><b>Outside min</b> is the one-way cost beyond the endpoint. Include check-in, security and time in the air for flights. These minutes influence choice but do not advance the city clock or appear as vehicles outside the map. Each endpoint belongs to one market. Remove a link with × before assigning it elsewhere. If you extend a line past its boundary stop, the original link is marked unavailable until you restore the terminus or replace the link.</p>
    <h3>Trip report</h3>
    <p>The current clock hour and the preceding 23 are included. <b>Requests</b> counts generated journeys with a local zone. <b>Assigned</b> counts choices, including trips still under way. <b>No route</b> means no viable alternative was found. Check line hours, entrances and one-way streets. <b>No seats</b> means a flight was full and no other route was available.</p>
    <p><b>Into city</b> and <b>Out</b> include returns. <b>Share</b> is the percentage of assignments. <b>Transit</b> includes rail, metro and airport trips with a public transport leg. <b>Cost min</b> averages weighted minutes at assignment, including time outside the map. <b>Completed</b> counts arrivals during the period, so a journey can start in one period and finish in another. Airport trips appear under the airport zone in local statistics.</p>`,
  ],
  gateways: [
    'External connections',
    `
    <h3>Gateways and airports</h3>
    <p>A gateway represents travel beyond the simulated area. Trips begin or end at its junction. An airport zone has timed arrivals and departures unless assigned to a market under <b>Region</b>. For an airport outside the map, name the connecting road’s gateway after the airport. For a terminal inside the map, zone an Airport and give it local street access.</p>
    <h3>Automatic gateways</h3>
    <p>Under <b>City → Expressway gateways</b>, automatic connections are made at open ends of two-way expressways pointing away from the network centre. Only one road may meet the end. It must lie at least 350 m from the centre and at least 34% of the larger map dimension away, measured across the road network.</p>
    <p>Traffic depends on occupied homes and jobs and is shared among automatic connections. Low halves the demand setting and high doubles it. <b>Manual only</b> removes automatic gateways and retains edited ones.</p>
    <h3>Manual rates</h3>
    <p>Select a junction and enable <b>External connection</b>. Editing a name or rate on an automatic gateway makes it manual. Rates are in vehicles per hour.</p>
    <table><thead><tr><th>Field</th><th>Morning movement</th></tr></thead><tbody>
      <tr><td>Inbound</td><td>Outside to local jobs</td></tr>
      <tr><td>Outbound</td><td>Local homes to outside</td></tr>
      <tr><td>Through</td><td>From here to another gateway</td></tr>
    </tbody></table>
    <p>For a suburb with commuters leaving town, try 400 outbound and 100 inbound. The peak pattern reverses in the evening. Background traffic and random departures make the actual counts vary. Through traffic requires a second gateway but can run without local zones. If trips fail, use <b>Route</b> in both directions to check one-way links and banned turns.</p>`,
  ],
  events: [
    'Events and weather',
    `
    <h3>Automatic programme</h3>
    <p>Day one is Friday. In <b>Events</b>, flight banks, school bells and shows concentrate ordinary trips into waves. Matches can draw additional spectators. Expected turnout depends on population, seating and access. Once arrivals begin, changes to the roads affect the next fixture’s expected attendance.</p>
    <p><b>Event intensity → Off</b> retains ordinary daily activity. To replace one venue’s programme, select it under <b>Venue settings</b> and clear <b>Include this venue</b>. Existing bookings remain. Spectators already bound for the venue or at the match can still travel home.</p>
    <h3>Stadium departures</h3>
    <p>Select a stadium in <b>Events → Venue settings</b>. Change <b>Departure pattern</b> before the final whistle to offer activities after the match. Attendance stays the same. Once departures begin, the current pattern stays in effect through the last group. Changes apply to later matches at this venue. Bookings and one-time waves keep their own schedules.</p>
    <table><thead><tr><th>Pattern</th><th>Start of each group</th><th>Mean extra stay</th><th>Last starts</th></tr></thead><tbody>
      <tr><td>Standard</td><td>Final whistle</td><td>0 min</td><td>+60 min</td></tr>
      <tr><td>Two groups</td><td>Whistle and +20 min</td><td>10 min</td><td>+80 min</td></tr>
      <tr><td>Three groups</td><td>Whistle, +20 and +40 min</td><td>20 min</td><td>+100 min</td></tr>
    </tbody></table>
    <p>Groups are equal in expectation. Each leaves over an hour, with the largest share near the start. The bars give planned trip starts per five minutes and the dashed line gives the standard pattern. The peak rate is the highest combined rate in trips per hour. Some drivers may still be waiting for a gap long after the last start.</p>
    <h3>Recorded visits</h3>
    <p>For each automatic match, compare the plan above the chart with <b>Arrived</b>. A passenger counts once, after the last walk. Each row gives the mode used to reach the stadium. Ordinary trips, bookings and one-time waves are excluded.</p>
    <p><b>At venue</b> counts people who have yet to request a trip home. <b>Requested return</b> counts everyone who has asked to leave. Check <b>Reached home</b> and <b>Other returns</b> to distinguish trips still underway from failures. People waiting for a gap at a driveway count as travelling. The figures are updated each simulated minute until the next match replaces the record.</p>
    <p>Expand <b>Parked at venue</b> to see how many private cars will leave each side of a street. The arrow points to the downstream junction. Select the road name to inspect the queue there. The count drops as people request trips home, before their cars enter traffic.</p>
    <p>Private drivers leave from the driveway or junction where they parked. Adding another street can help them clear the area, but a new parking entrance serves later arrivals. A passenger who drove to a station has to collect the car there. Other passengers can use a different service. Try opening a shuttle before people arrive, then compare the number who drove with a run where the shuttle opens after kickoff.</p>
    <p>When a game starts late or an older save is opened, some arrivals may be unknown. Departures for that part of the crowd are estimated separately. If you switch off the programme during play, existing visitors can still leave. At zero trip demand their journeys home are deferred.</p>
    <p>Try <b>Chicago → Match end</b> twice. At 20:45, leave Soldier Field on Standard for one run and choose Three groups for the other. At 23:45, open <b>Statistics → 3h → Road entry</b> and compare the peak, vehicle-minutes and timeouts at Soldier Field. The link under the forecast also opens the venue’s recent entry history. It includes ordinary trips. Compare the extra stay with the time saved in queues. Use the same starting save for both runs since <b>Compare plans</b> keeps departure times fixed.</p>
    <h3>Traffic forecast</h3>
    <p>Choose 24 hours, three days or a week. <b>In</b> means towards the venue. Passengers leaving the airport after a landing count as <b>Out</b>. <b>Trips</b> covers the whole wave and <b>+15m</b> estimates starts in the next 15 minutes. For stadium departures, <b>+15m</b> uses the crowd still at the venue and any estimated departures. Trips and peak use the original plan at the current trip multiplier. Hover for rates or click the venue to locate it.</p>
    <p><b>Peak</b> compares the busiest departure rate with estimated road and transit capacity nearby. Even below 100%, ordinary traffic, full trains or a downstream bottleneck can cause queues.</p>
    <h3>Bookings and one-time waves</h3>
    <p>Bookings require housing and a destination. Choose <b>Add a fixed or recurring event</b>. For a weekly concert, set <b>Both ways</b>, <b>Weekly</b>, 18:00, a 60-minute wave and a 120-minute stay. The return wave starts at 21:00. Choose one residential zone or leave the origin weighted by population and distance.</p>
    <p>Bookings add trips to the forecast and follow the city trip multiplier. For a separate surge, use <b>One-time waves → Schedule traffic</b>. Its volume is independent of the multiplier. Actual departures vary in both cases.</p>
    <h3>Weather and crashes</h3>
    <p>In <b>City</b>, heavy rain lowers desired speed by 12% and increases desired following time by 25%. Light rain has half the effect. Rain also raises crash risk. Set <b>Crash exposure</b> to Off to isolate the effect of rain on driving.</p>`,
  ],
  split: [
    'Inbound and outbound trips by mode',
    `<p>Select a zone or an external connection to compare journeys by mode. The percentages are shares of each column. A journey that passes through a zone is counted only at its origin and destination.</p>
    <h3>Zone mode split</h3>
    <table><tr><th>Selection</th><th>Trips counted</th></tr>
    <tr><td>Now</td><td>Active journeys, including people awaiting road access, walking to a platform, waiting, riding or walking to their destination.</td></tr>
    <tr><td>15m to 24h</td><td>Trips completed in the recorded period. A departure at 07:50 that arrives at 08:10 enters both totals in the minute of arrival.</td></tr>
    <tr><td>External connection</td><td><b>Into city</b> counts journeys starting at this gateway. <b>Out of city</b> counts journeys ending here. A through trip contributes at each gateway.</td></tr></table>
    <p>Each journey counts once per endpoint. A change from one metro line to another still counts as Metro. A bus followed by a metro ride counts as Mixed, as does park and ride. Access walks are included in the transit journey. <b>Walk only</b> includes journeys made entirely on foot.</p>
    <p><b>Line bus</b> counts scheduled bus passengers. <b>Other bus</b> includes road trips such as school buses. Only successful trips enter the completed totals. Counts are saved for up to a day. For older saves, collection starts when the city opens.</p>
    <h3>Road modes and directions</h3>
    <p>Under <b>Modes</b> on a road, each column points towards a junction. A bus with 20 riders counts as one vehicle. The car leg of a park and ride journey counts under Park &amp; ride. A vehicle can contribute exits on several roads during one trip.</p>
    <p>Use <b>Road travel patterns</b> to trace the remaining road routes of individual trips. Scheduled services have their own passenger views in Transit.</p>`,
  ],
  access: [
    'Destination access',
    `<p>Select a zone and open <b>Destination access</b>. The shaded zones are possible starting points for a journey <b>to</b> the selected zone. This catchment describes access under the current travel conditions. It does not predict how many people will make the trip.</p>
    <h3>Comparing routes</h3>
    <p>Choose Car, Transit or Walk. <b>Any</b> uses the lowest cost available at each origin entrance. Select a limit from 15 to 60 weighted minutes. The darker teal covers the first half of the limit and the lighter teal covers the rest. Orange indicates a longer trip. Grey means there is no route under these settings.</p>
    <p>Hover over a zone for the three costs. Select it for a side-by-side comparison and choose <b>Reverse trip</b> to recalculate in the opposite direction. One-way streets, parking and last departures can make the return trip quite different. The population and travel costs stay fixed until you reverse the trip, choose <b>Refresh</b> or reopen the map.</p>
    <h3>Entrances and residents</h3>
    <p>Each walking or transit trip starts at a driveway and ends at the easiest entrance to the destination. A representative point is used for zones without driveways. The map colour and the journey shown in the panel correspond to the median cost among starting entrances with a route. For two middle values the higher one is used so you can inspect an actual itinerary.</p>
    <p>The bars count residents of other housing zones. Residents are divided evenly across home entrances. If three of four entrances meet the limit, three quarters of the zone’s residents count. A resident with several options counts once under <b>Any</b> and once in each qualifying mode. Origins such as offices and airports appear on the map but add no residents.</p>
    <p>One zone may appear under both <b>Over limit</b> and <b>No route</b> if some entrances have a long trip and others have no connection. <b>Min over</b> gives the smallest excess in weighted minutes. Select a zone to see the full range of available trips.</p>
    <p>With <b>Mobility</b> enabled, the share with a car is estimated for each housing zone. If 40% have a car, 40% can qualify by car and the rest need a walk or transit route. A full destination removes driving from the snapshot. The fee is added to the parking allowance. Map times assume the selected mode is available.</p>
    <h3>Weighted minutes</h3>
    <p>One car cost applies across each zone. It includes local street access, turns, expected signal waits, congestion and parking at the destination. Walking counts at 1.7 times its duration. <b>Walk</b> requires walking to be enabled with a positive share and a route of at most 4 km.</p>
    <p>In <b>Transit</b>, the lines and stops include services outside their operating hours. Check whether you can reach the platform before the last departure. Walks to the first stop and from the last stop are each limited to 2.5 km. Extra effort is allowed for distances beyond 500 m for bus, 875 m for metro and 1,250 m for regional rail. The extra cost affects the comparison only. If walking directly would involve no more walking than getting to and from the stops, the ride is left out.</p>
    <p>Waiting is estimated at half the scheduled headway and weighted by 1.8. Each of up to two transfers adds 120 weighted seconds and a 45 s connection allowance counted as walking. A minute aboard a bus counts as 1.15 minutes and a minute aboard a train counts as one. Seat availability and park and ride are omitted.</p>
    <h3>Beijing · Inner city</h3>
    <p>At 16:37 select <b>官园</b> as the destination. Choose <b>Transit → 60 min</b> and select <b>北京体育馆</b> as the origin. On the original streets, one of the five entrances is within the limit. The median trip takes about 68 weighted minutes. It begins with a 1.75 km walk to 天坛东门 on Line 5, with a change to Line 2 at 崇文门 and a short walk from 车公庄. Try adding a feeder service or a pedestrian link and compare the entrance count at the same time of day.</p>`,
  ],
  stats: [
    'Traffic statistics',
    `
    <h3>Network state and map layers</h3>
    <p><b>Network</b> shows individual vehicles at street scale. Farther out, queue lengths and a sample of moving vehicles are shown. Change <b>City → Traffic detail</b> to override the display. The same trips continue at either scale. <b>Traffic</b> compares speed with the road limit. <b>Volume</b> counts recent exits. A blocked street can have low volume despite a long queue.</p>
    <h3>Traffic by direction</h3>
    <p>Select <b>By direction</b> on <b>Traffic</b> or <b>Volume</b> and zoom in. Each half of a two-way street takes the colour for traffic driving on that side. Small arrows point along longer sections. Hover to compare the compass directions and the junction each leads to. The choice applies across traffic measures. At city scale and on the timeline the two directions are combined again.</p>
    <p>In the Chicago Friday 18:30 start, choose <b>Traffic → Speed → 15m</b>. Find <b>Road 3282</b> and switch on <b>By direction</b>. Westbound traffic averaged 92% of the limit and eastbound traffic averaged 14%. Choose <b>Signals</b> to see the five missed greens towards J3275. Switch to <b>Volume</b> to compare the number of vehicles leaving each end per minute.</p>
    <h3>Rolling averages on Traffic and Volume</h3>
    <p>Choose a period in the map legend. In <b>Live</b>, speed and queue length are sampled every ten seconds. Volume counts exits in the last complete minute. Select <b>15m</b> through <b>24h</b> for a rolling average. For periods over three hours, readings are grouped into quarter hours. The first group is omitted if it starts outside the period. The legend gives the minutes recorded within that period. Vehicle positions remain live.</p>
    <p><b>Speed</b> uses all ten-second readings in each recorded minute. The mean is weighted by vehicle observations and compared with the limit at the end of that minute. Grey roads have no speed reading. One car waiting at a red light can bring the mean below 20% of the limit. A slow road is pale with one or two vehicle observations. On a historical map it is also pale if queues occurred in under 10% of readings and used less than 4% of storage on average in both directions.</p>
    <p>Hover over a street in <b>Speed</b>. In Live, check how much space the queue takes. For a longer period, compare the exit count with the most frequent queue and the largest mean share of storage used. Each arrow points towards the downstream junction. The main constraint on queued vehicles and missed greens are given separately for each direction.</p>
    <p>In Chicago on Friday at 18:30, choose <b>Traffic → Speed → 15m</b>. Search for <b>Road 3107</b> with Ctrl+F. On S Wood St traffic averaged 15% of the limit, but the initial queue cleared on all seven greens that began with a queue. Compare <b>Road 4410</b>. On this exit ramp the initial queue missed two of ten greens. The queue blocked drivers entering at J4407 in 14 of 90 readings. Inspect the signal at J2145 before widening the ramp.</p>
    <p>For a historical view, the selected road and the Traffic and Volume maps share a period. Change it on the map or in the road inspector. On a live map, the road history period is independent.</p>
    <p>Select a road and open <b>Queues</b>. The upper table gives current speeds in km/h. Below the period buttons, <b>Speed</b> gives the average as a percentage of the limit. Hover over it for the observation count. <b>Exits</b> counts departures over the period. In Chicago on Friday at 18:30, select <b>Road 3282</b> (W Roosevelt Rd) and <b>15m</b>. The eastbound <b>Queued</b> reading of 56/90 means a queue was present in 56 of 90 ten-second samples. It used only 4.4% of lane space on average, as shown under <b>Storage</b>.</p>
    <p><b>Queues</b> shows the direction where slow vehicles occupy more of the lane space. Seven metres are allowed per vehicle. A queue of ten cars on a 350 m street with one lane in each direction uses about 20% of that direction’s space. Red means over 40% of the space is in use. The maximum flow through the junction depends on its signals and conflicting movements.</p>
    <h3>Spillback</h3>
    <p>A slow street may still have room for entering traffic. Choose <b>Traffic → Spillback</b> to find queues that stopped drivers from entering at the previous junction. The receiving road is coloured. At city scale a dot marks its blocked entrance. The colour depends on the number of ten-second readings with a blocked entry and their share of the readings in the period.</p>
    <p>Blue means the queue extended across a boundary between two sections with the same lane count and no junction control or side street. These readings appear in the road inspector under <b>Across sections</b>. They are omitted from the city ranking and dots. <b>Lane transition</b> marks a change in the number of lanes. These labels use the current layout.</p>
    <p>Open <b>Statistics → Spillback</b> for the eight directions with the most blocked readings at junctions or lane transitions. Click a road to compare its speed, storage and queue frequency. Click the entry junction to inspect the upstream approaches. A red light alone cannot produce a spillback reading. A full road can have zero readings if nobody tried to enter. None means there were readings but no blocked entries. No readings means coverage is missing. Earlier saves collect this history after play resumes.</p>
    <h3>Traffic and Volume timelines</h3>
    <p>Choose <b>Timeline</b> and drag across the chart to select a quarter hour. With the chart in focus, use the arrow keys or jump to either end with Home and End. Switch between <b>Traffic</b> and <b>Volume</b> to compare the mean number queued with exits per minute. Live vehicles and signals are hidden. Press Esc or choose <b>Close</b> to return.</p>
    <p>The ten busiest sections are ranked by the selected measure. Click one to see its two directions and compare <b>Road peak</b> with <b>City peak</b>. The chart rows have separate scales. The numbers on the right give the means for the selected interval. The map combines both directions. A grey band across a chart means there were no readings.</p>
    <p>In Chicago at 18:30 on Friday, find <b>Road 3282</b> with Ctrl+F. On <b>Traffic → Timeline</b> its queue peaked at 17:45–18:00. The city peak came half an hour later. Check the storage column before widening the road. On the eastbound approach, an average queue of 3.6 vehicles occupied only 5.4% of lane space.</p>
    <p>Up to 24 hours are available for the current streets. Removing a section removes its history from the chart. A partial quarter can rank first because the mean covers only recorded minutes. One vehicle queued for five minutes contributes five vehicle-minutes. On Volume, a vehicle that crosses three sections contributes three exits.</p>
    <h3>Queue frequency and constraints</h3>
    <p>In <b>Statistics → Opposing speeds</b>, look for streets where one direction averaged below 20% of the speed limit and the other at least 70%. The list is ordered by vehicle-minutes queued in the slower direction. Pale readings are excluded. Click the road to inspect both directions over the same period. In Chicago on Friday at 18:30 choose <b>15m</b> and inspect I-290 towards junction 4427. The interchange is simplified to a single junction in this map, so drivers turning left have to find a gap in opposing traffic.</p>
    <p>Choose <b>Traffic → Frequency</b> and a period. The colour gives the share of ten-second readings with at least one queued vehicle in the more frequently queued direction. A red street had a queue in at least 75% of readings. Check <b>Queues</b> to see how much space that queue used. A busy junction can have a short queue at almost every reading.</p>
    <p>Hover over a street to see the direction, the number of readings and the most common constraint. Select the road and open <b>Queues</b> for both directions. Older saves have no frequency readings until the next recorded minute.</p>
    <p>Volume is the mean number of exits per minute across both directions, including quiet minutes.</p>
    <h3>Signals and missed greens</h3>
    <p>A street can be slow at every red light and still clear on each green. Choose <b>Traffic → Signals</b> to check. Each direction counts greens that began with vehicles queued at the stop line. If any of those vehicles are still behind the line when green ends, that approach missed one green. Only the vehicles in the initial queue are tracked. The count appears when the minute containing the end of green closes.</p>
    <p>Grey means there were no records of greens beginning with a queue. Teal means all the observed queues cleared. Amber means one miss. For two or more misses, the street is orange below 25% and red from 25% upwards. The higher band of the two directions sets the street colour. Zoom out to see markers at junctions with misses. Hover over a street for the direction and counts.</p>
    <p>Under <b>Statistics → Missed greens</b>, click a road name to inspect the queue or the direction to inspect the junction. In Chicago at 18:30 on Friday, choose <b>1h</b>. On W Roosevelt Rd towards junction 3275 the queue remained after 22 of 32 greens. Compare the opposite approach before changing the split. If <b>Exit full</b> accounts for most of the queue, check the next street first.</p>
    <h3>Drivers through on green</h3>
    <p>Under <b>Statistics → Missed greens</b>, check <b>Through</b> before changing a signal. If ten drivers are waiting when green begins and nine cross the stop line, that green counts as missed and 90% got through. If only two cross, the same green still counts as missed but only 20% got through. A driver waiting through several greens counts once at the start of each. Drivers joining after green begins are excluded.</p>
    <p>Hover over the percentage to see the number who crossed and the mean number still waiting per green. The same counts are available under <b>Queues</b> on the road and by hovering over the approach on <b>Traffic → Signals</b>. An asterisk means that only some greens have vehicle counts. Earlier saves and the Chicago Friday starts collect these counts when play resumes.</p>
    <h3>Arrivals on green</h3>
    <p>Select <b>Traffic → Progression</b> to find groups of vehicles arriving at the wrong point in the cycle. Suppose an approach gets green for 45% of the cycle and only 30% of arrivals coincide with green. That is 15 percentage points below the share of green time. Hover over the street to see both shares and the number of vehicles.</p>
    <p>An approach needs 30 detections to receive a colour. Orange means at least 10 points below the green time share and red means at least 20 below. Teal means at least 10 above. The lower difference sets the colour when both directions qualify. <b>Statistics → Signal progression</b> lists up to eight orange or red approaches where the gap accounts for the most vehicles.</p>
    <p>At fixed signals a vehicle is counted when it passes a point 120 m before the stop line or at the start of a shorter section. Its arrival time is estimated at the posted limit. Vehicles turning at the light count. Trips ending on the approach and vehicles entering beyond that point are omitted. The same car can be counted at several lights.</p>
    <p>Try <b>Signal timing</b> on a street with poor progression and few missed greens. If many greens are missed, check the exit and the queue first. When the queue reaches the detection point, the reading may reflect vehicles starting to move together after a red. A high percentage on green can then coincide with long waits.</p>
    <h3>Queues by period and vehicle-minutes</h3>
    <p>The <b>queue ranking</b> in Statistics lists up to eight approaches in order of vehicle-minutes in queue. A queue averaging six vehicles for five minutes contributes 30 vehicle-minutes. The citywide Queued chart uses the count at the minute boundary. The bars use the same scale across all rows. Hover over a trace to see when the queue peaked. For periods over three hours the peak is the largest quarter-hour mean. Click a trace for the corridor in that direction. <b>Mean storage</b> is the estimated share of lane space used by queues, averaged over the recorded minutes. A queue of ten vehicles may be enough to block a short exit ramp, even if the highway next to it has a longer queue.</p>
    <h3>Waiting, queued and failed trips</h3>
    <table><thead><tr><th>Measure</th><th>Meaning</th></tr></thead><tbody>
      <tr><td>Waiting</td><td>Awaiting space to enter a road</td></tr>
      <tr><td>Vehicles</td><td>Already on the road, including queues</td></tr>
      <tr><td>Queued</td><td>Travelling below about 5 km/h</td></tr>
      <tr><td>Arrivals</td><td>Trips completed in the minute</td></tr>
      <tr><td>Failed</td><td>Trips abandoned in the minute</td></tr>
    </tbody></table>
    <p>For a growing backlog, open <b>Statistics → Waiting to enter</b> and select the origin. In a zone, click a <b>Requested exit</b> to inspect its lanes. A road trip can fail after 15 minutes awaiting entry or 10 minutes at a standstill without an active lane blockage. Check <b>Recent failures</b> for missing access or illegal routes before adding lanes.</p>
    <h3>Road entry after a queue clears</h3>
    <p>In <b>Statistics</b>, choose a period and scroll to <b>Road entry</b>. Up to eight trip origins are ranked by total time spent waiting off the road. Select an origin to see the same period in the zone or gateway. Under <b>Requested direction</b>, select a road to inspect its lanes and the other origins that requested entry there. You can also choose a period under <b>Completed journeys</b> in a zone or <b>Queues</b> on a road.</p>
    <table><thead><tr><th>Measure</th><th>Interpretation</th></tr></thead><tbody>
    <tr><td>Veh·min</td><td>Time in the queue during the period, including requests still pending and those that eventually fail. Ten vehicles waiting for six minutes contribute 60 vehicle-minutes.</td></tr>
    <tr><td>Peak waiting</td><td>Largest number waiting at once, measured every two seconds. Hover over the chart to read the highest count in each minute or group of minutes. Peaks at different entrances may occur at different times.</td></tr>
    <tr><td>Entered / Mean s</td><td>Vehicles that entered during the period and their mean wait in seconds. Immediate starts count as zero. A wait that began before the period counts in full.</td></tr>
    <tr><td>Timeout</td><td>Requests abandoned after more than 15 minutes. Check the receiving lane and nearby junctions before adding another exit.</td></tr>
    <tr><td>No access / No route</td><td>A missing street connection or a route that could not be found. Check one-way streets, turn restrictions and vehicle policies at both ends.</td></tr>
    </tbody></table>
    <p>Counts include drives to and from station parking. The origin is the start of the whole journey, even if the car leaves from a station. Scheduled buses are excluded. Several driveways on one side of a section can share a row. A driver may use a nearby junction instead of the requested driveway. <b>Former section</b> covers directions removed or split since the request.</p>
    <p>For an example, start <b>Chicago → Match end</b> and run until 22:30. Choose <b>3h</b> and select <b>Soldier Field</b>. Compare its peak and timeouts with the number still waiting. Reopen the checkpoint and try adding another way out of the stadium.</p>
    <h3>Driveways and merging</h3>
    <p>Select a street or zone and zoom in to see its driveways. A teal arrow marks a driveway and points in the direction of travel. A cross indicates a restriction on private cars or a curb lane obstruction. Orange numbers count vehicles waiting off the road. On the Growth map only pending requests are marked. Zoom in if the symbols are hidden.</p>
    <p>In a zone or under <b>Road → Queues</b>, click the distance to centre the driveway. It is measured from the junction at the start of that direction. <b>Oldest</b> is the current wait of the first request in seconds. The label below it describes the last entry attempt, checked every two seconds. After a closure, a driver can try another junction while the original request is still listed. A car already parked at a stadium must leave from its own entrance.</p>
    <p><b>Est.</b> is the estimated wait for a new trip at that driveway. Drivers from several zones can use the same entrance. If 12 cars are waiting and the first driver has waited 15 seconds, allow at least 24 seconds to admit the line. If the first driver has waited 50 seconds, the estimate is 50 seconds. The estimate is capped at 15 minutes. The time you actually wait depends on gaps in the traffic.</p>
    <p><b>Needs space ahead</b> means the vehicle in front has not cleared the driveway. <b>Needs space behind</b> means the approaching vehicle has too little room to brake. <b>Needs both gaps</b> is common in a standing queue. After 30 seconds, a slow driver may leave space. Click <b>Yielding</b> to inspect that driver. The waiting vehicle still needs both gaps.</p>
    <p>If the queue extends across the driveway during several green phases, inspect the next junction and the receiving lane. To give the zone another way out, try adding a street through the zone. Compare waiting times at the same demand time.</p>
    <h3>Time series</h3>
    <p>Choose 15 minutes to 24 hours beside <b>Time series</b>. Hover to read the same minute across plots. Approach queues are sampled every ten seconds. Select a road name for its details or the number under <b>To</b> for the downstream junction.</p>
    <h3>Road trips</h3>
    <p><b>Road trips</b> gives the arrival count, mean delay and trip times for the selected period up to the last complete minute. For older saves, detailed trip records begin at load time. Completed and failed totals cover the entire city history. A scheduled bus run and a drive to a station are excluded from those totals.</p>
    <h3>Journeys by mode</h3>
    <p>In <b>Statistics</b>, choose a reporting period and scroll to the journey chart. Choose <b>Internal</b> for trips within the city, <b>Inbound</b> for arrivals from a gateway, <b>Outbound</b> for trips to a gateway or <b>Through</b> for journeys between gateways. A share is calculated within that group. Use counts to locate peak arrivals, shares to compare modes, or select one mode for a separate scale. Hover over a mode name or use Tab to highlight its segments across the chart. Hover over a segment to identify its mode in the table and read the interval totals. Click a mode to rescale the chart for small counts. Each completed journey counts once at the destination, including arrivals at gateways. A trip by car and train counts as mixed. Boardings and vehicles passing a road section are measured separately.</p>
    <p><b>Statistics</b> covers up to 24 hours. Delay includes entry waits and time lost below the limit. P90 is the time within which 90% of recorded road trips finished. In the summary, all arrivals in the selected period are pooled. On the chart each point covers one minute. Gaps in delay or P90 indicate minutes without arrivals. Speed is weighted by the number of vehicles observed.</p>
    <h3>Service reliability</h3>
    <p>Under <b>Service reliability</b>, compare boardings and failed boarding attempts with waiting time. <b>Mean error</b> is the average absolute difference between scheduled and actual departure times at intermediate stops. A departure 30 s early counts as much as one 30 s late. <b>Short gaps</b> gives the percentage of intervals under half the planned spacing at the same stop in the same direction. A dash means no measurement was available.</p>
    <h3>Pin baseline</h3>
    <p><b>Pin baseline</b> preserves the current period as a dashed line for later comparison. <b>Export CSV</b> includes all retained minute samples regardless of the selected window.</p>`,
  ],
  comparison: [
    'Plan comparisons',
    `
    <h3>Reference and candidate plans</h3>
    <p><b>Statistics → Compare plans</b> tests a layout or service change under fixed demand. Choose <b>Pin current plan</b> to keep layout A, then return to the map and edit layout B. For a change already made, <b>Use previous layout</b> takes A from before the last layout or service edit. Changes to names and colours are skipped. Pin A first if you plan to make several edits.</p>
    <p>The departure times, origin and destination zones and traveller preferences are the same in both plans. Routes can differ. A new zone in B generates no additional trips. Requests from a deleted zone still count. Growth, rain and crashes are disabled.</p>
    <h3>Saved plans</h3>
    <p>Click <b>Choose saved plans</b> and select a save for A. Use the current map or a second save for B. Demand and event waves come from A. Both networks start empty and the open city is left unchanged.</p>
    <p>Use two versions of one city, since zones, junctions and transit lines are paired by ID. If <b>Check the maps</b> appears, check that the missing or moved locations are changes you intended. Two independent cities can reuse IDs even when there is no warning.</p>
    <p>When B is a save, edits to the current map have no effect on the results. Links to the map are available only when B is the current map.</p>
    <h3>District impacts</h3>
    <p>Leave all modes enabled and choose a neighbourhood under <b>District impacts</b>. Both plans use the boundaries in B, so you can draw a district after pinning A. Trips are grouped by their origin in A. Only the citywide totals include external origins.</p>
    <p>Try a footbridge over a busy road. Check the walking detour index under <b>Severance</b>, then compare <b>Weighted jobs</b> with <b>Weighted jobs without a car</b>. The first estimate accounts for local car availability. Jobs count less as travel costs rise. Access is assessed at the end of the measured period (midnight by default), even if no trips started in the district. Up to eight workplaces and eight residential zones represent the available jobs and workers, so a small neighbourhood may be missed.</p>
    <p>In both plans, access at homes is averaged over residents in A and worker access over jobs in A. Zones that disappear or change use are left out of these averages. A dash means no matching residents, jobs or trips. Noise and severance range from 0 to 100, with higher scores for greater exposure or longer detours.</p>
    <p><b>Existing use</b> includes new and removed zones. The land index is relative to each plan’s own city average of 100. <b>Demand pressure</b> estimates the share of capacity in demand if district holds were lifted. Both measures are weighted by area here. <b>Expansion potential</b> estimates how many more residents or jobs construction could support if demand held. Density limits, district holds and capacity locks apply. The estimate assumes construction is enabled regardless of the current budget or pace.</p>
    <h3>Walking and scheduled transit</h3>
    <p>All modes are included by default. Clear <b>Include walking and scheduled transit</b> to compare roads alone. In that case, changes to a timetable, walking link or local parking rule have no effect on mode choice.</p>
    <p>Under <b>Mode choice by origin</b>, choose a zone or gateway. The first table gives requests by mode, even if the trip failed. In the second table, Road in A and Metro in B identifies the same people under both plans. Compare arrivals by the deadline and mean capped seconds for that group. This filter applies only to the two mode tables.</p>
    <p>Local private cars and taxis are listed separately with Mobility enabled. Road includes other road traffic. No usable mode means the traveller lacked an option at departure. Bus means scheduled service. A transfer between two metro lines counts as Metro. A change from bus to metro counts as Mixed transit. Park and ride includes the drive to the station. A trip ends only after the final walk. No endpoint means a zone or external connection is missing.</p>
    <p>In <b>Beijing · Inner city</b>, try a walking link from the west side of the Second Ring to 阜成门 on Line 2. Compare 15 minutes from 07:45 on Day 1 with a five-minute warm-up, a 30-minute trip limit and seed 7331. Check both Walk and Metro in 月坛北里. The bridge can also shorten a walk between zones.</p>
    <h3>Transit service</h3>
    <p>In <b>Beijing · Inner city</b>, edit <b>2号线</b> and change <b>Headway</b> from 3 to 2 minutes. Choose <b>Statistics → Compare plans → Use previous layout</b>. Confirm that <b>Service changes</b> lists 3 min → 2 min. Start at 07:45 on Day 1. Set the duration to 15 minutes and the trip limit to 30 minutes. Click <b>Use 45 min warm-up</b>. The first trains need over half an hour to reach the far end of the loop.</p>
    <p>Edited lines come first under <b>Transit service</b>. <b>Departures</b> counts starts at both terminals or stop 1 on a loop. <b>Stop departures</b> includes intermediate stops. <b>Warm-up coverage</b> is the share of boarding stops served before the window, counted separately by direction. A low share can mean the first vehicles are still on their way or the line was closed for part of the warm-up.</p>
    <p><b>Requests using line</b> counts trips assigned to that line during the measured period. A transfer counts on both lines. <b>Boardings</b> counts people who got on during that period. For example, a passenger waiting at 07:44 who boards at 07:46 contributes to boardings and mean wait after 07:45. Their request belongs to the earlier period.</p>
    <p>Each unsuccessful attempt to board a full vehicle counts as a denial. Mean load is the share of capacity used across all stop departures. Peak aboard is the largest number of passengers on one vehicle at departure. Check both, since one crowded train can be followed by several nearly empty ones.</p>
    <h3>Simulation duration and trip deadline</h3>
    <p><b>Simulation duration</b> is the number of simulated minutes during which trip requests count. By default, both plans are compared for 1,440 minutes (24 hours) from midnight on the simulation day in A. On Day 1 (Friday), the comparison starts at midnight on Day 2 (Saturday) so there is room for a 60-minute warm-up.</p>
    <p>Warm-up and time for trips to finish are additional. With the default 90-minute limit, a trip requested at 23:55 can finish by 01:25 the next day. Background traffic continues while these trips finish.</p>
    <p>Both networks start empty. At 08:00 with a five-minute warm-up, traffic starts at 07:55. A 15-minute window includes departures from 08:00 until just before 08:15. With a 30-minute limit, a trip requested at 08:12 has until 08:42 to arrive, including any wait for road space.</p>
    <h3>Results</h3>
    <ul>
      <li><b>B − A</b> is positive when time or a count increases under B. <b>Unserved</b> includes failed trips and those still travelling or waiting at their deadline.</li>
      <li><b>Capped mean</b> assigns the full limit to every unserved trip. Arrival mean and P90 include only timely arrivals, so cutting off a slow neighbourhood can make them look better.</li>
      <li><b>Origin impact</b> totals capped minutes by zone or gateway. Switch between largest costs and savings to see who gains and who loses.</li>
    </ul>
    <h3>Signal approaches</h3>
    <p>Changes in timing, control, main axis or incoming connections appear first in the junction list. Within each group, the largest changes in queue time come first. <b>From</b> identifies the upstream junction. Click the road name or <b>Inspect junction</b> to locate it on the current map.</p>
    <p>In each plan, <b>Missed</b> counts greens that left part of the initial queue behind the line. The denominator counts greens that began with a queue and ended during the measured period. <b>0 / 0</b> means none qualified. <b>Veh·min</b> counts time in queues during that same window, including warm-up traffic. Use the bars to check whether an improvement on one approach cost another street more time.</p>
    <p>When a queue prevents a driver at the previous junction from entering a road, the receiving road appears under <b>Spillback</b>. The counts cover ten-second readings during the measured period. In a comparison, <b>Section</b> marks a queue across a simple split, and <b>Lanes</b> marks a change in lane count. Click the entry junction number to inspect the affected approaches.</p>
    <p>In Chicago at 18:30 on Friday, inspect junction 3275 under <b>Statistics → 1h → Missed greens</b>. Change <b>Main share</b> from 50% to 60% and try <b>Use previous layout</b>. Clear <b>Include walking and scheduled transit</b>. With seed 1729 and the default times, total queue time at the junction fell while queue time on the exit ramp rose from 8.7 to 16.3 vehicle-minutes.</p>
    <p>Repeat with another <b>Random seed</b> to check whether a small saving persists. You can close the window while the comparison runs. When B is the current map, layout and service edits hide the tables until you run again. If only the trial settings changed, restore the earlier values to see the result again. Switching cities, replacing or clearing the plans, or reloading the page discards the results.</p>`,
  ],
}
