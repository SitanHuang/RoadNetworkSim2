import type { View } from '../ui/view.ts'
import { btn, esc, head, metres, row, tabs } from '../ui/html.ts'
import { presets } from './forms.ts'
import type { DownloadJob, TerrainForm } from './forms.ts'
import type { TerrainData } from './model.ts'
import { location, sample } from './model.ts'

const button = (action: string, label: string, style = '') => btn('terrain/' + action, label, style)
const number = (id: string, label: string, n: number, min: number, max: number) =>
  `<label class="row"><span>${label}</span><input type="number" id="terrain-${id}" value="${n}" min="${min}" max="${max}" step="any" required></label>`

function credits() {
  return `<details>
    <summary>Mapzen terrain · Source: EC JRC/Google</summary>
    <p>Water based on the 2024 Global Surface Water occurrence layer. Pekel et al., Nature 540, 418–422 (2016).</p>
    <p>Elevation data via Mapzen and AWS. Sources vary by region and include USGS (3DEP, SRTM, GMTED2010), NOAA (ETOPO1), ArcticDEM (NSF 1043681, 1559691 and 1542736, DigitalGlobe imagery), © Commonwealth of Australia (Geoscience Australia) 2017, data.gv.at, Canada (Open Government Licence), EU Copernicus EU-DEM, Mexico INEGI Continental Relief 2016, © Crown Copyright 2011 LINZ, © Kartverket and © Environment Agency copyright and/or database right 2015. All rights reserved where applicable.</p>
  </details>`
}

function importPanel({ mode, map, world }: TerrainForm) {
  const width = number('size', 'Width (km)', mode === 'world' ? world.size : 12, 1, 200)
  const base = number('min', 'Base level (m)', 0, -1024, 10000)
  if (mode === 'world') {
    const { lat, lon } = world
    return `<section><h3>World coordinates · WGS 84</h3>
      <div class="buttons"><select id="terrain-place" aria-label="Preset location">
        ${Object.keys(presets)
          .map(
            (name) =>
              '<option ' + (world.place === name ? 'selected' : '') + '>' + name + '</option>',
          )
          .join('')}
      </select>${button('preset', 'Use coordinates')}</div>
      ${number('lat', 'Latitude (°)', +lat.toFixed(6), -85, 85)}
      ${number('lon', 'Longitude (°)', +lon.toFixed(6), -180, 180)}
      ${width}
      <p>A square region will be centred on the current view. The requested tile addresses are sent to AWS and Google Storage only when you download.</p>
      ${button('download', map ? 'Download and replace' : 'Download region', 'wide solid')}
      <p>Elevation and water are included in city saves for offline use. Small streams and recent shoreline changes may be missing.</p>
    </section><section>${credits()}</section>`
  }
  if (mode === 'flat')
    return `<section><h3>Level surface</h3>
    ${width}${base}
    <p>Create a square surface at the view centre, then mark water or reshape the land with polygons.</p>
    ${button('create', map ? 'Replace terrain' : 'Create terrain', 'wide solid')}</section>`
  const image = (id: string, label: string) =>
    `<label>${label}<input type="file" id="terrain-${id}" class="wide" accept="image/png,image/jpeg,image/webp"></label>`
  return `<section><h3>Local images</h3>
    ${image('height', 'Height map')}
    ${image('mask', 'Water mask')}
    <p>Select either or both layers. Use greyscale images of the same dimensions. White represents high ground in the height map and water in the mask.</p>
    ${width}
    ${number('min', 'Black (m)', 0, -1024, 10000)}
    ${number('max', 'White (m)', 500, -1024, 10000)}
    <p>The image will be centred on the current view. The longer side is sampled at up to 1,024 pixels.</p>
    ${button('create', map ? 'Replace terrain' : 'Import terrain', 'wide solid')}</section>`
}

function editPanel(state: TerrainForm, map: TerrainData, v: View) {
  const p = v.points.at(-1)
  const reading = p && sample(map, p)
  const coords = reading && p && location(map, p)
  return `<section><h3>Surface polygon</h3>
    ${tabs('terrain', { water: 'Water', land: 'Dry land', level: 'Set height' }, state.tool)}
    ${state.tool === 'level' ? number('level', 'Elevation (m)', state.level, -1024, 10000) : ''}
    <p>Click the corners and press Enter to apply. Right-click to clear. Height and water can be changed independently.</p>
    ${row('Vertices', v.points.length)}
    ${p ? row('Last point', reading ? reading.elevation.toFixed(1) + ' m · ' + (reading.water ? 'water' : 'land') : 'Outside region') : ''}
    ${coords ? row('Latitude / longitude', coords.lat.toFixed(5) + ', ' + coords.lon.toFixed(5)) : ''}
    <div class="buttons">${button('apply', 'Apply polygon', 'solid')}${button('back', 'Back')}${button('clear', 'Clear')}</div>
  </section>`
}

