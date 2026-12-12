import assert from 'node:assert/strict'
import test from 'node:test'
import { populatedBeijing } from '../src/city/beijing-urban.ts'
import { beijing } from '../src/city/beijing.ts'
import { distance } from '../src/core/geometry.ts'
import { Game } from '../src/city/game.ts'

test('the urban variant leaves the archival layout and its demand intact', () => {
  const original = beijing()
  const city = populatedBeijing()
  assert.deepEqual(beijing(), original)
  assert.equal(city.naming, 'zh')
  const people = (use: string) =>
    city.zones.filter((z) => z.use === use).reduce((sum, z) => sum + z.occupied, 0)
  const residents = people('housing')
  const jobs = people('office') + people('retail')
  assert.ok(residents >= 90000 && residents <= 150000)
  assert.ok(jobs >= residents * 0.5 && jobs <= residents * 0.65)
  assert.ok(city.zones.every((z) => z.occupied <= z.capacity && z.occupied > 0))
  assert.equal(new Set(city.zones.map((z) => z.name)).size, city.zones.length)
})

test('divided expressways carry through journeys in both directions with no shortcut across the boundary', () => {
  const city = populatedBeijing()
  const { graph, demand } = new Game(city).sim
  const terminals = city.nodes.filter((n) => n.gateway)
  assert.equal(terminals.length, 8)
  for (const node of terminals) {
    const entry = graph.outgoing.get(node.id)!
    const exit = graph.incoming.get(node.id)!
    assert.equal(entry.length, 1)
    assert.equal(exit.length, 1)
    assert.ok(!exit[0].next.includes(entry[0]))
    for (const other of terminals) {
      if (other === node) continue
      assert.ok(graph.route(node.id, other.id), node.gateway!.name + ' to ' + other.gateway!.name)
    }
    for (const zone of city.zones) {
      const gates = demand.gates.get(zone.id)!
      assert.ok(gates.length)
      assert.ok(
        gates.every((g) => graph.route(node.id, g)),
        'No arrival at ' + zone.name,
      )
      assert.ok(
        gates.every((g) => graph.route(g, node.id)),
        'No departure from ' + zone.name,
      )
    }
  }
})

test('the main carriageway has priority over merging ramps', () => {
  const city = populatedBeijing()
  const { graph } = new Game(city).sim
  for (const [id, approaches] of graph.incoming) {
    if (
      !approaches.some((e) => e.road.kind === 'highway') ||
      !approaches.some((e) => e.road.kind === 'ramp')
    )
      continue
    if (!graph.outgoing.get(id)!.some((e) => e.road.kind === 'highway')) continue
    for (const edge of approaches) {
      assert.equal(edge.control, 'priority', 'Merge at ' + id)
      assert.equal(edge.primary, edge.road.kind === 'highway', 'Approach ' + edge.id)
    }
  }
})

test('the urban ring has continuous carriageways, matching endpoints and no orphan ramps', () => {
  const city = populatedBeijing()
  const { graph } = new Game(city).sim
  for (const road of city.roads) {
    assert.equal(distance(road.points[0], graph.nodes.get(road.a)!), 0)
    assert.equal(distance(road.points.at(-1)!, graph.nodes.get(road.b)!), 0)
  }
  for (const edge of graph.edges.values()) {
    if (edge.road.kind !== 'ramp') continue
    assert.equal(edge.road.speed, 50)
    assert.ok(
      graph.incoming.get(edge.from.id)!.some((e) => e.next.includes(edge)),
      'No entry to ramp ' + edge.id,
    )
    assert.ok(edge.next.length, 'No exit from ramp ' + edge.id)
  }
  for (const [a, b] of [
    [262, 476],
    [481, 267],
  ]) {
    const route = graph.route(a, b)!
    assert.ok(route.length > 20)
    for (const id of route) {
      const road = graph.edges.get(id)!.road
      assert.equal(road.kind, 'highway')
      assert.equal(road.speed, 80)
      assert.match(road.name, /^[西北东]二环$/)
    }
  }
})
