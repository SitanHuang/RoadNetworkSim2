# Engineering

## Distribution

The game is built from TypeScript as one [HTML file](../index.html). The source of the worker is bundled first and embedded as a string in the main bundle. Both builds target ES2022. The CSS, JavaScript, original Beijing layout, terrain rasters and three Chicago checkpoints are written into the HTML. The checkpoints are embedded as Base64 text in inert script elements. On selection, the browser’s built-in gzip decoder is used to recover the saved game. A browser can therefore open a copy from a local drive with the network disabled. No service worker installation or web server is involved.

The two allowed network paths in [the content security policy](../src/index.html) are for a user-initiated terrain import. The imported raster and a tracing image are part of a save. No tile requests are needed to reopen it.

## Modules

| Directory | Responsibilities |
| --- | --- |
| [core](../src/core/) | Street topology, turn graph, route search, land access, trip generation, driving, incidents and minute samples |
| [city](../src/city/) | Scenario creation, imports, user edits, [building design](buildings.md), development, access and construction accounts |
| [land](../src/land/) | [Cumulative access](land-access.md), [site suitability, competition and survey history](land.md) |
| [economy](../src/economy/) | [Regional orders](enterprise.md), delivery records and [workplace output](output.md) |
| [freight](../src/freight/) | Terminal siting, [rail and dock departures](freight-dispatch.md) and vehicle positions |
| [settlement](../src/settlement/) | [Automatic streets](settlement.md), station sites, frontage and building setbacks |
| [residents](../src/residents/) | [Recurring trips](residents.md), destination changes and individual histories |
| [inherited](../src/inherited/) | [Seeded town layouts](inherited.md), local terrain and initial development |
| [history](../src/history/) | [City plans](history.md), comparison, branches and animated SVG export |
| [districts](../src/districts/) | [District boundaries](districts.md), zone membership, services and journey totals |
| [junctions](../src/junctions/) | Approach rules, roundabout geometry, gap acceptance and junction editing |
| [mobility](../src/mobility/) | [Local mode choice](mobility.md), zone parking reservations and hourly decision counts |
| [transit](../src/transit/) | Service patterns, trip choice, boarding, transfers, parking and transit inspection |
| [walk](../src/walk/) | Pedestrian graph, route costs, direct walking trips and footpath editing |
| [region](../src/region/) | [Outside markets](region.md), link assignment, seat inventory and demand reports |
| [events](../src/events/) | Venue calendar, recurring bookings and forecasts |
| [terrain](../src/terrain/) and [presets](../src/presets/) | Georeferencing, terrain samples, water crossings, profiles and bundled maps |
| [experiment](../src/experiment/) | Matched trip generation, endpoint mapping, paired travel times, [line service comparisons](comparison.md) and comparison controls |
| [runtime](../src/runtime/) | Worker protocol, time accumulation, display frames and snapshots |
| [ui](../src/ui/) | Camera, drafting, hit testing, rendering, statistics, dialogs and local storage |

In Node, pass a `City` to `new Simulation(city)`. The editor, HTML generation and canvas code stay outside the simulation step. Feature-specific presentation modules are kept beside their model modules, and only the presentation side imports browser controls.

## Coordinates and identity

World coordinates are in metres, with positive x east and positive y south. Time is in seconds after midnight at the start of day one. Posted limits are in km/h and internal speeds are in m/s. Each lane queue is ordered front to back, with lane zero nearest the median. Distance on a directed edge increases in the direction of travel.

One centreline is stored per road section. Its positive ID denotes travel from a to b and the negative ID denotes the opposite direction. Negative `source` and `destination` values denote gateways or sampled regional zones. `origin` and `target` are junction IDs, with −1 when local access is missing. A road is split at a surface crossing. An overpass is joined at its endpoints. The rendering of a taper is derived from the alignment and the adjacent lane geometry.

The entry queue, driving rules and simulation clock have separate responsibilities. [Admission](../src/core/admission.ts) keeps a driver and a tentative route with each waiting request. The receiving lane and room for insertion are evaluated at every attempt. [Vehicle motion](../src/core/motion.ts) combines the leader, controls and downstream space into a constraint for [car following](../src/core/driving.ts). [Simulation](../src/core/simulation.ts) owns the sequence of updates and changes lane membership at the end of each movement. Cars transferred to another edge are skipped there until the next tick.

