import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyCity } from '../src/core/model.ts'
import { addRoad } from '../src/core/network.ts'
import { at, distance, length, project } from '../src/core/geometry.ts'
import { WalkNetwork, speed } from '../src/walk/network.ts'

const p = (x: number, y: number) => ({ x, y })
function street(junction = false) {
  const city = emptyCity()
  addRoad(city, [p(-300, 0), p(300, 0)], 'street')
  if (junction) addRoad(city, [p(0, -300), p(0, 300)], 'avenue')
  return new WalkNetwork(city)
}

test('both sidewalks stay on the chosen side when a trip is reversed', () => {
  const net = street()
  for (const y of [-5, 5]) {
    for (const sign of [-1, 1]) {
      const walk = net.route(p(-180 * sign, y), p(210 * sign, y), 400)!
      assert.equal(walk.metres, 390)
      assert.ok(walk.points.every((q) => q.y === y))
      assert.deepEqual(net.sidewalk(walk), walk)
    }
  }
})

test('a short walk across the carriageway must reach a crossing first', () => {
  const net = street()
  const left = p(-100, -5),
    right = p(-100, 5)
  assert.equal(net.route(left, right, 100), undefined)
  const walk = net.route(left, right, 450)!
  assert.ok(walk.metres > 380)
  assert.ok(walk.points.some((q) => q.x < -280))
})

test('a turn stays on its corner and crossing an avenue uses a line behind its kerb', () => {
  const net = street(true)
  const west = p(-180, -5)
  const turn = net.route(west, p(-8.5, -180), 400)!
  assert.ok(turn.points.every((q) => q.x <= -8.49 && q.y <= -4.99))
  const across = net.route(west, p(190, -5), 420)!
  const crossing = project(across.points, p(0, 0)).point
  assert.ok(Math.abs(crossing.x) < 0.01 && crossing.y <= -5)
  assert.equal(length(across.points), across.metres)
  assert.equal(across.seconds, across.metres / speed)
  assert.ok(!net.route(west, p(190, -5), across.metres - 1))
})

test('two adjacent transfer stops must go round the corner or use a crosswalk', () => {
  const net = street(true)
  const diagonal = net.route(p(-25, -5), p(25, 5), 90)!
  assert.ok(project(diagonal.points, p(0, 0)).distance >= 5)
  assert.ok(diagonal.metres >= 60)
})

test('both sides of a bend follow the alignment and have distinct walking times', () => {
  const city = emptyCity()
  const arc = Array.from({ length: 21 }, (_, i) =>
    p(160 * Math.cos((i * Math.PI) / 40), 160 * Math.sin((i * Math.PI) / 40)),
  )
  const [road] = addRoad(city, arc, 'street')
  const net = new WalkNetwork(city)
  const times = []
  for (const side of [-1, 1]) {
    const a = net.doorway({ edge: side * road.id, x: 20 })!
    const b = net.doorway({ edge: side * road.id, x: length(arc) - 20 })!
    const walk = net.route(a, b, 300)!
    const middle = at(walk.points, walk.metres / 2)
    assert.ok(Math.abs(project(arc, middle).distance - 5) < 0.1)
    assert.ok(distance(a, b) < walk.metres)
    assert.equal(net.sidewalk(walk).seconds, length(walk.points) / speed)
    times.push(walk.seconds)
  }
  assert.ok(times[0] > times[1] + 8)
})

test('a stop on the road centreline is reached from the sidewalk at its own position', () => {
  const net = street()
  const walk = net.route(p(-200, 5), p(-110, 0), 110)!
  assert.equal(walk.metres, 95)
  assert.deepEqual(at(walk.points, 80), p(-120, 5))
  assert.deepEqual(walk.points.at(-1), p(-110, 0))
})

test('the outside of a right-angle bend stays clear of the junction centre', () => {
  const city = emptyCity()
  addRoad(city, [p(0, 0), p(300, 0)], 'street')
  addRoad(city, [p(0, 0), p(0, 300)], 'street')
  const net = new WalkNetwork(city)
  const walk = net.route(p(120, -5), p(-5, 120), 300)!
  assert.ok(project(walk.points, p(0, 0)).distance >= 4.99)
  assert.ok(walk.metres > 245)
  assert.ok(
    net.crossings.every((crossing) => project([crossing.a, crossing.b], p(0, 0)).distance >= 4.99),
  )
})

test('the pedestrian crossing on a link to an elevated expressway stays outside the ramp junction', () => {
  const city = emptyCity()
  addRoad(city, [p(-200, 0), p(0, 0)], 'highway', { bridge: true })
  addRoad(city, [p(0, 0), p(200, 0)], 'highway', { bridge: true })
  addRoad(city, [p(0, -200), p(0, 0)], 'street')
  const net = new WalkNetwork(city)
  assert.equal(net.crossings.length, 1)
  const walk = net.route(p(-5, -50), p(5, -50), 100)!
  assert.ok(walk.points.every((q) => q.y <= -10.5))
})
