import test from 'node:test'
import assert from 'node:assert/strict'
import { buildRoad } from '../src/terrain/crossing.ts'
import { raster, profile } from '../src/terrain/model.ts'
import { emptyCity } from '../src/core/model.ts'
import { addRoad } from '../src/core/network.ts'
import { Graph } from '../src/core/routes.ts'
import { length } from '../src/core/geometry.ts'

const p = (x: number, y = 0) => ({ x, y })
const channel = (wet = (x: number) => x >= 180 && x < 210) => {
  const c = emptyCity()
  const box = { x: 0, y: -100, cell: 1, cols: 400, rows: 200 }
  const water = Uint8Array.from({ length: 80000 }, (_, i) => Number(wet(i % 400)))
  c.terrain = raster(box, new Float32Array(water.length), water)
  return c
}
const main = [p(0), p(400)]

test('only the span over water is grade separated, with junctions on both banks', () => {
  const c = channel()
  for (const x of [65, 195, 295]) addRoad(c, [p(x, -50), p(x, 50)], 'street')
  const links = buildRoad(c, main, 'avenue', { name: 'East', oneWay: true, lanes: 3 })
  assert.deepEqual(
    links.map((r) => r.bridge),
    [false, false, true, false, false],
  )
  assert.ok(links.every((r) => r.name === 'East' && r.lanes === 3 && r.oneWay))
  assert.ok(length(links[2].points) < 55)
  for (const x of [65, 295]) assert.ok(c.nodes.some((n) => n.x === x && n.y === 0))
  assert.ok(!c.nodes.some((n) => n.x === 195 && n.y === 0))
  const g = new Graph(c)
  assert.deepEqual(
    g.route(links[0].a, links[4].b),
    links.map((r) => r.id),
  )
  assert.ok(!g.route(links[4].b, links[0].a))
})

test('a narrow channel makes a buildable bridge and a short island does not produce a stub', () => {
  const c = channel((x) => x === 83 || x === 90 || x === 311)
  const links = buildRoad(c, main, 'street')
  assert.deepEqual(
    links.map((r) => r.bridge),
    [false, true, false, true, false],
  )
  assert.ok(links.every((r) => length(r.points) >= 6))
  assert.ok(links.filter((r) => !r.bridge).every((r) => !profile(c.terrain, r.points)!.water))
})

test('nearby dry junctions become bridge approaches, without extra short roads', () => {
  const c = channel()
  for (const x of [172, 217]) addRoad(c, [p(x, -50), p(x, 50)], 'street')
  const links = buildRoad(c, main, 'street')
  assert.deepEqual(
    links.map((r) => r.bridge),
    [false, true, false],
  )
  assert.deepEqual(links[1].points, [p(172), p(217)])
})

test('curves and near-end water retain the designed centreline', () => {
  const c = channel((x) => x < 2 || x >= 395 || (x >= 190 && x <= 220))
  const line = [p(0), p(150, 60), p(280, 40), p(400)]
  const links = buildRoad(c, line, 'street')
  assert.deepEqual(
    links.map((r) => r.bridge),
    [true, false, true, false, true],
  )
  assert.ok(links.every((r) => length(r.points) >= 6))
  assert.ok(Math.abs(links.reduce((s, r) => s + length(r.points), 0) - length(line)) < 1e-6)
})

test('manual overpasses remain uninterrupted and ordinary crossings still reject self-intersections', () => {
  const c = channel()
  addRoad(c, [p(50, -55), p(50, 55)], 'street')
  assert.equal(buildRoad(c, main, 'street', { bridge: true }).length, 1)
  assert.throws(
    () => buildRoad(c, [p(0, 20), p(400, -30), p(400, 20), p(0, -30)], 'street'),
    /itself/,
  )
})

test('dry roads beside the water remain connected even inside the nominal bank setback', () => {
  const c = channel()
  for (const x of [178, 212]) addRoad(c, [p(x, -50), p(x, 50)], 'street')
  const links = buildRoad(c, main, 'street')
  assert.equal(links.length, 3)
  assert.deepEqual(links[1].points, [p(178), p(212)])
  assert.equal(c.roads.filter((r) => r.a === links[1].a || r.b === links[1].a).length, 4)
})
