import assert from 'node:assert/strict'
import test from 'node:test'
import { innerBeijing } from '../src/city/beijing-inner.ts'
import { populatedBeijing } from '../src/city/beijing-urban.ts'
import { bounds } from '../src/core/space.ts'
import { Game } from '../src/city/game.ts'

const city = innerBeijing()
const { graph, demand } = new Game(city).sim

test('the Second Ring carries both directions around the city without crossing a stop line or a boundary', () => {
  const ring = [...graph.edges.values()].filter((e) => /^[东西南北]二环$/.test(e.road.name))
  const unused = new Set(ring)
  for (const start of [262, 267]) {
    let node = start
    let metres = 0
    do {
      const edges = ring.filter((e) => e.from.id === node)
      assert.equal(edges.length, 1, 'Junction ' + node)
      const [edge] = edges
      assert.ok(unused.delete(edge))
      assert.ok(edge.road.oneWay && edge.road.bridge)
      assert.equal(edge.road.lanes, 3)
      assert.ok(!edge.to.gateway)
      assert.ok(
        edge.control === 'free' || (edge.control === 'priority' && edge.primary),
        'Approach ' + edge.id,
      )
      const next = edge.next.filter((e) => ring.includes(e))
      assert.equal(next.length, 1)
      metres += edge.length
      node = edge.to.id
    } while (node !== start)
    assert.ok(metres > 29000 && metres < 34000, metres + ' m')
  }
  assert.equal(unused.size, 0)
  assert.equal(populatedBeijing().nodes.filter((n) => n.gateway).length, 8)
})

test('every ramp can be entered and left, with priority given to through traffic at merges', () => {
  for (const e of graph.edges.values()) {
    if (e.road.kind !== 'ramp') continue
    assert.ok(
      graph.incoming.get(e.from.id)!.some((i) => i.next.includes(e)),
      e.road.name,
    )
    assert.ok(e.next.length, e.road.name)
    if (
      e.next.some((out) => out.road.kind === 'highway') &&
      graph.incoming.get(e.to.id)!.some((i) => i.road.kind === 'highway')
    )
      assert.ok(!e.primary, e.road.name)
  }
})

test('the new districts have two-way access from the regional network', () => {
  const terminals = city.nodes.filter((n) => n.gateway)
  assert.ok(terminals.length >= 10)
  for (const node of terminals)
    for (const other of terminals)
      if (other !== node)
        assert.ok(graph.route(node.id, other.id), node.gateway!.name + ' to ' + other.gateway!.name)
  const south = terminals.find((n) => n.y > 17000)!
  for (const zone of city.zones) {
    const gates = demand.gates.get(zone.id)!
    assert.ok(gates.length, zone.name)
    for (const gate of gates) {
      assert.ok(graph.route(south.id, gate), zone.name)
      assert.ok(graph.route(gate, south.id), zone.name)
    }
  }
  const count = (use: string) =>
    city.zones.filter((z) => z.use === use).reduce((n, z) => n + z.occupied, 0)
  assert.ok(count('housing') >= 170000)
  assert.ok(count('office') + count('retail') >= 90000)
})

test('additional city blocks have street frontage and do not overlap other districts', () => {
  const original = populatedBeijing().zones.length
  for (const [i, zone] of city.zones.entries()) {
    if (i < original) continue
    assert.ok(demand.driveways.get(zone.id)!.length, zone.name)
    const a = bounds(zone.polygon)
    for (const other of city.zones.slice(0, i)) {
      const b = bounds(other.polygon)
      assert.ok(
        a.top >= b.bottom || a.bottom <= b.top || a.left >= b.right || a.right <= b.left,
        zone.name + ' and ' + other.name,
      )
    }
  }
})
