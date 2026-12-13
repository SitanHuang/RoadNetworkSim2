# Terrain and water

## Region setup

Open Terrain with **G**. Under **World**, enter the WGS 84 coordinates of the centre in decimal degrees. A preset fills the fields when you click **Use coordinates**. Choose a width from 1 to 200 km, pan to the intended centre of the region and click **Download region**.

Only this download requires a connection. The coordinates of the requested tiles are sent to AWS and Google Cloud Storage. A failed request leaves the current terrain in place. To take a city offline, save a snapshot and export the city as JSON. Elevations and water are included in both copies. The browser cache can be cleared without invalidating the exported file.

For a hand-built region, choose **Flat**, or use **Image** to import a height map, a water mask or both. Greyscale PNGs work best. The black and white levels are specified in metres. A mask pixel is water when both its grey value and opacity reach 128 on the 8-bit scale. The two images must have the same dimensions. The aspect ratio is retained when larger images are reduced to 1,024 pixels on the long side.

Use **Align** to set the width and the world coordinates of the northwest corner. East is positive X and south is positive Y. Rescaling the region changes grades since heights are kept in metres. **Edit** changes either the water mask or the height within a polygon. Press Enter to apply and Ctrl+Z to undo. Water and height can be edited separately, so a reservoir can be drawn without losing elevations beneath it.

## Alignment with a reference image

1. Load a north-up image under **Trace**. Calibrate the scale with two landmarks a known distance apart. A long baseline reduces the effect of click error.
2. Open **Terrain → Align** on a geographic map. Click a landmark on the image for which you know the WGS 84 latitude and longitude. Enter both values in decimal degrees, with west and south negative.
3. Choose **Align to point**. Only the terrain is translated. The image, streets and scale stay fixed. **Go to coordinates** centres the view without moving the terrain.
4. Check another landmark away from the first one. A growing mismatch may indicate a scale, orientation or projection difference. A single tie point can only correct translation.

## Bridges

A surface road drawn across water is divided at the banks. Each deck normally extends 4 m onto dry land. A short island can be part of the same span when a separate approach would be too short. A junction beside a bank can serve as the abutment. Streets under the span do not connect to it. Turning on **Overpass** before construction keeps the entire alignment elevated. Changing the shoreline after construction leaves existing road structures unchanged.

## Road tunnels

Select **Tunnel** in Road or press **N**. A tunnel can start and end on surface streets. Its interior passes under roads and water without a junction or automatic bridge. To branch underground, press **H** and end another tunnel on the first one. Use **H** again for surface traffic.

The road level is stored per section. A missing tunnel flag in older saves denotes a surface road or bridge. A level change preserves the two junctions and is rejected if it would overlap a road on the same level. Zones previously attached to that section remain in place as independent zones. Surface access is recalculated when the layout changes.

Tunnel depth, vertical clearance and excavation costs are simplified. A constant grade between the two endpoints is used for each section, so a tunnel beneath a hill avoids the climb. The bridge multiplier is used for construction costs. Underground roads contribute no surface road noise, sidewalks or driveways. Their traffic is simulated in both views.

## Terrain model

Each city has one rectangular region. Outside it the terrain is unspecified. Heights are stored in quarter metres with a lower bound of −1,024 m. Water is stored as one bit per cell. The maximum 1,024 × 1,024 grid adds about 2.83 MiB to a JSON export.

Online regions are cropped from [Web Mercator tiles](https://wiki.openstreetmap.org/wiki/Slippy_map_tilenames). The map scale is calculated at the centre, so distance distortion increases towards the northern and southern edges of large regions, particularly near the poles. The highest zoom through level 13 that fits within the cell budget is used. At central Beijing's latitude, a 12 km square has a cell size of about 15 m. A smaller cell does not imply finer source measurements.

Elevations from [Mapzen Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/) are decoded from the [Terrarium RGB encoding](https://www.mapzen.com/blog/terrain-tile-service/). Roofs and other structures can bias [urban surface models](https://doi.org/10.1029/2020WR028516). On download, two passes of a moving average are applied along both axes with a radius of roughly 45 m. Each pass stops at the shoreline to avoid averaging riverbeds into the bank. Local images and later edits bypass this filter.

Road elevations are interpolated bilinearly. A grade is computed over roughly 60 m around each sample, with shorter windows at the ends. The slope is reversed for inbound travel. The length over water is estimated from segment midpoints. The deck of a bridge follows a straight grade between its endpoints. The approach follows published work on [filtered elevation profiles for road grade](https://www.nrel.gov/docs/fy14osti/61109.pdf), but the window sizes are game settings. A road across a steep hillside may still need switchbacks or manual grading. These profiles are unsuitable for surveying or road design.

## Sources and credits

**Source: EC JRC/Google.** Shorelines are simplified from the blue, high-opacity pixels of the [Global Surface Water 2024 occurrence map](https://global-surface-water.appspot.com/download). An opacity of 150 on the 8-bit scale and more blue than red are used as cartographic criteria. The display colours do not measure a probability. Narrow streams, recent reclamation and seasonal water may differ from local conditions. The original study is [Pekel et al., Nature 540, 418–422 (2016)](https://doi.org/10.1038/nature20584).

The [Mapzen source credits and licence details](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) depend on coverage. Elevations are cropped, smoothed and rounded as described above.

- USGS supplied 3DEP, SRTM and GMTED2010. ETOPO1 is from the U.S. Department of Commerce, NOAA, NESDIS, National Centers for Environmental Information.
- ArcticDEM is derived from DigitalGlobe imagery with National Science Foundation funding under awards 1043681, 1559691 and 1542736.
- Australia © Commonwealth of Australia (Geoscience Australia), 2017. New Zealand © 2011 Crown copyright, Land Information New Zealand and the New Zealand Government. All rights reserved.
- The Canadian elevation model is covered by the Open Government Licence – Canada. Mexico's 2016 Continental Relief data are from INEGI.
- The European Union funded Copernicus data used for EU-DEM. Austrian DGM data © offene Daten Österreichs. Norwegian data © Kartverket. UK data © Environment Agency copyright and/or database right 2015. All rights reserved.