Search state includes the incoming edge so the cost and legality of a turn can depend on the approach. The [routing table](../src/core/route-table.ts) stores the permitted turns and their costs in contiguous arrays. A decrease-key heap and typed arrays are reused across searches. For graphs with at least 750 directed edges, up to eight landmark distance tables are built on the first search. Since turn costs and free travel times are included in those tables, discretionary delay and perception factors must leave the lower bound admissible. A route is copied before a driver begins consuming it. The graph cache is cleared when traffic costs or restrictions change. A driver waiting for space to enter retains a plan for 30–90 s across ordinary traffic samples. Plans are discarded on layout changes, hourly policy updates and new incidents along the planned route. The remaining plans are saved alongside the pending trips.

## Walking search

In [WalkNetwork](../src/walk/network.ts), sidewalks, crossings and footpaths are connected on first use. The temporary neighbour lists are then packed into [WalkSearch](../src/walk/search.ts) and released. Link order is preserved so equal-cost routes are explored in the same order. Travel lengths, coordinates and costs use double precision.

Point-to-point searches use A* with a straight-line estimate. The early exit allows for a rounding difference between that estimate and the sum of the link lengths. The budget still applies to the path cost. For a catchment, a reverse search is seeded with all entrances and the distances are retained separately so later queries can reuse the heap.

See the [performance measurements](performance.md) and the [optional CUDA backend study](cuda-backend.md) for the tradeoffs between browser and native simulation.

## Live road edits

When a road is drawn, the local tangents at the two ends are checked in drawing order. The [corridor rule](../src/city/road-corridors.ts) is used to choose the straightest compatible section of the same class. For an unnamed extension the cosine of the deflection must exceed 0.75. The wider bend allowance for editing an existing expressway does not apply when assigning a new name. Only the new sections are named. Generated names share a group across extensions so that a language change keeps them together.

After a road edit, directed edges and junction rules are rebuilt. Grade profiles can be reused when the terrain, road level and centreline are unchanged. Directional travel times also depend on the speed limit. For [lot placement](../src/core/frontage.ts), the [affected cells](../src/core/layout-changes.ts) include both the old and new footprints of edited roads and zones. A street frontage takes precedence over a free-standing zone. Within either group, the lowest zone ID wins a tie, so an unrelated edit cannot change the result through spatial index traversal order.

The first simulation frame after an edit includes a new accessibility survey. If a report is opened before that frame arrives, the survey is computed locally. Station transfer and parking paths are computed on first use.

Run `node --experimental-strip-types scripts/edit-benchmark.mjs` to measure synchronous edits on a Chicago street. For each property, the median and range are reported over six changes after two warm-up changes. Worker processing and map redraws are excluded.

A [road corridor](../src/city/road-corridors.ts) is stored in `City.corridors` with a name and optional defaults for speed, lanes and access. Each member carries a `Road.corridor` ID. Both fields are optional so older saves retain their layouts. The effective values are stored on each road at edit time, so no lookup is needed during simulation. A local exception is a value that differs from a defined default. For access, `null` means unrestricted and an absent default means the rules may vary. Before a default changes, exceptions are determined separately for each field on existing members.

The [draft](../src/ui/roads/road-draft.ts) holds a set of section IDs. The physical alignment is traced from both ends of the selected road along continuations of the same class, regardless of closures or turn restrictions. Travel times are calculated separately from the current directed graph. In `corridorPaths`, each selected directed edge open to cars is visited once. Paths are split at ambiguous merges and forks, and remaining cycles are traversed from an arbitrary member. The draft is applied in one `Game.edit` call, so construction costs, graph updates and undo cover the selection together.

In [splitRoad](../src/core/network.ts), the distance from either end is measured along the stored polyline. Both pieces keep their direction, name and access rules. The first retains its ID. The second is inserted immediately after it so ties in automatic priority are resolved in the same order at the far junction. Turn bans and approach rules there are moved to the second ID. Street frontage is divided without a gap because the new node has no cross street.

