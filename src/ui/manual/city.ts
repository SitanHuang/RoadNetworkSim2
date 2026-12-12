export const city: Record<string, [string, string]> = {
  town: [
    'Land use and districts',
    `
    <h3>Frontage and district boundaries</h3>
    <p>A frontage occupies one side of a road and follows it when you move a junction. A district has a fixed boundary and can have entrances on several roads. Use <b>Land use</b> to see the assignments and <b>Zone</b> (<kbd>Z</kbd>) to change them.</p>
    <ul>
      <li><b>City → Develop new roads</b> is also called <b>Automatic frontage</b> in the road and zone panels. New streets attract homes or shops. Avenues can also attract offices. The choice depends on how much housing and employment space the town already has.</li>
      <li><b>Street side</b> replaces the frontage on the side you click. Choose a dry stretch of street or avenue at least 32 m long at ground level. Bridges, ramps, expressways and roundabout rings have no frontage.</li>
      <li><b>District</b> is useful for a campus or an industrial estate. Click at least three corners and press Enter. Automatic strips whose centres fall inside the boundary are removed. Check for overlapping manual assignments.</li>
    </ul>
    <h3>Capacity and daily traffic</h3>
    <p>Density sets the initial capacity per hectare. Medium gives three times the low value and high gives eight times as much. One hectare of medium residential land has room for 90 residents.</p>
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
    <p>In <b>Select</b>, click the district. Up to five adjacent street lots or eight avenue lots share one driveway. <b>Nearby junctions</b> lists up to four alternative access points. For a disconnected campus, add a street junction within 320 m of the boundary on the same bank. Junctions touching ramps or expressways are excluded.</p>`,
  ],
  growth: [
    'Growth and budget',
    `
    <h3>Occupancy</h3>
    <p>Select a district to edit <b>Capacity</b> and <b>In use</b>. Capacity changes preserve the occupied fraction. To expand a site without adding trips immediately, note the old count and restore it under In use after increasing capacity.</p>
    <p>Residential, Office, Commercial and Industrial districts start around 40% full. Schools, hospitals, attractions, airports and stadiums start full and keep their assigned occupancy. In <b>City → Automatic names</b>, English and 中文 apply to generated road and district names. Custom names are retained.</p>
    <h3>City → Development</h3>
    <ul>
      <li><b>Access and jobs</b> favours housing near jobs and services, and workplaces near residents. A shortage of residents can leave offices empty even on a fast road.</li>
      <li><b>Planned growth</b> allows districts to fill towards capacity regardless of access. Trips can still fail if the network is incomplete.</li>
      <li><b>Hold occupancy</b> keeps current counts while demand varies by time of day. <b>Growth multiplier</b> changes the pace of development. <b>Trip multiplier</b> changes the rate of new trips.</li>
      <li><b>Access with budget</b> adds construction costs, upkeep and taxes to Access and jobs.</li>
    </ul>
    <h3>Access score</h3>
    <p>Access is recalculated after layout edits and every five simulated minutes. For each activity, the quickest reachable destination is used. Road delays, legal turns, walks, waits and transfers matter. A 20-minute cost scores about 37% for that activity. Housing scores combine work, shopping and other activities. A high score does not guarantee a seat or a job.</p>
    <h3>Road costs</h3>
    <p>Each lane metre costs 50 credits for streets, 60 for avenues, 80 for ramps or 100 for expressways. Bridges cost four times as much. A signal adds 20,000. Only increases in replacement cost are charged. Daily upkeep is 0.2% of replacement cost. Compare it with <b>Daily tax</b> before building. Occupancy can fall in debt but cannot rise.</p>`,
  ],
  gateways: [
    'External connections',
    `
    <h3>Gateways and airports</h3>
    <p>A gateway represents travel beyond the simulated area. Trips begin or end at its junction. An airport district is a local destination with timed arrivals and departures. For an airport outside the map, name the connecting road’s gateway after the airport. For a terminal inside the map, zone an Airport and give it local street access.</p>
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
    <p>For a suburb with commuters leaving town, try 400 outbound and 100 inbound. The peak pattern reverses in the evening. Background traffic and random departures make the actual counts vary. Through traffic requires a second gateway but can run without local districts. If trips fail, use <b>Route</b> in both directions to check one-way links and banned turns.</p>`,
  ],
  events: [
    'Events and weather',
    `
    <h3>Automatic programme</h3>
    <p>Day one is Friday. In <b>Events</b>, flight banks, school bells and shows concentrate ordinary trips into waves. Matches can draw additional spectators. Expected turnout depends on population, seating and access. Once arrivals begin, changes to the roads affect the next fixture’s expected attendance.</p>
    <p><b>Event intensity → Off</b> retains ordinary daily activity. To replace one venue’s programme, select it under <b>Venue settings</b> and clear <b>Include this venue</b>. Existing bookings remain.</p>
    <h3>Traffic forecast</h3>
    <p>Choose 24 hours, three days or a week. <b>In</b> means towards the venue. Passengers leaving the airport after a landing count as <b>Out</b>. <b>Trips</b> covers the whole wave and <b>+15m</b> estimates starts in the next 15 minutes. Hover for rates or click the venue to locate it.</p>
    <p><b>Peak</b> compares the busiest departure rate with estimated road and transit capacity nearby. Even below 100%, ordinary traffic, full trains or a downstream bottleneck can cause queues.</p>
    <h3>Bookings and one-time waves</h3>
    <p>Bookings require housing and a destination. Choose <b>Add a fixed or recurring event</b>. For a weekly concert, set <b>Both ways</b>, <b>Weekly</b>, 18:00, a 60-minute wave and a 120-minute stay. The return wave starts at 21:00. Choose one residential district or leave the origin weighted by population and distance.</p>
    <p>Bookings add trips to the forecast and follow the city trip multiplier. For a separate surge, use <b>One-time waves → Schedule traffic</b>. Its volume is independent of the multiplier. Actual departures vary in both cases.</p>
    <h3>Weather and crashes</h3>
    <p>In <b>City</b>, heavy rain lowers desired speed by 12% and increases desired following time by 25%. Light rain has half the effect. Rain also raises crash risk. Set <b>Crash exposure</b> to Off to isolate the effect of rain on driving.</p>`,
  ],
  stats: [
    'Traffic statistics',
    `
    <h3>Network state and map layers</h3>
    <p><b>Network</b> shows individual vehicles at street scale and groups of stopped vehicles farther out. Change <b>City → Traffic detail</b> to override the display. The same trips continue at either scale. <b>Traffic</b> compares speed with the road limit. <b>Volume</b> counts recent exits. A blocked street can have low volume despite a long queue.</p>
    <h3>Waiting, queued and failed trips</h3>
    <table><thead><tr><th>Measure</th><th>Meaning</th></tr></thead><tbody>
      <tr><td>Waiting</td><td>Awaiting space to enter a road</td></tr>
      <tr><td>Vehicles</td><td>Already on the road, including queues</td></tr>
      <tr><td>Queued</td><td>Travelling below about 5 km/h</td></tr>
      <tr><td>Arrivals</td><td>Trips completed in the minute</td></tr>
      <tr><td>Failed</td><td>Trips abandoned in the minute</td></tr>
    </tbody></table>
    <p>For a growing backlog, open <b>Statistics → Waiting to enter</b> and select the origin. In a district, click a <b>Requested exit</b> to inspect its lanes. A road trip can fail after 15 minutes awaiting entry or 10 minutes at a standstill without an active lane blockage. Check <b>Recent failures</b> for missing access or illegal routes before adding lanes.</p>
    <h3>Time series</h3>
    <p>Choose 15 minutes to three hours beside <b>Time series</b>. Hover to read the same minute across plots. Approach queues are sampled every ten seconds. Select a road name for its details or the number under <b>To</b> for the downstream junction.</p>
    <p><b>Statistics</b> covers up to 24 hours. Delay includes entry waits and time lost below the limit. P90 is the 90th percentile of that minute’s completed trip times. The summary averages these minute values. Both delay and P90 read zero in minutes without arrivals, so check arrivals alongside them.</p>
    <p><b>Pin baseline</b> preserves the current period as a dashed line for later comparison. <b>Export CSV</b> includes all retained minute samples regardless of the selected window.</p>`,
  ],
  comparison: [
    'Road plan comparisons',
    `
    <h3>Reference and candidate plans</h3>
    <p><b>Statistics → Compare plans</b> tests a road change under fixed demand. Choose <b>Pin current plan</b> to keep layout A, then return to the map and edit layout B. For a change already made, <b>Use previous layout</b> takes A from the undo history.</p>
    <p>The same departure times, origins, destinations and driver preferences are used in both plans. Routes can differ. A new district in B generates no additional trips. Requests from a deleted district still count. Growth, transit, walking, rain and crashes are disabled. To study a new metro line, use live statistics instead.</p>
    <h3>Departure window and deadline</h3>
    <p>Both networks start empty. At 08:00 with a five-minute warm-up, traffic starts at 07:55. A 15-minute window includes departures from 08:00 until just before 08:15. With a 30-minute limit, a trip requested at 08:12 has until 08:42 to arrive, including any wait for road space.</p>
    <h3>Results</h3>
    <ul>
      <li><b>B − A</b> is positive when time or a count increases under B. <b>Unserved</b> includes failed trips and those still travelling or waiting at their deadline.</li>
      <li><b>Capped mean</b> assigns the full limit to every unserved trip. Arrival mean and P90 include only timely arrivals, so cutting off a slow neighbourhood can make them look better.</li>
      <li><b>Origin impact</b> totals capped minutes by district or gateway. Switch between largest costs and savings to see who gains and who loses.</li>
    </ul>
    <p>Repeat with another <b>Random seed</b> to check whether a small saving persists. You can close the window while the comparison runs. Later edits require a new run. Switching cities, clearing the reference or reloading discards the results.</p>`,
  ],
}
