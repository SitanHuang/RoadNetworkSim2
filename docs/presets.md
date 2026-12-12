# Geographic maps

Open **City files → Geographic maps**. Both the starter network and the terrain-only map for each region are available offline. The original Beijing import is still available in the list of example cities.

| Region            | Centre (latitude, longitude) |   Width | Starter transport problem                                                                                                                |
| ----------------- | ---------------------------- | ------: | ---------------------------------------------------------------------------------------------------------------------------------------- |
| San Francisco     | 37.775, −122.442             | 14.5 km | Route trips between the western districts, downtown and two bay crossings without sending them up the steepest hills.                    |
| Las Vegas         | 36.124, −115.170             |   15 km | Separate airport and convention traffic from the resort corridor. Connect the east and west sides of I-15.                               |
| Beijing · Capital | 39.940, 116.390              | 14.8 km | Give commuters an alternative to the Second Ring Road while keeping the centre and Olympic Green accessible.                             |
| Chicago           | 41.888, −87.665              |   20 km | Compare a new river crossing with better transfers to the Loop. Check queues near the expressway ramps before and after a stadium event. |

These are sketches of selected corridors, with approximate street alignments and simplified crossings. The district boundaries, capacities and gateway flows are scenario settings. They do not represent survey data. Use **Terrain only** for tracing a real street network against a local reference image.

## Chicago streets and water

The [2025 US Census Bureau TIGER/Line files](https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.2025.html) for Cook County supply the street centrelines and inland water polygons. Major corridors and selected local streets are included across the region, with a denser grid in the Loop and nearby blocks. Local dead ends are pruned. Neighbouring junctions within 38 m are merged and street geometry is simplified with a 3 m tolerance. The connected grid has 2,803 sections. At river crossings the section between the nearest retained junctions is treated as a bridge.

The Kennedy, Edens, Dan Ryan, Eisenhower and Stevenson expressways and DuSable Lake Shore Drive follow approximate alignments. Connections to the street grid are simplified pairs of one-way ramps. Some station access streets and lakefront links were added by hand. Street directions, lane counts and signal timing are scenario settings. Seven gateways represent trips across the edge of the map, including the approaches from O’Hare and Midway. The airports themselves are outside the region.

The 91 activity districts are schematic areas around neighbourhoods, workplaces, campuses and event venues. Occupancy is scaled for the game. See [Chicago rail services](chicago.md) for the station data, parking costs and examples of transit experiments.

## Data preparation

San Francisco, Las Vegas and Beijing were downloaded with the World importer at source zoom 13. A 352 × 352 grid is included for each city. In each output cell the majority surface is used, with ties assigned to water. Elevations for that surface are averaged, rounded to quarter metres and delta encoded. The cell widths are approximately 41–43 m. The [terrain notes](terrain.md) describe the original filtering, projection, shoreline approximation and limitations.

For Chicago, the World import is retained at source zoom 12 with 703 × 703 cells of about 28.45 m. The satellite mask connected to Lake Michigan is retained. Inland waterways are rasterised from the county polygons so that gaps in the river and dark shadows between towers have less effect on street access.

To rebuild the packaged layers, download the four regions at the coordinates and widths above and export each city without rescaling its terrain. Extract the Cook County [roads](https://www2.census.gov/geo/tiger/TIGER2025/ROADS/tl_2025_17031_roads.zip) and [area water](https://www2.census.gov/geo/tiger/TIGER2025/AREAWATER/tl_2025_17031_areawater.zip) archives into the same directory, here named `cook`. Run these commands from the repository root.

```sh
node --experimental-strip-types scripts/presets.mjs sf.json vegas.json capital.json chicago.json cook
node --experimental-strip-types scripts/chicago-streets.mjs cook
```

## Credits

Elevations are from [Mapzen Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/). The source headers identify USGS NED Topobathy for San Francisco, USGS NED 1/3 arc-second for Las Vegas and Chicago, and USGS SRTM and GMTED2010 for Beijing. See [Mapzen's data sources](https://github.com/tilezen/joerd/blob/master/docs/data-sources.md) and [attribution notes](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). These are modified elevations. No endorsement by USGS is implied.

**Source: EC JRC/Google.** The water masks are derived from the [Global Surface Water occurrence layer, 1984–2024](https://global-surface-water.appspot.com/download), made available under the [JRC open access policy](https://global-surface-water.appspot.com/faq). Jean-François Pekel, Andrew Cottam, Noel Gorelick and Alan S. Belward. [High-resolution mapping of global surface water and its long-term changes](https://doi.org/10.1038/nature20584). Nature 540, 418–422 (2016).
