import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { linton } from '../src/city/linton.ts'
import type { Car } from '../src/core/driving.ts'
import type { Edge } from '../src/core/routes.ts'
import { distance, project } from '../src/core/geometry.ts'
import { mergeLane } from '../src/core/ramps.ts'
import { View } from '../src/ui/view.ts'
import { pavement, bridgeCasing, lineTrims } from '../src/ui/roadways.ts'

function testCar(edge: Edge, x: number, lane: number) {
  return { lane, x, speed: 0, path: [edge.id] } as Car
}

function scene() {
  const city = linton()
  const game = new Game(city)
  const graph = game.sim.graph
  const v = new View()
  v.zoom = 4
  const pairs = [...graph.edges.values()].flatMap((e) =>
    e.next.filter((next) => mergeLane(e, next) !== undefined).map((next) => [e, next]),
  )
  return { city, game, graph, v, pairs }
}

test('each ramp joins the correct travel side tangentially and keeps its editable route elsewhere', () => {
  const { city, graph, pairs } = scene()
  const before = structuredClone(city)
  assert.equal(pairs.length, 4)
  for (const [a, b] of pairs) {
    const merge = a.road.kind === 'ramp'
    const ramp = merge ? a : b,
      main = merge ? b : a
    const points = pavement(graph, ramp.road)
    const tip = merge ? points.at(-1)! : points[0]
    const next = merge ? points.at(-2)! : points[1]
    const angle = Math.atan2(next.y - tip.y, next.x - tip.x) + (merge ? Math.PI : 0)
    assert.ok(Math.cos(angle - (merge ? b.start : a.end)) > 0.998)
    assert.ok(distance(tip, a.to) > 8 && distance(tip, a.to) < 10)
    assert.ok(
      project(points, ramp.road.points[merge ? 0 : ramp.road.points.length - 1]).distance < 1e-6,
    )
    assert.equal(pavement(graph, main.road), main.road.points)
  }
  assert.deepEqual(city, before)
})

test('a bridge ramp has no white terminal cap over a surface junction', () => {
  const { graph, v, pairs } = scene()
  const [, exit] = pairs.find(([, b]) => b.road.name === 'East Exit')!
  const casing = bridgeCasing(graph, exit.road, v.zoom)
  const side = exit.next.find((e) => e.road.name === 'Station Road')!
  assert.ok(project(side.road.points, casing.at(-1)!).distance > 9)
  assert.ok(distance(casing[0], exit.from) > 10)
})

test('vehicles cross ramps, two-way intersections and reverse edges without a lateral jump', () => {
  const { game, graph, v, pairs } = scene()
  const rampTurns = [...graph.edges.values()].flatMap((e) =>
    e.next
      .filter((next) => next.road.name === 'Station Road' && e.road.kind === 'ramp')
      .map((next) => [e, next]),
  )
  assert.ok(rampTurns.length >= 2)
  for (const [a, b] of pairs.concat(rampTurns)) {
    const before = testCar(a, a.length - 0.001, a.road.lanes - 1)
    before.path.push(b.id)
    const after = testCar(b, 0.001, b.road.lanes - 1)
    before.committed = after.lane
    after.approach = a.id
    after.approachLane = before.lane
    for (const zoom of [0.25, 1, 4, 12]) {
      v.zoom = zoom
      const start = v.pose(game, before)
      const end = v.pose(game, after)
      assert.ok(distance(start, end) < 0.02, `${a.id} → ${b.id} jumped ${distance(start, end)} m`)
      assert.ok(Math.cos(start.a - end.a) > 0.999)
    }
  }
})

test('lane markings end before a signal and a stopped driver remains centred in the arrival lane', () => {
  const { game, v, graph } = scene()
  const approach = [...graph.edges.values()].find(
    (e) => e.control === 'signal' && e.road.lanes > 1 && e.next.length > 1,
  )!
  const turn = approach.next.find((exit) => Math.cos(exit.start - approach.end) < 0.7)!
  const car = testCar(approach, approach.length - approach.setback, 0)
  const straight = v.pose(game, car)
  car.path.push(turn.id)
  assert.deepEqual(v.pose(game, car), straight)
  const trims = lineTrims(graph, approach.road)
  assert.ok((approach.id > 0 ? trims.end : trims.start) >= approach.setback - 2.5)
})

test('the deck masks vehicles underneath it but keeps its own merging ramp visible', () => {
  const { game, graph, v, pairs } = scene()
  const street = game.city.roads.find(
    (r) => r.name === 'Station Road' && r.points[0].y < 1560 && r.points.at(-1)!.y > 1560,
  )!
  const crossing = project(street.points, { x: 1327.4, y: 1560 }).point
  assert.equal(v.underDeck(game, street, crossing), true)
  assert.equal(v.underDeck(game, street, { x: crossing.x, y: 1536 }), false)
  for (const [a, b] of pairs) {
    const ramp = a.road.kind === 'ramp' ? a : b
    assert.equal(v.underDeck(game, ramp.road, a.to), false)
  }
})
