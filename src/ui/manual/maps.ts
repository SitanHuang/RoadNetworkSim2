export const maps: Record<string, [string, string]> = {
  maps: [
    'Terrain, grades and bridges',
    `
    <p>Each city has room for one rectangular terrain layer. In <b>City files → New city… → Geographic maps</b>, choose <b>Starter network</b> for a city with roads or <b>Terrain only</b> for the same landscape without development. Both work offline. <b>Beijing · original</b> is a separate import of the earlier street layout.</p>
    <h3>Surface edits</h3>
    <p>Press <kbd>G</kbd> for Terrain. On a blank map, <b>Flat</b> creates a square at the centre of the view. Set the width in kilometres and the base elevation in metres. Once a region exists, <b>Edit</b> and <b>Align</b> become available.</p>
    <ul>
      <li><b>Water</b> and <b>Dry land</b> change the shoreline and preserve the ground height. <b>Set height</b> levels the ground and preserves water coverage.</li>
      <li>Click at least three corners. <b>Back</b> drops the last point. Right-click clears the outline. Press <kbd>Enter</kbd> to apply the polygon or <kbd>Ctrl+Z</kbd> to undo an applied edit.</li>
      <li><b>Relief</b> adjusts shading and <b>Contours</b> sets the vertical interval. Choose <b>Apply display</b> to change the view without affecting grades.</li>
    </ul>
    <h3>Road profiles</h3>
    <p>A 5% grade means a 5 m rise over 100 m horizontally. The maximum grade appears while drawing. Select a road for its elevation profile. Blue bands mark water. Uphill acceleration drops more for buses and trucks than for cars.</p>
    <p>When a new surface road crosses water, a bridge is added between the banks. The deck has a constant grade between its ends and passes over intermediate roads. Press <kbd>B</kbd> before building to elevate the whole segment. Changing the shoreline later leaves existing bridges and surface roads in place.</p>`,
  ],
  world: [
    'World downloads and height maps',
    `
    <p><b>Terrain → World</b> and <b>Terrain → Image</b> replace the terrain beneath the current city. Roads and zones stay in place. Save a snapshot first if you want to compare regions.</p>
    <h3>World coordinates</h3>
    <p>Enter the centre latitude and longitude in decimal degrees (WGS 84). South and west are negative. For a preset, select the place and click <b>Use coordinates</b>. Set a width of 1–200 km. Pan to where the centre should lie on your map and choose <b>Download region</b> or <b>Download and replace</b>.</p>
    <p>Tile addresses are sent to AWS and Google Storage during the download. A failed download leaves the previous terrain intact. If you switched tools during the download, return to Terrain to place or discard the result. Export the city as JSON to keep the region offline.</p>
    <h3>Local images</h3>
    <p>Supply a greyscale PNG, JPEG or WebP for either layer or both. Paired images must have the same pixel dimensions. The aspect ratio is retained with up to 1,024 samples on the longer side.</p>
    <ul>
      <li><b>Height map</b> maps black and white to the elevations you enter in metres. Intermediate greys give intermediate heights. With only a water mask, the black level applies everywhere.</li>
      <li><b>Water mask</b> uses white for water and black for land. Both brightness and opacity must reach 128 out of 255 for water.</li>
    </ul>
    <p>Check <b>Edit → Grid</b> for cell size. Narrow streams can disappear at coarse resolution. Correct missing channels with a Water polygon.</p>
    <p><small>Elevation adapted from Mapzen Terrain Tiles on AWS, including USGS 3DEP, SRTM and GMTED2010. Water data from EC JRC/Google, Global Surface Water 1984–2024. Pekel et al., Nature 540, 418–422 (2016), doi:10.1038/nature20584. See Terrain → World for regional credits.</small></p>`,
  ],
  trace: [
    'Tracing and map alignment',
    `
    <p><b>Trace</b> (<kbd>I</kbd>) places a reference image above the terrain and beneath the streets. The image is a drawing aid. Roads must be traced by hand. For elevations and water, use <b>Terrain → Image</b>.</p>
    <h3>Image scale and position</h3>
    <p>Choose <b>Open local image</b> for a north-up PNG, JPEG or WebP. Enter its ground width in metres if known. Otherwise choose <b>Calibrate scale</b>, mark two landmarks and enter their straight-line separation in metres. <b>Apply scale</b> keeps the first point fixed. A long baseline reduces the effect of a misplaced click.</p>
    <p>In Trace, drag with the left button to move the image or the middle button to pan. <b>Left</b> and <b>Top</b> give the northwest corner in metres. Positive X runs east and positive Y runs south. Set <b>Opacity</b> to zero to hide the image. It remains in saved cities until you choose <b>Remove</b>.</p>
    <h3>Geographic anchor</h3>
    <p>On a geographic map, open <b>Terrain → Align</b>. Click a landmark on the calibrated image or street network and enter its latitude and longitude. <b>Align to point</b> moves only the terrain. <b>Go to coordinates</b> moves only the view.</p>
    <p>Check a second landmark near the opposite edge. If the offset grows with distance, check the image scale, orientation and projection. A single anchor can only correct a shift. For terrain without geographic coordinates, enter the northwest corner and width under <b>Align</b>, then choose <b>Apply position</b>. Rescaling the terrain also changes road grades.</p>`,
  ],
  files: [
    'City files, saves and recovery',
    `
    <p>Click the city name at the top left to open <b>City files</b>. Use <b>New city…</b> for examples and blank maps. The open city is saved before you switch.</p>
    <h3>Snapshots and checkpoints</h3>
    <p>Press <kbd>Ctrl+S</kbd> to save a snapshot. To name it, press <kbd>Ctrl+Shift+S</kbd>, enter a <b>Snapshot name</b> such as “Before the east bypass” and press Enter. Changing the <b>City name</b> renames the current city. Use <b>Open as copy</b> to keep two cities that you can edit independently.</p>
    <p>An autosave is attempted every 45 seconds outside City files and when the tab is hidden. The latest city is resumed when you reopen the game. Under <b>Checkpoints</b>, choose how often to keep an autosave. The interval is measured in real time. Up to six checkpoints are kept per city. Choose <b>Off</b> to stop adding checkpoints. Autosaves continue and snapshots are kept separately.</p>
    <h3>Earlier versions</h3>
    <p>Search by city or snapshot name. Select a city, then a version. The date and time on the left refer to the save, and the day and time on the right refer to the simulation. Files from earlier releases are grouped by name under <b>Legacy</b>. Click <b>Read counts from this version</b> to see the population and network size of an older save.</p>
    <p>Use <b>Open</b> to resume another city. <b>Restore</b> makes an earlier version current. The version it replaces is kept under its snapshot name or as <b>Before restore</b>. For a comparison without switching, select the reference version and click <b>Compare plans…</b> or open <b>Statistics → Compare plans → Choose saved plans</b>. Select A or B above the list and click a saved version. B can also be the current map.</p>
    <p><b>Delete version…</b> removes one earlier save. To delete an entire city, open a different city first, select the latest version of the city to remove and click <b>Delete city…</b>.</p>
    <h3>Portable copies</h3>
    <p>Browser saves may become inaccessible if you move the HTML file, change profiles or clear site data. <b>Request persistent storage</b> asks the browser to keep saves when storage space runs low. You can still lose them if you clear site data.</p>
    <p><b>Export JSON</b> downloads the current city, trips in progress, map view, terrain and tracing image. To download an earlier save, select it and click <b>Export version</b>. Keep the game HTML as well. Use <b>Open file</b> (<kbd>Ctrl+O</kbd>) to load the JSON offline.</p>
    <p>Original RoadNetworkSim files are accepted as layouts. Each old grid interval represents 75 m. Roadside buildings are grouped into zones, and a new simulation starts on the imported network.</p>
    <h3>Storage warnings</h3>
    <p><b>Tab only</b> means new saves will be lost on reload or close. Export JSON before leaving. <b>Recovery</b> means the previous autosave could not be opened. Use <b>Export unreadable autosave</b> to preserve the original data for repair. Save new work separately with a snapshot or JSON export.</p>`,
  ],
  controls: [
    'Map controls and simulation speed',
    `
    <h3>Navigation</h3>
    <p>Drag the background in <b>Select</b> or use the middle button while drawing. Wheel or pinch to zoom about the pointer. <kbd>F</kbd> fits the road network. To see the entire region beyond the roads, choose <b>Terrain → Edit → Fit terrain</b>.</p>
    <p>In <b>City → Map</b>, increase <b>Zoom sensitivity</b> for short touchpad gestures. Set <b>Pan momentum</b> to None for precise placement. <b>Appearance</b> defaults to <b>Follow system</b>. Choose Light or Dark to keep that palette when the system changes. These settings are saved in the browser.</p>
    <p>Hover over a linked zone, stop, road or line in the right panel to see its location. For a place outside the view, the arrow gives its direction and distance from the map centre. Right-click the name to centre the map at the current zoom. The selected journey stays open and any active camera follow ends.</p>
    <h3>Names and visibility</h3>
    <p><b>Find</b> (<kbd>Ctrl+F</kbd> on the map) matches any part of a road, junction or zone name. Expand a road name to see its sections. To find a number from a report, enter <b>Road 841</b> or <b>Junction 8</b>. Under <b>City → Automatic names</b>, switching between English and 中文 updates generated names and preserves manual edits. Off suppresses new names. An automatic extension can still inherit an existing name.</p>
    <p><b>Junction markers</b> show where roads connect. <b>Emphasise lanes</b> changes their drawn width. Under <b>Traffic detail</b>, By scale shows a sample of moving traffic on avenues, ramps and expressways when you zoom out on Network. Each short mark follows one vehicle. The queue colours include all stopped vehicles. Zoom in to select a vehicle or switch to Individual vehicles. Choose Queues only to hide the moving sample. Turning off <b>Traffic overlay</b> hides traffic while trips continue.</p>
    <h3>Clock and performance</h3>
    <p><kbd>Space</kbd> pauses or resumes. Choosing a speed or pressing <kbd>[</kbd> or <kbd>]</kbd> resumes at the selected rate. Time stops while the tab is hidden. Pause before opening a dialog if you want to hold the clock.</p>
    <p>Click the clock to hold routine demand at a particular time of day, such as the morning peak. The city clock continues to advance. Choose <b>Follow clock</b> to resume daily variation.</p>
    <p>The lower-right speed measures simulated seconds per real second over four seconds. It turns red below 80% of the target. Reduce the speed if the clock falls behind. For low display frame rates, try <b>Queues only</b> or hide <b>Occupied lots</b>.</p>`,
  ],
}
