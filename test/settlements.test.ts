import { recentLots } from '../src/ui/settlement.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { emptyCity } from '../src/core/model.ts'
import { addRoad } from '../src/core/network.ts'
import { inside } from '../src/core/geometry.ts'
import { raster } from '../src/terrain/grid.ts'
import { applyFrame, FrameWriter } from '../src/runtime/frames.ts'
import { service } from '../src/transit/model.ts'

function advance(g: Game) {
  g.sim.tick = Math.floor(g.sim.tick / 750) * 750 + 749
  g.step()
}
function village() {
  const c = emptyCity('Hamlet')
  c.naming = 'en'
  addRoad(
    c,
    [
      { x: 0, y: 0 },
      { x: 180, y: 0 },
    ],
    'street',
  )
  return new Game(c, 0)
}
const boundary = [
  { x: -20, y: -10 },
  { x: 440, y: -10 },
  { x: 440, y: 230 },
  { x: -20, y: 230 },
]
test('manual cities preserve geometry and autonomous towns grow named occupied blocks', () => {
  const g = village()
  advance(g)
  assert.equal(g.city.roads.length, 1)
  g.policy.settlement = 'organic'
  advance(g)
  assert.ok(g.city.roads.length >= 4)
  assert.ok(g.city.zones.some((z) => z.use === 'housing' && z.occupied > 0))
  assert.ok(g.city.zones.some((z) => z.use !== 'housing'))
  assert.ok(g.city.roads.slice(1).every((r) => r.name && g.sim.graph.edges.has(r.id)))
  g.undo()
  assert.equal(g.city.roads.length, 1)
})
test('guided extensions use only designated districts and respect holds', () => {
  const g = village()
  g.policy.settlement = 'guided'
  advance(g)
  assert.equal(g.city.roads.length, 1)
  g.city.districts = [
    { id: g.city.next++, polygon: boundary, name: 'Expansion', development: 'hold' },
  ]
  advance(g)
  assert.equal(g.city.roads.length, 1)
  g.city.districts[0].development = 'high'
  advance(g)
  assert.ok(g.city.roads.length > 1)
  assert.ok(g.city.roads.slice(1).every((r) => r.points.every((p) => inside(boundary, p))))
  assert.ok(g.city.zones.every((z) => z.polygon.every((p) => inside(boundary, p))))
})
test('a rural rail station attracts an independent town even without local streets', () => {
  const c = emptyCity()
  c.transit = {
    stops: [
      { id: 1, x: 1000, y: 200, parking: 0, name: 'Hill', platform: 'rail' },
      { id: 2, x: 3000, y: 200, parking: 0, name: 'Spring', platform: 'rail' },
    ],
    lines: [service(3, 'Local', 'rail', [1, 2])],
  }
  c.next = 4
  const g = new Game(c, 0)
  g.policy.settlement = 'organic'
  advance(g)
  assert.ok(g.city.roads.length >= 4)
  assert.ok(g.city.zones.length)
  const growth = g.settlement.recent[0]
  assert.equal(growth.station, c.transit.stops.find((stop) => stop.name === growth.anchor)?.id)
  assert.deepEqual(
    growth.sites,
    g.city.zones.map((zone) => zone.id),
  )
  g.policy.pace = 48
  for (let i = 0; i < 3; i++) advance(g)
  assert.ok(
    c.transit.stops.every((s) => g.city.nodes.some((n) => Math.hypot(n.x - s.x, n.y - s.y) < 140)),
  )
})
test('a flooded town or a city with no construction budget cannot build', () => {
  const g = village()
  g.policy.settlement = 'organic'
  g.policy.mode = 'budget'
  g.policy.balance = 0
  advance(g)
  assert.equal(g.city.roads.length, 1)
  g.policy.mode = 'access'
  g.city.terrain = raster(
    { x: -1000, y: -1000, cols: 40, rows: 40, cell: 50 },
    new Float32Array(1600),
    new Uint8Array(1600).fill(1),
  )
  advance(g)
  assert.equal(g.city.roads.length, 1)
})
test('a worker proposal reaches the display once, as an undoable edit', () => {
  const worker = village(),
    display = village()
  const writer = new FrameWriter(worker)
  worker.policy.settlement = display.policy.settlement = 'organic'
  worker.deferConstruction = true
  advance(worker)
  applyFrame(display, structuredClone(writer.write(worker)))
  assert.equal(worker.city.roads.length, 1)
  assert.ok(display.city.roads.length > 1)
  assert.equal(display.revision, 1)
  assert.equal(writer.write(worker).proposal, undefined)
  const copy = Game.load(JSON.parse(JSON.stringify(display.save())))
  assert.equal(copy.city.roads.length, display.city.roads.length)
  assert.deepEqual(copy.settlement, display.settlement)
})

