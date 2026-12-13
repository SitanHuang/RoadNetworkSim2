# Network map

The [background](../src/ui/map.ts) covers 1.4 times the viewport width and
height so that it can be moved and scaled during navigation. Roads are drawn
over buildings, and the vehicles and editing guides are drawn separately.
For networks above 500 road sections, the [road bounds](../src/ui/map/network.ts)
are cached per city layout. The visible sections retain their construction
order, including where ramps and bridges overlap.

## Building stock

[Street lots](../src/core/frontage.ts) supply the position, orientation,
dimensions and stable rank for each footprint. Occupancy is known for a zone
as a whole. Individual buildings are a schematic distribution of that total.
[Built capacity per hectare](../src/ui/map/buildings.ts) is compared with the
low-density starting capacity for the same use. A change to a future density
limit leaves the existing roofs in place.

The occupied fraction of the zone is multiplied by the floor area relative
to initial construction. Lots below that threshold by rank receive a filled
roof. When an expansion adds 20% to both floor area and capacity, the same
footprints stay occupied at the previous population. At street scale a band
along each occupied roof indicates the share of current capacity in use.
An amber outline marks accumulated construction or restoration progress,
which can remain unchanged during a pause. Vacant lots on abandoned sites
are crossed at street scale.

## Drawing scale

[Roof detail](../src/ui/map/roofs.ts) depends on zoom in CSS pixels per metre.

| Zoom | Network map |
| --- | --- |
| Below 0.095 | Zone tint by use, built density and occupancy. Selected frontage remains visible. |
| From 0.095 | Occupied footprints batched by zone. Vacant outlines appear from 0.28 or earlier on abandoned sites. |
| From 0.68 | Individual roofs with residential courtyards or ridges, office cores, shop fronts and industrial skylights. |

During camera motion on large maps, the individual roof details and vacancy
outlines are deferred, and the footprint threshold rises to 0.3. The Land use
map shows the density plan where one is set. The Growth map uses measured or
forecast quantities instead.

## Browser checks

Run with Playwright available and an installed Chromium browser. The optional
`SCREENSHOTS` directory receives the light and dark map captures.

```sh
node scripts/build.mjs /tmp/network.html
node --experimental-strip-types scripts/buildings-play.mjs /tmp/network.html
node scripts/navigation.mjs '' /tmp/network.html 1
```

The first playthrough counts background canvas calls with the Chicago map
fitted to the screen. The navigation run measures frame intervals and the
ratio of simulated to elapsed time during zoom and pan. Run it separately
since the drawing counters add overhead.
