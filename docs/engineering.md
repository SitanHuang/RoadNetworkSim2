# Engineering

## Distribution

The game is built from TypeScript as one [HTML file](../index.html). The source of the worker is bundled first and embedded as a string in the main bundle. Both builds target ES2022. The CSS, JavaScript, original Beijing layout and three compressed terrain rasters are written into the HTML. A browser can therefore open a copy from a local drive with the network disabled. No service worker installation or web server is involved.

The two allowed network paths in [the content security policy](../src/index.html) are for a user-initiated terrain import. The imported raster and a tracing image are part of a save. No tile requests are needed to reopen it.

## Modules

| Directory | Responsibilities |
| --- | --- |
| [core](../src/core/) | Street topology, turn graph, route search, land access, trip generation, driving, incidents and minute samples |
| [city](../src/city/) | Scenario creation, imports, user edits, development, access and construction accounts |
| [junctions](../src/junctions/) | Approach rules, roundabout geometry, gap acceptance and junction editing |
| [transit](../src/transit/) | Service patterns, trip choice, boarding, transfers, parking and transit inspection |
| [walk](../src/walk/) | Pedestrian graph, route costs, direct walking trips and footpath editing |
| [events](../src/events/) | Venue calendar, recurring bookings and forecasts |
| [terrain](../src/terrain/) and [presets](../src/presets/) | Georeferencing, terrain samples, water crossings, profiles and bundled maps |
| [experiment](../src/experiment/) | Matched trip generation, endpoint mapping, paired travel times and comparison controls |
| [runtime](../src/runtime/) | Worker protocol, time accumulation, display frames and snapshots |
| [ui](../src/ui/) | Camera, drafting, hit testing, rendering, statistics, dialogs and local storage |

In Node, pass a `City` to `new Simulation(city)`. The editor, HTML generation and canvas code stay outside the simulation step. Feature-specific presentation modules are kept beside their model modules, and only the presentation side imports browser controls.

## Coordinates and identity

World coordinates are in metres, with positive x east and positive y south. Time is in seconds after midnight at the start of day one. Posted limits are in km/h and internal speeds are in m/s. Each lane queue is ordered front to back, with lane zero nearest the median. Distance on a directed edge increases in the direction of travel.

One centreline is stored per road section. Its positive ID denotes travel from a to b and the negative ID denotes the opposite direction. Negative `source` and `destination` values denote gateways or sampled regional zones. `origin` and `target` are junction IDs, with −1 when local access is missing. A road is split at a surface crossing. An overpass is joined at its endpoints. The rendering of a taper is derived from the alignment and the adjacent lane geometry.

Search state includes the incoming edge so the cost and legality of a turn can depend on the approach. A decrease-key heap and typed arrays are reused across searches. For graphs with at least 750 directed edges, up to eight landmark distance tables are built on the first search. Since turn costs and free travel times are included in those tables, discretionary delay and perception factors must leave the lower bound admissible. A route is copied before a driver begins consuming it. The graph cache is cleared when traffic costs or restrictions change. A driver waiting for space to enter retains a plan for 30–90 s across ordinary traffic samples. Plans are discarded on layout changes, hourly policy updates and new incidents along the planned route. The remaining plans are saved alongside the pending trips.

## Ownership and time

The active city is advanced in a dedicated worker. The display has a separate Game for inspection and local editing. A tick advances traffic by 0.4 s regardless of frame rate. Whole ticks are requested from elapsed foreground time and the selected speed. Work is yielded between batches after about 25 ms. At most one second of foreground time is carried over at the selected speed. Browser throttling and a busy CPU can therefore reduce the achieved time multiplier.

Vehicle updates are sent in a transferable Float64Array. Complete trip records cross the worker boundary on entry, route changes and full resets. Otherwise the remaining path length identifies how much of the previous path to drop. At each frame boundary, link measurements, history and growth are included if the corresponding 10 s, 60 s or 300 s interval has elapsed. The authoritative lane order, random streams and unreported counters belong to the worker. A save is requested there, since the projected display alone cannot resume a run.

Camera position and transient selections live outside the simulation. The base map is cached beyond the viewport and transformed during navigation. For detailed views the same lane geometry is used to draw and select a car. WebGL2 point sprites are used at lower magnification and for large fleets. A canvas path is available without WebGL2. At regional zoom, stopped vehicles are grouped by direction and along-road position. Changing scale changes the display without removing agents.

## Edits and persistence

An edit is applied to a candidate layout. It can be rejected for geometric or budget reasons before the new layout is installed. The terrain and regional trip tables are shared across unrelated edits and must be replaced on write. Up to 60 layout revisions are kept. Undo applies a layout to the current simulation time, so intervening trips remain part of the history.

Each layout revision is sent to the worker. Frames for older revisions are discarded. Affected vehicles and pending driveway positions are matched to the edited geometry. If a legal route is unavailable, the trip is recorded as unserved. After a topology change the first frame is a full vehicle update.

City saves include the layout, policy, traffic, demand, service runs, walkers, active disruptions, clock and random state. The file wrapper adds the camera. Saved keys in IndexedDB are specific to the browser profile and may depend on the location of the HTML file. The automatic save and named snapshots are separate entries. When persistent storage cannot be used, the session is marked temporary and files can still be exported. A failed automatic restore leaves the original entry available for recovery.

## Verification

Use Node 22.23 or a compatible release with type stripping. Install the locked development tools with `npm ci`, then run `npm test` and `npm run build`. Keep the generated HTML in the same revision as its sources when publishing a playable build. The TypeScript modules are tested directly before the playable HTML file is bundled.

Browser tests are optional development tools. Set `PLAYWRIGHT_MODULE` to an installed Playwright entry point and `CHROME` to the browser executable when they are outside the default installation. No browser automation package is included with the game.

| Command | Evidence |
| --- | --- |
| `node scripts/playtest.mjs` | Offline editing, selection, events, disruptions, charts, comparisons, sample cities and reload. Screenshots are written to `SCREENSHOTS` or /tmp. |
| `node scripts/pointer.mjs` | Anchor and rendered pointer position after wheel zoom and dragging at three device scale factors |
| `node scripts/recovery.mjs` | Unreadable saves, blocked storage and repeated saves over an accelerated hour |
| `node --experimental-strip-types scripts/benchmark.mjs 108 600 2.1 /tmp/grid.json` | Synthetic city, step duration distribution, search costs, population and heap use |
| `node scripts/frames.mjs /tmp/grid.json` | Stationary and zooming frame intervals with a live worker |

For a visual review, compare the same junction at street, district and city scales. Check approaching vehicles against the stop bars, ramp joins, bridge occlusion and the location of queues. Inspect a moving car and compare the remaining path with the turn rules. At a station, compare the onboard count with the alighting distribution. Try both themes at laptop resolution. Reopen the last save with the network disabled before a release.