During [relocation](../src/core/relocation.ts), a car on an unchanged connection retains its fraction of the length. On a split or its reversal, the old position is projected onto the new geometry. A second point along the alignment distinguishes roads that meet at an endpoint. The same mapping is used for incidents and the driveways of pending trips and transit riders. A new reservation is made for a committed crossing when the junction and receiving lane survive the edit.

If a lane is removed, drivers on it are admitted to another lane at the same distance when there is space ahead and behind. Until then they wait off the roadway in `Simulation.displaced`. The same driver, trip clock and accumulated distance are retained across saves. The usual ten-minute standstill limit applies unless an incident is blocking the direction. The waiting count is shown separately from departures in the network panel and included in the waiting history. This is an approximation of an instantaneous construction edit. A physical work zone is not modelled.

## Ownership and time

The active city is advanced in a dedicated worker. The display has a separate Game for inspection and local editing. A tick advances traffic by 0.4 s regardless of frame rate. Whole ticks are requested from elapsed foreground time and the selected speed. Work is yielded between batches after about 25 ms. At most one second of foreground time is carried over at the selected speed. Browser throttling and a busy CPU can therefore reduce the achieved time multiplier.

Vehicle updates are sent in a transferable Float64Array. Every frame contains all vehicle positions. An initial load starts with the same saved routes on both sides. Complete trip records cross the worker boundary on entry, route changes, new offers to leave a driveway gap and full resets. The time of the last offer is included in the next frame even if the driver has already released the gap. The buffer has 12.5% spare capacity when allocated, with a typed view limited to the occupied rows. For unchanged routes, the remaining path length identifies how much of the previous path to drop. At each frame boundary, link measurements, history and growth are included if the corresponding 10 s, 60 s or 300 s interval has elapsed. The authoritative lane order, random streams and unreported counters belong to the worker. A save is requested there, since the projected display alone cannot resume a run.

Camera position and transient selections live outside the simulation. In [View](../src/ui/view.ts), a release displacement is integrated with exponential decay and applied to both the camera and any outstanding drag target. Applying it to the camera alone would cause a reversal as the remaining drag is interpolated. A new drag, wheel zoom or centre command cancels the glide.

The [map renderer](../src/ui/map.ts) composes the layers in [ui/map](../src/ui/map/). The base map is cached on a separate canvas with 20% extra space on each side. A CSS transform moves this surface beneath the vehicles, selection and guides. During a pan or zoom the cached image is transformed until it no longer covers the viewport, the detail level changes or a layer needs refreshing. On large networks, labels and fine lot detail are deferred while the camera moves. After 90 ms without movement the base is redrawn at screen resolution. For detailed views the same lane geometry is used to draw and select a car. WebGL2 point sprites are used at lower magnification when hardware acceleration is available. Canvas is used for close views, for recognised software renderers and when WebGL2 is unavailable. A per-road vehicle index is shared between drawing and hit testing and rebuilt on demand once per simulation tick. At regional zoom, stopped vehicles are grouped by direction and along-road position.

In **By scale**, a [sample of moving vehicles](../src/ui/map/movement.ts) is drawn over the network below 0.2 pixels per metre. Each vehicle ID is hashed to a fixed rank so the same vehicles remain visible as the camera moves. At 0.05 pixels per metre, about 10% of the vehicles moving on expressways and ramps and 2.25% on avenues are drawn. Queue measurements, route choices and the simulation tick are independent of this sample. At this scale a click selects the road. Zoom in to inspect individual vehicles.

## Demand time and observation periods

The time selected under **Demand time** is stored in `policy.demandMinute` as minutes from midnight. When present, it is used for the daily profiles of new local and gateway trips. Changing the demand time leaves the city clock and existing departure timestamps unchanged. Travel times can still change as queues grow or clear. Calendar allocations, event waves, service timetables, growth and hourly road restrictions follow simulation time. In paired comparisons the value is captured when the reference plan is pinned.