import { nameNew, renameGenerated } from '../src/city/names.ts'
import { construct } from '../src/settlement/build.ts'
test('at an intersection extensions keep the name along their own axis from either end', () => {
  for (const reversed of [true, false]) {
    const city = emptyCity()
    city.naming = 'en'
    addRoad(
      city,
      [
        { x: -140, y: 0 },
        { x: 0, y: 0 },
      ],
      'avenue',
      { name: 'Sovereign Way' },
    )
    addRoad(
      city,
      [
        { x: 0, y: -100 },
        { x: 0, y: 0 },
      ],
      'street',
      { name: 'South Road' },
    )
    const points = [
      { x: 0, y: 0 },
      { x: 150, y: 0 },
    ]
    construct(
      city,
      { policy: 'organic', anchor: '', points: reversed ? points.reverse() : points },
      0,
    )
    assert.equal(city.roads.at(-1)!.name, 'Sovereign Way')
    city.naming = 'zh'
    renameGenerated(city)
    assert.equal(city.roads.at(-1)!.name, 'Sovereign Way')
  }
})
test('continued segments keep their generated name group through a language change', () => {
  const g = village()
  nameNew(g.city, g.city.roads)
  construct(
    g.city,
    {
      policy: 'organic',
      anchor: '',
      points: [
        { x: 180, y: 0 },
        { x: 360, y: 0 },
        { x: 360, y: 150 },
      ],
    },
    0,
  )
  g.city.naming = 'zh'
  renameGenerated(g.city)
  const [first, second, third] = g.city.roads
  assert.equal(first.name, second.name)
  assert.notEqual(second.name, third.name)
  assert.match(first.name, /\p{Script=Han}/u)
})

test('a district can seed a new town away from the current road network', () => {
  const g = village()
  g.policy.settlement = 'guided'
  const polygon = [
    { x: 900, y: -300 },
    { x: 1600, y: -300 },
    { x: 1600, y: 300 },
    { x: 900, y: 300 },
  ]
  g.city.districts = [{ id: g.city.next++, polygon, name: 'Mill Hill', development: 'high' }]
  advance(g)
  assert.equal(g.settlement.recent[0]?.anchor, 'Mill Hill')
  assert.ok(g.city.zones.length > 0)
  assert.ok(g.city.zones.every((z) => z.polygon.every((p) => inside(polygon, p))))
})
test('a town can start on dry land when the centre of a terrain is a lake', () => {
  const c = emptyCity()
  const water = Uint8Array.from({ length: 1600 }, (_, i) => Number(Math.abs((i % 40) - 20) < 5))
  c.terrain = raster(
    { x: -1000, y: -1000, cols: 40, rows: 40, cell: 50 },
    new Float32Array(1600),
    water,
  )
  const g = new Game(c, 0)
  g.policy.settlement = 'organic'
  advance(g)
  assert.ok(g.city.zones.length > 0)
  assert.ok(g.city.nodes.every((p) => Math.abs(p.x) >= 200))
})
test('automatic growth beside a station adds a denser mix of homes and employers', () => {
  const c = emptyCity()
  c.transit = {
    stops: [{ id: 1, x: 0, y: 0, parking: 0, name: 'Pier', platform: 'metro' }],
    lines: [],
  }
  c.next = 2
  const plan = {
    policy: 'organic' as const,
    station: 1,
    anchor: 'Pier',
    points: [
      { x: -85, y: 72 },
      { x: -85, y: 210 },
      { x: 85, y: 210 },
      { x: 85, y: 72 },
      { x: -85, y: 72 },
    ],
  }
  construct(c, plan, 0)
  const uses = new Set(c.zones.map((z) => z.use))
  assert.ok(uses.has('office') && uses.has('retail') && uses.has('housing'))
  assert.ok(c.zones.filter((z) => z.use === 'housing').reduce((s, z) => s + z.capacity, 0) > 200)
})
test('a small protected site inside a proposed lot prevents construction', () => {
  const c = emptyCity()
  const strip = (x: number, y: number) => [
    { x, y },
    { x: x + 1, y },
    { x: x + 1, y: y + 3 },
    { x, y: y + 3 },
  ]
  c.districts = [{ id: c.next++, name: 'Well', development: 'hold', polygon: strip(70, 15) }]
  construct(
    c,
    {
      policy: 'organic',
      anchor: '',
      points: [
        { x: 0, y: 0 },
        { x: 160, y: 0 },
      ],
    },
    0,
  )
  assert.ok(c.zones.length)
  assert.ok(!c.zones.some((z) => inside(z.polygon, { x: 70.5, y: 16 })))
})

test('automatic lots stop before a neighbouring carriageway', () => {
  const c = emptyCity()
  addRoad(
    c,
    [
      { x: 0, y: 42 },
      { x: 180, y: 42 },
    ],
    'street',
  )
  construct(
    c,
    {
      anchor: 'Old village',
      policy: 'organic',
      points: [
        { x: 0, y: 0 },
        { x: 180, y: 0 },
      ],
    },
    0,
  )
  assert.ok(c.zones.length)
  assert.ok(c.zones.every((z) => z.polygon.every((p) => p.y < 38.5)))
})

test('the station line colour marks new lots for one city hour', () => {
  const game = village()
  const line = service(12, 'North', 'metro', [42, 43])
  line.color = '#155481'
  game.city.transit = { lines: [line], stops: [] }
  game.settlement.recent = [
    { road: 1, anchor: 'North', station: 42, sites: [99], time: 0, blocks: 1 },
    { road: 2, anchor: 'Old', time: 0, blocks: 2 },
  ]
  const first = recentLots(game)
  assert.equal(first.size, 1)
  assert.equal(first.get(99)?.colour, line.color)
  game.sim.tick += 4500
  assert.ok(recentLots(game).get(99)!.alpha < first.get(99)!.alpha)
  game.sim.tick += 4500
  assert.equal(recentLots(game).size, 0)
})
