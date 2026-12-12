import { test } from 'node:test'
import assert from 'node:assert/strict'
import { corridor } from './fixture.ts'
import { Simulation, dt } from '../src/core/simulation.ts'
import { risk } from '../src/core/incidents.ts'
import { addRoad } from '../src/core/network.ts'

function queue(lanes = 1) {
  const c = corridor()
  c.roads[0].lanes = lanes
  const sim = new Simulation(c, 0, 65)
  for (let i = 0; i < 8; i++)
    sim.request({ origin: 1, target: 3, source: 8, destination: 9, purpose: 'Work', start: 0 })
  return { sim, c }
}
function run(sim: Simulation, seconds: number) {
  for (let i = 0; i < seconds / dt; i++) sim.step(0)
}

test('a blocked lane holds its queue through a save until clearance', () => {
  const { sim, c } = queue()
  sim.block(5, 0, 210, 720, 'Works')
  run(sim, 680)
  assert.equal(sim.failed, 0)
  assert.equal(sim.completed, 0)
  assert.equal(sim.cars.size, 8)
  assert.ok(sim.traffic.get(5)!.lanes[0][0].x < 210)
  const other = new Simulation(c)
  other.restore(JSON.parse(JSON.stringify(sim.save())))
  assert.equal(other.incidents.active.length, 1)
  run(other, 250)
  assert.equal(other.incidents.active.length, 0)
  assert.equal(other.completed, 8)
})

test('a blocked driver can safely merge around an obstacle', () => {
  const { sim } = queue(2)
  run(sim, 10)
  sim.block(5, 0, 200, 720, 'Crash')
  run(sim, 300)
  assert.equal(sim.completed, 8)
  assert.equal(sim.incidents.active.length, 1)
})

test('a split upstream keeps the incident at the same location', () => {
  const { sim, c } = queue()
  sim.block(5, 0, 278, 750, 'Crash')
  const next = structuredClone(c)
  addRoad(
    next,
    [
      { x: 150, y: 0 },
      { x: 150, y: 200 },
    ],
    'street',
  )
  sim.replace(next)
  const incident = sim.incidents.active[0]
  assert.equal(incident.x, 128)
  assert.equal(sim.graph.edges.get(incident.edge)!.from.x, 150)
})

test('lateral demand, late braking and wet weather increase risk', () => {
  const base = risk(13, 15, Infinity, false, false, 0, Infinity, 0)
  assert.ok(risk(13, 15, 30, false, false, 0, Infinity, 0) > base)
  assert.ok(risk(17, 15, Infinity, true, true, 5, 1, 1) > base)
  assert.ok(risk(13, 15, Infinity, false, false, 0, Infinity, 1) > base)
})

test('stochastic incidents occur only with moving traffic and survive restoration', () => {
  const { sim } = queue()
  sim.conditions.frequency = 1e12
  run(sim, 3)
  assert.equal(sim.incidents.active.length, 1)
  const first = sim.incidents.active[0]
  assert.equal(first.kind, 'Crash')
  sim.clearIncident(first.id)
  sim.conditions.frequency = 0
  run(sim, 250)
  assert.equal(sim.completed, 8)
  assert.equal(sim.incidents.active.length, 0)
})
