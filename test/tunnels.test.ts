import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyCity } from '../src/core/model.ts'
import { addRoad, changeRoadLevel } from '../src/core/network.ts'
import { Graph } from '../src/core/routes.ts'
import { cost, develop, frontage } from '../src/city/growth.ts'
import { buildRoad } from '../src/terrain/crossing.ts'
import { raster } from '../src/terrain/model.ts'
import { View } from '../src/ui/view.ts'
import { Game } from '../src/city/game.ts'

const line = [
  { x: 0, y: 0 },
  { x: 300, y: 0 },
]
const cross = (x: number) => [
  { x, y: -100 },
  { x, y: 100 },
]

test('tunnels connect at portals and pass beneath existing and future streets', () => {
  const city = emptyCity('Portals')
  addRoad(city, cross(100), 'avenue')
  addRoad(city, cross(0), 'street')
  const [road] = addRoad(city, line, 'street', { tunnel: true })
  addRoad(city, cross(200), 'street')
  addRoad(
    city,
    [
      { x: 150, y: 100 },
      { x: 150, y: 0 },
    ],
    'street',
  )
  assert.equal(city.roads.length, 6)
  const graph = new Graph(city)
  assert.equal(graph.outgoing.get(road.a)?.length, 3)
  assert.equal(graph.edges.get(road.id)?.to.id, road.b)
  assert.equal(graph.edges.get(-road.id)?.to.id, road.a)
  develop(city, [road])
  assert.equal(city.zones.length, 0)
  assert.throws(() => frontage(city, road, 'housing', 1, 1), /ground level/)
  assert.ok(cost(road) > cost({ ...road, tunnel: false }))
})

test('a tunnel beneath water uses the portal elevations and has no automatic deck', () => {
  const city = emptyCity('River')
  const extent = { x: -5, y: -5, cols: 31, rows: 2, cell: 10 }
  const heights = Float32Array.from({ length: 62 }, (_, i) => (i % 31 === 15 ? -20 : 0))
  city.terrain = raster(
    extent,
    heights,
    Uint8Array.from(heights, (h) => Number(h < 0)),
  )
  const roads = buildRoad(city, line, 'avenue', { tunnel: true })
  assert.equal(roads.length, 1)
  assert.ok(roads[0].tunnel && !roads[0].bridge)
  assert.equal(new Graph(city).edges.get(roads[0].id)?.profile?.maxGrade, 0)
})

test('stacked roads can be inspected independently and duplicate tunnels are rejected', () => {
  const city = emptyCity('Stack')
  const [below] = addRoad(city, line, 'street', { tunnel: true })
  const [above] = addRoad(city, line, 'avenue')
  assert.throws(() => addRoad(city, line, 'street', { tunnel: true }), /overlap/)
  const game = new Game(city)
  const v = new View()
  v.zoom = 2
  const pick = () => v.pick(game, { x: 150, y: 0 })
  assert.deepEqual(pick(), { type: 'road', id: above.id })
  v.underground = true
  assert.deepEqual(pick(), { type: 'road', id: below.id })
})

test('conversion preserves zones and lets replacement streets supply their driveways', () => {
  const city = emptyCity('Frontage')
  const [road] = addRoad(city, line, 'street')
  const zone = frontage(city, road, 'housing', 1, 1)
  changeRoadLevel(city, road, -1)
  assert.equal(zone.frontage, undefined)
  assert.deepEqual(new Game(city).sim.demand.gates.get(zone.id), [])
  const [newRoad] = addRoad(city, line, 'street')
  const game = new Game(city)
  assert.ok(game.sim.demand.driveways.get(zone.id)?.some((d) => Math.abs(d.edge) === newRoad.id))
  assert.throws(() => changeRoadLevel(city, road, 0), /overlap/)
  assert.ok(road.tunnel)
  assert.throws(() => changeRoadLevel(city, newRoad, -1), /overlap/)
  assert.ok(!newRoad.tunnel)
})

test('a saved tunnel carries traffic that can only be picked underground', () => {
  const city = emptyCity('Underpass')
  const [road] = addRoad(city, line, 'avenue', { tunnel: true })
  const game = Game.load(JSON.parse(JSON.stringify(new Game(city).save())))
  const { sim } = game
  sim.pending.push({
    origin: road.a,
    target: road.b,
    source: 8,
    destination: 9,
    purpose: 'Work',
    start: sim.time,
  })
  for (let i = 0; i < 24; i++) sim.step(0, true)
  const [car] = sim.cars.values()
  assert.equal(car.path[0], road.id)
  assert.ok(car.x > 10)
  const view = new View()
  view.zoom = 2
  const point = view.locate(game, car)
  assert.equal(view.pick(game, point), undefined)
  view.underground = true
  assert.deepEqual(view.pick(game, point), { type: 'car', id: car.id })
})
