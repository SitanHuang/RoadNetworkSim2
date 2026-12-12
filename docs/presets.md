# Geographic maps

Open **City files → Geographic maps**. Both the starter network and the terrain-only map for each region are available offline. The original Beijing import is still available in the list of example cities.

| Region | Centre (latitude, longitude) | Width | Starter transport problem |
|---|---|---:|---|
| San Francisco | 37.775, −122.442 | 14.5 km | Route trips between the western districts, downtown and two bay crossings without sending them up the steepest hills. |
| Las Vegas | 36.124, −115.170 | 15 km | Separate airport and convention traffic from the resort corridor. Connect the east and west sides of I-15. |
| Beijing · Capital | 39.940, 116.390 | 14.8 km | Give commuters an alternative to the Second Ring Road while keeping the centre and Olympic Green accessible. |

These are sketches of selected corridors, with approximate street alignments and simplified crossings. The district boundaries, capacities and gateway flows are scenario settings. They do not represent survey data. Use **Terrain only** for tracing a real street network against a local reference image.

## Data preparation

All three regions were downloaded with the World importer at source zoom 13. A 352 × 352 grid is included for each city. In each output cell the majority surface is used, with ties assigned to water. Elevations for that surface are averaged, rounded to quarter metres and delta encoded. The cell widths are approximately 41–43 m. The [terrain notes](terrain.md) describe the original filtering, projection, shoreline approximation and limitations.

To rebuild the packaged layers, download the three regions at the coordinates and widths above, then export each city without rescaling its terrain. Run the following command from the repository root.

```sh
node --experimental-strip-types scripts/presets.mjs sf.json vegas.json capital.json
```

## Credits

Elevations are from [Mapzen Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/). The source headers identify USGS NED Topobathy for San Francisco, USGS NED 1/3 arc-second for Las Vegas, and USGS SRTM and GMTED2010 for Beijing. See [Mapzen's data sources](https://github.com/tilezen/joerd/blob/master/docs/data-sources.md) and [attribution notes](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). These are modified elevations. No endorsement by USGS is implied.

**Source: EC JRC/Google.** The water masks are derived from the [Global Surface Water occurrence layer, 1984–2024](https://global-surface-water.appspot.com/download), made available under the [JRC open access policy](https://global-surface-water.appspot.com/faq). Jean-François Pekel, Andrew Cottam, Noel Gorelick and Alan S. Belward. [High-resolution mapping of global surface water and its long-term changes](https://doi.org/10.1038/nature20584). Nature 540, 418–422 (2016).
