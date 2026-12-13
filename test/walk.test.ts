import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyCity } from '../src/core/model.ts'
import { addRoad } from '../src/core/network.ts'
import { raster } from '../src/terrain/model.ts'
import { WalkNetwork } from '../src/walk/network.ts'
import { length } from '../src/core/geometry.ts'

const p = (x: number, y = 0) => ({ x, y })
const path = (bridge: boolean) => ({
  id: 700,
  points: [p(-50, 40), p(50, 40)],
  name: 'Link',
  bridge,
})

test('nearby entrances are separated by a motorway until a footbridge is built', () => {
  const c = emptyCity()
  addRoad(c, [p(0, -1000), p(0, 1000)], 'highway')
  assert.ok(!new WalkNetwork(c).route(p(-60), p(60), 220))
  c.walk = { enabled: false, paths: [path(false)] }
  assert.equal(new WalkNetwork(c).route(p(-60), p(60), Infinity), undefined)
  assert.ok(!new WalkNetwork(c).route(p(-60), p(60), 220))
  c.walk.paths[0].bridge = true
  const net = new WalkNetwork(c)
  const walk = net.route(p(-60), p(60), 220)!
  assert.ok(walk.metres > 170 && walk.metres < 220)
  assert.ok(walk.points.some((q) => q.y === 40))
  assert.ok(!net.route(p(-60), p(60), 160))
})

test('a street bridge carries walkers in either direction across a river', () => {
  const c = emptyCity()
  const box = { x: -200, y: -300, cols: 40, rows: 60, cell: 10 }
  const water = Uint8Array.from({ length: 2400 }, (_, i) => Number(i % 40 >= 18 && i % 40 < 22))
  c.terrain = raster(box, new Float32Array(2400), water)
  assert.ok(!new WalkNetwork(c).route(p(-60), p(60), 400))
  addRoad(c, [p(-60, 50), p(60, 50)], 'street', { bridge: true, oneWay: true })
  const net = new WalkNetwork(c)
  const walk = net.route(p(-60), p(60), 400)!
  assert.equal(length(walk.points), walk.metres)
  assert.equal(walk.metres, net.route(p(60), p(-60), 400)!.metres)
  // The nearer sidewalk on this one-way bridge is 3.25 m from its centreline.
  assert.ok(walk.points.some((q) => q.x === -60 && q.y === 46.75))
  assert.ok(walk.points.some((q) => q.x === 60 && q.y === 46.75))
})

test('walkers follow local streets on a long trip and can use a shorter dedicated link', () => {
  const c = emptyCity()
  addRoad(c, [p(0), p(0, 250), p(800, 250), p(800)], 'avenue', { oneWay: true })
  const a = p(0),
    b = p(800)
  const long = new WalkNetwork(c).route(b, a, 1800)!
  assert.ok(long.metres > 1100)
  c.walk = { enabled: true, paths: [{ ...path(false), points: [p(0, 40), p(800, 40)] }] }
  const short = new WalkNetwork(c).route(b, a, 1000)!
  assert.ok(short.metres < long.metres)
  assert.ok(short.seconds > 500 && short.seconds < 800)
})

test('a district reaches an entrance from its near side while a stop beyond reach is omitted', () => {
  const net = new WalkNetwork(emptyCity())
  const zone = {
    id: 1,
    polygon: [p(0), p(400), p(400, 400), p(0, 400)],
    use: 'housing' as const,
    occupied: 5,
    capacity: 20,
    name: 'West',
  }
  assert.ok(net.approach(zone, p(650, 200), 400))
  assert.ok(!net.approach(zone, p(1050, 200), 400))
})

test('a diagonal footpath remains reachable at its reported length', () => {
  const city = emptyCity()
  const a = p(0),
    b = p(6, 10)
  city.walk = { enabled: true, paths: [{ ...path(false), points: [a, p(3, 5), b] }] }
  const net = new WalkNetwork(city)
  const walk = net.route(a, b, 20)!
  assert.deepEqual(net.route(a, b, walk.metres), walk)
  assert.equal(net.route(a, b, walk.metres - 0.0001), undefined)
})
