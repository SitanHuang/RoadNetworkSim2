# Road Network Sim

Open [index.html](index.html) in a desktop browser. The game, manual, example cities and four terrain maps are included in that file. You can copy it to a laptop and play with the network disabled. Only the optional World terrain download needs an internet connection.

## First session

Click the city name in the top left to open **City files**. A snapshot is saved before you switch cities.

- Start in **Millbrook** to grow a town. Extend an avenue with **R**, add side streets and press **Z** to show land use and assign districts. In **City**, leave **Develop new roads** on for automatic frontage development.
- In **Linton**, press **T** and select a queued approach. Inspect the first vehicle in a lane to see what is holding it. Pin the current layout in **Statistics → Compare plans**, edit a junction and run the comparison with the same departures.
- In **[Chicago](docs/chicago.md)**, press **U** to pick a service on the map. Look for trips between the western branches that require a transfer downtown and try a crosstown route. Under **Chicago · Friday**, select **20:45 · Match end** to work on the stadium queues near Soldier Field.
- Open **Northmoor** to follow a public transport trip. Press **U** to inspect a line or a train and check where its passengers will get off.
- Choose **Beijing · original** for the imported road layout. The geographic presets for Chicago, Beijing, San Francisco and Las Vegas have separate starter networks and terrain-only versions. Press **I** to align a local reference image.

Press **Space** to pause, **F** to fit the network and **V** to return to selection. Drag with the middle button to pan while drawing. Use the wheel or pinch to zoom at the pointer. Hold **Shift** to constrain an angle or **Alt** to release snapping. **Help** includes the construction tutorials, shortcuts and model notes.

## Saves

An autosave is attempted every 45 seconds and when the tab is hidden. **Ctrl+S** creates a named snapshot. Both depend on the browser profile and may be inaccessible if you move the HTML file. Use **City files → Export JSON** for a portable copy, then **Open file** to restore it. The terrain, tracing image and trips in progress are included. Before travelling, open an export offline in the browser you plan to use.

## Development

Node 22.23 was used for development. The locked packages are needed only to work on the source.

```sh
npm ci
npm test
npm run build
```

Source files are under [src](src/) and regression tests are under [test](test/). Run `npm run format` before committing. Rebuild the single-file game after source changes. Keep the generated HTML in a separate build commit when several source changes are released together.

## Design and engineering

- [Architecture, simulation time and persistence](docs/engineering.md) and [performance measurements](docs/performance.md)
- [Travel demand, routing, vehicle dynamics and calibration](docs/model.md) and [road statistics](docs/road-statistics.md)
- [Chicago rail services](docs/chicago.md) and [a day of Chicago traffic](docs/chicago-day.md)
- [Growth](docs/growth.md), [event scheduling](docs/calendar.md) and [controlled plan comparisons](docs/comparison.md)
- [Junctions](docs/junctions.md), [walking](docs/walking.md), [public transport](docs/transit.md) and [rail geometry](docs/rail.md)
- [Terrain and water](docs/terrain.md) and [geographic presets and data credits](docs/presets.md)

