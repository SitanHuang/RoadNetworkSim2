import assert from 'node:assert/strict'
import test from 'node:test'
import { uTurnDepth } from '../src/core/alignment.ts'
import { changeLane, type Car } from '../src/core/driving.ts'
import { distance } from '../src/core/geometry.ts'
import { Graph } from '../src/core/routes.ts'
import { Simulation } from '../src/core/simulation.ts'
import { automaticConnections } from '../src/junctions/connections.ts'
import { plannedSources, receivingMask } from '../src/junctions/lane-plan.ts'
import { laneMarkerAt, laneMarkers } from '../src/junctions/lane-overlay.ts'
import { exitLane } from '../src/junctions/lanes.ts'
import { lanePose, vehiclePose } from '../src/ui/trajectory.ts'
import { View } from '../src/ui/view.ts'
import { corridor } from './fixture.ts'

function avenue() {
  const city = corridor()
  for (const road of city.roads) {
    road.kind = 'avenue'
    road.lanes = 3
  }
  return city
}

test('an enabled U-turn uses only the two median lanes and leaves the through lanes alone', () => {
  const city = avenue()
  const junction = city.nodes[1]
  junction.connectors = { 5: { 6: [0, 2, 4], 5: [7, 7, 7] } }
  const disabled = new Graph(city)
  const approach = disabled.edges.get(5)!
  assert.deepEqual(automaticConnections(approach, disabled.edges.get(-5)!), [0, 0, 0])
  assert.ok(!approach.next.includes(disabled.edges.get(-5)!))
  junction.uTurns = [5]
  const graph = new Graph(city)
  const edge = graph.edges.get(5)!
  const exit = graph.edges.get(-5)!
  assert.deepEqual(automaticConnections(edge, exit), [1, 0, 0])
  assert.deepEqual(edge.connections.get(-5), [1, 0, 0])
  assert.deepEqual(edge.connections.get(6), [0, 2, 4])
  assert.equal(plannedSources(edge, [5, -5], 0, graph), 1)
  assert.equal(receivingMask(edge, 0, exit, [5, -5], graph), 1)
  assert.equal(receivingMask(edge, 1, exit, [5, -5], graph), 0)
  assert.equal(plannedSources(edge, [5, 6], 0, graph), 6)
})

test('an empty or incompatible saved lane pair cannot open another U-turn lane', () => {
  const city = avenue()
  const junction = city.nodes[1]
  junction.uTurns = [5]
  for (const masks of [
    [0, 0, 0],
    [0, 1, 2],
    [2, 0, 0],
  ]) {
    junction.connectors = { 5: { 5: masks } }
    const graph = new Graph(city)
    assert.ok(!graph.edges.get(5)!.next.includes(graph.edges.get(-5)!))
  }
})

test('a driver must reach the median lane before entering a U-turn', () => {
  const city = avenue()
  city.nodes[1].uTurns = [5]
  const sim = new Simulation(city, 0, 33)
  const incoming = sim.traffic.get(5)!
  const outgoing = sim.traffic.get(-5)!
  const car = {
    id: 1,
    lane: 2,
    x: 180,
    speed: 10,
    power: 1.5,
    factor: 1,
    gap: 1.2,
    path: [5, -5],
  } as Car
  incoming.lanes[2].push(car)
  for (const time of [0, 6]) {
    assert.equal(exitLane(car, incoming.edge, outgoing, sim.graph), -1)
    assert.equal(changeLane(incoming, car, 0, time, outgoing.edge, sim.graph), 'required')
    car.x += 60
  }
  assert.equal(car.lane, 0)
  assert.equal(exitLane(car, incoming.edge, outgoing, sim.graph), 0)
})

test('the lane overlay shows one read-only receiving lane for the reverse movement', () => {
  const city = avenue()
  city.nodes[1].uTurns = [5]
  const graph = new Graph(city)
  const view = new View()
  view.zoom = 9
  view.approach = 5
  const markers = laneMarkers(graph, view)
  const returning = markers.filter((m) => m.edge.id === -5)
  assert.equal(returning.length, 1)
  assert.equal(returning[0].lane, 0)
  assert.equal(laneMarkerAt(graph, view, returning[0]), undefined)
  for (const m of markers.filter((m) => m.edge.id !== -5))
    assert.equal(laneMarkerAt(graph, view, m)?.action, m.action)
})

test('cars follow the same semicircle on both sides of a U-turn in either direction', () => {
  const city = avenue()
  city.nodes[1].uTurns = [5, 6]
  const graph = new Graph(city)
  for (const id of [5, -6]) {
    const edge = graph.edges.get(id)!
    const exit = graph.edges.get(-id)!
    const before = { lane: 0, speed: 0, path: [id, -id], committed: 0 } as Car
    const after = { lane: 0, speed: 0, path: [-id], approach: id, approachLane: 0 } as Car
    const depth = uTurnDepth(edge)
    const entrance = lanePose(graph, edge, edge.length - depth, 0, 5, false)
    const departure = lanePose(graph, exit, depth, 0, 5, false)
    const middle = { x: (entrance.x + departure.x) / 2, y: (entrance.y + departure.y) / 2 }
    const radius = distance(entrance, departure) / 2
    for (let i = -10; i <= 10; i++) {
      const car = i < 0 ? before : after
      car.x = (i < 0 ? edge.length : 0) + (depth * i) / 10
      const pose = vehiclePose(graph, car, 0, 0, 5, false)
      assert.ok(Math.abs(distance(middle, pose) - radius) < 1e-6)
      assert.ok(Math.cos(pose.a - entrance.a + (Math.PI * (i + 10)) / 20) > 0.999)
    }
  }
})
