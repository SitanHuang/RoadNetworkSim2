# Junctions

## Approaches and signals

Select a junction in the map or open either end of a selected road. Letters run clockwise from north in the diagram. Choose an incoming arm in the diagram or the approach list. In the table, click a road name to inspect that road or any other cell in its row to select the approach. Blue lines connect it to the allowed exits. Clear an exit to prohibit that movement from this approach alone. The map arrow indicates the incoming direction, and prohibited exits are marked in red.

Under **Priority**, each arrival can inherit the axis rule, take priority, yield or stop before yielding. These overrides are retained while the junction is under other controls. The **Main axis** also sets the first group of a two-phase signal. At a four-arm signal, the selected arm and its opposite in clockwise order share the first green. At other junctions, arms within 45° of either direction of the axis belong to the main group.

For a 60 s cycle with a 60% main share, main traffic gets 33 s of green and cross traffic gets 21 s. Each group gives up 3 s for clearance. The offset is added to the simulation clock before taking the remainder modulo the cycle, so a larger offset advances the phase. The vertical line marks the current phase and the amber strips mark times when both groups are held. This combines the separate change and clearance intervals discussed in [FHWA's Traffic Signal Timing Manual, chapter 5](https://ops.fhwa.dot.gov/publications/fhwahop08024/chapter5.htm) into a fixed game interval.

## Right turns on red

At a signal, permitted right turns may proceed after stopping unless the incoming road is listed in `noRightOnRed`. This default also applies to earlier saves. The directional rule follows the approach when a section is split. An exit ban or lane restriction still applies. The stop and yield behaviour is based on the [FHWA MUTCD, 11th edition, section 4A.03](https://mutcd.fhwa.dot.gov/pdfs/11th_Edition/mutcd11thedition.pdf#page=684). The timing constants are simulation assumptions.

A vehicle must be stationary at the line for at least one second. Entry remains blocked during clearance. Before entry, the [priority check](../src/junctions/priority.ts) accounts for occupied paths, traffic about to enter on green and the receiving lane. The [crosswalk check](../src/junctions/crosswalks.ts) uses the signed road end at each marked crossing. The approach and exit crossings are checked for walkers already crossing or within one second of starting. A transit passenger approaching a platform, changing trains or leaving a stop is included. The check is confined to crossings in the sidewalk graph. No pedestrian signal phases are simulated.

For red duration R and cycle C in seconds, the ordinary waiting term is `R² / (2C)`. For a permitted right turn, the [movement cost](../src/junctions/movements.ts) instead includes a five-second stop allowance weighted by `R / C`. The two-second turn penalty and measured excess congestion remain. For detector control the initial estimate uses minimum green times. On the Linton route from junction 6 to 43, the penalty at junction 12 is 4.8 s with permission and 11.1 s without it. A particular driver can wait through the entire red if no suitable gap opens.

## U-turns

An entry in `uTurns` connects the selected incoming road to its reverse edge. The movement uses the innermost lane in both directions. A one-way street has no reverse edge. At a signal the ordinary green and delay rules apply. A U-turn yields to conflicting movements and pedestrians crossing the arm. The turn costs eight seconds in route planning and the approach speed target falls to 2.2 m/s. The slower movement relative to a left turn is motivated by the [FHWA Signalized Intersections Informational Guide](https://highways.fhwa.dot.gov/sites/fhwa.dot.gov/files/2022-06/fhwasa13027.pdf#page=292). Both values are game settings. The displayed semicircle joins the two lane centres and does not establish swept clearance for a particular vehicle.

## Advance green

A fixed signal can give one incoming approach the first few seconds of its axis green. As in the [Ontario Ministry of Transportation description of advance green](https://www.ontario.ca/document/official-ministry-transportation-mto-truck-handbook/traffic-lights), all legal turns and through movements on the leading approach can start while oncoming traffic still has red. This is a game option for any city. The Chicago preset uses simultaneous starts.

The [delay](../src/junctions/advance-green.ts) applies to all other incoming roads in the same group. The end of green, both clearance intervals and the other group remain unchanged. The eight-second default and minimum seven seconds of shared green are game assumptions. If the split or cycle is shortened, the delay is capped at the largest whole number of seconds that leaves this shared time. Closing the leading approach or switching to detection suspends the delay. Splitting that road transfers the setting to the part at the junction.

The longer red enters the [routing delay](../src/core/routes.ts). The delayed start also applies to progression, arrival detection and the initial queue observed on green. A driver who has entered the junction retains the reservation when opposing traffic gets green.

### Roosevelt Road replay

At J3275 on W Roosevelt Rd, drivers turning left from the west compete for the same ramp lane as right turns from the east. The [replay](../scripts/advance-green.mjs) starts each plan from the 18:30 Friday save. Each run lasts 15 minutes and includes a graph rebuild, even for the original plan. In the table, the head start is for eastbound traffic from road 3282. Each stop column gives the longest continuous standstill observed on that approach. This includes time already spent below 0.4 m/s at the start of the replay. A vehicle can time out after 600 s. Queue time includes all four incoming roads.

| Main share | Head start (s) | Eastbound exits | Longest eastbound stop (s) | Longest westbound stop (s) | Queue (veh·min) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 50% | 0 | 12 | 600 | 78 | 151.0 |
| 50% | 4 | 44 | 84 | 80 | 195.3 |
| 50% | 8 | 48 | 72 | 328 | 208.0 |
| 50% | 12 | 48 | 81 | 259 | 255.0 |
| 60% | 0 | 35 | 149 | 60 | 111.2 |
| 60% | 4 | 42 | 82 | 81 | 110.5 |
| 60% | 8 | 46 | 75 | 77 | 122.3 |
| 60% | 12 | 45 | 41 | 79 | 146.5 |

At 60% main share, increasing the head start from zero to four seconds reduced the longest eastbound stop by 67 seconds. Total queue time changed by less than one vehicle-minute. Later arrivals and routes can differ between runs, so a difference that small gives little reason to prefer one plan on total waiting time alone. For a fixed set of departures use [Compare plans](comparison.md).

```sh
node --experimental-strip-types scripts/advance-green.mjs
MAIN_SHARE=60 node --experimental-strip-types scripts/advance-green.mjs
```

## Corridor timing

Select a road and open **Signal timing** or follow the link in **Corridor history**. The [time–space diagram](../src/ui/roads/time-space.ts) follows the conventions in the [FHWA Traffic Signal Timing Manual, chapter 6](https://ops.fhwa.dot.gov/publications/fhwahop08024/chapter6.htm). Distance increases down the page. The horizontal axis gives seconds from the start of green on the first approach. For each junction the green windows repeat at the common cycle length. The return plot uses its own first signal and approach phases.

The [progression calculation](../src/junctions/progression.ts) uses two to eight consecutive fixed signals on a legal route. A stop, an actuated signal or a different cycle breaks a group. The return calculation requires the corresponding reverse links and turns, including a legal approach beyond the last forward signal. At each intermediate section, travel time is length divided by the lower of the chosen speed and the posted limit. Acceleration, grades, conflicts and queues are omitted.

### Departure windows

At signal `i`, the start of green is `phase − offset` modulo the cycle and its duration is the phase allocation less three seconds. Subtract the cumulative travel time to express each green in departure seconds at the first signal. Intersect those intervals with the first green and keep the widest continuous interval. The blue band traces its two boundaries. When the intersection is empty, the dashed trajectory starts halfway through the first green and continues through red to show where the timing fails.

**Align greens** keeps the first offset and centres the other greens on the projected arrival from the midpoint of the first green. **Both ways** considers each whole-second separation between the departures at opposite ends, over one cycle. For a given separation, each signal offset is chosen to maximise the smaller margin to the edge of green across both directions. The offsets are then shifted together to preserve the first offset. Among these proposals, the existing timings and the forward alignment, preference goes to the widest minimum band, then the greatest sum of both widths. This is a search over candidate plans. It does not guarantee an optimum or account for demand.

### Chicago replay

In the Friday 18:30 checkpoint, search for **Road 3282** and select **Signal timing**. Westbound, the five signals from S Clark St to S Racine Ave share an 88 s cycle. The table gives offsets in travel order and the continuous windows at 50 km/h. The queue columns give vehicle-minutes for all five approaches in each direction and the remaining approaches at those junctions.

| Plan | Offsets (s) | West / east band (s) | West queue | East queue | Other arms | Timely arrivals |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Current | 18, 4, 59, 12, 9 | 0 / 0 | 203.0 | 98.2 | 59.8 | 2,903 |
| Align greens | 18, 10, 27, 52, 81 | 40.4 / 0 | 197.3 | 105.0 | 54.2 | 2,921 |
| Both ways | 18, 18, 18, 62, 62 | 11.4 / 11.4 | 230.8 | 83.8 | 62.8 | 2,845 |

Run `node --experimental-strip-types scripts/progression-study.mjs 1729` to repeat the [paired comparison](comparison.md). Each plan starts empty five minutes before 18:30. All three use the same 2,988 citywide road requests over the next 15 minutes and a 30-minute deadline per request. The queues are estimated from ten-second samples during the departure window. In this run the widest westbound band saved 5.7 vehicle-minutes of westbound waiting. A vehicle entering from a side street or starting behind a queue may never reach the first light during the band.

The projected arrivals on green in the same trial are given below. Each vehicle counts once at each detector it passes. The total can change when drivers take another route or reach a detector outside the observation period.

| Plan | Westbound | Eastbound | Other arms |
| --- | ---: | ---: | ---: |
| Current | 123 / 255 | 77 / 159 | 167 / 319 |
| Align greens | 154 / 275 | 80 / 135 | 175 / 310 |
| Both ways | 139 / 281 | 102 / 180 | 173 / 318 |

The eastbound share with **Align greens** rose from 48.4% to 59.3% even though the eastbound queue grew by 6.8 vehicle-minutes. A green arrival can still join a queue left over from the previous cycle.

## Arrivals on green

The [FHWA Traffic Signal Program Handbook](https://ops.fhwa.dot.gov/publications/fhwahop23041/fhwahop23041.pdf#page=249) describes advance detection and arrival profiles. The [FHWA validation guidance, chapter 4](https://ops.fhwa.dot.gov/publications/fhwahop13031/chap4.htm) describes the time shift from the detector to the stop line. Here a [virtual detector](../src/junctions/arrivals.ts) lies 120 m upstream of the stop line, or at the start of a shorter approach. It applies to fixed signals only. Vehicle-actuated phases depend on future requests.

Detection time is interpolated between the vehicle positions at the two ends of the 0.4 s step. If a vehicle crosses the upstream junction in that step, the previous position is measured back along the incoming road. A vehicle starting beyond the detector is omitted. Only vehicles with a further road to traverse are counted, including turning traffic.

Given distance $d$ to the stop line and posted speed $v$, the projected arrival time is $t_{\mathrm{det}}+d/v$. The phase in effect at that projected time is calculated from the settings at detection. Clearance counts as red. Detections are assigned to the minute in which the detector was passed. Counting actual stop line crossings would omit almost all arrivals on red since drivers wait behind the line.

The [arrival plot](../src/ui/roads/arrival-plot.ts) replays the projected times against two sets of offsets. Zero on each row marks the start of that approach’s current green. The [histogram](../src/junctions/arrival-profile.ts) has one bin per second and a separate vertical scale for each row. The replay holds the arrival times fixed. Use **Compare plans** to include changes in upstream departure times, queues and routing.

The signal counters and time stamps travel with the [minute frame](../src/core/road-samples.ts). The aggregate word contains two 11-bit counts and the mean green time share in half percentage points. Three projected times fit in each subsequent word, in fifths of a second from the start of the detection minute. The [queue archive](../src/city/queue-history.ts) retains these words under its existing 24 MiB limit. Window totals skip the time stamps. Only the selected approach plots need them. Earlier saves contribute no detections until play resumes.

### Canal Street and W 18th Street

Run `node --experimental-strip-types scripts/canal-signal.mjs 37` for a single offset change from 86 to 37 s at J3230. The first table in the output uses detections from 17:30 to 18:30 on Friday. The second uses a paired 15-minute simulation starting at 18:30 with the same settings as the Roosevelt Road trial. The two samples cover different times of day and the trial starts with a five-minute warm-up.

| Approach | Replay on green, current → draft | Trial on green, A → B | Trial queue, veh·min A → B |
| --- | ---: | ---: | ---: |
| W 18th St eastbound | 11 → 359 of 377 | 5/127 → 123/129 | 54.0 → 2.8 |
| W 18th St westbound | 103 → 47 of 156 | 27/45 → 14/42 | 8.2 → 9.2 |
| S Canal St southbound | 64 → 120 of 174 | 21/45 → 26/43 | 3.5 → 10.2 |
| S Canal St northbound | 14 → 34 of 47 | 0/8 → 10/11 | 2.0 → 0.2 |

In this trial eastbound waiting fell by 51.2 vehicle-minutes, but the southbound queue grew. Across the city 2,906 trips met the deadline after the edit, compared with 2,903 before it. The offset was chosen to illustrate a trade-off at one junction. A single seed gives little evidence about effects elsewhere in the city.

## Vehicle detection

Choose **Timing → Vehicle detection** at a signal. The [controller](../src/junctions/actuated.ts) is shared by all incoming arms. Vehicles on either street can request green. A request is present while at least one vehicle is within 15 m of its stop line and still needs to cross. Vehicles committed to the crossing and those ending their trip on the approach are excluded.

Green remains on the current group until there is a request on the other group. After at least 7 s of green, a gap of 3 s without a detection on the green approaches allows a change. If traffic continues, **Main limit** and **Cross limit** determine how much longer the respective greens can last after the opposing request. The timer resets if the request disappears. All approaches then have red for 3 s at each change. Durations are rounded up to the next 0.4 s simulation step.

The minimum green, passage interval and maximum timer follow the actuated control described in the [FHWA Traffic Signal Timing Manual, sections 5.3 and 5.4](https://ops.fhwa.dot.gov/publications/fhwahop08024/chapter5.htm). The detection length, timing values and default limits of 35 s and 25 s are game assumptions. There are two vehicle groups. Pedestrian calls, separate turn phases and coordinated offsets during detection are outside this model.

Detector state is updated after vehicle movement. The resulting phase is used for every lane in the next step, and the same state is sent to the display and included in saves. Detection starts from the current fixed phase. If a vehicle is already waiting on the opposing approach, clearance can begin immediately. If an edit exchanges the two groups, their names are swapped in the phase record so the same physical approaches retain green. If the groups overlap after an edit, the junction is cleared before the new main phase.

## Missed greens

A driver who has to wait through another cycle is a sign that a green may have been too short. In the [FHWA examples of signal performance measures](https://ops.fhwa.dot.gov/publications/fhwahop20002/ch4.htm), a split failure is inferred from high detector occupancy during green and at the start of red. In the game, vehicle IDs are available at both ends of a green, so the initial queue can be followed directly.

The [queue observation](../src/junctions/signal-queues.ts) begins when an approach changes to green. In each lane the first vehicle must be within 15 m of the stop line, travelling below 1.4 m/s and continuing through the junction. Vehicles already committed to the crossing are skipped. Following vehicles qualify up to the first gap over 15 m, faster vehicle or trip ending on the approach. Both distances are game assumptions based on the existing detection zone.

At the start of clearance, a miss is recorded if any member of that initial queue is still upstream of the stop line on the same approach. A lane change or a rolling restart alone cannot clear the observation. One green counts once per approach, even when several lanes have residual queues. Greens that began without a queue are excluded, as are vehicles that reached the queue after green began. A miss can also result from conflicting turns or a blocked exit.

Completed observations are attributed to the minute in which green ended. With vehicle detection, a green can remain open until the other group calls for service. Open observations are saved with the simulation. If a vehicle is removed from the queue before crossing or the signal plan changes, that incomplete observation is omitted. A save without this history has no observations until new greens have been recorded.

### Initial queues

**Through** is the number of vehicles from the initial queues that crossed the stop line during green, divided by the sum of the initial queue sizes. For example, if nine of ten drivers cross on one green and one of two on the next, both greens count as missed. Ten of twelve crossed, or 83.3%. A driver who waits through both greens counts in both queues. New arrivals during green are excluded.

In the [minute frame](../src/core/road-samples.ts), a separate tag records how many greens have vehicle counts. The two following words contain the sum of the initial queue sizes and the number still waiting. In the [archive](../src/city/queue-history.ts), the number of measured greens is stored in bits 26–30 of the header. The two totals follow the arrival times, if present, and precede the reasons for waiting. Older minutes retain the number of missed greens but contribute no vehicles. An asterisk beside the percentage indicates that fewer greens were measured than appear in the Missed column.

## Approach history

The period is shared with the selected road and historical traffic maps. Each bar represents queued vehicle-minutes estimated from [ten-second observations](road-statistics.md). Six observations of one queued vehicle contribute one vehicle-minute. The orange portion counts the entire queue in a lane if the first slow vehicle is held at red. It can include drivers who would have had to wait for space even under green. Exits include vehicles reaching driveways before the junction. Compare observation counts before comparing arms added at different times.

The table below predates the change to simultaneous movements at revision `d24426e`. For a new test with the Chicago 18:30 checkpoint, run `node --experimental-strip-types scripts/signal-study.mjs`. Each run lasts 15 minutes. Only the selected junction was changed in each replay. The same graph rebuild was applied to the fixed plan. The script counts vehicles below 1.4 m/s on every simulation step, so the totals can differ from the estimates in the inspector.

| Approach | Timing | Green (s) | Peak queue | Queued vehicle-minutes | Exits |
| --- | --- | ---: | ---: | ---: | ---: |
| W 18th St exit → 4230 | Fixed | 430 | 18 | 96 | 124 |
| W 18th St exit → 4230 | Detection | 857 | 8 | 4 | 161 |
| W North Ave exit → 2145 | Fixed | 408 | 4 | 12 | 39 |
| W North Ave exit → 2145 | Detection | 416 | 4 | 4 | 38 |
| W Washington St → 563 | Fixed | 408 | 1 | 0 | 2 |
| W Washington St → 563 | Detection | 579 | 1 | 0 | 2 |

At junction 4230 the Jefferson Street approaches lost most of their green. There were four exits from these approaches with fixed timing and three with detection. A cross-street queue persisted through 35 s of red with detection. On Washington Street, queued time rounded to zero under both plans. These runs share a starting state, but route choices, arrivals and random draws can diverge during the replay. For a test with paired requests, use [Compare plans](comparison.md).

## Simultaneous movements

Incoming and outgoing lanes are ordered clockwise around the junction. Two movements with distinct arms conflict if their endpoints alternate. At a merge, both drivers cannot claim the same exit lane, and their paths must retain the lane order. At a split, a driver turning across another lane has to wait. If a vehicle takes longer than estimated to reach the junction centre, conflicting movements remain blocked until it reaches the receiving road. This is a topological approximation to the [movement conflicts described in the FHWA Traffic Signal Timing Manual](https://ops.fhwa.dot.gov/publications/fhwahop08024/chapter4.htm).

At a junction of two highway sections and one or more one-way bridge ramps, the ramp is treated as a grade-separated connection. A driver merging onto the highway needs a gap in the receiving lane. Through traffic on the opposite carriageway or in an adjacent lane can continue. For an exit, the same rule applies when the driver is already in the exit lane. Crossings with a surface street, movements between ramps and turns across lanes retain the clockwise conflict test.

On priority approaches, gap checks use the planned exit of each approaching driver. A right turn into a free outside lane can therefore proceed beside through traffic on the opposite carriageway. At uncontrolled junctions there is no signal or priority wait. Occupied paths and insufficient downstream storage can still prevent entry. Successive vehicles from the same approach lane can follow each other through the same exit lane. Up to four seconds of projected motion are used to estimate exit space, and the current gap still limits each step.

### Discharge across wide junctions

Each following driver must obtain permission to cross the stop line. Once the leader has crossed the line and is moving faster than 1 m/s, a follower can enter before the leader reaches the junction centre. The receiving lane must have room for the follower as well as the committed drivers ahead who need that lane. For each such driver, the vehicle length and a 2 m standstill gap are deducted from available space. A truck therefore claims 14 m and a passenger car 7 m. A red light or occupied exit still limits travel within a step. If a driver could reach a second junction in the same 0.4 s step, travel ends just before its stop line and admission is evaluated on the next step. A clear section boundary alone does not set speed to zero.

Following the [FHWA method](https://ops.fhwa.dot.gov/publications/fhwahop08024/chapter3.htm), mean departure headway is measured from the fourth departure onward to reduce the effect of startup. In the [discharge test](../test/green-platoon.test.ts), departures are counted as vehicles reach the receiving road. **Through** counts crossings at the stop line and includes startup. See the [Beijing ramp replay](beijing.md#exit-ramp-discharge) for a comparison from a common starting queue.

## Roundabouts

At a junction with at least three open arms, choose **Design roundabout**. Adjust the outer diameter and number of lanes in the preview. The dashed circle passes through the ends of the splitter islands. A conversion may require a smaller diameter for short arms or a larger one for closely spaced entries. A bridge endpoint, external connection, conflict with another at-grade road or crossing of mapped water prevents construction.

Construction replaces the centre with one-way roads and keeps the original road IDs on the outer approaches. Separate entry and exit links connect each two-way approach to the ring. A one-way approach keeps its original direction. Existing turn restrictions at the centre must be cleared explicitly since each movement now spans several junctions. Undo restores the previous layout in one edit.

The diameter ranges of 27–55 m for one lane and 46–91 m for multiple lanes come from [NCHRP Report 672, exhibit 1-9](https://www.dot.ny.gov/divisions/engineering/environmental-analysis/manuals-and-guidance/epm/repository/nchrp_rpt_672_0.pdf#page=25). The game allows up to two lanes. At a centreline radius of *r* metres, the posted circulating speed is based on √(2.2 × *r*) m/s. The lateral acceleration of 2.2 m/s², the 3.5 m lane width, 1.2 m of additional paved width and the splitter lengths are game assumptions. Large-vehicle swept paths and pedestrian crossings are outside this model.

## Entry behaviour

Drivers entering a roundabout yield to circulating traffic. Arrival times at the merge are estimated from the positions and speeds of vehicles up to 100 m upstream along the ring. Vehicles taking an earlier exit are excluded. Both circulating lanes count toward the conflict at a two-lane ring.

The reference headways are weighted site means from [FHWA-SA-15-070, tables 10–12](https://highways.fhwa.dot.gov/sites/fhwa.dot.gov/files/2022-06/fhwasa15070_0.pdf#page=42).

| Entry | Circulating lanes | Critical headway |
|---|---:|---:|
| Single lane | 1 | 4.7 s |
| Single lane | 2 | 5.2 s |
| Left of two | 2 | 5.5 s |
| Right of two | 2 | 4.9 s |

In the game a driver's preferred following gap also affects the accepted headway. For every additional second of following gap above 1.35 s, the critical headway rises by 1.3 s. The same adjustment applies in reverse below 1.35 s. This coupling is a modelling choice. Headway observations alone do not establish entry capacity, which also depends on queues, downstream space and the simulated acceleration of following vehicles.

## Paired departures at Roosevelt Road

To isolate the effect of the four-second head start, set **Main share** to 60% at J3275, then choose **Statistics → Compare plans → Pin current plan**. Give B a four-second head start. Clear **Include walking and scheduled transit** and run the comparison. **Use previous layout** would compare the last two edits, since selecting B first applies the default head start.

Both columns of each pair below use a 60% main share. The first uses simultaneous starts, the second a four-second head start for B. Queue times are in vehicle-minutes. The last column includes all incoming roads. Each seed has its own departure list, shared between the plans.

| Seed | Eastbound | Westbound | All approaches |
| --- | ---: | ---: | ---: |
| 1729 | 78.5 → 10.2 | 131.8 → 194.0 | 234.7 → 227.2 |
| 1730 | 124.7 → 25.0 | 128.2 → 212.7 | 266.8 → 252.3 |
| 1731 | 139.8 → 14.8 | 147.5 → 211.7 | 293.5 → 236.7 |

For each seed, westbound waiting increased and total waiting at the junction decreased. Unlike the [live replay](#roosevelt-road-replay), the [paired trials](comparison.md) start with empty roads five minutes before the observation period. The same requests can take different routes, so the numbers reaching the signal can differ.

The following commands compare each variant to the same original plan. The figures in each pair above are the results for the edited plan from the first and second commands respectively.

```sh
node --experimental-strip-types scripts/green-plans.mjs 1729 1730 1731
HEAD_START=4 node --experimental-strip-types scripts/green-plans.mjs 1729 1730 1731
```

## Lane connections

At each junction, [connections](../src/junctions/connections.ts) are compiled after one-way restrictions and turn bans. Each row is a bit mask of receiving lanes for one incoming lane, numbered from the driver's left. Only overrides are saved, by junction and pair of road IDs. The signed edge IDs used during simulation distinguish directions. When a road is split, the rules at its far end move to the new section ID. New lanes use automatic assignments. If every selected destination in a row disappears during a width change, the automatic assignment is used for that row. An explicitly empty row stays closed.

On a straight continuation, lane order is retained. A ramp normally uses the lanes on its side of the road. A lane that continues beyond the fork can serve both destinations. If the main road narrows at the fork, up to one approach lane per ramp lane becomes exit-only. The initial assignment is a geometric assumption. Lane markings in the real city may differ.

In [route search](../src/core/search.ts), a movement with no connections is omitted. On a section shorter than 50 m the usual 15 m entry and 35 m exit margins leave no room to change lanes. Each lane of such a section has a separate search state. Longer sections retain one state per direction to limit the cost of citywide searches. A route across a longer section can still require a lane change that proves difficult in traffic.

The [lane plan](../src/junctions/lane-plan.ts) traces usable lanes backwards along the planned route. The planning distance beyond the next junction is the distance travelled at the speed limit over 12 seconds plus five headways, with short sections included until there is room to change lanes. This is a game approximation of [strategic and cooperative lane changing in SUMO](https://sumo.dlr.de/2014/Presentation_LC2013_JakobErdmann.pdf). Gap and braking checks still apply. A slow driver can make room for a neighbour who has waited at least two seconds. Near the stop line, a driver without a usable connection searches again from the actual lane. If the destination is unreachable from there, a stopped driver can still accept a late gap. The ordinary standstill limit applies.

Run `node --experimental-strip-types scripts/lane-study.mjs` for a 30-minute replay from 07:15 in Beijing · Inner city with seed 7331 and crashes disabled. On approach 2411 at junction 2463, 161 vehicles entered ramp 2468 from lane 1 and three took detours. No vehicle entered the ramp from lanes 2 or 3. Since route choices affect later arrivals, this run tests lane use and does not isolate a change in capacity.

## Lane observations

Under **Lane connections**, the queue is a live count of vehicles below 1.4 m/s on each incoming lane. The other columns cover the last complete simulation minute. **Crossed** counts vehicles entering the next road section through the junction. Trips ending on the approach are excluded. **Changes** counts lane changes out of the lane to follow the route or avoid an obstruction. **Missed** counts detours after drivers missed their planned movement. A driver who waits for a late gap without taking a detour is excluded. For example, a driver who misses a turn towards arm C and continues into lane 2 of arm B contributes one miss towards C and one crossing into B2.

The two waiting time estimates are based on ten-second readings while the approach has permission to proceed under the signal. Each qualifying vehicle contributes ten vehicle-seconds. Short waits can fall between readings. A driver is counted in **Merge wait** when yielding, waiting for a conflicting movement or waiting for receiving space at a ramp entry to an expressway or a lane reduction. **Through behind turn** counts slow through drivers held behind a turning or exiting vehicle in the same lane. The chain of recorded blockers has to extend back to each driver counted. These readings describe observed queues and cannot predict how much time would be saved by a separate turning lane.

In [LaneStats](../src/junctions/lane-stats.ts), the open minute is stored by approach. Only observed events need space. At the minute boundary, rows of five integers are sent to the display in a [worker frame](../src/runtime/frames.ts). They identify the incoming road direction and lane, outgoing direction, receiving lane or event type, and count. Both minutes are included in a save. If the lane count, permitted exits or connections change, observations for that approach resume after its first complete minute under the new layout.
