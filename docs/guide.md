# Player and developer guide

Open [index.html](../index.html) in a desktop browser. The game, manual, example cities and four terrain maps are included in that file. You can copy it to a laptop and play with the network disabled. Only the optional World terrain download needs an internet connection.

## First session

Click the city name in the top left to open **City files**. Choose **New city…** for the example cities and maps. The current city is saved before you switch.

- Start in **Millbrook** to grow a town. Extend an avenue with **R**, add side streets and press **Z** to show land use and draw zones. In **City**, leave **Develop new roads** on for automatic frontage development.
- Under **City → Street growth**, choose [Autonomous](settlement.md) to let streets grow around new stations. Try **Guided by districts** to keep development within a boundary you draw. Use [City history](history.md) to compare the neighbourhood before and after a station opens.
- Try [Railway city](inherited.md), layout 73. In **Growth → Orders**, choose [Works Yard](freight-dispatch.md) and follow a supplying factory’s truck route. Add a crossing or change truck access and see whether the next order goes by rail or road.
- For a city centre, draw an office polygon and select [Office tower](buildings.md) under **Building**. Add courtyard flats and shops within walking distance. Check [output](output.md) per job and follow a commuter under [Residents](residents.md).
- Press **A** and choose **New district** to group homes, workplaces and stops. Set a [density plan](districts.md) for the area or compare trips across district boundaries.
- Use **Growth** to compare [construction and access](growth.md), [land value and vacancy](land.md). Try **[Beijing · Urban](beijing.md)** for the Second Ring interchanges or **[Chicago · Urban](chicago-urban.md)** for peak congestion near the Loop. In Statistics, compare [inbound and through traffic](journeys.md) with trips within the city.
- In **[Beijing · Inner city](beijing.md#beijing--inner-city)**, follow queues on 西二环 back from the 阜成门桥 exit. Press **U** to inspect the [Line 2 loop](beijing-metro.md) and check transfers at 西直门. Try a [two-minute headway](comparison.md#beijing-line-2) and compare passenger waits with the original service.
- In **Chicago · Friday** at 18:30, open [Traffic → Timeline](road-statistics.md#traffic-timeline). Choose a road from the ranking and compare its peak with the city peak. Switch to **Volume** to check how much traffic got through.
- In **Linton**, press **T** and select a queued approach. Inspect the first vehicle in a lane to see what is holding it. Open [Corridor history](corridor.md) to trace the queue upstream. Pin the current layout in **Statistics → Compare plans**, edit a junction and run the comparison with the same departures.
- In **[Chicago](chicago.md)**, press **U** to pick a service on the map. Look for trips between the western branches that require a transfer downtown and try a crosstown route. Under **Chicago · Friday**, select **20:45 · Match end** to work on the stadium queues near Soldier Field.
- Open **Northmoor** to follow a public transport trip. Press **U** to inspect a line or a train and check where its passengers will get off.
- Choose **Beijing · original** for the imported road layout. The geographic presets for Chicago, Beijing, San Francisco and Las Vegas have separate starter networks and terrain-only versions. Press **I** to align a local reference image.

Press **Space** to pause, **F** to fit the network and **V** to return to selection. Drag with the middle button to pan while drawing. Use the wheel or pinch to zoom at the pointer. Hold **Shift** to constrain an angle or **Alt** to release snapping. Open **Help** to search the game wiki or press **F1** on the map for the current tool or selection. In Help, press **Ctrl+F** to search, use the arrow keys to select a result and press **Enter** to open it. **Esc** clears the search, then closes Help.

## Linked reports

In **Statistics**, click a road in **Queues by period**, then click a junction in the road report. Press **Backspace** once to return to the road and again to reopen **Statistics**. The **Back** button above each report names the previous panel. The map position, filters and place in the list are restored each time.

To compare two districts, open **Districts** and **Shift-click** each name. You can also choose **Float** in the sidebar. Each window has its own reporting period and scroll position. Drag the title bar to move a window or the lower right corner to resize it. Use the crosshair to centre the map. Links in a floating report open another window, so you can keep a line open while inspecting its stops. Use the sidebar to make edits.

Floating reports are also available for zones, roads, junctions, vehicles, pedestrians, residents, passengers and regional markets. Closing a report such as **Statistics** leaves its floating windows on the map. Switching cities closes them.

## Saves

Open **City files** to search by city or snapshot name. Each city has its own list of versions, even if two cities have the same name. Select a version to see the date of the save, the day and time in the simulation, and the population and network counts.

- **Ctrl+S** saves a snapshot. Press **Ctrl+Shift+S** to give it a name first, such as “Before the east bypass”. Snapshots are kept until you remove them.
- An autosave is attempted every 45 seconds outside City files and when the tab is hidden. **Checkpoints** keeps up to six of these saves at the selected interval in real time. Choose **Off** to stop keeping new checkpoints. The latest version is still saved.
- Choose **Open** to resume another city. **Restore** makes an earlier version current and preserves the version it replaces. **Open as copy** starts a separate city with the saved traffic and statistics.
- To test an edit without switching cities, select the reference version and click **Compare plans…**. You can also open **Statistics → Compare plans → Choose saved plans**. Use the [same demand](comparison.md) on two saved layouts or compare a save with the current map.

Browser saves may become inaccessible if you move the HTML file, change profiles or clear site data. **Export JSON** downloads the open city. To download an earlier save, select it and click **Export version**. The terrain, tracing image and trips in progress are included. Before travelling, use **Open file** to try the export offline in the browser you plan to use.

## Development

Node 22.23 was used for development. The locked packages are needed only to work on the source.

```sh
npm ci
npm test
npm run build
```

Source files are under [src](../src/) and regression tests are under [test](../test/). Run `npm run format` before committing. Rebuild the single-file game after source changes. Keep the generated HTML in a separate build commit when several source changes are released together.

## Design and engineering

- [Architecture, simulation time and persistence](engineering.md) and [performance measurements](performance.md)
- [Travel demand, routing, vehicle dynamics and calibration](model.md) and [road statistics](road-statistics.md)
- [Chicago rail services](chicago.md) and [a day of Chicago traffic](chicago-day.md)
- [Growth](growth.md), [event scheduling](calendar.md) and [controlled plan comparisons](comparison.md)
- [Junctions](junctions.md), [walking](walking.md), [public transport](transit.md) and [rail geometry](rail.md)
- [Terrain and water](terrain.md) and [geographic presets and data credits](presets.md)
