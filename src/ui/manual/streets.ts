export const streets: Record<string, [string, string]> = {
  roads: [
    'Road classes and alignment',
    `
    <p>A section runs from one junction or road end to the next. A single name can cover many sections. Press <kbd>R</kbd> to draw a chain of sections. Each endpoint commits the section and starts the next. Right-click to end the chain.</p>
    <h3>Road class defaults</h3>
    <table><thead><tr><th>Class</th><th>Lanes per direction</th><th>Limit</th><th>Use</th></tr></thead><tbody>
      <tr><td>Street</td><td>1</td><td>40 km/h</td><td>Local access and housing</td></tr>
      <tr><td>Avenue</td><td>2</td><td>60 km/h</td><td>Through traffic with shops and offices</td></tr>
      <tr><td>Expressway</td><td>3</td><td>100 km/h</td><td>Long trips and regional connections</td></tr>
      <tr><td>Ramp</td><td>1, one-way</td><td>50 km/h</td><td>Expressway entrances and exits</td></tr>
    </tbody></table>
    <p>Changing class resets lane count, speed and direction settings. Set these afterwards. Only surface streets and avenues qualify for <b>Automatic frontage</b>. For a limited-access highway, choose <b>Expressway</b> and add ramps at the exits. For a bus corridor with shops, keep the avenue class even if you add a third lane.</p>
    <h3>Geometry and snapping</h3>
    <ul>
      <li><b>Straight</b> joins successive clicks. For a measured section, click the start, enter metres and degrees and choose <b>Add by length and angle</b>. East is 0°, south 90° and north −90°.</li>
      <li><b>Bézier</b> uses a start, a control point and an end. Place the control point where the desired entry and exit tangents meet.</li>
      <li><b>Tangent arc</b> continues the previous heading. Without an incoming heading the first section is straight. Press <kbd>C</kbd> to cycle shapes.</li>
    </ul>
    <p>Watch the pointer label for a junction, road, midpoint or tangent. Hold Shift for the selected angle increment or Alt for free placement. Surface crossings still form junctions. Keep consecutive junctions at least 6 m apart.</p>
    <h3>Editing several sections</h3>
    <p>Inspect a section and choose <b>Edit multiple sections…</b> or <b>Edit corridor</b>. Check the highlighted roads with <b>Fit selection</b> before applying a change.</p>
    <table><thead><tr><th>Start with</th><th>Sections selected</th></tr></thead><tbody>
      <tr><td>Section</td><td>Only the section under inspection.</td></tr>
      <tr><td>Alignment or Full loop</td><td>One continuous run of the same road class, even through a change of name or a closure. On a divided highway each carriageway is a separate run.</td></tr>
      <tr><td>Stretch</td><td>Choose junctions A and B from the lists or click them on the dashed guide. On a loop, <b>Swap ends</b> selects the other arc.</td></tr>
      <tr><td>Named road</td><td>All sections with the same name across road classes, even in other parts of town. Ramps are grouped separately. If the name spans more than one alignment, choose Named road explicitly.</td></tr>
      <tr><td>Corridor</td><td>The saved group, which can include both carriageways and several street names.</td></tr>
    </tbody></table>
    <p>Click a section to add or remove it. Shift-click to add an entire alignment. Changing an endpoint or the starting selection clears manual picks. Changing the starting selection also resets <b>Vehicle access</b> to <b>Unchanged</b>.</p>
    <p>Leave speed or lanes blank to keep the current values. For a truck ban during the morning peak, choose <b>Set restrictions</b>, uncheck trucks and enter 7 and 9. This replaces the access rule. Equal hours mean all day. Press <b>Apply</b> to make one edit, <kbd>Esc</kbd> to cancel or <kbd>Ctrl+Z</kbd> to undo the whole edit.</p>
    <h3>Saved corridors</h3>
    <p>In a new <b>Beijing · Inner city</b> game, press <kbd>Ctrl+F</kbd> and find <b>二环路</b> for both directions of the Second Ring. The 95 sections cover 60.48 km when both carriageways are counted. Ramps are excluded. Find <b>长安街</b> for the 12 sections between Xidan and Dongdan.</p>
    <p>To group the ring in an older save, select <b>Full loop</b> on one carriageway and Shift-click the other. Choose <b>Save as corridor</b>, give it a name and apply. Street names are preserved. Each section can belong to one corridor. With <b>Corridor</b> selected, adding or removing sections changes membership when you apply. <b>Remove grouping</b> keeps all roads and their settings.</p>
    <p>Settings shared by all members become defaults. For example, if speeds vary, the first speed you apply to the corridor becomes its default. Set a lower limit on one section in Inspect. With <b>Keep local exceptions</b> checked, the lower limit survives a later corridor speed change. Lane and access changes still apply unless those fields also differ from their defaults. Choose <b>Use defaults</b> on a section to restore all its corridor defaults.</p>
    <h3>Current car routes</h3>
    <p>The estimates use the layout before you apply the edit. Each row follows one legal direction between junctions. CW and CCW indicate clockwise and counterclockwise loops. <b>Delay</b> is the time above free flow in minutes, including waits at signals and turns. <b>Exits/min</b> counts all vehicles leaving the last section in the last full minute. Click a nonzero value under <b>Max Q</b> to locate the longest queue at the latest ten-second reading.</p>
    <p><b>Corridor history</b> and <b>Signal timing</b> follow continuous travel paths independently of saved groups.</p>
    <h3>Split a section</h3>
    <p>Select a road and choose <b>Split section</b> above Road class. Choose A or B to highlight the part next to that junction. Click on the road or enter a length in metres. Distance follows the curve. On ramps, the drawing near the expressway follows the taper and the length is measured along the underlying alignment.</p>
    <p>Keep the lane count for a simple split or set a new count for the highlighted part. Press Enter or <b>Apply split</b> to inspect that part. Esc cancels the preview. Ctrl+Z undoes the split and width change together. You can now set a speed limit, closure or access rule for either part separately.</p>
    <p>Each part needs at least 6 m. Roundabout links cannot be split here. A new junction is added without a cross street. Turn rules at the ends stay in place. The main axis can change if a wider approach takes priority. Traffic history starts again on both parts. Street frontage is divided between them and driveways are placed again. Sections shorter than 32 m cannot serve driveways.</p>
    <p>Drivers displaced by a lane removal wait off the road for a gap at their position. Their trip clocks keep running. After ten minutes at a standstill, the trip is counted as unserved unless an incident is blocking the road. Check <b>Waiting after road edit</b> in the network panel.</p>
    <h3>Existing roads</h3>
    <p>Leave <b>Name</b> blank to keep the name of a road you extend along the same alignment and in the same class. If the two ends meet roads with different names, the name at the starting point takes precedence. Select <b>New name for next section</b> to skip that name once. A new name is also generated when you change class or turn onto a different axis. In both cases the section is left unnamed if automatic naming is off. A name you type applies until you clear the field.</p>
    <p>Press <kbd>V</kbd> to drag a junction or inspect a section. <b>Use name on … sections</b> follows the straightest continuation of the same class. <kbd>Ctrl+Z</kbd> restores the layout while the clock and trips continue.</p>`,
  ],
  interchanges: [
    'Ramps, bridges, tunnels and roundabouts',
    `
    <h3>Surface crossings and overpasses</h3>
    <p>Two surface roads form a junction where they cross, even if one is an expressway. In Road, press <kbd>B</kbd> before drawing a span to connect only at its ends. Press it again to resume surface construction. Changing an existing section to <b>Overpass</b> leaves its junctions in place. To separate an existing crossing, redraw one road across it with endpoints clear of the junction.</p>
    <p>Where a surface road crosses mapped water, a deck is added over the wet part automatically. Use <b>Overpass</b> for the entire section if it must also clear a road on the bank.</p>
    <h3>Road tunnels</h3>
    <p>In <b>Road</b>, press <kbd>N</kbd> or select <b>Tunnel</b>. Place the two ends where traffic should join the surface network. Intermediate crossings stay separate, even under water. Press <kbd>N</kbd> again to continue at street level. Changing an existing section to a tunnel preserves its end junctions.</p>
    <p>Press <kbd>H</kbd> or click the tunnel arch beside the zoom controls to switch between surface and underground views. A dashed line marks the tunnel on the surface until you zoom out. Underground, you can select the tunnel, inspect its traffic and use the Traffic and Volume maps. The view and construction settings are independent.</p>
    <p>Tunnels carry road traffic only. They provide no sidewalks or frontage. If you convert a street, its zones remain in place and need another surface street for access. Grade is estimated from the elevations at the two ends of each section. In budget mode the same construction multiplier applies to tunnels and overpasses.</p>
    <h3>Diamond interchange</h3>
    <p>An avenue crosses an expressway on a bridge. On each side of the bridge, connect the avenue to the near carriageway with two ramps. Draw the exit from the expressway to the avenue and the entrance from the avenue to the expressway. <b>Reverse direction</b> corrects a one-way section drawn backwards.</p>
    <p>Use shallow angles at the expressway. Where two highway sections meet only one-way ramps on bridges or in tunnels, traffic on the other carriageway can pass under the ramp. A merging driver still needs space in the receiving lane. A ramp that would send traffic back against the direction of travel is excluded from that movement. On a two-way expressway ramps use the outside lane. Separate one-way carriageways also allow median ramps. Test each movement with <b>Route</b>.</p>
    <h3>Chicago · I-290 to the Kennedy Expressway</h3>
    <p>In the Friday 18:30 start, pause and press <kbd>Ctrl+F</kbd>. Find <b>Junction 4427</b>. Eastbound drivers on I-290 turning left here share the crossing with through traffic. Try giving them a separate ramp.</p>
    <ol>
      <li>Zoom out until you can see about 400 m west and north of the crossing. Press <kbd>R</kbd> and choose <b>Ramp</b>, <b>Bézier</b> and <b>Overpass</b>. Keep one lane at 50 km/h.</li>
      <li>Start on I-290 about 360 m west of the crossing. Click junction 4427 for the control point, then finish on the Kennedy about 360 m north of it. Right-click to finish the chain.</li>
      <li>Check the one-way arrow towards the Kennedy. At junction 4427, select <b>C</b>, the approach from the west. Under <b>Permitted exits</b>, clear <b>D · left</b> onto the Kennedy. Leave the other movements unchanged.</li>
      <li>Run to 18:45. Check the ramp exits over <b>15m</b> and the queues on both sides of each ramp connection. Reload the Friday start and compare with the left turn still allowed. Drivers can keep taking the old turn even when the ramp has room.</li>
    </ol>
    <h3>Roundabout conversion</h3>
    <p><b>Design roundabout</b> is available at a junction with at least three open arms. The permitted outer diameter is 27–55 m for one circulating lane or 46–91 m for two. The dashed circle marks the ends of the splitter islands. Reduce the diameter for short approaches or increase it to separate entries. Bridge endpoints, external connections, nearby roads and water can prevent construction.</p>
    <p><b>Build roundabout</b> replaces the centre with editable one-way links. Existing turn bans require confirmation before removal. Entering drivers yield to circulating traffic in both lanes of a two-lane ring. A second lane can carry more traffic but may leave fewer gaps for a busy entry.</p>`,
  ],
  junctions: [
    'Junctions and signals',
    `
    <h3>Approaches and exits</h3>
    <p>Select an intersection on the map or open either end of a road. Letters run clockwise from north. An <b>Approach</b> is the road a driver arrives on. Select its arm in the diagram or its queue in the table. Click the road name to inspect the road instead.</p>
    <p>Blue paths lead to <b>Permitted exits</b>. Clear a box to ban the movement from this approach alone. For a right turn only, leave the right exit checked and clear the others. Check the approach arrow on the map, especially where two arms share a name.</p>
    <h3>Lane connections</h3>
    <p>In Linton, press <kbd>Ctrl+F</kbd> and find Junction 207. Select the approach from Road 192 and open <b>Lane connections</b>. Lane 1 is on the driver’s left. Select the circle for lane 3. The highlighted squares indicate where a driver can go from that lane. A letter identifies the exit arm and the number identifies its lane.</p>
    <p>Click a square to add or remove a connection. The numbered buttons in the panel make the same changes. In this example, try <b>Exit only</b> to reserve lane 3 for the ramp. <b>Shared exit</b> lets drivers in that lane continue on the main road as well. Where available, <b>Stay in lane</b> aligns through lanes and <b>Merge</b> connects the ramp to the near side of the expressway.</p>
    <p>A turn still needs permission under <b>Permitted exits</b>, a gap in conflicting traffic and room to leave. Removing the last connection to an arm takes that turn out of route searches. Check warnings for lanes with no way out and for crossing paths. Drivers who miss a turn take a legal detour if one exists. Otherwise they wait for a gap to change lanes.</p>
    <p><b>Reset</b> restores one movement to automatic control. <b>Reset approach</b> restores every movement from that arm. Switch approaches to edit several arms. While editing, <kbd>Ctrl+Z</kbd> undoes one change and <kbd>Esc</kbd> discards the draft. After <b>Apply</b>, one undo restores the whole junction.</p>
    <h3>Lane use</h3>
    <p><b>Queue</b> counts vehicles moving below 1.4 m/s now. The other figures cover the last full minute on the applied layout. <b>Crossed</b> counts vehicles entering another section, <b>Changes</b> counts required changes out of a lane and <b>Missed</b> counts detours after a missed turn. <b>Merge wait</b> and <b>Through behind turn</b> are estimates from ten-second samples. Six vehicles held behind an exit queue for one reading contribute 60 vehicle-seconds.</p>
    <p>In Beijing · Inner city, inspect Junction 2463 on 广安门内大街. Select approach C and compare the two movements from lane 1. Watch <b>Through behind turn</b> before deciding whether to reserve a lane for the left turn.</p>
    <h3>Control and traffic lights</h3>
    <table><thead><tr><th>Setting</th><th>Entry rule</th></tr></thead><tbody>
      <tr><td>Uncontrolled</td><td>No mandatory stop or priority wait. Conflicting paths and full exits can still hold traffic.</td></tr>
      <tr><td>Priority</td><td>Main approaches have priority. Others yield. For a stop sign, set <b>Right of way</b> to <b>Stop and yield</b> on the individual approach.</td></tr>
      <tr><td>All-way stop</td><td>Every approach must stop.</td></tr>
      <tr><td>Signal</td><td>Main and cross approaches alternate. A green still requires space to leave the junction.</td></tr>
    </tbody></table>
    <p><b>Automatic</b> uses uncontrolled entry below three arms, priority at three arms or where the main road is an expressway, and signals elsewhere. By default the road with the largest product of lane count and speed limit sets the <b>Main axis</b>.</p>
    <h3>Fixed time</h3>
    <p>At a four-arm signal, the main arm and its opposite in clockwise order share green. Check the Main and Cross rows at skew junctions. A 60 s <b>Cycle</b> with 60% <b>Main share</b> gives 33 s of main green and 21 s of cross green. Each group gives up 3 s for clearance.</p>
    <p>The vertical mark indicates the current phase. Increasing <b>Offset</b> advances green. If vehicles arrive five seconds before green at the second of two signals with equal cycles, try increasing the second offset by five seconds. Check the reverse direction too.</p>
    <h3>Advance green</h3>
    <p>Use <b>Advance green</b> when drivers turning left have to wait several cycles for a gap. Under <b>Fixed time</b>, choose the approach that should start first. The letter matches the junction diagram and the compass direction indicates travel towards the junction. Set <b>Head start</b> in seconds. All permitted movements on that approach can begin. Drivers still wait for space to exit and for anyone already crossing.</p>
    <p>The other approaches on the same axis start later. Both directions finish green together. The head start is limited to leave at least seven seconds of shared green. Select <b>Together</b> to remove it. Vehicle detection ignores the setting until you switch back to fixed time.</p>
    <p>In Chicago at 18:30 on Friday, open <b>Statistics → 1h → Missed greens</b> and select J3275. Eastbound drivers on W Roosevelt Rd turn left onto the ramp used by westbound right turns. Try an eight-second head start for approach B. In a 15-minute replay the longest eastbound stop fell from 600 to 72 seconds, but total waiting at the junction rose from 151 to 208 vehicle-minutes. At 60% main share, a four-second head start reduced the longest eastbound stop from 149 to 82 seconds. Total waiting changed from 111.2 to 110.5 vehicle-minutes. Check both directions after allowing a full reporting period for the change.</p>
    <p>For a test with the same departures, use <b>Statistics → Compare plans → Pin current plan</b> before the first edit. Choosing an approach applies a head start immediately. Changing the seconds is a separate edit, so <b>Use previous layout</b> would compare the two durations.</p>
    <h3>Green waves and signal timing</h3>
    <p>Select a road and choose <b>Signal timing</b>. In Chicago on Friday at 18:30, search for <b>Road 3282</b> to try W Roosevelt Rd. The direction buttons beside <b>First</b> follow the same corridor as Corridor history. Choose the first signal, two to eight lights and a speed. You need a common cycle. A stop sign, a different cycle or vehicle detection breaks the group.</p>
    <p>Read the diagram downwards in travel order. Time runs to the right from the start of green at the first light. The blue band contains departures that could pass every light on green at the chosen speed, subject to posted limits. With no continuous window the dashed line illustrates a departure halfway through the first green. Red dots mark arrival on red or during clearance.</p>
    <p>Change a <b>Draft</b> offset in seconds to move a green. A larger number moves the green earlier. <b>Align greens</b> keeps the first offset in the displayed direction and centres each later green on the projected arrival. <b>Both ways</b> tries to widen the narrower window. Use <b>Forward</b> and <b>Return</b> above the plot to inspect the same draft in either direction. The return plot needs a legal reverse path through the same lights. Choosing a new corridor direction or group clears the draft.</p>
    <p><b>Travel</b> estimates seconds from the first signal. <b>Veh·min</b> and <b>Missed</b> report observed queue time and missed greens for each approach during the road history period. <b>On green</b> gives the estimated share of arrivals on green for the same period. Hover for counts. Changing the draft leaves these readings in place. On W Roosevelt Rd, select five lights westbound from J3226 at 50 km/h. Choose <b>Align greens</b> for a 40.4 s westbound window. The eastbound window remains closed. <b>Both ways</b> gives 11.4 s in each direction.</p>
    <p>Choose <b>Apply offsets</b> to change all the signals in one edit. Ctrl+Z undoes the group. Check <b>Statistics → Compare plans → Use previous layout</b> before another edit. A wider band can increase queues when traffic arrives from other streets or a queue has yet to clear.</p>
    <h3>Arrival plots</h3>
    <p>In <b>Statistics → Signal progression</b>, click a bar to open the arrival plot for that approach. You can also switch from <b>Time–space</b> to <b>Arrivals</b> in Signal timing. A single fixed signal can have an arrival plot even without another signal on the same cycle.</p>
    <p>Each row covers one cycle. Zero marks the start of the current green for that approach. A bar at −5 means arrivals five seconds before green. Hover for the count in that second across all cycles. Each approach has its own vertical scale.</p>
    <p>The upper strip shows current green times. Change <b>Draft</b> to move the lower strip under a group of arrivals. The percentages on the right give the share of those same arrivals within each green interval. The recorded share in the table can differ after a signal edit because it uses the timings in effect as traffic approached. The plot also rounds arrival times to the nearest 0.2 s.</p>
    <p>In Chicago at 18:30 on Friday, choose <b>1h</b> in Statistics. On W 18th St towards J3230 only 11 of 377 arrivals were projected to reach green. Choose <b>Junction</b> to see all four approaches. Enter <b>37</b> in the draft offset for J3230. In this replay 95.2% of eastbound arrivals meet green, up from 2.9%. The westbound share falls from 66.0% to 30.1%. A change at one light also changes when vehicles reach the next light. Use <b>Compare plans</b> to measure that effect.</p>
    <h3>Right on red</h3>
    <p>At a signal, choose an <b>Approach</b> with a legal right turn. <b>Right on red</b> is enabled by default. Clear it to require green from that approach. A banned exit or a missing lane connection still prevents the turn.</p>
    <p>On red the driver must stop at the line for at least a second, then yield to conflicting traffic and pedestrians on either crossing. Clearance intervals and blocked exits prevent entry. On the <b>Route</b> panel the estimated stop is included under <b>Stops and yields</b>. In Linton, compare <b>Route</b> 6 → 43. At junction 12, the turn from Station Road costs 4.8 s with Right on red and 11.1 s without it.</p>
    <h3>U-turns</h3>
    <p>On a two-way road, select the incoming <b>Approach</b> and tick <b>U-turn</b> under <b>Permitted exits</b>. The turn connects lane 1 to lane 1 in the opposite direction. A diamond marks the fixed connection in <b>Lane connections</b>. U-turns are off by default. Drivers wait for green at signals and yield to conflicting traffic and pedestrians.</p>
    <h3>Vehicle detection</h3>
    <p>Choose a signal and set <b>Timing → Vehicle detection</b> if cars often wait while the other street is empty. Fixed timing is useful when several junctions need coordinated offsets. You can switch back to the saved cycle, split and offset.</p>
    <p>A vehicle in the last 15 m before the stop line requests green if it still needs to cross. Green stays on the current group until the other group requests it. After at least 7 s of green, a 3 s gap on the green approaches lets the signal change. Both groups then see red for 3 s.</p>
    <p><b>Main limit</b> caps the remaining main green once a cross-street vehicle is detected. Reduce it to serve the side street sooner. <b>Cross limit</b> does the reverse. A green can last longer than its limit if no one requests the other phase. The amber bar measures time since the request. <b>Last green</b> gives the duration and whether a gap or the limit ended it.</p>
    <h3>Short approach lanes</h3>
    <p>On an existing street, select <b>Split section</b>. Choose the end at the signal and try 46 m with two lanes per direction. Apply the split, then choose <b>Statistics → Compare plans → Use previous layout</b> before making another edit.</p>
    <p>When drawing a road, end a section where you want the extra lane to begin, then draw the next section to the signal. Select that section and increase <b>Lanes per direction</b>. On a two-way road this widens both directions. On a straight continuation of the same street or avenue type, drivers in the outside lane can take the extra lane when their queue backs up. On sections shorter than 50 m they also consider the next turn at entry because there is too little room to change lanes later.</p>
    <p>If both lanes feed one lane after the signal, a second queue can leave more room at the previous junction while drivers take longer to merge. In <b>Statistics → Compare plans</b>, check arrivals as well as spillback. Try carrying the second lane through the signal and compare the same departures again.</p>
    <h3>Approach history</h3>
    <p>Choose 15 minutes to 24 hours and compare the lettered arms. <b>Exits</b> counts vehicles leaving each incoming section, including arrivals at driveways. <b>All</b> estimates vehicle-minutes below 5 km/h. Four cars stopped for half a minute contribute two vehicle-minutes. <b>Red</b> is the part assigned to a red signal at the front of the queue. Bars use the same scale. <b>Obs.</b> includes quiet ten-second readings.</p>
    <p><b>Missed greens</b> counts greens that ended with at least one vehicle from the initial queue still behind the stop line. The denominator includes only greens that began with a queue. For example, 2 of 10 means everyone in the initial queue crossed the stop line on eight of those greens. An open green with vehicle detection can last several minutes before a result is available.</p>
    <p>Select an arm letter in the history to inspect its road. A long queue with little red time can indicate a blocked exit. Check <b>Queues → First in queue</b> before changing timing. Earlier readings stay in the period after an edit. For a comparison with the same trip requests, use <b>Statistics → Compare plans</b>.</p>`,
  ],
  restrictions: [
    'Vehicle access and incidents',
    `
    <h3>Scope of a restriction</h3>
    <table><thead><tr><th>Control</th><th>Effect</th></tr></thead><tbody>
      <tr><td>Permitted exits</td><td>Limits turns from one approach at a junction.</td></tr>
      <tr><td>Vehicle access on a road</td><td>Excludes the unchecked vehicle classes in both directions on this section.</td></tr>
      <tr><td>Vehicle access in a zone</td><td>Covers entire surface sections that enter or cross the zone and any assigned frontage. A bridge passing overhead is exempt.</td></tr>
      <tr><td>Close to traffic</td><td>Removes the section from road routes until reopened. Its shape and settings remain.</td></tr>
    </tbody></table>
    <p>Road and zone restrictions apply together. Clearing the first vehicle class reveals the hours. For a night truck ban, clear <b>Truck</b>, set <b>Restrict from</b> to 22 and <b>Until</b> to 6. At 06:00 trucks may enter again. Equal hours apply all day. The same window covers every unchecked class on that road or zone.</p>
    <p>When a restriction takes effect, drivers already on a section can finish it. If a later section is forbidden, a detour is sought. A trip can fail if no legal alternative remains. Check overlapping zones before reopening a road.</p>
    <h3>Lane closures</h3>
    <p>Select an open road and expand <b>Block a lane</b>. Direction is given by the downstream junction. Lane 1 is on the left in the direction of travel. At 80%, the obstruction lies four fifths of the way from entry to exit. Duration is 1–240 simulated minutes. Only one lane per direction can be blocked at a time.</p>
    <p>With <b>Roadworks</b>, only the selected lane is blocked. With <b>Simulate crash</b>, opposing traffic nearby also slows down. Use <b>Events → Lane closures → Clear</b> to reopen early. Queues take time to disperse.</p>
    <p>Under <b>City</b>, <b>Weather</b> and <b>Crash exposure</b> affect random incidents. Tight bends, hard braking and short following gaps increase risk. Automatic crashes last 5–25 minutes. The exposure multipliers are intended for stress tests.</p>`,
  ],
  traffic: [
    'Road queues and demand',
    `
    <p>Press <kbd>T</kbd> and click a road name under <b>Queues by approach</b>. A direction such as <b>E → 43</b> means eastbound towards junction 43. Click it to inspect that junction. Press Backspace to return.</p>
    <p>Press Ctrl+F and type <b>Road 841</b> or <b>Junction 8</b> to find a number from a report. A road name may cover several sections. Enter the full name or expand the group, then hover over each section to see it on the map.</p>
    <h3>Road measurements</h3>
    <table><thead><tr><th>Reading</th><th>Definition</th></tr></thead><tbody>
      <tr><td>Veh / Queue</td><td>Vehicles on the section and the subset travelling below 1.4 m/s (about 5 km/h). Vehicles waiting to enter from a zone are counted separately there.</td></tr>
      <tr><td>km/h</td><td>Mean speed of the vehicles present. A dash indicates an empty section.</td></tr>
      <tr><td>Exits/min</td><td>Departures during the last complete minute, including trips that ended here.</td></tr>
      <tr><td>Queue storage used</td><td>Estimated lane space used by slow vehicles in each direction, at 7 m per vehicle. A turning lane can fill before the rest of the road.</td></tr>
      <tr><td>Delay s</td><td>Smoothed delay used in routing. It is updated every ten simulated seconds and can remain high after a queue clears.</td></tr>
    </tbody></table>
    <h3>Traffic jams and queue causes</h3>
    <p>Under <b>Queues</b>, each lane runs from entry on the left to exit on the right. Click <b>First in queue</b> for the leading slow vehicle in that lane or the <b>Longest stop</b> time for the longest uninterrupted stop on that approach.</p>
    <ul>
      <li><b>Following</b> can persist after green until the vehicle ahead accelerates.</li>
      <li><b>Path occupied</b> means another movement conflicts with this one.</li>
      <li><b>Exit full</b> means the receiving lane lacks room. If the queue continues into that lane, hover over <b>Follow queue</b> to trace it through the next junctions. Right-click to centre the map on the last linked driver or click to inspect that road. Select a cause in the table to inspect the vehicle.</li>
      <li><b>Circular wait</b> means the same vehicle appears twice as the queue is traced. Pause to examine the turns around the loop. A loop can break when a lane opens.</li>
    </ul>
    <h3>Queue frequency and constraints</h3>
    <p>Choose a period under <b>Queues</b>. Each ten-second reading with at least one vehicle below 5 km/h counts towards frequency. The bars give more weight to a long queue. For example, four vehicles behind a red light count four times as much as one vehicle waiting to merge.</p>
    <p><b>Path occupied</b> means another movement has reserved the crossing or merge lane. <b>Yielding</b> means a driver is waiting for a gap. For <b>Exit full</b>, check the receiving road. For <b>Following</b> or <b>Starting</b>, the queue may already be clearing. These are observations at the front of each lane and may change several times in one stop.</p>
    <h3>Turns and vehicle classes</h3>
    <p><b>Turns</b> groups vehicles by their next move. <b>Ahead</b> is the receiving queue at the last ten-second sample. <b>End</b> includes trips finishing at a driveway.</p>
    <p><b>Modes</b> compares vehicles present now with total exits by vehicle class. The time buttons apply to exits, <b>Demand</b> and <b>History</b>. A line bus counts as one vehicle even if it carries 50 passengers.</p>
    <h3>Road demand by origin and destination</h3>
    <p>Choose <b>Demand → Now</b> to see the purposes and the four most common origins and destinations of vehicles on the road. To investigate a queue that has cleared, choose <b>Pairs</b> and a period. Each exit from the section counts once, including arrivals at driveways. A vehicle still waiting to leave contributes to <b>Now</b> only.</p>
    <p>For each direction, the six most frequent pairs are listed first. Select an exit count to locate the origin, the selected road and the destination. Only the selected section is known from these records. Choose <b>Back to road</b> to restore the view. <b>From / To</b> ranks origins and destinations separately, so the two places in a row may belong to different trips.</p>
    <p>Select a purpose or vehicle class to narrow both directions. Choose <b>All</b> to clear the vehicle filter and <b>×</b> to clear the purpose. For park and ride, <b>From</b> and <b>To</b> are the start and end of the full journey. Scheduled buses are excluded from Demand. Check the minutes recorded before comparing directions. On very busy maps the oldest records can be dropped before 24 hours.</p>
    <p>In Chicago at 18:30 on Friday, search for <b>W 18th St · exit</b>. Under <b>Demand → Pairs → 15m</b>, 97 vehicles left the ramp from 18:15 to 18:30. Choose <b>Event</b> to isolate 61 of them. Compare the destinations before deciding where to add another entrance.</p>
    <h3>Corridor history</h3>
    <p>For a time–space diagram and coordinated offsets, see <b>Junctions and signals → Green waves and signal timing</b>.</p>
    <p>Select a road and open <b>Corridor history</b>. Each row is a section in travel order. Time runs from left to right. Select a direction and compare <b>Speed</b> with <b>Queue</b>. For a queue that spills upstream, look for high values that begin near the bottom and spread towards the top in later columns. Hover over a cell for its time and reading. Select a section to inspect the downstream junction and turn rules.</p>
    <p>The corridor follows the straightest legal continuations in the same road class. The return direction can follow other streets when turns are banned. A grey gap may mean that a section had no observed speed or that its endpoints changed.</p>
    <p><b>History</b> covers up to 24 hours. For periods up to three hours, each point is a minute mean from ten-second readings. Longer periods use 15-minute averages. Speeds are weighted by the number of vehicles observed. A speed gap means no vehicles or no reading. Splitting the road starts a new series for the shorter sections. Signal edits preserve the series.</p>`,
  ],
  route: [
    'Route and Measure',
    `
    <h3>Journey comparison</h3>
    <p>Press <kbd>P</kbd> and click two junctions, or enter their numbers and choose <b>Compare</b>. All rows use the same departure time. Choose <b>Recalculate</b> to update the estimates as traffic and service change. <b>Reverse</b> swaps the endpoints and calculates a new trip.</p>
    <p>Select a mode to trace the route. For example, in <b>Beijing · Inner city</b> at 07:45, enter <b>533</b> and <b>618</b>. Select <b>Transit</b> to see the change from Line 5 to Line 1 at 东单. Select a step to locate it, then <b>Fit route</b> to see the whole journey. Dashed lines mark walks between stops or to and from the street.</p>
    <p><b>Elapsed</b> gives the estimated trip duration in minutes, including scheduled waits. <b>Weighted</b> expresses travel cost in equivalent minutes on a train. The base cost of ten minutes on foot is 17 weighted minutes. Longer walks to or from a stop cost extra. Each transfer adds two weighted minutes on top of the walk and wait. See <b>Cost assumptions</b> for the weights. On frequent lines the expected wait used for cost can differ from the wait for the next departure.</p>
    <p>A dash means no route was found within the search limits. <b>Walk</b> follows pedestrian links up to 4 km. <b>Transit</b> starts on foot and allows up to two transfers between buses, metro or regional trains. <b>Park &amp; ride</b> starts by car and requires a station with a free parking space. Comparing routes leaves the space available. Queues at the time of comparison are used even for later transfers.</p>
    <h3>Private car routes</h3>
    <p>Select <b>Car</b> for a breakdown by road and junction. No time is added for parking at the destination since the trip ends at a junction. Click any listed section to inspect it.</p>
    <p><b>Length</b> follows the road curves. <b>Free flow</b> allows for bends and climbs. <b>Estimated time</b> includes turns, signals, stops, yields and incident delays. Fixed signal waits are averaged over a cycle, including clearance. For vehicle detection, the initial estimate assumes both groups use their minimum green. A particular driver can arrive on green and pass straight through. <b>Extra congestion</b> includes only observed delay above the ordinary control wait, so a red light is counted once. Select a movement with a time penalty to inspect the junction.</p>
    <p>To test a banned turn, start one junction upstream and end beyond the exit. Starting at the junction itself omits the incoming approach. If the <b>Car</b> row is empty, check one-way arrows, turn bans, bridge connections and vehicle access at the current hour. Use <b>Walk → Route test</b> for pedestrians.</p>
    <h3>Actual journeys</h3>
    <p>Click a vehicle in Select to see its preference and remaining route. Drivers differ in their perception of delays and preference for main roads. A driver committed to a familiar route may stay on it even when a detour looks faster.</p>
    <p>On a road, <b>Road travel patterns → On road</b> covers trips using the section now. <b>Planned use</b> also includes active trips due to pass through it. Thicker lines indicate more shared journeys. Click a destination to locate it.</p>
    <h3>Distance and area</h3>
    <p>Press <kbd>M</kbd> and click successive points. Length follows straight segments between clicks, so place extra points around bends. For area in hectares, the last point is joined to the first automatically. Click the first point again to include that side in the length. Backspace removes one point. Right-click clears the measurement.</p>`,
  ],
}