function tiePanel(state: TerrainForm, map: TerrainData, v: View) {
  if (!map.location) return ''
  const { lat, lon } = state.tie ?? map.location
  const p = v.points.at(-1)
  return `<section><h3>Geographic anchor · WGS 84</h3>
    <p>Click a landmark on a road or reference image. Enter its coordinates to move the terrain under that point.</p>
    ${row('Map point', p ? p.x.toFixed(1) + ', ' + p.y.toFixed(1) + ' m' : 'Click on the map')}
    ${number('tieLat', 'Latitude (°)', +lat.toFixed(7), -85.051, 85.051)}
    ${number('tieLon', 'Longitude (°)', +lon.toFixed(7), -180, 180)}
    <div class="buttons">${button('locate', 'Go to coordinates')}${button('tie', 'Align to point', 'solid')}</div>
  </section>`
}

function alignPanel(map: TerrainData) {
  return `<section><h3>Northwest corner</h3>
    ${number('x', 'Left (m)', +map.x.toFixed(2), -1e7, 1e7)}
    ${number('y', 'Top (m)', +map.y.toFixed(2), -1e7, 1e7)}
    ${number('width', 'Width (m)', +(map.cell * map.cols).toFixed(2), 1, 1e6)}
    <div class="buttons">${button('centre', 'Centre on view')}${button('alignMap', 'Apply position', 'solid')}</div>
    <p>Changing the width changes road grades. Positive X runs east and positive Y runs south.</p>
  </section>`
}

function surfacePanel(map: TerrainData) {
  return `<section><h3>Display</h3>
    ${number('relief', 'Relief (%)', Math.round(map.relief * 100), 0, 100)}
    <label class="row"><span>Contours</span><select id="terrain-contour">
      ${[0, 10, 20, 50, 100, 250, 500].map((m) => `<option value="${m}" ${map.contour === m ? 'selected' : ''}>${m ? m + ' m' : 'Off'}</option>`).join('')}
    </select></label>
    <div class="buttons">${button('display', 'Apply display')}${button('remove', 'Remove terrain', 'danger')}</div>
  </section>`
}

export function progress(job: DownloadJob) {
  return `<progress class="wide" value="${job.done}" max="${job.total}"></progress>${row('Tiles', job.done + ' / ' + job.total)}`
}

export function panel(state: TerrainForm, v: View): string {
  const map = state.map
  const title = head('Terrain')
  if (state.job)
    return (
      title +
      `<section><h3>Downloading terrain</h3>
    <div id="terrain-progress" data-job="${state.job.id}">${progress(state.job)}</div>
    <p>${button('cancel', 'Cancel', 'wide')}</p></section>`
    )
  if (state.ready)
    return (
      title +
      `<section><p>Download complete. Place the terrain at its original location?</p>
    <div class="buttons">${button('place', 'Place terrain', 'solid')}${button('discard', 'Discard')}</div></section>`
    )
  const modes = map
    ? { edit: 'Edit', align: 'Align', world: 'World', image: 'Image', flat: 'Flat' }
    : { world: 'World', image: 'Image', flat: 'Flat' }
  const menu =
    '<section>' +
    tabs('terrain', modes as Record<string, string>, state.mode) +
    (state.error ? '<p class="bad" role="alert">' + esc(state.error) + '</p>' : '') +
    '</section>'
  if (!map || !(state.mode === 'edit' || state.mode === 'align'))
    return title + menu + importPanel(state)
  return (
    title +
    menu +
    `<section>
    ${row('Region', metres(map.cols * map.cell) + ' × ' + metres(map.rows * map.cell))}
    ${row('Grid', map.cols + ' × ' + map.rows + ' · ' + map.cell.toFixed(1) + ' m')}
    ${map.location ? row('Centre', map.location.lat.toFixed(5) + ', ' + map.location.lon.toFixed(5)) : ''}
    <div class="buttons">${button('fit', 'Fit terrain')}</div>
  </section>` +
    (state.mode === 'edit' ? editPanel(state, map, v) : tiePanel(state, map, v) + alignPanel(map)) +
    surfacePanel(map) +
    (map.location ? '<section>' + credits() + '</section>' : '')
  )
}
