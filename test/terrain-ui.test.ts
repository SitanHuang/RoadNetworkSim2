import test from 'node:test'
import assert from 'node:assert/strict'
import { profile, raster } from '../src/terrain/model.ts'
import { terrainReadout, roadReadout, profileChart } from '../src/terrain/ui.ts'

const columns = 101
const elevations = Float32Array.from({ length: columns }, (_, i) => i)
const water = Uint8Array.from(elevations, (h) => Number(h >= 40 && h < 60))
const map = raster({ x: -5, y: -5, cell: 10, cols: columns, rows: 1 }, elevations, water)
const route = [
  { x: 0, y: 0 },
  { x: 1000, y: 0 },
]

test('route previews distinguish bank approaches and a full overpass', () => {
  assert.equal(roadReadout(map, route), 'Max 10.0% · Bridge 208 m')
  assert.equal(roadReadout(map, route, true), 'Max 10.0% · Bridge')
  assert.equal(roadReadout(undefined, route), '')
  assert.equal(roadReadout(map, []), '')
})

test('map status and the profile share water and grade measurements', () => {
  assert.equal(terrainReadout(map, { x: 500, y: 0 }), '50.0 m · Water')
  assert.equal(terrainReadout(map, { x: 500, y: 20 }), '')
  const chart = profileChart(profile(map, route))
  assert.match(chart, /Max grade 10.0%/)
  assert.match(chart, /Water crossing.*200 m/)
  assert.match(chart, /100.0 \/ 0.0 m/)
  assert.doesNotMatch(chart, /NaN|Infinity/)
  assert.equal(profileChart(undefined), '')
})

test('terrain controls keep independent world locations and align only geographic layers', async () => {
  const { Game } = await import('../src/city/game.ts')
  const { emptyCity } = await import('../src/core/model.ts')
  const { View } = await import('../src/ui/view.ts')
  const { terrainState } = await import('../src/terrain/forms.ts')
  const { panel } = await import('../src/terrain/panel.ts')
  const game = new Game(emptyCity())
  const view = new View()
  const first = terrainState(game)
  assert.match(panel(first, view), /Download region/)
  first.world.lat = 44.5
  assert.match(panel(terrainState(game), view), /value="44.5"/)
  const second = terrainState(new Game(emptyCity()))
  assert.notEqual(second.world.lat, 44.5)
  game.edit((city) => {
    city.terrain = map
  })
  const editing = terrainState(game)
  assert.equal(editing.mode, 'edit')
  editing.mode = 'align'
  assert.doesNotMatch(panel(editing, view), /Align to point/)
  game.edit((city) => {
    city.terrain = { ...map, location: { lat: 44.5, lon: 12, zoom: 10 } }
  })
  assert.match(panel(terrainState(game), view), /Align to point/)
  game.undo()
  assert.doesNotMatch(panel(terrainState(game), view), /Align to point/)
})
