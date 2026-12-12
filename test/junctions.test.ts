import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptyCity } from '../src/core/model.ts'
import { distance, length, project } from '../src/core/geometry.ts'
import { addRoad } from '../src/core/network.ts'
import { Graph, green } from '../src/core/routes.ts'
import { Simulation } from '../src/core/simulation.ts'
import type { Car } from '../src/core/driving.ts'
import { applyRules, canJoinRing, signalState } from '../src/junctions/control.ts'
import { convertRoundabout, planRoundabout } from '../src/junctions/roundabout.ts'
import { raster } from '../src/terrain/model.ts'

const zero = { x: 0, y: 0 }
const p = (x: number, y: number) => ({ x, y })

function crossing(span = 140) {
  const city = emptyCity()
  const arms = [p(0, -span), p(span, 0), p(0, span), p(-span, 0)].map(
    (end, i) =>
      addRoad(city, i % 2 ? [zero, end] : [end, zero], 'avenue', { name: 'Road ' + i })[0],
  )
  const node = city.nodes.find((n) => n.id === arms[0].b)!
  return { city, arms, node }
}

test('priority approaches can be assigned individually without changing signal groups', () => {
  const { city, node, arms } = crossing()
  node.control = 'priority'
  node.priority = arms[0].id
  node.rules = { [arms[0].id]: 'stop', [arms[1].id]: 'priority', [arms[2].id]: 'yield' }
  const traffic = new Graph(city).incoming.get(node.id)!
  traffic.forEach(applyRules)
  assert.deepEqual(
    traffic.map((e) => [e.primary, e.control]),
    [
      [false, 'stop'],
      [true, 'priority'],
      [false, 'priority'],
      [false, 'priority'],
    ],
  )
  for (const control of ['signal', 'free', 'stop'] as const) {
    node.control = control
    const edges = new Graph(city).incoming.get(node.id)!
    edges.forEach(applyRules)
    assert.deepEqual(
      edges.map((e) => e.primary),
      [true, false, true, false],
    )
    assert.ok(edges.every((e) => e.control === control))
  }
})

test('the cycle display agrees with both signal groups through clearance and wrap', () => {
  const { city, node } = crossing()
  Object.assign(node, { control: 'signal', cycle: 70, split: 0.4, offset: 148 })
  const [a, b] = new Graph(city).incoming.get(node.id)!
  for (let t = 0; t < 200; t += 0.5) {
    const state = signalState(node, t)
    assert.equal(green(a, t), state.active === 'main')
    assert.equal(green(b, t), state.active === 'cross')
    assert.ok(state.remaining > 0)
    assert.notEqual(signalState(node, t + state.remaining).active, state.active)
  }
})

const layout = { diameter: 40, lanes: 1 as const, name: 'Market Circle' }

test('a preview leaves the city intact and conversion preserves each original road and its far end', () => {
  const { city, node, arms } = crossing()
  node.name = 'Old Market'
  const before = structuredClone(city)
  const preview = planRoundabout(city, node.id, layout)
  assert.deepEqual(city, before)
  convertRoundabout(city, node.id, layout)
  assert.deepEqual(
    city.roads.filter((r) => r.roundabout),
    preview.roads,
  )
  assert.equal(city.nodes.find((n) => n.id === node.id)!.name, node.name)
  assert.equal(
    new Set([...city.nodes, ...city.roads].map((x) => x.id)).size,
    city.nodes.length + city.roads.length,
  )
  for (const original of arms) {
    const arm = city.roads.find((r) => r.id === original.id)!
    assert.equal(arm.name, original.name)
    assert.equal(
      arm[original.a === node.id ? 'b' : 'a'],
      original.a === node.id ? original.b : original.a,
    )
    assert.ok(project(arm.points, node).distance > layout.diameter / 2)
  }
  for (const road of city.roads) {
    const start = city.nodes.find((n) => n.id === road.a)!,
      end = city.nodes.find((n) => n.id === road.b)!
    assert.ok(length(road.points) >= 6 && distance(start, end) >= 6)
    assert.equal(distance(road.points[0], start), 0)
    assert.equal(distance(road.points.at(-1)!, end), 0)
    if (!road.roundabout) continue
    assert.equal(road.roundabout, node.id)
    assert.ok(road.oneWay)
    if (road.kind === 'ramp') continue
    assert.equal(road.name, layout.name)
    for (const [i, a] of road.points.entries()) {
      assert.ok(Math.abs(distance(node, a) - preview.radius) < 1e-6)
      if (i) {
        const b = road.points[i - 1]
        assert.ok(b.x * a.y - b.y * a.x < 0, 'counterclockwise circulation on a y-down map')
      }
    }
  }
})

test('all twelve turning movements use the correct number of one-way arcs and yield only on entry', () => {
  const { city, node, arms } = crossing()
  const gates = arms.map((r) => (r.a === node.id ? r.b : r.a))
  convertRoundabout(city, node.id, { ...layout, lanes: 2, diameter: 58 })
  const graph = new Graph(city)
  for (const [i, origin] of gates.entries()) {
    for (const [j, target] of gates.entries()) {
      if (i === j) continue
      const edges = graph.route(origin, target)!.map((id) => graph.edges.get(id)!)
      assert.equal(edges.length, 3 + 2 * ((i - j + 4) % 4))
      const [arm, entry, ...arcs] = edges.slice(0, -2)
      assert.equal(arm.road.id, arms[i].id)
      assert.equal(entry.road.kind, 'ramp')
      assert.equal(entry.control, 'priority')
      assert.equal(entry.primary, false)
      assert.ok(arcs.every((e) => e.road.kind === 'avenue' && e.primary && e.road.lanes === 2))
      const exit = edges.at(-2)!
      assert.equal(exit.road.kind, 'ramp')
      assert.deepEqual(
        exit.next.map((e) => e.road.id),
        [arms[j].id],
      )
      assert.ok(edges.slice(1, -1).every((e) => e.id > 0))
    }
  }
})

