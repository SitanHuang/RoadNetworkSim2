import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyCity } from '../src/core/model.ts'
import { addRoad } from '../src/core/network.ts'
import { Graph } from '../src/core/routes.ts'
import { Simulation } from '../src/core/simulation.ts'

function alternatives() {
  const c = emptyCity()
  const a = { x: 0, y: 0 },
    d = { x: 1600, y: 0 }
  addRoad(c, [a, { x: 800, y: 200 }, d], 'street')
  addRoad(c, [a, { x: 800, y: -200 }, d], 'street')
  return c
}
test('equal routes split between drivers, while one driver is consistent', () => {
  const c = alternatives(),
    g = new Graph(c)
  const uses = new Set<number>()
  for (let driver = 1; driver <= 32; driver++) {
    const route = () => g.route(1, 2, 0, 0, 0, 'car', driver)![0]
    const r = route()
    uses.add(r)
    g.refresh()
    assert.equal(route(), r)
  }
  assert.equal(uses.size, 2)
  g.edges.get(3)!.delay = 90
  g.refresh()
  for (let i = 1; i <= 32; i++) assert.equal(g.route(1, 2, 0, 0, 0, 'car', i)![0], 4)
})

test('routing samples a stable profile for each pending trip', () => {
  const sim = new Simulation(alternatives(), 0, 7)
  for (let i = 0; i < 12; i++)
    sim.request({ source: 0, destination: 0, origin: 1, target: 2, purpose: 'Through', start: 0 })
  sim.step(0)
  const driver = sim.pending.at(-1)!.driver
  assert.ok(driver)
  for (let i = 0; i < 5; i++) sim.step(0)
  assert.equal(sim.pending.at(-1)!.driver, driver)
})
