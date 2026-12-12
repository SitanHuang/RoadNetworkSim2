import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { linton } from '../src/city/linton.ts'
import { emptyCity } from '../src/core/model.ts'
import { addRoad, moveNode } from '../src/core/network.ts'
import { lanePose, vehiclePose } from '../src/ui/trajectory.ts'
import type { Car } from '../src/core/driving.ts'
import { Graph, type Edge } from '../src/core/routes.ts'
import { distance, project } from '../src/core/geometry.ts'
import { mergeLane } from '../src/core/ramps.ts'
import { View } from '../src/ui/view.ts'
import { pavement, bridgeCasing, lineTrims, selectionLine } from '../src/ui/roadways.ts'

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

function slipRoad(kind: 'avenue' | 'highway', entrance: boolean, lanes = 1, oneWay = true) {
  const city = emptyCity()
  const origin = { x: 0, y: 0 }
  const options = { oneWay, lanes: 3 }
  const [west] = addRoad(city, [{ x: -300, y: 0 }, origin], kind, options)
  const [east] = addRoad(city, [origin, { x: 300, y: 0 }], kind, options)
  const far = { x: entrance ? -200 : 200, y: 65 }
  const [ramp] = addRoad(city, entrance ? [far, origin] : [origin, far], 'ramp', { lanes })
  const main = entrance ? east : west
  const junction = city.nodes.find((n) => n.id === west.b)!
  return { city, main, ramp, junction }
}

test('one-way slip roads meet the outside lane at both splits and merges', () => {
  for (const kind of ['avenue', 'highway'] as const)
    for (const entrance of [false, true]) {
      const { city, main, ramp } = slipRoad(kind, entrance)
      const graph = new Graph(city)
      const edge = graph.edges.get(main.id)!
      const lane = lanePose(graph, edge, entrance ? 0 : edge.length, 2, 4, false)
      const points = pavement(graph, ramp)
      const tip = entrance ? points.at(-1)! : points[0]
      const near = entrance ? points.at(-2)! : points[1]
      assert.ok(distance(tip, lane) < 0.05)
      assert.ok(Math.abs(near.y - tip.y) < 0.1)
    }
})

test('opposing turns retain a common surface junction until the far turn is banned', () => {
  const { city, main, ramp, junction } = slipRoad('avenue', false, 1, false)
  const shared = new Graph(city)
  assert.equal(distance(pavement(shared, ramp)[0], junction), 0)
  assert.ok(selectionLine(shared, ramp)[0].y > 11)
  const opposite = city.roads.find((r) => r.a === junction.id && r !== ramp)!
  junction.banned.push([opposite.id, ramp.id])
  const graph = new Graph(city)
  const edge = graph.edges.get(main.id)!
  assert.ok(
    distance(pavement(graph, ramp)[0], lanePose(graph, edge, edge.length, 2, 4, false)) < 0.05,
  )
})

test('a ramp follows its assigned highway lane and the car follows it before commitment', () => {
  const { city, main, ramp, junction } = slipRoad('highway', true)
  junction.connectors = { [ramp.id]: { [main.id]: [1] } }
  const graph = new Graph(city)
  const approach = graph.edges.get(ramp.id)!
  const exit = graph.edges.get(main.id)!
  const lane = lanePose(graph, exit, 0, 0, 4, false)
  assert.ok(distance(pavement(graph, ramp).at(-1)!, lane) < 0.05)
  const car = testCar(approach, approach.length - 0.1, 0)
  car.path.push(exit.id)
  const before = vehiclePose(graph, car, 0, 0, 4, false)
  car.committed = 0
  const after = vehiclePose(graph, car, 0, 0, 4, false)
  assert.ok(distance(before, after) < 0.01)
})

test('a two-lane ramp overlays the pair of connected lanes', () => {
  const { city, main, ramp, junction } = slipRoad('highway', false, 2)
  junction.connectors = { [main.id]: { [ramp.id]: [1, 2, 0] } }
  const graph = new Graph(city)
  const edge = graph.edges.get(main.id)!
  const middle = lanePose(graph, edge, edge.length, 0.5, 4, false)
  assert.ok(distance(pavement(graph, ramp)[0], middle) < 0.05)
})

test('a shallow right turn at a shared ramp stays clear of the inner through lanes', () => {
  for (const entrance of [true, false]) {
    const { city, main, ramp } = slipRoad('avenue', entrance, 1, false)
    const graph = new Graph(city)
    const from = graph.edges.get(entrance ? ramp.id : main.id)!
    const to = graph.edges.get(entrance ? main.id : ramp.id)!
    const before = testCar(from, 0, entrance ? 0 : 2)
    const after = testCar(to, 0, entrance ? 2 : 0)
    before.path.push(to.id)
    before.committed = after.lane
    after.approach = from.id
    after.approachLane = before.lane
    for (let d = -50; d < 50; d++) {
      const car = d < 0 ? before : after
      car.x = d < 0 ? from.length + d : d
      const p = vehiclePose(graph, car, 0, 0, 4, false)
      assert.ok(p.y > 8, 'crossed the inner lane at ' + d + ' m')
    }
  }
})

test('a ramp pair attached at a single highway junction retains both tapers', () => {
  const { city, ramp, junction } = slipRoad('highway', false)
  const [entrance] = addRoad(city, [{ x: -200, y: 65 }, junction], 'ramp')
  const graph = new Graph(city)
  assert.ok(graph.edges.get(entrance.id)!.next.some((exit) => exit.road === ramp))
  const start = pavement(graph, ramp)[0]
  const end = pavement(graph, entrance).at(-1)!
  assert.ok(distance(start, junction) > 3.5)
  assert.ok(distance(start, end) < 0.05)
})

test('a ramp return across opposing carriageways spans both tapers', () => {
  const { city, ramp, junction } = slipRoad('highway', true, 1, false)
  moveNode(city, ramp.a, { x: -200, y: 10 })
  const [back] = addRoad(city, [junction, { x: -220, y: -10 }], 'ramp', { bridge: true })
  const graph = new Graph(city)
  const from = graph.edges.get(ramp.id)!
  const to = graph.edges.get(back.id)!
  assert.ok(from.next.includes(to))
  const car = testCar(from, from.length - 1, 0)
  car.path.push(to.id)
  car.committed = 0
  const before = vehiclePose(graph, car, 0, 0, 4, false)
  const end = testCar(to, 1, 0)
  end.approach = from.id
  end.approachLane = 0
  const after = vehiclePose(graph, end, 0, 0, 4, false)
  assert.ok(distance(before, after) < 4)
})