[Zone history](../src/core/district-trips.ts) is collected in the worker. The entries for each nonempty minute are sorted pairs of a numeric key and a count. The key combines the signed endpoint ID, the mode and the direction. Keep mode positions stable in saved data. Both the completed minutes and pending counts are saved. On an ordinary frame only new minute records are sent. A full refresh after an edit replaces the visible history. For a selected zone or gateway, [active journeys](../src/city/active-journeys.ts) are counted in the worker so that the passenger lists can remain there. Changing the selection while paused requests a frame with no simulation steps.

[Transit activity](../src/transit/model.ts) is retained for 36 five-minute intervals. Waiting passengers are counted by their next line at the start of the interval. Boardings and denied boardings are added to the mode of the vehicle at each stop. A transfer can therefore contribute to two modes. Older saves lack these counts by mode, so their combined intervals are included only in the network chart. Per-line reporting periods are calculated separately from [cumulative observations](../src/transit/activity.ts).

[Road entry](../src/core/entry-history.ts) is measured at each admission pass. Outcomes are grouped by journey origin and requested direction in the minute of the decision. [Queue changes](../src/core/entry-queues.ts) are stored as signed differences within each closed minute. A queue of constant length needs one record per minute. Each difference contributes its value times the seconds left in the minute to the waiting total. Changes at the same time are applied together before measuring a peak. The open minute is saved with its original two-second readings so it can be resumed between passes. Closed minutes are sent to the display with the other history updates.

After a section is split, observations through the last closed minute are treated as belonging to a former direction. Earlier requests in the open minute are marked separately. Both remain in zone and city totals. After undo, the next available identifier is kept at least as high as it was before undo so that an unrelated object cannot inherit trips from the discarded layout.

[Road history](../src/city/road-history.ts) is recorded once a minute during preparation and from incoming frames during play. Each time the worker completes a minute, a frame is sent before the next minute starts. This keeps the exit count and all six ten-second measurements together even during fast forward. The rings are kept on the display side. On save, the packed history is attached to the worker snapshot. It is restored before new observations are recorded. Per direction, one ring holds 181 minute samples and another holds 96 quarter-hour sums. Storage is allocated on first use. The extra minute is needed to subtract the oldest sample as the three-hour map average advances. Results for visible roads are cached until a new sample, period change or graph revision. If either endpoint changes, old measurements for that direction are discarded.

