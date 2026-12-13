import { inheritedScenario } from '../src/inherited/index.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyCity } from '../src/core/model.ts'
import { raster } from '../src/terrain/grid.ts'
import { addRoad } from '../src/core/network.ts'
import { district } from '../src/city/growth.ts'
import { Game } from '../src/city/game.ts'
import { service } from '../src/transit/model.ts'
import { hubs } from '../src/freight/hubs.ts'
import { Random } from '../src/core/demand.ts'

function districtPair() {
  const c = emptyCity('Quays')
  for (let i = 0; i < 5; i++)
    addRoad(
      c,
      [
        { x: i * 200, y: 0 },
        { x: (i + 1) * 200, y: 0 },
      ],
      'street',
    )
  const works = (x: number) =>
    district(
      c,
      [
        { x, y: 12 },
        { x: x + 160, y: 12 },
        { x: x + 160, y: 140 },
        { x, y: 140 },
      ],
      'industry',
      3,
    )
  const factory = works(10),
    hub = works(820)
  hub.hub = 'rail'
  const stops = [
    { id: c.next++, x: 900, y: 170, name: 'Yard', parking: 0 },
    { id: c.next++, x: 3100, y: 170, name: 'East', parking: 0 },
  ]
  const line = service(
    c.next++,
    'Goods line',
    'rail',
    stops.map((s) => s.id),
  )
  c.transit = { stops, lines: [line] }
  return { c, factory, hub, line, stops }
}

test('a rail terminal needs a service to a distinct external stop', () => {
  const { c, line, hub, stops } = districtPair()
  assert.equal(hubs(c).length, 0)
  c.markets = [
    {
      id: c.next++,
      name: 'East',
      profile: 'intercity',
      inbound: 0,
      outbound: 100,
      links: [{ id: c.next++, kind: 'rail', ref: line.id, stop: stops[1].id, minutes: 25 }],
    },
  ]
  const [yard] = hubs(c)
  assert.equal(yard.id, hub.id)
  assert.equal(yard.stop, stops[0].id)
  assert.equal(yard.exit, stops[1].id)
  line.enabled = false
  assert.equal(hubs(c).length, 0)
})

function port() {
  const { c, factory, hub } = districtPair()
  hub.hub = 'dock'
  c.terrain = raster(
    { x: -500, y: -500, cell: 25, rows: 40, cols: 80 },
    new Float32Array(3200),
    Uint8Array.from({ length: 3200 }, (_, i) => Number(i >= 80 * 28)),
  )
  return { c, factory, hub }
}

test('docks require outside water rather than an inland pond', () => {
  const { c } = port()
  assert.equal(hubs(c).length, 1)
  c.terrain = raster(
    c.terrain!,
    new Float32Array(3200),
    Uint8Array.from({ length: 3200 }, (_, i) => Number(i === 80 * 28 + 56)),
  )
  assert.equal(hubs(c).length, 0)
})

test('a factory can export through a dock without an outside road and truck bans cut the link', () => {
  const { c, factory, hub } = port()
  const g = new Game(c)
  g.measureLand()
  assert.equal(factory.enterprise?.gateway, -hub.id)
  assert.ok(factory.enterprise!.orders > 0)
  assert.equal(hub.enterprise?.orders, 0)
  const sim = g.sim
  const trip = sim.demand
    .generate(sim.time, 3600, 10, new Random(2))
    .find((t) => t.purpose === 'Export')!
  assert.equal(trip.destination, hub.id)
  assert.ok(sim.demand.gates.get(hub.id)!.includes(trip.target))
  sim.pending.push(trip)
  for (let i = 0; i < 1800 && !sim.completed; i++) sim.step(0)
  assert.equal(sim.dispatch.report(hub.id).queued, 1)
  const copy = Game.load(JSON.parse(JSON.stringify(g.save())))
  assert.equal(copy.sim.dispatch.report(hub.id).queued, 1)
  g.edit((city) => {
    city.zones[1].policy = { exclude: ['truck'], from: 0, to: 0 }
  })
  g.measureLand()
  assert.equal(g.city.zones[0].enterprise?.orders, 0)
})
test('the inherited port and rail yard attract real factory bids', () => {
  for (const kind of ['coast', 'railway']) {
    const { city } = inheritedScenario('inherit-' + kind + '-73')
    const g = new Game(city)
    g.measureLand()
    const [terminal] = g.sim.hubs
    assert.ok(terminal, kind)
    assert.ok(
      city.zones.some((z) => z.enterprise?.gateway === -terminal.id && z.enterprise.orders > 0),
      kind,
    )
  }
})

test('a full train waiting at the yard moves the next bids back to the road', () => {
  const { city } = inheritedScenario('inherit-railway-73')
  const g = new Game(city)
  g.measureLand()
  const hub = g.sim.hubs[0]
  const factory = city.zones.find((z) => z.enterprise?.gateway === -hub.id)!
  for (let i = 0; i < 10; i++) g.sim.dispatch.arrive(hub.id, g.sim.time)
  g.land.invalidate()
  g.measureLand()
  assert.ok(factory.enterprise!.gateway! > 0)
  g.sim.dispatch.step(g.sim.time + 900)
  g.land.invalidate()
  g.measureLand()
  assert.equal(factory.enterprise!.gateway, -hub.id)
})

test('sites across one short street can ship from one frontage to the other', () => {
  const { c, hub, factory } = port()
  factory.polygon = factory.polygon.map((p) => ({ ...p, y: -p.y }))
  c.roads.splice(1)
  c.nodes.splice(2)
  hub.polygon = hub.polygon.map((p) => ({ ...p, x: p.x - 810 }))
  const g = new Game(c)
  g.measureLand()
  assert.equal(factory.enterprise!.gateway, -hub.id)
  assert.equal(g.land.readings.get(factory.id)?.freightPath?.length, 1)
})

test('a yard remains reachable when its two nearest entrances face an isolated street', () => {
  const { c, factory, hub } = port()
  c.roads.length = c.nodes.length = 0
  addRoad(
    c,
    [
      { x: 0, y: 0 },
      { x: 910, y: 0 },
    ],
    'street',
  )
  addRoad(
    c,
    [
      { x: 956, y: 120 },
      { x: 1070, y: 120 },
    ],
    'street',
  )
  hub.polygon = [
    { x: 930, y: 10 },
    { x: 1090, y: 10 },
    { x: 1090, y: 115 },
    { x: 930, y: 115 },
  ]
  const game = new Game(c)
  game.measureLand()
  assert.equal(game.sim.hubs[0].id, hub.id)
  assert.equal(game.sim.demand.gates.get(hub.id)?.[2], c.nodes[1].id)
  assert.equal(factory.enterprise?.gateway, -hub.id)
  assert.equal(factory.enterprise?.target, c.nodes[1].id)
})

test('the quarter-hour survey prices the queue left after the scheduled departure', () => {
  const { city } = inheritedScenario('inherit-railway-73')
  const game = new Game(city, 899.6)
  game.scale = 0
  game.measureLand()
  const yard = game.sim.hubs[0]
  const factory = city.zones.find((z) => z.enterprise?.gateway === -yard.id)!
  for (let i = 0; i < 10; i++) game.sim.dispatch.arrive(yard.id, game.sim.time)
  game.step()
  assert.equal(game.sim.time, 900)
  assert.equal(game.sim.dispatch.report(yard.id).queued, 0)
  assert.equal(factory.enterprise!.gateway, -yard.id)
})