test('one-way approaches have no reverse connectors, including a curved entry', () => {
  const city = emptyCity()
  const [west] = addRoad(city, [p(-120, 0), p(-50, -4), p(-20, 2), zero], 'street', {
    oneWay: true,
  })
  const [south] = addRoad(city, [zero, p(0, 100)], 'street', { oneWay: true })
  const [east] = addRoad(city, [zero, p(100, 0)], 'street')
  convertRoundabout(city, west.b, layout)
  const graph = new Graph(city)
  assert.ok(graph.route(west.a, south.b))
  assert.ok(graph.route(east.b, south.b))
  assert.equal(graph.route(east.b, west.a), undefined)
  assert.equal(graph.route(south.b, east.b), undefined)
  assert.equal(city.roads.filter((r) => r.kind === 'ramp').length, 4)
  assert.deepEqual(
    city.roads.find((r) => r.id === west.id)!.points.slice(0, 2),
    west.points.slice(0, 2),
  )
})

test('an unsuitable site cannot be partially converted', () => {
  const { city, node, arms } = crossing()
  function rejected(message: RegExp) {
    const snapshot = structuredClone(city)
    assert.throws(() => convertRoundabout(city, node.id, layout), message)
    assert.deepEqual(city, snapshot)
  }
  node.gateway = { name: 'regional', inbound: 10, outbound: 10, through: 10 }
  rejected(/external/i)
  delete node.gateway
  node.banned = [[arms[0].id, arms[1].id]]
  rejected(/turn/i)
  node.banned = []
  arms[0].bridge = true
  rejected(/bridge/i)
  arms[0].bridge = false
  assert.throws(() => convertRoundabout(city, node.id, { ...layout, lanes: 2 }), /diameter/i)
  const short = crossing(36)
  assert.throws(() => convertRoundabout(short.city, short.node.id, layout), /short/i)
  const acute = crossing()
  addRoad(acute.city, [zero, p(120, 25)], 'street')
  assert.throws(() => convertRoundabout(acute.city, acute.node.id, layout), /close/i)
  const [obstacle] = addRoad(city, [p(5, 8), p(18, 18)], 'street')
  rejected(/conflict/i)
  obstacle.bridge = true
  assert.doesNotThrow(() => convertRoundabout(city, node.id, layout))
})

test('entry gap acceptance sees across an upstream exit and ignores traffic taking that exit', () => {
  const { city, node } = crossing()
  convertRoundabout(city, node.id, layout)
  const sim = new Simulation(city)
  const incoming = sim.graph.incoming
  const entry = incoming.get(node.id)!.find((e) => e.road.kind === 'ramp')!
  const before = incoming.get(node.id)!.find((e) => e !== entry)!
  const arc = incoming.get(before.from.id)![0]
  const diverge = arc.next.find((e) => e !== before)!
  const arrival = { gap: 1.35 } as Car
  const canEnter = () => canJoinRing(arrival, entry, incoming, sim.traffic)
  assert.ok(canEnter())
  const vehicle = { x: arc.length - 1, speed: 8, path: [arc.id, before.id] } as Car
  sim.traffic.get(arc.id)!.lanes[0].push(vehicle)
  assert.equal(canEnter(), false)
  vehicle.path[1] = diverge.id
  assert.ok(canEnter())
  vehicle.path[1] = before.id
  vehicle.speed = 0.5
  assert.ok(canEnter())
  vehicle.speed = (before.length + 1) / 4.7
  arrival.gap = 1.1
  assert.ok(canEnter())
  arrival.gap = 1.7
  assert.equal(canEnter(), false)
})

test('a stream beside the previous centreline cannot be crossed by a new ring', () => {
  const { city, node } = crossing()
  const water = new Uint8Array(10000)
  for (let y = 60; y <= 67; y++) for (let x = 60; x <= 67; x++) water[x + y * 100] = 1
  city.terrain = raster(
    { x: -50, y: -50, cols: 100, rows: 100, cell: 1 },
    new Float32Array(10000),
    water,
  )
  assert.throws(() => convertRoundabout(city, node.id, layout), /water/i)
})

test('drivers can finish through a working roundabout from every direction', () => {
  const { city, node, arms } = crossing()
  const ends = arms.map((r) => (r.a === node.id ? r.b : r.a))
  convertRoundabout(city, node.id, layout)
  const sim = new Simulation(city, 0, 42)
  for (let i = 0; i < 3; i++) {
    for (const [j, origin] of ends.entries()) {
      const target = ends[(j + i + 1) % 4]
      sim.request({
        origin,
        target,
        vehicle: 'car',
        source: origin,
        destination: target,
        purpose: 'Work',
        start: sim.time,
      })
    }
    for (let tick = 0; tick < 30; tick++) sim.step()
  }
  for (let tick = 0; tick < 500; tick++) sim.step()
  assert.equal(sim.completed, 12)
  assert.equal(sim.failed, 0)
  assert.equal(sim.cars.size, 0)
})
