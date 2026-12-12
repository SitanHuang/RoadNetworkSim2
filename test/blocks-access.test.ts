import test from 'node:test'
import assert from 'node:assert/strict'
import { accessibility } from '../src/city/access.ts'
import { Simulation } from '../src/core/simulation.ts'
import { service } from '../src/transit/model.ts'
import { corridor } from './fixture.ts'

test('activity access responds to direction-dependent grades and disruption times', () => {
  const c = corridor(),
    sim = new Simulation(c)
  const baseline = accessibility(c, sim)
  const edge = sim.graph.edges.get(6)!
  edge.seconds += 300
  const hill = accessibility(c, sim)
  assert.ok(hill.get(8)! < baseline.get(8)!)
  assert.equal(hill.get(9), baseline.get(9))
  edge.disruption = 120
  assert.ok(accessibility(c, sim).get(8)! < hill.get(8)!)
})

test('a car restriction severs commuting access until it ends', () => {
  const c = corridor()
  c.roads[1].policy = { exclude: ['car'], from: 7, to: 9 }
  const sim = new Simulation(c, 8 * 3600)
  assert.equal(accessibility(c, sim).get(8), 0)
  sim.graph.setHour(10)
  assert.ok(accessibility(c, sim).get(8)! > 0.8)
})

test('frequent transit restores access across disconnected districts', () => {
  const c = corridor()
  c.roads[1].closed = true
  c.transit = {
    stops: [
      { id: 20, name: 'South', parking: 0, x: 10, y: 15 },
      { id: 21, name: 'North', parking: 0, x: 1190, y: 15 },
    ],
    lines: [service(30, 'M', 'metro', [20, 21])],
  }
  const quick = accessibility(c, new Simulation(c, 8 * 3600)).get(8)!
  assert.ok(quick > 0.5 && quick < 1)
  c.transit.lines[0].headway = 1200
  assert.ok(accessibility(c, new Simulation(c, 8 * 3600)).get(8)! < quick)
  assert.equal(accessibility(c, new Simulation(c, 2 * 3600)).get(8), 0)
})

test('an isolated residential area can grow around a regional gateway to outside jobs', () => {
  const c = corridor()
  c.zones.pop()
  c.nodes[3].gateway = { name: 'South', inbound: 0, outbound: 500, through: 0 }
  assert.ok(accessibility(c, new Simulation(c)).get(8)! > 0)
})