[Queue observations](road-statistics.md#queue-frequency) are kept separately from the minute and quarter-hour means. A compact row per occupied direction contains a signed road ID, a weighted speed, the number of readings and vehicle observations, and counts for each nonzero constraint. In the first ten minutes of the 18:30 save at `8e3811d`, about 26 kB per minute were needed for these rows. The open minute is restored with the simulation state. Completed minutes are restored with the road history.

[Vehicle class counts](../src/core/road-mix.ts) are collected at both kinds of road exit. Only exceptions to private car are stored, and private cars are recovered by subtraction from the exit count for the same period. The pending counts are saved with the open minute. For older saves those exits are unclassified. The sorted arrays for completed minutes are limited to a day or 32 MiB. If the memory limit is reached, the oldest arrays are dropped and the reported period is shortened. See [road statistics](road-statistics.md) for the units and averaging rules.

[Road demand](../src/core/road-demand.ts) is recorded at the same exit as the vehicle class. One row per exit preserves the association between origin, destination, purpose and mode. Scheduled buses and trips from paired trials are excluded. Each row contains the signed section ID, origin and destination IDs and an index into a table of purpose and vehicle class pairs for the minute. Negative endpoint IDs denote external gateways. A minute occupies eight bytes per exit unless a value needs more than 16 signed bits, in which case the entire minute uses 16 bytes per exit.

At the minute boundary, rows sorted by signed section ID are sent to the display with the other road measurements. In the [display history](../src/city/demand-history.ts), the first row for a direction is found by binary search in each retained minute. Reports are cached until the next sample. Up to 1,440 minutes and 32 MiB of row arrays are retained. The tables, cached reports and encoded archive are separate allocations. In the archive, section IDs are stored as differences and repeated endpoint IDs as indices into a dictionary for that minute. Completed minutes are encoded once and reused across saves. The unfinished minute is saved with the simulation. See [performance measurements](performance.md#road-demand-history) for the cost of a simulated hour.

## Edits and persistence

An edit is applied to a candidate layout. It can be rejected for geometric or budget reasons before the new layout is installed. The terrain and regional trip tables are shared across unrelated edits and must be replaced on write. Up to 60 edits can be undone, including changes to names and service colours. Undo applies a layout to the current simulation time, so intervening trips remain part of the history.

Names and service colours can be changed through `Game.metadata`. These operations are undoable and the worker receives the changed fields without rebuilding the graph or clearing the trip choice sample.

The [match records](../src/events/visits.ts) contain one home zone and return plan per spectator still at the venue. The departure count for each two-second admission interval is a binomial draw. Runs of failures are skipped with geometric draws, then each traveller is drawn uniformly and removed by swapping in the last record. The work per interval depends on the number leaving. Pending visitors are retained in saves. Only [counts by arrival mode and current activity](../src/city/active-journeys.ts) are sent to the display with the minute history. A passenger on a driving leg is counted through the passenger record, since the corresponding road vehicle represents the same journey.

Each layout revision is sent to the worker. Frames for older revisions are discarded. Affected vehicles and pending driveway positions are matched to the edited geometry. If a legal route is unavailable, the trip is recorded as unserved. After a topology change the first frame is a full vehicle update.

The [simulation state](../src/runtime/archive.ts) is serialized in the worker at every fleet size. The camera, plan history, tracing image, road history and baseline are attached to the JSON in a [gzip stream](../src/runtime/save-file.ts). The byte count in City files is the compressed payload size. Database indexes and other browser overhead are excluded. On export, these attachments are merged into the portable JSON format. Old uncompressed records and earlier worker archives are still readable.

In IndexedDB, each revision has a unique key in both `cities` (payload) and `index` (metadata). A separate city ID is retained across renames. Local keys are omitted from portable files so imports can be played independently. The [revision policy](../src/ui/saves/catalog.ts) is applied in one read-write transaction. The previous autosave is retained if named, marked as a checkpoint or replaced during a restore. Up to six timed checkpoints are kept per city. On a conflicting write from another tab, a new city ID is assigned and both versions are kept. A failed transaction leaves the last committed payload and its index entry intact. New saves are then kept in memory for export until the tab closes.

Browser storage depends on the browser profile and can also depend on the path to the HTML file. Even with persistent storage granted, clearing site data can remove local saves. Use a JSON export for an independent backup.

## Verification

Use Node 22.23 or a compatible release with type stripping. Install the locked development tools with `npm ci`, then run `npm test` and `npm run build`. Publish the generated HTML with the source revision used to build it. The TypeScript modules are tested directly before the playable HTML file is bundled.

Browser tests are optional development tools. Set `PLAYWRIGHT_MODULE` to an installed Playwright entry point and `CHROME` to the browser executable when they are outside the default installation. No browser automation package is included with the game.

| Command | Evidence |
| --- | --- |
| `node scripts/continuity-play.mjs` | Extend a street and start a new name, then check each mode in Northmoor and hide transit in City history. |
| `node scripts/departure-play.mjs` | Change the release pattern at Soldier Field, run past the final whistle and check the link to the latest queue measurements. |
| `node scripts/entry-play.mjs save.json` | Check the 22:30 save from `chicago-match.mjs` in an offline browser. Follow an origin to a requested road and back in both themes. |
| `node scripts/mobility-play.mjs` | Offline car availability, parking controls, maps, snapshots and travel statistics in both themes. |
| `node scripts/playtest.mjs` | Offline editing, selection, events, disruptions, charts, comparisons, sample cities and reload. Screenshots are written to `SCREENSHOTS` or /tmp. |
| `node scripts/density-play.mjs` | Zone overrides, capacity, the land use legend and dark mode |
| `node scripts/district-play.mjs` | District boundaries, links to transport services, history and undo |
| `node scripts/headway-play.mjs` | Beijing Line 2, warm-up, transit results and changes to the comparison settings |
| `node scripts/inspections.mjs` | Held demand, rolling map periods, road and zone mode tables, right-click navigation and persistence |
| `node scripts/urban-play.mjs` | Preparation of both urban starters, zone capacity edits, undo, map overlays and corridor measurements |
| `node scripts/reporting.mjs` | Chicago line totals, time periods, passenger maps, mode shares and map controls at 1366 × 768 |
| `node scripts/wiki.mjs` | Search, article navigation, small-window layout and station construction from the offline instructions |
| `node scripts/pointer.mjs` | Anchor and rendered pointer position after wheel zoom and dragging at three device scale factors, plus a 60-frame check for reversal after release |
| `node --experimental-strip-types scripts/access-walks.mjs beijing-inner 30 7331` | Compare proposed and chosen station walks by distance and first mode |
| `node scripts/station-play.mjs` | Station access, a disconnected proposal and a seven-entrance gain after a footbridge edit in Beijing |
| `node scripts/timeline-play.mjs` | Chicago quarter-hour map, ranking, peak selection, keyboard and dark theme |
| `node scripts/themes.mjs` | Button and input contrast in both themes, including active and hovered transit controls |
| `node scripts/chicago-play.mjs` | Offline Chicago startup, transfers, line choices and loads, map visibility, service colour edits and reload |
| `STADIUM=1 node scripts/chicago-play.mjs` | Run the stadium checkpoint to 21:30, inspect the waiting vehicles and open the busiest requested exit |
| `node --experimental-strip-types scripts/chicago-match.mjs --early` | Start the shuttle at noon and compare observed attendance and evening access with a late opening |
| `node --experimental-strip-types scripts/chicago-match.mjs --departures` | Compare three match departure patterns to 23:45 with the same attendance forecast |
| `node --experimental-strip-types scripts/chicago-match.mjs [save.json]` | Replay stadium departures, verify the entry history against the live queue and optionally save the original plan at 22:30 |
| `node --experimental-strip-types scripts/inspect-walk.mjs` | Pedestrian inspection and tracking |
| `node --experimental-strip-types scripts/soak.mjs` | A day of lane occupancy checks and an independent 72 s replay from each hourly save |
| `node --experimental-strip-types scripts/soak.mjs 0.25 rush` | The same checks for 15 minutes from Chicago’s rush hour checkpoint. Use `noon` or `match` for the other starting times. Arrivals and failures by cause are counted from the selected checkpoint. |
| `node scripts/recovery.mjs` | Unreadable saves, blocked storage and repeated saves over an accelerated hour |
| `node --experimental-strip-types scripts/benchmark.mjs 108 600 2.1 /tmp/grid.json` | Synthetic city, step duration distribution, search costs, population and heap use |
| `node --experimental-strip-types scripts/chicago-day.mjs 24 7331` | [Chicago traffic and passenger counts](chicago-day.md) at 15-minute intervals |
| `node --experimental-strip-types scripts/queue-trace.mjs` | Generate a Beijing queue spanning three sections, open the saved game offline and follow the linked vehicles to a signal |
| `node scripts/lane-play.mjs` | Edit lane connections and check the resulting movements in the junction inspector |
| `node scripts/route-play.mjs` | Compare a drive with a metro transfer in Beijing, locate the interchange and reverse the trip |
| `node scripts/road-edit-play.mjs` | Save a stretch in Linton, edit both Beijing ring carriageways and check local exceptions, undo and reload |
| `node scripts/inner-play.mjs` | Load Beijing · Inner city offline, switch traffic detail and inspect origins on the metro loop |
| `node --experimental-strip-types scripts/beijing-inner.mjs 150 7331` | Reproduce the [morning run](beijing.md#morning-run) and report driveway losses and ring traffic |
| `node scripts/navigation.mjs '' index.html 1.5 2.5` | Zoom to district scale, drag and zoom out in Inspect and Transit. Omit the final argument to reach street scale. |
| `node scripts/frames.mjs /tmp/grid.json` | Stationary and zooming frame intervals with a live worker |

For a visual review, compare the same junction at street, district and city scales. Check approaching vehicles against the stop bars, ramp joins, bridge occlusion and the location of queues. Inspect a moving car and compare the remaining path with the turn rules. At a station, compare the onboard count with the alighting distribution. Try both themes at laptop resolution. Reopen the last save with the network disabled before a release.
