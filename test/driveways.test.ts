import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { at } from '../src/core/geometry.ts'
import { bits } from '../src/core/vehicles.ts'
import { drivewayMarkers } from '../src/ui/map/driveways.ts'
import { View } from '../src/ui/view.ts'
import { width } from '../src/ui/scale.ts'
import { corridor } from './fixture.ts'

function frontage(oneWay = false) {
  const city = corridor()
  city.roads[0].oneWay = oneWay
  for (const [i, z] of city.zones.entries()) {
    const side = i === 0 ? 1 : -1
    z.frontage = 5
    z.polygon = [
      { x: 0, y: 4 * side },
      { x: 400, y: 4 * side },
      { x: 400, y: 64 * side },
      { x: 0, y: 64 * side },
    ]
  }
  const game = new Game(city, 0)
  const view = new View()
  view.selection = { type: 'road', id: 5 }
  Object.assign(view, { x: 200, y: 0, width: 1200, height: 600, zoom: 2 })
  return { game, view }
}

test('markers use the two signed distances and point along their respective curbs', () => {
  const { game, view } = frontage()
  const markers = drivewayMarkers(game, view)
  const directions = new Set(markers.map((m) => m.edge))
  assert.deepEqual(directions, new Set([-5, 5]))
  for (const m of markers) {
    const forward = m.edge > 0
    assert.equal(m.x, forward ? m.along : 400 - m.along)
    assert.equal(m.y, ((forward ? 1 : -1) * width(game.city.roads[0], 2)) / 4)
    assert.equal(Math.cos(m.angle), forward ? 1 : -1)
  }
  view.selection = { type: 'zone', id: 9 }
  const homes = drivewayMarkers(game, view)
  assert.ok(homes.length > 0)
  assert.ok(homes.every((m) => m.edge === -5))
})

test('one-way lots retain their side and requests at the same distance are counted by district', () => {
  const { game, view } = frontage(true)
  const { sim } = game
  const entry = sim.demand.driveways.get(9)![0]
  const trip = {
    origin: 1,
    target: 2,
    source: 9,
    destination: 8,
    start: 0,
    purpose: 'Work',
    entry: { ...entry },
  }
  sim.pending.push(trip, { ...trip }, { ...trip, busRun: 7 }, { ...trip, entry: undefined })
  const markers = drivewayMarkers(game, view)
  const pair = markers.filter((m) => m.along === entry.x)
  assert.equal(pair.length, 2)
  assert.ok(pair.every((m) => Math.cos(m.angle) === 1))
  assert.equal(pair.find((m) => m.y < 0)!.waiting, 2)
  assert.equal(pair.find((m) => m.y > 0)!.waiting, 0)
  view.zoom = 0.5
  assert.deepEqual(
    drivewayMarkers(game, view).map((m) => m.waiting),
    [2],
  )
  sim.pending.length = 0
  assert.equal(drivewayMarkers(game, view).length, 0)
})

test('local blocks, car restrictions and closed roads do not show open access arrows', () => {
  const { game, view } = frontage()
  const { sim } = game
  const entry = sim.demand.driveways.get(8)![0]
  const incident = sim.block(entry.edge, 0, entry.x, 60, 'Works')
  const blocked = drivewayMarkers(game, view).filter((m) => m.blocked)
  assert.equal(blocked.length, 1)
  assert.equal(blocked[0].along, entry.x)
  sim.clearIncident(incident.id)
  sim.graph.edges.get(-5)!.forbidden = bits.car
  assert.ok(drivewayMarkers(game, view).every((m) => m.blocked === m.edge < 0))
  game.edit((city) => {
    city.roads[0].closed = true
  })
  assert.equal(drivewayMarkers(game, view).length, 0)
})

test('markers follow curved geometry and stay out of construction, distant views and unrelated layers', () => {
  const { game, view } = frontage()
  game.edit((city) => {
    city.roads[0].points.splice(1, 0, { x: 200, y: 12 })
  })
  const first = drivewayMarkers(game, view)[0]
  const link = game.sim.graph.edges.get(first.edge)!
  const point = at(link.road.points, first.edge > 0 ? first.along : link.length - first.along)
  const offset = width(link.road, view.zoom) / (2 * view.zoom)
  assert.ok(Math.abs(first.x - point.x + Math.sin(first.angle) * offset) < 1e-6)
  assert.ok(Math.abs(first.y - point.y - Math.cos(first.angle) * offset) < 1e-6)
  view.tool = 'transit'
  assert.equal(drivewayMarkers(game, view).length, 0)
  view.tool = 'inspect'
  view.layer = 'growth'
  assert.equal(drivewayMarkers(game, view).length, 0)
  view.layer = 'network'
  view.x = 7000
  assert.equal(drivewayMarkers(game, view).length, 0)
  view.x = 200
  const entry = game.sim.demand.driveways.get(8)![0]
  game.sim.pending.push({
    origin: 1,
    target: 2,
    source: 8,
    destination: 9,
    start: 0,
    purpose: 'Work',
    entry,
  })
  view.layer = 'growth'
  assert.equal(drivewayMarkers(game, view).length, 1)
  view.layer = 'network'
  view.zoom = 0.2
  assert.equal(drivewayMarkers(game, view).length, 0)
})

test('pending requests keep their position even after new lot groups replace the old driveways', () => {
  const { game, view } = frontage()
  const { sim } = game
  const entry = sim.demand.driveways.get(8)![0]
  const trip = { origin: 1, target: 2, source: 8, destination: 9, start: 0, purpose: 'Work', entry }
  sim.pending.push({ ...trip }, { ...trip, entry: { ...entry, x: entry.x + 1e-12 } })
  game.edit((city) => {
    city.nodes[1].x = 320
    city.roads[0].points = [city.nodes[0], city.nodes[1]]
  })
  const requested = sim.pending[0].entry!
  assert.ok(!sim.demand.driveways.get(8)!.some((g) => g.x === requested.x))
  const waiting = drivewayMarkers(game, view).filter((m) => m.waiting)
  assert.equal(waiting.length, 1)
  assert.equal(waiting[0].waiting, 2)
  assert.equal(waiting[0].along, requested.x)
})
